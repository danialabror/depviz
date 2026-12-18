import fs from 'node:fs';
import path from 'node:path';
import picomatch from 'picomatch';
import { SEVERITY_ORDER } from './graph.js';
import type { ArchitectureRules, Cycle, ModuleEdge, ModuleNode, RuleViolation, Severity } from './types.js';

export const RULES_FILE_NAMES = ['depviz.rules.json', '.depvizrc.json'];

export function loadRulesFile(root: string): { rules: ArchitectureRules | null; source: string | null; error?: string } {
  for (const name of RULES_FILE_NAMES) {
    const p = path.join(root, name);
    if (!fs.existsSync(p)) continue;
    try {
      return { rules: JSON.parse(fs.readFileSync(p, 'utf8')), source: name };
    } catch (err) {
      return { rules: null, source: name, error: `${name}: ${(err as Error).message}` };
    }
  }
  return { rules: null, source: null };
}

/** Validates the shape of a rules object; returns a list of problems (empty = valid). */
export function checkRulesShape(rules: unknown): string[] {
  const problems: string[] = [];
  if (typeof rules !== 'object' || rules === null || Array.isArray(rules)) return ['Aturan harus berupa objek JSON.'];
  const r = rules as ArchitectureRules;
  if (r.layers !== undefined && !Array.isArray(r.layers)) problems.push('"layers" harus berupa array.');
  if (r.rules !== undefined && !Array.isArray(r.rules)) problems.push('"rules" harus berupa array.');
  const layerNames = new Set((r.layers ?? []).map((l) => l.name));
  (r.layers ?? []).forEach((l, i) => {
    if (!l || typeof l.name !== 'string' || !l.pattern) problems.push(`layers[${i}] butuh "name" dan "pattern".`);
  });
  (r.rules ?? []).forEach((rule, i) => {
    const type = rule.type ?? 'dependency';
    if (type === 'dependency') {
      const dep = rule as { from?: string; disallow?: string[]; allow?: string[] };
      if (!dep.from) problems.push(`rules[${i}]: "from" wajib diisi.`);
      if (!dep.disallow && !dep.allow) problems.push(`rules[${i}]: isi "disallow" atau "allow".`);
      for (const ref of [dep.from, ...(dep.disallow ?? []), ...(dep.allow ?? [])]) {
        if (ref && !layerNames.has(ref) && !/[*/.]/.test(ref)) problems.push(`rules[${i}]: layer "${ref}" tidak didefinisikan.`);
      }
    } else if (type === 'max-dependencies') {
      if (typeof (rule as { max?: number }).max !== 'number') problems.push(`rules[${i}]: "max" harus berupa angka.`);
    } else if (type !== 'no-circular' && type !== 'no-orphans') {
      problems.push(`rules[${i}]: tipe "${type}" tidak dikenal.`);
    }
  });
  return problems;
}

/**
 * Architecture rule validator.
 * A `from`/`disallow`/`allow` reference is either a layer name or a glob over module paths.
 */
export function validateRules(
  rules: ArchitectureRules | null,
  modules: ModuleNode[],
  edges: ModuleEdge[],
  cycles: Cycle[],
): RuleViolation[] {
  if (!rules?.rules?.length) return [];
  const layers = new Map<string, (p: string) => boolean>();
  for (const l of rules.layers ?? []) layers.set(l.name, picomatch(l.pattern, { dot: true }));
  const matcherCache = new Map<string, (p: string) => boolean>();
  const matcher = (ref: string) => {
    if (layers.has(ref)) return layers.get(ref)!;
    if (!matcherCache.has(ref)) matcherCache.set(ref, picomatch(ref, { dot: true }));
    return matcherCache.get(ref)!;
  };
  const violations: RuleViolation[] = [];

  rules.rules.forEach((rule, i) => {
    const type = rule.type ?? 'dependency';
    const severity = rule.severity ?? 'error';
    if (type === 'dependency') {
      const r = rule as Extract<typeof rule, { from: string }>;
      const name = r.name ?? `${r.from} ${r.disallow ? '↛ ' + r.disallow.join(', ') : '→ hanya ' + (r.allow ?? []).join(', ')}`;
      const isFrom = matcher(r.from);
      const ignoreTypeOnly = r.ignoreTypeOnly ?? true;
      for (const e of edges) {
        if (ignoreTypeOnly && e.typeOnly) continue;
        if (!isFrom(e.source)) continue;
        if (r.disallow) {
          const hit = r.disallow.find((ref) => matcher(ref)(e.target) && !isFrom(e.target));
          if (hit) violations.push({ rule: name, severity, source: e.source, target: e.target, message: `${e.source} tidak boleh bergantung pada ${hit} (${e.target}).` });
        }
        if (r.allow && !isFrom(e.target) && !r.allow.some((ref) => matcher(ref)(e.target))) {
          violations.push({ rule: name, severity, source: e.source, target: e.target, message: `${e.source} hanya boleh bergantung pada ${r.allow.join(', ')}, tetapi mengimpor ${e.target}.` });
        }
      }
    } else if (type === 'no-circular') {
      const r = rule as { name?: string; minSeverity?: Severity };
      const limit = SEVERITY_ORDER.indexOf(r.minSeverity ?? 'medium');
      for (const c of cycles) {
        if (c.level !== 'module' || SEVERITY_ORDER.indexOf(c.severity) > limit) continue;
        violations.push({ rule: r.name ?? 'no-circular', severity, source: c.path[0], target: c.path[1], message: `Dependensi melingkar (${c.severity}): ${c.path.join(' → ')}` });
      }
    } else if (type === 'max-dependencies') {
      const r = rule as { name?: string; max: number };
      const fanOut = new Map<string, Set<string>>();
      for (const e of edges) {
        if (!fanOut.has(e.source)) fanOut.set(e.source, new Set());
        fanOut.get(e.source)!.add(e.target);
      }
      for (const [mod, targets] of fanOut) {
        if (targets.size > r.max) violations.push({ rule: r.name ?? `max-dependencies (${r.max})`, severity, source: mod, message: `${mod} bergantung pada ${targets.size} modul (maksimum ${r.max}).` });
      }
    } else if (type === 'no-orphans') {
      const touched = new Set<string>();
      for (const e of edges) {
        touched.add(e.source);
        touched.add(e.target);
      }
      for (const m of modules) {
        if (!touched.has(m.id)) violations.push({ rule: (rule as { name?: string }).name ?? 'no-orphans', severity, source: m.id, message: `${m.id} tidak terhubung dengan modul lain.` });
      }
    }
    void i;
  });
  return violations;
}
