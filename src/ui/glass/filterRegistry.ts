import { LENS_SCALE, lensId, lensMapSvg, type LensSpec } from '@/core/lib/glass';

/**
 * One hidden <svg> in <body> holds every refraction filter (ADR-0008). Filters are keyed by the
 * quantised (width, height, radius) so resizing reuses them; unused ones are removed after
 * `IDLE_REMOVE_MS`. Maps are generated procedurally (see `lensMapSvg`), never shipped as assets.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const IDLE_REMOVE_MS = 20_000;

interface Entry {
  node: SVGFilterElement;
  refs: number;
  timer: number | null;
}

const entries = new Map<string, Entry>();
let host: SVGSVGElement | null = null;

function ensureHost(): SVGDefsElement {
  if (!host || !host.isConnected) {
    host = document.createElementNS(SVG_NS, 'svg');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('focusable', 'false');
    host.setAttribute('width', '0');
    host.setAttribute('height', '0');
    host.style.cssText =
      'position:absolute;inline-size:0;block-size:0;overflow:hidden;pointer-events:none';
    host.dataset['daftarLenses'] = '';
    host.appendChild(document.createElementNS(SVG_NS, 'defs'));
    document.body.appendChild(host);
  }
  return host.querySelector('defs') as SVGDefsElement;
}

function build(spec: LensSpec): SVGFilterElement {
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.setAttribute('id', lensId(spec));
  filter.setAttribute('filterUnits', 'userSpaceOnUse');
  filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', String(spec.width));
  filter.setAttribute('height', String(spec.height));
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const image = document.createElementNS(SVG_NS, 'feImage');
  const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(lensMapSvg(spec))}`;
  image.setAttribute('href', href);
  image.setAttribute('x', '0');
  image.setAttribute('y', '0');
  image.setAttribute('width', String(spec.width));
  image.setAttribute('height', String(spec.height));
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('result', 'map');
  const displace = document.createElementNS(SVG_NS, 'feDisplacementMap');
  displace.setAttribute('in', 'SourceGraphic');
  displace.setAttribute('in2', 'map');
  displace.setAttribute('scale', String(LENS_SCALE));
  displace.setAttribute('xChannelSelector', 'R');
  displace.setAttribute('yChannelSelector', 'G');
  filter.append(image, displace);
  return filter;
}

/** Returns the filter id for `spec`, creating it on first use. Pair every call with `releaseLens`. */
export function acquireLens(spec: LensSpec): string {
  const id = lensId(spec);
  let entry = entries.get(id);
  if (!entry) {
    entry = { node: build(spec), refs: 0, timer: null };
    ensureHost().appendChild(entry.node);
    entries.set(id, entry);
  }
  entry.refs += 1;
  if (entry.timer !== null) {
    window.clearTimeout(entry.timer);
    entry.timer = null;
  }
  return id;
}

export function releaseLens(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0 && entry.timer === null) {
    entry.timer = window.setTimeout(() => {
      if (entry.refs === 0) {
        entry.node.remove();
        entries.delete(id);
      }
    }, IDLE_REMOVE_MS);
  }
}

export function lensCount(): number {
  return entries.size;
}

/** Drops every filter (used when the full tier is left). */
export function clearLenses(): void {
  for (const entry of entries.values()) {
    if (entry.timer !== null) window.clearTimeout(entry.timer);
    entry.node.remove();
  }
  entries.clear();
  host?.remove();
  host = null;
}

/** Probe element for `env.ts`: a 16px box whose backdrop-filter points at a tiny real filter. */
export function mountProbe(): HTMLElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['daftarProbe'] = '';
  svg.innerHTML =
    '<defs><filter id="daftar-probe" x="0" y="0" width="16" height="16" filterUnits="userSpaceOnUse">' +
    '<feOffset dx="1" dy="1"/></filter></defs>';
  const box = document.createElement('div');
  box.dataset['daftarProbe'] = '';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:fixed;inset-block-start:0;inset-inline-start:-99px;inline-size:16px;block-size:16px;' +
    'pointer-events:none;backdrop-filter:url(#daftar-probe) blur(1px)';
  document.body.append(svg, box);
  return box;
}

export function releaseProbe(box: HTMLElement): void {
  box.previousElementSibling?.remove();
  box.remove();
}
