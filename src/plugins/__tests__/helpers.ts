import vm from 'node:vm';
import { Emitter } from '@/core/events';
import { registerLanguage as registerRealLanguage } from '@/features/editor/languages/languageRegistry';
import { MemoryFs } from '@/platform/web/memoryFs';
import type { DiagnosticCollection, Disposable } from './../api/types';
import type { HostDocument, HostEnv, ProviderImpl, ProviderOptions, StatusBarHandle, WorkerHandle } from '../host/env';
import { writeKPlugin } from '../packaging/kplugin';
import { PLUGIN_KINDS } from '../packaging/manifestTypes';

void PLUGIN_KINDS;

export const APP_VERSION = '0.0.20';
export const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#3370e6"/></svg>';

export function baseManifest(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1,
    id: 'acme.demo',
    displayName: 'Demo',
    version: '1.0.0',
    publisher: 'Acme',
    description: 'A demo plugin',
    kind: 'declarative',
    engines: { kekenik: '^0.0.20', api: 1 },
    icon: 'icon.svg',
    readme: 'README.md',
    contributes: { languages: [{ id: 'xyz', label: 'XYZ', extensions: ['.xyz'] }] },
    ...over,
  };
}

/** Builds a `.kplugin` in memory. `files` entries override/extend the defaults (null removes one). */
export function buildPackage(manifest: Record<string, unknown> = baseManifest(), files: Record<string, string | Uint8Array | null> = {}): Uint8Array {
  const all: Record<string, Uint8Array | string> = { 'plugin.json': JSON.stringify(manifest), 'icon.svg': ICON_SVG, 'README.md': '# Demo\n' };
  for (const [k, v] of Object.entries(files)) {
    if (v === null) delete all[k];
    else all[k] = v;
  }
  return writeKPlugin(all);
}

export interface Live {
  actions: Map<string, { title: string; run(args?: unknown): unknown }>;
  providers: Set<string>;
  languages: Set<string>;
  grammars: Set<string>;
  configs: Set<string>;
  snippets: Set<string>;
  settingDefs: Set<string>;
  statusItems: Map<string, { text: string; visible: boolean }>;
  diagnostics: Set<string>;
  keybindings: Set<string>;
  icons: number;
  legend: Set<string>;
}

/** A fully in-memory `HostEnv`; `live` counts what is currently registered so tests can prove nothing leaks. */
export class FakeEnv implements HostEnv {
  appVersion = APP_VERSION;
  fs = new MemoryFs();
  settingValues = new Map<string, unknown>();
  settingEmitters = new Map<string, Emitter<unknown>>();
  notifications: Parameters<HostEnv['notify']>[0][] = [];
  live: Live = {
    actions: new Map(), providers: new Set(), languages: new Set(), grammars: new Set(), configs: new Set(), snippets: new Set(),
    settingDefs: new Set(), statusItems: new Map(), diagnostics: new Set(), keybindings: new Set(), icons: 0, legend: new Set(),
  };
  docs: HostDocument[] = [];
  activeDoc: HostDocument | undefined;
  openEmitter = new Emitter<HostDocument>();
  changeEmitter = new Emitter<HostDocument>();
  closeEmitter = new Emitter<HostDocument>();
  activeEmitter = new Emitter<HostDocument | undefined>();
  root: string | null = 'C:/ws';
  trusted = true;
  files = new Map<string, string>();
  providerImpls = new Map<string, { kind: string; selector: unknown; impl: ProviderImpl; options: ProviderOptions }>();
  idleJobs: (() => void)[] = [];
  nextId = 0;

  async pluginsRoot(): Promise<string> {
    return 'C:/data/plugins';
  }

  settings: HostEnv['settings'] = {
    get: (key) => this.settingValues.get(key),
    onDidChange: (key, listener) => {
      let e = this.settingEmitters.get(key);
      if (!e) this.settingEmitters.set(key, (e = new Emitter<unknown>()));
      return { dispose: e.event(listener) };
    },
    registerDefinitions: (_id, defs) => {
      for (const d of defs) {
        this.live.settingDefs.add(d.key);
        if (!this.settingValues.has(d.key)) this.settingValues.set(d.key, d.default);
      }
      return { dispose: () => defs.forEach((d) => this.live.settingDefs.delete(d.key)) };
    },
  };

  setSetting(key: string, value: unknown): void {
    this.settingValues.set(key, value);
    this.settingEmitters.get(key)?.fire(value);
  }

  notify: HostEnv['notify'] = (n) => void this.notifications.push(n);

  actions: HostEnv['actions'] = {
    register: (spec) => {
      this.live.actions.set(spec.id, spec);
      return { dispose: () => void (this.live.actions.get(spec.id) === spec && this.live.actions.delete(spec.id)) };
    },
    execute: async (id, args) => {
      const a = this.live.actions.get(id);
      if (!a) return false;
      await a.run(args);
      return true;
    },
    has: (id) => this.live.actions.has(id),
  };

  keybindings: HostEnv['keybindings'] = {
    register: (b) => {
      const key = `${b.command}:${b.key}`;
      this.live.keybindings.add(key);
      return { dispose: () => void this.live.keybindings.delete(key) };
    },
  };

  statusBar: HostEnv['statusBar'] = {
    create: (spec): StatusBarHandle => {
      const state = { text: '', visible: false };
      this.live.statusItems.set(spec.id, state);
      return {
        update: (p) => void (state.text = p.text),
        setVisible: (v) => void (state.visible = v),
        dispose: () => void this.live.statusItems.delete(spec.id),
      };
    },
  };

  documents: HostEnv['documents'] = {
    list: () => this.docs,
    get: (uri) => this.docs.find((d) => d.uri === uri),
    active: () => this.activeDoc,
    onDidOpen: (l) => ({ dispose: this.openEmitter.event(l) }),
    onDidChange: (l) => ({ dispose: this.changeEmitter.event(l) }),
    onDidClose: (l) => ({ dispose: this.closeEmitter.event(l) }),
    onDidChangeActive: (l) => ({ dispose: this.activeEmitter.event(l) }),
  };

  workspace: HostEnv['workspace'] = {
    rootPath: () => this.root,
    isTrusted: () => this.trusted,
    readFile: async (path) => {
      const f = this.files.get(path);
      if (f === undefined) throw new Error(`ENOENT ${path}`);
      return f;
    },
    containsFile: async (glob) => [...this.files.keys()].some((f) => f.endsWith(glob.replace('**/', '').replace('*', ''))),
  };

  private track(set: Set<string>, key: string): Disposable {
    set.add(key);
    return { dispose: () => void set.delete(key) };
  }

  editor: HostEnv['editor'] = {
    registerLanguage: (l, id) => {
      // Routed into the REAL registry so tests can prove detection follows enable/disable.
      const real = registerRealLanguage({ ...l, pluginId: id });
      const tracked = this.track(this.live.languages, `${id}:${l.id}`);
      return { dispose: () => (tracked.dispose(), real.dispose()) };
    },
    setGrammar: (lang, _g, id) => this.track(this.live.grammars, `${id}:${lang}`),
    setLanguageConfiguration: (lang, _c, id) => this.track(this.live.configs, `${id}:${lang}`),
    addSnippets: (lang, _s, id) => this.track(this.live.snippets, `${id}:${lang}`),
    registerProvider: (kind, selector, impl, id, options) => {
      const key = `${id}:${kind}:${this.nextId++}`;
      this.providerImpls.set(key, { kind, selector, impl, options });
      const d = this.track(this.live.providers, key);
      return { dispose: () => (d.dispose(), void this.providerImpls.delete(key)) };
    },
    createDiagnosticCollection: (name, id): DiagnosticCollection => {
      const key = `${id}:${name}`;
      this.live.diagnostics.add(key);
      return { name, set() {}, delete() {}, clear() {}, dispose: () => void this.live.diagnostics.delete(key) };
    },
    extendSemanticLegend: (c) => {
      c.types.forEach((t) => this.live.legend.add(t.id));
      return { dispose() {} };
    },
    registerFileIcons: (icons) => {
      this.live.icons += icons.length;
      return { dispose: () => void (this.live.icons -= icons.length) };
    },
  };

  workers: WorkerHandle[] = [];
  createWorker(source: string): WorkerHandle {
    const w = createVmWorker(source);
    this.workers.push(w);
    return w;
  }

  idle(job: () => void): void {
    this.idleJobs.push(job);
  }

  runIdle(): void {
    for (const j of this.idleJobs.splice(0)) j();
  }

  doc(path: string, languageId: string, text = '', version = 1): HostDocument {
    return { uri: `file:///${path}`, path, languageId, version, text: () => text };
  }

  get liveCount(): number {
    const l = this.live;
    return l.actions.size + l.providers.size + l.languages.size + l.grammars.size + l.configs.size + l.snippets.size + l.settingDefs.size + l.statusItems.size + l.diagnostics.size + l.keybindings.size + l.icons;
  }
}

/**
 * A Worker stand-in that executes the REAL sandbox source (prelude + plugin) in a `node:vm` context, with the
 * same message plumbing the browser would give it. `extraGlobals` lets a test pretend `fetch` exists.
 */
export function createVmWorker(source: string, extraGlobals: Record<string, unknown> = {}): WorkerHandle & { sandbox: Record<string, unknown> } {
  const sandbox: Record<string, unknown> = { setTimeout, clearTimeout, ...extraGlobals };
  sandbox.self = sandbox;
  let toHost: ((m: unknown) => void) | null = null;
  let errorListener: ((m: string) => void) | null = null;
  let terminated = false;
  sandbox.postMessage = (m: unknown) => {
    const copy = structuredClone(m);
    queueMicrotask(() => !terminated && toHost?.(copy));
  };
  vm.createContext(sandbox);
  let startError: string | null = null;
  try {
    vm.runInContext(source, sandbox, { filename: 'plugin-worker.js' });
  } catch (e) {
    startError = e instanceof Error ? e.message : String(e);
  }
  return {
    sandbox,
    transport: {
      send: (m) => {
        const copy = structuredClone(m);
        queueMicrotask(() => {
          if (!terminated) (sandbox.onmessage as ((e: { data: unknown }) => void) | undefined)?.({ data: copy });
        });
      },
      onMessage: (l) => void (toHost = l),
    },
    terminate: () => void (terminated = true),
    onError: (cb) => {
      errorListener = cb;
      if (startError) queueMicrotask(() => errorListener?.(startError!));
    },
  };
}

export const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
