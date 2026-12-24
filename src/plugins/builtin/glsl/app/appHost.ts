// `GlslHost` on top of the application services. All file access goes through `platform().fs`.
import type * as Monaco from 'monaco-editor';
import { createElement } from 'react';
import { Markdown } from '@/ui/markdown';
import { platform } from '@/app/services';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { getDoc } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { modelPath } from '@/features/lsp/adapters/convert';
import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import { clearExtraProblems, setExtraProblems } from '@/features/problems/extra';
import { confirmDialog } from '@/features/project/dialogs';
import { isPowerSave } from '@/features/resources/powerSave';
import { getSetting } from '@/features/settings/api';
import { isTrusted } from '@/features/trust/trustCore';
import { toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { createLogger } from '@/core/log';
import type { GlslHost } from '../editor/host';
import { defaultTargetChoice, flag, serverSettings } from '../editor/settings';
import { createWorkerTransport } from '../editor/workerTransport';
import { setShaderStatus } from './statusStore';

const log = createLogger('glsl');
const MAX_INCLUDE_BYTES = 2 * 1024 * 1024;
const root = (): string | null => useWorkspace.getState().root ?? null;

async function readText(path: string): Promise<string | null> {
  const fs = platform().fs;
  const info = await fs.stat(path);
  if (!info || info.kind === 'dir' || info.size > MAX_INCLUDE_BYTES) return null;
  const text = new TextDecoder().decode(await fs.readBytes(path));
  return text.includes('\u0000') ? null : text;
}

export function createAppHost(monaco: typeof Monaco): GlslHost {
  const problemPaths = new Set<string>();
  return {
    monaco,
    createTransport: createWorkerTransport,
    pathOf: modelPath,
    uriOf: (path) => monaco.Uri.parse(toFileUri(path)),
    workspaceRoot: root,
    isTrusted,
    includePaths: () => getSetting<string[]>('glsl.includePaths') ?? [],
    read: async (path) => getDoc(path)?.model.getValue() ?? readText(path),
    publishMarkers: (model, markers) => (markers.length ? markerPipeline.publish('glsl', model, markers) : markerPipeline.clearOwner('glsl', model)),
    setProblems(path, markers) {
      problemPaths.add(path);
      setExtraProblems(
        'glsl',
        path,
        markers
          .filter((m) => m.severity > 1)
          .map((m, i) => ({
            id: `glsl:${path}:${i}`,
            source: 'glsl',
            severity: m.severity === 8 ? 'error' : m.severity === 4 ? 'warning' : 'info',
            code: m.code,
            message: m.message,
            path,
            line: m.startLineNumber,
            column: m.startColumn,
            endLine: m.endLineNumber,
            endColumn: m.endColumn,
          })),
      );
    },
    settings: () => serverSettings(isPowerSave()),
    flag,
    formatPreferences: () => ({
      braceStyle: getSetting<'allman' | 'kr'>('glsl.format.braceStyle') ?? 'allman',
      maxBlankLines: getSetting<number>('glsl.format.maxBlankLines') ?? 1,
      alignConsecutiveAssignments: getSetting<boolean>('glsl.format.alignAssignments') === true,
      indentDirectives: getSetting<boolean>('glsl.format.indentDirectives') === true,
    }),
    finalNewline: (path) => getDoc(path)?.props.insert_final_newline !== false,
    defaultTarget: defaultTargetChoice,
    listDir: async (path) => (await platform().fs.readDir(path)).map((e) => ({ path: e.path, directory: e.kind === 'dir' })),
    async readWorkspaceFile(name) {
      const folder = root();
      return folder ? readText(`${folder}/.kekenik/${name}`) : null;
    },
    async writeWorkspaceFile(name, text) {
      const folder = root();
      if (!folder) return;
      await platform().fs.mkdir(`${folder}/.kekenik`, true);
      await platform().fs.writeBytes(`${folder}/.kekenik/${name}`, new TextEncoder().encode(text), { atomic: true });
    },
    async applyFileEdits(label, edits) {
      const changes: Record<string, { range: { start: { line: number; character: number }; end: { line: number; character: number } }; newText: string }[]> = {};
      for (const e of edits) {
        (changes[toFileUri(e.path)] ??= []).push({
          range: {
            start: { line: e.range.startLineNumber - 1, character: e.range.startColumn - 1 },
            end: { line: e.range.endLineNumber - 1, character: e.range.endColumn - 1 },
          },
          newText: e.text,
        });
      }
      const result = await applyWorkspaceEdit({ changes }, { label });
      if (!result.applied) notify({ kind: 'warning', title: label, message: result.failureReason ?? 'The edit could not be applied.' });
    },
    openFile: (path, line, column) => void EditorService.openFile(path, { line, column }),
    showText: (title, markdown) => void confirmDialog({ title, message: createElement(Markdown, { source: markdown }), confirmLabel: 'Close' }),
    status: setShaderStatus,
    warn: (message) => log.warn(message),
    notice: (message) => void notify({ kind: 'info', title: 'GLSL Shader Tools', message }),
  };
}

export function clearProblems(): void {
  clearExtraProblems('glsl');
}
