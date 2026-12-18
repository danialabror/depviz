/**
 * Pengujian akurasi pada basis kode nyata (BAB 3 Subbab 3.5.3 butir b.1).
 *
 * 1) Ambil sampel berkas acak (seed tetap) dan buat lembar kerja CSV:
 *      npm run bench:real -- sample <folder-repo> --seed 2026 --min 385 --out umami-worksheet.csv
 *    Berkas ditambahkan satu per satu (urutan acak dari seed) sampai DepViz menemukan
 *    sedikitnya --min sisi graf modul DAN --min sisi call graph yang berasal dari berkas sampel.
 *
 * 2) Buka CSV di Excel/Google Sheets. Untuk setiap baris, periksa kode dengan "Go to Definition"
 *    di VS Code, lalu isi kolom `label`:
 *      Benar  -> sisi memang ada (TP)
 *      Salah  -> sisi tidak ada / tujuannya keliru (FP)
 *    Tambahkan baris baru untuk sisi yang ADA di kode tetapi TIDAK ditemukan DepViz,
 *    dengan label `Terlewat` (FN). Isi kolom jenis, sumber, tujuan, dan baris.
 *
 * 3) Hitung precision dan recall:
 *      npm run bench:real -- score umami-worksheet.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import { analyzeProject } from '../analyzer/analyze.js';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function shuffle<T>(items: T[], seed: number): T[] {
  const a = [...items];
  const rand = rng(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function parseCsv(text: string): string[][] {
  const delim = (text.split(/\r?\n/)[0].match(/;/g)?.length ?? 0) > (text.split(/\r?\n/)[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function sample(repo: string) {
  const seed = Number(arg('--seed', '2026'));
  const min = Number(arg('--min', '385'));
  const out = path.resolve(process.env.INIT_CWD ?? process.cwd(), arg('--out', `${path.basename(repo)}-worksheet.csv`));
  const r = await analyzeProject(repo);
  const files = shuffle(r.modules.map((m) => m.id).sort(), seed);
  const chosen: string[] = [];
  let nMod = 0, nCall = 0;
  const symModule = new Map(r.symbols.map((s) => [s.id, s.module]));
  for (const f of files) {
    if (nMod >= min && nCall >= min) break;
    chosen.push(f);
    nMod += r.moduleEdges.filter((e) => e.source === f).length;
    nCall += r.callEdges.filter((e) => symModule.get(e.source) === f).length;
  }
  const set = new Set(chosen);
  const rows: (string | number)[][] = [['no', 'jenis', 'berkas_sampel', 'sumber', 'tujuan', 'baris', 'label', 'catatan']];
  let no = 0;
  for (const f of chosen) {
    for (const e of r.moduleEdges.filter((x) => x.source === f))
      rows.push([++no, 'modul', f, e.source, e.target, e.line, '', e.typeOnly ? 'import type' : e.kind]);
    for (const e of r.callEdges.filter((x) => symModule.get(x.source) === f))
      rows.push([++no, 'fungsi', f, e.source, e.target, e.lines.join(' '), '', e.kind]);
  }
  fs.writeFileSync(out, '﻿' + rows.map((x) => x.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Repositori      : ${r.projectName} (${r.stats.files} berkas, ${r.stats.functionsAndClasses} fungsi/kelas)`);
  console.log(`Seed            : ${seed}`);
  console.log(`Berkas sampel   : ${chosen.length} dari ${files.length}`);
  console.log(`Sisi modul      : ${nMod}`);
  console.log(`Sisi fungsi     : ${nCall}`);
  console.log(`Lembar kerja    : ${out}`);
  console.log(`\nDaftar berkas sampel:\n${chosen.map((f, i) => `  ${i + 1}. ${f}`).join('\n')}`);
  if (!set.size) console.log('Tidak ada berkas yang dapat disampel.');
}

function score(file: string) {
  const rows = parseCsv(fs.readFileSync(path.resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8').replace(/^﻿/, ''));
  const h = rows[0].map((c) => c.trim().toLowerCase());
  const ji = h.indexOf('jenis'), li = h.indexOf('label');
  const res: Record<string, { tp: number; fp: number; fn: number; kosong: number }> = {};
  for (const r of rows.slice(1)) {
    const jenis = (r[ji] ?? '').trim().toLowerCase() || '?';
    const label = (r[li] ?? '').trim().toLowerCase();
    const s = (res[jenis] ??= { tp: 0, fp: 0, fn: 0, kosong: 0 });
    if (label === 'benar') s.tp++;
    else if (label === 'salah') s.fp++;
    else if (label === 'terlewat') s.fn++;
    else s.kosong++;
  }
  const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1).replace('.', ',') + '%' : '-');
  console.log('| Jenis  | Acuan (TP+FN) | TP | FP | FN | Precision | Recall | Belum dilabeli |');
  console.log('| ------ | ------------- | -- | -- | -- | --------- | ------ | -------------- |');
  for (const [j, s] of Object.entries(res))
    console.log(`| ${j} | ${s.tp + s.fn} | ${s.tp} | ${s.fp} | ${s.fn} | ${pct(s.tp, s.tp + s.fp)} | ${pct(s.tp, s.tp + s.fn)} | ${s.kosong} |`);
  for (const [j, s] of Object.entries(res)) {
    if (s.kosong) console.log(`\nPeringatan: ${s.kosong} baris ${j} belum diberi label (Benar/Salah/Terlewat).`);
    if (s.tp + s.fn < 385) console.log(`\nCatatan: acuan ${j} baru ${s.tp + s.fn} sisi (< 385). Ambil sampel lagi dengan --min lebih besar.`);
  }
}

const argv = process.argv.slice(2);
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const [mode, target] = positional;
if (mode === 'sample' && target) void sample(target);
else if (mode === 'score' && target) score(target);
else {
  console.log('Penggunaan:\n  npm run bench:real -- sample <folder-repo> [--seed 2026] [--min 385] [--out file.csv]\n  npm run bench:real -- score <file.csv>');
  process.exit(1);
}
