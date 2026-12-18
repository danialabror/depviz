import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CircleAlert, Compass, Flame, Gauge, ShieldCheck } from 'lucide-react';
import { useStore } from '../store';
import { moduleMetrics, SEVERITY_META, symbolLabel } from '../lib/graphIndex';
import type { ArchitectureRules, Severity } from '../types';
import { Button, cx, SectionTitle, Segmented, SeverityBadge } from './ui';

export function Sidebar() {
  const { sidebarTab, setSidebarTab, result } = useStore();
  if (!result) return null;
  const runtimeCycles = result.cycles.filter((c) => !(c.level === 'call' && c.severity === 'info')).length;
  return (
    <aside className="flex h-full flex-col bg-panel">
      <div className="flex gap-1 border-b border-line p-2">
        {(
          [
            ['overview', 'Ringkasan', null],
            ['cycles', 'Siklus', runtimeCycles],
            ['rules', 'Aturan', result.violations.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setSidebarTab(key)}
            className={cx('flex-1 rounded-md px-2 py-1.5 text-[13px] font-medium', sidebarTab === key ? 'bg-accent-soft text-ink' : 'text-ink-3 hover:bg-panel-2 hover:text-ink')}
          >
            {label}
            {count ? <span className="ml-1 rounded bg-panel-2 px-1 text-[11px] text-ink-2">{count}</span> : null}
          </button>
        ))}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-4">
        {sidebarTab === 'overview' && <Overview />}
        {sidebarTab === 'cycles' && <Cycles />}
        {sidebarTab === 'rules' && <Rules />}
      </div>
    </aside>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-line bg-panel-2 px-2.5 py-2">
      <div className="text-[17px] font-semibold tabular-nums">{typeof value === 'number' ? value.toLocaleString('id-ID') : value}</div>
      <div className="text-[11px] text-ink-3">{label}</div>
    </div>
  );
}

function Overview() {
  const { result, index, select, setLevel } = useStore();
  const data = useMemo(() => {
    if (!result || !index) return null;
    const withMetrics = result.modules.map((m) => ({ m, ...moduleMetrics(index, m.id) }));
    const entries = withMetrics.filter((x) => x.m.isEntry && x.fanOut > 0).sort((a, b) => b.fanOut - a.fanOut).slice(0, 6);
    const core = [...withMetrics].filter((x) => x.fanIn > 0).sort((a, b) => b.fanIn - a.fanIn).slice(0, 8);
    const hotFns = result.symbols
      .map((s) => ({ s, n: new Set((index.callIn.get(s.id) ?? []).map((e) => e.source)).size }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8);
    return { entries, core, hotFns };
  }, [result, index]);
  if (!result || !data) return null;
  const st = result.stats;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 p-3">
        <Stat label="File" value={st.files} />
        <Stat label="Fungsi/kelas" value={st.functionsAndClasses} />
        <Stat label="Dependensi modul" value={st.moduleEdges} />
        <Stat label="Dependensi fungsi" value={st.callEdges} />
        <Stat label="Baris kode" value={st.totalLoc} />
        <Stat label="Waktu analisis" value={st.timings.totalMs < 1000 ? `${Math.round(st.timings.totalMs)} ms` : `${(st.timings.totalMs / 1000).toFixed(2)} dtk`} />
      </div>
      <p className="px-4 text-[11px] text-ink-3">
        {result.tsconfig ? `Konfigurasi: ${result.tsconfig}` : 'Tanpa tsconfig/jsconfig'} · {st.unresolvedImports} import tak terselesaikan
      </p>

      <SectionTitle>
        <span className="inline-flex items-center gap-1.5">
          <Compass className="size-3.5" /> Mulai dari sini
        </span>
      </SectionTitle>
      <p className="px-4 pb-1 text-[12px] text-ink-3">Titik masuk: file yang tidak diimpor file lain, diurutkan dari yang paling banyak dependensinya.</p>
      {data.entries.map(({ m, fanOut }) => (
        <button key={m.id} onClick={() => { setLevel('module'); select(m.id); }} className="flex w-full items-center gap-2 px-4 py-1 text-left text-[12px] hover:bg-panel-2">
          <span className="truncate font-mono">{m.id}</span>
          <span className="ml-auto shrink-0 text-ink-3">↑{fanOut}</span>
        </button>
      ))}

      <SectionTitle>
        <span className="inline-flex items-center gap-1.5">
          <Flame className="size-3.5" /> Modul inti
        </span>
      </SectionTitle>
      <p className="px-4 pb-1 text-[12px] text-ink-3">Paling banyak dipakai — perubahan di sini berdampak luas.</p>
      {data.core.map(({ m, fanIn }) => (
        <button key={m.id} onClick={() => { setLevel('module'); select(m.id); }} className="flex w-full items-center gap-2 px-4 py-1 text-left text-[12px] hover:bg-panel-2">
          <span className="truncate font-mono">{m.id}</span>
          <span className="ml-auto shrink-0 text-ink-3">↓{fanIn}</span>
        </button>
      ))}

      <SectionTitle>
        <span className="inline-flex items-center gap-1.5">
          <Gauge className="size-3.5" /> Fungsi paling sering dipanggil
        </span>
      </SectionTitle>
      {data.hotFns.map(({ s, n }) => (
        <button key={s.id} onClick={() => { setLevel('function'); select(s.id); }} className="flex w-full items-center gap-2 px-4 py-1 text-left text-[12px] hover:bg-panel-2">
          <span className="truncate font-mono">{symbolLabel(s)}</span>
          <span className="truncate text-ink-3">{s.module.split('/').pop()}</span>
          <span className="ml-auto shrink-0 text-ink-3">{n}×</span>
        </button>
      ))}
    </>
  );
}

function Cycles() {
  const { result, highlightCycle, setHighlightCycle, setLevel, setView, select } = useStore();
  const [level, setCycleLevel] = useState<'module' | 'call'>('module');
  if (!result) return null;
  const list = result.cycles.filter((c) => c.level === level);
  const counts = (Object.keys(SEVERITY_META) as Severity[]).map((sv) => [sv, list.filter((c) => c.severity === sv).length] as const).filter(([, n]) => n > 0);
  return (
    <>
      <div className="flex items-center justify-between p-3">
        <Segmented
          value={level}
          onChange={(v) => setCycleLevel(v)}
          options={[
            { value: 'module', label: `Modul (${result.cycles.filter((c) => c.level === 'module').length})` },
            { value: 'call', label: `Fungsi (${result.cycles.filter((c) => c.level === 'call').length})` },
          ]}
        />
      </div>
      {counts.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2">
          {counts.map(([sv, n]) => (
            <span key={sv} className="text-[12px] text-ink-2">
              <SeverityBadge severity={sv} /> {n}
            </span>
          ))}
        </div>
      )}
      {list.length === 0 && (
        <p className="flex items-center gap-2 px-4 py-6 text-[13px] text-ink-2">
          <CheckCircle2 className="size-4 text-accent" /> Tidak ada dependensi melingkar pada level ini.
        </p>
      )}
      {list.map((c) => (
        <button
          key={c.id}
          onClick={() => {
            const on = highlightCycle !== c.id;
            setHighlightCycle(on ? c.id : null);
            if (on) {
              setLevel(c.level === 'module' ? 'module' : 'function');
              setView('graph');
              select(null);
            }
          }}
          className={cx('mx-3 mb-2 block w-[calc(100%-1.5rem)] rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-panel-2', highlightCycle === c.id ? 'border-accent bg-accent-soft/40' : 'border-line')}
        >
          <div className="flex items-center gap-2">
            <SeverityBadge severity={c.severity} />
            <span className="text-[11px] text-ink-3">{c.nodes.length} {c.level === 'module' ? 'modul' : 'fungsi'}</span>
            {c.typeOnly && <span className="text-[11px] text-ink-3">· hanya import type</span>}
          </div>
          <div className="mt-1.5 space-y-0.5 font-mono text-[11.5px] leading-snug text-ink-2">
            {c.path.map((n, i) => (
              <div key={i} className="truncate">
                {i > 0 && <span className="text-ink-3">→ </span>}
                {c.level === 'call' ? n.split('#')[1] + ' ' : ''}
                <span className={c.level === 'call' ? 'text-ink-3' : ''}>{c.level === 'call' ? `(${n.split('#')[0].split('/').pop()})` : n}</span>
              </div>
            ))}
          </div>
          <div className="mt-1.5 text-[11.5px] text-ink-3">{c.reason}</div>
        </button>
      ))}
      <p className="px-4 pt-2 text-[11px] leading-relaxed text-ink-3">
        Klasifikasi: <b>Kritis</b> ≥ 6 modul · <b>Tinggi</b> 3–5 modul atau lintas folder · <b>Sedang</b> 2 modul satu folder · <b>Rendah</b> hanya melalui import type · <b>Info</b> rekursi langsung.
      </p>
    </>
  );
}

const RULES_TEMPLATE: ArchitectureRules = {
  layers: [
    { name: 'ui', pattern: 'src/components/**' },
    { name: 'services', pattern: 'src/services/**' },
    { name: 'utils', pattern: 'src/utils/**' },
  ],
  rules: [
    { name: 'Utils harus independen', from: 'utils', disallow: ['services', 'ui'] },
    { type: 'no-circular', minSeverity: 'medium' },
    { type: 'max-dependencies', max: 10, severity: 'warning' },
  ],
};

function Rules() {
  const { result, updateRules, select, setLevel } = useStore();
  const [text, setText] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setText(result?.rules ? JSON.stringify(result.rules, null, 2) : '');
  }, [result?.root, result?.rules]);

  if (!result) return null;
  const grouped = new Map<string, typeof result.violations>();
  for (const v of result.violations) grouped.set(v.rule, [...(grouped.get(v.rule) ?? []), v]);

  const apply = async (save: boolean) => {
    setStatus(null);
    let parsed: ArchitectureRules | null = null;
    if (text.trim()) {
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        setProblems([`JSON tidak valid: ${(e as Error).message}`]);
        return;
      }
    }
    const res = await updateRules(parsed, save);
    if (!res.ok) setProblems(res.problems ?? [res.error ?? 'Gagal']);
    else {
      setProblems([]);
      setStatus(save ? 'Disimpan ke depviz.rules.json' : 'Aturan diterapkan');
    }
  };

  return (
    <>
      <SectionTitle right={<span className="text-[11px] text-ink-3">{result.rulesSource ?? 'tidak ada aturan'}</span>}>Pelanggaran</SectionTitle>
      {result.rules?.rules?.length ? (
        result.violations.length === 0 ? (
          <p className="flex items-center gap-2 px-4 pb-2 text-[13px] text-ink-2">
            <ShieldCheck className="size-4 text-accent" /> Semua aturan arsitektur terpenuhi.
          </p>
        ) : (
          [...grouped].map(([rule, list]) => (
            <div key={rule} className="mx-3 mb-2 rounded-lg border border-line">
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                <CircleAlert className={cx('size-3.5', list[0].severity === 'error' ? 'text-[#e0442e]' : 'text-[#e38a12]')} />
                <span className="text-[12px] font-semibold">{rule}</span>
                <span className="ml-auto text-[11px] text-ink-3">{list.length}</span>
              </div>
              {list.slice(0, 30).map((v, i) => (
                <button key={i} onClick={() => { setLevel('module'); select(v.source); }} className="block w-full px-3 py-1 text-left text-[11.5px] text-ink-2 hover:bg-panel-2">
                  {v.message}
                </button>
              ))}
              {list.length > 30 && <p className="px-3 py-1 text-[11px] text-ink-3">+{list.length - 30} lainnya</p>}
            </div>
          ))
        )
      ) : (
        <p className="px-4 pb-2 text-[12px] text-ink-3">Belum ada aturan. Tulis aturan di bawah atau tambahkan file depviz.rules.json di root proyek.</p>
      )}

      <SectionTitle right={!text.trim() && <Button onClick={() => setText(JSON.stringify(RULES_TEMPLATE, null, 2))}>Pakai templat</Button>}>Editor aturan</SectionTitle>
      <div className="px-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          className="h-64 w-full resize-y rounded-md border border-line bg-panel-2 p-2 font-mono text-[11.5px] leading-relaxed outline-none focus:border-accent"
          placeholder='{ "layers": [...], "rules": [...] }'
          aria-label="Aturan arsitektur (JSON)"
        />
        {problems.map((p, i) => (
          <p key={i} className="text-[12px] text-[#e0442e]">
            {p}
          </p>
        ))}
        {status && <p className="text-[12px] text-accent">{status}</p>}
        <div className="mt-2 flex gap-2">
          <Button variant="primary" onClick={() => apply(false)}>
            Validasi
          </Button>
          <Button variant="outline" onClick={() => apply(true)} disabled={!text.trim()}>
            Simpan ke proyek
          </Button>
        </div>
        <details className="mt-3 text-[11.5px] text-ink-3">
          <summary className="cursor-pointer">Format aturan</summary>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li><code>layers</code>: nama kelompok file + pola glob.</li>
            <li><code>{'{ from, disallow: [...] }'}</code>: larang <code>from</code> mengimpor target.</li>
            <li><code>{'{ from, allow: [...] }'}</code>: <code>from</code> hanya boleh mengimpor target ini.</li>
            <li><code>{'{ type: "no-circular", minSeverity }'}</code>: larang siklus mulai tingkat tertentu.</li>
            <li><code>{'{ type: "max-dependencies", max }'}</code>: batasi jumlah dependensi per file.</li>
            <li><code>{'{ type: "no-orphans" }'}</code>: tandai file yang tidak terhubung.</li>
            <li><code>severity</code>: <code>error</code> (bawaan) atau <code>warning</code>.</li>
          </ul>
        </details>
      </div>
    </>
  );
}
