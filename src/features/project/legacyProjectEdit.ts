/**
 * Text-preserving edits for legacy (non-SDK) project files: adds `<Compile Include>` & friends without reformatting
 * anything else (line endings, BOM, indentation and attribute style of neighbours are kept).
 */
import { extname } from '@/platform/path';

export interface ItemSpec {
  type: string;
  /** Path relative to the project dir, `\` separated. */
  include: string;
  dependentUpon?: string;
  children?: Record<string, string>;
}

export function itemTypeFor(fileName: string): string {
  switch (extname(fileName).toLowerCase()) {
    case '.cs': case '.vb': case '.fs': return 'Compile';
    case '.xaml': return 'Page';
    case '.resx': return 'EmbeddedResource';
    case '.cshtml': case '.html': case '.css': case '.js': case '.config': return 'Content';
    default: return 'None';
  }
}

export function specFor(relPath: string, dependentUpon?: string): ItemSpec {
  const include = relPath.replaceAll('/', '\\');
  const type = itemTypeFor(include);
  const spec: ItemSpec = { type, include, dependentUpon };
  if (type === 'Page' && !dependentUpon) spec.children = { Generator: 'MSBuild:Compile', SubType: 'Designer' };
  return spec;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const xmlEscape = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const leading = (l: string): string => /^\s*/.exec(l)?.[0] ?? '';

function endOfElement(lines: string[], start: number, type: string): number {
  const l = lines[start];
  if (/\/>\s*$/.test(l) || new RegExp(`</${type}>`).test(l)) return start;
  for (let i = start + 1; i < lines.length; i++) if (new RegExp(`</${type}>`).test(lines[i])) return i;
  return start;
}

function buildElement(spec: ItemSpec, indent: string, unit: string): string[] {
  const head = `<${spec.type} Include="${xmlEscape(spec.include)}"`;
  const kids: [string, string][] = [];
  if (spec.dependentUpon) kids.push(['DependentUpon', spec.dependentUpon.replaceAll('/', '\\')]);
  for (const [k, v] of Object.entries(spec.children ?? {})) kids.push([k, v]);
  if (kids.length === 0) return [`${indent}${head} />`];
  return [`${indent}${head}>`, ...kids.map(([k, v]) => `${indent}${unit}<${k}>${xmlEscape(v)}</${k}>`), `${indent}</${spec.type}>`];
}

/** Returns the new text, or the same text when every item is already present. */
export function addItemsToLegacyProject(text: string, items: ItemSpec[]): { text: string; added: string[] } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const added: string[] = [];
  const groupLine = lines.find((l) => /^\s*<(ItemGroup|PropertyGroup)\b/.test(l));
  const groupIndent = groupLine ? leading(groupLine) : '  ';
  const unit = groupIndent !== '' ? groupIndent : '  ';

  for (const spec of items) {
    const exists = new RegExp(`<${spec.type}\\s[^>]*Include="${escapeRe(xmlEscape(spec.include))}"`, 'i');
    if (lines.some((l) => exists.test(l))) continue;
    const sameType = new RegExp(`^\\s*<${spec.type}\\s[^>]*Include=`);
    let last = -1;
    for (let i = 0; i < lines.length; i++) if (sameType.test(lines[i])) last = i;
    let newLines: string[];
    let at: number;
    if (last >= 0) {
      at = endOfElement(lines, last, spec.type) + 1;
      newLines = buildElement(spec, leading(lines[last]), unit);
    } else {
      const proj = lines.findIndex((l) => /<Import\s+Project="[^"]*Microsoft\.\w+\.targets"/.test(l));
      const close = proj >= 0 ? proj : lines.map((l) => /<\/Project>/.test(l)).lastIndexOf(true);
      at = close >= 0 ? close : lines.length;
      newLines = [`${groupIndent}<ItemGroup>`, ...buildElement(spec, groupIndent + unit, unit), `${groupIndent}</ItemGroup>`];
    }
    lines.splice(at, 0, ...newLines);
    added.push(...newLines.map((l) => l.trim()));
  }
  return { text: lines.join(eol), added };
}

const unXml = (s: string): string => s.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/**
 * Keeps a legacy project in sync with a file-system change. `from`/`to` are project-relative (`\` or `/`).
 * `to === null` removes every item at/under `from`; otherwise matching `Include`s are re-pointed and, for a plain
 * rename inside the same directory, `<DependentUpon>` children naming the old file are updated.
 */
export function syncLegacyProjectItems(text: string, from: string, to: string | null): { text: string; changed: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const f = from.replaceAll('/', '\\').replace(/\\+$/, '');
  const t = to === null ? null : to.replaceAll('/', '\\').replace(/\\+$/, '');
  const fl = f.toLowerCase();
  const itemRe = /^\s*<(\w+)\s[^>]*?\bInclude="([^"]*)"/;
  let changed = 0;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = itemRe.exec(lines[i]);
    const inc = m ? unXml(m[2]) : '';
    const hit = !!m && (inc.toLowerCase() === fl || inc.toLowerCase().startsWith(`${fl}\\`));
    if (hit && m) {
      const end = endOfElement(lines, i, m[1]);
      changed++;
      if (t === null) { i = end; continue; }
      const next = t + inc.slice(f.length);
      out.push(lines[i].replace(`Include="${m[2]}"`, `Include="${xmlEscape(next)}"`), ...lines.slice(i + 1, end + 1));
      i = end;
      continue;
    }
    out.push(lines[i]);
  }
  if (t !== null) {
    const fromDir = f.slice(0, Math.max(0, f.lastIndexOf('\\')));
    const toDir = t.slice(0, Math.max(0, t.lastIndexOf('\\')));
    const oldName = f.slice(f.lastIndexOf('\\') + 1);
    const newName = t.slice(t.lastIndexOf('\\') + 1);
    if (fromDir.toLowerCase() === toDir.toLowerCase() && oldName !== newName) {
      const dep = new RegExp(`(<DependentUpon>)${escapeRe(xmlEscape(oldName))}(</DependentUpon>)`, 'g');
      for (let i = 0; i < out.length; i++) {
        const r = out[i].replace(dep, `$1${xmlEscape(newName)}$2`);
        if (r !== out[i]) { out[i] = r; changed++; }
      }
    }
  }
  return { text: out.join(eol), changed };
}
