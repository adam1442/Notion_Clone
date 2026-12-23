import { executeAction, getAction, registerAction } from '@/actions/registry';
import { toDisposable } from '@/core/disposable';
import { APP_VERSION } from '@/app/version';
import { getSetting, onDidChange } from '@/features/settings/api';
import { registerSettings, unregisterSettings } from '@/features/settings/registry';
import type { SettingDefinition, SettingType } from '@/features/settings/types';
import { docEvents, getDoc, listDocs, type Doc } from '@/features/editor/service/documents';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { registerLanguage as registerLanguageInRegistry } from '@/features/editor/languages/languageRegistry';
import { useGroups } from '@/features/editor/service/groupsStore';
import { isTrusted } from '@/features/trust/trustCore';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Emitter } from '@/core/events';
import { basename, join } from '@/platform/path';
import { matchesGlob } from '@/platform/glob';
import type { Disposable, Platform } from '@/platform/types';
import { registerFileIcons } from '../fileIcons';
import type { HostDocument, HostEnv, PluginSettingDefinition } from '../host/env';
import * as bridge from './monacoBridge';
import { createStatusBarItem } from './statusItems';

const capitalise = (s: string): string => (s.length <= 1 ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1).toLowerCase());
/** `ctrl+shift+k` → `Ctrl+Shift+K` (the keymap's notation); chords stay space separated. */
export const toKeymapNotation = (key: string): string => key.split(' ').map((chord) => chord.split('+').map(capitalise).join('+')).join(' ');

const SETTING_TYPES: Record<PluginSettingDefinition['type'], SettingType> = { boolean: 'boolean', number: 'number', string: 'string', enum: 'enum', array: 'string[]' };

function toHostDocument(doc: Doc): HostDocument {
  return {
    uri: doc.model.uri.toString(),
    path: doc.path,
    languageId: doc.model.getLanguageId(),
    version: doc.model.getVersionId(),
    text: () => doc.model.getValue(),
  };
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'bin', 'obj', '.vs']);

/** Binds the plugin host to the real application registries. Everything heavy is behind lazy imports/`whenMonaco`. */
export function createAppEnv(platform: Platform): HostEnv {
  const opened = new Emitter<HostDocument>();
  const changed = new Emitter<HostDocument>();
  const closed = new Emitter<HostDocument>();
  const activeChanged = new Emitter<HostDocument | undefined>();
  const knownUris = new Map<string, HostDocument>();
  docEvents.opened.event((d) => {
    const h = toHostDocument(d);
    knownUris.set(d.key, h);
    opened.fire(h);
  });
  docEvents.contentChanged.event((d) => {
    const h = toHostDocument(d);
    knownUris.set(d.key, h);
    changed.fire(h);
  });
  docEvents.disposed.event((key) => {
    const h = knownUris.get(key);
    knownUris.delete(key);
    if (h) closed.fire(h);
  });
  const activeDoc = (): HostDocument | undefined => {
    const g = useGroups.getState();
    const path = g.groups[g.focused]?.active;
    const doc = path ? getDoc(path) : undefined;
    return doc ? toHostDocument(doc) : undefined;
  };
  useGroups.subscribe((s, prev) => {
    if (s.groups[s.focused]?.active !== prev.groups[prev.focused]?.active || s.focused !== prev.focused) activeChanged.fire(activeDoc());
  });
  const sub = <T,>(e: Emitter<T>) => (l: (v: T) => void): Disposable => ({ dispose: e.event(l) });

  return {
    appVersion: APP_VERSION,
    fs: platform.fs,
    pluginsRoot: async () => join((await platform.system.info()).appDataDir, 'plugins'),

    settings: {
      get: (key) => getSetting(key),
      onDidChange: (key, listener) => ({ dispose: onDidChange(key, (v) => listener(v)) }),
      registerDefinitions(pluginId, defs) {
        const converted: SettingDefinition[] = defs.map((d) => ({
          key: d.key,
          type: SETTING_TYPES[d.type],
          default: d.default,
          title: d.title ?? d.key.slice(`plugin.${pluginId}.`.length),
          description: d.description,
          category: ['Tools', 'Plugins', pluginId],
          scope: d.scope ?? 'app',
          enum: d.enum,
          min: d.minimum,
          max: d.maximum,
        }));
        registerSettings(converted);
        return toDisposable(() => unregisterSettings(converted.map((c) => c.key)));
      },
    },

    notify: (n) => void notify({ kind: n.kind, title: n.title, message: n.message, actions: n.actions, group: n.group }),

    actions: {
      register: (spec) => registerAction({ id: spec.id, title: spec.title, category: spec.category ?? 'Plugins', run: (_ctx, args) => void spec.run(args) as void | Promise<void> }),
      execute: (id, args) => executeAction(id, args, 'api'),
      has: (id) => getAction(id) !== undefined,
    },

    keybindings: {
      register(binding) {
        const action = getAction(binding.command);
        if (!action) throw new Error(`keybinding refers to the unknown command "${binding.command}"`);
        const key = toKeymapNotation(binding.key);
        const patched = { ...action, defaultKeys: [...(action.defaultKeys ?? []), key], when: binding.when ?? action.when };
        const registration = registerAction(patched);
        return toDisposable(() => {
          registration.dispose();
          if (getAction(binding.command) === undefined) registerAction(action); // restore the unpatched action
        });
      },
    },

    statusBar: { create: createStatusBarItem },

    documents: {
      list: () => listDocs().map(toHostDocument),
      get: (uri) => listDocs().map(toHostDocument).find((d) => d.uri === uri),
      active: activeDoc,
      onDidOpen: sub(opened),
      onDidChange: sub(changed),
      onDidClose: sub(closed),
      onDidChangeActive: sub(activeChanged),
    },

    workspace: {
      rootPath: () => useWorkspace.getState().root ?? null,
      isTrusted: () => isTrusted(),
      readFile: async (path) => new TextDecoder().decode(await platform.fs.readBytes(path)),
      async containsFile(glob) {
        const root = useWorkspace.getState().root;
        if (!root) return false;
        let budget = 3000;
        const walk = async (dir: string, rel: string, depth: number): Promise<boolean> => {
          for (const e of await platform.fs.readDir(dir)) {
            if (--budget < 0) return false;
            const r = rel ? `${rel}/${e.name}` : e.name;
            if (e.kind === 'file' && (matchesGlob(r, glob) || (!glob.includes('/') && matchesGlob(basename(r), glob)))) return true;
            if (e.kind === 'dir' && depth < 4 && !SKIP_DIRS.has(e.name) && (await walk(e.path, r, depth + 1))) return true;
          }
          return false;
        };
        return walk(root, '', 0);
      },
    },

    editor: {
      registerLanguage(language, pluginId) {
        const a = registerLanguageInRegistry({ ...language, pluginId });
        const b = bridge.ensureLanguageRegistered(language);
        return toDisposable(() => {
          a.dispose();
          b.dispose();
        });
      },
      setGrammar: (languageId, grammar) => bridge.setGrammar(languageId, grammar),
      setLanguageConfiguration: (languageId, configuration) => bridge.setLanguageConfiguration(languageId, configuration),
      addSnippets: (languageId, snippets) => bridge.addSnippets(languageId, snippets),
      registerProvider: (kind, selector, impl, _pluginId, options) => bridge.registerProvider(kind, selector, impl, options),
      createDiagnosticCollection: (name) => bridge.createDiagnosticCollection(name),
      extendSemanticLegend: (contribution) => bridge.extendLegend(contribution.types.map((t) => t.id)),
      registerFileIcons: (icons, pluginId) => registerFileIcons(pluginId, icons),
      getMonaco: () => loadMonaco(),
    },

    createWorker(source) {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const worker = new Worker(url);
      let listener: ((m: unknown) => void) | null = null;
      worker.onmessage = (e) => listener?.(e.data);
      return {
        transport: { send: (m) => worker.postMessage(m), onMessage: (l) => void (listener = l) },
        terminate: () => {
          worker.terminate();
          URL.revokeObjectURL(url);
        },
        onError: (cb) => {
          worker.onerror = (e) => {
            e.preventDefault();
            cb(e.message || 'unknown script error');
          };
        },
      };
    },

    idle: (job) => {
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) w.requestIdleCallback(job, { timeout: 2000 });
      else setTimeout(job, 200);
    },
  };
}

