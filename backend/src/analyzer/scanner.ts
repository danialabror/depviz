import fs from 'node:fs';
import path from 'node:path';

export const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  '.vercel',
  'vendor',
  '__snapshots__',
]);

/** Batasan Masalah (b): a single file larger than this is skipped. */
export const MAX_LINES_PER_FILE = 50_000;

export interface ScannedFile {
  absPath: string;
  relPath: string;
  source: string;
  loc: number;
}

export interface ScanResult {
  files: ScannedFile[];
  skipped: { relPath: string; reason: string }[];
}

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function isSourceFile(name: string): boolean {
  if (name.endsWith('.d.ts') || name.endsWith('.d.mts') || name.endsWith('.d.cts')) return false;
  if (/\.min\.(c|m)?js$/.test(name)) return false;
  return SOURCE_EXTENSIONS.includes(path.extname(name));
}

/** Recursively collects JS/TS source files below `root`, skipping build output and dependencies. */
export function scanProject(root: string): ScanResult {
  const files: ScannedFile[] = [];
  const skipped: ScanResult['skipped'] = [];
  const stack = [root];

  while (stack.length) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (DEFAULT_IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        stack.push(abs);
      } else if (entry.isFile() && isSourceFile(entry.name)) {
        const relPath = toPosix(path.relative(root, abs));
        const source = fs.readFileSync(abs, 'utf8');
        const loc = source.length === 0 ? 0 : source.split('\n').length;
        if (loc > MAX_LINES_PER_FILE) {
          skipped.push({ relPath, reason: `lebih dari ${MAX_LINES_PER_FILE} baris` });
          continue;
        }
        files.push({ absPath: abs, relPath, source, loc });
      }
    }
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return { files, skipped };
}
