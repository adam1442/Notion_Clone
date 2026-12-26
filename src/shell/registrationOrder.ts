/**
 * Canonical display order of the built-in tool windows and status-bar widgets.
 *
 * Before the plugin migration the order was an accident of `import` order in `app/bootstrap.ts`. Built-in plugins
 * are activated after the core features, and can be disabled / re-enabled at runtime, so the order is now data:
 * it must not depend on WHEN a feature registers. Ids that are not listed (third-party plugins) keep their
 * registration order after the listed ones. `tests/registries.golden.test.ts` guards this list.
 */
export const TOOL_WINDOW_ORDER: readonly string[] = [
  'explorer',
  'git-commit',
  'git-log',
  'terminal',
  'run',
  'build',
  'debug',
  'problems',
  'nuget',
  'find',
  'usages',
  'todo',
  'structure',
  'bookmarks',
  'bindingErrors',
  'notifications',
  'xamlPreview',
  'wpfResources',
  'tests',
  'services',
  'project-properties',
  'publish',
  'assets',
  'dependencies',
  'entityFramework',
  'performance',
  'profiler',
  'scratchConsole',
];

/** Tie-break for status-bar widgets with the same `priority` (the registry sorts by priority first). */
export const STATUS_WIDGET_ORDER: readonly string[] = [
  'kk.chord',
  'trust',
  'lsp',
  'power-save',
  'diagnostics.highlightLevel',
  'git',
  'caret',
  'persian',
  'debug.status',
  'build-status',
  'eol',
  'plugins.attention',
  'problem-counts',
  'encoding',
  'tests',
  'xaml.project',
  'xaml',
  'language',
  'xaml.x3',
  'xaml.codebehind',
  'indent',
  'bindingErrors',
  'readonly',
  'hotReload',
  'memory',
];

/** Position of `id` in `order`; unknown ids sort after all known ones (Array.prototype.sort is stable). */
export function rankIn(order: readonly string[], id: string): number {
  const i = order.indexOf(id);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}
