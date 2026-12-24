import type { PluginRecord } from '@/plugins';

/**
 * Query language of the plugin search box:
 *   free words (all must match) · "quoted phrases" · @installed @enabled @disabled @builtin @error @update
 *   @category:<c> @publisher:<p> (repeatable: OR) · @sort:name|recent|activation
 * Pure functions only — covered by unit tests.
 */
export const FLAGS = ['installed', 'enabled', 'disabled', 'builtin', 'error', 'update'] as const;
export type Flag = (typeof FLAGS)[number];
export const SORT_KEYS = ['name', 'recent', 'activation'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface PluginQuery {
  terms: string[];
  flags: Flag[];
  categories: string[];
  publishers: string[];
  sort: SortKey | null;
}

export interface FilterContext {
  /** Plugin ids with an update available. */
  updates: ReadonlySet<string>;
  /** When false, built-ins are hidden unless the query asks for `@builtin`. */
  showBuiltin: boolean;
}

export const emptyQuery = (): PluginQuery => ({ terms: [], flags: [], categories: [], publishers: [], sort: null });

const isFlag = (v: string): v is Flag => (FLAGS as readonly string[]).includes(v);
const isSort = (v: string): v is SortKey => (SORT_KEYS as readonly string[]).includes(v);

/** Splits on whitespace but keeps "quoted phrases" (also inside `@publisher:"Some Name"`) together. */
export function tokenize(input: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (const ch of input) {
    if (ch === '"') {
      quoted = !quoted;
      current += ch;
    } else if (/\s/.test(ch) && !quoted) {
      if (current) out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) out.push(current);
  return out;
}

const unquote = (s: string): string => s.replace(/^"(.*)"$/s, '$1').replace(/"/g, '');

export function parseQuery(input: string): PluginQuery {
  const q = emptyQuery();
  for (const token of tokenize(input)) {
    if (token.startsWith('@')) {
      const body = token.slice(1);
      const colon = body.indexOf(':');
      const key = (colon < 0 ? body : body.slice(0, colon)).toLowerCase();
      const value = colon < 0 ? '' : unquote(body.slice(colon + 1)).trim();
      if (colon < 0 && isFlag(key)) {
        if (!q.flags.includes(key)) q.flags.push(key);
        continue;
      }
      if (key === 'category' && value) {
        q.categories.push(value.toLowerCase());
        continue;
      }
      if (key === 'publisher' && value) {
        q.publishers.push(value.toLowerCase());
        continue;
      }
      if (key === 'sort' && isSort(value.toLowerCase())) {
        q.sort = value.toLowerCase() as SortKey;
        continue;
      }
    }
    const term = unquote(token).trim();
    if (term) q.terms.push(term.toLowerCase());
  }
  return q;
}

const quoteIfNeeded = (v: string): string => (/\s/.test(v) ? `"${v}"` : v);

export function serializeQuery(q: PluginQuery): string {
  return [
    ...q.flags.map((f) => `@${f}`),
    ...q.categories.map((c) => `@category:${quoteIfNeeded(c)}`),
    ...q.publishers.map((p) => `@publisher:${quoteIfNeeded(p)}`),
    ...(q.sort ? [`@sort:${q.sort}`] : []),
    ...q.terms.map(quoteIfNeeded),
  ].join(' ');
}

export interface QueryChip {
  id: string;
  label: string;
  /** Returns the query text without this chip. */
  remove(): string;
}

/** The chips mirror the structured part of the query (everything but free text). */
export function queryChips(input: string): QueryChip[] {
  const q = parseQuery(input);
  const without = (patch: Partial<PluginQuery>): string => serializeQuery({ ...q, ...patch });
  return [
    ...q.flags.map((f) => ({ id: `flag:${f}`, label: `@${f}`, remove: () => without({ flags: q.flags.filter((x) => x !== f) }) })),
    ...q.categories.map((c) => ({ id: `category:${c}`, label: `category: ${c}`, remove: () => without({ categories: q.categories.filter((x) => x !== c) }) })),
    ...q.publishers.map((p) => ({ id: `publisher:${p}`, label: `publisher: ${p}`, remove: () => without({ publishers: q.publishers.filter((x) => x !== p) }) })),
    ...(q.sort ? [{ id: `sort:${q.sort}`, label: `sort: ${q.sort}`, remove: () => without({ sort: null }) }] : []),
  ];
}

export const isBuiltin = (p: PluginRecord): boolean => p.manifest.kind === 'builtin';
/** Problems the user should look at. */
export const needsAttention = (p: PluginRecord): boolean => p.status === 'error' || p.status === 'blocked' || p.status === 'incompatible';

function matchesFlag(p: PluginRecord, flag: Flag, ctx: FilterContext): boolean {
  switch (flag) {
    case 'installed':
      return !isBuiltin(p);
    case 'builtin':
      return isBuiltin(p);
    case 'enabled':
      return p.enabled;
    case 'disabled':
      return !p.enabled;
    case 'error':
      return needsAttention(p);
    case 'update':
      return ctx.updates.has(p.id);
  }
}

const haystack = (p: PluginRecord): string =>
  [p.manifest.displayName, p.manifest.name, p.id, p.manifest.publisher, p.manifest.description, ...p.manifest.keywords, ...p.manifest.categories].join('\n').toLowerCase();

export function matchesQuery(p: PluginRecord, q: PluginQuery, ctx: FilterContext): boolean {
  if (!ctx.showBuiltin && isBuiltin(p) && !q.flags.includes('builtin')) return false;
  if (!q.flags.every((f) => matchesFlag(p, f, ctx))) return false;
  if (q.categories.length > 0 && !p.manifest.categories.some((c) => q.categories.includes(c.toLowerCase()))) return false;
  if (q.publishers.length > 0) {
    const publisher = p.manifest.publisher.toLowerCase();
    if (!q.publishers.some((x) => publisher.includes(x))) return false;
  }
  if (q.terms.length === 0) return true;
  const text = haystack(p);
  return q.terms.every((t) => text.includes(t));
}

const byName = (a: PluginRecord, b: PluginRecord): number => a.manifest.displayName.localeCompare(b.manifest.displayName, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);

export function sortPlugins(list: readonly PluginRecord[], key: SortKey | null): PluginRecord[] {
  const out = [...list];
  switch (key) {
    case 'recent':
      return out.sort((a, b) => (b.installedAt ?? 0) - (a.installedAt ?? 0) || byName(a, b));
    case 'activation':
      return out.sort((a, b) => (b.activationMs ?? -1) - (a.activationMs ?? -1) || byName(a, b));
    default:
      return out.sort(byName);
  }
}

export function filterAndSort(list: readonly PluginRecord[], input: string, ctx: FilterContext): PluginRecord[] {
  const q = parseQuery(input);
  return sortPlugins(list.filter((p) => matchesQuery(p, q, ctx)), q.sort);
}

export interface GroupCounts {
  all: number;
  enabled: number;
  disabled: number;
  builtin: number;
  error: number;
  update: number;
}

export function countGroups(list: readonly PluginRecord[], updates: ReadonlySet<string>): GroupCounts {
  const counts: GroupCounts = { all: list.length, enabled: 0, disabled: 0, builtin: 0, error: 0, update: 0 };
  for (const p of list) {
    if (p.enabled) counts.enabled += 1;
    else counts.disabled += 1;
    if (isBuiltin(p)) counts.builtin += 1;
    if (needsAttention(p)) counts.error += 1;
    if (updates.has(p.id)) counts.update += 1;
  }
  return counts;
}

/** Adds or removes a `@flag` in the query text (used by the group buttons). */
export function toggleFlagInQuery(input: string, flag: Flag): string {
  const q = parseQuery(input);
  q.flags = q.flags.includes(flag) ? q.flags.filter((f) => f !== flag) : [...q.flags.filter((f) => !(flag === 'enabled' && f === 'disabled') && !(flag === 'disabled' && f === 'enabled')), flag];
  return serializeQuery(q);
}
