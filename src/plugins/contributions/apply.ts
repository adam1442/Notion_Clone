import type { DisposableStore } from '@/core/disposable';
import { toDisposable } from '@/core/disposable';
import type { Disposable } from '../api/types';
import type { HostEnv, PluginSettingDefinition } from '../host/env';
import { decodeUtf8 } from '../packaging/contents';
import type { PluginManifest } from '../packaging/manifestTypes';

/** Handlers of commands that the manifest declared; the code of Tier A/C plugs in here when it activates. */
export class CommandBinder {
  private readonly handlers = new Map<string, (...args: unknown[]) => unknown>();

  constructor(private readonly declared: ReadonlySet<string>) {}

  has(id: string): boolean {
    return this.declared.has(id);
  }

  bind(id: string, fn: (...args: unknown[]) => unknown): Disposable {
    this.handlers.set(id, fn);
    return toDisposable(() => {
      if (this.handlers.get(id) === fn) this.handlers.delete(id);
    });
  }

  get(id: string): ((...args: unknown[]) => unknown) | undefined {
    return this.handlers.get(id);
  }
}

export interface ApplyArgs {
  manifest: PluginManifest;
  env: HostEnv;
  /** Disposed when the plugin is disabled/uninstalled (NOT on deactivate — contributions outlive activation). */
  store: DisposableStore;
  readFile(path: string): Promise<Uint8Array>;
  binder: CommandBinder;
  /** Activates the owning plugin (for declared commands invoked before activation). */
  activate(commandId: string): Promise<void>;
}

async function readJson(args: ApplyArgs, path: string): Promise<unknown> {
  const text = decodeUtf8(await args.readFile(path));
  if (text === null) throw new Error(`${path} is not UTF-8`);
  return JSON.parse(text);
}

/**
 * Registers every contribution point of a manifest into the application registries (through `HostEnv`).
 * Each step is isolated: a broken grammar must not stop the commands from being registered. Returns the problems.
 */
export async function applyContributions(args: ApplyArgs): Promise<string[]> {
  const { manifest, env, store } = args;
  const c = manifest.contributes;
  const id = manifest.id;
  const problems: string[] = [];
  const step = async (name: string, job: () => void | Promise<void>): Promise<void> => {
    try {
      await job();
    } catch (e) {
      problems.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  for (const language of c.languages ?? []) await step(`language ${language.id}`, () => void store.add(env.editor.registerLanguage(language, id)));
  for (const g of c.grammars ?? []) await step(`grammar ${g.path}`, async () => void store.add(env.editor.setGrammar(g.language, await readJson(args, g.path), id)));
  for (const lc of c.languageConfigurations ?? []) await step(`configuration ${lc.path}`, async () => void store.add(env.editor.setLanguageConfiguration(lc.language, await readJson(args, lc.path), id)));
  for (const s of c.snippets ?? []) await step(`snippets ${s.path}`, async () => void store.add(env.editor.addSnippets(s.language, await readJson(args, s.path), id)));

  for (const cmd of c.commands ?? []) {
    await step(`command ${cmd.id}`, () => {
      store.add(
        env.actions.register({
          id: cmd.id,
          title: cmd.title,
          category: cmd.category ?? manifest.displayName,
          run: async (a) => {
            if (cmd.action) {
              // Tier B alias of an existing host action.
              if (!env.actions.has(cmd.action)) throw new Error(`The action "${cmd.action}" does not exist in this version of Kekenik Code`);
              await env.actions.execute(cmd.action, a);
              return;
            }
            let handler = args.binder.get(cmd.id);
            if (!handler) {
              await args.activate(cmd.id);
              handler = args.binder.get(cmd.id);
            }
            if (!handler) throw new Error(`The plugin did not register a handler for "${cmd.id}"`);
            await handler(a);
          },
        }),
      );
    });
  }
  for (const k of c.keybindings ?? []) await step(`keybinding ${k.key}`, () => void store.add(env.keybindings.register(k)));

  if (c.configuration) {
    await step('configuration', () => {
      const defs: PluginSettingDefinition[] = Object.entries(c.configuration!.properties).map(([key, prop]) => ({ ...prop, key: `plugin.${id}.${key}` }));
      store.add(env.settings.registerDefinitions(id, defs));
    });
  }
  if (c.semanticTokenTypes?.length || c.semanticTokenScopes?.length) {
    await step('semantic tokens', () => void store.add(env.editor.extendSemanticLegend({ types: c.semanticTokenTypes ?? [], scopes: c.semanticTokenScopes ?? [] }, id)));
  }
  for (const item of c.statusBarItems ?? []) {
    await step(`status bar item ${item.id}`, () => {
      const handle = env.statusBar.create({ id: `${id}.${item.id}`, alignment: item.alignment ?? 'left', priority: item.priority ?? 0, language: item.language });
      handle.update({ text: item.text, tooltip: item.tooltip, command: item.command });
      handle.setVisible(true);
      store.add(handle);
    });
  }
  if (c.fileIcons?.length) await step('file icons', () => void store.add(env.editor.registerFileIcons(c.fileIcons ?? [], id)));
  return problems;
}
