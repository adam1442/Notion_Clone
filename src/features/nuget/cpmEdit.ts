/**
 * Formatting-preserving edits for Central Package Management (`Directory.Packages.props`) and project files (pure).
 * No XML re-serialization: only the touched line is changed, EOL / indentation / BOM / comments are kept.
 */
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const eolOf = (t: string): string => (t.includes('\r\n') ? '\r\n' : '\n');
const attr = (name: string): RegExp => new RegExp(`(\\b${name}\\s*=\\s*)(["'])(.*?)\\2`, 'i');

/** Matches one `<PackageVersion … />` / `<PackageReference … />` element (self-closing or with children) for `id`. */
function elementRe(tag: string, id: string): RegExp {
  return new RegExp(`^([ \\t]*)<${tag}\\b[^>]*\\bInclude\\s*=\\s*(["'])${esc(id)}\\2[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)[ \\t]*(?:\\r?\\n)?`, 'im');
}

export interface EditResult {
  text: string;
  changed: boolean;
  /** 'updated' = existing element changed, 'added' = new element, 'removed', 'unchanged'. */
  action: 'updated' | 'added' | 'removed' | 'unchanged';
}

const noop = (text: string): EditResult => ({ text, changed: false, action: 'unchanged' });

/** Sets (or adds) `<PackageVersion Include="id" Version="version" />`. */
export function setCpmVersion(text: string, id: string, version: string): EditResult {
  const re = elementRe('PackageVersion', id);
  const m = re.exec(text);
  if (m) {
    const el = m[0];
    const va = attr('Version');
    let next: string;
    if (va.test(el)) next = el.replace(va, `$1$2${version}$2`);
    else next = el.replace(/\s*\/?>/, (t) => ` Version="${version}"${t.trimStart().startsWith('/') ? ' />' : '>'}`);
    if (next === el) return noop(text);
    return { text: text.slice(0, m.index) + next + text.slice(m.index + el.length), changed: true, action: 'updated' };
  }
  const eol = eolOf(text);
  const line = (indent: string): string => `${indent}<PackageVersion Include="${id}" Version="${version}" />`;
  // Insert after the last PackageVersion element.
  const all = [...text.matchAll(/^([ \t]*)<PackageVersion\b[^>]*\/>[ \t]*\r?\n?/gim)];
  if (all.length) {
    const last = all[all.length - 1];
    const at = last.index + last[0].length;
    const needsEol = !/\n$/.test(last[0]);
    return { text: text.slice(0, at) + (needsEol ? eol : '') + line(last[1]) + eol + text.slice(at), changed: true, action: 'added' };
  }
  const close = /^([ \t]*)<\/Project>/im.exec(text);
  const block = `  <ItemGroup>${eol}    <PackageVersion Include="${id}" Version="${version}" />${eol}  </ItemGroup>${eol}`;
  if (close) return { text: text.slice(0, close.index) + block + text.slice(close.index), changed: true, action: 'added' };
  return { text: text + eol + block, changed: true, action: 'added' };
}

export function removeCpmVersion(text: string, id: string): EditResult {
  const re = elementRe('PackageVersion', id);
  const m = re.exec(text);
  if (!m) return noop(text);
  return { text: text.slice(0, m.index) + text.slice(m.index + m[0].length), changed: true, action: 'removed' };
}

/** Adds `<PackageReference Include="id" />` (no Version — CPM) or with Version when provided. */
export function addPackageReference(text: string, id: string, version?: string): EditResult {
  if (elementRe('PackageReference', id).test(text)) return noop(text);
  const eol = eolOf(text);
  const el = (indent: string): string => `${indent}<PackageReference Include="${id}"${version ? ` Version="${version}"` : ''} />`;
  const all = [...text.matchAll(/^([ \t]*)<PackageReference\b[^>]*\/>[ \t]*\r?\n?/gim)];
  if (all.length) {
    const last = all[all.length - 1];
    const at = last.index + last[0].length;
    return { text: text.slice(0, at) + el(last[1]) + eol + text.slice(at), changed: true, action: 'added' };
  }
  const close = /^([ \t]*)<\/Project>/im.exec(text);
  const block = `  <ItemGroup>${eol}    ${el('').trimStart()}${eol}  </ItemGroup>${eol}`;
  if (close) return { text: text.slice(0, close.index) + block + text.slice(close.index), changed: true, action: 'added' };
  return noop(text);
}

export function removePackageReference(text: string, id: string): EditResult {
  const re = elementRe('PackageReference', id);
  const m = re.exec(text);
  if (!m) return noop(text);
  let out = text.slice(0, m.index) + text.slice(m.index + m[0].length);
  // Drop an ItemGroup that became empty.
  out = out.replace(/^[ \t]*<ItemGroup>\s*<\/ItemGroup>[ \t]*\r?\n?/gim, '');
  return { text: out, changed: true, action: 'removed' };
}

/** Sets the Version of a PackageReference that carries its own version (non-CPM). */
export function setPackageReferenceVersion(text: string, id: string, version: string): EditResult {
  const re = elementRe('PackageReference', id);
  const m = re.exec(text);
  if (!m) return noop(text);
  const va = attr('Version');
  if (!va.test(m[0])) return noop(text);
  const next = m[0].replace(va, `$1$2${version}$2`);
  return { text: text.slice(0, m.index) + next + text.slice(m.index + m[0].length), changed: next !== m[0], action: next !== m[0] ? 'updated' : 'unchanged' };
}

export function readCpmVersion(text: string, id: string): string | undefined {
  const m = elementRe('PackageVersion', id).exec(text);
  return m ? attr('Version').exec(m[0])?.[3] : undefined;
}
