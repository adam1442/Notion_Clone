import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { cancelDiscovery, discoverAll, discoverReal, discoverStatic } from './discovery';
import { baseName, quoteFilter } from './filter';
import { cancelRun, enqueue } from './runner';
import { scopesAll, scopesAtCaret, scopesFailed, scopesForFile, scopesForNode, scopesForKeys, type NodeRef } from './scopes';
import { entryByKey, useTests } from './store';
import type { RunScope } from './types';

/** Public command surface of the Test Explorer (used by actions, tree, lenses, gutter, run configurations). */
const showWindow = (): void => useLayout.getState().showToolWindow('tests');
const none = (msg: string): void => {
  notify({ kind: 'info', title: 'Tests', message: msg, timeoutMs: 3000 });
};

export const TestCommands = {
  async ensure(): Promise<void> {
    if (!Object.keys(useTests.getState().projects).length) await discoverStatic();
  },
  async runAll(debug = false): Promise<void> {
    await TestCommands.ensure();
    const s = scopesAll();
    if (!s.length) return none('This workspace has no test projects (xUnit / NUnit / MSTest).');
    enqueue(s, debug);
  },
  runFailed(): void {
    const s = scopesFailed();
    if (!s.length) return none('There are no failed tests. Run the tests first.');
    enqueue(s, false);
  },
  runLast(debug?: boolean): void {
    const last = useTests.getState().lastScopes[0];
    if (!last) return none('Nothing to repeat yet.');
    enqueue(last.scopes, debug ?? last.debug, { remember: false });
  },
  runNode(n: NodeRef, debug = false): void {
    const s = scopesForNode(n);
    if (!s.length) return none('No tests in this node.');
    enqueue(s, debug);
  },
  runKeys(keys: readonly string[], debug = false): void {
    const s = scopesForKeys(keys, 'selection');
    if (!s.length) return none('Select one or more tests first.');
    enqueue(s, debug);
  },
  runScopes: (scopes: RunScope[], debug = false): void => enqueue(scopes, debug),
  async runAtCaret(debug = false): Promise<void> {
    await TestCommands.ensure();
    const path = EditorService.activePath;
    const ed = EditorService.activeEditor;
    if (!path || !ed) return none('Open a test file first.');
    const r = scopesAtCaret(path, ed.getPosition()?.lineNumber ?? 1);
    if (!r) return none('No tests found at the caret. (Is this file in a test project?)');
    enqueue(r.scopes, debug);
  },
  async runFile(debug = false): Promise<void> {
    await TestCommands.ensure();
    const path = EditorService.activePath;
    const s = path ? scopesForFile(path) : [];
    if (!s.length) return none('No tests in the current file.');
    enqueue(s, debug);
  },
  /** Lens / gutter entry point: a test (by key) or class. */
  runTarget(arg: { key?: string; project?: string; cls?: string }, debug: boolean): void {
    if (arg.key) {
      if (!entryByKey(arg.key)) return none('That test is no longer in the tree. Refresh the Unit Tests window.');
      return TestCommands.runNode({ kind: 'test', key: arg.key }, debug);
    }
    if (arg.project && arg.cls) TestCommands.runNode({ kind: 'class', project: arg.project, cls: arg.cls }, debug);
  },
  cancel(): void {
    cancelRun();
    cancelDiscovery();
  },
  async refresh(): Promise<void> {
    showWindow();
    await discoverAll();
  },
  discoverProject: (project: string): Promise<boolean> => discoverReal(project, { forceList: true }),
  show: showWindow,
  /** Continuous testing: tests of the classes in a saved file. */
  rerunAffected(path: string): void {
    if (!getSetting<boolean>('tests.runOnSave')) return;
    const s = scopesForFile(path);
    if (s.length) enqueue(s, false, { remember: false });
  },
  /** Text for “Copy filter” / “Run in terminal”. */
  filterText(n: NodeRef): string {
    const scopes = scopesForNode(n);
    return scopes.map((s) => s.filter ?? '').filter(Boolean).join('|');
  },
  terminalCommand(n: NodeRef): string | null {
    const scopes = scopesForNode(n);
    const s = scopes[0];
    if (!s) return null;
    return `dotnet test "${s.project}"${s.filter ? ` --filter ${quoteFilter(s.filter)}` : ''}`;
  },
};

export const displayName = (key: string): string => baseName(key.slice(key.indexOf('::') + 2));
