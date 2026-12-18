import { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);

const cache = new Map<string, string>();

/** Splits highlighted HTML into lines, re-opening spans that cross line breaks. */
function splitHighlighted(html: string): string[] {
  const lines: string[] = [];
  const open: string[] = [];
  let current = '';
  const re = /(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+|<)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[1]) {
      open.push(m[1]);
      current += m[1];
    } else if (m[2]) {
      open.pop();
      current += m[2];
    } else if (m[3]) {
      lines.push(current + '</span>'.repeat(open.length));
      current = open.join('');
    } else current += m[4];
  }
  lines.push(current + '</span>'.repeat(open.length));
  return lines;
}

export function CodePreview({ module, from, to, marks }: { module: string; from?: number; to?: number; marks?: number[] }) {
  const [source, setSource] = useState<string | null>(cache.get(module) ?? null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError(null);
    if (cache.has(module)) {
      setSource(cache.get(module)!);
      return;
    }
    setSource(null);
    fetch(`/api/file?module=${encodeURIComponent(module)}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        cache.set(module, body.source);
        setSource(body.source);
      })
      .catch((e) => setError((e as Error).message));
  }, [module]);

  const lines = useMemo(() => {
    if (source === null) return [];
    const language = /\.(ts|tsx|mts|cts)$/.test(module) ? 'typescript' : 'javascript';
    try {
      return splitHighlighted(hljs.highlight(source, { language, ignoreIllegals: true }).value);
    } catch {
      return source.split('\n').map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    }
  }, [source, module]);

  useEffect(() => {
    if (!scroller.current || !from) return;
    const el = scroller.current.querySelector<HTMLElement>(`[data-line="${from}"]`);
    if (el) scroller.current.scrollTop = Math.max(0, el.offsetTop - 40);
  }, [lines, from]);

  if (error) return <p className="px-4 text-[12px] text-[#e0442e]">{error}</p>;
  if (source === null) return <p className="px-4 text-[12px] text-ink-3">Memuat kode…</p>;
  const markSet = new Set(marks ?? []);

  return (
    <div ref={scroller} className="code-view scroll-thin max-h-[420px] overflow-auto border-y border-line bg-panel-2 py-2 font-mono text-[12px] leading-[1.6]">
      {lines.map((html, i) => {
        const n = i + 1;
        const inRange = from !== undefined && to !== undefined && n >= from && n <= to;
        return (
          <div key={n} data-line={n} className="flex" style={{ background: markSet.has(n) ? 'color-mix(in srgb, var(--accent) 22%, transparent)' : inRange ? 'color-mix(in srgb, var(--accent) 9%, transparent)' : undefined }}>
            <span className="w-11 shrink-0 select-none pr-3 text-right text-ink-3">{n}</span>
            <code className="whitespace-pre pr-4" dangerouslySetInnerHTML={{ __html: html || ' ' }} />
          </div>
        );
      })}
    </div>
  );
}
