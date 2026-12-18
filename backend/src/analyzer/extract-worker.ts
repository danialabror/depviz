import { parentPort } from 'node:worker_threads';
import { extractFacts } from './extract.js';

/** Worker entry point: parses a batch of files and sends their facts back. */
parentPort?.on('message', (job: { files: { module: string; source: string }[] }) => {
  parentPort!.postMessage(job.files.map((f) => extractFacts(f.module, f.source)));
});
