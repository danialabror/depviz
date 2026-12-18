import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { extractFacts, type FileFacts } from './extract.js';

/**
 * Parallel parsing with worker_threads.
 *
 * Parsing + AST walking is CPU-bound and independent per file, so the files are
 * split across CPU cores. FileFacts only contains plain objects, arrays and Maps,
 * which survive structured cloning between threads.
 *
 * Small projects (or environments where workers cannot start) are parsed on the
 * main thread, because spinning up workers costs more than it saves.
 */
const MIN_FILES_FOR_WORKERS = 120;

interface Job {
  files: { module: string; source: string }[];
}

let pool: Worker[] | null = null;
let poolBroken = false;

function workerUrl(): URL {
  // Compiled: dist/analyzer/parallel.js -> extract-worker.js; dev (tsx): .ts sources.
  const ext = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
  return new URL(`./extract-worker${ext}`, import.meta.url);
}

function workerCount(): number {
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const fromEnv = Number(process.env.ANALYZER_WORKERS);
  if (Number.isFinite(fromEnv) && fromEnv >= 0) return Math.floor(fromEnv);
  return Math.max(1, Math.min(cores, 8)); // the main thread only waits while workers parse
}

function getPool(size: number): Worker[] {
  if (pool && pool.length === size) return pool;
  pool?.forEach((w) => void w.terminate());
  pool = Array.from({ length: size }, () => {
    const w = new Worker(workerUrl(), { execArgv: process.execArgv });
    w.unref(); // never keep the process alive just for idle workers
    return w;
  });
  return pool;
}

function runOnWorker(worker: Worker, job: Job): Promise<FileFacts[]> {
  return new Promise((resolve, reject) => {
    const onMessage = (facts: FileFacts[]) => {
      cleanup();
      resolve(facts);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      worker.off('message', onMessage);
      worker.off('error', onError);
    };
    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.postMessage(job);
  });
}

export async function extractAll(files: { relPath: string; source: string }[]): Promise<FileFacts[]> {
  const size = workerCount();
  if (files.length < MIN_FILES_FOR_WORKERS || size < 2 || poolBroken) {
    return files.map((f) => extractFacts(f.relPath, f.source));
  }
  // Balance by source length: biggest files first, each to the currently lightest bucket.
  const buckets = Array.from({ length: size }, () => ({ load: 0, files: [] as Job['files'] }));
  for (const f of [...files].sort((a, b) => b.source.length - a.source.length)) {
    const target = buckets.reduce((min, b) => (b.load < min.load ? b : min));
    target.files.push({ module: f.relPath, source: f.source });
    target.load += f.source.length;
  }
  try {
    const workers = getPool(size);
    workers.forEach((w) => w.ref());
    const parts = await Promise.all(buckets.map((b, i) => (b.files.length ? runOnWorker(workers[i], { files: b.files }) : Promise.resolve([]))));
    workers.forEach((w) => w.unref());
    const byModule = new Map(parts.flat().map((f) => [f.module, f]));
    return files.map((f) => byModule.get(f.relPath)!);
  } catch {
    // e.g. worker file missing or loader not available: fall back to a single thread for good.
    poolBroken = true;
    pool?.forEach((w) => void w.terminate());
    pool = null;
    return files.map((f) => extractFacts(f.relPath, f.source));
  }
}

/**
 * Starts the worker pool and lets each worker parse a tiny snippet, so the JIT is
 * already warm when the first real project is analysed. Called once at server start.
 */
export async function warmUpWorkers(): Promise<void> {
  const size = workerCount();
  if (size < 2 || poolBroken) return;
  const snippet = { module: 'warmup.tsx', source: "import { a } from './a';\nexport function f(x: number) { return a(x) + <b.C />; }\nexport class K { m() { return f(1); } }\n" };
  try {
    const workers = getPool(size);
    await Promise.all(workers.map((w) => runOnWorker(w, { files: Array.from({ length: 40 }, () => snippet) })));
    workers.forEach((w) => w.unref());
  } catch {
    poolBroken = true;
  }
}
