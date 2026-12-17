import { EditorService } from '@/features/editor/service/EditorService';
import { fileIndex } from '@/features/project/fileIndex';
import { nav, useNav } from '../navHistory';
import { closePopup } from '../popupStore';
import { MISS, TopK, extractPositions, prepareQuery, scoreName, scoreWholePath, toRanges, type PreparedQuery } from '../fuzzy';
import { tick, type SearchProvider, type SearchResult } from '../types';
import { maskedFiles } from './candidates';

const K = 100;
const CHUNK = 20_000;

export function openPath(path: string, line?: number, column?: number): void {
  closePopup();
  nav.recordJump();
  void EditorService.openFile(path, { line, column });
}

export function fileResult(rel: string, q: PreparedQuery | null, score: number, wholePath: boolean): SearchResult {
  const ns = rel.lastIndexOf('/') + 1;
  const name = rel.slice(ns);
  let titleRanges: [number, number][] | undefined;
  let detailRanges: [number, number][] | undefined;
  if (q && q.length) {
    const pos = extractPositions(q, rel, wholePath ? 0 : ns, rel.length);
    titleRanges = toRanges(pos.filter((p) => p >= ns), ns);
    detailRanges = toRanges(pos.filter((p) => p < ns));
  }
  const abs = fileIndex.absolute(rel);
  return {
    id: `file:${rel}`, kind: 'file', title: name, titleRanges, detail: ns > 1 ? rel.slice(0, ns - 1) : '', detailRanges, fileName: name,
    score, group: 'Files', path: abs, line: q?.line, column: q?.column, run: () => openPath(abs, q?.line, q?.column),
  };
}

export function recentFileResults(max = 40): SearchResult[] {
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  for (const p of [...EditorService.getMruList(), ...useNav.getState().recentFiles]) {
    const rel = EditorService.relativePath(p);
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push({ ...fileResult(rel, null, 0, false), id: `recent:${rel}`, path: p, group: 'Recent Files', run: () => openPath(p) });
    if (out.length >= max) break;
  }
  return out;
}

export const filesProvider: SearchProvider = {
  id: 'files',
  tab: 'files',
  label: 'Files',
  async search(query, signal, onBatch) {
    const q = prepareQuery(query);
    if (q.length === 0) {
      const active = EditorService.activePath;
      const goto: SearchResult[] =
        q.line && active
          ? [{ id: 'goto', kind: 'goto', title: `Go to line ${q.line}${q.column ? `:${q.column}` : ''}`, detail: EditorService.relativePath(active), icon: 'locate', score: 1e6, group: 'Go to', run: () => openPath(active, q.line, q.column) }]
          : [];
      onBatch([...goto, ...(q.line ? [] : recentFileResults())]);
      return;
    }
    const files = fileIndex.files();
    const masks = maskedFiles();
    const top = new TopK(K);
    const whole = new Set<number>();
    const emit = (): void => onBatch(top.idx.map((i, n) => fileResult(files[i], q, top.score[n], whole.has(i))));
    for (let i = 0; i < files.length; i += CHUNK) {
      const end = Math.min(files.length, i + CHUNK);
      if (masks.filledCount < end) masks.fill(end - masks.filledCount);
      for (let j = i; j < end; j++) {
        const s = q.pathLike ? scoreWholePath(q, files[j], masks.path[j]) : scoreName(q, files[j], masks.name[j]);
        if (s !== MISS) {
          if (q.pathLike) whole.add(j);
          top.push(j, s, files[j].length);
        }
      }
      emit();
      await tick();
      if (signal.aborted) return;
    }
    if (!q.pathLike && top.idx.length < 30) {
      for (let i = 0; i < files.length; i += CHUNK) {
        const end = Math.min(files.length, i + CHUNK);
        for (let j = i; j < end; j++) {
          const s = scoreWholePath(q, files[j], masks.path[j]);
          if (s !== MISS && !top.idx.includes(j)) {
            whole.add(j);
            top.push(j, s, files[j].length);
          }
        }
        await tick();
        if (signal.aborted) return;
      }
      emit();
    }
  },
};
