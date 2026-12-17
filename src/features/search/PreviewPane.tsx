import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { readText } from '@/platform/fsUtils';

/**
 * Read-only preview: a plain `<pre>` with line numbers around the target line (~30 rows). Chosen over a second Monaco editor
 * because a Monaco instance costs several MB and a model + worker round-trips per preview; a `<pre>` costs ~2 KB of DOM.
 */
const cache = new Map<string, string[]>();
const CONTEXT = 12;

/** Drops cached preview lines (Free Memory). */
export function clearPreviewCache(): number { const n = cache.size; cache.clear(); return n * 20_000; }

export async function readLines(path: string): Promise<string[]> {
  const model = EditorService.getDocument(path)?.model;
  if (model) return model.getLinesContent();
  const hit = cache.get(path);
  if (hit) return hit;
  const text = await readText(platform().fs, path);
  const l = text.split(/\r?\n/);
  cache.set(path, l);
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return l;
}

export function PreviewPane({ path, line, column, length, className }: { path?: string; line?: number; column?: number; length?: number; className?: string }) {
  const [data, setData] = useState<{ from: number; rows: string[] } | null>(null);
  useEffect(() => {
    let dead = false;
    setData(null);
    if (!path) return;
    void readLines(path).then((l) => {
      if (dead) return;
      const at = Math.max(1, line ?? 1);
      const from = Math.max(1, at - CONTEXT);
      setData({ from, rows: l.slice(from - 1, at + CONTEXT).map((r) => (r.length > 300 ? `${r.slice(0, 300)}…` : r)) });
    }).catch(() => !dead && setData({ from: 1, rows: ['(cannot read file)'] }));
    return () => { dead = true; };
  }, [path, line]);
  if (!path) return <div className={`preview empty ${className ?? ''}`}>No preview</div>;
  return (
    <pre className={`preview ${className ?? ''}`} dir="auto">
      {data?.rows.map((r, i) => {
        const n = data.from + i;
        const hit = n === line;
        const c = (column ?? 1) - 1;
        return (
          <div key={n} className={hit ? 'pv-line hit' : 'pv-line'}>
            <span className="pv-n">{n}</span>
            {hit && length ? (<><span>{r.slice(0, c)}</span><mark>{r.slice(c, c + length)}</mark><span>{r.slice(c + length)}</span></>) : <span>{r || ' '}</span>}
          </div>
        );
      }) ?? <div className="pv-line"><span className="pv-n" />Loading…</div>}
    </pre>
  );
}
