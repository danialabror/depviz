import type { AnalysisResult, CallEdge, Cycle, ModuleEdge, ModuleNode, RuleViolation, Severity, SymbolNode } from '../types';

export type Level = 'module' | 'function';
export type Direction = 'upstream' | 'downstream' | 'both';

export interface SimpleEdge {
  source: string;
  target: string;
}

export interface GraphIndex {
  modules: Map<string, ModuleNode>;
  symbols: Map<string, SymbolNode>;
  modOut: Map<string, ModuleEdge[]>;
  modIn: Map<string, ModuleEdge[]>;
  callOut: Map<string, CallEdge[]>;
  callIn: Map<string, CallEdge[]>;
  cyclesByNode: Map<string, Cycle[]>;
  /** `a->b` for every edge whose both ends sit in the same cycle component. */
  cycleEdges: Map<string, Severity>;
  violationsByEdge: Map<string, RuleViolation[]>;
  violationsByModule: Map<string, RuleViolation[]>;
  folders: string[];
  topFolders: string[];
}

export const edgeKey = (s: string, t: string) => `${s}->${t}`;

export function buildIndex(r: AnalysisResult): GraphIndex {
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
    const arr = m.get(k);
    if (arr) arr.push(v);
    else m.set(k, [v]);
  };
  const modules = new Map(r.modules.map((m) => [m.id, m]));
  const symbols = new Map(r.symbols.map((s) => [s.id, s]));
  const modOut = new Map<string, ModuleEdge[]>();
  const modIn = new Map<string, ModuleEdge[]>();
  for (const e of r.moduleEdges) {
    push(modOut, e.source, e);
    push(modIn, e.target, e);
  }
  const callOut = new Map<string, CallEdge[]>();
  const callIn = new Map<string, CallEdge[]>();
  for (const e of r.callEdges) {
    push(callOut, e.source, e);
    push(callIn, e.target, e);
  }
  const cyclesByNode = new Map<string, Cycle[]>();
  const cycleEdges = new Map<string, Severity>();
  for (const c of r.cycles) {
    const set = new Set(c.nodes);
    c.nodes.forEach((n) => push(cyclesByNode, n, c));
    const edges: SimpleEdge[] = c.level === 'module' ? r.moduleEdges.filter((e) => c.typeOnly || !e.typeOnly) : r.callEdges;
    for (const e of edges) if (set.has(e.source) && set.has(e.target)) cycleEdges.set(edgeKey(e.source, e.target), c.severity);
  }
  const violationsByEdge = new Map<string, RuleViolation[]>();
  const violationsByModule = new Map<string, RuleViolation[]>();
  for (const v of r.violations) {
    push(violationsByModule, v.source, v);
    if (v.target) push(violationsByEdge, edgeKey(v.source, v.target), v);
  }
  const folderSet = new Set<string>();
  for (const m of r.modules) {
    const parts = m.folder === '.' ? [] : m.folder.split('/');
    for (let i = 1; i <= parts.length; i++) folderSet.add(parts.slice(0, i).join('/'));
  }
  const topFolders = [...new Set(r.modules.map((m) => topGroup(m.id)))].sort();
  return { modules, symbols, modOut, modIn, callOut, callIn, cyclesByNode, cycleEdges, violationsByEdge, violationsByModule, folders: [...folderSet].sort(), topFolders };
}

/** Colour group of a module: first folder below `src/` (or the first folder). */
export function topGroup(moduleId: string): string {
  const parts = moduleId.split('/');
  if (parts.length === 1) return '.';
  if ((parts[0] === 'src' || parts[0] === 'lib' || parts[0] === 'app' || parts[0] === 'packages') && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

export const moduleOf = (idx: GraphIndex, id: string) => (idx.symbols.get(id)?.module ?? id);

export function neighbors(idx: GraphIndex, level: Level, id: string, dir: 'out' | 'in', hideTypeOnly: boolean): string[] {
  if (level === 'module') {
    const list = (dir === 'out' ? idx.modOut : idx.modIn).get(id) ?? [];
    return list.filter((e) => !hideTypeOnly || !e.typeOnly).map((e) => (dir === 'out' ? e.target : e.source));
  }
  const list = (dir === 'out' ? idx.callOut : idx.callIn).get(id) ?? [];
  return list.map((e) => (dir === 'out' ? e.target : e.source));
}

/**
 * Dependency chain highlighting: BFS from `id` along dependencies (downstream),
 * dependents (upstream) or both, up to `depth` steps (0 = unlimited).
 */
export function chain(idx: GraphIndex, level: Level, id: string, direction: Direction, depth: number, hideTypeOnly: boolean) {
  const nodes = new Set<string>([id]);
  const edges = new Set<string>();
  const walk = (dir: 'out' | 'in') => {
    let frontier = [id];
    const seen = new Set([id]);
    for (let d = 0; frontier.length && (depth === 0 || d < depth); d++) {
      const next: string[] = [];
      for (const n of frontier) {
        for (const m of neighbors(idx, level, n, dir, hideTypeOnly)) {
          edges.add(dir === 'out' ? edgeKey(n, m) : edgeKey(m, n));
          nodes.add(m);
          if (!seen.has(m)) {
            seen.add(m);
            next.push(m);
          }
        }
      }
      frontier = next;
    }
  };
  if (direction !== 'upstream') walk('out');
  if (direction !== 'downstream') walk('in');
  return { nodes, edges };
}

export interface TraceNode {
  id: string;
  lines: number[];
  /** true when this node already appeared higher up the same branch (recursion) */
  recursive: boolean;
  /** true when depth limit stopped expansion although there are more calls */
  truncated: boolean;
  children: TraceNode[];
}

/** Call trace: tree of callees (or callers) starting at a function, depth-limited, cycle-safe. */
export function callTrace(idx: GraphIndex, root: string, direction: 'callees' | 'callers', depth: number) {
  const nodes = new Set<string>([root]);
  const edges = new Set<string>();
  const build = (id: string, lines: number[], d: number, path: Set<string>): TraceNode => {
    const list = (direction === 'callees' ? idx.callOut : idx.callIn).get(id) ?? [];
    if (path.has(id)) return { id, lines, recursive: true, truncated: false, children: [] };
    if (d >= depth) return { id, lines, recursive: false, truncated: list.length > 0, children: [] };
    const nextPath = new Set(path).add(id);
    const children = list
      .map((e) => {
        const other = direction === 'callees' ? e.target : e.source;
        nodes.add(other);
        edges.add(edgeKey(e.source, e.target));
        return build(other, e.lines, d + 1, nextPath);
      })
      .sort((a, b) => (a.lines[0] ?? 0) - (b.lines[0] ?? 0));
    return { id, lines, recursive: false, truncated: false, children };
  };
  const tree = build(root, [], 0, new Set());
  return { tree, nodes, edges };
}

export function moduleMetrics(idx: GraphIndex, id: string) {
  const out = new Set((idx.modOut.get(id) ?? []).map((e) => e.target));
  const inc = new Set((idx.modIn.get(id) ?? []).map((e) => e.source));
  return { fanOut: out.size, fanIn: inc.size };
}

export function symbolMetrics(idx: GraphIndex, id: string) {
  return { calls: (idx.callOut.get(id) ?? []).length, calledBy: (idx.callIn.get(id) ?? []).length };
}

export function inScope(moduleId: string, scope: string): boolean {
  return !scope || moduleId === scope || moduleId.startsWith(scope + '/');
}

/** Display label for a symbol: `Class.method` -> `method`, `default` -> file name */
export function symbolLabel(s: SymbolNode): string {
  if (s.qualifiedName === 'default') return `default (${s.module.split('/').pop()})`;
  return s.qualifiedName;
}

export const SEVERITY_META: Record<Severity, { label: string; color: string; rank: number }> = {
  critical: { label: 'Kritis', color: '#b91c1c', rank: 0 },
  high: { label: 'Tinggi', color: '#e0442e', rank: 1 },
  medium: { label: 'Sedang', color: '#e38a12', rank: 2 },
  low: { label: 'Rendah', color: '#c9a20c', rank: 3 },
  info: { label: 'Info', color: '#64748b', rank: 4 },
};

/** Categorical palette for folder groups (works on light and dark backgrounds). */
export const GROUP_COLORS = ['#0f766e', '#2563eb', '#9333ea', '#c2410c', '#0891b2', '#be185d', '#4d7c0f', '#7c3aed', '#b45309', '#0369a1', '#a21caf', '#15803d'];

export const KIND_LABEL: Record<SymbolNode['kind'], string> = { function: 'fungsi', class: 'kelas', method: 'metode', arrow: 'arrow fn' };
