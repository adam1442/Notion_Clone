import { uid } from '@/core/ids';
import { getSetting, setSetting } from '@/features/settings/api';

export type OutputMode = 'hidden' | 'output' | 'terminal' | 'detached';
export type ToolScope = 'app' | 'workspace';

export interface ExternalTool {
  id: string;
  name: string;
  program: string;
  /** Argument template; split into argv BEFORE macro expansion so a macro value is always exactly one argument. */
  args: string;
  cwd: string;
  /** `NAME=value` lines (macros allowed). */
  env: string;
  output: OutputMode;
  saveAll: boolean;
  reload: boolean;
  /** Run through PowerShell with every argument single-quoted literally (opt-in; default is a direct spawn with an argument array). */
  throughShell: boolean;
  scope: ToolScope;
  inToolsMenu: boolean;
  inExplorerMenu: boolean;
  inEditorMenu: boolean;
}

export const KEY_APP = 'externalTools.tools';
export const KEY_WORKSPACE = 'externalTools.workspaceTools';
const keyOf = (s: ToolScope): string => (s === 'app' ? KEY_APP : KEY_WORKSPACE);

export const newTool = (over: Partial<ExternalTool> = {}): ExternalTool => ({
  id: uid('xt') + Date.now().toString(36), name: 'New Tool', program: '', args: '$FilePath$', cwd: '$FileDir$', env: '', output: 'output', saveAll: false, reload: false, throughShell: false,
  scope: 'app', inToolsMenu: true, inExplorerMenu: false, inEditorMenu: false, ...over,
});

const OUTPUTS: OutputMode[] = ['hidden', 'output', 'terminal', 'detached'];
export function sanitize(raw: unknown, scope: ToolScope): ExternalTool[] {
  if (!Array.isArray(raw)) return [];
  const out: ExternalTool[] = [];
  for (const r of raw as Partial<ExternalTool>[]) {
    if (!r || typeof r !== 'object' || typeof r.program !== 'string') continue;
    const base = newTool();
    out.push({
      ...base, id: typeof r.id === 'string' && r.id ? r.id : base.id, name: String(r.name ?? r.program), program: r.program, args: String(r.args ?? ''), cwd: String(r.cwd ?? ''), env: String(r.env ?? ''),
      output: OUTPUTS.includes(r.output as OutputMode) ? (r.output as OutputMode) : 'output', saveAll: !!r.saveAll, reload: !!r.reload, throughShell: !!r.throughShell,
      scope, inToolsMenu: r.inToolsMenu !== false, inExplorerMenu: !!r.inExplorerMenu, inEditorMenu: !!r.inEditorMenu,
    });
  }
  return out;
}

export const listTools = (): ExternalTool[] => [...sanitize(getSetting<unknown>(KEY_APP), 'app'), ...sanitize(getSetting<unknown>(KEY_WORKSPACE), 'workspace')];
export const findTool = (id: string): ExternalTool | undefined => listTools().find((t) => t.id === id);

/** Persists one scope's list (workspace scope is stored as a workspace override). */
export function saveTools(scope: ToolScope, tools: ExternalTool[]): void {
  void setSetting(keyOf(scope), tools.filter((t) => t.scope === scope), scope);
}

export function upsertTool(t: ExternalTool, previousScope?: ToolScope): void {
  if (previousScope && previousScope !== t.scope) saveTools(previousScope, listTools().filter((x) => x.scope === previousScope && x.id !== t.id));
  const same = listTools().filter((x) => x.scope === t.scope);
  saveTools(t.scope, same.some((x) => x.id === t.id) ? same.map((x) => (x.id === t.id ? t : x)) : [...same, t]);
}
export function removeTool(t: ExternalTool): void { saveTools(t.scope, listTools().filter((x) => x.scope === t.scope && x.id !== t.id)); }
export function duplicateTool(t: ExternalTool): void { upsertTool({ ...t, id: newTool().id, name: `${t.name} (copy)` }); }
