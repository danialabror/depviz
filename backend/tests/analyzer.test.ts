import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/analyzer/analyze.js';
import { buildAdjacency, classifyModuleCycle, tarjanScc } from '../src/analyzer/graph.js';
import { checkRulesShape, validateRules } from '../src/analyzer/rules.js';
import { evaluateFixture } from '../src/bench/accuracy.js';
import { generateProject } from '../src/bench/performance.js';

const repo = path.resolve(__dirname, '../..');
const sample = path.join(repo, 'sample-project');
const fixture = (name: string) => path.join(repo, 'benchmark/fixtures', name);

describe('Tarjan SCC', () => {
  it('finds every strongly connected component that forms a cycle', () => {
    const adj = buildAdjacency(['a', 'b', 'c', 'd', 'e', 'f'], [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'c', target: 'a' },
      { source: 'c', target: 'd' },
      { source: 'd', target: 'e' },
      { source: 'e', target: 'd' },
      { source: 'f', target: 'f' },
    ]);
    const sccs = tarjanScc(adj).map((c) => c.join(',')).sort();
    expect(sccs).toEqual(['a,b,c', 'd,e', 'f']);
  });

  it('ignores acyclic graphs and survives very deep chains', () => {
    const n = 50_000;
    const nodes = Array.from({ length: n }, (_, i) => `n${i}`);
    const edges = nodes.slice(1).map((node, i) => ({ source: nodes[i], target: node }));
    expect(tarjanScc(buildAdjacency(nodes, edges))).toEqual([]);
    edges.push({ source: nodes[n - 1], target: nodes[0] });
    expect(tarjanScc(buildAdjacency(nodes, edges))[0]).toHaveLength(n);
  });
});

describe('severity classification', () => {
  it('follows the documented rules', () => {
    expect(classifyModuleCycle(2, false, true).severity).toBe('low');
    expect(classifyModuleCycle(2, false, false).severity).toBe('medium');
    expect(classifyModuleCycle(2, true, false).severity).toBe('high');
    expect(classifyModuleCycle(4, false, false).severity).toBe('high');
    expect(classifyModuleCycle(6, false, false).severity).toBe('critical');
  });
});

describe('sample project', async () => {
  const result = await analyzeProject(sample);

  it('resolves tsconfig path aliases, barrels, CommonJS and dynamic imports', () => {
    const edges = new Set(result.moduleEdges.map((e) => `${e.source} -> ${e.target}`));
    expect(edges).toContain('src/routes/orderRoutes.ts -> src/services/index.ts');
    expect(edges).toContain('src/routes/orderRoutes.ts -> src/legacy/report.cjs');
    expect(edges).toContain('src/legacy/report.cjs -> src/utils/math.ts');
    expect(result.unresolved).toEqual([]);
  });

  it('builds a call graph through classes, inheritance and instances', () => {
    const calls = new Set(result.callEdges.map((e) => `${e.source} -> ${e.target}`));
    expect(calls).toContain('src/services/orderService.ts#OrderService.checkout -> src/repositories/baseRepository.ts#BaseRepository.save');
    expect(calls).toContain('src/routes/orderRoutes.ts#handleCheckout -> src/services/orderService.ts#OrderService.checkout');
    expect(calls).toContain('src/main.tsx#bootstrap -> src/components/CartPage.tsx#CartPage');
  });

  it('detects and classifies the planted circular dependencies', () => {
    const modCycles = result.cycles.filter((c) => c.level === 'module').map((c) => `${c.severity}:${c.nodes.join(',')}`);
    expect(modCycles).toEqual([
      'high:src/services/auditService.ts,src/utils/logger.ts',
      'medium:src/services/orderService.ts,src/services/paymentService.ts',
      'low:src/models/category.ts,src/models/product.ts',
    ]);
  });

  it('reports architecture rule violations from depviz.rules.json', () => {
    const rules = new Set(result.violations.map((v) => v.rule));
    expect(rules).toContain('Utils harus independen');
    expect(rules).toContain('Komponen UI tidak mengakses repository langsung');
    expect(rules).toContain('Repository hanya bergantung pada model & utils');
    expect(result.violations.filter((v) => v.rule === 'no-circular')).toHaveLength(2);
  });
});

describe('architecture rules', () => {
  it('rejects malformed rule files with readable messages', () => {
    expect(checkRulesShape([])).not.toEqual([]);
    expect(checkRulesShape({ rules: [{ from: 'ghost', disallow: ['ui'] }] }).join(' ')).toContain('tidak didefinisikan');
    expect(checkRulesShape({ layers: [{ name: 'ui', pattern: 'src/ui/**' }], rules: [{ from: 'ui', disallow: ['src/db/**'] }] })).toEqual([]);
  });

  it('ignores type-only imports by default', () => {
    const modules = ['src/ui/a.ts', 'src/db/b.ts'].map((id) => ({ id, folder: '', name: '', language: 'ts' as const, loc: 1, symbols: [], externals: [], isEntry: false, parseErrors: [] }));
    const edges = [{ source: 'src/ui/a.ts', target: 'src/db/b.ts', kind: 'import' as const, specifiers: [], typeOnly: true, line: 1 }];
    const rules = { rules: [{ from: 'src/ui/**', disallow: ['src/db/**'] }] };
    expect(validateRules(rules, modules, edges, [])).toHaveLength(0);
    expect(validateRules({ rules: [{ ...rules.rules[0], ignoreTypeOnly: false }] }, modules, edges, [])).toHaveLength(1);
  });
});

describe('accuracy fixtures (regression guard)', () => {
  it.each(['esm-basics', 'commonjs', 'react-app', 'cycles'])('%s has no false positives', async (name) => {
    const r = await evaluateFixture(fixture(name));
    expect(r.modules.fp + r.calls.fp + r.cycles.fp).toBe(0);
    expect(r.modules.fn).toBe(0);
  });
});

describe('performance', () => {
  it('analyses 5,000 functions/classes in under 5 seconds', async () => {
    const dir = path.join(os.tmpdir(), 'depviz-test-5000');
    generateProject(dir, 5000);
    const result = await analyzeProject(dir);
    expect(result.stats.functionsAndClasses).toBe(5000);
    expect(result.stats.timings.totalMs).toBeLessThan(5000);
  }, 30_000);
});

import { susScore } from '../src/bench/sus.js';
describe('SUS', () => {
  it('computes scores with the standard formula', () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([6, 1, 1, 1, 1, 1, 1, 1, 1, 1])).toThrow();
  });
});
