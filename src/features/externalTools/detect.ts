import { platform } from '@/app/services';
import { exists } from '@/platform/fsUtils';
import { join } from '@/platform/path';
import { newTool, type ExternalTool } from './model';

/** Tools worth offering as one-click additions when their executable is found. */
interface Spec { key: string; name: string; names: string[]; extra?: (env: Record<string, string>) => string[]; make: Partial<ExternalTool> }
export interface Suggestion { key: string; name: string; program: string; tool: ExternalTool }

const pf = (e: Record<string, string>): string[] => [e.ProgramFiles ?? 'C:/Program Files', e['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)'];
const SPECS: Spec[] = [
  { key: 'wt', name: 'Windows Terminal', names: ['wt'], make: { args: '-d $FileDir$', cwd: '$FileDir$', output: 'detached' } },
  { key: 'explorer', name: 'Show in Explorer', names: ['explorer'], make: { args: '/select,$FilePath$', cwd: '', output: 'detached', inExplorerMenu: true } },
  { key: 'code', name: 'Open in VS Code', names: ['code'], make: { args: '-g $FilePath$:$LineNumber$:$ColumnNumber$', cwd: '$ProjectDir$', output: 'detached', inEditorMenu: true, inExplorerMenu: true } },
  { key: 'devenv', name: 'Open in Visual Studio', names: ['devenv'], extra: (e) => pf(e).map((p) => `${p}/Microsoft Visual Studio/Installer/devenv.exe`), make: { args: '$SolutionFile$', cwd: '$SolutionDir$', output: 'detached' } },
  { key: 'snoop', name: 'Snoop (WPF inspector)', names: ['snoop'], extra: (e) => [join(e.LOCALAPPDATA ?? '', 'Snoop/Snoop.exe'), join(e.USERPROFILE ?? '', 'scoop/apps/snoop/current/Snoop.exe'), 'C:/Tools/Snoop/Snoop.exe'], make: { args: '', cwd: '', output: 'detached' } },
  { key: 'ilspy', name: 'ILSpy (GUI)', names: ['ILSpy'], extra: (e) => pf(e).map((p) => `${p}/ILSpy/ILSpy.exe`), make: { args: '$FilePath$', cwd: '', output: 'detached' } },
  { key: 'dotpeek', name: 'dotPeek', names: ['dotPeek64', 'dotPeek'], extra: (e) => pf(e).map((p) => `${p}/JetBrains/dotPeek/dotPeek64.exe`), make: { args: '$FilePath$', cwd: '', output: 'detached' } },
  { key: 'winmerge', name: 'WinMerge (compare with…)', names: ['WinMergeU'], extra: (e) => pf(e).map((p) => `${p}/WinMerge/WinMergeU.exe`), make: { args: '$FilePath$ $Prompt:Compare with (path)$', cwd: '', output: 'detached' } },
  { key: 'bcompare', name: 'Beyond Compare (compare with…)', names: ['BCompare'], extra: (e) => pf(e).map((p) => `${p}/Beyond Compare 5/BCompare.exe`), make: { args: '$FilePath$ $Prompt:Compare with (path)$', cwd: '', output: 'detached' } },
  { key: 'kdiff3', name: 'KDiff3 (compare with…)', names: ['kdiff3'], extra: (e) => pf(e).map((p) => `${p}/KDiff3/kdiff3.exe`), make: { args: '$FilePath$ $Prompt:Compare with (path)$', cwd: '', output: 'detached' } },
  { key: 'pwsh', name: 'PowerShell here', names: ['pwsh', 'powershell'], make: { args: '-NoExit', cwd: '$FileDir$', output: 'detached' } },
  { key: 'npp', name: 'Notepad++', names: ['notepad++'], extra: (e) => pf(e).map((p) => `${p}/Notepad++/notepad++.exe`), make: { args: '-n$LineNumber$ $FilePath$', cwd: '', output: 'detached', inEditorMenu: true } },
];

/** Checks PATH (`which`) and well-known install folders. Only called when the settings page is open. */
export async function detectSuggestions(existing: ExternalTool[]): Promise<Suggestion[]> {
  const p = platform();
  const env = await p.system.env().catch(() => ({} as Record<string, string>));
  const out: Suggestion[] = [];
  for (const s of SPECS) {
    let found: string | null = null;
    for (const n of s.names) { found = await p.process.which(n).catch(() => null); if (found) break; }
    if (!found) for (const c of s.extra?.(env) ?? []) if (c && (await exists(p.fs, c).catch(() => false))) { found = c; break; }
    if (!found || existing.some((t) => t.program.toLowerCase() === found?.toLowerCase())) continue;
    out.push({ key: s.key, name: s.name, program: found, tool: newTool({ name: s.name, program: found, ...s.make }) });
  }
  return out;
}
