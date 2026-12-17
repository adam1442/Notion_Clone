import { useSettings } from '@/state/settings.store';
import type { SettingDef } from '@/features/editor/editorSettings';

export interface GitSettings {
  executablePath: string;
  autoFetch: boolean;
  autoFetchIntervalMin: number;
  statusMode: 'normal' | 'uno' | 'auto';
  inlineBlame: boolean;
  gutterMarkers: boolean;
  commitMessageMaxCol: number;
  signOffDefault: boolean;
  runHooks: boolean;
  pullStrategy: 'merge' | 'rebase' | 'ff-only';
  pushForceWithLease: boolean;
  updateBehavior: 'pull' | 'fetch-only';
  conflictMarkerDetection: boolean;
  ignoredFolders: string;
  changeCap: number;
}

export type GitSettingDef = Omit<SettingDef, 'key'> & { key: `git.${string}`; field: keyof GitSettings };

const def = <K extends keyof GitSettings>(
  field: K,
  type: SettingDef['type'],
  dflt: GitSettings[K],
  title: string,
  description: string,
  extra: Partial<Pick<SettingDef, 'enum' | 'min' | 'max'>> = {},
): GitSettingDef => ({ key: `git.${field}`, field, type, default: dflt as boolean | number | string, title, description, category: 'Version Control ▸ Git', ...extra });

/** Declarative definitions rendered by the Settings UI (agent 8). Only overrides are persisted. */
export const GIT_SETTING_DEFS: readonly GitSettingDef[] = [
  def('executablePath', 'string', '', 'Git executable', 'Path to git (empty = "git" from PATH).'),
  def('autoFetch', 'boolean', false, 'Auto-fetch', 'Fetch from remotes periodically. Off by default (network + CPU).'),
  def('autoFetchIntervalMin', 'number', 10, 'Auto-fetch interval (minutes)', 'Only used while Auto-fetch is on.', { min: 1, max: 240 }),
  def('statusMode', 'enum', 'auto', 'Status mode', 'normal = always list untracked files; uno = never; auto = switch to uno (with a notice) when status takes more than 2 s.', { enum: ['normal', 'uno', 'auto'] }),
  def('inlineBlame', 'boolean', false, 'Show inline blame for the current line', 'Costs one blame per file/HEAD (cached).'),
  def('gutterMarkers', 'boolean', true, 'Gutter change markers', 'Colored bars for added/modified/deleted lines.'),
  def('commitMessageMaxCol', 'number', 72, 'Commit message right margin', 'Column of the guide line in the commit message box.', { min: 40, max: 200 }),
  def('signOffDefault', 'boolean', false, 'Sign-off commits by default', 'Adds Signed-off-by to new commits.'),
  def('runHooks', 'boolean', true, 'Run Git hooks', 'Unchecked passes --no-verify when committing.'),
  def('pullStrategy', 'enum', 'merge', 'Pull strategy', 'How "Update Project" and Pull integrate upstream changes.', { enum: ['merge', 'rebase', 'ff-only'] }),
  def('pushForceWithLease', 'boolean', false, 'Force push with lease by default', 'Preselects --force-with-lease in the Push dialog.'),
  def('updateBehavior', 'enum', 'pull', 'Update Project behavior', 'pull = fetch + integrate; fetch-only = just fetch.', { enum: ['pull', 'fetch-only'] }),
  def('conflictMarkerDetection', 'boolean', true, 'Detect conflict markers in the editor', 'Shows Accept Current/Incoming/Both actions on <<<<<<< blocks.'),
  def('ignoredFolders', 'string', 'bin,obj,node_modules,.vs', 'Folders ignored by refresh', 'Comma-separated folder names whose file changes never trigger a status refresh.'),
  def('changeCap', 'number', 10000, 'Maximum displayed changes', 'The Commit window shows at most this many entries.', { min: 500, max: 200000 }),
];

const DEFAULTS = Object.fromEntries(GIT_SETTING_DEFS.map((d) => [d.field, d.default])) as unknown as GitSettings;

export function getGitSettings(): GitSettings {
  const v = useSettings.getState().values;
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const d of GIT_SETTING_DEFS) {
    const o = v[d.key];
    if (o !== undefined && typeof o === typeof d.default) out[d.field] = o;
  }
  return out as unknown as GitSettings;
}

export function useGitSetting<K extends keyof GitSettings>(field: K): GitSettings[K] {
  return useSettings((s) => {
    const o = s.values[`git.${field}`];
    return (o !== undefined && typeof o === typeof DEFAULTS[field] ? o : DEFAULTS[field]) as GitSettings[K];
  });
}
