import { createElement as h } from 'react';
import { confirmDialog } from '@/features/project/dialogs';
import { planEmit, readEmitEnabled } from './emitPlan';
import { editProjectFile, readFileText } from '@/features/project/msbuildxml/io';
import { pickProject } from '@/features/project/pickProject';
import { notify } from '@/state/notifications.store';

/** “Emit generated files” toggle with a preview; the edit goes through the single MSBuild write path (Local History snapshot first). */
export async function toggleEmitGeneratedFiles(projectPath?: string, force?: boolean): Promise<void> {
  const project = projectPath ? { path: projectPath, name: projectPath.split('/').pop() ?? projectPath } : await pickProject({ title: 'Emit generated files — choose project' });
  if (!project) { notify({ kind: 'warning', title: 'No project', message: 'Open a solution or project first.', timeoutMs: 3500 }); return; }
  let cur;
  try { cur = await readFileText(project.path); } catch (e) { notify({ kind: 'error', title: 'Cannot read project file', message: e instanceof Error ? e.message : String(e) }); return; }
  const enable = force ?? !readEmitEnabled(cur.text);
  const plan = planEmit(cur.text, enable);
  if (!plan.ok) { notify({ kind: 'error', title: 'Project file not edited', message: plan.error }); return; }
  if (!plan.changed) { notify({ kind: 'info', title: enable ? 'Already emitting generated files' : 'Generated-file emission is already off', timeoutMs: 3000 }); return; }
  const yes = await confirmDialog({
    title: enable ? 'Emit generated files?' : 'Stop emitting generated files?',
    confirmLabel: enable ? 'Enable' : 'Disable',
    message: h('div', null,
      h('div', null, `Changes to ${project.name}:`),
      h('pre', { style: { margin: '6px 0', padding: 8, maxHeight: 200, overflow: 'auto', fontSize: 12, background: 'var(--hover)' } }, [...plan.removed.map((l) => `- ${l}`), ...plan.added.map((l) => `+ ${l}`)].join('\n')),
      h('div', { style: { opacity: 0.75 } }, 'This only changes what the compiler writes to obj/ during builds (build output); your code is not affected. A Local History snapshot is taken first.')),
  });
  if (!yes) return;
  const r = await editProjectFile(project.path, `${enable ? 'Enable' : 'Disable'} EmitCompilerGeneratedFiles`, (ed) => {
    const p = planEmit(ed.text, enable);
    if (!p.ok) return { ok: false, changed: false, error: p.error };
    ed.text = p.next;
    return { ok: true, changed: p.changed };
  });
  if (!r.ok) { notify({ kind: 'error', title: 'Project file not edited', message: r.error }); return; }
  notify({ kind: 'success', title: enable ? 'Generated files will be emitted' : 'Generated-file emission disabled', message: enable ? 'Build the project; generator output appears under Generated in the Explorer.' : undefined, timeoutMs: 5000 });
}
