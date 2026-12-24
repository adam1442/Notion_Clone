// Read-only documents (disassembly, cross-compiled code) and the source ⇄ SPIR-V line highlight.
import type * as Monaco from 'monaco-editor';
import { platform } from '@/app/services';
import { openVirtualDoc } from '@/features/decompile/virtualDocs';
import { EditorService } from '@/features/editor/service/EditorService';
import { modelPath } from '@/features/lsp/adapters/convert';
import { join, normalizeKey } from '@/platform/path';
import type { LineMap } from '../../toolchain/spirv';
import { dataDir } from './env';

export interface ViewLink {
  viewPath: string;
  sourcePath: string;
  map: LineMap;
  /** Regenerates the text after the source was saved. */
  refresh(): Promise<void>;
}

/** Keyed by the view path. */
export const links = new Map<string, ViewLink>();

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export async function viewPathFor(sourcePath: string, name: string): Promise<string> {
  return join(await dataDir(), 'cache', 'shader-tools', 'views', hash(sourcePath), name);
}

export async function writeView(viewPath: string, text: string): Promise<void> {
  const fs = platform().fs;
  await fs.mkdir(viewPath.slice(0, viewPath.lastIndexOf('/')), true);
  await fs.writeBytes(viewPath, new TextEncoder().encode(text), { atomic: true });
}

export async function openView(viewPath: string, text: string): Promise<void> {
  await writeView(viewPath, text);
  await openVirtualDoc({ path: viewPath, title: viewPath.slice(viewPath.lastIndexOf('/') + 1), origin: 'shader' });
}

export function linkOf(path: string): ViewLink | undefined {
  return [...links.values()].find((l) => normalizeKey(l.viewPath) === normalizeKey(path));
}

/** Highlights, in the other editor, the lines that correspond to the caret line. */
export function startLineLinking(monaco: typeof Monaco): Monaco.IDisposable {
  const disposables: Monaco.IDisposable[] = [];
  let decorated: { editor: Monaco.editor.ICodeEditor; ids: string[] }[] = [];

  const clear = (): void => {
    for (const d of decorated) d.editor.deltaDecorations(d.ids, []);
    decorated = [];
  };

  const highlight = (path: string, lines: number[]): void => {
    for (const editor of monaco.editor.getEditors()) {
      const model = editor.getModel();
      if (!model || normalizeKey(modelPath(model)) !== normalizeKey(path)) continue;
      const valid = lines.filter((n) => n >= 1 && n <= model.getLineCount());
      const ids = editor.deltaDecorations(
        [],
        valid.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: 'glsl-linked-line' } })),
      );
      decorated.push({ editor, ids });
      if (valid.length) editor.revealLineInCenterIfOutsideViewport(valid[0]);
    }
  };

  const onCursor = (editor: Monaco.editor.ICodeEditor, line: number): void => {
    clear();
    if (!links.size) return;
    const model = editor.getModel();
    if (!model) return;
    const path = modelPath(model);
    const view = linkOf(path);
    if (view) {
      const source = view.map.toSource.get(line);
      if (source) highlight(view.sourcePath, [source]);
      return;
    }
    for (const link of links.values()) {
      if (normalizeKey(link.sourcePath) === normalizeKey(path)) highlight(link.viewPath, link.map.toAssembly.get(line) ?? []);
    }
  };

  const attach = (editor: Monaco.editor.ICodeEditor): void => {
    const subscription = editor.onDidChangeCursorPosition((e) => onCursor(editor, e.position.lineNumber));
    disposables.push(subscription);
    editor.onDidDispose(() => subscription.dispose());
  };
  monaco.editor.getEditors().forEach(attach);
  disposables.push(monaco.editor.onDidCreateEditor(attach));

  return {
    dispose() {
      clear();
      for (const d of disposables) d.dispose();
      links.clear();
    },
  };
}

export async function revealSourceLine(viewPath: string, assemblyLine: number): Promise<boolean> {
  const link = linkOf(viewPath);
  const line = link?.map.toSource.get(assemblyLine);
  if (!link || !line) return false;
  await EditorService.openFile(link.sourcePath, { line, column: 1 });
  return true;
}
