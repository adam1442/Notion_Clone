/**
 * Curated option catalog types for the visual .editorconfig editor.
 * Only keys that are documented by Microsoft (“.NET code-style / formatting / naming rule options”) are listed;
 * anything we are not sure about is deliberately left out (the raw editor stays available for it).
 */
export type PageId = 'general' | 'csFormat' | 'csStyle' | 'dotnetStyle';
export type OptKind = 'bool' | 'enum' | 'int' | 'flags' | 'text';

export const SEVERITIES = ['none', 'silent', 'suggestion', 'warning', 'error'] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface OptDef {
  key: string;
  page: PageId;
  group: string;
  label: string;
  desc: string;
  kind: OptKind;
  /** bool: true/false · enum/flags: allowed tokens · int: extra non-numeric tokens (e.g. `tab`). */
  values?: readonly string[];
  /** The value accepts a `:severity` suffix (`true:suggestion`). */
  sev?: boolean;
  /** IDE default as documented (without severity). Omitted when not certain. */
  def?: string;
  /** Short static snippets keyed by value (`true` / `false` / enum token). */
  pv?: Record<string, string>;
}

type Extra = { sev?: boolean; def?: string; pv?: Record<string, string> };

export function maker(page: PageId) {
  return {
    bool: (key: string, group: string, label: string, desc: string, x: Extra = {}): OptDef => ({ key, page, group, label, desc, kind: 'bool', values: ['true', 'false'], ...x }),
    en: (key: string, group: string, label: string, desc: string, values: readonly string[], x: Extra = {}): OptDef => ({ key, page, group, label, desc, kind: 'enum', values, ...x }),
    flags: (key: string, group: string, label: string, desc: string, values: readonly string[], x: Extra = {}): OptDef => ({ key, page, group, label, desc, kind: 'flags', values, ...x }),
    int: (key: string, group: string, label: string, desc: string, values: readonly string[] = [], x: Extra = {}): OptDef => ({ key, page, group, label, desc, kind: 'int', values, ...x }),
    text: (key: string, group: string, label: string, desc: string, x: Extra = {}): OptDef => ({ key, page, group, label, desc, kind: 'text', ...x }),
  };
}

export interface SplitValue { main: string; sev: string | null }

/** `true:suggestion` → `{ main: 'true', sev: 'suggestion' }`. A trailing token that is not a severity stays in `main`. */
export function splitValue(raw: string): SplitValue {
  const i = raw.lastIndexOf(':');
  if (i > 0) {
    const tail = raw.slice(i + 1).trim().toLowerCase();
    if ((SEVERITIES as readonly string[]).includes(tail)) return { main: raw.slice(0, i).trim(), sev: tail };
  }
  return { main: raw.trim(), sev: null };
}

export const joinValue = (main: string, sev: string | null): string => (sev ? `${main}:${sev}` : main);
