import type * as M from 'monaco-editor';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';
import { fromFileUri, toFileUri, basename } from '@/platform/path';
import { useProjects } from '../project/projectStore';
import { decompileFirstMatch, referencePaths, runtimeAssemblies, type RefAssembly } from './assemblies';
import { locateIlspy } from './ilspy';
import { fnv1a } from './cache';
import { findMemberLine, type VirtualMeta } from './virtualDocs';
import { registerUriDoc } from './metadata';

/** ILSpy fallback for “Go to Definition” into library code (used when the server returns nothing). */

const ALIASES: Record<string, string> = { string: 'System.String', object: 'System.Object', int: 'System.Int32', long: 'System.Int64', bool: 'System.Boolean', double: 'System.Double', float: 'System.Single', decimal: 'System.Decimal', char: 'System.Char', byte: 'System.Byte', short: 'System.Int16', uint: 'System.UInt32', ulong: 'System.UInt64' };
const IMPLICIT = ['System', 'System.IO', 'System.Linq', 'System.Collections.Generic', 'System.Threading', 'System.Threading.Tasks', 'System.Net.Http', 'System.Collections', 'System.Text', 'System.Diagnostics', 'System.ComponentModel', 'System.Windows', 'System.Windows.Controls', 'System.Windows.Data'];
const KEYWORDS = new Set(['var', 'new', 'return', 'if', 'else', 'for', 'foreach', 'while', 'using', 'namespace', 'public', 'private', 'protected', 'internal', 'static', 'void', 'this', 'base', 'null', 'true', 'false', 'async', 'await']);

const hoverText = (h: unknown): string => {
  const c = (h as { contents?: unknown } | null)?.contents;
  const one = (x: unknown): string => (typeof x === 'string' ? x : typeof (x as { value?: unknown } | null)?.value === 'string' ? (x as { value: string }).value : '');
  return Array.isArray(c) ? c.map(one).join('\n') : one(c);
};
const genericArity = (name: string): string => {
  const m = /^([\w.]+)<(.*)>$/.exec(name);
  if (!m) return name;
  let depth = 0; let n = 1;
  for (const ch of m[2]) { if (ch === '<') depth++; else if (ch === '>') depth--; else if (ch === ',' && depth === 0) n++; }
  return `${m[1]}\`${n}`;
};

/** Type-name guesses for the symbol under the caret, best first. */
export function typeCandidates(word: string, hover: string, fileText: string): string[] {
  const out: string[] = [];
  const add = (n: string | undefined): void => { if (n && /^[\p{L}_][\p{L}\p{N}_.`+]*$/u.test(n) && !out.includes(n)) out.push(n); };
  const code = hover.replace(/```\w*/g, '\n').replace(/\*\*|`/g, '');
  const decl = /\b(?:class|struct|interface|enum|delegate|record)\s+([\w.]+(?:<[^>]*>)?)/.exec(code);
  if (decl) { const n = genericArity(decl[1]); if (n.includes('.')) add(n); else for (const ns of usingsOf(fileText)) add(`${ns}.${n}`); }
  if (/\(extension\)/.test(code) && /using\s+System\.Linq\s*;/.test(fileText) || (/using\s+System\.Linq\s*;/.test(fileText) && /^[A-Z]/.test(word) && /^(Where|Select|First|Any|All|ToList|ToArray|OrderBy|Count|Sum|FirstOrDefault|GroupBy|Distinct|Skip|Take)/.test(word))) { add('System.Linq.Enumerable'); add('System.Linq.Queryable'); }
  const q = /\b((?:[A-Za-z_]\w*(?:<[^>]*>)?\.)+)[A-Za-z_]\w*\s*[(<\[{]/.exec(code);
  if (q) {
    const parts = q[1].replace(/\.$/, '').split('.').map(genericArity);
    const first = parts[0];
    if (ALIASES[first] && parts.length === 1) add(ALIASES[first]);
    else if (parts.length > 1) add(parts.join('.'));
    else for (const ns of usingsOf(fileText)) add(`${ns}.${first}`);
  }
  if (ALIASES[word]) add(ALIASES[word]);
  if (/^[A-Z]/.test(word)) for (const ns of usingsOf(fileText)) add(`${ns}.${word}`);
  return out.slice(0, 12);
}
const usingsOf = (text: string): string[] => {
  const found = Array.from(text.matchAll(/^\s*(?:global\s+)?using\s+(?:static\s+)?([\w.]+)\s*;/gm)).map((m) => m[1]);
  return Array.from(new Set([...found, ...IMPLICIT, '']));
};

export interface IlspyHit { uri: M.Uri; line: number }

/** Resolves the symbol at `pos` to a decompiled document. Returns null when nothing can be resolved (the caller says “no definition”). */
export async function resolveWithIlspy(monaco: typeof M, model: M.editor.ITextModel, pos: M.IPosition, status?: (s: string) => void): Promise<IlspyHit | null> {
  if (!(await locateIlspy())) {
    notify({ kind: 'info', title: 'No source for this symbol', message: 'Install ILSpy (Tools ▸ Decompiler ▸ Install ILSpy command-line tool) to navigate into library code.', timeoutMs: 6000, doNotShowAgain: 'decompile.hint.install' });
    return null;
  }
  const wp = model.getWordAtPosition(pos);
  if (!wp || KEYWORDS.has(wp.word)) return null;
  let hover = '';
  try {
    const { LspService } = await import('@/features/lsp/service');
    hover = hoverText(await LspService.rawRequest('textDocument/hover', { textDocument: { uri: toFileUri(fromFileUri(model.uri.toString())) }, position: { line: pos.lineNumber - 1, character: pos.column - 1 } }));
  } catch { /* server may be starting */ }
  const names = typeCandidates(wp.word, hover, model.getValue());
  if (!names.length) return null;
  const path = model.uri.scheme === 'file' ? fromFileUri(model.uri.toString()) : '';
  const owner = path ? ownerProject(path) : undefined;
  let refs: RefAssembly[] = [];
  if (owner) { status?.(`Resolving references of ${basename(owner)}…`); refs = (await referencePaths(owner)).refs; }
  if (!refs.length) refs = await runtimeAssemblies();
  const r = await decompileFirstMatch(names, refs, status);
  if (!r.result) {
    if (r.error && !/not found|unable|could not/i.test(r.error)) notify({ kind: 'warning', title: 'ILSpy could not decompile the symbol', message: r.error, timeoutMs: 6000 });
    return null;
  }
  const meta: VirtualMeta = { path: r.result.path, title: `${r.result.typeName.split('.').pop()} [decompiled]`, origin: 'ilspy', assembly: r.result.dll, typeName: r.result.typeName };
  const isTypeWord = r.result.typeName.split('.').pop()?.replace(/`\d+$/, '') === wp.word;
  const line = findMemberLine(r.result.text, isTypeWord ? undefined : wp.word, r.result.typeName);
  const uri = registerUriDoc(monaco, fnv1a(r.result.path), r.result.typeName, { meta, text: r.result.text, member: isTypeWord ? undefined : wp.word });
  return { uri, line };
}

/** Project that contains `file` (longest directory prefix among loaded projects, else the first one). */
function ownerProject(file: string): string | undefined {
  const f = file.replace(/\\/g, '/').toLowerCase();
  let best: string | undefined; let len = -1;
  const models = Object.values(useProjects.getState().models);
  for (const m of models) {
    const dir = m.path.replace(/\\/g, '/').replace(/\/[^/]*$/, '/').toLowerCase();
    if (f.startsWith(dir) && dir.length > len) { best = m.path; len = dir.length; }
  }
  return best ?? models[0]?.path;
}

export const ilspyFallbackEnabled = (): boolean => getSetting<boolean>('decompile.ilspyFallback');
