import { createLogger } from '@/core/log';
import { dirname, join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import type { Permission } from '../api/types';
import { compare } from '../semver';
import { decodeUtf8 } from '../packaging/contents';
import { validateManifest } from '../packaging/manifest';
import type { PluginManifest } from '../packaging/manifestTypes';

const log = createLogger('plugins.storage');

export type PluginSource = 'builtin' | 'file' | 'registry' | 'dev-folder';

export interface PluginState {
  id: string;
  enabled: boolean;
  installedVersion: string;
  previousVersion?: string;
  source: PluginSource;
  installedAt: number;
  pinned: boolean;
  /** Granted permissions (Tier C requires an explicit, persisted consent). */
  consent?: { permissions: Permission[]; grantedAt: number };
  /** Millisecond timestamps of recent failures (error budget). */
  failures: number[];
  /** `dev-folder` plugins: the unpacked folder that is watched. */
  devPath?: string;
}

interface StateFile {
  version: 1;
  plugins: Record<string, PluginState>;
}

export interface RepairReport {
  purgedStaging: number;
  removedOrphans: string[];
  rolledBack: string[];
  dropped: string[];
  corruptState: boolean;
}

export interface InstalledPackage {
  state: PluginState;
  manifest?: PluginManifest;
  /** Set when the folder is missing or its manifest no longer validates. */
  error?: string;
}

export const DATA_QUOTA_BYTES = 5 * 1024 * 1024;

let stagingCounter = 0;

/**
 * Owns `<appData>/plugins/`: `installed/<id>/<version>/…`, `state.json`, `data/<id>/`, `cache/`, `staging/`.
 *
 * COMMIT RULE: `state.json` (written atomically) is the only commit point. A package folder that `state.json`
 * does not reference is garbage — it is an interrupted install or uninstall and is removed by `init()`.
 */
export class PluginRepository {
  private state: StateFile = { version: 1, plugins: {} };
  private saving: Promise<void> = Promise.resolve();

  constructor(readonly fs: FileSystemService, readonly root: string) {}

  readonly installedDir = (): string => join(this.root, 'installed');
  readonly stagingDir = (): string => join(this.root, 'staging');
  readonly cacheDir = (): string => join(this.root, 'cache');
  readonly statePath = (): string => join(this.root, 'state.json');
  readonly dataDir = (id: string): string => join(this.root, 'data', id);
  readonly packageDir = (id: string, version: string): string => join(this.installedDir(), id, version);

  private async exists(path: string): Promise<boolean> {
    return (await this.fs.stat(path)) !== null;
  }

  private async removeIfExists(path: string): Promise<void> {
    if (await this.exists(path)) await this.fs.remove(path, { recursive: true });
  }

  /** Removes a folder that nothing references any more; a locked file must not fail the operation (`init()` retries). */
  private async discard(path: string): Promise<void> {
    try {
      await this.removeIfExists(path);
    } catch (e) {
      log.warn(`could not delete ${path}, will retry at next start: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Creates the layout, loads state, purges staging and repairs interrupted installs/uninstalls. */
  async init(): Promise<RepairReport> {
    const report: RepairReport = { purgedStaging: 0, removedOrphans: [], rolledBack: [], dropped: [], corruptState: false };
    for (const dir of [this.root, this.installedDir(), this.stagingDir(), this.cacheDir(), join(this.root, 'data')]) await this.fs.mkdir(dir, true);
    report.corruptState = !(await this.loadState());
    for (const entry of await this.fs.readDir(this.stagingDir())) {
      await this.discard(entry.path);
      report.purgedStaging++;
    }
    let dirty = report.corruptState;
    // 1. State entries whose folder vanished: roll back to the previous version or drop the entry.
    for (const st of Object.values(this.state.plugins)) {
      if (st.source === 'builtin' || st.source === 'dev-folder') continue;
      if (await this.exists(this.packageDir(st.id, st.installedVersion))) continue;
      if (st.previousVersion && (await this.exists(this.packageDir(st.id, st.previousVersion)))) {
        st.installedVersion = st.previousVersion;
        st.previousVersion = undefined;
        report.rolledBack.push(st.id);
      } else {
        delete this.state.plugins[st.id];
        report.dropped.push(st.id);
      }
      dirty = true;
    }
    // 2. Folders that state does not reference: uncommitted installs / unfinished uninstalls.
    for (const idDir of await this.fs.readDir(this.installedDir())) {
      const st = this.state.plugins[idDir.name];
      if (!st) {
        await this.discard(idDir.path);
        report.removedOrphans.push(idDir.name);
        continue;
      }
      for (const versionDir of await this.fs.readDir(idDir.path)) {
        if (versionDir.name === st.installedVersion || versionDir.name === st.previousVersion) continue;
        await this.discard(versionDir.path);
        report.removedOrphans.push(`${idDir.name}@${versionDir.name}`);
      }
    }
    if (dirty) await this.save();
    if (report.removedOrphans.length || report.rolledBack.length || report.dropped.length || report.purgedStaging) log.warn(`repaired plugin storage: ${JSON.stringify(report)}`);
    return report;
  }

  /** Returns false when state.json was unreadable (it is then kept as state.json.bad and a fresh state is used). */
  private async loadState(): Promise<boolean> {
    if (!(await this.exists(this.statePath()))) return true;
    try {
      const text = decodeUtf8(await this.fs.readBytes(this.statePath()));
      const parsed = text === null ? null : (JSON.parse(text) as Partial<StateFile>);
      if (!parsed || parsed.version !== 1 || typeof parsed.plugins !== 'object' || parsed.plugins === null) throw new Error('unexpected shape');
      this.state = { version: 1, plugins: parsed.plugins as Record<string, PluginState> };
      for (const [id, st] of Object.entries(this.state.plugins)) {
        if (!st || st.id !== id || typeof st.installedVersion !== 'string') delete this.state.plugins[id];
        else st.failures = Array.isArray(st.failures) ? st.failures : [];
      }
      return true;
    } catch (e) {
      log.error(`state.json is corrupt (${e instanceof Error ? e.message : String(e)}); starting fresh`);
      await this.removeIfExists(`${this.statePath()}.bad`);
      await this.fs.rename(this.statePath(), `${this.statePath()}.bad`);
      this.state = { version: 1, plugins: {} };
      return false;
    }
  }

  /** Serialised, atomic write. */
  save(): Promise<void> {
    const run = async (): Promise<void> => {
      const bytes = new TextEncoder().encode(JSON.stringify(this.state, null, 2));
      await this.fs.writeBytes(this.statePath(), bytes, { atomic: true });
    };
    this.saving = this.saving.then(run, run);
    return this.saving;
  }

  allStates(): PluginState[] {
    return Object.values(this.state.plugins);
  }

  getState(id: string): PluginState | undefined {
    return this.state.plugins[id];
  }

  async updateState(id: string, patch: Partial<PluginState>): Promise<PluginState> {
    const current = this.state.plugins[id];
    if (!current) throw new Error(`Unknown plugin ${id}`);
    Object.assign(current, patch);
    await this.save();
    return current;
  }

  /** Records a built-in or dev-folder plugin (no package folder). */
  async upsertVirtual(state: PluginState): Promise<PluginState> {
    this.state.plugins[state.id] = state;
    await this.save();
    return state;
  }

  private async writeTree(base: string, files: ReadonlyMap<string, Uint8Array>): Promise<void> {
    await this.fs.mkdir(base, true);
    const made = new Set<string>();
    for (const [rel, data] of files) {
      const target = join(base, rel);
      const dir = dirname(target);
      if (!made.has(dir)) {
        await this.fs.mkdir(dir, true);
        made.add(dir);
      }
      await this.fs.writeBytes(target, data);
    }
  }

  /**
   * Installs an already validated package: unpack into staging → rename into place → commit state.json.
   * A crash at any point leaves either the old state intact or an orphan that `init()` removes.
   */
  async install(manifest: PluginManifest, files: ReadonlyMap<string, Uint8Array>, opts: { source: PluginSource; enable?: boolean; consent?: PluginState['consent'] }): Promise<PluginState> {
    const { id, version } = manifest;
    const previous = this.state.plugins[id];
    const staging = join(this.stagingDir(), `${id}-${version}-${Date.now().toString(36)}${(stagingCounter++).toString(36)}`);
    await this.writeTree(staging, files);
    await this.fs.mkdir(join(this.installedDir(), id), true);
    const target = this.packageDir(id, version);
    // Re-install of the same version: keep the old folder until the new one is in place.
    const aside = `${staging}-old`;
    const replacing = await this.exists(target);
    if (replacing) await this.fs.rename(target, aside);
    try {
      await this.fs.rename(staging, target);
    } catch (e) {
      if (replacing) await this.fs.rename(aside, target);
      throw e;
    }
    await this.discard(aside);

    const sameVersion = previous?.installedVersion === version;
    const next: PluginState = {
      id,
      enabled: opts.enable ?? previous?.enabled ?? true,
      installedVersion: version,
      previousVersion: sameVersion ? previous?.previousVersion : previous?.installedVersion,
      source: opts.source,
      installedAt: Date.now(),
      pinned: previous?.pinned ?? false,
      consent: opts.consent ?? previous?.consent,
      failures: [],
    };
    this.state.plugins[id] = next;
    try {
      await this.save();
    } catch (e) {
      if (previous) this.state.plugins[id] = previous;
      else delete this.state.plugins[id];
      throw e;
    }
    await this.collectGarbage(id);
    return next;
  }

  /** Keeps `installedVersion` and `previousVersion` only. */
  async collectGarbage(id: string): Promise<void> {
    const st = this.state.plugins[id];
    const idDir = join(this.installedDir(), id);
    if (!st || !(await this.exists(idDir))) return;
    for (const entry of await this.fs.readDir(idDir)) {
      if (entry.name !== st.installedVersion && entry.name !== st.previousVersion) await this.discard(entry.path);
    }
  }

  /** Switches back to `previousVersion` (the current version is dropped). */
  async rollback(id: string): Promise<PluginState> {
    const st = this.state.plugins[id];
    if (!st?.previousVersion) throw new Error(`${id} has no previous version`);
    const dropped = st.installedVersion;
    st.installedVersion = st.previousVersion;
    st.previousVersion = undefined;
    await this.save();
    await this.discard(this.packageDir(id, dropped));
    return st;
  }

  async uninstall(id: string, opts: { keepData?: boolean } = {}): Promise<void> {
    if (!this.state.plugins[id]) return;
    delete this.state.plugins[id]; // commit first; the folders below are garbage if we crash now
    await this.save();
    await this.discard(join(this.installedDir(), id));
    if (!opts.keepData) await this.discard(this.dataDir(id));
  }

  async readFile(id: string, version: string, rel: string): Promise<Uint8Array> {
    return this.fs.readBytes(join(this.packageDir(id, version), rel));
  }

  /** Reads and validates the manifests of everything `state.json` knows (package-based plugins only). */
  async scan(): Promise<InstalledPackage[]> {
    const out: InstalledPackage[] = [];
    for (const state of this.allStates()) {
      if (state.source === 'builtin' || state.source === 'dev-folder') continue;
      try {
        const text = decodeUtf8(await this.readFile(state.id, state.installedVersion, 'plugin.json'));
        if (text === null) throw new Error('plugin.json is not UTF-8');
        const result = validateManifest(JSON.parse(text));
        if (!result.ok || !result.manifest) throw new Error(result.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
        if (result.manifest.id !== state.id || result.manifest.version !== state.installedVersion) throw new Error('manifest does not match the installed id/version');
        out.push({ state, manifest: result.manifest });
      } catch (e) {
        out.push({ state, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return out.sort((a, b) => a.state.id.localeCompare(b.state.id));
  }

  async versionsOf(id: string): Promise<string[]> {
    const dir = join(this.installedDir(), id);
    if (!(await this.exists(dir))) return [];
    return (await this.fs.readDir(dir)).map((e) => e.name).sort(compare);
  }
}
