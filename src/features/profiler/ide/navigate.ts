import { EditorService } from '@/features/editor/service/EditorService';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import type { Method } from '../host/protocol';
import { useCpuStore } from '../cpu/cpuStore';
import { useFocus } from '../store/focusStore';
import { useProfilerUi, type ViewId } from '../store/uiStore';
import { resolveSource } from './resolverService';
import type { OverlayFinding, OverlayMethod } from './overlayStore';
import type { Resolved, SourceTarget } from './sourceMap';

export { resolveSource };

/** Opens the resolved file with the line revealed and briefly highlighted. */
export async function openResolved(r: Resolved): Promise<void> {
  await EditorService.openFile(r.path, r.line ? { line: r.line, column: 1 } : {});
  if (r.line) flashLine(r.line);
}

export async function openSource(t: SourceTarget): Promise<boolean> {
  const r = await resolveSource(t);
  if (!r) return false;
  await openResolved(r);
  return true;
}

/** ~1.2 s highlight of one line in the active editor. */
export function flashLine(line: number): void {
  const ed = EditorService.activeEditor;
  const model = ed?.getModel();
  if (!ed || !model || line < 1 || line > model.getLineCount()) return;
  const c = ed.createDecorationsCollection([{ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { isWholeLine: true, className: 'kk-prof-flash' } }]);
  setTimeout(() => c.clear(), 1200);
}

const asMethod = (m: OverlayMethod): Method => ({ methodId: m.methodId, name: m.name, typeName: m.typeName, namespace: '', module: '', token: null, isUserCode: true, file: null, line: m.line, rawName: m.name, isGenerated: false, sourceHint: null });

/** "Show this method in Profiler" (and the CodeLens click): opens the CPU page with the method's Hot spots row selected. The time range is kept. */
export function showMethod(m: OverlayMethod, tab: 'hotspots' | 'callers' = 'hotspots'): void {
  useLayout.getState().showToolWindow('profiler');
  useProfilerUi.getState().setView('cpu');
  const cpu = useCpuStore.getState();
  cpu.set({ tab, search: m.name.replace(/\s*\(.*\)$/, '') });
  cpu.select({ methodId: m.methodId, method: asMethod(m), selfMs: m.exclusiveMs, totalMs: m.inclusiveMs });
}

const VIEW_OF: Record<string, ViewId> = { cpu: 'cpu', memory: 'memory', gc: 'gc', events: 'events', threads: 'threads', freezes: 'freezes', insights: 'insights', live: 'live' };

/** Opens the page the finding belongs to, at its time when it has one. */
export function showFinding(f: OverlayFinding, relatedView?: string): void {
  useLayout.getState().showToolWindow('profiler');
  const ui = useProfilerUi.getState();
  const v = VIEW_OF[relatedView ?? (f.category === 'ui' ? 'freezes' : f.category === 'cpu' ? 'cpu' : f.category === 'memory' ? 'memory' : f.category === 'gc' ? 'gc' : f.category === 'exceptions' ? 'events' : 'insights')] ?? 'insights';
  ui.setView(v);
  if (f.timeRange) useFocus.getState().focus({ kind: f.category === 'ui' ? 'freeze' : f.category === 'exceptions' ? 'exception' : 'gc', startMs: f.timeRange.fromMs, durationMs: f.timeRange.toMs - f.timeRange.fromMs, label: f.title } as never);
}

export function nothingRecorded(): void {
  notify({ kind: 'info', title: 'No profiler data yet', message: 'Open a recording in the Profiler (Sessions page) and its results appear here.', timeoutMs: 5000 });
}
