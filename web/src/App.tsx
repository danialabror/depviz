import { Loader2, Network, Route, ShieldAlert, TriangleAlert } from 'lucide-react';
import { StoreProvider, useStore } from './store';
import { Header, Logo } from './components/Header';
import { Toolbar } from './components/Toolbar';
import { Sidebar } from './components/Sidebar';
import { GraphView } from './components/GraphView';
import { TreeView } from './components/TreeView';
import { TableView } from './components/TableView';
import { DetailPanel } from './components/DetailPanel';
import { CommandPalette } from './components/CommandPalette';
import { FolderBrowser } from './components/FolderBrowser';
import { Button } from './components/ui';

function Welcome() {
  const { projectPath, setProjectPath, analyze, loading, error } = useStore();
  return (
    <div className="scroll-thin flex h-full items-start justify-center overflow-y-auto px-4 py-12">
      <div className="w-full max-w-2xl">
        <Logo />
        <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight">Pahami struktur basis kode sebelum mengubahnya.</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          Analisis statis proyek JavaScript/TypeScript menjadi graf dependensi interaktif: graf modul, call graph, jejak pemanggilan, dependensi melingkar, dan aturan arsitektur. Semua berjalan secara lokal tanpa internet.
        </p>
        <form
          className="mt-8 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void analyze();
          }}
        >
          <input
            value={projectPath}
            onChange={(e) => setProjectPath(e.target.value)}
            placeholder="/path/ke/proyek"
            className="h-10 flex-1 rounded-md border border-line bg-panel px-3 font-mono text-[13px] outline-none focus:border-accent"
            aria-label="Path proyek"
            autoFocus
          />
          <Button type="submit" variant="primary" className="!h-10 !px-4" disabled={loading || !projectPath.trim()}>
            {loading && <Loader2 className="size-4 animate-spin" />} Analisis
          </Button>
        </form>
        {error && (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] text-[#e0442e]">
            <TriangleAlert className="size-4" /> {error}
          </p>
        )}
        <p className="mb-2 mt-6 text-[12px] font-semibold uppercase tracking-wider text-ink-3">Atau pilih folder</p>
        <FolderBrowser
          start={projectPath}
          onPick={(p) => {
            setProjectPath(p);
            void analyze(p);
          }}
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            { icon: Network, title: 'Graf modul & fungsi', text: 'Lihat file mana bergantung pada file mana, lalu turun ke pemanggilan antar-fungsi.' },
            { icon: Route, title: 'Jejak pemanggilan', text: 'Ikuti alur sebuah fitur dari titik masuk sampai fungsi terdalam.' },
            { icon: ShieldAlert, title: 'Siklus & aturan', text: 'Temukan dependensi melingkar dan pelanggaran arsitektur beserta tingkat keparahannya.' },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-lg border border-line bg-panel p-4">
              <Icon className="size-5 text-accent" />
              <div className="mt-2 text-[14px] font-semibold">{title}</div>
              <p className="mt-1 text-[13px] text-ink-2">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Workspace() {
  const { view, selected, index, error, loading } = useStore();
  const hasDetail = !!selected && !!index && (index.modules.has(selected) || index.symbols.has(selected));
  return (
    <div className="flex min-h-0 flex-1">
      <div className="hidden w-72 shrink-0 border-r border-line md:block">
        <Sidebar />
      </div>
      <main className="flex min-w-0 flex-1 flex-col">
        <Toolbar />
        {error && <div className="border-b border-line bg-[#e0442e14] px-3 py-1.5 text-[12px] text-[#e0442e]">{error}</div>}
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            {view === 'graph' && <GraphView />}
            {view === 'tree' && <TreeView />}
            {view === 'table' && <TableView />}
          </div>
          {loading && (
            <div className="absolute inset-0 grid place-items-center bg-bg/60">
              <Loader2 className="size-6 animate-spin text-accent" />
            </div>
          )}
        </div>
      </main>
      {hasDetail && (
        <div className="w-[400px] shrink-0 border-l border-line max-lg:absolute max-lg:inset-y-12 max-lg:right-0 max-lg:z-20 max-lg:shadow-xl">
          <DetailPanel />
        </div>
      )}
    </div>
  );
}

function Shell() {
  const { result } = useStore();
  return (
    <div className="flex h-full flex-col">
      {result && <Header />}
      {result ? <Workspace /> : <Welcome />}
      <CommandPalette />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
