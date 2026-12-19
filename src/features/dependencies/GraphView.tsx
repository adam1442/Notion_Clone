import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { KIND_COLORS, KIND_LABELS, SVG_DEFS, graphToStandaloneSvg, graphToSvgBody, type KindClass } from './depModel';
import type { Graph } from './graph';

interface Props { graph: Graph; vuln: ReadonlyMap<string, number>; outdated: ReadonlyMap<string, number>; baseDir: string }
interface View { x: number; y: number; k: number }

async function exportGraph(g: Graph, vuln: ReadonlyMap<string, number>, baseDir: string, format: 'svg' | 'png'): Promise<void> {
  const dark = document.documentElement.dataset.theme !== 'light';
  const svg = graphToStandaloneSvg(g, vuln, dark);
  const target = join(baseDir, `dependency-graph.${format}`);
  try {
    if (format === 'svg') await platform().fs.writeBytes(target, new TextEncoder().encode(svg));
    else {
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(2, 8000 / Math.max(g.width, g.height));
      const c = document.createElement('canvas');
      c.width = Math.ceil(g.width * scale); c.height = Math.ceil(g.height * scale);
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('No canvas');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!blob) throw new Error('PNG encoding failed');
      await platform().fs.writeBytes(target, new Uint8Array(await blob.arrayBuffer()));
    }
    notify({ kind: 'success', title: 'Dependency graph', message: `Saved ${target}`, timeoutMs: 6000 });
    void platform().system.revealInOsExplorer(target);
  } catch (e) {
    notify({ kind: 'error', title: 'Dependency graph', message: e instanceof Error ? e.message : String(e) });
  }
}

export default function GraphView({ graph, vuln, outdated, baseDir }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const body = useMemo(() => graphToSvgBody(graph, vuln, sel), [graph, vuln, sel]);
  const fit = (): void => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !graph.width) return;
    const k = Math.min(1, r.width / graph.width, r.height / graph.height);
    setView({ k, x: Math.max(0, (r.width - graph.width * k) / 2), y: 8 });
  };
  useEffect(fit, [graph]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left; const py = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(3, Math.max(0.15, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const idAt = (t: EventTarget | null): string | null => (t instanceof Element ? t.closest('[data-id]')?.getAttribute('data-id') ?? null : null);
  const node = hover ? graph.nodes.find((n) => n.id === hover.id) : null;
  const legend = useMemo(() => [...new Set(graph.nodes.map((n) => n.kind))] as KindClass[], [graph]);

  return (
    <div className="dp-graph">
      <div className="dp-graph-bar">
        <Button onClick={fit}>Fit</Button>
        <Button onClick={() => setView((v) => ({ ...v, k: Math.min(3, v.k * 1.25) }))}>+</Button>
        <Button onClick={() => setView((v) => ({ ...v, k: Math.max(0.15, v.k / 1.25) }))}>−</Button>
        <Button onClick={() => void exportGraph(graph, vuln, baseDir, 'svg')}>Export SVG</Button>
        <Button onClick={() => void exportGraph(graph, vuln, baseDir, 'png')}>Export PNG</Button>
        <span className="dp-grow" />
        {legend.map((k) => <span key={k} className="dp-legend"><i style={{ background: KIND_COLORS[k] ?? KIND_COLORS.other }} />{KIND_LABELS[k] ?? k}</span>)}
        {graph.cycles.length > 0 && <span className="dp-cycle-pill">⚠ {graph.cycles.length} cycle(s): {graph.cycles.map((c) => c.map((id) => graph.nodes.find((n) => n.id === id)?.name ?? id).join(' → ')).join(' · ')}</span>}
      </div>
      <div className="dp-canvas" ref={box}
        onPointerDown={(e) => { if (idAt(e.target)) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (drag.current) { const d = drag.current; setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })); return; }
          const id = idAt(e.target);
          const r = e.currentTarget.getBoundingClientRect();
          setHover((h) => (id ? { id, x: e.clientX - r.left + 12, y: e.clientY - r.top + 12 } : h ? null : h));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => { const id = idAt(e.target); setSel(id); }}
        onDoubleClick={(e) => { const id = idAt(e.target); const n = graph.nodes.find((x) => x.id === id); if (n) void EditorService.openFile(n.path); }}>
        <svg width="100%" height="100%" fontFamily="var(--font-ui, sans-serif)" aria-label="Project reference graph">
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            <g dangerouslySetInnerHTML={{ __html: SVG_DEFS + body }} />
          </g>
        </svg>
        {node && hover && (
          <div className="dp-tip" style={{ left: hover.x, top: hover.y }}>
            <b>{node.name}</b><div>{node.tfms.join(', ') || 'target framework unknown'}</div>
            <div>{node.direct} direct / {node.transitive} transitive project references</div>
            <div>referenced by {node.dependents} project(s)</div>
            {(vuln.get(node.id) ?? 0) > 0 && <div className="dp-bad">{vuln.get(node.id)} vulnerable package{vuln.get(node.id) === 1 ? '' : 's'}</div>}
            {(outdated.get(node.id) ?? 0) > 0 && <div>{outdated.get(node.id)} outdated package(s)</div>}
            {node.inCycle && <div className="dp-bad">part of a reference cycle</div>}
            <div className="dp-dim">double-click to open · {dirname(node.path).split(/[\\/]/).pop()}</div>
          </div>
        )}
        {!graph.nodes.length && <div className="dp-empty">No projects loaded.</div>}
      </div>
    </div>
  );
}
