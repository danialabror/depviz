import path from 'node:path';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { scanProject } from './scanner.js';
import { type FileFacts, type Target } from './extract.js';
import { extractAll } from './parallel.js';
import { ModuleResolver } from './resolver.js';
import { detectCallCycles, detectModuleCycles, SEVERITY_ORDER } from './graph.js';
import { loadRulesFile, validateRules } from './rules.js';
import type { AnalysisResult, ArchitectureRules, CallEdge, ModuleEdge, ModuleEdgeKind, ModuleNode } from './types.js';

export interface AnalyzeOptions {
  /** Override rules instead of reading depviz.rules.json from the project. */
  rules?: ArchitectureRules | null;
}

const EDGE_KIND_RANK: Record<ModuleEdgeKind, number> = { import: 0, reexport: 1, require: 2, dynamic: 3 };

/**
 * Full static analysis pipeline:
 *  1. scan      – collect JS/TS files
 *  2. parse     – Babel Parser AST -> declarations, imports/exports, call sites (per file)
 *  3. resolve   – TypeScript Compiler API module resolution, export tables, call targets
 *  4. graph     – module graph, call graph, Tarjan cycles, architecture rules
 */
export async function analyzeProject(rootInput: string, options: AnalyzeOptions = {}): Promise<AnalysisResult> {
  const t0 = performance.now();
  const root = path.resolve(rootInput);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`Folder tidak ditemukan: ${root}`);

  // 1. scan
  const scan = scanProject(root);
  const t1 = performance.now();

  // 2. parse
  const facts = new Map<string, FileFacts>();
  for (const f of await extractAll(scan.files)) facts.set(f.module, f);
  const t2 = performance.now();

  // 3. resolve
  const knownModules = new Set(facts.keys());
  const resolver = new ModuleResolver(root, knownModules);
  const absOf = (mod: string) => path.join(root, mod);
  const symbolIndex = new Map<string, { module: string }>();
  for (const f of facts.values()) for (const s of f.symbols) symbolIndex.set(s.id, { module: s.module });

  const externals = new Map<string, Set<string>>();
  const unresolved: AnalysisResult['unresolved'] = [];
  const edgeMap = new Map<string, ModuleEdge>();

  for (const f of facts.values()) {
    externals.set(f.module, new Set());
    for (const imp of f.imports) {
      const res = resolver.resolve(imp.specifier, absOf(f.module));
      if (res.type === 'external') {
        externals.get(f.module)!.add(res.packageName);
        continue;
      }
      if (res.type === 'unresolved') {
        unresolved.push({ module: f.module, specifier: imp.specifier, line: imp.line });
        continue;
      }
      if (res.module === f.module) continue;
      const key = `${f.module}\u0000${res.module}`;
      const existing = edgeMap.get(key);
      if (!existing) {
        edgeMap.set(key, { source: f.module, target: res.module, kind: imp.kind, specifiers: [...imp.names], typeOnly: imp.typeOnly, line: imp.line });
      } else {
        existing.typeOnly = existing.typeOnly && imp.typeOnly;
        for (const n of imp.names) if (!existing.specifiers.includes(n)) existing.specifiers.push(n);
        if (EDGE_KIND_RANK[imp.kind] < EDGE_KIND_RANK[existing.kind]) existing.kind = imp.kind;
        existing.line = Math.min(existing.line, imp.line);
      }
    }
  }

  // Export lookup (follows re-exports and `export *`).
  type Decl = { module: string; name: string };
  const lookupExport = (mod: string, name: string, depth = 0, seen = new Set<string>()): Decl | null => {
    if (depth > 12) return null;
    const key = `${mod}\u0000${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    if (name === '*') return { module: mod, name: '*' };
    const f = facts.get(mod);
    if (!f) return null;
    const entry = f.exports.get(name);
    if (entry?.type === 'local') return { module: mod, name: entry.name };
    if (entry?.type === 'import') {
      const res = resolver.resolve(entry.specifier, absOf(mod));
      return res.type === 'internal' ? lookupExport(res.module, entry.imported, depth + 1, seen) : null;
    }
    if (name !== 'default') {
      for (const spec of f.starExports) {
        const res = resolver.resolve(spec, absOf(mod));
        if (res.type !== 'internal') continue;
        const found = lookupExport(res.module, name, depth + 1, seen);
        if (found) return found;
      }
    }
    return null;
  };

  const resolveTarget = (target: Target, fromModule: string): Decl | null => {
    if (target.type === 'local') return { module: fromModule, name: target.name };
    const res = resolver.resolve(target.specifier, absOf(fromModule));
    if (res.type !== 'internal') return null;
    return lookupExport(res.module, target.imported);
  };

  const findMember = (decl: Decl, member: string, depth = 0): string | null => {
    if (depth > 8) return null;
    const id = `${decl.module}#${decl.name}.${member}`;
    if (symbolIndex.has(id)) return id;
    const sup = facts.get(decl.module)?.superClasses.get(`${decl.module}#${decl.name}`);
    if (!sup) return null;
    const supDecl = resolveTarget(sup, decl.module);
    return supDecl ? findMember(supDecl, member, depth + 1) : null;
  };

  const callMap = new Map<string, CallEdge>();
  for (const f of facts.values()) {
    for (const call of f.calls) {
      let decl = resolveTarget(call.target, f.module);
      if (!decl) continue;
      let member = call.member;
      // Namespace targets: walk `ns.a.b` one segment at a time through the export tables.
      while (decl && decl.name === '*') {
        if (!member) {
          decl = lookupExport(decl.module, 'default');
          break;
        }
        const dot = member.indexOf('.');
        const head = dot === -1 ? member : member.slice(0, dot);
        member = dot === -1 ? undefined : member.slice(dot + 1);
        decl = lookupExport(decl.module, head);
      }
      if (!decl) continue;
      const targetId = member ? findMember(decl, member) : symbolIndex.has(`${decl.module}#${decl.name}`) ? `${decl.module}#${decl.name}` : null;
      if (!targetId) continue;
      const key = `${call.from}\u0000${targetId}`;
      const existing = callMap.get(key);
      if (existing) {
        if (!existing.lines.includes(call.line)) existing.lines.push(call.line);
      } else {
        callMap.set(key, { source: call.from, target: targetId, lines: [call.line], kind: call.kind });
      }
    }
  }
  const t3 = performance.now();

  // 4. graph
  const moduleEdges = [...edgeMap.values()];
  const callEdges = [...callMap.values()];
  const hasIncoming = new Set(moduleEdges.map((e) => e.target));
  const locOf = new Map(scan.files.map((f) => [f.relPath, f.loc]));

  const modules: ModuleNode[] = [...facts.values()].map((f) => {
    const slash = f.module.lastIndexOf('/');
    const ext = path.extname(f.module).slice(1);
    const language = (ext.startsWith('ts') || ext === 'mts' || ext === 'cts' ? (ext === 'tsx' ? 'tsx' : 'ts') : ext === 'jsx' ? 'jsx' : 'js') as ModuleNode['language'];
    return {
      id: f.module,
      folder: slash === -1 ? '.' : f.module.slice(0, slash),
      name: slash === -1 ? f.module : f.module.slice(slash + 1),
      language,
      loc: locOf.get(f.module) ?? 0,
      symbols: f.symbols.map((s) => s.id),
      externals: [...(externals.get(f.module) ?? [])].sort(),
      isEntry: !hasIncoming.has(f.module),
      parseErrors: f.errors.slice(0, 5),
    };
  });
  const symbols = [...facts.values()].flatMap((f) => f.symbols);

  const moduleCycles = detectModuleCycles(modules.map((m) => m.id), moduleEdges);
  const callCycles = detectCallCycles(symbols.map((s) => s.id), callEdges, (id) => symbolIndex.get(id)?.module ?? id);
  const cycles = [...moduleCycles, ...callCycles]
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || b.nodes.length - a.nodes.length)
    .map((c, i) => ({ ...c, id: `C${i + 1}` }));

  let rules: ArchitectureRules | null = null;
  let rulesSource: string | null = null;
  if (options.rules !== undefined) {
    rules = options.rules;
    rulesSource = options.rules ? 'editor' : null;
  } else {
    const loaded = loadRulesFile(root);
    rules = loaded.rules;
    rulesSource = loaded.source;
  }
  const violations = validateRules(rules, modules, moduleEdges, cycles);
  const t4 = performance.now();

  const functionsAndClasses = symbols.length;
  return {
    root,
    projectName: path.basename(root),
    analyzedAt: new Date().toISOString(),
    tsconfig: resolver.tsconfigPath ? path.basename(resolver.tsconfigPath) : null,
    modules,
    symbols,
    moduleEdges,
    callEdges,
    cycles,
    rules,
    rulesSource,
    violations,
    unresolved,
    stats: {
      files: modules.length,
      symbols: symbols.length,
      functionsAndClasses,
      moduleEdges: moduleEdges.length,
      callEdges: callEdges.length,
      unresolvedImports: unresolved.length,
      totalLoc: scan.files.reduce((s, f) => s + f.loc, 0),
      timings: {
        scanMs: round(t1 - t0),
        parseMs: round(t2 - t1),
        resolveMs: round(t3 - t2),
        graphMs: round(t4 - t3),
        totalMs: round(t4 - t0),
      },
    },
  };
}

const round = (n: number) => Math.round(n * 10) / 10;
