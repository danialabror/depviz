import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import Fuse from 'fuse.js';
import { useStore } from '../store';
import { inScope, KIND_LABEL, moduleMetrics, SEVERITY_META, symbolLabel, symbolMetrics } from '../lib/graphIndex';
import { cx } from './ui';

type Row = Record<string, string | number | boolean> & { id: string };
interface Column {
  key: string;
  label: string;
  numeric?: boolean;
  mono?: boolean;
  title?: string;
}

const MODULE_COLUMNS: Column[] = [
  { key: 'path', label: 'File', mono: true },
  { key: 'loc', label: 'Baris', numeric: true },
  { key: 'symbols', label: 'Simbol', numeric: true },
  { key: 'fanIn', label: 'Dipakai oleh', numeric: true, title: 'Jumlah modul yang mengimpor file ini (fan-in)' },
  { key: 'fanOut', label: 'Bergantung pada', numeric: true, title: 'Jumlah modul yang diimpor file ini (fan-out)' },
  { key: 'externals', label: 'Paket eksternal', numeric: true },
  { key: 'cycle', label: 'Siklus' },
  { key: 'violations', label: 'Pelanggaran', numeric: true },
];

const SYMBOL_COLUMNS: Column[] = [
  { key: 'name', label: 'Nama', mono: true },
  { key: 'kind', label: 'Jenis' },
  { key: 'path', label: 'File', mono: true },
  { key: 'line', label: 'Baris', numeric: true },
  { key: 'calls', label: 'Memanggil', numeric: true },
  { key: 'calledBy', label: 'Dipanggil oleh', numeric: true },
  { key: 'exported', label: 'Diekspor' },
];

export function TableView() {
  const { result, index, level, scope, selected, select, filters } = useStore();
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: 'fanIn', desc: true });
  const [query, setQuery] = useState('');

  const { rows, columns } = useMemo(() => {
    if (!result || !index) return { rows: [] as Row[], columns: [] as Column[] };
    if (level === 'module') {
      const rows: Row[] = result.modules
        .filter((m) => inScope(m.id, scope))
        .map((m) => {
          const { fanIn, fanOut } = moduleMetrics(index, m.id);
          const cyc = (index.cyclesByNode.get(m.id) ?? []).filter((c) => c.level === 'module').sort((a, b) => SEVERITY_META[a.severity].rank - SEVERITY_META[b.severity].rank)[0];
          return { id: m.id, path: m.id, loc: m.loc, symbols: m.symbols.length, fanIn, fanOut, externals: m.externals.length, cycle: cyc ? SEVERITY_META[cyc.severity].label : '', violations: index.violationsByModule.get(m.id)?.length ?? 0 };
        });
      return { rows, columns: MODULE_COLUMNS };
    }
    const rows: Row[] = result.symbols
      .filter((x) => inScope(x.module, scope) && filters.kinds[x.kind])
      .map((x) => {
        const { calls, calledBy } = symbolMetrics(index, x.id);
        return { id: x.id, name: symbolLabel(x), kind: KIND_LABEL[x.kind], path: x.module, line: x.startLine, calls, calledBy, exported: x.exported ? 'ya' : '' };
      });
    return { rows, columns: SYMBOL_COLUMNS };
  }, [result, index, level, scope, filters.kinds]);

  const fuse = useMemo(() => new Fuse(rows, { keys: level === 'module' ? ['path'] : ['name', 'path'], threshold: 0.35, ignoreLocation: true }), [rows, level]);
  const sortKey = columns.some((c) => c.key === sort.key) ? sort.key : level === 'module' ? 'fanIn' : 'calledBy';

  const visible = useMemo(() => {
    const filtered = query.trim() ? fuse.search(query.trim()).map((r) => r.item) : rows;
    if (query.trim()) return filtered; // keep relevance order while searching
    return [...filtered].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return sort.desc ? -cmp : cmp;
    });
  }, [rows, fuse, query, sortKey, sort.desc]);

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={level === 'module' ? 'Saring file (fuzzy)…' : 'Saring fungsi/kelas (fuzzy)…'}
          className="h-8 w-72 rounded-md border border-line bg-panel-2 px-2.5 text-[13px] outline-none focus:border-accent"
        />
        <span className="text-[12px] text-ink-3">
          {visible.length.toLocaleString('id-ID')} dari {rows.length.toLocaleString('id-ID')} baris
        </span>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-panel-2">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  title={c.title}
                  className={cx('cursor-pointer select-none border-b border-line px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-3 hover:text-ink', c.numeric && 'text-right')}
                  onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : !!c.numeric }))}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.label}
                    {sortKey === c.key && !query && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice(0, 2000).map((r) => (
              <tr key={r.id} onClick={() => select(r.id)} className={cx('cursor-pointer border-b border-line/60 hover:bg-panel-2', selected === r.id && 'bg-accent-soft')}>
                {columns.map((c) => (
                  <td key={c.key} className={cx('px-3 py-1.5', c.numeric && 'text-right tabular-nums', c.mono && 'font-mono text-[12px]', c.key === 'cycle' && !!r.cycle && 'font-medium text-[#e0442e]')}>
                    {String(r[c.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length > 2000 && <p className="p-3 text-center text-[12px] text-ink-3">Menampilkan 2.000 baris pertama — gunakan saringan untuk mempersempit.</p>}
      </div>
    </div>
  );
}
