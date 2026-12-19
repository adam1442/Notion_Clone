import { notify } from '@/state/notifications.store';
import type { RunConfig } from '@/features/run/configStore';
import { TestCommands } from './commands';
import { scopeForProject } from './scopes';
import { useTests } from './store';
import { enqueue } from './runner';
import type { RunScope } from './types';

/** “.NET Tests” run configuration: a test project (or all) plus an optional raw `--filter` expression. */
export async function runTestConfig(c: RunConfig, debug: boolean): Promise<void> {
  await TestCommands.ensure();
  const projects = Object.keys(useTests.getState().projects);
  const targets = c.projectPath ? projects.filter((p) => p.replace(/\\/g, '/').toLowerCase() === (c.projectPath as string).replace(/\\/g, '/').toLowerCase()) : projects;
  if (!targets.length) {
    notify({ kind: 'warning', title: c.name, message: 'The configured test project was not found in this workspace.', timeoutMs: 4000 });
    return;
  }
  const filter = c.args?.trim() || undefined;
  const scopes: RunScope[] = targets.flatMap((p) => (filter ? [{ project: p, filter, ids: [], label: c.name }] : scopeForProject(p)));
  enqueue(scopes, debug);
}
