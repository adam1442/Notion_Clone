import { memo, useMemo } from 'react';
import { writeClipboard } from '@/ui/clipboard';
import { collapseCrumbs, breadcrumbOf } from './isolate';
import { sessionManager } from './runtime';
import { getSession, sessionKey, useSession } from './sessions';
import { MAX_ZOOM, stageSizes, zoomToRect } from './viewMath';

/** `Window › Grid › StackPanel › Button#Save` for the selected (or caret) element; click = select + reveal; zoom-to / isolate on the right. */
export const Crumbs = memo(function Crumbs({ path }: { path: string }) {
  const index = useSession(path, (s) => s.index);
  const uid = useSession(path, (s) => s.selectedUid ?? s.caretUid);
  const isolated = useSession(path, (s) => s.isolateLabel);
  const trail = useMemo(() => collapseCrumbs(breadcrumbOf(index?.byUid, uid), 7), [index, uid]);
  if (!trail.length && !isolated) return null;

  const zoomTo = (): void => {
    const s = getSession(sessionKey(path));
    const el = s && uid ? s.index?.byUid.get(uid) : undefined;
    const box = stageSizes.get(sessionKey(path));
    if (!s?.image || !el || !box) return;
    const r = zoomToRect(el, s.image.scale / (window.devicePixelRatio || 1), box, MAX_ZOOM);
    sessionManager.setView(path, { zoomMode: 'custom', zoom: r.zoom });
    sessionManager.setPan(path, r.panX, r.panY);
  };
  const isolate = (): void => {
    const s = getSession(sessionKey(path));
    const span = s && uid ? s.index?.spans.get(uid) : undefined;
    if (span) sessionManager.isolate(path, { line: span.startLine, col: span.startCol, label: trail[trail.length - 1]?.label });
  };

  return (
    <div className="xp-crumbs" role="navigation" aria-label="Element path">
      {isolated && <button onClick={() => sessionManager.isolate(path, null)} title="Show the whole document again">◂ Isolated: {isolated} — show all</button>}
      {trail.map((c, i) => (
        <span key={`${c.uid}:${i}`} style={{ display: 'contents' }}>
          {i > 0 && <span className="sep">›</span>}
          {c.uid ? <button data-last={i === trail.length - 1 ? 1 : undefined} onClick={() => void sessionManager.reveal(path, c.uid, 'element')} title={`Select ${c.label} in the editor`}>{c.label}</button> : <span className="sep">…</span>}
        </span>
      ))}
      <span className="grow" />
      {uid && <button onClick={zoomTo} title="Zoom to the selected element">Zoom to</button>}
      {uid && <button onClick={isolate} title="Render only this element as the root (keeps xmlns and App resources)">Isolate</button>}
      {uid && <button onClick={() => void writeClipboard(trail.map((c) => c.label).join(' › '))} title="Copy the path">Copy</button>}
    </div>
  );
});
