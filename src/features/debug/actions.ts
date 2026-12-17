import { registerAction } from '@/actions/registry';
import { normalizeKey } from '@/platform/path';
import { allConfigs } from '@/features/run/configStore';
import { EditorService } from '@/features/editor/service/EditorService';
import { useBreakpoints } from './breakpoints';
import { addSelectionToWatches, editBreakpointAtCaret, selectionOrWord, toggleCurrent } from './editor';
import { copyStackTrace, exportVariablesText } from './exporters';
import { DebugSession } from './session';
import { useDebug } from './state';
import { useDebugUi } from './uiStore';
import { useLayout } from '@/state/layout.store';

const paused = (): boolean => useDebug.getState().status === 'paused';
const active = (): boolean => useDebug.getState().status !== 'idle';
const hasEditor = (): boolean => !!EditorService.activeEditor;

/**
 * Keymap resolutions (Rider is the default scheme; `keys` lists the VS / VS Code tables explicitly so Rider keys never leak):
 *  Evaluate: Rider Alt+F8, VS Shift+F9 (QuickWatch; Shift+F9 is “Debug” only in the Rider scheme, so there is no clash), VS Code none.
 *  Breakpoints window: Rider Ctrl+Shift+F8, VS Ctrl+Alt+B (Ctrl+Alt+B is “Go to Implementation” only in Rider).
 *  Attach: Rider Ctrl+Alt+F5, VS Ctrl+Alt+P. Stop keeps `run.stop` (Ctrl+F2 / Shift+F5).
 */
export function registerDebugActions(): void {
  registerAction({ id: 'debug.start', title: 'Debug / Continue', category: 'Run', icon: 'bug', defaultKeys: ['Shift+F9'], keys: { vs: ['F5'], vscode: ['F5'] }, menu: { path: ['Run'], order: 20 }, run: () => paused() ? DebugSession.command('continue') : DebugSession.start() });
  registerAction({ id: 'debug.project', title: 'Debug Project', category: 'Run', run: (ctx) => { const p = (ctx.args as { projectPath?: string } | undefined)?.projectPath; const config = p ? allConfigs().find((c) => c.projectPath && normalizeKey(c.projectPath) === normalizeKey(p) && !c.disabledReason) ?? { id: `adhoc:${normalizeKey(p)}`, name: p.split('/').pop() ?? p, type: 'dotnet-project' as const, projectPath: p, configuration: 'Debug' } : undefined; return DebugSession.start(config); } });
  const controls = [['debug.continue', 'Continue', 'continue', ['F9'], 25], ['debug.pause', 'Pause', 'pause', [], 26], ['debug.stepOver', 'Step Over', 'next', ['F8'], 30], ['debug.stepInto', 'Step Into', 'stepIn', ['F7'], 31], ['debug.stepOut', 'Step Out', 'stepOut', ['Shift+F8'], 32]] as const;
  for (const [id, title, command, keys, order] of controls) registerAction({ id, title, category: 'Run', defaultKeys: [...keys], ...(command === 'next' || command === 'stepOut' ? { when: 'debugPaused' } : {}), menu: { path: ['Run'], order }, enabled: () => useDebug.getState().status === (command === 'pause' ? 'running' : 'paused'), run: () => DebugSession.command(command) });
  registerAction({ id: 'debug.runToCursor', title: 'Run to Cursor', category: 'Run', defaultKeys: ['Alt+F9'], keys: { vs: ['Ctrl+F10'], vscode: ['Ctrl+F10'] }, menu: { path: ['Run'], order: 33 }, enabled: () => hasEditor() && (paused() || !active()), run: () => DebugSession.runToCursor(false) });
  registerAction({ id: 'debug.forceRunToCursor', title: 'Force Run to Cursor (ignore breakpoints)', category: 'Run', defaultKeys: ['Ctrl+Alt+F9'], keys: { vs: [], vscode: [] }, menu: { path: ['Run'], order: 34 }, enabled: () => hasEditor() && (paused() || !active()), run: () => DebugSession.runToCursor(true) });
  registerAction({ id: 'debug.evaluate', title: 'Evaluate Expression…', category: 'Run', aliases: ['quick watch', 'inspect'], defaultKeys: ['Alt+F8'], keys: { vs: ['Shift+F9'], vscode: [] }, menu: { path: ['Run'], order: 35 }, enabled: paused, run: () => useDebugUi.getState().openEval(selectionOrWord()) });
  registerAction({ id: 'debug.addToWatches', title: 'Add to Watches', category: 'Run', aliases: ['watch'], keys: { vs: [], vscode: [] }, menu: { path: ['Run'], order: 36 }, enabled: () => !!selectionOrWord(), run: addSelectionToWatches });
  registerAction({ id: 'debug.showWatches', title: 'Show Watches', category: 'Run', run: () => { useDebugUi.getState().setTab('watches'); useLayout.getState().showToolWindow('debug'); } });
  registerAction({ id: 'debug.showConsole', title: 'Show Debug Console (REPL)', category: 'Run', run: () => { useDebugUi.getState().setTab('console'); useLayout.getState().showToolWindow('debug'); } });
  registerAction({ id: 'debug.restart', title: 'Restart Debugging', category: 'Run', defaultKeys: ['Ctrl+Shift+F5'], menu: { path: ['Run'], order: 45 }, enabled: () => active() && !useDebug.getState().attached, run: () => DebugSession.restart() });
  registerAction({ id: 'debug.detach', title: 'Detach from Process', category: 'Run', menu: { path: ['Run'], order: 46 }, enabled: () => useDebug.getState().attached, run: () => DebugSession.detach() });
  registerAction({ id: 'debug.attach', title: 'Attach to Process…', category: 'Run', aliases: ['attach to .net process'], defaultKeys: ['Ctrl+Alt+F5'], keys: { vs: ['Ctrl+Alt+P'], vscode: [] }, menu: { path: ['Run'], order: 50 }, enabled: () => !active(), run: () => useDebugUi.getState().openAttach() });
  registerAction({ id: 'debug.showExecutionPoint', title: 'Show Execution Point', category: 'Run', defaultKeys: ['Alt+F10'], run: () => { const s = useDebug.getState(); const f = s.frames.find((x) => x.id === s.frameId); if (f) return DebugSession.selectFrame(f); } });
  registerAction({ id: 'debug.toggleBreakpoint', title: 'Toggle Line Breakpoint', category: 'Run', defaultKeys: ['Ctrl+F8'], keys: { vs: ['F9'], vscode: ['F9'] }, menu: { path: ['Run'], order: 60 }, run: toggleCurrent });
  registerAction({ id: 'debug.editBreakpoint', title: 'Edit Breakpoint…', category: 'Run', aliases: ['conditional breakpoint', 'log point'], defaultKeys: ['Ctrl+Alt+Shift+F8'], keys: { vs: [], vscode: [] }, menu: { path: ['Run'], order: 61 }, enabled: hasEditor, run: editBreakpointAtCaret });
  registerAction({ id: 'debug.viewBreakpoints', title: 'View Breakpoints…', category: 'Run', aliases: ['exception breakpoints'], defaultKeys: ['Ctrl+Shift+F8'], keys: { vs: ['Ctrl+Alt+B'], vscode: [] }, menu: { path: ['Run'], order: 62 }, run: () => useDebugUi.getState().openBreakpoints() });
  registerAction({ id: 'debug.muteBreakpoints', title: 'Mute Breakpoints', category: 'Run', menu: { path: ['Run'], order: 63 }, checked: () => useBreakpoints.getState().muted, run: () => useBreakpoints.getState().setMuted(!useBreakpoints.getState().muted) });
  registerAction({ id: 'debug.disableAllBreakpoints', title: 'Disable All Breakpoints', category: 'Run', menu: { path: ['Run'], order: 64 }, run: () => useBreakpoints.getState().setAllEnabled(false) });
  registerAction({ id: 'debug.enableAllBreakpoints', title: 'Enable All Breakpoints', category: 'Run', menu: { path: ['Run'], order: 64 }, run: () => useBreakpoints.getState().setAllEnabled(true) });
  registerAction({ id: 'debug.removeAllBreakpoints', title: 'Remove All Breakpoints…', category: 'Run', menu: { path: ['Run'], order: 65 }, enabled: () => useBreakpoints.getState().items.length + useBreakpoints.getState().functions.length > 0, run: () => { const n = useBreakpoints.getState().items.length + useBreakpoints.getState().functions.length; if (window.confirm(`Remove all ${n} breakpoints?`)) useBreakpoints.getState().clear(); } });
  registerAction({ id: 'debug.copyStackTrace', title: 'Copy Stack Trace', category: 'Run', enabled: paused, run: copyStackTrace });
  registerAction({ id: 'debug.exportVariables', title: 'Export Variables as Text', category: 'Run', enabled: paused, run: exportVariablesText });
}
