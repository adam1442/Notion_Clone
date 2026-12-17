import { create } from 'zustand';
import { platform } from '@/app/services';
import { Emitter } from '@/core/events';
import { readText, writeText } from '@/platform/fsUtils';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { BuildService } from '../build/buildService';
import { dotnetCommands } from '../dotnet/commands';
import { DotnetService } from '../dotnet/service';
import { reloadProject, useProjects } from '../project/projectStore';
import { addPackageReference, removePackageReference, setCpmVersion } from './cpmEdit';
import { parseOutdatedJson, type OutdatedPackage } from './outdated';

/** Fired after any package change so listeners (language server restore hook, Explorer) can refresh. */
export const nugetEvents = { packagesChanged: new Emitter<{ projectPath: string }>() };

interface NuGetState {
  outdated: OutdatedPackage[];
  checking: boolean;
  busy: string | null;
  checkedAt?: number;
  /** Project selected as install target. */
  target?: string;
}
export const useNuGet = create<NuGetState>(() => ({ outdated: [], checking: false, busy: null }));

/** Nearest Directory.Packages.props that enables CPM for this project (walks up from the project directory). */
export async function findCpmFile(projectPath: string): Promise<string | null> {
  const fs = platform().fs;
  let d = dirname(projectPath);
  for (let i = 0; i < 64; i++) {
    const p = join(d, 'Directory.Packages.props');
    if (await fs.stat(p)) {
      const text = await readText(fs, p).catch(() => '');
      return /<ManagePackageVersionsCentrally>\s*false\s*</i.test(text) ? null : p;
    }
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

async function edit(path: string, fn: (t: string) => { text: string; changed: boolean }): Promise<boolean> {
  const fs = platform().fs;
  const r = fn(await readText(fs, path));
  if (r.changed) await writeText(fs, path, r.text);
  return r.changed;
}

async function afterChange(projectPath: string): Promise<void> {
  await reloadProject(projectPath).catch(() => undefined);
  nugetEvents.packagesChanged.fire({ projectPath });
}

async function restore(projectPath: string): Promise<boolean> {
  return (await BuildService.run({ kind: 'restore', scope: 'project', target: projectPath, title: 'NuGet Restore' })).ok;
}

async function runDotnet(args: ReturnType<typeof dotnetCommands.addPackage>, label: string): Promise<boolean> {
  const { code, lines } = await DotnetService.capture(args, { label, kind: 'nuget' });
  if (code !== 0) notify({ kind: 'error', title: label, message: lines.filter((l) => /error/i.test(l)).slice(0, 3).join('\n') || `dotnet exited with code ${code}` });
  return code === 0;
}

export const NuGetService = {
  /** Install or update (CPM-aware: edits Directory.Packages.props PackageVersion, then restores). */
  async install(projectPath: string, id: string, version?: string, opts: { prerelease?: boolean } = {}): Promise<boolean> {
    useNuGet.setState({ busy: `Installing ${id}…` });
    try {
      const cpm = await findCpmFile(projectPath);
      let ok: boolean;
      if (cpm && version) {
        await edit(cpm, (t) => setCpmVersion(t, id, version));
        await edit(projectPath, (t) => addPackageReference(t, id));
        ok = await restore(projectPath);
      } else {
        ok = await runDotnet(dotnetCommands.addPackage(projectPath, id, { version, prerelease: opts.prerelease }), `Install ${id}`);
      }
      if (ok) {
        await afterChange(projectPath);
        notify({ kind: 'success', title: `${id}${version ? ` ${version}` : ''} installed`, timeoutMs: 2500 });
        useNuGet.setState((s) => ({ outdated: s.outdated.filter((o) => !(o.id === id && o.projectPath === projectPath.replace(/\\/g, '/'))) }));
      }
      return ok;
    } finally {
      useNuGet.setState({ busy: null });
    }
  },

  async update(projectPath: string, id: string, version?: string): Promise<boolean> {
    const latest = version ?? useNuGet.getState().outdated.find((o) => o.id === id && o.projectPath.toLowerCase() === projectPath.replace(/\\/g, '/').toLowerCase())?.latest;
    return NuGetService.install(projectPath, id, latest);
  },

  async remove(projectPath: string, id: string): Promise<boolean> {
    useNuGet.setState({ busy: `Removing ${id}…` });
    try {
      const cpm = await findCpmFile(projectPath);
      let ok: boolean;
      if (cpm) {
        await edit(projectPath, (t) => removePackageReference(t, id));
        ok = await restore(projectPath);
      } else ok = await runDotnet(dotnetCommands.removePackage(projectPath, id), `Remove ${id}`);
      if (ok) {
        await afterChange(projectPath);
        notify({ kind: 'success', title: `${id} removed`, timeoutMs: 2500 });
      }
      return ok;
    } finally {
      useNuGet.setState({ busy: null });
    }
  },

  async restoreAll(projectPath?: string): Promise<boolean> {
    const target = projectPath ?? BuildService.solutionTarget();
    if (!target) return false;
    const r = await BuildService.run({ kind: 'restore', scope: projectPath ? 'project' : 'solution', target, title: 'NuGet Restore', reveal: true });
    if (r.ok) for (const ref of useProjects.getState().refs) nugetEvents.packagesChanged.fire({ projectPath: ref.path });
    return r.ok;
  },

  /** On demand only (never automatic): `dotnet list package --outdated --format json`. */
  async checkOutdated(prerelease = false): Promise<void> {
    const target = BuildService.solutionTarget();
    if (!target) return;
    useNuGet.setState({ checking: true });
    try {
      const { lines } = await DotnetService.capture(dotnetCommands.listOutdated(target, { prerelease }), { label: 'Check package updates', kind: 'nuget', cwd: dirname(target), maxLines: 50000 });
      useNuGet.setState({ outdated: parseOutdatedJson(lines.join('\n')), checkedAt: Date.now() });
    } finally {
      useNuGet.setState({ checking: false });
    }
  },
};
