import type { BuiltinPlugin } from '../host/types';

/**
 * Static catalog of built-in (Tier A) plugins. The manifest, icon and README of every plugin are bundled and available
 * synchronously (so the Plugin Manager lists them without loading any plugin code); the code itself sits behind a
 * dynamic `import()` that only runs when the host activates the plugin.
 *
 * Each plugin is a folder `./<name>/{plugin.json,icon.svg,README.md,index.ts}`. Adding a folder is not enough: list it
 * in `BUILTIN_ORDER`, which is also the ACTIVATION ORDER at startup (it mirrors the old import order of
 * `app/bootstrap.ts`, e.g. `scratch` must come after the Search feature it extends).
 */
export const BUILTIN_ORDER: readonly string[] = [
  'spell',
  'postfix',
  'mvvm',
  'bindingerrors',
  'hotreload',
  'history',
  'cleanup',
  'resx',
  'publish',
  'editorconfig',
  'assets',
  'dependencies',
  'decompile',
  'generated',
  'ef',
  'performance',
  'profiler',
  'externaltools',
  'scratch',
  // Not a migrated feature: activates only when a shader is opened.
  'glsl',
];

const manifests = import.meta.glob('./*/plugin.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const icons = import.meta.glob('./*/icon.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const readmes = import.meta.glob('./*/README.md', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const modules = import.meta.glob('./*/index.ts') as Record<string, BuiltinPlugin['load']>;

function describeBuiltin(name: string): BuiltinPlugin {
  const key = (file: string): string => `./${name}/${file}`;
  const load = modules[key('index.ts')];
  if (!(key('plugin.json') in manifests) || !load) throw new Error(`built-in plugin folder "${name}" is incomplete`);
  return {
    manifest: manifests[key('plugin.json')],
    load,
    assets: { icon: icons[key('icon.svg')], readme: readmes[key('README.md')] },
  };
}

export const BUILTIN_PLUGINS: readonly BuiltinPlugin[] = BUILTIN_ORDER.map(describeBuiltin);
