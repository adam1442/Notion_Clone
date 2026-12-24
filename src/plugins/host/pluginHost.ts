import { DisposableStore } from '@/core/disposable';
import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { join } from '@/platform/path';
import { PERMISSIONS, type Permission, type PluginModule } from '../api/types';
import { applyContributions, CommandBinder } from '../contributions/apply';
import { isCompatible, validateManifest } from '../packaging/manifest';
import type { PluginManifest } from '../packaging/manifestTypes';
import { readKPlugin, PackageError } from '../packaging/kplugin';
import { satisfies } from '../semver';
import { WorkerRuntime } from '../sandbox/workerRuntime';
import { PluginDataStore } from '../storage/pluginData';
import { PluginRepository, type PluginSource, type PluginState } from '../storage/repository';
import { budgetExhausted, manifestListensTo, pruneFailures, triggerToEvent, type ActivationTrigger } from './activation';
import { createContext } from './context';
import type { HostEnv } from './env';
import { PluginLog } from './pluginLog';
import { loadFolder } from './devFolder';
import { usePluginStore } from './store';
import {
  ACTIVATION_TIMEOUT_MS, canTransition, DEACTIVATION_TIMEOUT_MS, PluginError, type BuiltinPlugin, type PluginChangeEvent, type PluginRecord, type PluginStatus,
} from './types';

const log = createLogger('plugins');
const textEncoder = new TextEncoder();

interface Entry {
  manifest: PluginManifest;
  builtin?: BuiltinPlugin;
  status: PluginStatus;
  reason?: string;
  lastError?: string;
  contributions: DisposableStore | null;
  active: DisposableStore | null;
  binder: CommandBinder | null;
  runtime: WorkerRuntime | null;
  module: PluginModule<unknown> | null;
  log: PluginLog;
  data: PluginDataStore | null;
  activating: Promise<void> | null;
  requiresReload: boolean;
  /** Wall-clock time of the last successful activation and the event that caused it (Plugin Manager ▸ Runtime). */
  activationMs?: number;
  activatedBy?: string;
  stopWatching?: () => void;
}

export interface InstallOptions {
  source?: Extract<PluginSource, 'file' | 'registry'>;
  /** Permissions the user confirmed (required for Tier C). */
  consent?: readonly Permission[];
  enable?: boolean;
}

/** Built-in icons are SVG text or a base64 `data:` URI. */
function decodeIconAsset(icon: string): Uint8Array {
  const match = /^data:[^;,]+;base64,(.*)$/s.exec(icon);
  if (!match) return textEncoder.encode(icon);
  const binary = atob(match[1]);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PluginError('activation-timeout', `${what} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class PluginHost {
  private readonly entries = new Map<string, Entry>();
  private readonly pendingBuiltins: BuiltinPlugin[] = [];
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly changed = new Emitter<PluginChangeEvent>();
  private readonly logs = new Map<string, PluginLog>();
  private repo!: PluginRepository;
  private started = false;
  private safeMode = false;
  private disposables = new DisposableStore();
  readonly onDidChange = this.changed.event;

  constructor(private readonly env: HostEnv) {}

  /* ------------------------------------------------------------------------------------------ queries */

  list(): PluginRecord[] {
    return Array.from(this.entries.values(), (e) => this.toRecord(e)).sort((a, b) => a.manifest.displayName.localeCompare(b.manifest.displayName));
  }

  get(id: string): PluginRecord | undefined {
    const e = this.entries.get(id);
    return e ? this.toRecord(e) : undefined;
  }

  getLog(id: string): PluginLog {
    let l = this.logs.get(id);
    if (!l) this.logs.set(id, (l = new PluginLog(id)));
    return l;
  }

  get isSafeMode(): boolean {
    return this.safeMode;
  }

  private get allowCode(): boolean {
    return this.env.settings.get('plugins.allowCodePlugins') === true;
  }

  private dependentsOf(id: string): string[] {
    return Array.from(this.entries.values())
      .filter((e) => e.status !== 'disabled' && e.manifest.id !== id && id in e.manifest.extensionDependencies)
      .map((e) => e.manifest.id);
  }

  private toRecord(e: Entry): PluginRecord {
    const id = e.manifest.id;
    const st = this.repo?.getState(id);
    return {
      id,
      manifest: e.manifest,
      kind: e.manifest.kind,
      status: e.status,
      enabled: st?.enabled ?? true,
      source: st?.source ?? 'builtin',
      version: e.manifest.version,
      previousVersion: st?.previousVersion,
      pinned: st?.pinned ?? false,
      reason: e.reason,
      requiresReload: e.requiresReload,
      consent: st?.consent,
      dependents: this.dependentsOf(id),
      lastError: e.lastError,
      recentFailures: pruneFailures(st?.failures ?? [], Date.now()).length,
      installedAt: st?.installedAt,
      activationMs: e.activationMs,
      activatedBy: e.activatedBy,
    };
  }

  /** Reads one file of a plugin package (icon, README, changelog, images) — works for every tier and source. */
  async readAsset(id: string, path: string): Promise<Uint8Array> {
    const entry = this.mustGet(id);
    const assets = entry.builtin?.assets;
    if (assets && assets.files?.[path] === undefined) {
      // Built-ins carry icon and README as dedicated fields instead of package files.
      if (path === entry.manifest.readme) return textEncoder.encode(assets.readme);
      if (path === entry.manifest.icon) return decodeIconAsset(assets.icon);
    }
    return this.readerFor(entry)(path);
  }

  private publish(id: string, type: PluginChangeEvent['type'] = 'changed'): void {
    usePluginStore.setState({ plugins: this.list(), ready: this.started });
    this.changed.fire({ id, type });
  }

  private setStatus(e: Entry, status: PluginStatus, reason?: string): void {
    if (!canTransition(e.status, status)) log.warn(`unexpected transition ${e.manifest.id}: ${e.status} → ${status}`);
    e.status = status;
    e.reason = reason;
  }

  /* ------------------------------------------------------------------------------------------ startup */

  /** Built-ins must be registered before `start()`; later registrations load immediately. */
  registerBuiltin(plugin: BuiltinPlugin): void {
    if (this.started) void this.loadBuiltin(plugin).then((e) => e && this.settle(e));
    else this.pendingBuiltins.push(plugin);
  }

  /**
   * `eagerStartup`: activate every `onStartup` plugin before `start()` resolves (in registration order) instead of
   * when the app is idle. The application needs this for migrated features: their tool windows must exist before
   * the layout is restored and their actions before the first user gesture.
   */
  async start(options: { eagerStartup?: boolean } = {}): Promise<void> {
    if (this.started) return;
    const root = await this.env.pluginsRoot();
    this.repo = new PluginRepository(this.env.fs, root);
    await this.repo.init();
    this.safeMode = this.env.settings.get('plugins.safeMode') === true || (await this.env.fs.stat(join(root, 'SAFE_MODE'))) !== null;
    if (this.safeMode) log.warn('plugin safe mode: only core built-ins run');

    for (const b of this.pendingBuiltins.splice(0)) await this.loadBuiltin(b);
    for (const pkg of await this.repo.scan()) {
      if (!pkg.manifest) {
        log.error(`installed plugin ${pkg.state.id} is broken: ${pkg.error}`);
        continue;
      }
      this.entries.set(pkg.manifest.id, this.newEntry(pkg.manifest));
    }
    for (const st of this.repo.allStates().filter((s) => s.source === 'dev-folder' && s.devPath)) {
      await this.loadDevFolder(st.devPath!, false).catch((e) => log.error(`dev plugin ${st.id}: ${e instanceof Error ? e.message : String(e)}`));
    }
    this.started = true;
    for (const e of this.orderedByDependency()) await this.settle(e);

    this.disposables.add(this.env.documents.onDidOpen((d) => void this.onDocumentOpened(d.path, d.languageId)));
    this.disposables.add(this.env.settings.onDidChange('plugins.allowCodePlugins', () => void this.resettleCodePlugins()));
    this.publish('*', 'changed');
    if (options.eagerStartup) await this.trigger({ type: 'startup' });
    this.env.idle(() => {
      if (!options.eagerStartup) void this.trigger({ type: 'startup' });
      for (const d of this.env.documents.list()) void this.onDocumentOpened(d.path, d.languageId);
      void this.workspaceChanged();
    });
  }

  dispose(): void {
    for (const e of this.entries.values()) {
      e.stopWatching?.();
      void this.teardown(e);
    }
    this.disposables.dispose();
  }

  private newEntry(manifest: PluginManifest, builtin?: BuiltinPlugin): Entry {
    return {
      manifest, builtin, status: 'discovered', contributions: null, active: null, binder: null, runtime: null, module: null,
      log: this.getLog(manifest.id), data: null, activating: null, requiresReload: false,
    };
  }

  private async loadBuiltin(plugin: BuiltinPlugin): Promise<Entry | null> {
    const result = validateManifest(plugin.manifest, { allowBuiltin: true });
    if (!result.ok || !result.manifest || result.manifest.kind !== 'builtin') {
      log.error(`invalid built-in plugin manifest: ${result.errors.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
      return null;
    }
    const manifest = result.manifest;
    const existing = this.repo.getState(manifest.id);
    await this.repo.upsertVirtual({
      id: manifest.id, enabled: existing?.enabled ?? true, installedVersion: manifest.version, source: 'builtin',
      installedAt: existing?.installedAt ?? Date.now(), pinned: false, failures: existing?.failures ?? [],
    });
    const entry = this.newEntry(manifest, plugin);
    this.entries.set(manifest.id, entry);
    return entry;
  }

  private orderedByDependency(): Entry[] {
    const out: Entry[] = [];
    const seen = new Set<string>();
    const visit = (e: Entry): void => {
      if (seen.has(e.manifest.id)) return;
      seen.add(e.manifest.id);
      for (const dep of Object.keys(e.manifest.extensionDependencies)) {
        const d = this.entries.get(dep);
        if (d) visit(d);
      }
      out.push(e);
    };
    this.entries.forEach(visit);
    return out;
  }

  /* --------------------------------------------------------------------------------------- resolution */

  private readerFor(e: Entry): (path: string) => Promise<Uint8Array> {
    const st = this.repo.getState(e.manifest.id)!;
    if (e.builtin) return async (path) => {
      const text = e.builtin?.assets.files?.[path];
      if (text === undefined) throw new Error(`built-in plugin has no file "${path}"`);
      return textEncoder.encode(text);
    };
    if (st.source === 'dev-folder' && st.devPath) return (path) => this.env.fs.readBytes(join(st.devPath!, path));
    return (path) => this.repo.readFile(e.manifest.id, st.installedVersion, path);
  }

  private blockReason(e: Entry): string | null {
    const m = e.manifest;
    if (this.safeMode && !(m.kind === 'builtin' && m.core)) return 'Safe mode is on: only core built-in plugins run';
    for (const [dep, range] of Object.entries(m.extensionDependencies)) {
      const d = this.entries.get(dep);
      if (!d) return `Requires plugin "${dep}" which is not installed`;
      if (!satisfies(d.manifest.version, range)) return `Requires "${dep}" ${range} (installed: ${d.manifest.version})`;
      if (d.status === 'disabled' || d.status === 'incompatible' || d.status === 'blocked') return `Requires "${dep}" which is ${d.status}`;
    }
    if (m.kind === 'code') {
      if (!this.allowCode) return 'Code plugins are turned off (Settings ▸ Plugins ▸ Allow code plugins)';
      const consent = this.repo.getState(m.id)?.consent;
      if (!consent || !m.permissions.every((p) => consent.permissions.includes(p))) return 'The requested permissions have not been confirmed';
    }
    return null;
  }

  /** Decides the status of an entry and (when enabled) registers its contributions. Idempotent. */
  private async settle(e: Entry): Promise<void> {
    const id = e.manifest.id;
    await this.teardownContributions(e);
    e.status = 'resolved'; // (re)evaluation starts from scratch; deliberately not a checked transition
    e.reason = undefined;
    const st = this.repo.getState(id);
    if (!isCompatible(e.manifest, this.env.appVersion)) {
      this.setStatus(e, 'incompatible', `Requires Kekenik Code ${e.manifest.engines.kekenik} (this is ${this.env.appVersion})`);
    } else if (!st?.enabled) {
      this.setStatus(e, 'disabled');
    } else {
      const reason = this.blockReason(e);
      if (reason) this.setStatus(e, 'blocked', reason);
      else await this.enableContributions(e);
    }
    this.publish(id);
  }

  private async enableContributions(e: Entry): Promise<void> {
    const id = e.manifest.id;
    const store = new DisposableStore();
    const binder = new CommandBinder(new Set((e.manifest.contributes.commands ?? []).filter((c) => !c.action).map((c) => c.id)));
    e.contributions = store;
    e.binder = binder;
    const problems = await applyContributions({
      manifest: e.manifest, env: this.env, store, binder, readFile: this.readerFor(e),
      activate: async (commandId) => this.activate(id, { type: 'command', id: commandId }),
    });
    for (const p of problems) e.log.error(`contribution failed — ${p}`);
    for (const event of e.manifest.activationEvents) {
      if (event.startsWith('onSetting:')) {
        const key = event.slice('onSetting:'.length);
        store.add(this.env.settings.onDidChange(key, () => void this.activate(id, { type: 'setting', key }).catch(() => undefined)));
      }
    }
    this.setStatus(e, e.manifest.kind === 'declarative' ? 'active' : 'enabled-inactive');
  }

  private async teardownContributions(e: Entry): Promise<void> {
    await this.deactivateEntry(e);
    e.contributions?.dispose();
    e.contributions = null;
    e.binder = null;
  }

  private async teardown(e: Entry): Promise<void> {
    await this.teardownContributions(e);
  }

  private async resettleCodePlugins(): Promise<void> {
    for (const e of this.entries.values()) if (e.manifest.kind === 'code') await this.serial(e.manifest.id, () => this.settle(e));
  }

  /* ------------------------------------------------------------------------------------------ locking */

  private serial<T>(id: string, job: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const run = previous.then(job, job);
    const tail = run.catch(() => undefined);
    this.locks.set(id, tail);
    void tail.then(() => {
      if (this.locks.get(id) === tail) this.locks.delete(id);
    });
    return run;
  }

  private mustGet(id: string): Entry {
    const e = this.entries.get(id);
    if (!e) throw new PluginError('not-found', `Plugin "${id}" is not installed`);
    return e;
  }

  /* ------------------------------------------------------------------------------------- activation */

  /** Activates a plugin (and its dependencies first). Resolves when it is active; rejects with a `PluginError`. */
  activate(id: string, trigger?: ActivationTrigger, chain: readonly string[] = []): Promise<void> {
    const e = this.mustGet(id);
    if (e.status === 'active') return Promise.resolve();
    if (e.activating) return e.activating;
    if (chain.includes(id)) return Promise.reject(new PluginError('dependency', `Dependency cycle: ${[...chain, id].join(' → ')}`));
    if (e.status !== 'enabled-inactive' && e.status !== 'error') {
      return Promise.reject(new PluginError('activation-failed', `Plugin "${id}" cannot be activated while it is ${e.status}${e.reason ? ` (${e.reason})` : ''}`));
    }
    const run = (async () => {
      for (const dep of Object.keys(e.manifest.extensionDependencies)) await this.activate(dep, trigger, [...chain, id]);
      await this.serial(id, () => this.doActivate(e, trigger));
    })();
    e.activating = run.finally(() => {
      e.activating = null;
    });
    e.activating.catch(() => undefined);
    return e.activating;
  }

  private async doActivate(e: Entry, trigger?: ActivationTrigger): Promise<void> {
    if (e.status === 'active') return;
    const id = e.manifest.id;
    // This job may have waited behind a disable, update or uninstall: decide again from the current state.
    if (this.entries.get(id) !== e || (e.status !== 'enabled-inactive' && e.status !== 'error')) {
      throw new PluginError('activation-failed', `Plugin "${id}" cannot be activated while it is ${e.status}`);
    }
    this.setStatus(e, 'activating');
    this.publish(id);
    const active = new DisposableStore();
    e.active = active;
    const startedAt = Date.now();
    try {
      if (e.manifest.kind === 'code') await this.startCode(e, active);
      else await this.startBuiltin(e, active);
      this.setStatus(e, 'active');
      e.activationMs = Date.now() - startedAt;
      e.activatedBy = trigger ? triggerToEvent(trigger) : 'manual';
      e.lastError = undefined;
      e.log.info(`activated${trigger ? ` (${trigger.type})` : ''}`);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      e.lastError = error.message;
      e.log.error(`activation failed: ${error.message}`);
      await this.deactivateEntry(e, true);
      this.setStatus(e, 'error', error.message);
      await this.recordFailure(e, error);
      this.publish(id);
      throw error instanceof PluginError ? error : new PluginError('activation-failed', error.message);
    }
    this.publish(id);
  }

  private baseContext(e: Entry, granted: ReadonlySet<Permission>, owned: DisposableStore, monaco?: unknown) {
    const st = this.repo.getState(e.manifest.id)!;
    e.data ??= new PluginDataStore(this.env.fs, this.repo.dataDir(e.manifest.id));
    const extensionPath = e.builtin ? '' : st.source === 'dev-folder' ? st.devPath ?? '' : this.repo.packageDir(e.manifest.id, st.installedVersion);
    return { manifest: e.manifest, granted, env: this.env, storage: e.data, log: e.log, owned, extensionPath, monaco, binder: e.binder ?? undefined };
  }

  private async startBuiltin(e: Entry, active: DisposableStore): Promise<void> {
    if (!e.builtin) throw new PluginError('activation-failed', 'This plugin has no bundled code');
    const loaded = await withTimeout(e.builtin.load(), ACTIVATION_TIMEOUT_MS, 'loading the plugin module');
    const mod = ('default' in loaded ? loaded.default : loaded) as PluginModule<unknown>;
    if (typeof mod?.activate !== 'function') throw new PluginError('activation-failed', 'The plugin module does not export activate()');
    e.module = mod;
    const monaco = mod.needsMonaco ? await this.env.editor.getMonaco?.() : undefined;
    const ctx = createContext(this.baseContext(e, new Set(PERMISSIONS), active, monaco));
    await withTimeout(Promise.resolve(mod.activate(ctx)), ACTIVATION_TIMEOUT_MS, 'activate()');
  }

  private async startCode(e: Entry, active: DisposableStore): Promise<void> {
    const reason = this.blockReason(e);
    if (reason) throw new PluginError(this.allowCode ? 'consent-required' : 'code-plugins-disabled', reason);
    const consent = this.repo.getState(e.manifest.id)?.consent?.permissions ?? [];
    const granted = new Set(e.manifest.permissions.filter((p) => consent.includes(p)));
    const source = new TextDecoder().decode(await this.readerFor(e)(e.manifest.main!));
    const base = this.baseContext(e, granted, active);
    const ctx = createContext(base);
    const runtime = new WorkerRuntime({
      manifest: e.manifest, ctx, storage: base.storage, granted, env: this.env, log: e.log, source, extensionPath: base.extensionPath,
      activationTimeoutMs: ACTIVATION_TIMEOUT_MS,
      onFault: (error, fatal) => void this.onRuntimeFault(e, error, fatal),
    });
    e.runtime = runtime;
    await runtime.start();
  }

  private async onRuntimeFault(e: Entry, error: Error, fatal: boolean): Promise<void> {
    // A fatal fault during activation is reported by the activation path itself (avoids counting it twice).
    if (fatal && e.status === 'activating') return;
    e.lastError = error.message;
    e.log.error(error.message);
    await this.recordFailure(e, error);
    if (fatal && e.status === 'active') {
      await this.serial(e.manifest.id, async () => {
        await this.deactivateEntry(e, true);
        if (e.status !== 'disabled') this.setStatus(e, 'error', error.message);
        this.publish(e.manifest.id);
      });
    }
  }

  /** 3 failures in 10 minutes ⇒ the plugin is disabled and the user is told how to bring it back. */
  private async recordFailure(e: Entry, error: Error): Promise<void> {
    const id = e.manifest.id;
    const st = this.repo.getState(id);
    if (!st) return;
    const now = Date.now();
    const failures = [...pruneFailures(st.failures, now), now];
    await this.repo.updateState(id, { failures });
    if (!budgetExhausted(failures, now)) return;
    await this.repo.updateState(id, { enabled: false });
    await this.teardownContributions(e);
    this.setStatus(e, 'disabled', `Disabled automatically after repeated failures: ${error.message}`);
    this.env.notify({
      kind: 'error',
      title: `${e.manifest.displayName} was disabled`,
      message: `It failed ${failures.length} times in 10 minutes. Last error: ${error.message}`,
      group: 'general',
      actions: [{ label: 'Re-enable', run: () => void this.enable(id) }],
    });
    this.publish(id);
  }

  private async deactivateEntry(e: Entry, quiet = false): Promise<void> {
    if (!e.active && !e.runtime && !e.module) return;
    if (!quiet && e.status === 'active') this.setStatus(e, 'deactivating');
    try {
      if (e.runtime) await e.runtime.stop(true);
      else if (e.module?.deactivate) await withTimeout(Promise.resolve(e.module.deactivate()), DEACTIVATION_TIMEOUT_MS, 'deactivate()');
    } catch (err) {
      e.log.warn(`deactivate failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      // The host-owned store is the guarantee: even a plugin that never disposes its registrations is cleaned up.
      e.active?.dispose();
      e.active = null;
      e.runtime = null;
      e.module = null;
    }
    if (e.status === 'deactivating') this.setStatus(e, 'enabled-inactive');
  }

  async deactivate(id: string): Promise<void> {
    const e = this.mustGet(id);
    await this.serial(id, () => this.deactivateEntry(e));
    this.publish(id);
  }

  /* ------------------------------------------------------------------------------------------ triggers */

  async trigger(t: ActivationTrigger): Promise<void> {
    if (t.type === 'startup') {
      // Strictly one after the other, in registration order: features rely on it (see `BUILTIN_ORDER`).
      for (const e of [...this.entries.values()]) {
        if (e.status !== 'enabled-inactive' || !manifestListensTo(e.manifest, t)) continue;
        await this.activate(e.manifest.id, t).catch((err) => log.warn(`activation of ${e.manifest.id} failed: ${err instanceof Error ? err.message : String(err)}`));
      }
      return;
    }
    const jobs: Promise<unknown>[] = [];
    for (const e of this.entries.values()) {
      if (e.status !== 'enabled-inactive' || !manifestListensTo(e.manifest, t)) continue;
      jobs.push(this.activate(e.manifest.id, t).catch((err) => log.warn(`activation of ${e.manifest.id} failed: ${err instanceof Error ? err.message : String(err)}`)));
    }
    await Promise.all(jobs);
  }

  private async onDocumentOpened(path: string, languageId: string): Promise<void> {
    const dot = path.lastIndexOf('.');
    await this.trigger({ type: 'language', languageId });
    if (dot > path.lastIndexOf('/')) await this.trigger({ type: 'fileExtension', extension: path.slice(dot) });
  }

  /** The application calls this when a workspace folder is opened/closed. */
  async workspaceChanged(): Promise<void> {
    for (const e of this.entries.values()) {
      for (const event of e.manifest.activationEvents) {
        if (!event.startsWith('onWorkspaceContains:')) continue;
        const glob = event.slice('onWorkspaceContains:'.length);
        if (await this.env.workspace.containsFile(glob).catch(() => false)) await this.trigger({ type: 'workspaceContains', glob });
      }
    }
  }

  /* ----------------------------------------------------------------------------- enable / disable / reload */

  async enable(id: string): Promise<void> {
    const e = this.mustGet(id);
    await this.serial(id, async () => {
      await this.repo.updateState(id, { enabled: true, failures: [] });
      if (e.manifest.needsReload && e.status === 'disabled') e.requiresReload = true;
      await this.settle(e);
    });
    // Outside the per-plugin lock: `activate` takes the same lock.
    await this.activateIfStartup(e);
    for (const other of this.entries.values()) if (id in other.manifest.extensionDependencies && other.status === 'blocked') await this.serial(other.manifest.id, () => this.settle(other));
  }

  /** Returns the dependents that block the operation (nothing is changed) unless `cascade` is set. */
  async disable(id: string, opts: { cascade?: boolean } = {}): Promise<{ disabled: boolean; dependents: string[] }> {
    const e = this.mustGet(id);
    const dependents = this.dependentsOf(id);
    if (dependents.length && !opts.cascade) return { disabled: false, dependents };
    for (const d of dependents) await this.disable(d, { cascade: true });
    await this.serial(id, async () => {
      await this.teardownContributions(e);
      await this.repo.updateState(id, { enabled: false });
      this.setStatus(e, 'disabled');
      if (e.manifest.needsReload) e.requiresReload = true;
    });
    this.publish(id);
    return { disabled: true, dependents };
  }

  async reload(id: string): Promise<void> {
    const e = this.mustGet(id);
    await this.serial(id, async () => {
      // Read first: a broken plugin.json must leave the running version untouched.
      const fresh = e.builtin ? e.manifest : await this.readManifestFromDisk(this.repo.getState(id)!);
      await this.teardownContributions(e);
      e.manifest = fresh;
      await this.settle(e);
    });
    // Outside the per-plugin lock: `activate` takes the same lock.
    await this.activateIfStartup(e);
  }

  /**
   * A plugin that was enabled (or reloaded) while the app is running has missed the startup trigger: `onStartup` / `*`
   * plugins must come alive right away, otherwise the switch in the Plugin Manager would appear to do nothing.
   */
  private async activateIfStartup(e: Entry): Promise<void> {
    if (e.status !== 'enabled-inactive' || !manifestListensTo(e.manifest, { type: 'startup' })) return;
    await this.activate(e.manifest.id, { type: 'startup' }).catch((err) => log.warn(`activation of ${e.manifest.id} failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  private async readManifestFromDisk(st: PluginState): Promise<PluginManifest> {
    const bytes = st.source === 'dev-folder' && st.devPath ? await this.env.fs.readBytes(join(st.devPath, 'plugin.json')) : await this.repo.readFile(st.id, st.installedVersion, 'plugin.json');
    const result = validateManifest(JSON.parse(new TextDecoder().decode(bytes)));
    if (!result.ok || !result.manifest) throw new PluginError('invalid-package', result.errors.map((i) => `${i.path}: ${i.message}`).join('; '));
    return result.manifest;
  }

  /* -------------------------------------------------------------------------------- install / uninstall */

  private checkInstallPolicy(manifest: PluginManifest, consent: readonly Permission[] | undefined): void {
    if (!isCompatible(manifest, this.env.appVersion)) {
      throw new PluginError('incompatible', `"${manifest.displayName}" requires Kekenik Code ${manifest.engines.kekenik} (this is ${this.env.appVersion})`);
    }
    if (manifest.kind !== 'code') return;
    if (!this.allowCode) throw new PluginError('code-plugins-disabled', 'Code plugins are turned off. Enable "plugins.allowCodePlugins" first.');
    if (!manifest.permissions.every((p) => consent?.includes(p))) throw new PluginError('consent-required', 'The user must confirm every permission the plugin requests.');
  }

  /** Installs from `.kplugin` bytes. No network here — downloading is the marketplace's job. */
  async install(bytes: Uint8Array, opts: InstallOptions = {}): Promise<PluginRecord> {
    let contents;
    try {
      contents = await readKPlugin(bytes);
    } catch (e) {
      if (e instanceof PackageError) throw new PluginError('invalid-package', e.message);
      throw e;
    }
    const { manifest, files } = contents;
    this.checkInstallPolicy(manifest, opts.consent);
    const id = manifest.id;
    if (this.entries.get(id)?.builtin) throw new PluginError('builtin-protected', `"${id}" is a built-in plugin`);
    await this.serial(id, async () => {
      const old = this.entries.get(id);
      if (old) {
        old.stopWatching?.();
        await this.teardownContributions(old);
      }
      const consent = manifest.kind === 'code' ? { permissions: [...(opts.consent ?? [])], grantedAt: Date.now() } : undefined;
      try {
        await this.repo.install(manifest, files, { source: opts.source ?? 'file', enable: opts.enable, consent });
      } catch (e) {
        // Nothing was committed: bring the previously installed version back to life.
        if (old) await this.settle(old);
        throw e;
      }
      const entry = this.newEntry(manifest);
      if (old) entry.requiresReload = old.requiresReload;
      this.entries.set(id, entry);
      await this.settle(entry);
    });
    this.publish(id, 'added');
    // Installed or updated while running: an `onStartup` plugin must not wait for the next launch.
    await this.activateIfStartup(this.mustGet(id));
    return this.get(id)!;
  }

  /** Developer mode: load an unpacked folder, watch it and hot-reload on change. */
  async installFromFolder(path: string, opts: { watch?: boolean } = {}): Promise<PluginRecord> {
    const id = await this.loadDevFolder(path, opts.watch ?? true);
    await this.serial(id, () => this.settle(this.mustGet(id)));
    this.publish(id, 'added');
    return this.get(id)!;
  }

  private async loadDevFolder(path: string, watch: boolean): Promise<string> {
    const { manifest } = await loadFolder(this.env.fs, path);
    this.checkInstallPolicy(manifest, manifest.permissions); // developers confirm by running the command; code plugins still need the global switch
    const id = manifest.id;
    if (this.entries.get(id)?.builtin) throw new PluginError('builtin-protected', `"${id}" is a built-in plugin`);
    const old = this.entries.get(id);
    if (old) {
      old.stopWatching?.();
      await this.teardownContributions(old);
    }
    const previous = this.repo.getState(id);
    await this.repo.upsertVirtual({
      id, enabled: previous?.enabled ?? true, installedVersion: manifest.version, source: 'dev-folder', installedAt: Date.now(), pinned: false,
      failures: [], devPath: path, consent: manifest.kind === 'code' ? { permissions: [...manifest.permissions], grantedAt: Date.now() } : undefined,
    });
    const entry = this.newEntry(manifest);
    this.entries.set(id, entry);
    if (watch) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const unwatch = await this.env.fs.watch(path, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void this.reload(id).catch((e) => entry.log.error(`hot reload failed: ${e instanceof Error ? e.message : String(e)}`)), 300);
      }, { ignore: ['node_modules', '.git'] });
      entry.stopWatching = () => {
        clearTimeout(timer);
        unwatch();
      };
    }
    return id;
  }

  async uninstall(id: string, opts: { keepData?: boolean; cascade?: boolean } = {}): Promise<void> {
    const e = this.mustGet(id);
    if (e.builtin) throw new PluginError('builtin-protected', `"${id}" is built in and can only be disabled`);
    const dependents = this.dependentsOf(id);
    if (dependents.length && !opts.cascade) throw new PluginError('has-dependents', `Required by: ${dependents.join(', ')}`);
    for (const d of dependents) await this.disable(d, { cascade: true });
    await this.serial(id, async () => {
      e.stopWatching?.();
      await this.teardownContributions(e);
      try {
        await this.repo.uninstall(id, { keepData: opts.keepData });
      } catch (err) {
        await this.settle(e);
        throw err;
      }
      this.entries.delete(id);
    });
    this.logs.delete(id);
    this.publish(id, 'removed');
  }

  /** Switches back to the previous version (kept for exactly this purpose). */
  async rollback(id: string): Promise<void> {
    const e = this.mustGet(id);
    await this.serial(id, async () => {
      await this.teardownContributions(e);
      try {
        await this.repo.rollback(id);
        e.manifest = await this.readManifestFromDisk(this.repo.getState(id)!);
      } finally {
        await this.settle(e);
      }
    });
    await this.activateIfStartup(e);
  }

  async setPinned(id: string, pinned: boolean): Promise<void> {
    this.mustGet(id);
    await this.repo.updateState(id, { pinned });
    this.publish(id);
  }
}

let instance: PluginHost | null = null;

export function initPluginHost(env: HostEnv): PluginHost {
  instance ??= new PluginHost(env);
  return instance;
}

export function pluginHost(): PluginHost {
  if (!instance) throw new Error('The plugin host has not been initialised');
  return instance;
}

/** Test helper. */
export function resetPluginHostForTests(): void {
  instance?.dispose();
  instance = null;
}
