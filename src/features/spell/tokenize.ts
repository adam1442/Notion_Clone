/**
 * Pure tokenizer for the spell checker (checked by tests/suites/trust-updates-spell.ts, no DOM / Monaco imports).
 * Finds the checkable regions of a document (C# comments / strings / identifiers, XAML text attributes, Markdown /
 * plain text), masks things that are not words (URLs, e-mail, GUIDs, hex, escapes, interpolations, user patterns) and
 * returns the candidate words with their offsets. Identifiers are split at camelCase / PascalCase / snake_case.
 */
import { normalizeFa, scriptOfWord } from './langs';

export type SpellMode = 'cs' | 'xml' | 'text';
export interface SpellScopes { comments: boolean; strings: boolean; identifiers: boolean; xamlText: boolean; text: boolean }
export type SpanKind = 'comment' | 'string' | 'identifier' | 'xaml' | 'text';
export interface Span { start: number; end: number; kind: SpanKind; interpolated?: boolean }
export interface WordHit { start: number; end: number; word: string; kind: SpanKind }
export interface ExtractOptions { minLength: number; maxWords: number; ignore: readonly RegExp[]; known?: ReadonlySet<string> }

export function modeOfLanguage(id: string): SpellMode | null {
  if (id === 'csharp') return 'cs';
  if (id === 'xml' || id === 'xaml' || id === 'html') return 'xml';
  if (id === 'markdown' || id === 'plaintext') return 'text';
  return null;
}

/** Technical words that would otherwise drown real findings (compared lower-cased). */
const DEV_WORDS = new Set(('xaml wpf mvvm csproj nuget dotnet msbuild roslyn json xml yaml async await params args enum struct namespace bool int uint ulong ushort sbyte ' +
  'lsp ide tooltip viewmodel viewmodels datacontext dispatcher uri url urls api apis ui ux uid guid guids http https tcp udp sql linq ef orm dto dtos ' +
  'github git gitignore repo repos config configs init param util utils impl obj dev env stdout stderr stdin utf ascii unicode regex webview ' +
  'unmanaged readonly nullable nameof typeof sizeof stackalloc checkbox combobox textbox listbox datagrid stackpanel dockpanel ').split(' '));

const ID_START = /[A-Za-z_]/;
const ID_PART = /[A-Za-z0-9_]/;

export function csSpans(t: string, sc: SpellScopes): Span[] {
  const out: Span[] = [];
  const n = t.length;
  let i = 0;
  while (i < n) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') {
      let e = t.indexOf('\n', i);
      if (e < 0) e = n;
      if (sc.comments) out.push({ start: i + 2, end: e, kind: 'comment' });
      i = e;
    } else if (c === '/' && t[i + 1] === '*') {
      const e = t.indexOf('*/', i + 2);
      if (sc.comments) out.push({ start: i + 2, end: e < 0 ? n : e, kind: 'comment' });
      i = e < 0 ? n : e + 2;
    } else if (c === '"') {
      const interpolated = t[i - 1] === '$' || (t[i - 1] === '@' && t[i - 2] === '$') || (t[i - 1] === '$' && t[i - 2] === '@');
      const verbatim = t[i - 1] === '@' || (t[i - 1] === '$' && t[i - 2] === '@');
      let end: number;
      let next: number;
      if (t.startsWith('"""', i)) {
        let q = 3;
        while (t[i + q] === '"') q++;
        const close = t.indexOf('"'.repeat(q), i + q);
        end = close < 0 ? n : close;
        next = close < 0 ? n : close + q;
        if (sc.strings) out.push({ start: i + q, end, kind: 'string', interpolated });
      } else {
        let j = i + 1;
        while (j < n) {
          const d = t[j];
          if (!verbatim && d === '\\') { j += 2; continue; }
          if (d === '"') { if (verbatim && t[j + 1] === '"') { j += 2; continue; } break; }
          if (d === '\n' && !verbatim) break;
          j++;
        }
        end = Math.min(j, n);
        next = Math.min(j + 1, n);
        if (sc.strings) out.push({ start: i + 1, end, kind: 'string', interpolated });
      }
      i = next;
    } else if (c === "'") {
      let j = i + 1;
      j += t[j] === '\\' ? 2 : 1;
      while (j < n && t[j] !== "'" && t[j] !== '\n' && j - i < 12) j++; // '\u1234'
      i = t[j] === "'" ? j + 1 : i + 1;
    } else if (c >= '0' && c <= '9') {
      while (i < n && /[0-9A-Za-z_.]/.test(t[i])) i++;
    } else if (ID_START.test(c)) {
      let j = i + 1;
      while (j < n && ID_PART.test(t[j])) j++;
      if (sc.identifiers) out.push({ start: i, end: j, kind: 'identifier' });
      i = j;
    } else i++;
  }
  return out;
}

export function xmlSpans(t: string, sc: SpellScopes): Span[] {
  const out: Span[] = [];
  if (sc.comments) for (const m of t.matchAll(/<!--([\s\S]*?)-->/g)) out.push({ start: (m.index ?? 0) + 4, end: (m.index ?? 0) + 4 + m[1].length, kind: 'comment' });
  if (sc.xamlText) {
    for (const m of t.matchAll(/(?<![\w.:])(Content|Text|Header|ToolTip|Title)\s*=\s*"([^"]*)"/g)) {
      const v = m[2];
      if (v.startsWith('{')) continue; // {Binding …} / {StaticResource …}
      const end = (m.index ?? 0) + m[0].length - 1;
      out.push({ start: end - v.length, end, kind: 'xaml' });
    }
  }
  return out;
}

export function textSpans(t: string, sc: SpellScopes): Span[] {
  return sc.text ? [{ start: 0, end: t.length, kind: 'text' }] : [];
}

/** Markdown: blank fenced blocks and inline code (same length, so offsets stay valid). */
export function maskMarkdown(t: string): string {
  const blank = (s: string): string => s.replace(/[^\n]/g, ' ');
  return t.replace(/^(```|~~~)[\s\S]*?^\1/gm, blank).replace(/`[^`\n]*`/g, blank);
}

const blankRe = (s: string, re: RegExp): string => s.replace(re, (m) => ' '.repeat(m.length));
const URL_RE = /\b(?:https?|ftp|file):\/\/\S+|\bwww\.\S+/gi;
const MAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const GUID_RE = /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi;
const HEX_RE = /\b0x[0-9a-f]+\b|#[0-9a-f]{3,8}\b/gi;
const ESC_RE = /\\(?:u[0-9a-fA-F]{4}|x[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{8}|.)/g;
const BRACE_RE = /\{[^{}\n]*\}/g;
const ENTITY_RE = /&(?:[a-z]+|#\d+|#x[0-9a-f]+);/gi;

/** Blanks everything that is not prose; same length as the input. */
export function maskNonWords(s: string, span: Span, ignore: readonly RegExp[]): string {
  let t = s;
  for (const re of [URL_RE, MAIL_RE, GUID_RE, HEX_RE]) t = blankRe(t, re);
  if (span.kind === 'string') { t = blankRe(t, ESC_RE); if (span.interpolated) t = blankRe(t, BRACE_RE); }
  if (span.kind === 'xaml') t = blankRe(t, ENTITY_RE);
  for (const re of ignore) t = blankRe(t, re);
  return t;
}

const WORD_RE = /[\p{L}\p{M}\u200c]+(?:['\u2019][\p{L}]+)*/gu;
const CAMEL_RE = /[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g;

function pushWord(out: WordHit[], opt: ExtractOptions, start: number, raw: string, kind: SpanKind): void {
  const arabic = scriptOfWord(raw) === 'arabic';
  const word = arabic ? normalizeFa(raw) : raw.replace(/\u2019/g, "'");
  if (word.replace(/\u200c/g, '').length < opt.minLength) return;
  if (!arabic) {
    if (word === word.toUpperCase() && word.length <= 6) return; // XAML, HTTP, WPF …
    const low = word.toLowerCase();
    if (DEV_WORDS.has(low)) return;
  }
  if (opt.known?.has(word.toLowerCase())) return;
  out.push({ start, end: start + raw.length, word, kind });
}

/** Candidate words of one document (already masked per span). Stops at `maxWords`. */
export function extractWords(text: string, mode: SpellMode, sc: SpellScopes, opt: ExtractOptions): WordHit[] {
  const src = mode === 'text' ? maskMarkdown(text) : text;
  const spans = mode === 'cs' ? csSpans(src, sc) : mode === 'xml' ? xmlSpans(src, sc) : textSpans(src, sc);
  const out: WordHit[] = [];
  const seen = new Set<number>();
  for (const span of spans) {
    if (out.length >= opt.maxWords) break;
    const part = maskNonWords(src.slice(span.start, span.end), span, opt.ignore);
    if (span.kind === 'identifier') {
      for (const p of part.matchAll(CAMEL_RE)) {
        const at = span.start + (p.index ?? 0);
        if (!seen.has(at)) { seen.add(at); pushWord(out, opt, at, p[0], span.kind); }
      }
      continue;
    }
    for (const m of part.matchAll(WORD_RE)) {
      const idx = m.index ?? 0;
      const before = part[idx - 1];
      const after = part[idx + m[0].length];
      if ((before !== undefined && /[0-9]/.test(before)) || (after !== undefined && /[0-9]/.test(after))) continue; // words with digits
      const token = m[0];
      if (scriptOfWord(token) === 'latin' && /[a-z][A-Z]/.test(token)) {
        for (const p of token.matchAll(CAMEL_RE)) { // userName → user, Name
          const at = span.start + idx + (p.index ?? 0);
          if (!seen.has(at)) { seen.add(at); pushWord(out, opt, at, p[0], span.kind); }
        }
      } else {
        const at = span.start + idx;
        if (!seen.has(at)) { seen.add(at); pushWord(out, opt, at, token, span.kind); }
      }
      if (out.length >= opt.maxWords) break;
    }
  }
  return out;
}

/** Compiles the user's ignore patterns (one regex per line); invalid lines are skipped and reported. */
export function compileIgnore(lines: readonly string[]): { res: RegExp[]; errors: string[] } {
  const res: RegExp[] = [];
  const errors: string[] = [];
  for (const l of lines) {
    const s = l.trim();
    if (!s) continue;
    try { res.push(new RegExp(s, 'gu')); } catch { errors.push(s); }
  }
  return { res, errors };
}
