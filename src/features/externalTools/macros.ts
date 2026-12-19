import { platform } from '@/app/services';
import { dirname, basename } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { readClipboard } from '@/ui/clipboard';
import { EditorService } from '@/features/editor/service/EditorService';
import { useProjects } from '@/features/project/projectStore';

export const MACROS: { name: string; description: string }[] = [
  { name: '$FilePath$', description: 'Full path of the current file' }, { name: '$FileDir$', description: 'Directory of the current file' },
  { name: '$FileName$', description: 'File name with extension' }, { name: '$FileNameWithoutExtension$', description: 'File name without extension' },
  { name: '$ProjectFile$', description: 'Project (.csproj) containing the file' }, { name: '$ProjectDir$', description: 'Directory of that project' },
  { name: '$SolutionFile$', description: 'Open solution (.sln/.slnx)' }, { name: '$SolutionDir$', description: 'Solution directory (or workspace folder)' },
  { name: '$SelectedText$', description: 'Selected text in the editor' }, { name: '$LineNumber$', description: 'Caret line (1-based)' }, { name: '$ColumnNumber$', description: 'Caret column (1-based)' },
  { name: '$ClipboardText$', description: 'Clipboard text' }, { name: '$Prompt:Label$', description: 'Ask for a value when the tool runs' }, { name: '$Env:NAME$', description: 'Environment variable' },
];

export interface MacroInput { path?: string }
export class MacroError extends Error {}

/** Tokenises an argument template like a command line: whitespace separates, "double quotes" / 'single quotes' group; quotes are removed. */
export function splitTemplate(text: string): string[] {
  const out: string[] = [];
  let cur = ''; let q: string | null = null; let has = false;
  for (const ch of text) {
    if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue; }
    if (/\s/.test(ch)) { if (has || cur) { out.push(cur); cur = ''; has = false; } continue; }
    cur += ch;
  }
  if (has || cur) out.push(cur);
  return out;
}

const owning = (file: string): string | undefined => {
  const f = file.replace(/\\/g, '/').toLowerCase();
  let best: string | undefined; let len = -1;
  for (const m of Object.values(useProjects.getState().models)) {
    const d = m.path.replace(/\\/g, '/').replace(/\/[^/]*$/, '/').toLowerCase();
    if (f.startsWith(d) && d.length > len) { best = m.path; len = d.length; }
  }
  return best;
};

export interface Resolver { expand(text: string): Promise<string>; os: 'windows' | 'linux' | 'macos' | 'web' }

/** Values are computed lazily and only when a macro is present; paths use the OS separator (Explorer’s /select, needs backslashes). */
export async function createResolver(input: MacroInput, prompt: (label: string) => Promise<string | undefined>): Promise<Resolver> {
  const os = (await platform().system.info()).os;
  const native = (p: string): string => (os === 'windows' ? p.replace(/\//g, '\\') : p);
  const file = input.path ?? EditorService.activePath ?? undefined;
  const ed = EditorService.activeEditor;
  const ws = useWorkspace.getState();
  const project = file ? owning(file) : undefined;
  const sln = ws.entryFile && /\.(sln|slnx)$/i.test(ws.entryFile) ? ws.entryFile : undefined;
  const need = (v: string | undefined, name: string): string => { if (v === undefined || v === '') throw new MacroError(`${name} is not available here (${name === '$FilePath$' ? 'open a file or select one in the Explorer' : 'no matching project / solution / selection'}).`); return v; };
  const env = async (): Promise<Record<string, string>> => platform().system.env().catch(() => ({}));
  const values: Record<string, () => Promise<string> | string> = {
    FilePath: () => native(need(file, '$FilePath$')),
    FileDir: () => native(dirname(need(file, '$FileDir$'))),
    FileName: () => basename(need(file, '$FileName$')),
    FileNameWithoutExtension: () => basename(need(file, '$FileNameWithoutExtension$')).replace(/\.[^.]*$/, ''),
    ProjectFile: () => native(need(project, '$ProjectFile$')),
    ProjectDir: () => native(dirname(need(project, '$ProjectDir$'))),
    SolutionFile: () => native(need(sln, '$SolutionFile$')),
    SolutionDir: () => native(need(sln ? dirname(sln) : ws.root, '$SolutionDir$')),
    SelectedText: () => { const m = ed?.getModel(); const s = ed?.getSelection(); return m && s ? m.getValueInRange(s) : ''; },
    LineNumber: () => String(ed?.getPosition()?.lineNumber ?? 1),
    ColumnNumber: () => String(ed?.getPosition()?.column ?? 1),
    ClipboardText: async () => (await readClipboard()) ?? '',
  };
  const answers = new Map<string, string>();
  const expand = async (text: string): Promise<string> => {
    const re = /\$(Prompt:[^$]+|Env:[^$]+|[A-Za-z]+)\$/g;
    let out = ''; let last = 0;
    for (const m of text.matchAll(re)) {
      out += text.slice(last, m.index); last = (m.index ?? 0) + m[0].length;
      const key = m[1];
      if (key.startsWith('Prompt:')) {
        const label = key.slice(7);
        if (!answers.has(label)) { const a = await prompt(label); if (a === undefined) throw new MacroError('Cancelled.'); answers.set(label, a); }
        out += answers.get(label);
      } else if (key.startsWith('Env:')) out += (await env())[key.slice(4)] ?? '';
      else if (values[key]) out += await values[key]();
      else out += m[0];
    }
    return out + text.slice(last);
  };
  return { expand, os };
}

/** Quoting for PowerShell single-quoted literals (the only “through shell” mode): `'` → `''`; nothing else is special. */
export const psQuote = (a: string): string => `'${a.replace(/'/g, "''")}'`;
/** Quoting for an interactive cmd.exe prompt (terminal output mode): wrap in quotes, double any embedded quote. */
export const cmdQuote = (a: string): string => (/[\s"&|<>^()%!]/.test(a) || a === '' ? `"${a.replace(/"/g, '""')}"` : a);
