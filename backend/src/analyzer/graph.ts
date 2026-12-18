import type { Cycle, Severity } from './types.js';

export type Adjacency = Map<string, Set<string>>;

export function buildAdjacency(nodes: Iterable<string>, edges: Iterable<{ source: string; target: string }>): Adjacency {
  const adj: Adjacency = new Map();
  for (const n of nodes) adj.set(n, new Set());
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, new Set());
    if (!adj.has(e.target)) adj.set(e.target, new Set());
    adj.get(e.source)!.add(e.target);
  }
  return adj;
}

/**
 * Tarjan's strongly connected components algorithm, O(V + E).
 * Implemented iteratively so deep dependency chains cannot overflow the call stack.
 * Returns only components that actually contain a cycle:
 * size >= 2, or a single node with an edge to itself.
 */
export function tarjanScc(adj: Adjacency): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result: string[][] = [];

  for (const start of adj.keys()) {
    if (indices.has(start)) continue;
    // Each frame: node + iterator over its successors.
    const work: { node: string; it: Iterator<string> }[] = [];
    const visit = (v: string) => {
      indices.set(v, index);
      lowlink.set(v, index);
      index++;
      stack.push(v);
      onStack.add(v);
      work.push({ node: v, it: (adj.get(v) ?? new Set<string>()).values() });
    };
    visit(start);

    while (work.length) {
      const frame = work[work.length - 1];
      const next = frame.it.next();
      if (!next.done) {
        const w = next.value;
        if (!indices.has(w)) {
          visit(w);
        } else if (onStack.has(w)) {
          lowlink.set(frame.node, Math.min(lowlink.get(frame.node)!, indices.get(w)!));
        }
        continue;
      }
      // All successors done.
      work.pop();
      const v = frame.node;
      if (work.length) {
        const parent = work[work.length - 1].node;
        lowlink.set(parent, Math.min(lowlink.get(parent)!, lowlink.get(v)!));
      }
      if (lowlink.get(v) === indices.get(v)) {
        const component: string[] = [];
        let w: string;
        do {
          w = stack.pop()!;
          onStack.delete(w);
          component.push(w);
        } while (w !== v);
        const selfLoop = component.length === 1 && adj.get(v)?.has(v);
        if (component.length > 1 || selfLoop) result.push(component.sort());
      }
    }
  }
  return result;
}

/** Shortest closed walk through `start` that stays inside `members` (BFS). */
export function findCyclePath(adj: Adjacency, members: string[]): string[] {
  const inside = new Set(members);
  const start = members[0];
  if (adj.get(start)?.has(start)) return [start, start];
  const prev = new Map<string, string>();
  const queue: string[] = [];
  for (const n of adj.get(start) ?? []) {
    if (inside.has(n) && !prev.has(n)) {
      prev.set(n, start);
      queue.push(n);
    }
  }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of adj.get(cur) ?? []) {
      if (!inside.has(n)) continue;
      if (n === start) {
        const path = [start];
        let p: string | undefined = cur;
        const back: string[] = [];
        while (p && p !== start) {
          back.push(p);
          p = prev.get(p);
        }
        return [...path, ...back.reverse(), start];
      }
      if (!prev.has(n)) {
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  return [...members, start];
}

const folderOf = (moduleId: string) => (moduleId.includes('/') ? moduleId.slice(0, moduleId.lastIndexOf('/')) : '.');

/**
 * Severity classification for circular module dependencies.
 *
 *  low      – the cycle exists only through `import type` edges (erased at runtime)
 *  medium   – runtime cycle between 2 modules in the same folder
 *  high     – runtime cycle of 3–5 modules, or 2 modules in different folders
 *  critical – runtime cycle of 6 or more modules
 */
export function classifyModuleCycle(size: number, crossFolder: boolean, typeOnly: boolean): { severity: Severity; reason: string } {
  if (typeOnly) return { severity: 'low', reason: 'Siklus hanya melalui import type; hilang saat runtime.' };
  if (size >= 6) return { severity: 'critical', reason: `Siklus runtime melibatkan ${size} modul.` };
  if (size >= 3) return { severity: 'high', reason: `Siklus runtime melibatkan ${size} modul${crossFolder ? ' lintas folder' : ''}.` };
  if (crossFolder) return { severity: 'high', reason: 'Siklus runtime antara 2 modul di folder berbeda.' };
  return { severity: 'medium', reason: 'Siklus runtime antara 2 modul dalam folder yang sama.' };
}

/**
 * Severity classification for recursion in the call graph.
 *  info   – a function calling itself (direct recursion, usually intentional)
 *  low    – mutual recursion inside one module
 *  medium – mutual recursion spanning several modules
 */
export function classifyCallCycle(members: string[], moduleOfSymbol: (id: string) => string): { severity: Severity; reason: string; crossFolder: boolean } {
  if (members.length === 1) return { severity: 'info', reason: 'Rekursi langsung (fungsi memanggil dirinya sendiri).', crossFolder: false };
  const modules = new Set(members.map(moduleOfSymbol));
  const folders = new Set([...modules].map(folderOf));
  if (modules.size === 1) return { severity: 'low', reason: `Rekursi tidak langsung antara ${members.length} fungsi dalam satu modul.`, crossFolder: false };
  return { severity: 'medium', reason: `Rekursi tidak langsung antara ${members.length} fungsi di ${modules.size} modul.`, crossFolder: folders.size > 1 };
}

export function detectModuleCycles(
  moduleIds: string[],
  edges: { source: string; target: string; typeOnly: boolean }[],
): Cycle[] {
  const runtimeAdj = buildAdjacency(moduleIds, edges.filter((e) => !e.typeOnly));
  const fullAdj = buildAdjacency(moduleIds, edges);
  const cycles: Cycle[] = [];
  const inRuntimeCycle = new Set<string>();

  for (const scc of tarjanScc(runtimeAdj)) {
    scc.forEach((n) => inRuntimeCycle.add(n));
    const crossFolder = new Set(scc.map(folderOf)).size > 1;
    const { severity, reason } = classifyModuleCycle(scc.length, crossFolder, false);
    cycles.push({ id: '', level: 'module', nodes: scc, path: findCyclePath(runtimeAdj, scc), severity, typeOnly: false, crossFolder, reason });
  }
  for (const scc of tarjanScc(fullAdj)) {
    if (scc.some((n) => inRuntimeCycle.has(n))) continue;
    const crossFolder = new Set(scc.map(folderOf)).size > 1;
    const { severity, reason } = classifyModuleCycle(scc.length, crossFolder, true);
    cycles.push({ id: '', level: 'module', nodes: scc, path: findCyclePath(fullAdj, scc), severity, typeOnly: true, crossFolder, reason });
  }
  return cycles;
}

export function detectCallCycles(symbolIds: string[], edges: { source: string; target: string }[], moduleOfSymbol: (id: string) => string): Cycle[] {
  const adj = buildAdjacency(symbolIds, edges);
  return tarjanScc(adj).map((scc) => {
    const { severity, reason, crossFolder } = classifyCallCycle(scc, moduleOfSymbol);
    return { id: '', level: 'call' as const, nodes: scc, path: findCyclePath(adj, scc), severity, typeOnly: false, crossFolder, reason };
  });
}

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
