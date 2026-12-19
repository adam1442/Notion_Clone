import { parseXaml } from '../parser/parse';
import { findAttribute } from '../parser/queries';
import type { XamlElement } from '../parser/types';
import type { ElementInfo, SourceSpan } from './protocol';
import type { HostTransport } from './transport';

/**
 * DEMO RENDERER (browser preview only — never used on the desktop build). It is NOT WPF: a crude vertical layout drawn on a canvas so that the
 * preview window, zoom/pan, click-to-source, caret sync and error mapping can be exercised without Windows. The toolbar shows a “demo” badge.
 */
const CONTAINERS = new Set(['Grid', 'StackPanel', 'DockPanel', 'WrapPanel', 'Canvas', 'Border', 'ScrollViewer', 'UniformGrid', 'Viewbox', 'GroupBox', 'TabControl', 'Expander', 'UserControl', 'Window', 'Page']);
const HEIGHT: Record<string, number> = { TextBlock: 20, Label: 24, Button: 30, TextBox: 28, CheckBox: 22, RadioButton: 22, ComboBox: 28, Slider: 22, ProgressBar: 16, Image: 64, ListBox: 90, DataGrid: 120, ListView: 90, TreeView: 90 };

function lineStarts(text: string): number[] {
  const s = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) s.push(i + 1);
  return s;
}
function pos(starts: number[], off: number): { line: number; col: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= off) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: off - starts[lo] + 1 };
}
const num = (el: XamlElement, n: string): number | undefined => {
  const v = Number(findAttribute(el, n)?.value);
  return Number.isFinite(v) && v > 0 ? v : undefined;
};

interface Rendered { png: string; w: number; h: number; elements: ElementInfo[]; sourceMap: SourceSpan[]; warnings: string[] }

function renderDemo(text: string, req: { width?: number; height?: number; dpi?: number }): Rendered | { error: { kind: string; message: string; line?: number; col?: number } } {
  const doc = parseXaml(text, 0);
  const starts = lineStarts(text);
  const bad = doc.diagnostics.find((d) => d.severity === 'error');
  if (bad || !doc.root) {
    const p = pos(starts, bad?.range.start ?? 0);
    return { error: { kind: 'xml', message: bad?.message ?? 'Empty document', line: p.line, col: p.col } };
  }
  const root = doc.root;
  const W = req.width ?? num(root, 'd:DesignWidth') ?? num(root, 'Width') ?? 640;
  const H = req.height ?? num(root, 'd:DesignHeight') ?? num(root, 'Height') ?? 400;
  const scale = (req.dpi ?? 96) / 96;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const g = canvas.getContext('2d');
  if (!g) return { error: { kind: 'internal', message: 'Canvas is not available' } };
  g.scale(scale, scale);
  g.fillStyle = '#f5f5f5';
  g.fillRect(0, 0, W, H);
  const elements: ElementInfo[] = [];
  const sourceMap: SourceSpan[] = [];
  let n = 0;
  const draw = (el: XamlElement, x: number, y: number, w: number, parent?: string): number => {
    const type = el.name.local;
    const uid = `kk${++n}`;
    const margin = 4;
    const label = findAttribute(el, 'Text')?.value ?? findAttribute(el, 'Content')?.value ?? findAttribute(el, 'Header')?.value ?? '';
    const kids = el.children.filter((c) => !c.isPropertyElement);
    const container = CONTAINERS.has(type) || kids.length > 0;
    const info: ElementInfo = { uid, type, name: findAttribute(el, 'x:Name')?.value ?? findAttribute(el, 'Name')?.value, x, y, w, h: 0, parentUid: parent };
    elements.push(info);
    const a = pos(starts, el.range.start);
    const b = pos(starts, el.range.end);
    const t = pos(starts, el.startTag.end);
    sourceMap.push({ uid, startLine: a.line, startCol: a.col, endLine: b.line, endCol: b.col, tagEndLine: t.line, tagEndCol: t.col });
    let h: number;
    if (container) {
      let cy = y + 6;
      for (const c of kids) cy += draw(c, x + 6, cy, Math.max(20, w - 12), uid) + margin;
      h = Math.max(30, cy - y + 2);
      g.strokeStyle = '#b0b0b0';
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    } else {
      h = num(el, 'Height') ?? HEIGHT[type] ?? 28;
      const ww = Math.min(w, num(el, 'Width') ?? (type === 'TextBlock' || type === 'Label' ? Math.min(w, 24 + label.length * 7) : Math.min(w, 160)));
      info.w = ww;
      g.fillStyle = type === 'TextBlock' || type === 'Label' ? 'transparent' : '#ffffff';
      g.fillRect(x, y, ww, h);
      if (type !== 'TextBlock' && type !== 'Label') {
        g.strokeStyle = '#8a8a8a';
        g.strokeRect(x + 0.5, y + 0.5, ww - 1, h - 1);
      }
    }
    if (label) {
      const rtl = /[\u0600-\u06FF]/.test(label);
      g.fillStyle = '#1b1b1b';
      g.font = '13px "Segoe UI", sans-serif';
      g.textBaseline = 'middle';
      g.direction = rtl ? 'rtl' : 'ltr';
      g.textAlign = rtl ? 'right' : 'left';
      g.fillText(label, rtl ? x + info.w - 6 : x + 6, container ? y + 10 : y + h / 2, Math.max(10, info.w - 12));
    }
    info.h = h;
    if (container) info.w = w;
    return h;
  };
  draw(root, 0, 0, W);
  elements[0].w = W;
  elements[0].h = Math.min(elements[0].h, H);
  return { png: canvas.toDataURL('image/png').split(',')[1] ?? '', w: canvas.width, h: canvas.height, elements, sourceMap, warnings: ['Demo renderer: layout is approximate, not WPF.'] };
}

class DemoTransport implements HostTransport {
  readonly demo = true;
  readonly pid = undefined;
  private msg: (j: string) => void = () => undefined;
  private last: ElementInfo[] = [];
  private dead = false;

  onMessage(cb: (j: string) => void): void { this.msg = cb; }
  onStderr(): void { /* no stderr */ }
  onExit(): void { /* never exits on its own */ }
  async kill(): Promise<void> { this.dead = true; }

  private reply(o: object): void {
    if (!this.dead) setTimeout(() => this.msg(JSON.stringify(o)), 25);
  }

  send(json: string): void {
    const m = JSON.parse(json) as { type: string; id: number; xamlText?: string; width?: number; height?: number; dpi?: number; x?: number; y?: number };
    const id = m.id;
    if (m.type === 'hello') return this.reply({ type: 'hello', id, ok: true, version: 'demo', runtime: 'browser canvas (demo)', wpfVersion: 'n/a', protocol: 1, pid: 0 });
    if (m.type === 'shutdown') return this.reply({ type: 'shutdown', id, ok: true });
    if (m.type === 'hitTest') {
      const x = m.x ?? 0;
      const y = m.y ?? 0;
      const hits = this.last.filter((e) => x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h).sort((a, b) => a.w * a.h - b.w * b.h);
      return this.reply({ type: 'hitTest', id, ok: hits.length > 0, uid: hits[0]?.uid, chain: hits.map((h) => h.uid) });
    }
    const r = renderDemo(m.xamlText ?? '', m);
    if ('error' in r) return this.reply({ type: 'render', id, ok: false, error: r.error, warnings: [] });
    this.last = r.elements;
    const scale = (m.dpi ?? 96) / 96;
    this.reply({ type: 'render', id, ok: true, pngBase64: r.png, pixelWidth: r.w, pixelHeight: r.h, dpi: m.dpi ?? 96, scale, layoutWidth: r.w / scale, layoutHeight: r.h / scale, rootType: r.elements[0]?.type, elements: r.elements, sourceMap: r.sourceMap, warnings: r.warnings, elapsedMs: 25 });
  }
}

export const createDemoTransport = (): HostTransport => new DemoTransport();
