import type * as M from 'monaco-editor';
import { listDocs } from '@/features/editor/service/documents';
import type { Lens } from '@/features/codelens/registry';
import { getSetting } from '@/features/settings/api';
import { buildLensItems, locateMethodLine } from './overlayModel';
import { useOverlay } from './overlayStore';
import { fileKey } from './pathKey';

/** CodeLens items of one open model. Cheap: only the (capped) methods of this file are located, so 10k-line files cost the same. */
export function provideLenses(model: M.editor.ITextModel): Lens[] {
  const data = useOverlay.getState().data;
  if (!data || getSetting<boolean>('profiler.editor.overlay') === false) return [];
  const path = listDocs().find((d) => d.model === model)?.path;
  const file = path ? data.files[fileKey(path)] : undefined;
  if (!file) return [];
  const max = Number(getSetting<number>('profiler.editor.maxLenses')) || 40;
  const items = buildLensItems(file, (m) => locateMethodLine((n) => model.getLineContent(n), model.getLineCount(), m), max, getSetting<boolean>('profiler.editor.healthyLens') !== false);
  return items.map((i) => ({
    range: { startLineNumber: i.line, startColumn: 1, endLineNumber: i.line, endColumn: 1 },
    command: { id: 'profiler.lens.open', title: i.text, tooltip: i.tooltip, args: [{ methodKey: i.methodKey, findingId: i.findingId, kind: i.kind, path: file.path }] },
  }));
}
