import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { useBookmarks } from '@/features/bookmarks/store';
import { findProjectFor } from './projectOf';
import { notify } from '@/state/notifications.store';
import { methodAtLine, locateMethodLine, methodEndLine } from './overlayModel';
import type { FileOverlay, OverlayFinding, OverlayMethod } from './overlayStore';
import { useOverlay } from './overlayStore';
import { fileKey } from './pathKey';
import { nothingRecorded, openSource, showFinding, showMethod } from './navigate';

/** Handlers behind the editor actions, CodeLens clicks and Problems quick actions (lazy: only loaded when one of them runs). */
interface Here { path: string; line: number; file: FileOverlay | undefined; method: OverlayMethod | null; getLine: (n: number) => string; count: number }

function here(): Here | null {
  const ed = EditorService.activeEditor;
  const model = ed?.getModel();
  const pos = ed?.getPosition();
  if (!ed || !model || !pos) return null;
  const path = listDocs().find((d) => d.model === model)?.path;
  if (!path) return null;
  const file = useOverlay.getState().data?.files[fileKey(path)];
  const getLine = (n: number): string => model.getLineContent(n);
  const count = model.getLineCount();
  const method = file ? methodAtLine(file, pos.lineNumber, (m) => locateMethodLine(getLine, count, m), (s) => methodEndLine(getLine, count, s)) : null;
  return { path, line: pos.lineNumber, file, method, getLine, count };
}

export async function revealAtCursor(tab: 'hotspots' | 'callers'): Promise<void> {
  const h = here();
  if (!useOverlay.getState().data) return nothingRecorded();
  if (!h?.method) { notify({ kind: 'info', title: 'No profiler data here', message: 'This method did not show up in the selected recording (or the file is not part of it).', timeoutMs: 4000 }); return; }
  showMethod(h.method, tab);
}

export async function findAllocations(): Promise<void> {
  const h = here();
  if (!useOverlay.getState().data) return nothingRecorded();
  const alloc = h?.file?.findings.find((f) => (f.category === 'memory' || f.category === 'gc' || /alloc/i.test(f.ruleId)) && (!h.method || f.methodId === h.method.methodId || f.line === h.method.line));
  if (alloc) { showFinding(alloc); return; }
  const { useLayout } = await import('@/state/layout.store');
  useLayout.getState().showToolWindow('profiler');
  (await import('../store/uiStore')).useProfilerUi.getState().setView('memory');
  notify({ kind: 'info', title: 'Allocations', message: 'No allocation finding points at this method. The Memory page lists the types your app allocates (needs a recording with the Memory preset).', timeoutMs: 6000 });
}

export async function profileActiveProject(): Promise<void> {
  const path = EditorService.activeEditor ? listDocs().find((d) => d.model === EditorService.activeEditor!.getModel())?.path : undefined;
  const project = path ? await findProjectFor(path) : null;
  await (await import('@/actions/registry')).executeAction('profiler.profileProject', project ? { projectPath: project } : undefined);
}

export async function openLens(arg: { methodKey: string | null; findingId: string | null; path: string }): Promise<void> {
  const data = useOverlay.getState().data;
  const file = data?.files[fileKey(arg.path)];
  if (!data || !file) return nothingRecorded();
  const f = arg.findingId ? file.findings.find((x) => x.id === arg.findingId) : undefined;
  if (f) return showFinding(f);
  const m = file.methods.find((x) => x.key === arg.methodKey);
  if (m) showMethod(m);
}

export async function openFindingById(id: string | undefined): Promise<void> {
  const data = useOverlay.getState().data;
  const f = id ? data?.findings.find((x) => x.id === id) : here()?.file?.findings[0];
  if (f) showFinding(f); else nothingRecorded();
}

/** A bookmark on the finding's line (the cursor's finding when no id is given). */
export function bookmarkFinding(f: OverlayFinding, path: string): 'added' | 'removed' | 'full' | 'no-line' {
  if (!f.line) return 'no-line';
  const r = useBookmarks.getState().toggle(path, f.line, f.title.slice(0, 160));
  if (r === 'added') {
    const added = useBookmarks.getState().items.find((b) => b.path === path && b.line === f.line);
    if (added) useBookmarks.getState().setDescription(added.id, `Profiler: ${f.title}`.slice(0, 200));
  }
  return r;
}

export async function bookmarkFindingAtCursor(): Promise<void> {
  const h = here();
  const f = h?.file?.findings.find((x) => x.line === h.line) ?? h?.file?.findings.find((x) => h.method && (x.methodId === h.method.methodId || x.line === h.method.line));
  if (!h || !f) { notify({ kind: 'info', title: 'No finding here', message: 'Put the cursor in a method that has a profiler finding.', timeoutMs: 4000 }); return; }
  const r = bookmarkFinding(f, h.path);
  notify({ kind: 'info', title: r === 'added' ? 'Bookmark added' : r === 'removed' ? 'Bookmark removed' : 'Could not bookmark', message: f.title, timeoutMs: 3000 });
}

/** Problems quick actions. */
export async function openProblem(problem: { code: string; path: string; line: number }): Promise<void> {
  const data = useOverlay.getState().data;
  const f = data?.files[fileKey(problem.path)]?.findings.find((x) => x.ruleId === problem.code && x.line === problem.line);
  if (f) showFinding(f); else nothingRecorded();
}
export function ignoreProblem(problem: { code: string }): void {
  useOverlay.getState().ignore(problem.code);
  notify({ kind: 'info', title: 'Ignored', message: `Findings of type “${problem.code}” are hidden until you clear the ignore list (Profiler settings).`, timeoutMs: 4000 });
}
export { openSource };

/** After a rebuild: start a new recording of the same project; the Sessions page then offers it as the "Compare" partner of the previous one. */
export async function recordAgainAndCompare(): Promise<void> {
  const prev = useOverlay.getState().data?.sessionId;
  if (prev) (await import('../cpu/cpuStore')).useCpuStore.getState().set({ compareId: prev });
  await (await import('@/actions/registry')).executeAction('profiler.profileProject');
}
