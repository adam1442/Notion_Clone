import { dirname, join, normalizeKey } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';

/** Resolved `.editorconfig` properties for one file (values lower-cased, as the spec requires). */
export interface EditorConfigProps {
  indent_style?: 'space' | 'tab';
  indent_size?: number | 'tab';
  tab_width?: number;
  end_of_line?: 'lf' | 'crlf' | 'cr';
  charset?: string;
  insert_final_newline?: boolean;
  trim_trailing_whitespace?: boolean;
  /** `block_scoped` | `file_scoped` (consumed by the project system / refactorings). */
  csharp_style_namespace_declarations?: string;
  raw: Record<string, string>;
}

interface Section {
  re: RegExp;
  hasSlash: boolean;
  props: Record<string, string>;
}
interface ParsedFile {
  root: boolean;
  sections: Section[];
}

function escapeRe(c: string): string {
  return /[\\^$.*+?()[\]{}|/-]/.test(c) ? `\\${c}` : c;
}

/** EditorConfig glob → regex source (spec: `*`, `**`, `?`, `[seq]`, `[!seq]`, `{a,b}`, `{n..m}`). */
export function globToRegexSource(glob: string): string {
  let out = '';
  let i = 0;
  while (i < glob.length) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 3;
        } else {
          out += '.*';
          i += 2;
        }
      } else {
        out += '[^/]*';
        i += 1;
      }
    } else if (c === '?') {
      out += '[^/]';
      i += 1;
    } else if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end < 0) {
        out += '\\[';
        i += 1;
      } else {
        let body = glob.slice(i + 1, end);
        if (body.startsWith('!')) body = `^${body.slice(1)}`;
        out += `[${body.replace(/\\/g, '\\\\')}]`;
        i = end + 1;
      }
    } else if (c === '{') {
      let depth = 0;
      let end = -1;
      for (let j = i; j < glob.length; j++) {
        if (glob[j] === '{') depth++;
        else if (glob[j] === '}' && --depth === 0) {
          end = j;
          break;
        }
      }
      if (end < 0) {
        out += '\\{';
        i += 1;
        continue;
      }
      const inner = glob.slice(i + 1, end);
      const range = /^(-?\d+)\.\.(-?\d+)$/.exec(inner);
      if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        out += hi - lo <= 500 ? `(?:${Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).join('|')})` : '-?\\d+';
      } else {
        const parts: string[] = [];
        let d = 0;
        let start = 0;
        for (let j = 0; j < inner.length; j++) {
          if (inner[j] === '{') d++;
          else if (inner[j] === '}') d--;
          else if (inner[j] === ',' && d === 0) {
            parts.push(inner.slice(start, j));
            start = j + 1;
          }
        }
        parts.push(inner.slice(start));
        out += parts.length > 1 ? `(?:${parts.map(globToRegexSource).join('|')})` : `\\{${globToRegexSource(inner)}\\}`;
      }
      i = end + 1;
    } else if (c === '\\' && i + 1 < glob.length) {
      out += escapeRe(glob[i + 1]);
      i += 2;
    } else {
      out += escapeRe(c);
      i += 1;
    }
  }
  return out;
}

export function parseEditorConfig(text: string): ParsedFile {
  const parsed: ParsedFile = { root: false, sections: [] };
  let current: Section | null = null;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#' || line[0] === ';') continue;
    if (line[0] === '[' && line.endsWith(']')) {
      const glob = line.slice(1, -1);
      const hasSlash = glob.replace(/^\//, '').includes('/');
      const src = globToRegexSource(glob.replace(/^\//, ''));
      let re: RegExp;
      try {
        re = new RegExp(hasSlash ? `^${src}$` : `^${src}$`, 'i');
      } catch {
        re = /$^/;
      }
      current = { re, hasSlash, props: {} };
      parsed.sections.push(current);
      continue;
    }
    const eq = line.search(/[=:]/);
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    const value = line.slice(eq + 1).trim().replace(/\s+[#;].*$/, '').toLowerCase();
    if (current) current.props[key] = value;
    else if (key === 'root') parsed.root = value === 'true';
  }
  return parsed;
}

function toProps(raw: Record<string, string>): EditorConfigProps {
  const num = (v: string | undefined): number | undefined => (v && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : undefined);
  const bool = (v: string | undefined): boolean | undefined => (v === 'true' ? true : v === 'false' ? false : undefined);
  const props: EditorConfigProps = { raw };
  if (raw.indent_style === 'space' || raw.indent_style === 'tab') props.indent_style = raw.indent_style;
  if (raw.indent_size === 'tab') props.indent_size = 'tab';
  else if (num(raw.indent_size)) props.indent_size = num(raw.indent_size);
  props.tab_width = num(raw.tab_width);
  if (raw.end_of_line === 'lf' || raw.end_of_line === 'crlf' || raw.end_of_line === 'cr') props.end_of_line = raw.end_of_line;
  props.charset = raw.charset;
  props.insert_final_newline = bool(raw.insert_final_newline);
  props.trim_trailing_whitespace = bool(raw.trim_trailing_whitespace);
  props.csharp_style_namespace_declarations = raw.csharp_style_namespace_declarations?.split(':')[0];
  return props;
}

/**
 * Resolves `.editorconfig` files by walking up the directory tree (stops at `root = true`).
 * Parsed files are cached per directory; call `invalidate` from FS events.
 */
export class EditorConfigResolver {
  private readonly cache = new Map<string, ParsedFile | null>();

  constructor(private readonly fs: FileSystemService) {}

  /** Drop cached data for a changed/created/deleted `.editorconfig` (or everything when omitted). */
  invalidate(editorConfigPath?: string): void {
    if (!editorConfigPath) this.cache.clear();
    else this.cache.delete(normalizeKey(dirname(editorConfigPath)));
  }

  private async load(dir: string): Promise<ParsedFile | null> {
    const key = normalizeKey(dir);
    if (this.cache.has(key)) return this.cache.get(key) ?? null;
    let parsed: ParsedFile | null = null;
    try {
      const file = join(dir, '.editorconfig');
      if (await this.fs.stat(file)) parsed = parseEditorConfig(new TextDecoder().decode(await this.fs.readBytes(file)));
    } catch {
      parsed = null;
    }
    this.cache.set(key, parsed);
    return parsed;
  }

  async resolve(filePath: string): Promise<EditorConfigProps> {
    const chain: { dir: string; file: ParsedFile }[] = [];
    let dir = dirname(filePath);
    for (let guard = 0; guard < 64; guard++) {
      const file = await this.load(dir);
      if (file) {
        chain.push({ dir, file });
        if (file.root) break;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    const merged: Record<string, string> = {};
    const fileKey = filePath.replace(/\\/g, '/').toLowerCase();
    for (const { dir: d, file } of chain.reverse()) {
      const dirKey = d.replace(/\\/g, '/').toLowerCase().replace(/\/$/, '');
      const rel = fileKey.startsWith(`${dirKey}/`) ? fileKey.slice(dirKey.length + 1) : fileKey;
      const base = rel.slice(rel.lastIndexOf('/') + 1);
      for (const s of file.sections) {
        // Section globs without a slash match the file name at any depth; others are anchored at the config dir.
        const target = s.hasSlash ? rel : base;
        if (s.re.test(target)) Object.assign(merged, s.props);
      }
    }
    return toProps(merged);
  }
}
