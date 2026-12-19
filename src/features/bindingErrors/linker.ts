import { DEFAULT_PROJECT_SETTINGS, type ProjEnv, type WpfProject } from '../xaml/project/core/project';
import { bindingParts, dataContextAt, extName } from '../xaml/project/core/dataContext';
import { forEachMarkup } from '../xaml/project/core/markupWalk';
import { getRuntime } from '../xaml/project/runtime/service';
import { getSetting } from '@/features/settings/api';
import { simpleTypeName } from './parser';
import type { BindingGroup } from './store';

export type Confidence = 'High' | 'Medium' | 'Low';

export interface XamlCandidate {
  file: string;
  /** 1-based. */
  line: number;
  column: number;
  /** Offset of the binding attribute value in the file text. */
  offset: number;
  score: number;
  confidence: Confidence;
  reasons: string[];
  snippet: string;
  /** Type of the inferred DataContext when it matched the data item. */
  viewModelType?: string;
}

export interface SourceLocation {
  file: string;
  line: number;
  column: number;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function lineCol(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = text.indexOf('\n'); i >= 0 && i < offset; i = text.indexOf('\n', i + 1)) {
    line++;
    last = i;
  }
  return { line, column: offset - last };
}

const confidenceOf = (score: number): Confidence => (score >= 9 ? 'High' : score >= 6 ? 'Medium' : 'Low');

/**
 * Best-effort ranking of XAML bindings that could have produced the error (a) DataContext type == data item, binding path and
 * target element/property match, (b) any binding with the same path, (c) `Name='x'` targets use x:Name / Name. Uses only the
 * already parsed XAML of the WPF project service (no extra file reads) and yields to the UI every few files.
 */
export async function findXamlCandidates(g: BindingGroup, limit = 8): Promise<XamlCandidate[]> {
  const rt = getRuntime();
  if (!rt) return [];
  const wantPath = g.path.replace(/\s+/g, '');
  const wantHead = wantPath.split(/[./[]/)[0];
  const wantType = simpleTypeName(g.dataItemType);
  const maxFiles = getSetting<number>('bindingErrors.maxXamlFiles');
  const started = Date.now();
  const found: XamlCandidate[] = [];
  let scanned = 0;
  for (const p of rt.allProjects()) {
    for (const file of p.xamlPaths()) {
      if (++scanned > maxFiles || Date.now() - started > 2500) break;
      if (scanned % 25 === 0) await tick();
      const doc = p.xamlDoc(file);
      if (!doc || !doc.text.includes('Binding')) continue;
      const env: ProjEnv = { p, path: file, doc, cat: rt.catalog, settings: DEFAULT_PROJECT_SETTINGS };
      forEachMarkup(doc, (r) => {
        if (extName(r.ext) !== 'Binding') return;
        const got = (bindingParts(env, r.ext).path?.text ?? '').replace(/\s+/g, '');
        const reasons: string[] = [];
        let score = 0;
        if (wantPath && got === wantPath) { score += 4; reasons.push('same binding path'); }
        else if (wantPath && g.failedMember && got.split(/[./[]/).includes(g.failedMember)) { score += 2; reasons.push(`path contains ${g.failedMember}`); }
        else if (wantHead && got.split(/[./[]/)[0] === wantHead) { score += 1; reasons.push('same path head'); }
        else if (wantPath || got) return;
        if (g.targetProperty && r.attr.name.local === g.targetProperty) { score += 2; reasons.push(`property ${g.targetProperty}`); }
        if (g.targetElement && r.el.name.local === g.targetElement) { score += 2; reasons.push(`element ${g.targetElement}`); }
        if (g.targetName) {
          const nm = r.el.attributes.find((a) => a.name.local === 'Name' && (a.name.prefix === 'x' || a.name.prefix === ''))?.value;
          if (nm === g.targetName) { score += 3; reasons.push(`x:Name=${g.targetName}`); }
        }
        let vm: string | undefined;
        if (wantType && score > 0) {
          try {
            const dc = dataContextAt(env, r.el);
            const t = dc.bt?.kind === 'cs' ? dc.bt.ty.info?.name ?? dc.bt.ty.name : undefined;
            if (t && t === wantType) { score += 3; vm = t; reasons.push(`DataContext ${t}`); }
          } catch { /* inference is best-effort */ }
        }
        if (score <= 0) return;
        found.push({ file, line: 0, column: 0, offset: r.attr.valueRange.start, score, confidence: confidenceOf(score), reasons, snippet: '', viewModelType: vm });
      });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const top = found.slice(0, limit);
  for (const c of top) {
    const text = rt.projectFor(c.file)?.xamlText(c.file) ?? (await rt.readText(c.file)) ?? '';
    const lc = lineCol(text, c.offset);
    c.line = lc.line;
    c.column = lc.column;
    const ls = text.lastIndexOf('\n', c.offset - 1) + 1;
    const le = text.indexOf('\n', c.offset);
    c.snippet = text.slice(ls, le < 0 ? undefined : le).trim().slice(0, 160);
  }
  return top;
}

function typeLocation(p: WpfProject, simple: string): { file: string; offset: number } | undefined {
  const t = p.cs.typesByName(simple)[0];
  return t ? { file: t.primary.file, offset: t.primary.nameStart } : undefined;
}

async function locate(simple: string): Promise<SourceLocation | null> {
  const rt = getRuntime();
  if (!rt || !simple) return null;
  for (const p of rt.allProjects()) {
    const loc = typeLocation(p, simple);
    if (!loc) continue;
    const text = (await rt.readText(loc.file)) ?? '';
    return { file: loc.file, ...lineCol(text, loc.offset) };
  }
  return null;
}

/** Where the data item's type is declared (the “ViewModel”). */
export const locateViewModel = (g: BindingGroup): Promise<SourceLocation | null> => locate(simpleTypeName(g.dataItemType));

/** Where the converter named in the message is declared. */
export const locateConverter = (g: BindingGroup): Promise<SourceLocation | null> => locate(simpleTypeName(g.converter));
