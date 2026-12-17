import type { SettingDefinition } from '@/features/settings/types';
const category = ['Build, Execution, Deployment', 'Debugger'];
type Extra = Partial<SettingDefinition>;
const setting = (group: string, key: string, title: string, type: SettingDefinition['type'], value: unknown, description: string, extra: Extra = {}): SettingDefinition =>
  ({ key: `debug.${key}`, title, type, default: value, description, category, scope: 'app', group, ...extra });

export const DEBUG_SETTINGS: SettingDefinition[] = [
  // General
  setting('General', 'netcoredbgPath', 'netcoredbg path', 'path', '', 'Path to the MIT-licensed netcoredbg executable (edited with Browse/Test above).', { visibleWhen: () => false }),
  setting('General', 'buildBeforeDebug', 'Build before debugging', 'boolean', true, 'Build the project (Debug configuration) before starting.'),
  setting('General', 'stopAtEntry', 'Stop at entry', 'boolean', false, 'Pause at program entry.'),
  setting('General', 'openToolWindowOnStart', 'Open Debug window on start', 'boolean', true, 'Show the Debug tool window when a session starts.'),
  setting('General', 'focusEditorOnBreak', 'Focus editor on breakpoint', 'boolean', true, 'Open and reveal the stopped location in the editor.'),
  setting('General', 'confirmStop', 'Confirm on stop', 'boolean', true, 'Ask before stopping a running session.'),
  setting('General', 'autoOpenBrowser', 'Open browser automatically for web apps', 'boolean', false, 'Open the “Now listening on” URL.'),
  setting('General', 'showToolbar', 'Floating debug toolbar', 'boolean', true, 'Show a compact resume / step / stop strip over the editor while debugging.'),
  // Stepping
  setting('Stepping', 'justMyCode', 'Just My Code', 'boolean', true, 'Skip code you did not write. Applied at session start.', { restartRequired: true }),
  setting('Stepping', 'stepFiltering', 'Step over properties and operators', 'boolean', true, 'netcoredbg step filtering: steps over property getters and operators instead of into them. Applied at session start.', { restartRequired: true }),
  // Display
  setting('Display', 'numberFormat', 'Numeric format', 'enum', 'decimal', 'netcoredbg ignores DAP value formatting, so integers are converted for display in the editor UI only (copy keeps the adapter text); adapters that support formatting do it natively.', { enum: ['decimal', 'hex'], enumLabels: { decimal: 'Decimal', hex: 'Hexadecimal' } }),
  setting('Display', 'valueMaxLength', 'Value truncation length', 'number', 200, 'Longer values are cut in trees (the full text stays in tooltips and Copy Value).', { min: 20, max: 5000, step: 10, unit: 'chars' }),
  setting('Display', 'showTypes', 'Show types', 'boolean', true, 'Show the type next to values.'),
  setting('Display', 'hoverEvaluate', 'Show hover data tips', 'boolean', true, 'Evaluate the expression under the mouse while paused. In Power Save Mode hold Ctrl.'),
  setting('Display', 'inlineValues', 'Inline values in editor', 'boolean', true, 'Show local variable values at line ends while paused (off in Power Save Mode).'),
  // Console
  setting('Console', 'console', 'Debuggee console', 'enum', 'internalConsole', 'The integrated terminal option is not supported yet (a warning is shown).', { enum: ['internalConsole', 'integratedTerminal'], enumLabels: { internalConsole: 'Internal console (Output tab)', integratedTerminal: 'Integrated terminal (not supported yet)' } }),
  setting('Console', 'consoleBufferLines', 'Console buffer', 'number', 5000, 'Approximate number of output lines kept in memory.', { min: 500, max: 100000, step: 500, unit: 'lines' }),
  // Exceptions
  setting('Exceptions', 'defaultExceptionFilters', 'Default exception filters', 'string[]', [], 'Filter ids enabled at session start until you configure exceptions in the Breakpoints window, e.g. all, user-unhandled (see the adapter’s list there).'),
  // Advanced
  setting('Advanced', 'logDapTraffic', 'Log DAP traffic', 'boolean', false, 'Protocol traces can contain sensitive data (kept in a bounded buffer, shown in the “DAP trace” tab).'),
  setting('Advanced', 'adapterArgs', 'Extra adapter arguments', 'string[]', [], 'Appended after --interpreter=vscode. One argument per line.', { restartRequired: true }),
  setting('Advanced', 'launchEnv', 'Extra launch environment', 'string[]', [], 'KEY=VALUE, one per line; merged into the debuggee environment.', { restartRequired: true }),
  setting('Advanced', 'requestTimeoutMs', 'Request timeout', 'number', 15000, 'Timeout of ordinary DAP requests.', { min: 2000, max: 300000, step: 1000, unit: 'ms' }),
  setting('Advanced', 'launchTimeoutMs', 'Launch / attach timeout', 'number', 60000, 'Timeout of the launch and attach requests.', { min: 5000, max: 600000, step: 5000, unit: 'ms' }),
];
