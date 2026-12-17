import { DEFAULT_GROUPS, MSEV, SEV_NAME_OF, TAG_DEPRECATED, TAG_UNNECESSARY, type CategoryId, type GroupDef, type GroupRule, type HighlightLevel, type Override, type SevName } from './types';

/**
 * Pure per-diagnostic decision logic of the marker pipeline (stages 1–5). No Monaco, no DOM — also used by the
 * Problems window / Explorer “view” (`view.ts`) and unit-testable.
 */
export interface StageCfg {
  sources: Record<string, boolean>;
  overrides: Record<string, Override>;
  groups: Record<string, GroupRule>;
  /** Show flags per category. */
  show: Record<CategoryId, boolean>;
  anyGroupRule: boolean;
}
export interface Cand {
  /** Monaco severity number. */
  sev: number;
  code: string;
  tags: readonly number[];
  /** Source id: `lsp` | `xaml` | `build` | `git` | owner name. */
  src: string;
}
export interface Decision { sev: number; tags: readonly number[] }

/** Owner name → source toggle id. */
export const sourceOfOwner = (owner: string): string => (owner === 'lsp' || owner === 'xaml' || owner === 'build' || owner === 'git' ? owner : owner);

function codeList(def: GroupDef, rule: GroupRule | undefined): string[] {
  return rule?.codes ?? def.codes;
}

/** First matching group (case-insensitive code / prefix match). */
export function matchGroup(code: string, groups: Record<string, GroupRule>): { id: string; rule: GroupRule | undefined } | null {
  const up = code.toUpperCase();
  for (const def of DEFAULT_GROUPS) {
    const rule = groups[def.id];
    if (codeList(def, rule).some((c) => c.toUpperCase() === up) || def.prefixes.some((p) => up.startsWith(p.toUpperCase()))) return { id: def.id, rule };
  }
  return null;
}

/** Returns null when the diagnostic must not be shown. `exempt` = synthetic markers (settings preview). */
export function decide(c: Cand, cfg: StageCfg, level: HighlightLevel, exempt: boolean): Decision | null {
  // (1) source toggle
  if (!exempt && cfg.sources[c.src] === false) return null;
  let sev = c.sev;
  const code = c.code.toUpperCase();
  // (2) per-code override wins over (3) group rules
  const ov = code ? cfg.overrides[code] : undefined;
  if (ov && ov !== 'default') {
    if (ov === 'hidden') return null;
    sev = MSEV[ov];
  } else if (code && cfg.anyGroupRule) {
    const g = matchGroup(code, cfg.groups);
    if (g?.rule?.hidden) return null;
    if (g?.rule?.severity) sev = MSEV[g.rule.severity];
  }
  // (4) severity / tag visibility
  let tags = c.tags;
  if (tags.length) {
    if (!cfg.show.unnecessary && tags.includes(TAG_UNNECESSARY)) tags = tags.filter((t) => t !== TAG_UNNECESSARY);
    if (!cfg.show.deprecated && tags.includes(TAG_DEPRECATED)) tags = tags.filter((t) => t !== TAG_DEPRECATED);
    if (tags.length === 0 && c.tags.length > 0 && sev === MSEV.hint) return null;
  }
  const tagOnlyHint = sev === MSEV.hint && tags.length > 0;
  if (!tagOnlyHint) {
    const name: SevName = SEV_NAME_OF[sev] ?? 'error';
    if (!cfg.show[name]) return null;
  }
  // (5) highlighting level
  if (!exempt) {
    if (level === 'syntax') return null;
    if (level === 'errors' && sev !== MSEV.error) return null;
  }
  return { sev, tags };
}

/** Category used for counting/styling a marker (tag-only hints belong to their tag category). */
export function categoryOf(sev: number, tags: readonly number[]): CategoryId {
  if (sev === MSEV.hint && tags.includes(TAG_DEPRECATED)) return 'deprecated';
  if (sev === MSEV.hint && tags.includes(TAG_UNNECESSARY)) return 'unnecessary';
  return SEV_NAME_OF[sev] ?? 'error';
}
