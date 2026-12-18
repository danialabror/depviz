import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, Filter, Maximize2, Network, Rows3, Search, Shuffle, Workflow, FolderTree } from 'lucide-react';
import Fuse from 'fuse.js';
import { useStore } from '../store';
import { KIND_LABEL, symbolLabel } from '../lib/graphIndex';
import { Button, cx, Segmented } from './ui';

function ScopeBreadcrumb() {
  const { result, scope, setScope } = useStore();
  if (!result) return null;
  const parts = scope ? scope.split('/') : [];
  return (
    <nav aria-label="Cakupan" className="flex min-w-0 items-center gap-0.5 text-[12px] text-ink-3">
      <button onClick={() => setScope('')} className={cx('rounded px-1.5 py-0.5 hover:bg-panel-2 hover:text-ink', !scope && 'font-semibold text-ink')}>
        {result.projectName}
      </button>
      {parts.map((p, i) => {
        const path = parts.slice(0, i + 1).join('/');
        const last = i === parts.length - 1;
        return (
          <span key={path} className="inline-flex min-w-0 items-center gap-0.5">
            <ChevronRight className="size-3 shrink-0" />
            <button onClick={() => setScope(path)} className={cx('truncate rounded px-1.5 py-0.5 hover:bg-panel-2 hover:text-ink', last && 'font-semibold text-ink')}>
              {p}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

/** Fuzzy search box: jumps to a module or function. */
function SearchBox() {
  const { result, index, select, setLevel, setView, view } = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const items = useMemo(() => {
    if (!result) return [];
    return [
      ...result.modules.map((m) => ({ id: m.id, label: m.name, sub: m.id, type: 'module' as const })),
      ...result.symbols.map((s) => ({ id: s.id, label: symbolLabel(s), sub: `${KIND_LABEL[s.kind]} · ${s.module}`, type: 'symbol' as const })),
    ];
  }, [result]);
  const fuse = useMemo(() => new Fuse(items, { keys: [{ name: 'label', weight: 3 }, 'sub'], threshold: 0.4, ignoreLocation: true }), [items]);
  const hits = useMemo(() => (q.trim() ? fuse.search(q.trim(), { limit: 10 }).map((r) => r.item) : []), [fuse, q]);
  useEffect(() => setActive(0), [q]);
  const ref = useRef<HTMLInputElement>(null);

  const pick = (h: (typeof items)[number]) => {
    setLevel(h.type === 'module' ? 'module' : 'function');
    if (view === 'tree') setView('tree');
    select(h.id);
    setQ('');
    setOpen(false);
    ref.current?.blur();
  };
  if (!index) return null;
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1));
          if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          if (e.key === 'Enter' && hits[active]) pick(hits[active]);
          if (e.key === 'Escape') ref.current?.blur();
        }}
        placeholder="Cari file / fungsi…"
        className="h-8 w-40 rounded-md border border-line bg-panel-2 pl-7 pr-2 text-[13px] outline-none focus:border-accent 2xl:w-56"
        aria-label="Pencarian fuzzy"
      />
      {open && hits.length > 0 && (
        <div className="absolute right-0 top-9 z-30 w-[420px] overflow-hidden rounded-lg border border-line bg-panel shadow-lg">
          {hits.map((h, i) => (
            <button key={h.id} onMouseDown={() => pick(h)} onMouseEnter={() => setActive(i)} className={cx('flex w-full items-baseline gap-2 px-3 py-1.5 text-left', i === active && 'bg-accent-soft')}>
              <span className="shrink-0 font-mono text-[12.5px]">{h.label}</span>
              <span className="truncate text-[11px] text-ink-3">{h.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FilterMenu() {
  const { filters, setFilters, level } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const check = (label: string, value: boolean, onChange: (v: boolean) => void, hint?: string) => (
    <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-[13px] hover:bg-panel-2">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
      <span>
        {label}
        {hint && <span className="block text-[11px] text-ink-3">{hint}</span>}
      </span>
    </label>
  );
  const activeCount = [filters.clusterMode !== 'auto', filters.hideTypeOnly, filters.hideIsolated, !filters.groupByFolder, ...Object.values(filters.kinds).map((v) => !v)].filter(Boolean).length;
  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" onClick={() => setOpen((o) => !o)} active={activeCount > 0}>
        <Filter className="size-3.5" />
        <span className="hidden 2xl:inline">Filter</span>
        {activeCount ? ` ${activeCount}` : ''}
      </Button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-64 rounded-lg border border-line bg-panel py-1.5 shadow-lg">
          {level === 'module' && (
            <>
              <div className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Tampilan modul</div>
              {(
                [
                  ['auto', 'Otomatis', 'Ringkas per folder bila lebih dari 80 file'],
                  ['folders', 'Ringkas per folder', 'Satu simpul per folder; klik ganda untuk membuka'],
                  ['files', 'Semua file', 'Setiap file sebagai simpul'],
                ] as const
              ).map(([value, label, hint]) => (
                <label key={value} className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-[13px] hover:bg-panel-2">
                  <input type="radio" name="cluster-mode" checked={filters.clusterMode === value} onChange={() => setFilters({ clusterMode: value })} className="mt-0.5 accent-[var(--accent)]" />
                  <span>
                    {label}
                    <span className="block text-[11px] text-ink-3">{hint}</span>
                  </span>
                </label>
              ))}
              <div className="my-1 border-t border-line" />
            </>
          )}
          {check('Kelompokkan per folder/file', filters.groupByFolder, (v) => setFilters({ groupByFolder: v }))}
          {check('Sembunyikan simpul terisolasi', filters.hideIsolated, (v) => setFilters({ hideIsolated: v }), 'Simpul tanpa dependensi dalam cakupan')}
          {level === 'module' && check('Sembunyikan import type', filters.hideTypeOnly, (v) => setFilters({ hideTypeOnly: v }), 'Import yang hilang saat runtime')}
          {level === 'function' && (
            <>
              <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Jenis simbol</div>
              {(Object.keys(filters.kinds) as (keyof typeof filters.kinds)[]).map((k) =>
                check(KIND_LABEL[k], filters.kinds[k], (v) => setFilters({ kinds: { ...filters.kinds, [k]: v } })),
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Toolbar() {
  const { level, setLevel, view, setView, sendGraphCommand, trace } = useStore();
  return (
    <div className="border-b border-line bg-panel">
    <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
      <Segmented
        value={level}
        onChange={setLevel}
        options={[
          { value: 'module', label: 'Modul', title: 'Graf modul: dependensi antar-file (import/require)' },
          { value: 'function', label: 'Fungsi', title: 'Call graph: pemanggilan antar-fungsi/kelas' },
        ]}
      />
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'graph', label: <><Network className="size-3.5" /> Graf</> },
          { value: 'tree', label: <><FolderTree className="size-3.5" /> Pohon</> },
          { value: 'table', label: <><Rows3 className="size-3.5" /> Tabel</> },
        ]}
      />
      <div className="flex-1" />
      <SearchBox />
      <FilterMenu />
      {view === 'graph' && (
        <>
          <Button onClick={() => sendGraphCommand('fit')} title="Paskan graf ke layar">
            <Maximize2 className="size-4" />
          </Button>
          <Button onClick={() => sendGraphCommand('relayout')} title="Susun ulang tata letak">
            <Shuffle className="size-4" />
          </Button>
          <Button onClick={() => sendGraphCommand('png')} title="Ekspor PNG">
            <Download className="size-4" />
          </Button>
        </>
      )}
    </div>
    <div className="flex h-8 items-center px-2">
      {trace ? (
        <span className="inline-flex items-center gap-1 px-1.5 text-[12px] text-ink-3">
          <Workflow className="size-3.5" /> Mode jejak pemanggilan
        </span>
      ) : (
        <ScopeBreadcrumb />
      )}
    </div>
    </div>
  );
}
