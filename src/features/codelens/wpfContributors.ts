import { platformReady } from '@/app/services';
import { modelPath } from '@/features/lsp/adapters/convert';
import { useWorkspace } from '@/state/workspace.store';
import { symbolsOf } from './classify';
import type { CodeLensContributor, Lens } from './registry';

/**
 * WPF lenses (P2). Cheap, file based: the sibling .xaml of a *.xaml.cs file is read from disk (cached per mtime) and scanned
 * with regular expressions; the binding counter scans the workspace's XAML files lazily (cached 60 s, bounded).
 * NOT done: lenses inside .xaml files (x:Key usages, inferred ViewModel on the root element).
 */
const NOT_EVENT = new Set(['Name', 'Content', 'Text', 'Header', 'Title', 'Tag', 'Style', 'Source', 'ToolTip', 'Uid', 'Language', 'FontFamily', 'Background', 'Foreground', 'Visibility', 'Cursor', 'Width', 'Height', 'Margin', 'Padding']);
const SKIP_DIRS = new Set(['bin', 'obj', '.git', 'node_modules', '.vs', '.idea']);

export interface XamlUse { el: string; ev: string; line: number }
export interface XamlInfo { names: number; uses: Map<string, XamlUse[]> }

export function scanXaml(text: string): XamlInfo {
  const info: XamlInfo = { names: 0, uses: new Map() };
  const tag = /<([A-Za-z_][\w.:]*)((?:\s+[\w.:]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g;
  let line = 1;
  let last = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    for (let i = text.indexOf('\n', last); i >= 0 && i < m.index; i = text.indexOf('\n', i + 1)) line++;
    last = m.index;
    const el = m[1].replace(/^.*:/, '');
    const attr = /([\w.:]+)\s*=\s*"([^"]*)"/g;
    for (let a = attr.exec(m[2]); a; a = attr.exec(m[2])) {
      if (a[1] === 'x:Name' || a[1] === 'Name') info.names++;
      else if (/^[A-Z]\w*$/.test(a[1]) && !NOT_EVENT.has(a[1]) && /^[A-Za-z_]\w*$/.test(a[2])) {
        const list = info.uses.get(a[2]) ?? [];
        list.push({ el, ev: a[1], line });
        info.uses.set(a[2], list);
      }
    }
  }
  return info;
}

/** Bounded by size, not only by count: 300 files of up to 600 KB (plus their parse trees) would be hundreds of MB. */
const CACHE_MAX_CHARS = 2 * 1024 * 1024;
const CACHE_MAX_FILES = 100;
const fileCache = new Map<string, { mtime: number; text: string; info?: XamlInfo }>();
let cachedChars = 0;

function dropCached(path: string): void {
  cachedChars -= fileCache.get(path)?.text.length ?? 0;
  fileCache.delete(path);
}

/** Free Memory: returns the estimated bytes released. */
export function clearWpfLensCache(): number {
  const bytes = cachedChars * 6; // UTF-16 text + parse tree (rough)
  fileCache.clear();
  cachedChars = 0;
  return bytes;
}

async function readXaml(path: string): Promise<{ text: string; info: XamlInfo } | null> {
  const fs = (await platformReady).fs;
  const st = await fs.stat(path).catch(() => null);
  if (!st || st.kind !== 'file' || st.size > 600_000) return null;
  let c = fileCache.get(path);
  if (!c || c.mtime !== st.mtimeMs) c = { mtime: st.mtimeMs, text: new TextDecoder().decode(await fs.readBytes(path)) };
  c.info ??= scanXaml(c.text);
  // (Re-)insert as the most recently used entry, then evict the oldest ones; the entry just read always stays.
  dropCached(path);
  fileCache.set(path, c);
  cachedChars += c.text.length;
  while (fileCache.size > 1 && (fileCache.size > CACHE_MAX_FILES || cachedChars > CACHE_MAX_CHARS)) dropCached(fileCache.keys().next().value as string);
  return { text: c.text, info: c.info };
}

const base = (p: string): string => p.replace(/\\/g, '/').split('/').pop() ?? p;
const at = (line: number, col: number, len: number): Lens['range'] => ({ startLineNumber: line, startColumn: col, endLineNumber: line, endColumn: col + len });
const codeBehind = (path: string): string | null => (/\.xaml\.cs$/i.test(path) ? path.slice(0, -3) : null);

export const wpfCodeBehindContributor: CodeLensContributor = {
  id: 'wpf-codebehind',
  title: 'WPF: code-behind ↔ XAML',
  settingKey: 'wpfCodeBehind',
  languages: ['csharp'],
  async provide(model) {
    const path = modelPath(model);
    const xaml = codeBehind(path);
    if (!xaml) return [];
    const x = await readXaml(xaml);
    if (!x) return [];
    const cls = [...symbolsOf(model).values()].find((s) => s.cat === 'class');
    if (!cls) return [];
    const range = at(cls.line, cls.column, cls.name.length);
    const out: Lens[] = [{ range, command: { id: 'kk.codelens.openFile', title: 'Go to XAML', tooltip: base(xaml), args: [xaml, 1] } }];
    if (x.info.names > 0) out.push({ range, command: { id: 'kk.codelens.noop', title: `${x.info.names} named element${x.info.names === 1 ? '' : 's'}` } });
    return out;
  },
};

export const wpfHandlersContributor: CodeLensContributor = {
  id: 'wpf-handlers',
  title: 'WPF: event handler usage',
  settingKey: 'wpfHandlers',
  languages: ['csharp'],
  async provide(model) {
    const xaml = codeBehind(modelPath(model));
    if (!xaml) return [];
    const x = await readXaml(xaml);
    if (!x || x.info.uses.size === 0) return [];
    const out: Lens[] = [];
    for (const sym of symbolsOf(model).values()) {
      if (sym.cat !== 'method') continue;
      const uses = x.info.uses.get(sym.name);
      if (!uses) continue;
      const u = uses[0];
      out.push({
        range: at(sym.line, sym.column, sym.name.length),
        command: { id: 'kk.codelens.openFile', title: `Used by ${u.el}.${u.ev} in ${base(xaml)}:${u.line}${uses.length > 1 ? ` (+${uses.length - 1})` : ''}`, args: [xaml, u.line] },
      });
    }
    return out;
  },
};

// ---- bindings ----
interface XFile { path: string; text: string }
let scan: { root: string; t: number; files: Promise<XFile[]> } | null = null;

export function workspaceXaml(): Promise<XFile[]> {
  const root = useWorkspace.getState().root;
  if (!root) return Promise.resolve([]);
  if (scan && scan.root === root && Date.now() - scan.t < 60_000) return scan.files;
  const files = (async (): Promise<XFile[]> => {
    const fs = (await platformReady).fs;
    const found: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 6 || found.length >= 400) return;
      for (const e of await fs.readDir(dir).catch(() => [])) {
        if (e.kind === 'dir' && !SKIP_DIRS.has(e.name)) await walk(e.path, depth + 1);
        else if (e.kind === 'file' && /\.xaml$/i.test(e.name) && found.length < 400) found.push(e.path);
      }
    };
    await walk(root, 0);
    const out: XFile[] = [];
    for (const p of found) { const x = await readXaml(p); if (x) out.push({ path: p, text: x.text }); }
    return out;
  })();
  scan = { root, t: Date.now(), files };
  return files;
}

const bindingRe = (prop: string): RegExp => new RegExp(`\\{\\s*(?:Binding|x:Bind)\\s+(?:[^}]*?\\bPath\\s*=\\s*)?${prop}(?![\\w])`, 'g');

export async function findBindings(prop: string): Promise<{ path: string; line: number }[]> {
  const out: { path: string; line: number }[] = [];
  for (const f of await workspaceXaml()) {
    const re = bindingRe(prop);
    for (let m = re.exec(f.text); m && out.length < 200; m = re.exec(f.text)) out.push({ path: f.path, line: f.text.slice(0, m.index).split('\n').length });
  }
  return out;
}

export const wpfBindingsContributor: CodeLensContributor = {
  id: 'wpf-bindings',
  title: 'WPF: bindings in XAML',
  settingKey: 'wpfBindings',
  languages: ['csharp'],
  provide(model) {
    const out: Lens[] = [];
    for (const sym of symbolsOf(model).values()) {
      if (sym.cat !== 'property' || sym.access !== 'public' || !/(ViewModel|VM)$/.test(sym.type.name)) continue;
      out.push({ range: at(sym.line, sym.column, sym.name.length), data: { prop: sym.name } });
    }
    return out;
  },
  async resolve(_m, lens) {
    const prop = (lens.data as { prop: string }).prop;
    const n = (await findBindings(prop)).length;
    return { ...lens, zero: n === 0, command: { id: 'kk.codelens.listBindings', title: `${n} binding${n === 1 ? '' : 's'} in XAML`, args: [prop] } };
  },
};
