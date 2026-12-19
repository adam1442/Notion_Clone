/**
 * Tolerant parser for WPF data-binding trace lines (`System.Windows.Data Error: 40 : …`).
 * Pure: no store, no DOM. Handles a prefix before the category, localized message text (fields are located by their
 * fixed `BindingExpression:` labels, not by the prose), Persian/Unicode names, generic type names and lines that were
 * split across several output lines.
 */

export type BindingKind =
  | 'path-not-found'
  | 'source-not-found'
  | 'invalid-value'
  | 'convert'
  | 'convert-back'
  | 'update-source'
  | 'get-value'
  | 'type-conversion'
  | 'other';

export type BindingLevel = 'Critical' | 'Error' | 'Warning' | 'Information' | 'Verbose';

export interface BindingError {
  kind: BindingKind;
  /** The number printed after the level (not a stable public contract; the message text is preferred for classification). */
  number: number;
  level: BindingLevel;
  /** Free text before the `BindingExpression:` part. */
  message: string;
  /** `BindingExpression:Path=…` */
  path?: string;
  /** Simple/full type name of `DataItem='…'` (undefined for `DataItem=null`). */
  dataItemType?: string;
  dataItemName?: string;
  targetElement?: string;
  targetName?: string;
  targetProperty?: string;
  targetPropertyType?: string;
  /** Member reported as missing (`'Foo' property not found on …`). */
  failedMember?: string;
  /** Type reported to lack the member. */
  onType?: string;
  converter?: string;
  /** Exception text that trails the line (`FormatException:'…'`). */
  inner?: string;
  /** Verbose chatter (WPF level Information/Verbose, or Warning ≥ 50) that is not a failure. */
  noise: boolean;
  raw: string;
}

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const HEADER = /System\.Windows\.Data\s+(Critical|Error|Warning|Information|Verbose)\s*:\s*(\d+)\s*:\s?(.*)$/u;
const CONTINUATION = /^(?:\s+\S|BindingExpression\s*:|DataItem\s*=|target (?:element|property) is|[\p{L}_][\p{L}\p{N}_.]*Exception\b)/u;
const MAX_CONTINUATION = 8;

const PATH_RE = /BindingExpression\s*:\s*Path=(.*?)\s*;\s*DataItem=/u;
const PATH_LOOSE_RE = /\bPath=([^;]*)/u;
const DATA_ITEM_RE = /DataItem=(?:null|'([^']*)'(?: \(([^)]*)\))?)/u;
const TARGET_EL_RE = /target element is (?:null|'([^']*)'(?: \(Name='([^']*)'\))?)/u;
const TARGET_PROP_RE = /target property is (?:null|'([^']*)'(?: \(type '([^']*)'\))?)/u;
const TAIL_RE = /target property is (?:null|'[^']*'(?: \(type '[^']*'\))?)\s*(.*)$/u;
const MEMBER_RE = /'([^']*)' property not found on 'object' ''(.*?)'(?: \([^)]*\))?'/u;
const NAME_IN_PAREN = /Name='([^']*)'/u;

export function classify(number: number, message: string): BindingKind {
  if (/property not found on/i.test(message)) return 'path-not-found';
  if (/Cannot find (?:governing FrameworkElement|source for binding)/i.test(message)) return 'source-not-found';
  if (/ConvertBack/i.test(message) && /cannot convert|failed/i.test(message)) return 'convert-back';
  if (/converter failed to convert/i.test(message)) return 'convert';
  if (/not valid for target property/i.test(message)) return 'invalid-value';
  if (/Cannot save value from target back to source/i.test(message)) return 'update-source';
  if (/Cannot get '[^']*' value/i.test(message)) return 'get-value';
  if (/Cannot convert '.*' from type/i.test(message)) return 'type-conversion';
  switch (number) {
    case 39:
    case 40:
      return 'path-not-found';
    case 2:
    case 4:
      return 'source-not-found';
    case 5:
      return 'invalid-value';
    case 6:
      return 'convert';
    case 7:
      return 'convert-back';
    case 8:
      return 'update-source';
    case 16:
    case 17:
      return 'get-value';
    case 23:
      return 'type-conversion';
    default:
      return 'other';
  }
}

const orUndef = (s: string | undefined): string | undefined => (s && s.length ? s : undefined);

function build(level: BindingLevel, number: number, body: string, raw: string): BindingError {
  const exprAt = body.search(/BindingExpression\s*:/);
  const message = (exprAt >= 0 ? body.slice(0, exprAt) : body).trim().replace(/[.;]\s*$/, '');
  const path = (PATH_RE.exec(body) ?? PATH_LOOSE_RE.exec(body))?.[1]?.trim();
  const di = DATA_ITEM_RE.exec(body);
  const te = TARGET_EL_RE.exec(body);
  const tp = TARGET_PROP_RE.exec(body);
  const mem = MEMBER_RE.exec(body);
  const conv = /'([^'\s]+)' converter failed/.exec(body) ?? /\bConverter\s*=\s*'([^']+)'/.exec(body);
  const tail = TAIL_RE.exec(body)?.[1]?.trim();
  const dataItemName = di?.[2] ? NAME_IN_PAREN.exec(di[2])?.[1] : undefined;
  return {
    kind: classify(number, body),
    number,
    level,
    message,
    path: orUndef(path),
    dataItemType: orUndef(di?.[1]),
    dataItemName: orUndef(dataItemName),
    targetElement: orUndef(te?.[1]),
    targetName: orUndef(te?.[2]),
    targetProperty: orUndef(tp?.[1]),
    targetPropertyType: orUndef(tp?.[2]),
    failedMember: orUndef(mem?.[1]),
    onType: orUndef(mem?.[2]),
    converter: orUndef(conv?.[1]),
    inner: orUndef(tail),
    noise: level === 'Information' || level === 'Verbose' || (level === 'Warning' && number >= 50),
    raw,
  };
}

/** Parses one self-contained line (no continuation handling). */
export function parseBindingLine(line: string): BindingError | null {
  const clean = line.replace(ANSI, '');
  const m = HEADER.exec(clean);
  if (!m) return null;
  return build(m[1] as BindingLevel, Number(m[2]), m[3], clean.slice(Math.max(0, clean.indexOf('System.Windows.Data'))));
}

const isComplete = (body: string): boolean => /target property is/.test(body) || !/BindingExpression/.test(body);

/** Streaming parser with multi-line continuation. `push` returns the errors finished by this line. */
export class BindingErrorParser {
  private head: { level: BindingLevel; number: number; text: string; raw: string; extra: number } | null = null;

  /** True while a header is waiting for continuation lines. */
  get open(): boolean {
    return this.head !== null;
  }

  push(line: string): BindingError[] {
    const clean = line.replace(ANSI, '').replace(/\r$/, '');
    const out: BindingError[] = [];
    const h = HEADER.exec(clean);
    if (h) {
      const done = this.flush();
      if (done) out.push(done);
      const text = h[3];
      const raw = clean.slice(Math.max(0, clean.indexOf('System.Windows.Data')));
      if (isComplete(text)) out.push(build(h[1] as BindingLevel, Number(h[2]), text, raw));
      else this.head = { level: h[1] as BindingLevel, number: Number(h[2]), text, raw, extra: 0 };
      return out;
    }
    if (this.head) {
      if (CONTINUATION.test(clean) && this.head.extra < MAX_CONTINUATION) {
        this.head.text += ` ${clean.trim()}`;
        this.head.raw += `\n${clean}`;
        this.head.extra++;
        if (isComplete(this.head.text)) {
          const d = this.head;
          this.head = null;
          out.push(build(d.level, d.number, d.text, d.raw));
        }
      } else {
        const done = this.flush();
        if (done) out.push(done);
      }
    }
    return out;
  }

  flush(): BindingError | null {
    const d = this.head;
    this.head = null;
    return d ? build(d.level, d.number, d.text, d.raw) : null;
  }
}

/** Last segment of a possibly namespace-qualified/generic type name: `A.B.Vm`1[[…]]` → `Vm`. */
export function simpleTypeName(t: string | undefined): string {
  if (!t) return '';
  let s = t.replace(/\[\[.*$/u, '');
  const tick = s.indexOf('`');
  if (tick >= 0) s = s.slice(0, tick);
  s = s.replace(/<.*$/u, '');
  const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf('+'));
  return i >= 0 ? s.slice(i + 1) : s;
}

/** Dedupe key: (error kind, path, target element/property, data item type). */
export function groupKey(e: BindingError): string {
  return [e.kind, e.path ?? '', `${e.targetElement ?? ''}.${e.targetProperty ?? ''}`, e.dataItemType ?? ''].join('|');
}
