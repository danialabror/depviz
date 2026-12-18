/**
 * Accuracy evaluation (Tujuan Penelitian b): precision and recall of detected
 * dependencies against a manually labelled ground truth.
 *
 *   npm run bench:accuracy                    # all fixtures in benchmark/fixtures
 *   npm run bench:accuracy -- <dir-with-expected.json> [...]
 *
 * Each fixture folder contains source code plus `expected.json`:
 *   { "moduleEdges": [[from, to], ...],
 *     "callEdges":   [[fromSymbol, toSymbol], ...],
 *     "cycles":      [{ "level": "module" | "call", "nodes": [...], "severity"?: "..." }] }
 *
 * precision = TP / (TP + FP)      recall = TP / (TP + FN)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeProject } from '../analyzer/analyze.js';

interface Expected {
  description?: string;
  moduleEdges: [string, string][];
  callEdges: [string, string][];
  cycles: { level: 'module' | 'call'; nodes: string[]; severity?: string }[];
}

interface Score {
  tp: number;
  fp: number;
  fn: number;
  falsePositives: string[];
  falseNegatives: string[];
}

function score(expected: string[], actual: string[]): Score {
  const e = new Set(expected);
  const a = new Set(actual);
  const falsePositives = [...a].filter((x) => !e.has(x));
  const falseNegatives = [...e].filter((x) => !a.has(x));
  return { tp: [...a].filter((x) => e.has(x)).length, fp: falsePositives.length, fn: falseNegatives.length, falsePositives, falseNegatives };
}

const precision = (s: { tp: number; fp: number }) => (s.tp + s.fp === 0 ? 1 : s.tp / (s.tp + s.fp));
const recall = (s: { tp: number; fn: number }) => (s.tp + s.fn === 0 ? 1 : s.tp / (s.tp + s.fn));
const f1 = (s: { tp: number; fp: number; fn: number }) => {
  const p = precision(s);
  const r = recall(s);
  return p + r === 0 ? 0 : (2 * p * r) / (p + r);
};
const pct = (n: number) => (n * 100).toFixed(1) + '%';

export async function evaluateFixture(dir: string) {
  const expected: Expected = JSON.parse(fs.readFileSync(path.join(dir, 'expected.json'), 'utf8'));
  const result = await analyzeProject(dir, { rules: null });
  const edgeKey = (a: string, b: string) => `${a} -> ${b}`;
  const cycleKey = (level: string, nodes: string[]) => `${level}: {${[...nodes].sort().join(', ')}}`;

  const modules = score(
    expected.moduleEdges.map(([a, b]) => edgeKey(a, b)),
    result.moduleEdges.map((e) => edgeKey(e.source, e.target)),
  );
  const calls = score(
    expected.callEdges.map(([a, b]) => edgeKey(a, b)),
    result.callEdges.map((e) => edgeKey(e.source, e.target)),
  );
  const cycles = score(
    expected.cycles.map((c) => cycleKey(c.level, c.nodes)),
    result.cycles.map((c) => cycleKey(c.level, c.nodes)),
  );
  const severityChecks = expected.cycles
    .filter((c) => c.severity)
    .map((c) => {
      const found = result.cycles.find((r) => cycleKey(r.level, r.nodes) === cycleKey(c.level, c.nodes));
      return { cycle: cycleKey(c.level, c.nodes), expected: c.severity!, actual: found?.severity ?? '-', ok: found?.severity === c.severity };
    });
  return { name: path.basename(dir), description: expected.description ?? '', modules, calls, cycles, severityChecks, timeMs: result.stats.timings.totalMs };
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const fixturesRoot = path.resolve(here, '../../../benchmark/fixtures');
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const dirs = args.length
    ? args.map((a) => path.resolve(process.env.INIT_CWD ?? process.cwd(), a))
    : fs.readdirSync(fixturesRoot).map((d) => path.join(fixturesRoot, d)).filter((d) => fs.existsSync(path.join(d, 'expected.json')));

  const reports: Awaited<ReturnType<typeof evaluateFixture>>[] = [];
  for (const d of dirs) reports.push(await evaluateFixture(d));
  const total = (k: 'modules' | 'calls' | 'cycles') =>
    reports.reduce((acc, r) => ({ tp: acc.tp + r[k].tp, fp: acc.fp + r[k].fp, fn: acc.fn + r[k].fn }), { tp: 0, fp: 0, fn: 0 });

  const header = ['Fixture', 'Jenis', 'TP', 'FP', 'FN', 'Precision', 'Recall', 'F1'];
  const rows: string[][] = [];
  for (const r of reports) {
    for (const [label, s] of [['Dependensi modul', r.modules], ['Dependensi fungsi', r.calls], ['Dependensi melingkar', r.cycles]] as const) {
      rows.push([r.name, label, String(s.tp), String(s.fp), String(s.fn), pct(precision(s)), pct(recall(s)), pct(f1(s))]);
    }
  }
  for (const [label, k] of [['Dependensi modul', 'modules'], ['Dependensi fungsi', 'calls'], ['Dependensi melingkar', 'cycles']] as const) {
    const s = total(k);
    rows.push(['TOTAL (mikro)', label, String(s.tp), String(s.fp), String(s.fn), pct(precision(s)), pct(recall(s)), pct(f1(s))]);
  }

  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => '| ' + cells.map((c, i) => c.padEnd(widths[i])).join(' | ') + ' |';
  console.log(line(header));
  console.log('| ' + widths.map((w) => '-'.repeat(w)).join(' | ') + ' |');
  rows.forEach((r) => console.log(line(r)));

  const sev = reports.flatMap((r) => r.severityChecks);
  if (sev.length) {
    console.log(`\nKlasifikasi tingkat keparahan: ${sev.filter((s) => s.ok).length}/${sev.length} sesuai`);
    for (const s of sev) console.log(`  ${s.ok ? '✓' : '✗'} ${s.cycle}  diharapkan=${s.expected} hasil=${s.actual}`);
  }

  if (process.argv.includes('--verbose')) {
    for (const r of reports) {
      console.log(`\n== ${r.name}: ${r.description}`);
      for (const [label, s] of [['modul', r.modules], ['fungsi', r.calls], ['siklus', r.cycles]] as const) {
        s.falsePositives.forEach((x) => console.log(`  FP ${label}: ${x}`));
        s.falseNegatives.forEach((x) => console.log(`  FN ${label}: ${x}`));
      }
    }
  } else {
    console.log('\nJalankan dengan --verbose untuk melihat daftar false positive / false negative.');
  }

  const out = path.resolve(here, '../../../benchmark/accuracy-report.json');
  fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), totals: { modules: total('modules'), calls: total('calls'), cycles: total('cycles') }, reports }, null, 2));
  console.log(`Laporan lengkap: ${path.relative(process.cwd(), out)}`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) void main();
