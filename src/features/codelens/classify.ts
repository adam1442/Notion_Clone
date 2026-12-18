import type * as M from 'monaco-editor';
import { parseCs } from '@/features/xaml/project/csindex/parser';
import type { Access, CsFileInfo, CsMember, CsType } from '@/features/xaml/project/csindex/types';
import type { CodeLensSettings } from './settings';

export type SymCat = 'class' | 'interface' | 'struct' | 'record' | 'enum' | 'method' | 'ctor' | 'property' | 'field' | 'event';
export interface SymInfo {
  cat: SymCat;
  access: Access;
  name: string;
  /** 1-based line of the symbol name. */
  line: number;
  /** 1-based column of the symbol name. */
  column: number;
  endLine: number;
  type: CsType;
  member?: CsMember;
  /** Interface / abstract: can have implementations. */
  implementable: boolean;
}

const cache = new WeakMap<M.editor.ITextModel, { v: number; info: CsFileInfo; syms: Map<number, SymInfo> }>();
const MAX_PARSE_CHARS = 1_500_000;

/** Declaration-only symbol table of a C# model (CsIndex parser), cached per model version. */
export function symbolsOf(model: M.editor.ITextModel): Map<number, SymInfo> {
  const v = model.getVersionId();
  const hit = cache.get(model);
  if (hit && hit.v === v) return hit.syms;
  const syms = new Map<number, SymInfo>();
  let info: CsFileInfo | null = null;
  if (model.getValueLength() <= MAX_PARSE_CHARS) {
    try {
      info = parseCs(model.uri.path, model.getValue());
    } catch {
      info = null;
    }
  }
  if (info) {
    for (const t of info.types) {
      const tp = model.getPositionAt(t.nameStart);
      const cat: SymCat | null = t.kind === 'class' ? 'class' : t.kind === 'interface' ? 'interface' : t.kind === 'struct' || t.kind === 'recordStruct' ? 'struct' : t.kind === 'record' ? 'record' : t.kind === 'enum' ? 'enum' : null;
      if (cat) syms.set(tp.lineNumber, { cat, access: t.access, name: t.name, line: tp.lineNumber, column: tp.column, endLine: t.bodyEnd >= 0 ? model.getPositionAt(t.bodyEnd).lineNumber : tp.lineNumber, type: t, implementable: t.kind === 'interface' || t.isAbstract });
      for (const m of t.members) {
        const mc: SymCat | null = m.kind === 'method' ? 'method' : m.kind === 'ctor' ? 'ctor' : m.kind === 'property' || m.kind === 'indexer' ? 'property' : m.kind === 'field' ? 'field' : m.kind === 'event' ? 'event' : null;
        if (!mc) continue;
        const p = model.getPositionAt(m.nameStart);
        const access: Access = t.kind === 'interface' ? 'public' : m.access;
        syms.set(p.lineNumber, { cat: mc, access, name: m.name, line: p.lineNumber, column: p.column, endLine: p.lineNumber, type: t, member: m, implementable: t.kind === 'interface' || m.isAbstract });
      }
    }
  }
  cache.set(model, { v, info: info ?? { path: model.uri.path, usings: [], namespaces: [], types: [], assemblyAttrs: [], size: 0, stamp: '' }, syms });
  return syms;
}

/** The symbol a lens range belongs to (its name sits on the range's first lines). */
export function symbolAt(model: M.editor.ITextModel, range: M.IRange): SymInfo | undefined {
  const syms = symbolsOf(model);
  for (let l = range.startLineNumber; l <= Math.min(range.endLineNumber, range.startLineNumber + 8); l++) {
    const s = syms.get(l);
    if (s) return s;
  }
  return undefined;
}

const ORDER: Record<Access, number> = { private: 0, protected: 1, internal: 2, public: 3 };
const SHOW: Record<SymCat, keyof CodeLensSettings> = {
  class: 'showClasses', interface: 'showInterfaces', struct: 'showStructs', record: 'showRecords', enum: 'showEnums',
  method: 'showMethods', ctor: 'showConstructors', property: 'showProperties', field: 'showFields', event: 'showEvents',
};

/** Target filters of the settings page. Unknown symbols (parser could not classify) are kept. */
export function passesTargets(s: CodeLensSettings, sym: SymInfo | undefined): boolean {
  if (!sym) return true;
  if (!s[SHOW[sym.cat]]) return false;
  if (sym.access === 'private' && !s.showPrivate) return false;
  return ORDER[sym.access] >= ORDER[s.minAccess];
}

const GENERATED = /(\.(g|g\.i|generated|designer)\.cs|AssemblyInfo\.cs|\.AssemblyAttributes\.cs)$|[\\/](obj|bin)[\\/]/i;
const TEST_FILE = /[\\/][^\\/]*tests?[\\/]|tests?\.cs$/i;
export function fileExcluded(s: CodeLensSettings, path: string): string | null {
  if (s.hideGenerated && GENERATED.test(path)) return 'generated file';
  if (s.hideTestFiles && TEST_FILE.test(path)) return 'test file';
  return null;
}
