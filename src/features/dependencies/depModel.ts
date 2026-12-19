import { basename, normalizeKey } from '@/platform/path';
import type { ProjectModel, ProjectRef } from '@/features/project/types';
import { compareVersions } from './dotnetList';
import type { Graph, GraphInput } from './graph';

export type KindClass = 'app' | 'wpf' | 'library' | 'test' | 'other';
export const KIND_COLORS: Record<KindClass, string> = { app: '#5aa0f0', wpf: '#b58cf0', library: '#5fb865', test: '#e0b24a', other: '#8a8f98' };
export const KIND_LABELS: Record<KindClass, string> = { app: 'Application', wpf: 'WPF', library: 'Library', test: 'Test', other: 'Other / not loaded' };

export function kindClass(m: ProjectModel | undefined): KindClass {
  if (!m) return 'other';
  if (m.kind === 'test') return 'test';
  if (m.kind === 'wpf') return 'wpf';
  if (m.kind === 'library') return 'library';
  return m.kind === 'unknown' ? 'other' : 'app';
}

/** ProjectReference graph input from the loaded project models (projects that are only referenced become extra nodes). */
export function graphInput(refs: readonly ProjectRef[], models: Record<string, ProjectModel>): GraphInput[] {
  const out = new Map<string, GraphInput>();
  const add = (path: string, name: string): GraphInput => {
    const id = normalizeKey(path);
    let n = out.get(id);
    if (!n) {
      const m = models[id];
      n = { id, name: name || m?.name || basename(path), path, kind: kindClass(m), tfms: m?.targetFrameworks ?? [], refs: (m?.projectRefs ?? []).map(normalizeKey) };
      out.set(id, n);
    }
    return n;
  };
  for (const r of refs) add(r.path, r.name);
  for (const n of [...out.values()]) {
    const m = models[n.id];
    for (const p of m?.projectRefs ?? []) if (!out.has(normalizeKey(p))) add(p, '');
  }
  return [...out.values()];
}

export interface Conflict { id: string; versions: { version: string; projects: string[] }[]; highest: string }

/** Same package declared with different versions in different projects. */
export function findConflicts(models: Record<string, ProjectModel>): Conflict[] {
  const by = new Map<string, Map<string, string[]>>();
  for (const m of Object.values(models)) {
    for (const p of m.packageRefs) {
      if (!p.version) continue;
      const v = by.get(p.id) ?? new Map<string, string[]>();
      v.set(p.version, [...(v.get(p.version) ?? []), m.path]);
      by.set(p.id, v);
    }
  }
  const out: Conflict[] = [];
  for (const [id, v] of by) {
    if (v.size < 2) continue;
    const versions = [...v].map(([version, projects]) => ({ version, projects })).sort((a, b) => compareVersions(b.version, a.version));
    out.push({ id, versions, highest: versions[0].version });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** SVG body shared by the on-screen view and the SVG/PNG export. Nodes carry `data-id` for event delegation. */
export function graphToSvgBody(g: Graph, vuln: ReadonlyMap<string, number>, selected: string | null): string {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  for (const e of g.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b || a === b) continue;
    const x1 = a.x + a.w / 2; const y1 = a.y + a.h; const x2 = b.x + b.w / 2; const y2 = b.y;
    const my = (y1 + y2) / 2;
    const hot = selected && (e.from === selected || e.to === selected);
    parts.push(`<path d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}" fill="none" stroke="${e.cycle ? '#f75464' : hot ? '#6ea0ff' : '#7d8590'}" stroke-width="${e.cycle || hot ? 2 : 1.2}"${e.cycle ? ' stroke-dasharray="6 4"' : ''} marker-end="url(#arrow${e.cycle ? 'R' : ''})"/>`);
  }
  for (const n of g.nodes) {
    const c = KIND_COLORS[n.kind as KindClass] ?? KIND_COLORS.other;
    const v = vuln.get(n.id) ?? 0;
    parts.push(`<g data-id="${esc(n.id)}" style="cursor:pointer"><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="7" fill="${c}" fill-opacity="${selected === n.id ? 0.4 : 0.2}" stroke="${n.inCycle ? '#f75464' : c}" stroke-width="${n.inCycle || selected === n.id ? 2.5 : 1.4}"/>`
      + `<text x="${n.x + n.w / 2}" y="${n.y + 19}" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">${esc(n.name)}</text>`
      + `<text x="${n.x + n.w / 2}" y="${n.y + 35}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.7">${esc(n.tfms.join(', ') || '—')}</text>`
      + (v ? `<g><circle cx="${n.x + n.w - 2}" cy="${n.y + 2}" r="9" fill="#f75464"/><text x="${n.x + n.w - 2}" y="${n.y + 6}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${v}</text></g>` : '')
      + '</g>');
  }
  return parts.join('');
}

export const SVG_DEFS = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7d8590"/></marker><marker id="arrowR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#f75464"/></marker></defs>';

export function graphToStandaloneSvg(g: Graph, vuln: ReadonlyMap<string, number>, dark: boolean): string {
  const fg = dark ? '#e6e6e6' : '#222';
  const bg = dark ? '#1e1f22' : '#ffffff';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(g.width)}" height="${Math.ceil(g.height)}" viewBox="0 0 ${Math.ceil(g.width)} ${Math.ceil(g.height)}" font-family="Segoe UI, Arial, sans-serif" color="${fg}"><rect width="100%" height="100%" fill="${bg}"/>${SVG_DEFS}${graphToSvgBody(g, vuln, null)}</svg>`;
}
