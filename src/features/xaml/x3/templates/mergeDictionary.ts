import { parseXaml } from '../../parser/parse';
import type { XamlElement } from '../../parser/types';
import { appendInto } from '../refactor/resources';
import { detectEol, detectUnit, indentOf } from '../refactor/util';

export type MergePlan = { ok: true; text: string } | { ok: false; error: string };

const norm = (s: string): string => s.trim().replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();

/**
 * Adds `<ResourceDictionary Source="…" />` to `Application.Resources ▸ ResourceDictionary.MergedDictionaries` of App.xaml text,
 * creating or wrapping whatever is missing. The result is re-parsed; any syntax error aborts the edit.
 */
export function planMergeDictionary(appText: string, source: string): MergePlan {
  const doc = parseXaml(appText, 0);
  const root = doc.root;
  if (!root || root.name.local !== 'Application' || doc.diagnostics.some((d) => d.severity === 'error')) return { ok: false, error: 'App.xaml is not a well-formed Application document.' };
  for (const el of doc.elements) {
    if (el.name.local === 'ResourceDictionary' && !el.isPropertyElement && norm(el.attributes.find((a) => a.name.full === 'Source')?.value ?? '') === norm(source)) return { ok: false, error: `${source} is already merged in App.xaml.` };
  }
  const eol = detectEol(appText);
  const unit = detectUnit(appText);
  const ind = indentOf(appText, root.range.start);
  const entry = `<ResourceDictionary Source="${source.replace(/\\/g, '/')}" />`;
  const block = (base: string): string[] => [`${base}<ResourceDictionary.MergedDictionaries>`, `${base}${unit}${entry}`, `${base}</ResourceDictionary.MergedDictionaries>`];
  const t = { path: 'App.xaml', text: appText, doc };
  const res: XamlElement | undefined = root.children.find((c) => c.isPropertyElement && c.propName === 'Resources');
  let out: string;
  const replace = (a: number, b: number, s: string): string => appText.slice(0, a) + s + appText.slice(b);
  if (!res) {
    const lines = [`${ind}${unit}<Application.Resources>`, `${ind}${unit}${unit}<ResourceDictionary>`, ...block(`${ind}${unit}${unit}${unit}`), `${ind}${unit}${unit}</ResourceDictionary>`, `${ind}${unit}</Application.Resources>`].join(eol);
    out = root.selfClosing
      ? replace(root.startTag.start, root.startTag.end, `${appText.slice(root.startTag.start, root.startTag.end).replace(/\s*\/>$/, '>')}${eol}${lines}${eol}${ind}</${root.name.full}>`)
      : replace(root.startTag.end, root.startTag.end, `${eol}${lines}`);
  } else {
    const rd = res.children.find((c) => c.name.local === 'ResourceDictionary' && !c.isPropertyElement);
    const rind = indentOf(appText, res.range.start);
    if (!rd) {
      const inner = res.selfClosing || !res.endTag ? '' : appText.slice(res.startTag.end, res.endTag.start).replace(/^\s*\r?\n/, '').replace(/\s+$/, '');
      const body = inner ? inner.split(/\r?\n/).map((l) => (l.trim() ? unit + l : l)).join(eol) + eol : '';
      const text = [`<${res.name.full}>`, `${rind}${unit}<ResourceDictionary>`, ...block(`${rind}${unit}${unit}`)].join(eol) + eol + body + `${rind}${unit}</ResourceDictionary>${eol}${rind}</${res.name.full}>`;
      out = replace(res.range.start, res.range.end, text);
    } else {
      const md = rd.children.find((c) => c.isPropertyElement && c.propName === 'MergedDictionaries');
      if (md) {
        const ch = appendInto(t, md, [entry], eol, unit)[0];
        out = replace(ch.start, ch.end, ch.text);
      } else {
        const rdInd = indentOf(appText, rd.range.start);
        const lines = block(`${rdInd}${unit}`).join(eol);
        out = rd.selfClosing
          ? replace(rd.startTag.start, rd.startTag.end, `${appText.slice(rd.startTag.start, rd.startTag.end).replace(/\s*\/>$/, '>')}${eol}${lines}${eol}${rdInd}</${rd.name.full}>`)
          : replace(rd.startTag.end, rd.startTag.end, `${eol}${lines}`);
      }
    }
  }
  const check = parseXaml(out, 0);
  if (check.diagnostics.some((d) => d.severity === 'error') || check.elements.length < doc.elements.length) return { ok: false, error: 'The merged App.xaml would not be well-formed; nothing was changed.' };
  return { ok: true, text: out };
}
