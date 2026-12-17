/**
 * Best-effort refactors after a .cs file/folder rename or move (always previewed, never silent, one-click Undo):
 *  (a) rename the primary type — via LSP rename when the server is ready, else text-based whole-word replace;
 *  (b) update the moved files' own `namespace` declaration;
 *  (c) update `using`/qualified references to the old namespace across the workspace (whole-word replace).
 */
import { platformReady } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { LspService } from '@/features/lsp/service';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { readText, writeText } from '@/platform/fsUtils';
import { basename, extname, isUnder, join } from '@/platform/path';
import { fileIndex } from '../project/fileIndex';
import { isValidIdentifier, sanitizeIdentifier } from '../project/namespace';
import { computeNamespace } from '../project/namespaceService';

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NS_RE = (ns: string, flags = 'gu'): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_.@])${esc(ns)}(?![\\p{L}\\p{N}_])`, flags);
const OWN_RE = (ns: string): RegExp => new RegExp(`^(\\s*namespace\\s+)${esc(ns)}(?=\\s*(?:;|\\{|$))`, 'gmu');
const WORD_RE = (w: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_@])${esc(w)}(?![\\p{L}\\p{N}_])`, 'gu');
const SCAN_EXT = new Set(['.cs', '.razor', '.cshtml', '.xaml']);
const MAX_SCAN = 4000;

export interface RefactorFlags { type: boolean; ownNs: boolean; usings: boolean }
export interface FileEdit { path: string; moved: boolean; before: string; counts: { ownNs: number; usings: number; type: number } }
export interface RefactorPlan {
  nsPairs: { from: string; to: string }[];
  typeRename?: { from: string; to: string; declFile: string };
  files: FileEdit[];
  scanned: number;
  lspReady: boolean;
}

export function transform(before: string, plan: Pick<RefactorPlan, 'nsPairs' | 'typeRename'>, moved: boolean, flags: RefactorFlags, includeType: boolean): { text: string; counts: FileEdit['counts'] } {
  let text = before;
  const counts = { ownNs: 0, usings: 0, type: 0 };
  if (flags.ownNs && moved) {
    for (const p of plan.nsPairs) text = text.replace(OWN_RE(p.from), (_m, pre: string) => { counts.ownNs++; return pre + p.to; });
  }
  if (flags.usings) {
    for (const p of plan.nsPairs) text = text.replace(NS_RE(p.from), () => { counts.usings++; return p.to; });
  }
  if (flags.type && includeType && plan.typeRename) text = text.replace(WORD_RE(plan.typeRename.from), () => { counts.type++; return (plan.typeRename as { to: string }).to; });
  return { text, counts };
}

async function listCsFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const fs = (await platformReady).fs;
  const walk = async (d: string): Promise<void> => {
    for (const e of await fs.readDir(d)) {
      if (out.length > 800) return;
      if (e.kind === 'dir') { if (!/^(bin|obj|\.git|node_modules)$/i.test(e.name)) await walk(e.path); } else if (extname(e.name).toLowerCase() === '.cs') out.push(e.path);
    }
  };
  await walk(dir);
  return out;
}

/** Builds the preview. `null` = nothing to adjust (not a C# file/folder or namespaces are unchanged). */
export async function planRefactor(oldPath: string, newPath: string, isDir: boolean): Promise<RefactorPlan | null> {
  const fs = (await platformReady).fs;
  const moved = isDir ? await listCsFiles(oldPath) : extname(oldPath).toLowerCase() === '.cs' ? [oldPath] : [];
  if (moved.length === 0) return null;
  const nsPairs: RefactorPlan['nsPairs'] = [];
  for (const f of moved) {
    const nf = newPath + f.slice(oldPath.length);
    const [a, b] = [await computeNamespace(f), await computeNamespace(nf)];
    if (a.namespace !== b.namespace && !nsPairs.some((p) => p.from === a.namespace && p.to === b.namespace)) nsPairs.push({ from: a.namespace, to: b.namespace });
  }
  let typeRename: RefactorPlan['typeRename'];
  if (!isDir && basename(oldPath, '.cs') !== basename(newPath, '.cs')) {
    const from = basename(oldPath, '.cs');
    const to = sanitizeIdentifier(basename(newPath, '.cs'));
    const text = await readText(fs, oldPath);
    if (isValidIdentifier(from) && new RegExp(`\\b(?:class|struct|interface|enum|record)\\s+${esc(from)}\\b`, 'u').test(text)) typeRename = { from, to, declFile: oldPath };
  }
  if (nsPairs.length === 0 && !typeRename) return null;

  const candidates = new Set<string>(moved);
  const rels = fileIndex.files();
  for (const rel of rels) {
    if (candidates.size >= MAX_SCAN) break;
    if (SCAN_EXT.has(extname(rel).toLowerCase())) candidates.add(fileIndex.absolute(rel));
  }
  const plan: RefactorPlan = { nsPairs, typeRename, files: [], scanned: candidates.size, lspReady: useLanguageServerStatus.getState().state === 'ready' };
  let n = 0;
  for (const path of candidates) {
    if (++n % 40 === 0) await new Promise((r) => setTimeout(r, 0));
    let before: string;
    try { before = await readText(fs, path); } catch { continue; }
    const isMoved = moved.includes(path);
    const { counts } = transform(before, plan, isMoved, { type: true, ownNs: true, usings: true }, true);
    if (counts.ownNs + counts.usings + counts.type > 0) plan.files.push({ path, moved: isMoved, before, counts });
  }
  return plan.files.length === 0 && !typeRename ? null : plan;
}

export interface ApplyResult { changed: number; undo(): Promise<void>; via: 'lsp' | 'text' | 'none' }

/** Call AFTER the file-system move/rename. `mapPath` maps a pre-move path to its current location. */
export async function applyRefactor(plan: RefactorPlan, flags: RefactorFlags, mapPath: (p: string) => string): Promise<ApplyResult> {
  const fs = (await platformReady).fs;
  const touched = new Map<string, string>(); // current path → original text
  const write = async (path: string, text: string): Promise<void> => {
    await writeText(fs, path, text);
    if (EditorService.getDocument(path)) await EditorService.reload(path).catch(() => undefined);
  };
  for (const f of plan.files) {
    const target = mapPath(f.path);
    const { text } = transform(f.before, plan, f.moved, flags, false);
    if (text !== f.before) {
      touched.set(target, f.before);
      await write(target, text);
    }
  }
  let via: ApplyResult['via'] = touched.size ? 'text' : 'none';
  const tr = plan.typeRename;
  if (flags.type && tr) {
    let done = false;
    if (plan.lspReady) {
      try {
        const declNow = mapPath(tr.declFile);
        const text = await readText(fs, declNow);
        const m = new RegExp(`\\b(?:class|struct|interface|enum|record)\\s+(${esc(tr.from)})\\b`, 'u').exec(text);
        if (m) {
          const upTo = text.slice(0, m.index + m[0].length - tr.from.length);
          const line = upTo.split('\n').length;
          const column = upTo.length - (upTo.lastIndexOf('\n') + 1) + 1;
          const r = await LspService.rename(declNow, { line, column }, tr.to);
          done = r.applied;
          if (done) via = 'lsp';
        }
      } catch { done = false; }
    }
    if (!done) {
      for (const f of plan.files) {
        if (f.counts.type === 0) continue;
        const target = mapPath(f.path);
        const current = await readText(fs, target);
        const replaced = current.replace(WORD_RE(tr.from), () => tr.to);
        if (replaced !== current) {
          if (!touched.has(target)) touched.set(target, current);
          await write(target, replaced);
        }
      }
      via = 'text';
    }
  }
  return {
    changed: touched.size,
    via,
    undo: async () => {
      for (const [path, text] of touched) await write(path, text);
    },
  };
}

export const refactorSummary = (plan: RefactorPlan): string[] => plan.files.map((f) => `${basename(f.path)} — ${[f.counts.ownNs && `${f.counts.ownNs} namespace`, f.counts.usings && `${f.counts.usings} reference(s)`, f.counts.type && `${f.counts.type} type name(s)`].filter(Boolean).join(', ')}`);
export { join, isUnder };
