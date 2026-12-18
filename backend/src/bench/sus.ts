/**
 * System Usability Scale (Tujuan Penelitian c) score calculator.
 *
 *   npm run sus -- ../benchmark/sus-responses.csv
 *
 * CSV: one row per respondent, columns P1..P10 with values 1–5
 * (1 = sangat tidak setuju, 5 = sangat setuju). A header row and an
 * optional first column with the respondent code are allowed.
 *
 * Score per respondent (Brooke, 1996):
 *   odd items  (1,3,5,7,9): value − 1
 *   even items (2,4,6,8,10): 5 − value
 *   SUS = sum × 2.5   (0–100)
 */
import fs from 'node:fs';
import path from 'node:path';

export function susScore(answers: number[]): number {
  if (answers.length !== 10 || answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) {
    throw new Error(`Butuh 10 jawaban bernilai 1–5, diterima: ${answers.join(',')}`);
  }
  const sum = answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}

/** Acceptability ranges (Bangor, Kortum & Miller, 2008) and the 68 average benchmark (Sauro, 2011). */
export function interpret(score: number): string {
  const acceptability = score >= 70 ? 'acceptable' : score >= 50 ? 'marginal' : 'not acceptable';
  const grade = score >= 80.3 ? 'A' : score >= 68 ? 'B/C' : score >= 51 ? 'D' : 'F';
  return `${acceptability}, grade ${grade}, ${score >= 68 ? 'di atas' : 'di bawah'} rata-rata 68`;
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('Penggunaan: npm run sus -- <file.csv>');
    process.exit(1);
  }
  const rows = fs
    .readFileSync(path.resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.split(/[;,\t]/).map((c) => c.trim()))
    .filter((r) => r.some((c) => c));
  const results: { id: string; score: number }[] = [];
  rows.forEach((r, i) => {
    const nums = r.filter((c) => /^\d+$/.test(c)).map(Number);
    if (nums.length < 10) return; // header or incomplete row
    const id = /^\d+$/.test(r[0]) && r.length === 10 ? `R${i}` : r[0];
    results.push({ id, score: susScore(nums.slice(-10)) });
  });
  if (!results.length) throw new Error('Tidak ada baris jawaban yang valid.');
  for (const r of results) console.log(`${r.id.padEnd(8)} ${r.score.toFixed(1).padStart(6)}`);
  const mean = results.reduce((s, r) => s + r.score, 0) / results.length;
  const sd = Math.sqrt(results.reduce((s, r) => s + (r.score - mean) ** 2, 0) / Math.max(1, results.length - 1));
  console.log(`\nResponden: ${results.length}`);
  console.log(`Rata-rata SUS: ${mean.toFixed(1)} (SD ${sd.toFixed(1)}) — ${interpret(mean)}`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
