import { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import Fuse from 'fuse.js';
import { Box, FileCode2, Play, Settings2 } from 'lucide-react';
import { useStore } from '../store';
import { KIND_LABEL, symbolLabel } from '../lib/graphIndex';
import { Kbd } from './ui';

interface Item {
  id: string;
  group: 'Perintah' | 'File' | 'Fungsi & kelas';
  label: string;
  sub?: string;
  run: () => void;
}

/** Ctrl/Cmd + K: fuzzy navigation to any file/function plus every UI action. */
export function CommandPalette() {
  const s = useStore();
  const { paletteOpen, setPaletteOpen, result } = s;
  const [q, setQ] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, setPaletteOpen]);
  useEffect(() => {
    if (!paletteOpen) setQ('');
  }, [paletteOpen]);

  const items = useMemo<Item[]>(() => {
    const cmds: Item[] = [
      { id: 'c-graph', group: 'Perintah', label: 'Tampilan: Graf', run: () => s.setView('graph') },
      { id: 'c-tree', group: 'Perintah', label: 'Tampilan: Pohon', run: () => s.setView('tree') },
      { id: 'c-table', group: 'Perintah', label: 'Tampilan: Tabel', run: () => s.setView('table') },
      { id: 'c-mod', group: 'Perintah', label: 'Level: Graf modul', run: () => s.setLevel('module') },
      { id: 'c-fn', group: 'Perintah', label: 'Level: Call graph (fungsi)', run: () => s.setLevel('function') },
      { id: 'c-cycles', group: 'Perintah', label: 'Tampilkan dependensi melingkar', run: () => s.setSidebarTab('cycles') },
      { id: 'c-rules', group: 'Perintah', label: 'Tampilkan pelanggaran aturan arsitektur', run: () => s.setSidebarTab('rules') },
      { id: 'c-overview', group: 'Perintah', label: 'Tampilkan ringkasan proyek', run: () => s.setSidebarTab('overview') },
      { id: 'c-fit', group: 'Perintah', label: 'Paskan graf ke layar', run: () => { s.setView('graph'); s.sendGraphCommand('fit'); } },
      { id: 'c-png', group: 'Perintah', label: 'Ekspor graf sebagai PNG', run: () => { s.setView('graph'); setTimeout(() => s.sendGraphCommand('png'), 50); } },
      { id: 'c-scope', group: 'Perintah', label: 'Tampilkan seluruh proyek (reset cakupan)', run: () => s.setScope('') },
      { id: 'c-clear', group: 'Perintah', label: 'Hapus pilihan & sorotan', run: () => { s.select(null); s.setHighlightCycle(null); s.setTrace(null); } },
      { id: 'c-type', group: 'Perintah', label: s.filters.hideTypeOnly ? 'Tampilkan import type' : 'Sembunyikan import type', run: () => s.setFilters({ hideTypeOnly: !s.filters.hideTypeOnly }) },
      { id: 'c-reanalyze', group: 'Perintah', label: 'Analisis ulang proyek', run: () => void s.analyze() },
      { id: 'c-theme', group: 'Perintah', label: s.dark ? 'Mode terang' : 'Mode gelap', run: () => s.toggleDark() },
    ];
    if (s.selected && s.index?.symbols.has(s.selected)) {
      const id = s.selected;
      cmds.unshift(
        { id: 'c-trace', group: 'Perintah', label: 'Jejak pemanggilan dari simbol terpilih', run: () => s.setTrace({ root: id, direction: 'callees', depth: 4 }) },
        { id: 'c-callers', group: 'Perintah', label: 'Tampilkan pemanggil simbol terpilih', run: () => s.setTrace({ root: id, direction: 'callers', depth: 4 }) },
      );
    }
    if (!result) return cmds;
    const folders = (s.index?.folders ?? []).map<Item>((f) => ({ id: `d-${f}`, group: 'Perintah', label: `Batasi cakupan ke ${f}/`, run: () => s.setScope(f) }));
    const files = result.modules.map<Item>((m) => ({ id: m.id, group: 'File', label: m.name, sub: m.id, run: () => { s.setLevel('module'); s.select(m.id); } }));
    const syms = result.symbols.map<Item>((x) => ({ id: x.id, group: 'Fungsi & kelas', label: symbolLabel(x), sub: `${KIND_LABEL[x.kind]} · ${x.module}`, run: () => { s.setLevel('function'); s.select(x.id); } }));
    return [...cmds, ...folders, ...files, ...syms];
  }, [s, result]);

  const fuse = useMemo(() => new Fuse(items, { keys: [{ name: 'label', weight: 3 }, 'sub'], threshold: 0.4, ignoreLocation: true }), [items]);
  const shown = useMemo(() => {
    if (!q.trim()) return items.filter((i) => i.group === 'Perintah' && !i.id.startsWith('d-'));
    return fuse.search(q.trim(), { limit: 40 }).map((r) => r.item);
  }, [q, items, fuse]);

  if (!paletteOpen) return null;
  // Groups appear in the order of their best fuzzy match.
  const groupOrder = [...new Set(shown.map((i) => i.group))];
  const groups = groupOrder.map((g) => [g, shown.filter((i) => i.group === g)] as const);
  const icon = (g: Item['group']) => (g === 'Perintah' ? <Play className="size-3.5" /> : g === 'File' ? <FileCode2 className="size-3.5" /> : <Box className="size-3.5" />);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[12vh]" onMouseDown={() => setPaletteOpen(false)}>
      <Command shouldFilter={false} label="Command palette" className="w-[620px] max-w-[92vw] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Settings2 className="size-4 text-ink-3" />
          <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Ketik nama file, fungsi, folder, atau perintah…" className="h-11 flex-1 bg-transparent text-[14px] outline-none" />
          <Kbd>Esc</Kbd>
        </div>
        <Command.List className="scroll-thin max-h-[420px] overflow-y-auto p-1.5">
          <Command.Empty className="p-4 text-center text-[13px] text-ink-3">Tidak ada hasil.</Command.Empty>
          {groups.map(([g, list]) => (
            <Command.Group key={g} heading={g} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-3">
              {list.map((i) => (
                <Command.Item
                  key={i.id}
                  value={i.id}
                  onSelect={() => {
                    i.run();
                    setPaletteOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]"
                >
                  <span className="text-ink-3">{icon(i.group)}</span>
                  <span className={i.group === 'Perintah' ? '' : 'font-mono text-[12.5px]'}>{i.label}</span>
                  {i.sub && <span className="truncate text-[11px] text-ink-3">{i.sub}</span>}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
        </Command.List>
      </Command>
    </div>
  );
}
