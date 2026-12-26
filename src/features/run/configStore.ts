import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';
import { persistStore } from '@/state/persist';
import { useProjects } from '@/features/project/projectStore';
import type { ProjectModel } from '@/features/project/types';

export type RunConfigType = 'dotnet-project' | 'launch-profile' | 'dotnet-exe' | 'compound' | 'dotnet-tests';

export interface RunConfig {
  id: string;
  name: string;
  type: RunConfigType;
  /** Absolute project file (dotnet-project / launch-profile). */
  projectPath?: string;
  framework?: string;
  configuration?: string;
  /** Launch profile name (launch-profile type, or optional for dotnet-project). */
  launchProfile?: string;
  /** Custom run: ignore launchSettings.json (`--no-launch-profile`). */
  noLaunchProfile?: boolean;
  /** Program arguments (command-line text). */
  args?: string;
  /** `NAME=value` per line. */
  env?: string;
  cwd?: string;
  /** Sets ASPNETCORE_URLS. */
  urls?: string;
  /** dotnet-exe: executable to start. */
  exePath?: string;
  /** Profiler preset last used (or chosen) for this configuration; additive, optional. */
  profilePreset?: string;
  /** compound: ids of configurations to start together. */
  children?: string[];
  /** Bring up the Run window when this configuration starts. Default on. */
  openRunWindow?: boolean;
  /** Per-config override of the global “build before run”. */
  buildBeforeRun?: boolean;
  /** Run through `dotnet watch` (Hot Reload) — project / launch-profile configurations only. */
  hotReload?: boolean;
  /** Discovered automatically (not saved until edited). */
  auto?: boolean;
  /** Shown but not runnable (e.g. IIS Express profile). */
  disabledReason?: string;
}

export interface LastRun { at: number; exitCode?: number | null; status: string }

interface ConfigState {
  user: RunConfig[];
  auto: RunConfig[];
  selectedId?: string;
  lastRun: Record<string, LastRun>;
  setUser(list: RunConfig[]): void;
  select(id: string | undefined): void;
  setAuto(list: RunConfig[]): void;
  recordRun(id: string, r: LastRun): void;
}

export const useRunConfigs = create<ConfigState>((set) => ({
  user: [],
  auto: [],
  lastRun: {},
  setUser: (user) => set({ user }),
  select: (selectedId) => set({ selectedId }),
  setAuto: (auto) => set({ auto }),
  recordRun: (id, r) => set((s) => ({ lastRun: { ...s.lastRun, [id]: r } })),
}));

const RUNNABLE = new Set(['console', 'web', 'wpf', 'winforms', 'worker', 'maui', 'blazor']);
const stem = (p: string): string => p.replace(/\\/g, '/').split('/').pop()?.replace(/\.[^.]+$/, '') ?? p;

/** Pure: one config per runnable project plus one per launch profile (IIS profiles disabled). Startup project first. */
export function computeAutoConfigs(models: readonly ProjectModel[], startup?: string): RunConfig[] {
  const out: RunConfig[] = [];
  const sorted = [...models].sort((a, b) => Number(normalizeKey(b.path) === normalizeKey(startup ?? '')) - Number(normalizeKey(a.path) === normalizeKey(startup ?? '')) || a.name.localeCompare(b.name));
  for (const m of sorted) {
    if (m.error || !RUNNABLE.has(m.kind)) continue;
    const key = normalizeKey(m.path);
    const profiles = m.launchProfiles ?? [];
    for (const lp of profiles) {
      const cmd = (lp.commandName ?? 'Project').toLowerCase();
      const base: RunConfig = { id: `auto:${key}:${lp.name}`, name: `${m.name}: ${lp.name}`, type: 'launch-profile', projectPath: m.path, launchProfile: lp.name, configuration: 'Debug', auto: true };
      if (cmd === 'project') out.push(base);
      else if (cmd === 'executable' && lp.executablePath) out.push({ ...base, exePath: lp.executablePath, args: lp.commandLineArgs, cwd: lp.workingDirectory, env: Object.entries(lp.environmentVariables ?? {}).map(([k, v]) => `${k}=${v}`).join('\n') });
      else out.push({ ...base, disabledReason: `${lp.commandName ?? 'This'} profiles are not supported (IIS is Windows-only and not launched by dotnet run).` });
    }
    out.push({ id: `auto:${key}`, name: m.name, type: 'dotnet-project', projectPath: m.path, configuration: 'Debug', noLaunchProfile: profiles.length === 0 ? true : undefined, auto: true });
  }
  return out;
}

/** User configs shadow auto configs with the same id. */
export function mergedConfigs(user: readonly RunConfig[], auto: readonly RunConfig[]): RunConfig[] {
  const ids = new Set(user.map((c) => c.id));
  return [...user, ...auto.filter((c) => !ids.has(c.id))];
}

export const allConfigs = (): RunConfig[] => mergedConfigs(useRunConfigs.getState().user, useRunConfigs.getState().auto);
export const configById = (id: string | undefined): RunConfig | undefined => (id ? allConfigs().find((c) => c.id === id) : undefined);

/** Selected config, defaulting to the startup project's first runnable config. */
export function selectedConfig(): RunConfig | undefined {
  const s = useRunConfigs.getState();
  const all = mergedConfigs(s.user, s.auto);
  return all.find((c) => c.id === s.selectedId && !c.disabledReason) ?? all.find((c) => !c.disabledReason);
}

export function newConfigId(): string {
  return `user:${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export function describeConfig(c: RunConfig): string {
  if (c.type === 'compound') return `${c.children?.length ?? 0} configurations`;
  if (c.type === 'dotnet-exe') return c.exePath ?? '';
  if (c.type === 'dotnet-tests') return `${stem(c.projectPath ?? '(all test projects)')}${c.args?.trim() ? ` · ${c.args.trim()}` : ''}`;
  return `${stem(c.projectPath ?? '')}${c.launchProfile ? ` · ${c.launchProfile}` : ''}`;
}

let wired = false;
/** Keeps auto configs in sync with the project system; persists user configs and the selection. */
export function wireRunConfigs(): void {
  if (wired) return;
  wired = true;
  const recompute = (): void => {
    const p = useProjects.getState();
    useRunConfigs.getState().setAuto(computeAutoConfigs(Object.values(p.models), p.startupProject));
  };
  let last = -1;
  useProjects.subscribe((s) => {
    if (s.version === last) return;
    last = s.version;
    recompute();
  });
  recompute();
  void persistStore(
    useRunConfigs,
    'run.configs',
    (s) => ({ user: s.user, selectedId: s.selectedId, lastRun: s.lastRun }),
    (saved) => ({ user: Array.isArray(saved.user) ? saved.user : [], selectedId: saved.selectedId, lastRun: saved.lastRun ?? {} }),
  );
}
