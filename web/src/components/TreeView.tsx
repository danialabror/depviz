import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, RotateCcw } from 'lucide-react';
import { useStore } from '../store';
import { inScope, KIND_LABEL, moduleMetrics, neighbors, symbolLabel, type GraphIndex, type Level } from '../lib/graphIndex';
import type { ModuleNode } from '../types';
import { cx, Pill, Segmented } from './ui';

interface FolderNode {
  name: string;
  path: string;
  folders: FolderNode[];
  files: ModuleNode[];
  count: number;
}

function buildTree(modules: ModuleNode[]): FolderNode {
  const root: FolderNode = { name: '', path: '', folders: [], files: [], count: 0 };
  for (const m of modules) {
    const parts = m.folder === '.' ? [] : m.folder.split('/');
    let cur = root;
    cur.count++;
    parts.forEach((p, i) => {
      const path = parts.slice(0, i + 1).join('/');
      let next = cur.folders.find((f) => f.path === path);
      if (!next) {
        next = { name: p, path, folders: [], files: [], count: 0 };
        cur.folders.push(next);
      }
      next.count++;
      cur = next;
    });
    cur.files.push(m);
  }
  const sort = (f: FolderNode) => {
    f.folders.sort((a, b) => a.name.localeCompare(b.name));
    f.files.sort((a, b) => a.name.localeCompare(b.name));
    f.folders.forEach(sort);
  };
  sort(root);
  return root;
}

export function TreeView() {
  const { result, index, scope, selected, select, level } = useStore();
  const [open, setOpen] = useState<Set<string>>(() => new Set(['', 'src']));
  const [openFiles, setOpenFiles] = useState<Set<string>>(new Set());
  const tree = useMemo(() => (result ? buildTree(result.modules.filter((m) => inScope(m.id, scope))) : null), [result, scope]);
  if (!result || !index || !tree) return null;

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setter(next);
  };

  const renderFolder = (f: FolderNode, depth: number): React.ReactNode => {
    const isOpen = open.has(f.path) || depth === 0;
    return (
      <div key={f.path || 'root'}>
        {depth > 0 && (
          <button className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[13px] hover:bg-panel-2" style={{ paddingLeft: depth * 14 }} onClick={() => toggle(open, setOpen, f.path)}>
            {isOpen ? <ChevronDown className="size-3.5 text-ink-3" /> : <ChevronRight className="size-3.5 text-ink-3" />}
            {isOpen ? <FolderOpen className="size-4 text-accent" /> : <Folder className="size-4 text-accent" />}
            <span className="font-medium">{f.name}</span>
            <span className="ml-auto text-[11px] text-ink-3">{f.count} file</span>
          </button>
        )}
        {isOpen && (
          <>
            {f.folders.map((sub) => renderFolder(sub, depth + 1))}
            {f.files.map((m) => {
              const metrics = moduleMetrics(index, m.id);
              const fileOpen = openFiles.has(m.id);
              const syms = m.symbols.map((id) => index.symbols.get(id)!).filter(Boolean);
              return (
                <div key={m.id}>
                  <div
                    className={cx('group flex items-center gap-1.5 rounded px-2 py-1 text-[13px] hover:bg-panel-2', selected === m.id && 'bg-accent-soft')}
                    style={{ paddingLeft: (depth + 1) * 14 }}
                  >
                    <button onClick={() => toggle(openFiles, setOpenFiles, m.id)} className="text-ink-3" aria-label="Buka simbol" disabled={!syms.length}>
                      {syms.length ? fileOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" /> : <span className="inline-block w-3.5" />}
                    </button>
                    <FileCode2 className="size-4 text-ink-3" />
                    <button className="truncate text-left" onClick={() => select(m.id)}>
                      {m.name}
                    </button>
                    {m.isEntry && <Pill className="!text-accent">titik masuk</Pill>}
                    {index.cyclesByNode.get(m.id)?.some((c) => c.level === 'module' && !c.typeOnly) && <Pill className="!text-[#e0442e]">siklus</Pill>}
                    <span className="ml-auto shrink-0 text-[11px] text-ink-3" title="dipakai oleh / bergantung pada">
                      ↓{metrics.fanIn} ↑{metrics.fanOut} · {syms.length} simbol
                    </span>
                  </div>
                  {fileOpen &&
                    syms.map((sym) => (
                      <button
                        key={sym.id}
                        onClick={() => select(sym.id)}
                        className={cx('flex w-full items-center gap-2 rounded px-2 py-0.5 text-left text-[12px] hover:bg-panel-2', selected === sym.id && 'bg-accent-soft')}
                        style={{ paddingLeft: (depth + 2) * 14 + 18 }}
                      >
                        <span className="font-mono">{symbolLabel(sym)}</span>
                        <span className="text-ink-3">{KIND_LABEL[sym.kind]}</span>
                        <span className="ml-auto text-[11px] text-ink-3">baris {sym.startLine}</span>
                      </button>
                    ))}
                </div>
              );
            })}
          </>
        )}
      </div>
    );
  };

  const depLevel: Level = selected && index.symbols.has(selected) ? 'function' : 'module';
  return (
    <div className="grid h-full grid-cols-1 bg-panel lg:grid-cols-2">
      <div className="scroll-thin min-h-0 overflow-auto border-line p-2 lg:border-r">
        <div className="px-2 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Struktur proyek</div>
        {renderFolder(tree, 0)}
      </div>
      <div className="scroll-thin min-h-0 overflow-auto p-2">
        {selected && (index.modules.has(selected) || index.symbols.has(selected)) ? (
          <DependencyTree key={selected + level} root={selected} level={depLevel} index={index} />
        ) : (
          <p className="p-4 text-[13px] text-ink-3">Pilih file atau fungsi untuk melihat pohon dependensinya.</p>
        )}
      </div>
    </div>
  );
}

function DependencyTree({ root, level, index }: { root: string; level: Level; index: GraphIndex }) {
  const { select, filters } = useStore();
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [expanded, setExpanded] = useState<Set<string>>(new Set([root + '|0']));

  const label = (id: string) => (level === 'module' ? id : index.symbols.get(id) ? `${symbolLabel(index.symbols.get(id)!)}  ·  ${index.symbols.get(id)!.module}` : id);

  const renderNode = (id: string, depth: number, path: string[]): React.ReactNode => {
    const key = `${path.join('>')}>${id}|${depth}`;
    const isRoot = depth === 0;
    const repeated = path.includes(id);
    const children = repeated ? [] : [...new Set(neighbors(index, level, id, dir, filters.hideTypeOnly))].sort();
    const isOpen = isRoot || expanded.has(key);
    return (
      <div key={key}>
        <div className="flex items-center gap-1.5 rounded px-2 py-0.5 text-[13px] hover:bg-panel-2" style={{ paddingLeft: depth * 16 + 4 }}>
          {children.length ? (
            <button onClick={() => setExpanded((s) => (s.has(key) ? new Set([...s].filter((x) => x !== key)) : new Set(s).add(key)))} className="text-ink-3" aria-label="Buka">
              {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
          ) : (
            <span className="inline-block w-3.5" />
          )}
          <button onClick={() => select(id)} className={cx('truncate text-left font-mono text-[12px]', isRoot && 'font-semibold')}>
            {label(id)}
          </button>
          {repeated && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#e0442e]" title="Simpul ini sudah muncul di jalur yang sama — dependensi melingkar">
              <RotateCcw className="size-3" /> siklus
            </span>
          )}
          {!repeated && children.length > 0 && !isOpen && <span className="text-[11px] text-ink-3">{children.length}</span>}
        </div>
        {isOpen && depth < 12 && children.map((c) => renderNode(c, depth + 1, [...path, id]))}
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between px-2 pb-2 pt-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Pohon dependensi</span>
        <Segmented
          value={dir}
          onChange={setDir}
          options={[
            { value: 'out', label: level === 'module' ? 'Bergantung pada' : 'Memanggil' },
            { value: 'in', label: level === 'module' ? 'Digunakan oleh' : 'Dipanggil oleh' },
          ]}
        />
      </div>
      {renderNode(root, 0, [])}
    </div>
  );
}
