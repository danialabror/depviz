import { ChevronRight, CornerDownRight, GitBranch, Package, Route, X } from 'lucide-react';
import { useMemo } from 'react';
import { useStore } from '../store';
import { callTrace, KIND_LABEL, moduleMetrics, symbolLabel, type TraceNode } from '../lib/graphIndex';
import { CodePreview } from './CodePreview';
import { Button, cx, Pill, SectionTitle, Segmented, SeverityBadge } from './ui';

export function Breadcrumb({ id }: { id: string }) {
  const { result, index, setScope, select } = useStore();
  if (!result || !index) return null;
  const sym = index.symbols.get(id);
  const moduleId = sym ? sym.module : id;
  const parts = moduleId.split('/');
  const crumbs: { label: string; onClick?: () => void; title?: string }[] = [{ label: result.projectName, onClick: () => setScope(''), title: 'Seluruh proyek' }];
  parts.slice(0, -1).forEach((p, i) => {
    const folder = parts.slice(0, i + 1).join('/');
    crumbs.push({ label: p, onClick: () => setScope(folder), title: `Batasi tampilan ke ${folder}/` });
  });
  crumbs.push({ label: parts[parts.length - 1], onClick: sym ? () => select(moduleId) : undefined });
  if (sym) {
    const q = sym.qualifiedName.split('.');
    if (q.length > 1 && sym.parent) crumbs.push({ label: q[0], onClick: () => select(sym.parent!) });
    crumbs.push({ label: q[q.length - 1] });
  }
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-0.5 text-[12px] text-ink-3">
      {crumbs.map((c, i) => (
        <span key={i} className="inline-flex items-center gap-0.5">
          {i > 0 && <ChevronRight className="size-3" />}
          {c.onClick ? (
            <button className="rounded px-1 hover:bg-panel-2 hover:text-ink" onClick={c.onClick} title={c.title}>
              {c.label}
            </button>
          ) : (
            <span className="px-1 font-medium text-ink">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function LinkRow({ id, meta, onClick }: { id: string; meta?: React.ReactNode; onClick: () => void }) {
  const { index } = useStore();
  const sym = index?.symbols.get(id);
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2 px-4 py-1 text-left text-[12px] hover:bg-panel-2">
      <span className="truncate font-mono">{sym ? symbolLabel(sym) : id}</span>
      {sym && <span className="truncate text-ink-3">{sym.module}</span>}
      <span className="ml-auto flex shrink-0 items-center gap-1">{meta}</span>
    </button>
  );
}

function TraceTree({ node, depth = 0 }: { node: TraceNode; depth?: number }) {
  const { index, select } = useStore();
  const sym = index?.symbols.get(node.id);
  return (
    <div>
      {depth > 0 && (
        <button onClick={() => select(node.id)} className="flex w-full items-center gap-1.5 py-0.5 pr-4 text-left text-[12px] hover:bg-panel-2" style={{ paddingLeft: 16 + (depth - 1) * 14 }}>
          <CornerDownRight className="size-3 shrink-0 text-ink-3" />
          <span className="truncate font-mono">{sym ? symbolLabel(sym) : node.id}</span>
          {node.lines.length > 0 && <span className="shrink-0 text-[11px] text-ink-3">baris {node.lines.join(', ')}</span>}
          {node.recursive && <span className="shrink-0 text-[11px] text-[#e0442e]">↻ rekursif</span>}
          {node.truncated && <span className="shrink-0 text-[11px] text-ink-3">…</span>}
        </button>
      )}
      {node.children.map((c, i) => (
        <TraceTree key={c.id + i} node={c} depth={depth + 1} />
      ))}
    </div>
  );
}

export function DetailPanel() {
  const s = useStore();
  const { result, index, selected, select } = s;
  const traceData = useMemo(() => (s.trace && index ? callTrace(index, s.trace.root, s.trace.direction, s.trace.depth) : null), [s.trace, index]);
  if (!result || !index || !selected) return null;

  const mod = index.modules.get(selected);
  const sym = index.symbols.get(selected);
  if (!mod && !sym) return null;
  const nodeId = selected;
  const cycles = index.cyclesByNode.get(nodeId) ?? [];
  const chainLevel = sym ? 'function' : 'module';
  const chainControls = (
    <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
      <span className="text-[12px] text-ink-3">Sorot rantai</span>
      <Segmented
        value={s.chainDirection}
        onChange={s.setChainDirection}
        options={[
          { value: 'upstream', label: 'Hulu', title: 'Siapa saja yang bergantung pada simpul ini' },
          { value: 'downstream', label: 'Hilir', title: 'Apa saja yang dibutuhkan simpul ini' },
          { value: 'both', label: 'Keduanya' },
        ]}
      />
      <select className="h-7 rounded-md border border-line bg-panel-2 px-1.5 text-[12px]" value={s.chainDepth} onChange={(e) => s.setChainDepth(Number(e.target.value))} aria-label="Kedalaman rantai">
        <option value={1}>1 langkah</option>
        <option value={2}>2 langkah</option>
        <option value={3}>3 langkah</option>
        <option value={0}>semua</option>
      </select>
      {s.level !== chainLevel && <span className="text-[11px] text-ink-3">(tampilan {chainLevel === 'function' ? 'Fungsi' : 'Modul'})</span>}
    </div>
  );

  return (
    <aside className="scroll-thin flex h-full w-full flex-col overflow-y-auto bg-panel">
      <div className="sticky top-0 z-10 border-b border-line bg-panel px-4 pb-3 pt-3">
        <div className="mb-1.5 flex items-start justify-between gap-2">
          <Breadcrumb id={nodeId} />
          <button onClick={() => select(null)} className="rounded p-0.5 text-ink-3 hover:bg-panel-2" aria-label="Tutup detail">
            <X className="size-4" />
          </button>
        </div>
        <h2 className="break-all font-mono text-[15px] font-semibold">{sym ? symbolLabel(sym) : mod!.name}</h2>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {sym && <Pill>{KIND_LABEL[sym.kind]}</Pill>}
          {sym && <Pill>baris {sym.startLine}–{sym.endLine}</Pill>}
          {sym?.exported && <Pill>diekspor</Pill>}
          {mod && <Pill>{mod.language.toUpperCase()}</Pill>}
          {mod && <Pill>{mod.loc} baris</Pill>}
          {mod && <Pill>{mod.symbols.length} fungsi/kelas</Pill>}
          {mod?.isEntry && <Pill className="!text-accent">titik masuk</Pill>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sym && (
            <>
              <Button variant="outline" onClick={() => s.setTrace({ root: sym.id, direction: 'callees', depth: s.trace?.depth ?? 4 })}>
                <Route className="size-3.5" /> Jejak pemanggilan
              </Button>
              <Button variant="outline" onClick={() => s.setTrace({ root: sym.id, direction: 'callers', depth: s.trace?.depth ?? 4 })}>
                <GitBranch className="size-3.5" /> Pemanggil
              </Button>
            </>
          )}
          {mod && (
            <Button
              variant="outline"
              onClick={() => {
                s.setScope(mod.id);
                s.setLevel('function');
                s.setView('graph');
              }}
            >
              Lihat fungsi di file ini
            </Button>
          )}
          {!sym && !mod && null}
        </div>
      </div>

      {!s.trace && s.view === 'graph' && <div className="pt-3">{chainControls}</div>}

      {traceData && s.trace?.root === nodeId && (
        <>
          <SectionTitle>{s.trace.direction === 'callees' ? 'Jejak pemanggilan' : 'Rantai pemanggil'}</SectionTitle>
          <TraceTree node={traceData.tree} />
        </>
      )}

      {cycles.length > 0 && (
        <>
          <SectionTitle>Dependensi melingkar</SectionTitle>
          {cycles.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                s.setHighlightCycle(s.highlightCycle === c.id ? null : c.id);
                s.setSidebarTab('cycles');
                if (c.level === 'module' && s.level !== 'module') s.setLevel('module');
                if (c.level === 'call' && s.level !== 'function') s.setLevel('function');
              }}
              className={cx('mx-3 mb-1.5 block w-[calc(100%-1.5rem)] rounded-md border border-line px-3 py-2 text-left hover:bg-panel-2', s.highlightCycle === c.id && 'border-accent')}
            >
              <div className="flex items-center gap-2">
                <SeverityBadge severity={c.severity} />
                <span className="text-[12px] text-ink-2">{c.reason}</span>
              </div>
            </button>
          ))}
        </>
      )}

      {mod && (index.violationsByModule.get(mod.id)?.length ?? 0) > 0 && (
        <>
          <SectionTitle>Pelanggaran aturan arsitektur</SectionTitle>
          {index.violationsByModule.get(mod.id)!.map((v, i) => (
            <div key={i} className="mx-4 mb-1.5 rounded-md border-l-2 border-[#e38a12] bg-panel-2 px-3 py-1.5 text-[12px]">
              <div className="font-medium">{v.rule}</div>
              <div className="text-ink-2">{v.message}</div>
            </div>
          ))}
        </>
      )}

      {mod && (
        <>
          <SectionTitle right={<span className="text-[11px] text-ink-3">{moduleMetrics(index, mod.id).fanOut}</span>}>Bergantung pada</SectionTitle>
          {(index.modOut.get(mod.id) ?? []).map((e) => (
            <LinkRow
              key={e.target}
              id={e.target}
              onClick={() => select(e.target)}
              meta={
                <>
                  {e.typeOnly && <Pill>type</Pill>}
                  {e.kind !== 'import' && <Pill>{e.kind === 'dynamic' ? 'dinamis' : e.kind === 'reexport' ? 're-export' : 'require'}</Pill>}
                  <span className="max-w-32 truncate text-[11px] text-ink-3">{e.specifiers.join(', ')}</span>
                </>
              }
            />
          ))}
          {!(index.modOut.get(mod.id) ?? []).length && <p className="px-4 text-[12px] text-ink-3">Tidak mengimpor modul internal.</p>}
          <SectionTitle right={<span className="text-[11px] text-ink-3">{moduleMetrics(index, mod.id).fanIn}</span>}>Digunakan oleh</SectionTitle>
          {(index.modIn.get(mod.id) ?? []).map((e) => (
            <LinkRow key={e.source} id={e.source} onClick={() => select(e.source)} meta={e.typeOnly ? <Pill>type</Pill> : undefined} />
          ))}
          {!(index.modIn.get(mod.id) ?? []).length && <p className="px-4 text-[12px] text-ink-3">Tidak diimpor oleh modul lain — kemungkinan titik masuk.</p>}
          {mod.externals.length > 0 && (
            <>
              <SectionTitle>Paket eksternal</SectionTitle>
              <div className="flex flex-wrap gap-1.5 px-4">
                {mod.externals.map((x) => (
                  <Pill key={x}>
                    <Package className="mr-1 size-3" />
                    {x}
                  </Pill>
                ))}
              </div>
            </>
          )}
          {mod.symbols.length > 0 && (
            <>
              <SectionTitle>Fungsi & kelas</SectionTitle>
              {mod.symbols.map((id) => (
                <LinkRow key={id} id={id} onClick={() => select(id)} meta={<span className="text-[11px] text-ink-3">{KIND_LABEL[index.symbols.get(id)!.kind]}</span>} />
              ))}
            </>
          )}
          {mod.parseErrors.length > 0 && (
            <>
              <SectionTitle>Peringatan parser</SectionTitle>
              {mod.parseErrors.map((e, i) => (
                <p key={i} className="px-4 text-[12px] text-[#e38a12]">
                  {e}
                </p>
              ))}
            </>
          )}
        </>
      )}

      {sym && (
        <>
          <SectionTitle right={<span className="text-[11px] text-ink-3">{(index.callOut.get(sym.id) ?? []).length}</span>}>Memanggil</SectionTitle>
          {(index.callOut.get(sym.id) ?? []).map((e) => (
            <LinkRow key={e.target} id={e.target} onClick={() => select(e.target)} meta={<span className="text-[11px] text-ink-3">{e.kind === 'jsx' ? 'JSX · ' : e.kind === 'new' ? 'new · ' : e.kind === 'ref' ? 'ref · ' : ''}baris {e.lines.join(', ')}</span>} />
          ))}
          {!(index.callOut.get(sym.id) ?? []).length && <p className="px-4 text-[12px] text-ink-3">Tidak memanggil fungsi internal lain.</p>}
          <SectionTitle right={<span className="text-[11px] text-ink-3">{(index.callIn.get(sym.id) ?? []).length}</span>}>Dipanggil oleh</SectionTitle>
          {(index.callIn.get(sym.id) ?? []).map((e) => (
            <LinkRow key={e.source} id={e.source} onClick={() => select(e.source)} meta={<span className="text-[11px] text-ink-3">baris {e.lines.join(', ')}</span>} />
          ))}
          {!(index.callIn.get(sym.id) ?? []).length && <p className="px-4 text-[12px] text-ink-3">Tidak ditemukan pemanggil di dalam proyek.</p>}
        </>
      )}

      <SectionTitle>Pratinjau kode</SectionTitle>
      <div className="pb-4">
        <CodePreview
          module={sym ? sym.module : mod!.id}
          from={sym?.startLine}
          to={sym?.endLine}
          marks={sym ? (index.callOut.get(sym.id) ?? []).flatMap((e) => e.lines) : undefined}
        />
      </div>
    </aside>
  );
}
