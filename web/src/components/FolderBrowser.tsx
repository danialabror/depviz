import { useEffect, useState } from 'react';
import { ArrowUp, Folder, FolderGit2 } from 'lucide-react';

interface Listing {
  dir: string;
  parent: string | null;
  entries: { name: string; path: string; isProject: boolean }[];
}

/** Lets the user pick a project folder inside the server's allowed workspace. */
export function FolderBrowser({ start, onPick }: { start?: string; onPick: (path: string) => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = (dir?: string) => {
    fetch(`/api/browse${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setListing(body);
        setError(null);
      })
      .catch((e) => {
        if (dir) open();
        else setError((e as Error).message);
      });
  };
  useEffect(() => open(start || undefined), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <p className="p-3 text-[12px] text-[#e0442e]">{error}</p>;
  if (!listing) return <p className="p-3 text-[12px] text-ink-3">Memuat…</p>;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-panel">
      <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-3 py-2">
        <button disabled={!listing.parent} onClick={() => open(listing.parent!)} className="rounded p-1 text-ink-2 hover:bg-panel disabled:opacity-30" aria-label="Folder induk">
          <ArrowUp className="size-4" />
        </button>
        <span className="truncate font-mono text-[12px] text-ink-2">{listing.dir}</span>
        <button onClick={() => onPick(listing.dir)} className="ml-auto shrink-0 rounded-md bg-accent px-2.5 py-1 text-[12px] font-medium text-accent-ink">
          Pilih folder ini
        </button>
      </div>
      <div className="scroll-thin max-h-64 overflow-y-auto py-1">
        {listing.entries.length === 0 && <p className="px-3 py-2 text-[12px] text-ink-3">Tidak ada subfolder.</p>}
        {listing.entries.map((e) => (
          <div key={e.path} className="group flex items-center gap-2 px-3 py-1 text-[13px] hover:bg-panel-2">
            {e.isProject ? <FolderGit2 className="size-4 text-accent" /> : <Folder className="size-4 text-ink-3" />}
            <button className="truncate text-left" onClick={() => open(e.path)}>
              {e.name}
            </button>
            {e.isProject && (
              <button onClick={() => onPick(e.path)} className="ml-auto text-[12px] font-medium text-accent opacity-0 group-hover:opacity-100">
                Analisis
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
