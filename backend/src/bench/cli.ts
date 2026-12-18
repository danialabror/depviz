import path from 'node:path';
import { analyzeProject } from '../analyzer/analyze.js';

const target = process.argv[2] ?? '.';
const json = process.argv.includes('--json');
const result = await analyzeProject(path.resolve(process.env.INIT_CWD ?? process.cwd(), target));
if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const { stats } = result;
  console.log(`Proyek       : ${result.projectName} (${result.root})`);
  console.log(`File         : ${stats.files} (${stats.totalLoc} baris)`);
  console.log(`Fungsi/kelas : ${stats.functionsAndClasses}`);
  console.log(`Edge modul   : ${stats.moduleEdges}, edge pemanggilan: ${stats.callEdges}`);
  console.log(`Siklus       : ${result.cycles.length}, pelanggaran aturan: ${result.violations.length}`);
  console.log(`Waktu        : ${stats.timings.totalMs} ms`, stats.timings);
}
