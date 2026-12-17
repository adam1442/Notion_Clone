import { registerAction } from '@/actions/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { markOnce } from './perf';
import { MemoryWidget, PowerSaveWidget } from './MemoryWidget';
import { togglePowerSave, isPowerSave } from './powerSave';
import { docEvents } from '@/features/editor/service/documents';

statusBarWidgets.register({ id: 'memory', title: 'Memory Indicator', align: 'right', priority: 60, component: MemoryWidget });
statusBarWidgets.register({ id: 'power-save', title: 'Power Save Mode', align: 'right', priority: 5, component: PowerSaveWidget });

registerAction({
  id: 'power.toggle',
  title: 'Power Save Mode',
  category: 'View',
  aliases: ['battery', 'low power', 'performance'],
  checked: () => isPowerSave(),
  menu: { path: ['File'], order: 95, group: 'power' },
  run: () => togglePowerSave(),
});
registerAction({ id: 'memory.free', title: 'Free Memory', category: 'Tools', aliases: ['gc', 'dispose models', 'memory'], run: () => void import('./resourceActions').then((m) => m.freeMemory()) });
registerAction({ id: 'memory.closeIdleTabs', title: 'Close Idle Tabs', category: 'Tools', run: () => void import('./resourceActions').then((m) => m.closeIdleTabs()) });

docEvents.opened.event(() => markOnce('editor-ready'));
