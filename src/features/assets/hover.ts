import type * as M from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { modelPath } from '@/features/lsp/adapters/convert';
import { getSetting } from '@/features/settings/api';
import { projectService } from '@/features/project/projectService';
import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { isPowerSave } from '@/features/resources/powerSave';
import { fmtSize } from './imageInfo';
import { getDataUri } from './thumbs';

const IMG = /\.(png|jpe?g|gif|bmp|ico|webp|svg)$/i;
let installed: M.IDisposable[] | null = null;

/** The quoted string around `column` on `line`, or null. */
export function quotedAt(line: string, column: number): string | null {
  const re = /"((?:[^"\\\r\n]|\\.)*)"/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (column > m.index && column <= m.index + m[0].length) return m[1];
  }
  return null;
}

/** Resolves a XAML/C# image reference to a project file: pack URIs, `/root-relative` and `file-relative` paths. */
export function resolveImageRef(value: string, sourceFile: string): string | null {
  let v = value.trim().replace(/^\{.*?\}$/, '');
  if (!IMG.test(v)) return null;
  const pack = /;component\/(.+)$/i.exec(v);
  const owner = projectService.getProjectForFile(sourceFile);
  const root = owner ? dirname(owner.path) : dirname(sourceFile);
  if (pack) return join(root, decodeURI(pack[1]));
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^pack:/i.test(v)) return null;
  v = v.replace(/^pack:\/\/application:,,,/i, '');
  return v.startsWith('/') ? join(root, decodeURI(v.slice(1))) : join(dirname(sourceFile), decodeURI(v));
}

/** Hover with a ≤256 px preview for image references in XAML and for string literals in C#. Registered lazily, once. */
export async function installAssetHover(): Promise<void> {
  if (installed) return;
  installed = [];
  const monaco = await loadMonaco();
  const provider: M.languages.HoverProvider = {
    async provideHover(model, position) {
      if (!getSetting<boolean>('assets.hoverPreview') || isPowerSave()) return null;
      const line = model.getLineContent(position.lineNumber);
      if (line.length > 2000) return null;
      const value = quotedAt(line, position.column);
      if (!value) return null;
      const file = resolveImageRef(value, modelPath(model));
      if (!file) return null;
      const st = await platform().fs.stat(file).catch(() => null);
      if (!st) return { contents: [{ value: `$(warning) Image not found: \`${file}\`` }] };
      const r = await getDataUri(file, 256);
      if ('skipped' in r) return { contents: [{ value: `${file.split(/[\\/]/).pop()} – preview skipped (${r.skipped}), ${fmtSize(st.size)}` }] };
      const dim = r.dim ? `${Math.round(r.dim.w)} × ${Math.round(r.dim.h)} px · ` : '';
      return { contents: [{ value: `![preview](${r.uri})\n\n**${file.split(/[\\/]/).pop()}** · ${dim}${fmtSize(r.bytes)}` }] };
    },
  };
  installed.push(monaco.languages.registerHoverProvider(['xaml', 'xml', 'csharp'], provider));
}

export function disposeAssetHover(): void {
  installed?.forEach((d) => d.dispose());
  installed = null;
}
