import type * as M from 'monaco-editor';
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import { getMonaco } from '@/features/editor/monaco/loader';
import { normalizeKey } from '@/platform/path';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import type { BuildDiagnostic } from './msbuildParser';

/** Editor markers for build issues (owner `build`) so they show even without a language server. Cleared on the next build. */
const OWNER = 'build';
let byFile = new Map<string, BuildDiagnostic[]>();

function toMarker(monaco: typeof M, d: BuildDiagnostic): M.editor.IMarkerData {
  const line = d.line ?? 1;
  const col = d.column ?? 1;
  return {
    severity: d.severity === 'error' ? monaco.MarkerSeverity.Error : d.severity === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Info,
    message: d.message,
    code: d.code || undefined,
    source: 'build',
    startLineNumber: line,
    startColumn: col,
    endLineNumber: d.endLine ?? line,
    endColumn: d.endColumn ?? col,
  };
}

function apply(doc: Doc): void {
  const monaco = getMonaco();
  if (!monaco) return;
  const list = byFile.get(normalizeKey(doc.path)) ?? [];
  markerPipeline.publish(OWNER, doc.model, list.map((d) => toMarker(monaco, d)), list);
}

export function setBuildMarkers(diags: readonly BuildDiagnostic[]): void {
  byFile = new Map();
  for (const d of diags) {
    if (!d.file || !d.line) continue;
    const k = normalizeKey(d.file);
    const l = byFile.get(k);
    if (l) l.push(d);
    else byFile.set(k, [d]);
  }
  listDocs().forEach(apply);
}

export function clearBuildMarkers(): void {
  byFile = new Map();
  listDocs().forEach(apply);
}

let wired = false;
export function wireBuildMarkers(): void {
  if (wired) return;
  wired = true;
  docEvents.opened.event(apply);
}
