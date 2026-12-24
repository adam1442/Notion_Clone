import type * as Monaco from 'monaco-editor';
import { SEMANTIC_TOKEN_MODIFIERS, SEMANTIC_TOKEN_TYPES, SEMANTIC_TRAILING_LANGUAGE_MODIFIERS } from '@/features/editor/monaco/semanticLegend';
import type { LanguageBlock, ResolvedTheme, StyleSpec, StyleValue, TokenRule } from './model';

type Rule = Monaco.editor.ITokenThemeRule;

/** Monarch appends `.<postfix>` to every token of a language (`keyword.cs`), which makes per-language rules possible. */
export const LANGUAGE_POSTFIX: Record<string, string> = {
  csharp: '.cs', razor: '.razor', xaml: '.xaml', json: '.json', msbuild: '.xml', xml: '.xml', markdown: '.md', yaml: '.yaml', ini: '.ini',
  html: '.html', css: '.css', javascript: '.js', typescript: '.ts', sql: '.sql', powershell: '.ps', bat: '.bat', shell: '.shell',
  dockerfile: '.dockerfile', sln: '.sln', editorconfig: '.editorconfig', gitignore: '.gitignore',
};
export const postfixOf = (lang: string): string => LANGUAGE_POSTFIX[lang] ?? `.${lang}`;

/** Languages whose semantic-token providers tag every token with a `lang-<id>` modifier (see semanticLegend.ts). */
export const SEMANTIC_LANGUAGES = ['csharp', 'razor', 'xaml'] as const;

const strip = (c: string): string => c.replace(/^#/, '').toUpperCase();

function toStyle(v: StyleValue | undefined): { fg?: string; fontStyle?: string } {
  if (v === undefined) return {};
  const o: StyleSpec = typeof v === 'string' ? { foreground: v } : v;
  const fs = new Set((o.fontStyle ?? '').split(/\s+/).filter(Boolean));
  for (const k of ['bold', 'italic', 'underline', 'strikethrough'] as const) if (o[k] === true) fs.add(k); else if (o[k] === false) fs.delete(k);
  const hasFont = o.fontStyle !== undefined || ['bold', 'italic', 'underline', 'strikethrough'].some((k) => (o as Record<string, unknown>)[k] !== undefined);
  return { ...(o.foreground ? { fg: strip(o.foreground) } : {}), ...(hasFont ? { fontStyle: [...fs].join(' ') } : {}) };
}

function lexicalRules(rules: TokenRule[] | undefined, languages: string[] | undefined): Rule[] {
  const out: Rule[] = [];
  for (const r of rules ?? []) {
    if (!r || r.scope === undefined) continue;
    const langs = languages ?? r.languages;
    const s = toStyle(r.settings);
    for (const scope of Array.isArray(r.scope) ? r.scope : [r.scope]) {
      for (const l of langs && langs.length ? langs : [undefined]) {
        out.push({ token: l ? `${scope}${postfixOf(l)}` : scope, ...(s.fg ? { foreground: s.fg } : {}), ...(s.fontStyle !== undefined ? { fontStyle: s.fontStyle } : {}) });
      }
    }
  }
  return out;
}

// ---- semantic tokens -------------------------------------------------------------------------------------------------

const STYLE_MODS = SEMANTIC_TOKEN_MODIFIERS.filter((m) => !m.startsWith('lang-'));
const modOrder = (m: string): number => STYLE_MODS.indexOf(m as (typeof STYLE_MODS)[number]);
/** All ordered subsets of the style modifiers: the strings Monaco will look up (`type.deprecated.static`). */
const COMBOS: string[][] = (() => {
  const out: string[][] = [[]];
  for (const m of STYLE_MODS) for (const c of [...out]) out.push([...c, m]);
  return out.map((c) => c.sort((a, b) => modOrder(a) - modOrder(b)));
})();

interface Look { fg?: string; fontStyle?: string }

/** Mimics Monaco's trie lookup: the longest existing prefix of the dotted key wins. */
function lookup(table: Map<string, Look>, key: string): Look {
  let k = key;
  for (;;) {
    const hit = table.get(k);
    if (hit) return hit;
    const i = k.lastIndexOf('.');
    if (i < 0) return {};
    k = k.slice(0, i);
  }
}

interface Override { types: readonly string[]; mods: string[]; look: Look }

function parseOverrides(map: Record<string, StyleValue> | undefined): Override[] {
  const out: Override[] = [];
  for (const [key, v] of Object.entries(map ?? {})) {
    const [type, ...mods] = key.split('.');
    if (type !== '*' && !(SEMANTIC_TOKEN_TYPES as readonly string[]).includes(type)) continue;
    if (mods.some((m) => modOrder(m) < 0)) continue;
    out.push({ types: type === '*' ? SEMANTIC_TOKEN_TYPES : [type], mods, look: toStyle(v) });
  }
  return out.sort((a, b) => a.mods.length - b.mods.length);
}

function styled(base: Look, overrides: Override[], type: string, combo: string[]): Look {
  let cur = { ...base };
  for (const o of overrides) if (o.types.includes(type) && o.mods.every((m) => combo.includes(m))) cur = { ...cur, ...o.look };
  return cur;
}

const toRule = (token: string, l: Look): Rule => ({ token, ...(l.fg ? { foreground: l.fg } : {}), ...(l.fontStyle !== undefined ? { fontStyle: l.fontStyle } : {}) });

function semanticRules(base: Rule[], theme: ResolvedTheme): Rule[] {
  const table = new Map<string, Look>();
  const semantic = new Set<string>(SEMANTIC_TOKEN_TYPES);
  for (const r of base) {
    if (!semantic.has(r.token.split('.')[0])) continue;
    const prev = table.get(r.token) ?? {};
    table.set(r.token, { ...prev, ...(r.foreground ? { fg: r.foreground.toUpperCase() } : {}), ...(r.fontStyle !== undefined ? { fontStyle: r.fontStyle } : {}) });
  }
  const globalOv = parseOverrides(theme.editor.semanticTokenColors);
  const out: Rule[] = [];
  const merged = new Map<string, Look>();
  for (const type of SEMANTIC_TOKEN_TYPES) {
    for (const combo of COMBOS) {
      const key = [type, ...combo].join('.');
      // `lookup` on the *original* table: modifier variants that were never defined inherit like Monaco would.
      const look = styled(lookup(table, key), globalOv, type, combo);
      merged.set(key, look);
      if (globalOv.length) out.push(toRule(key, look));
    }
  }
  const langs = new Set<string>([...SEMANTIC_LANGUAGES, ...Object.keys(theme.editor.languages)]);
  for (const lang of langs) {
    const ov = parseOverrides(theme.editor.languages[lang]?.semanticTokenColors);
    if (!ov.length && !(SEMANTIC_LANGUAGES as readonly string[]).includes(lang)) continue;
    for (const type of SEMANTIC_TOKEN_TYPES) {
      for (const combo of COMBOS) {
        const key = [type, ...combo].join('.');
        const look = styled(merged.get(key) ?? {}, ov, type, combo);
        const trailing = (SEMANTIC_TRAILING_LANGUAGE_MODIFIERS as readonly string[]).includes(`lang-${lang}`);
        out.push(toRule((trailing ? [type, ...combo, `lang-${lang}`] : [type, `lang-${lang}`, ...combo]).join('.'), look));
      }
    }
  }
  return out;
}

/**
 * Rules contributed by the theme file on top of the palette + Rider scheme rules (`base`):
 * global and per-language `tokenColors` (lexical), global and per-language `semanticTokenColors`.
 */
export function themeFileRules(theme: ResolvedTheme, base: Rule[]): Rule[] {
  const out: Rule[] = [...lexicalRules(theme.editor.tokenColors, undefined)];
  for (const [lang, block] of Object.entries(theme.editor.languages) as [string, LanguageBlock][]) out.push(...lexicalRules(block.tokenColors, [lang]));
  // Semantic rules must see the lexical overrides as well (the user may restyle `keyword` globally).
  return [...out, ...semanticRules([...base, ...out], theme)];
}
