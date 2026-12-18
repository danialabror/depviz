/**
 * Performance benchmark (Tujuan Penelitian b): analysis time for codebases of
 * 500–5,000 functions/classes. Target: < 5 seconds.
 *
 *   npm run bench:performance                 # synthetic projects: 500, 1000, 2500, 5000
 *   npm run bench:performance -- <path> [...] # real projects (e.g. cloned open-source repos)
 *
 * Each project is analysed RUNS times; the first run is a warm-up and is reported separately.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeProject } from '../analyzer/analyze.js';

const RUNS = Number(process.env.RUNS ?? 5);
const TARGET_MS = 5000;

/** Deterministic pseudo-random generator so every run produces the same project. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/**
 * Generates a TypeScript project with exactly `symbols` functions/classes/methods spread over
 * folders, with cross-module imports and calls, a tsconfig path alias and some JSX files.
 */
export function generateProject(dir: string, symbols: number): void {
  fs.rmSync(dir, { recursive: true, force: true });
  const rand = rng(symbols);
  const perFile = 20;
  const fileCount = Math.ceil(symbols / perFile);
  const folders = ['core', 'services', 'utils', 'features/auth', 'features/cart', 'features/catalog', 'ui'];
  const files: { rel: string; exports: string[] }[] = [];
  let remaining = symbols;

  for (let i = 0; i < fileCount; i++) {
    const folder = folders[i % folders.length];
    const rel = `src/${folder}/module${i}.ts`;
    const count = Math.min(perFile, remaining);
    remaining -= count;
    files.push({ rel, exports: Array.from({ length: count }, (_, k) => `fn${i}_${k}`) });
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] }, moduleResolution: 'Bundler', module: 'ESNext' } }, null, 2),
  );

  files.forEach((file, i) => {
    const lines: string[] = [];
    const deps = new Set<number>();
    for (let d = 0; d < 4; d++) {
      const j = Math.floor(rand() * files.length);
      if (j !== i) deps.add(j);
    }
    const imported: string[] = [];
    for (const j of deps) {
      const target = files[j];
      const names = target.exports.filter((n) => !n.includes('.')).slice(0, 3).filter((n) => /^fn\d+_\d+$/.test(n));
      if (!names.length) continue;
      const spec = rand() < 0.5 ? '@/' + target.rel.slice(4, -3) : relative(file.rel, target.rel);
      lines.push(`import { ${names.join(', ')} } from '${spec}';`);
      imported.push(...names);
    }
    lines.push('');
    // 20 symbols per file: 14 functions, 1 class with 4 methods + the class itself = 5, 1 arrow
    let k = 0;
    const local = file.exports;
    const callOf = () => {
      const pool = [...imported, ...local.slice(0, k)];
      return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
    };
    while (k < local.length) {
      const name = local[k];
      const left = local.length - k;
      if (left >= 5 && k === 5) {
        // a class + 4 methods = 5 symbols
        const cls = `Service${i}`;
        local[k] = cls;
        const body: string[] = [`export class ${cls} {`];
        for (let m = 0; m < 4; m++) {
          const callee = callOf();
          body.push(`  method${m}(input: number): number {`, `    const v = input * ${m + 1};`, callee ? `    return ${callee}(v);` : '    return v;', '  }');
        }
        body.push('}');
        lines.push(...body, '');
        k += 5;
        continue;
      }
      const callee = callOf();
      const callee2 = callOf();
      if (k === local.length - 1) {
        lines.push(`export const ${name} = (x: number): number => ${callee ? `${callee}(x) + 1` : 'x'};`, '');
      } else {
        lines.push(
          `export function ${name}(x: number): number {`,
          `  if (x > 1000) return x;`,
          callee ? `  const a = ${callee}(x + 1);` : '  const a = x;',
          callee2 ? `  const b = ${callee2}(a);` : '  const b = a;',
          '  return a + b;',
          '}',
          '',
        );
      }
      k++;
    }
    const abs = path.join(dir, file.rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, lines.join('\n'));
  });
}

function relative(from: string, to: string): string {
  let rel = path.posix.relative(path.posix.dirname(from), to).replace(/\.ts$/, '');
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

async function measure(dir: string) {
  const times: number[] = [];
  let last = await analyzeProject(dir);
  const warmup = last.stats.timings.totalMs;
  for (let r = 0; r < RUNS; r++) {
    last = await analyzeProject(dir);
    times.push(last.stats.timings.totalMs);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((s, x) => s + x, 0) / times.length;
  return { result: last, warmup, mean, median: times[Math.floor(times.length / 2)], max: times[times.length - 1] };
}

async function main() {
  const targets = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const rows: string[][] = [];
  const header = ['Proyek', 'File', 'Fungsi/kelas', 'Baris', 'Edge modul', 'Edge panggilan', 'Warm-up (ms)', 'Rata-rata (ms)', 'Median (ms)', 'Maks (ms)', '< 5 dtk'];

  const list: { label: string; dir: string }[] = [];
  if (targets.length) {
    for (const t of targets) {
      const dir = path.resolve(process.env.INIT_CWD ?? process.cwd(), t);
      list.push({ label: path.basename(dir), dir });
    }
  } else {
    for (const n of [500, 1000, 2500, 5000]) {
      const dir = path.join(os.tmpdir(), `depviz-bench-${n}`);
      generateProject(dir, n);
      list.push({ label: `sintetis-${n}`, dir });
    }
  }

  for (const { label, dir } of list) {
    const m = await measure(dir);
    const s = m.result.stats;
    rows.push([
      label,
      String(s.files),
      String(s.functionsAndClasses),
      String(s.totalLoc),
      String(s.moduleEdges),
      String(s.callEdges),
      m.warmup.toFixed(0),
      m.mean.toFixed(0),
      m.median.toFixed(0),
      m.max.toFixed(0),
      m.max < TARGET_MS ? 'ya' : 'TIDAK',
    ]);
    console.error(`selesai: ${label}`);
  }

  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => '| ' + cells.map((c, i) => c.padEnd(widths[i])).join(' | ') + ' |';
  console.log(`\nWaktu analisis (${RUNS} kali pengukuran setelah 1 warm-up), Node ${process.version}, ${os.cpus()[0]?.model ?? ''}`);
  console.log(line(header));
  console.log('| ' + widths.map((w) => '-'.repeat(w)).join(' | ') + ' |');
  for (const r of rows) console.log(line(r));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) void main();
