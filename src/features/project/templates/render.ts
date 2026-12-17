/**
 * Template renderer (pure). Variables: $NAMESPACE$ $CLASS$ $FILE$ $DATE$ $YEAR$ $USER$ $PROJECT$ $TFM$ (+ $ROOTNS$ $SDK$ $TFMVER$).
 * Structural markers (alone on a line): $USINGS$, $NS_OPEN$ … $NS_CLOSE$ (file-scoped or block-scoped, body re-indented), $END$ = caret.
 * Conditional blocks: lines `#if NAME`, `#if !NAME`, `#else`, `#endif` where NAME is UPPER_SNAKE (NULLABLE, FILE_SCOPED, IMPLICIT_USINGS, …).
 */
import { sanitizeIdentifier, type NamespaceStyle } from '../namespace';
import type { TemplateDef } from './types';

export interface RenderContext {
  /** The name typed by the user (file stem). */
  name: string;
  namespace: string;
  style: NamespaceStyle;
  flags: Record<string, boolean>;
  vars: Record<string, string>;
  usings: readonly string[];
  implicit: ReadonlySet<string>;
  indent: string;
  eol: '\n' | '\r\n';
  now?: Date;
}

export interface RenderedFile {
  name: string;
  text: string;
  main: boolean;
  caret?: { line: number; column: number };
}

const DIRECTIVE = /^#(if|else|endif)\b\s*(!?)([A-Z][A-Z0-9_]*)?\s*$/;

export function applyConditionals(text: string, flags: Record<string, boolean>): string {
  const out: string[] = [];
  const stack: { active: boolean; parent: boolean; value: boolean }[] = [];
  const live = (): boolean => (stack.length === 0 ? true : stack[stack.length - 1].active);
  for (const line of text.split('\n')) {
    const m = DIRECTIVE.exec(line.replace(/\r$/, ''));
    if (m && (m[1] === 'endif' || m[1] === 'else' || m[3])) {
      if (m[1] === 'if') {
        const v = (flags[m[3]] ?? false) !== (m[2] === '!');
        const parent = live();
        stack.push({ parent, value: v, active: parent && v });
      } else if (m[1] === 'else' && stack.length) {
        const top = stack[stack.length - 1];
        top.active = top.parent && !top.value;
      } else if (m[1] === 'endif' && stack.length) stack.pop();
      continue;
    }
    if (live()) out.push(line);
  }
  return out.join('\n');
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function renderText(source: string, ctx: RenderContext): { text: string; caret?: { line: number; column: number } } {
  const now = ctx.now ?? new Date();
  const map: Record<string, string> = {
    NAMESPACE: ctx.namespace,
    CLASS: sanitizeIdentifier(ctx.name),
    FILE: ctx.name,
    DATE: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    YEAR: String(now.getFullYear()),
    ...ctx.vars,
  };
  const flags = { FILE_SCOPED: ctx.style === 'file-scoped', ...ctx.flags };
  const body = applyConditionals(source.replace(/\r\n/g, '\n'), flags).replace(/\$([A-Z][A-Z0-9_]*)\$/g, (m, k: string) => (k in map ? map[k] : m));

  const lines: string[] = [];
  let inNs = false;
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (t === '$USINGS$') {
      const list = Array.from(new Set(ctx.usings)).filter((u) => !ctx.implicit.has(u));
      list.sort((a, b) => {
        const sa = a === 'System' || a.startsWith('System.') ? 0 : 1;
        const sb = b === 'System' || b.startsWith('System.') ? 0 : 1;
        return sa - sb || (a < b ? -1 : a > b ? 1 : 0);
      });
      if (list.length) lines.push(...list.map((u) => `using ${u};`), '');
    } else if (t === '$NS_OPEN$') {
      if (!ctx.namespace) continue;
      if (ctx.style === 'file-scoped') lines.push(`namespace ${ctx.namespace};`, '');
      else {
        lines.push(`namespace ${ctx.namespace}`, '{');
        inNs = true;
      }
    } else if (t === '$NS_CLOSE$') {
      if (inNs) lines.push('}');
      inNs = false;
    } else lines.push(inNs && t !== '' ? ctx.indent + line : line);
  }
  let text = lines.join(ctx.eol);
  if (text !== '' && !text.endsWith(ctx.eol)) text += ctx.eol;
  const idx = text.indexOf('$END$');
  if (idx < 0) return { text };
  const before = text.slice(0, idx);
  const line = before.split('\n').length;
  const column = idx - (before.lastIndexOf('\n') + 1) + 1;
  return { text: text.slice(0, idx) + text.slice(idx + 5), caret: { line, column } };
}

export function renderTemplate(def: TemplateDef, textOf: (key: string) => string | undefined, ctx: RenderContext, opts: Record<string, boolean> = {}, framework = 'xunit'): RenderedFile[] {
  const out: RenderedFile[] = [];
  for (const f of def.files) {
    if (f.if && !opts[f.if]) continue;
    const src = textOf(f.text.replace('{framework}', framework));
    if (src === undefined) throw new Error(`Missing template text: ${f.text}`);
    const r = renderText(src, ctx);
    out.push({ name: f.name.replace('$FILE$', ctx.name), text: r.text, main: !!f.main, caret: r.caret });
  }
  return out;
}
