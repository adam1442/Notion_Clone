import { isKnownKey, optionByKey, splitValue, SEVERITIES, type OptDef } from './catalog';
import { effectiveEntries, type EcDoc } from './ecModel';
import { readNaming, validateNaming } from './ecNaming';

export interface EcIssue { line: number; level: 'error' | 'warning' | 'hint'; message: string }

const DIAG = /^dotnet_diagnostic\.([^.]+)\.severity$/i;
const DIAG_ID = /^[A-Za-z]{1,6}\d{3,5}$/;
const SEV_SET = new Set<string>(SEVERITIES);

function checkValue(o: OptDef, raw: string): string | null {
  const { main, sev } = splitValue(raw);
  if (raw.includes(':') && !sev) return `“${raw}”: the text after “:” is not a severity (${SEVERITIES.join(', ')}).`;
  if (sev && !o.sev) return `${o.key} does not accept a severity suffix.`;
  const v = main.toLowerCase();
  switch (o.kind) {
    case 'bool': return v === 'true' || v === 'false' ? null : `${o.key} must be true or false.`;
    case 'enum': return (o.values ?? []).includes(v) ? null : `Unknown value “${main}”. Allowed: ${(o.values ?? []).join(', ')}.`;
    case 'int': return /^[1-9]\d*$/.test(v) || (o.values ?? []).includes(v) ? null : `${o.key} must be a positive number${o.values?.length ? ` or ${o.values.join(', ')}` : ''}.`;
    case 'flags': {
      const parts = v.split(',').map((s) => s.trim()).filter(Boolean);
      const bad = parts.filter((p) => !(o.values ?? []).includes(p));
      return bad.length ? `Unknown value(s): ${bad.join(', ')}.` : null;
    }
    default: return null;
  }
}

/** `*.cs` → {cs}, `*.{cs,vb}` → {cs,vb}, `*` → null (matches everything), anything else → undefined (not comparable). */
function extsOf(glob: string): Set<string> | null | undefined {
  if (glob === '*' || glob === '**') return null;
  const m = /^\*\*?\.(?:\{([^{}]+)\}|([A-Za-z0-9_-]+))$/.exec(glob);
  if (!m) return undefined;
  return new Set((m[1] ?? m[2]).split(',').map((s) => s.trim().toLowerCase()));
}

function balanced(glob: string): boolean {
  let b = 0;
  let k = 0;
  for (const c of glob) {
    if (c === '{') b++; else if (c === '}') b--; else if (c === '[') k++; else if (c === ']') k--;
    if (b < 0 || k < 0) return false;
  }
  return b === 0 && k === 0;
}

export function validateEc(doc: EcDoc, opts: { hintUnknown: boolean }): EcIssue[] {
  const out: EcIssue[] = [];
  const seen = new Map<string, number>();
  doc.sections.forEach((s) => {
    if (!balanced(s.glob)) out.push({ line: s.header, level: 'error', message: `The glob [${s.glob}] has unbalanced braces or brackets.` });
    if (!s.glob.trim()) out.push({ line: s.header, level: 'error', message: 'Empty section glob.' });
    const prev = seen.get(s.glob);
    if (prev !== undefined) out.push({ line: s.header, level: 'warning', message: `Duplicate section [${s.glob}] (first one on line ${prev + 1}). Later values win; merge them.` });
    else seen.set(s.glob, s.header);

    const keys = new Map<string, number>();
    for (const e of s.entries) {
      const first = keys.get(e.lkey);
      if (first !== undefined) out.push({ line: first, level: 'warning', message: `${e.key} is set again on line ${e.line + 1} in [${s.glob}]; this earlier line is ignored.` });
      keys.set(e.lkey, e.line);
      const o = optionByKey(e.key);
      if (o) {
        const err = checkValue(o, e.value);
        if (err) out.push({ line: e.line, level: 'error', message: err });
      } else if (DIAG.test(e.key)) {
        const id = DIAG.exec(e.key)?.[1] ?? '';
        if (!DIAG_ID.test(id)) out.push({ line: e.line, level: 'warning', message: `“${id}” does not look like a diagnostic id (e.g. CA1707, IDE0005).` });
        if (!SEV_SET.has(e.value.toLowerCase()) && e.value.toLowerCase() !== 'default') out.push({ line: e.line, level: 'error', message: `Severity must be one of ${SEVERITIES.join(', ')}, default.` });
      } else if (/^dotnet_analyzer_diagnostic\.(?:category-[^.]+\.)?severity$/i.test(e.key)) {
        if (!SEV_SET.has(e.value.toLowerCase()) && e.value.toLowerCase() !== 'default') out.push({ line: e.line, level: 'error', message: `Severity must be one of ${SEVERITIES.join(', ')}, default.` });
      } else if (opts.hintUnknown && !isKnownKey(e.key)) out.push({ line: e.line, level: 'hint', message: `“${e.key}” is not in the editor's catalog (it may still be valid).` });
      if (e.lkey === 'root') out.push({ line: e.line, level: 'warning', message: '“root” belongs above all sections; inside a section it is ignored.' });
    }
    const naming = validateNaming(readNaming(s));
    naming.forEach((n) => out.push({ line: s.header, level: n.level, message: `[${s.glob}] ${n.message}` }));
  });

  // Overlapping, different globs that set the same key to different values (the later section silently wins).
  for (let i = 0; i < doc.sections.length; i++) {
    for (let j = i + 1; j < doc.sections.length; j++) {
      const a = doc.sections[i];
      const b = doc.sections[j];
      if (a.glob === b.glob) continue;
      const ea = extsOf(a.glob);
      const eb = extsOf(b.glob);
      if (ea === undefined || eb === undefined || ea === null || eb === null) continue;
      if (![...ea].some((x) => eb.has(x))) continue;
      const mb = effectiveEntries(b);
      for (const [k, e] of effectiveEntries(a)) {
        const o = mb.get(k);
        if (o && o.value.toLowerCase() !== e.value.toLowerCase() && !k.startsWith('dotnet_naming_')) out.push({ line: o.line, level: 'hint', message: `[${b.glob}] overrides ${o.key} from the overlapping [${a.glob}] (line ${e.line + 1}).` });
      }
    }
  }
  return out.sort((x, y) => x.line - y.line);
}
