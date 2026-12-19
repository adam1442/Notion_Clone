import { platform } from '@/app/services';
import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import { EditorService } from '@/features/editor/service/EditorService';
import { readText } from '@/platform/fsUtils';
import { toFileUri } from '@/platform/path';
import type { TextEdit, WorkspaceEdit } from 'vscode-languageserver-types';
import type { FGroup } from './findStore';
import { lineIndexAt, lineStartsOf } from '@/platform/multiline';
import { buildRegex, expandTemplate, isMultiline, type FindOptions } from './pattern';

/** `endLine`/`endCol` (1-based, exclusive column) differ from `line`/`col + len` only for multi-line matches. */
export interface PlannedEdit { path: string; line: number; col: number; len: number; endLine: number; endCol: number; before: string; after: string; newText: string }
export interface ReplacePlan { edits: PlannedEdit[]; files: number; skipped: number }

async function linesOf(path: string): Promise<string[]> {
  const model = EditorService.getDocument(path)?.model;
  if (model) return model.getLinesContent();
  return (await readText(platform().fs, path)).split(/\r?\n/);
}

/** Dry run: re-verifies every selected match against the current file text (stale hits are skipped, never guessed). */
export async function planReplace(o: FindOptions, groups: FGroup[], filter?: { path: string; line?: number; col?: number }): Promise<ReplacePlan> {
  const re = buildRegex(o, true);
  if ('error' in re) throw new Error(re.error);
  const multi = isMultiline(o);
  const edits: PlannedEdit[] = [];
  let skipped = 0;
  const files = new Set<string>();
  for (const g of groups) {
    if (g.excluded || (filter && g.path !== filter.path)) continue;
    const lines = await linesOf(g.path);
    const whole = multi ? lines.join('\n') : '';
    const starts = multi ? lineStartsOf(whole) : [];
    for (const m of g.matches) {
      if (m.excluded || (filter?.line !== undefined && (m.line !== filter.line || m.col !== filter.col))) continue;
      const text = lines[m.line - 1] ?? '';
      if (multi) {
        const off = (starts[m.line - 1] ?? whole.length + 1) + m.col - 1;
        re.lastIndex = off;
        const mh = re.exec(whole);
        if (!mh || mh.index !== off || mh[0].length !== m.len) { skipped++; continue; }
        const endLi = lineIndexAt(starts, off + m.len);
        const nt = o.regex ? expandTemplate(o.replace, mh) : o.replace;
        const first = text.trim().slice(0, 200);
        edits.push({ path: g.path, line: m.line, col: m.col, len: m.len, endLine: endLi + 1, endCol: off + m.len - starts[endLi] + 1, newText: nt, before: mh[0].includes('\n') ? `${first} ↵…` : first, after: (text.slice(0, m.col - 1) + nt.replace(/\n/g, '↵')).trimStart().slice(0, 200) });
        files.add(g.path);
        continue;
      }
      re.lastIndex = m.col - 1;
      const hit = re.exec(text);
      if (!hit || hit.index !== m.col - 1 || hit[0].length !== m.len) { skipped++; continue; }
      const newText = o.regex ? expandTemplate(o.replace, hit) : o.replace;
      const before = text.trim().slice(0, 200);
      const cut = text.length - text.trimStart().length;
      edits.push({ path: g.path, line: m.line, col: m.col, len: m.len, endLine: m.line, endCol: m.col + m.len, newText, before, after: (text.slice(0, m.col - 1) + newText + text.slice(m.col - 1 + m.len)).slice(cut).slice(0, 200) });
      files.add(g.path);
    }
  }
  return { edits, files: files.size, skipped };
}

/** Applies through the shared WorkspaceEdit applier (open + closed files, encoding/BOM/EOL preserved, one Undo toast). */
export async function applyReplace(plan: ReplacePlan, o: FindOptions): Promise<void> {
  const changes: Record<string, TextEdit[]> = {};
  for (const e of plan.edits) {
    (changes[toFileUri(e.path)] ??= []).push({ range: { start: { line: e.line - 1, character: e.col - 1 }, end: { line: e.endLine - 1, character: e.endCol - 1 } }, newText: e.newText });
  }
  const edit: WorkspaceEdit = { changes };
  await applyWorkspaceEdit(edit, { label: `Replace “${o.pattern}” with “${o.replace}”` });
}
