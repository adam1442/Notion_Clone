import type { Diagnostic } from '@/features/lsp/types';

/** Text appended to downgraded diagnostics. */
export const GENERATED_HINT = 'generated at build from XAML — regenerate to refresh';

export interface FilterContext {
  /** Root-scope x:Names of the paired XAML. */
  names: ReadonlySet<string>;
  /** Simple name of the code-behind class (`MainWindow`). */
  className: string;
  /** The C# file has a paired XAML (so `InitializeComponent` is generated). */
  paired: boolean;
}

export type MatchKind = 'name' | 'member' | 'initialize';
export interface Match {
  kind: MatchKind;
  identifier: string;
}

const QUOTED = /['‘’"“”]([\p{L}_][\p{L}\p{Nd}_.<>]*)['‘’"“”]/gu;

/** Identifiers in quotes, in order (`'MainWindow' does not contain a definition for 'btnSave'…` → [MainWindow, btnSave]). */
export function quotedIdentifiers(message: string): string[] {
  const out: string[] = [];
  for (const m of message.matchAll(QUOTED)) out.push(m[1]);
  return out;
}

export function codeOf(d: Pick<Diagnostic, 'code'>): string {
  const c = d.code as unknown;
  if (c === undefined || c === null) return '';
  if (typeof c === 'object') return String((c as { value?: unknown }).value ?? '');
  return String(c);
}

/** Candidate codes the layer may touch; everything else is never inspected. */
export const CANDIDATE_CODES: ReadonlySet<string> = new Set(['CS0103', 'CS1061', 'CS0117']);

const simple = (n: string): string => n.slice(n.lastIndexOf('.') + 1);

/**
 * Decides whether a diagnostic is the (false) consequence of the not-yet-visible generated code:
 *  - CS0103 “The name 'x' does not exist…” with x ∈ names, or x = InitializeComponent for a paired class;
 *  - CS1061/CS0117 “'Class' does not contain a definition for 'x'…” with Class = the code-behind class and x ∈ names / InitializeComponent.
 */
export function classify(d: Pick<Diagnostic, 'code' | 'message'>, ctx: FilterContext): Match | null {
  let code = codeOf(d);
  const message = typeof d.message === 'string' ? d.message : String((d.message as { value?: string }).value ?? '');
  if (!code) {
    if (/does not exist in the current context/i.test(message)) code = 'CS0103';
    else return null;
  }
  if (!CANDIDATE_CODES.has(code)) return null;
  const ids = quotedIdentifiers(message);
  if (code === 'CS0103') {
    const id = ids[0];
    if (!id) return null;
    if (id === 'InitializeComponent') return ctx.paired ? { kind: 'initialize', identifier: id } : null;
    return ctx.names.has(id) ? { kind: 'name', identifier: id } : null;
  }
  if (ids.length < 2 || simple(ids[0]) !== ctx.className) return null;
  const id = ids[1];
  if (id === 'InitializeComponent') return ctx.paired ? { kind: 'initialize', identifier: id } : null;
  return ctx.names.has(id) ? { kind: 'member', identifier: id } : null;
}

export interface FilterResult {
  items: Diagnostic[];
  suppressed: Match[];
}

/** `hint`: keep as severity-Hint with an explanation; `drop`: remove. Non-matching diagnostics are returned untouched (same objects). */
export function applyFilter(items: Diagnostic[], ctx: FilterContext, mode: 'hint' | 'drop'): FilterResult {
  const suppressed: Match[] = [];
  let changed = false;
  const out: Diagnostic[] = [];
  for (const d of items) {
    const m = classify(d, ctx);
    if (!m) {
      out.push(d);
      continue;
    }
    changed = true;
    suppressed.push(m);
    if (mode === 'hint') out.push({ ...d, severity: 4, message: `${d.message}\n(${GENERATED_HINT})` });
  }
  return { items: changed ? out : items, suppressed };
}

/** True when at least one diagnostic could be a candidate (cheap pre-check before any lookup). */
export const hasCandidates = (items: readonly Diagnostic[]): boolean => items.some((d) => CANDIDATE_CODES.has(codeOf(d)) || (!codeOf(d) && /does not exist in the current context/i.test(String(d.message))));
