import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Loader2, Moon, RefreshCw, Search, Sun } from 'lucide-react';
import { useStore } from '../store';
import { FolderBrowser } from './FolderBrowser';
import { Button, Kbd } from './ui';

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <img src="/favicon.svg" alt="" className="size-6" />
      <span className="text-[15px] font-semibold tracking-tight">DepViz</span>
    </div>
  );
}

export function Header() {
  const { projectPath, setProjectPath, analyze, loading, result, dark, toggleDark, setPaletteOpen } = useStore();
  const [browsing, setBrowsing] = useState(false);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!browsing) return;
    const close = (e: MouseEvent) => {
      if (pop.current && !pop.current.contains(e.target as Node)) setBrowsing(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [browsing]);

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <Logo />
      <form
        className="relative flex min-w-0 flex-1 items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void analyze();
        }}
      >
        <input
          value={projectPath}
          onChange={(e) => setProjectPath(e.target.value)}
          placeholder="/path/ke/proyek"
          className="h-8 min-w-0 max-w-xl flex-1 rounded-md border border-line bg-panel-2 px-2.5 font-mono text-[12px] outline-none focus:border-accent"
          aria-label="Path proyek"
        />
        <Button type="button" variant="outline" onClick={() => setBrowsing((b) => !b)} title="Pilih folder">
          <FolderOpen className="size-4" />
        </Button>
        <Button type="submit" variant="primary" disabled={loading || !projectPath.trim()}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {result ? 'Analisis ulang' : 'Analisis'}
        </Button>
        {browsing && (
          <div ref={pop} className="absolute left-0 top-10 z-30 w-[520px] max-w-[90vw] shadow-lg">
            <FolderBrowser
              start={projectPath}
              onPick={(p) => {
                setBrowsing(false);
                setProjectPath(p);
                void analyze(p);
              }}
            />
          </div>
        )}
      </form>
      <button onClick={() => setPaletteOpen(true)} className="hidden h-8 items-center gap-2 rounded-md border border-line bg-panel-2 px-2.5 text-[12px] text-ink-3 hover:text-ink md:flex">
        <Search className="size-3.5" /> Cari atau jalankan perintah <Kbd>Ctrl K</Kbd>
      </button>
      <Button onClick={toggleDark} title={dark ? 'Mode terang' : 'Mode gelap'} aria-label="Ganti tema">
        {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>
    </header>
  );
}
