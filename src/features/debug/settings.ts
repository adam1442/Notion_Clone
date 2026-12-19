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
  setting('Data tips', 'dataTipDelayMs', 'Hover delay', 'number', 200, 'How long the pointer must rest on an expression before it is evaluated.', { min: 100, max: 1500, step: 50, unit: 'ms' }),
  setting('Data tips', 'dataTipCloseDelayMs', 'Close delay', 'number', 350, 'How long a data tip stays after the pointer left both the expression and the tip (the gap between them is always safe).', { min: 100, max: 1500, step: 50, unit: 'ms' }),
  setting('Data tips', 'dataTipRequireCtrl', 'Require Ctrl for data tips', 'boolean', false, 'Only show data tips while Ctrl is held (always required in Power Save Mode).'),
  setting('Breakpoints', 'bpLineTint', 'Tint breakpoint lines', 'boolean', true, 'Light background on lines with an active breakpoint.'),
  setting('Breakpoints', 'bpTintColor', 'Line tint color', 'color', '#e03e3e', 'Color of the breakpoint line tint.'),
  setting('Breakpoints', 'bpTintOpacity', 'Line tint opacity', 'number', 16, 'Opacity of the line tint.', { min: 0, max: 60, step: 1, unit: '%' }),
  setting('Breakpoints', 'bpGlyphSize', 'Breakpoint glyph size', 'number', 12, 'Diameter of the gutter marker.', { min: 8, max: 20, step: 1, unit: 'px' }),
  setting('Breakpoints', 'bpGhost', 'Preview marker on hover', 'boolean', true, 'Show a faint breakpoint marker when the pointer is over the gutter of a line without one.'),
  setting('Display', 'inlineValues', 'Inline values in editor', 'boolean', true, 'Show local variable values at line ends while paused (off in Power Save Mode).'),
  // Console
  setting('Console', 'console', 'Debuggee console', 'enum', 'internalConsole', 'The integrated terminal option is not supported yet (a warning is shown).', { enum: ['internalConsole', 'integratedTerminal'], enumLabels: { internalConsole: 'Internal console (Output tab)', integratedTerminal: 'Integrated terminal (not supported yet)' } }),
  setting('Console', 'consoleBufferLines', 'Console buffer', 'number', 5000, 'Approximate number of output lines kept in memory.', { min: 500, max: 100000, step: 500, unit: 'lines' }),
  // Exceptions
  setting('Exceptions', 'defaultExceptionFilters', 'Default exception filters', 'string[]', [], 'Filter ids enabled at session start until you configure exceptions in the Breakpoints window, e.g. all, user-unhandled (see the adapter’s list there).'),
  // Advanced
  setting('Advanced', 'logDapTraffic', 'Debug Protocol Log', 'boolean', false, 'Capture every DAP message and adapter stderr line into a bounded buffer and show the “Protocol Log” tab in the Debug window. Off by default; messages can contain sensitive data (paths, variable values).'),
  setting('Advanced', 'dapLogLimit', 'Protocol Log size', 'number', 2000, 'Messages kept in memory (oldest are dropped; bodies over 64 KB are truncated).', { min: 200, max: 20000, step: 200, unit: 'messages', visibleWhen: (get) => get('debug.logDapTraffic') === true }),
  setting('Advanced', 'adapterArgs', 'Extra adapter arguments', 'string[]', [], 'Appended after --interpreter=vscode. One argument per line.', { restartRequired: true }),
  setting('Advanced', 'launchEnv', 'Extra launch environment', 'string[]', [], 'KEY=VALUE, one per line; merged into the debuggee environment.', { restartRequired: true }),
  setting('Advanced', 'requestTimeoutMs', 'Request timeout', 'number', 15000, 'Timeout of ordinary DAP requests.', { min: 2000, max: 300000, step: 1000, unit: 'ms' }),
  setting('Advanced', 'launchTimeoutMs', 'Launch / attach timeout', 'number', 60000, 'Timeout of the launch and attach requests.', { min: 5000, max: 600000, step: 5000, unit: 'ms' }),
];
