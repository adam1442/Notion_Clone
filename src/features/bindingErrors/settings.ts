import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Binding Errors'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `bindingErrors.*` — rendered by Settings ▸ Tools ▸ Binding Errors. */
export const BINDING_ERROR_DEFINITIONS: SettingDefinition[] = [
  d('bindingErrors.enabled', 'boolean', true, 'Collect WPF binding errors', { description: 'Watches Run/Debug console output for “System.Windows.Data Error: …” lines. Nothing is parsed unless a line contains that text, so the cost when no WPF app runs is one substring test per output line.', group: 'General', order: 1 }),
  d('bindingErrors.clearOnRun', 'boolean', true, 'Clear on new run', { description: 'Start with an empty list whenever a new run or debug session starts.', group: 'General', order: 2 }),
  d('bindingErrors.autoOpen', 'boolean', false, 'Open the tool window on the first error', { group: 'General', order: 3 }),
  d('bindingErrors.toastOnFirst', 'boolean', true, 'Notify on the first error of a session', { group: 'General', order: 4 }),
  d('bindingErrors.includeVerbose', 'boolean', false, 'Include verbose WPF trace chatter', { description: 'Information/Verbose trace lines (for example “Created BindingExpression”). Only useful when you raised the trace level yourself.', group: 'General', order: 5 }),
  d('bindingErrors.bufferLines', 'number', 2000, 'Raw line buffer', { min: 200, max: 50000, step: 100, unit: 'lines', description: 'Ring buffer of raw binding lines kept for “Show raw”; older lines are dropped.', group: 'Limits', order: 10 }),
  d('bindingErrors.maxXamlFiles', 'number', 800, 'Largest number of XAML files searched when linking', { min: 50, max: 5000, step: 50, description: 'Linking an error to source scans the already-parsed XAML files of the project; this caps the work on huge solutions.', group: 'Limits', order: 11 }),
  d('bindingErrors.ignored', 'string[]', [], 'Ignored patterns', { description: 'Pattern keys added with “Ignore this pattern” (kind|path|Element.Property|DataItem). Remove an entry to show it again.', group: 'Ignored', order: 20 }),
];
