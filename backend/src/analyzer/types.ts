/**
 * Shared data model for the analysis result.
 * The web client imports these types directly (type-only), so this file
 * must stay free of runtime dependencies.
 */

export type SymbolKind = 'function' | 'class' | 'method' | 'arrow';

export type ModuleEdgeKind = 'import' | 'reexport' | 'dynamic' | 'require';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface ModuleNode {
  /** Path relative to project root, using forward slashes. Also the node id. */
  id: string;
  folder: string;
  name: string;
  language: 'ts' | 'tsx' | 'js' | 'jsx';
  loc: number;
  /** Symbol ids declared in this module. */
  symbols: string[];
  /** Bare package names imported from node_modules / builtins. */
  externals: string[];
  /** True when nothing inside the project imports this module (likely an entry point). */
  isEntry: boolean;
  parseErrors: string[];
}

export interface SymbolNode {
  /** `<module id>#<qualified name>`, e.g. `src/a.ts#UserService.find`. */
  id: string;
  name: string;
  qualifiedName: string;
  kind: SymbolKind;
  module: string;
  startLine: number;
  endLine: number;
  exported: boolean;
  /** For methods: id of the owning class symbol. */
  parent?: string;
}

export interface ModuleEdge {
  source: string;
  target: string;
  kind: ModuleEdgeKind;
  /** Imported names (`default`, `*` or named). */
  specifiers: string[];
  /** True when every import on this edge is `import type` / `export type`. */
  typeOnly: boolean;
  line: number;
}

export interface CallEdge {
  source: string;
  target: string;
  /** Line numbers of every call site from source to target. */
  lines: number[];
  /** call = f(), new = new C(), jsx = <Comp />, ref = function/class passed or used as a value */
  kind: 'call' | 'new' | 'jsx' | 'ref';
}

export interface Cycle {
  id: string;
  level: 'module' | 'call';
  /** All nodes in the strongly connected component (Tarjan). */
  nodes: string[];
  /** One concrete closed path through the component, first node repeated at the end. */
  path: string[];
  severity: Severity;
  typeOnly: boolean;
  crossFolder: boolean;
  reason: string;
}

export interface RuleViolation {
  rule: string;
  severity: 'error' | 'warning';
  source: string;
  target?: string;
  message: string;
}

export interface ArchitectureRules {
  /** Named groups of files, used in `from` / `disallow` / `allow`. */
  layers?: { name: string; pattern: string | string[] }[];
  rules?: ArchitectureRule[];
}

export type ArchitectureRule =
  | {
      type?: 'dependency';
      name?: string;
      /** Layer name or glob. */
      from: string;
      /** Targets that `from` must not import. */
      disallow?: string[];
      /** If set, `from` may import only these targets (plus itself). */
      allow?: string[];
      severity?: 'error' | 'warning';
      /** Ignore `import type` edges (they disappear at runtime). Default true. */
      ignoreTypeOnly?: boolean;
    }
  | { type: 'no-circular'; name?: string; severity?: 'error' | 'warning'; minSeverity?: Severity }
  | { type: 'max-dependencies'; name?: string; max: number; severity?: 'error' | 'warning' }
  | { type: 'no-orphans'; name?: string; severity?: 'error' | 'warning' };

export interface AnalysisStats {
  files: number;
  symbols: number;
  functionsAndClasses: number;
  moduleEdges: number;
  callEdges: number;
  unresolvedImports: number;
  totalLoc: number;
  timings: { scanMs: number; parseMs: number; resolveMs: number; graphMs: number; totalMs: number };
}

export interface AnalysisResult {
  root: string;
  projectName: string;
  analyzedAt: string;
  tsconfig: string | null;
  modules: ModuleNode[];
  symbols: SymbolNode[];
  moduleEdges: ModuleEdge[];
  callEdges: CallEdge[];
  cycles: Cycle[];
  rules: ArchitectureRules | null;
  rulesSource: string | null;
  violations: RuleViolation[];
  unresolved: { module: string; specifier: string; line: number }[];
  stats: AnalysisStats;
}
