import { removeKeysWithPrefix, setKey, type EcSection } from './ecModel';

/** Documented values for `dotnet_naming_symbols.*` / `dotnet_naming_style.*`. */
export const NAMING_KINDS = ['class', 'struct', 'interface', 'enum', 'property', 'method', 'field', 'event', 'delegate', 'parameter', 'type_parameter', 'namespace', 'local', 'local_function'] as const;
export const NAMING_ACCESS = ['public', 'internal', 'private', 'protected', 'protected_internal', 'private_protected', 'local'] as const;
export const NAMING_MODIFIERS = ['abstract', 'async', 'const', 'readonly', 'static'] as const;
export const NAMING_CAPS = ['pascal_case', 'camel_case', 'first_word_upper', 'all_upper', 'all_lower'] as const;
export const NAMING_SEVERITIES = ['none', 'silent', 'suggestion', 'warning', 'error'] as const;

export interface NamingRule { name: string; symbols: string; style: string; severity: string }
export interface NamingSymbols { name: string; kinds: string; accessibilities: string; modifiers: string }
export interface NamingStyle { name: string; capitalization: string; prefix: string; suffix: string; separator: string }
export interface NamingModel { rules: NamingRule[]; symbols: NamingSymbols[]; styles: NamingStyle[] }
export interface NamingIssue { level: 'error' | 'warning'; message: string }

const KEY = /^dotnet_naming_(rule|symbols|style)\.([^.]+)\.(.+)$/i;

export function readNaming(sec: EcSection | undefined): NamingModel {
  const rules = new Map<string, NamingRule>();
  const symbols = new Map<string, NamingSymbols>();
  const styles = new Map<string, NamingStyle>();
  for (const e of sec?.entries ?? []) {
    const m = KEY.exec(e.key);
    if (!m) continue;
    const kind = m[1].toLowerCase();
    const name = m[2];
    const prop = m[3].toLowerCase();
    if (kind === 'rule') {
      const r = rules.get(name) ?? { name, symbols: '', style: '', severity: '' };
      if (prop === 'symbols') r.symbols = e.value;
      else if (prop === 'style') r.style = e.value;
      else if (prop === 'severity') r.severity = e.value.toLowerCase();
      rules.set(name, r);
    } else if (kind === 'symbols') {
      const s = symbols.get(name) ?? { name, kinds: '', accessibilities: '', modifiers: '' };
      if (prop === 'applicable_kinds') s.kinds = e.value;
      else if (prop === 'applicable_accessibilities') s.accessibilities = e.value;
      else if (prop === 'required_modifiers') s.modifiers = e.value;
      symbols.set(name, s);
    } else {
      const s = styles.get(name) ?? { name, capitalization: '', prefix: '', suffix: '', separator: '' };
      if (prop === 'capitalization') s.capitalization = e.value.toLowerCase();
      else if (prop === 'required_prefix') s.prefix = e.value;
      else if (prop === 'required_suffix') s.suffix = e.value;
      else if (prop === 'word_separator') s.separator = e.value;
      styles.set(name, s);
    }
  }
  return { rules: [...rules.values()], symbols: [...symbols.values()], styles: [...styles.values()] };
}

export const splitList = (v: string): string[] => v.split(',').map((s) => s.trim()).filter(Boolean);
const NAME_OK = /^[A-Za-z0-9_]+$/;

export function validateNaming(m: NamingModel): NamingIssue[] {
  const out: NamingIssue[] = [];
  const sy = new Set(m.symbols.map((s) => s.name));
  const st = new Set(m.styles.map((s) => s.name));
  for (const r of m.rules) {
    if (!NAME_OK.test(r.name)) out.push({ level: 'error', message: `Rule “${r.name}”: names may only contain letters, digits and “_”.` });
    if (!r.symbols) out.push({ level: 'error', message: `Rule “${r.name}” has no symbol group.` });
    else if (!sy.has(r.symbols)) out.push({ level: 'error', message: `Rule “${r.name}” refers to the missing symbol group “${r.symbols}”.` });
    if (!r.style) out.push({ level: 'error', message: `Rule “${r.name}” has no naming style.` });
    else if (!st.has(r.style)) out.push({ level: 'error', message: `Rule “${r.name}” refers to the missing naming style “${r.style}”.` });
    if (!(NAMING_SEVERITIES as readonly string[]).includes(r.severity)) out.push({ level: 'error', message: `Rule “${r.name}” needs a severity (${NAMING_SEVERITIES.join(', ')}).` });
  }
  for (const s of m.symbols) {
    const bad = splitList(s.kinds).filter((k) => k !== '*' && !(NAMING_KINDS as readonly string[]).includes(k));
    if (bad.length) out.push({ level: 'warning', message: `Symbol group “${s.name}”: unknown kind(s) ${bad.join(', ')}.` });
    if (!s.kinds) out.push({ level: 'warning', message: `Symbol group “${s.name}” has no applicable_kinds (all kinds match).` });
  }
  for (const s of m.styles) {
    if (!s.capitalization) out.push({ level: 'error', message: `Naming style “${s.name}” requires a capitalization.` });
    else if (!(NAMING_CAPS as readonly string[]).includes(s.capitalization)) out.push({ level: 'error', message: `Naming style “${s.name}”: unknown capitalization “${s.capitalization}”.` });
  }
  return out;
}

/** Text that the three parts of a rule would produce (shown in the rule editor). */
export function renderRule(r: NamingRule, s: NamingSymbols | undefined, st: NamingStyle | undefined): string {
  const lines = [`dotnet_naming_rule.${r.name}.severity = ${r.severity || 'suggestion'}`, `dotnet_naming_rule.${r.name}.symbols = ${r.symbols}`, `dotnet_naming_rule.${r.name}.style = ${r.style}`];
  if (s) {
    lines.push(`dotnet_naming_symbols.${s.name}.applicable_kinds = ${s.kinds}`);
    if (s.accessibilities) lines.push(`dotnet_naming_symbols.${s.name}.applicable_accessibilities = ${s.accessibilities}`);
    if (s.modifiers) lines.push(`dotnet_naming_symbols.${s.name}.required_modifiers = ${s.modifiers}`);
  }
  if (st) {
    lines.push(`dotnet_naming_style.${st.name}.capitalization = ${st.capitalization}`);
    if (st.prefix) lines.push(`dotnet_naming_style.${st.name}.required_prefix = ${st.prefix}`);
    if (st.suffix) lines.push(`dotnet_naming_style.${st.name}.required_suffix = ${st.suffix}`);
    if (st.separator) lines.push(`dotnet_naming_style.${st.name}.word_separator = ${st.separator}`);
  }
  return lines.join('\n');
}

/** Example identifier produced by a style (e.g. `_camelCase`). */
export function exampleName(st: NamingStyle | undefined): string {
  if (!st) return '';
  const words = ['my', 'sample', 'name'];
  const sep = st.separator;
  const cap = (w: string): string => w[0].toUpperCase() + w.slice(1);
  let core: string;
  switch (st.capitalization) {
    case 'pascal_case': core = words.map(cap).join(sep); break;
    case 'camel_case': core = words.map((w, i) => (i ? cap(w) : w)).join(sep); break;
    case 'first_word_upper': core = words.map((w, i) => (i ? w : cap(w))).join(sep); break;
    case 'all_upper': core = words.join(sep).toUpperCase(); break;
    case 'all_lower': core = words.join(sep); break;
    default: core = words.join(sep);
  }
  return `${st.prefix}${core}${st.suffix}`;
}

export function writeRule(text: string, glob: string, r: NamingRule): string {
  let t = setKey(text, glob, `dotnet_naming_rule.${r.name}.severity`, r.severity);
  t = setKey(t, glob, `dotnet_naming_rule.${r.name}.symbols`, r.symbols);
  return setKey(t, glob, `dotnet_naming_rule.${r.name}.style`, r.style);
}

export function writeSymbols(text: string, glob: string, s: NamingSymbols): string {
  const p = `dotnet_naming_symbols.${s.name}`;
  let t = setKey(text, glob, `${p}.applicable_kinds`, s.kinds);
  t = s.accessibilities ? setKey(t, glob, `${p}.applicable_accessibilities`, s.accessibilities) : removeKeysWithPrefix(t, glob, `${p}.applicable_accessibilities`);
  return s.modifiers ? setKey(t, glob, `${p}.required_modifiers`, s.modifiers) : removeKeysWithPrefix(t, glob, `${p}.required_modifiers`);
}

export function writeStyle(text: string, glob: string, s: NamingStyle): string {
  const p = `dotnet_naming_style.${s.name}`;
  let t = setKey(text, glob, `${p}.capitalization`, s.capitalization);
  for (const [prop, v] of [['required_prefix', s.prefix], ['required_suffix', s.suffix], ['word_separator', s.separator]] as const) {
    t = v ? setKey(t, glob, `${p}.${prop}`, v) : removeKeysWithPrefix(t, glob, `${p}.${prop}`);
  }
  return t;
}

export const removeRule = (text: string, glob: string, name: string): string => removeKeysWithPrefix(text, glob, `dotnet_naming_rule.${name}.`);
export const removeSymbols = (text: string, glob: string, name: string): string => removeKeysWithPrefix(text, glob, `dotnet_naming_symbols.${name}.`);
export const removeStyle = (text: string, glob: string, name: string): string => removeKeysWithPrefix(text, glob, `dotnet_naming_style.${name}.`);

/** A ready-to-add MVVM-friendly rule set: `_camelCase` private fields, `I` prefix for interfaces, PascalCase types. */
export const STARTER_RULES: { rule: NamingRule; symbols: NamingSymbols; style: NamingStyle }[] = [
  { rule: { name: 'private_fields_underscore', symbols: 'private_fields', style: 'underscore_camel', severity: 'suggestion' }, symbols: { name: 'private_fields', kinds: 'field', accessibilities: 'private', modifiers: '' }, style: { name: 'underscore_camel', capitalization: 'camel_case', prefix: '_', suffix: '', separator: '' } },
  { rule: { name: 'interfaces_begin_with_i', symbols: 'interface_symbols', style: 'prefix_i', severity: 'suggestion' }, symbols: { name: 'interface_symbols', kinds: 'interface', accessibilities: '', modifiers: '' }, style: { name: 'prefix_i', capitalization: 'pascal_case', prefix: 'I', suffix: '', separator: '' } },
  { rule: { name: 'types_pascal_case', symbols: 'type_symbols', style: 'pascal', severity: 'suggestion' }, symbols: { name: 'type_symbols', kinds: 'class, struct, enum, delegate', accessibilities: '', modifiers: '' }, style: { name: 'pascal', capitalization: 'pascal_case', prefix: '', suffix: '', separator: '' } },
];
