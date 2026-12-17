import { platformReady } from '@/app/services';
import { setSetting } from '@/features/settings/api';
import { join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { ROSLYN_DLL, ROSLYN_DLL_SEARCH_DIRS } from './constants';

async function exists(fs: FileSystemService, path: string): Promise<boolean> {
  try {
    return (await fs.stat(path))?.kind === 'file';
  } catch {
    return false;
  }
}

/** Looks for Microsoft.CodeAnalysis.LanguageServer.dll in the usual package layouts, then up to 3 levels down. */
export async function findRoslynDll(fs: FileSystemService, folder: string): Promise<string | null> {
  for (const sub of ROSLYN_DLL_SEARCH_DIRS) {
    const candidate = sub ? join(folder, sub, ROSLYN_DLL) : join(folder, ROSLYN_DLL);
    if (await exists(fs, candidate)) return candidate;
  }
  let level = [folder];
  for (let depth = 0; depth < 3 && level.length > 0; depth++) {
    const next: string[] = [];
    for (const dir of level) {
      let entries;
      try {
        entries = await fs.readDir(dir);
      } catch {
        continue;
      }
      for (const e of entries) {
        if (e.kind === 'file' && e.name === ROSLYN_DLL) return e.path;
        if (e.kind === 'dir' && !e.name.startsWith('.') && next.length < 200) next.push(e.path);
      }
    }
    level = next;
  }
  return null;
}

/** "Select server folder…": validates the folder, stores `lsp.roslynPath`. Returns the dll path (or null when cancelled/invalid). */
export async function selectRoslynFolder(): Promise<string | null> {
  const p = await platformReady;
  const folder = await p.dialog.pickFolder({ title: `Select the folder that contains ${ROSLYN_DLL}` });
  if (!folder) return null;
  const dll = await findRoslynDll(p.fs, folder);
  if (!dll) {
    notify({ kind: 'error', title: 'Roslyn language server not found', message: `${ROSLYN_DLL} was not found in “${folder}” (or its sub-folders). Select the extracted package folder (…/content/LanguageServer/win-x64).`, timeoutMs: 9000 });
    return null;
  }
  const err = setSetting('lsp.roslynPath', dll);
  if (err) {
    notify({ kind: 'error', title: 'Could not save the setting', message: err });
    return null;
  }
  notify({ kind: 'info', title: 'Roslyn language server selected', message: dll, timeoutMs: 5000 });
  return dll;
}

/** "Select csharp-ls executable…". */
export async function selectCsharpLsExecutable(): Promise<string | null> {
  const p = await platformReady;
  const file = await p.dialog.pickFile({ title: 'Select csharp-ls.exe', filters: [{ name: 'csharp-ls', extensions: ['exe', 'cmd', 'bat'] }] });
  if (!file) return null;
  const err = setSetting('lsp.csharpLsPath', file);
  if (err) {
    notify({ kind: 'error', title: 'Could not save the setting', message: err });
    return null;
  }
  notify({ kind: 'info', title: 'csharp-ls selected', message: file, timeoutMs: 5000 });
  return file;
}
