import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AnalysisResult, ArchitectureRules, RuleViolation } from './types';
import { buildIndex, type Direction, type GraphIndex, type Level } from './lib/graphIndex';

export type View = 'graph' | 'tree' | 'table';
export type SidebarTab = 'overview' | 'cycles' | 'rules';

export interface Trace {
  root: string;
  direction: 'callees' | 'callers';
  depth: number;
}

export interface Filters {
  /** Module level: `auto` summarises folders when a scope has many files. */
  clusterMode: 'auto' | 'folders' | 'files';
  hideTypeOnly: boolean;
  groupByFolder: boolean;
  hideIsolated: boolean;
  kinds: Record<'function' | 'class' | 'method' | 'arrow', boolean>;
}

interface Store {
  result: AnalysisResult | null;
  index: GraphIndex | null;
  loading: boolean;
  error: string | null;
  projectPath: string;
  setProjectPath: (p: string) => void;
  analyze: (p?: string) => Promise<void>;
  updateRules: (rules: ArchitectureRules | null, save?: boolean) => Promise<{ ok: boolean; problems?: string[]; error?: string }>;

  view: View;
  setView: (v: View) => void;
  level: Level;
  setLevel: (l: Level) => void;
  sidebarTab: SidebarTab;
  setSidebarTab: (t: SidebarTab) => void;
  scope: string;
  setScope: (s: string) => void;

  selected: string | null;
  select: (id: string | null, opts?: { focus?: boolean }) => void;
  focusRequest: { id: string; n: number } | null;

  chainDirection: Direction;
  setChainDirection: (d: Direction) => void;
  chainDepth: number;
  setChainDepth: (d: number) => void;

  trace: Trace | null;
  setTrace: (t: Trace | null) => void;

  filters: Filters;
  setFilters: (f: Partial<Filters>) => void;

  highlightCycle: string | null;
  setHighlightCycle: (id: string | null) => void;

  paletteOpen: boolean;
  setPaletteOpen: (o: boolean) => void;
  dark: boolean;
  toggleDark: () => void;
  graphCommand: { type: 'fit' | 'png' | 'relayout'; n: number } | null;
  sendGraphCommand: (type: 'fit' | 'png' | 'relayout') => void;
}

const Ctx = createContext<Store | null>(null);

export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
};

const readPref = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
const writePref = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectPath, setProjectPath] = useState<string>(() => readPref('depviz.path', ''));
  const [view, setView] = useState<View>('graph');
  const [level, setLevelState] = useState<Level>('module');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('overview');
  const [scope, setScope] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);
  const [chainDirection, setChainDirection] = useState<Direction>('both');
  const [chainDepth, setChainDepth] = useState(1);
  const [trace, setTraceState] = useState<Trace | null>(null);
  const [filters, setFiltersState] = useState<Filters>({
    clusterMode: 'auto',
    hideTypeOnly: false,
    groupByFolder: true,
    hideIsolated: false,
    kinds: { function: true, class: true, method: true, arrow: true },
  });
  const [highlightCycle, setHighlightCycle] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(() => readPref('depviz.dark', window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false));
  const [graphCommand, setGraphCommand] = useState<Store['graphCommand']>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    writePref('depviz.dark', dark);
  }, [dark]);

  const index = useMemo(() => (result ? buildIndex(result) : null), [result]);

  // Restore an existing analysis (e.g. after a page reload) and the default project path.
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((h: { hasResult: boolean; defaultProject: string }) => {
        if (h.defaultProject && !readPref('depviz.path', '')) setProjectPath(h.defaultProject);
        if (h.hasResult) return fetch('/api/result').then((r) => (r.ok ? r.json() : null)).then((r) => r && setResult(r));
      })
      .catch(() => setError('Server lokal tidak dapat dihubungi.'));
  }, []);

  const analyze = useCallback(
    async (p?: string) => {
      const target = (p ?? projectPath).trim();
      if (!target) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: target }) });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Analisis gagal.');
        setResult(body);
        setProjectPath(target);
        writePref('depviz.path', target);
        setSelected(null);
        setTraceState(null);
        setScope('');
        setHighlightCycle(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [projectPath],
  );

  const updateRules = useCallback(async (rules: ArchitectureRules | null, save = false) => {
    const res = await fetch('/api/rules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules, save }) });
    const body = await res.json();
    if (!res.ok) return { ok: false, problems: body.problems as string[] | undefined, error: body.error as string };
    setResult((prev) => (prev ? { ...prev, rules: body.rules, rulesSource: body.rulesSource, violations: body.violations as RuleViolation[] } : prev));
    return { ok: true };
  }, []);

  const select = useCallback((id: string | null, opts?: { focus?: boolean }) => {
    setSelected(id);
    if (id && opts?.focus !== false) setFocusRequest((prev) => ({ id, n: (prev?.n ?? 0) + 1 }));
  }, []);

  const setLevel = useCallback(
    (l: Level) => {
      setLevelState(l);
      if (l === 'module') setTraceState(null);
      // keep the selection meaningful across levels
      setSelected((cur) => {
        if (!cur || !index) return cur;
        if (l === 'module' && index.symbols.has(cur)) return index.symbols.get(cur)!.module;
        if (l === 'function' && index.modules.has(cur)) return cur; // module selection still shows its file
        return cur;
      });
    },
    [index],
  );

  const setTrace = useCallback((t: Trace | null) => {
    setTraceState(t);
    if (t) {
      setLevelState('function');
      setView('graph');
      setSelected(t.root);
    }
  }, []);

  const value: Store = {
    result,
    index,
    loading,
    error,
    projectPath,
    setProjectPath,
    analyze,
    updateRules,
    view,
    setView,
    level,
    setLevel,
    sidebarTab,
    setSidebarTab,
    scope,
    setScope,
    selected,
    select,
    focusRequest,
    chainDirection,
    setChainDirection,
    chainDepth,
    setChainDepth,
    trace,
    setTrace,
    filters,
    setFilters: (f) => setFiltersState((prev) => ({ ...prev, ...f })),
    highlightCycle,
    setHighlightCycle,
    paletteOpen,
    setPaletteOpen,
    dark,
    toggleDark: () => setDark((d) => !d),
    graphCommand,
    sendGraphCommand: (type) => setGraphCommand((prev) => ({ type, n: (prev?.n ?? 0) + 1 })),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
