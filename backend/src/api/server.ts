import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { analyzeProject } from '../analyzer/analyze.js';
import { warmUpWorkers } from '../analyzer/parallel.js';
import { checkRulesShape, validateRules } from '../analyzer/rules.js';
import type { AnalysisResult, ArchitectureRules } from '../analyzer/types.js';

/**
 * Local HTTP server. Everything runs on the developer's machine:
 * no outbound network calls, no database, source code never leaves the computer.
 *
 * Environment variables
 *   PORT            default 4173
 *   HOST            default 127.0.0.1 (Docker image sets 0.0.0.0)
 *   WORKSPACE_ROOT  only folders inside this root may be analysed (default: home directory)
 *   DEFAULT_PROJECT project shown in the path field on first load
 */
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';
const WORKSPACE_ROOT = path.resolve(process.env.WORKSPACE_ROOT ?? os.homedir());
const DEFAULT_PROJECT = process.env.DEFAULT_PROJECT ?? '';

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = [path.resolve(here, '../../../web/dist'), path.resolve(here, '../../web/dist')].find((p) => fs.existsSync(p));

let current: AnalysisResult | null = null;

function insideWorkspace(p: string): boolean {
  const rel = path.relative(WORKSPACE_ROOT, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function buildServer() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'warn' }, bodyLimit: 2 * 1024 * 1024 });

  app.get('/api/health', async () => ({ ok: true, workspaceRoot: WORKSPACE_ROOT, defaultProject: DEFAULT_PROJECT, hasResult: !!current }));

  /** Folder picker: lists sub-directories of a directory inside the workspace root. */
  app.get<{ Querystring: { dir?: string } }>('/api/browse', async (req, reply) => {
    const dir = path.resolve(req.query.dir || WORKSPACE_ROOT);
    if (!insideWorkspace(dir)) return reply.code(403).send({ error: `Hanya folder di dalam ${WORKSPACE_ROOT} yang dapat dibuka.` });
    try {
      const entries = fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
        .map((e) => {
          const full = path.join(dir, e.name);
          const isProject = ['package.json', 'tsconfig.json', 'jsconfig.json'].some((f) => fs.existsSync(path.join(full, f)));
          return { name: e.name, path: full, isProject };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      const parent = path.dirname(dir);
      return { dir, parent: dir !== WORKSPACE_ROOT && insideWorkspace(parent) ? parent : null, entries };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post<{ Body: { path?: string } }>('/api/analyze', async (req, reply) => {
    const raw = (req.body?.path ?? '').trim();
    if (!raw) return reply.code(400).send({ error: 'Path proyek wajib diisi.' });
    const target = path.resolve(raw.replace(/^~(?=$|\/)/, os.homedir()));
    if (!insideWorkspace(target)) return reply.code(403).send({ error: `Path harus berada di dalam ${WORKSPACE_ROOT}.` });
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) return reply.code(404).send({ error: `Folder tidak ditemukan: ${target}` });
    try {
      current = await analyzeProject(target);
      if (current.modules.length === 0) return reply.code(422).send({ error: 'Tidak ada file JavaScript/TypeScript di folder tersebut.' });
      return current;
    } catch (err) {
      req.log.error(err);
      return reply.code(500).send({ error: (err as Error).message });
    }
  });

  app.get('/api/result', async (_req, reply) => (current ? current : reply.code(404).send({ error: 'Belum ada proyek yang dianalisis.' })));

  /** Source of one analysed file, for the code preview panel. */
  app.get<{ Querystring: { module?: string } }>('/api/file', async (req, reply) => {
    if (!current) return reply.code(404).send({ error: 'Belum ada proyek yang dianalisis.' });
    const mod = req.query.module ?? '';
    if (!current.modules.some((m) => m.id === mod)) return reply.code(404).send({ error: 'File tidak termasuk dalam hasil analisis.' });
    const abs = path.join(current.root, mod);
    return { module: mod, source: fs.readFileSync(abs, 'utf8') };
  });

  /** Re-validate architecture rules from the editor without re-parsing the project. */
  app.post<{ Body: { rules?: ArchitectureRules | null; save?: boolean } }>('/api/rules', async (req, reply) => {
    if (!current) return reply.code(404).send({ error: 'Belum ada proyek yang dianalisis.' });
    const rules = req.body?.rules ?? null;
    if (rules) {
      const problems = checkRulesShape(rules);
      if (problems.length) return reply.code(400).send({ error: 'Aturan tidak valid.', problems });
    }
    current = { ...current, rules, rulesSource: rules ? 'editor' : null, violations: validateRules(rules, current.modules, current.moduleEdges, current.cycles) };
    if (req.body?.save && rules) {
      try {
        fs.writeFileSync(path.join(current.root, 'depviz.rules.json'), JSON.stringify(rules, null, 2) + '\n');
        current.rulesSource = 'depviz.rules.json';
      } catch (err) {
        return reply.code(500).send({ error: `Aturan diterapkan, tetapi gagal disimpan (folder mungkin read-only): ${(err as Error).message}` });
      }
    }
    return { rules: current.rules, rulesSource: current.rulesSource, violations: current.violations };
  });

  if (WEB_DIST) {
    app.register(fastifyStatic, { root: WEB_DIST });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const app = buildServer();
  app.listen({ port: PORT, host: HOST }).then(() => {
    void warmUpWorkers();
    const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
    console.log(`DepViz berjalan di http://${shown}:${PORT}`);
    console.log(`Workspace yang diizinkan: ${WORKSPACE_ROOT}`);
    if (!WEB_DIST) console.log('Antarmuka web belum di-build (jalankan `npm run build`), atau gunakan `npm run dev`.');
  });
}
