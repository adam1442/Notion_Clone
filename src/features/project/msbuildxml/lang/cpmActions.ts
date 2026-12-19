/** Package-version quick actions that write through the shared project edit path. */
import { notify } from '@/state/notifications.store';
import { findCpmFile } from '@/features/nuget/nugetService';
import { editProjectFile } from '../io';

/** Moves `Version` of a PackageReference to Directory.Packages.props (adds PackageVersion when missing). */
export async function moveVersionToCpm(projectPath: string, id: string): Promise<void> {
  const cpm = await findCpmFile(projectPath);
  if (!cpm) { notify({ kind: 'warning', title: 'Central Package Management', message: 'No Directory.Packages.props with ManagePackageVersionsCentrally was found above this project.' }); return; }
  let version: string | undefined;
  await editProjectFile(projectPath, 'Move version to Directory.Packages.props', (ed) => {
    const it = ed.items('PackageReference').find((i) => i.value.toLowerCase() === id.toLowerCase() && i.spec === 'Include');
    version = it?.attrs.Version ?? it?.meta.Version;
    return { ok: true, changed: false };
  });
  if (!version) { notify({ kind: 'info', title: 'Central Package Management', message: `${id} has no Version to move.` }); return; }
  const r1 = await editProjectFile(cpm, 'Add PackageVersion', (ed) => {
    if (ed.items('PackageVersion').some((i) => i.value.toLowerCase() === id.toLowerCase())) return { ok: true, changed: false };
    return ed.addItem('PackageVersion', 'Include', id, [['Version', version as string]]);
  });
  if (!r1.ok) { notify({ kind: 'error', title: 'Directory.Packages.props', message: r1.error ?? 'Could not edit the file.' }); return; }
  const r2 = await editProjectFile(projectPath, 'Move version to Directory.Packages.props', (ed) => ed.updateItem('PackageReference', 'Include', id, { Version: null }));
  if (!r2.ok) notify({ kind: 'error', title: 'Project file', message: r2.error ?? 'Could not edit the project.' });
  else notify({ kind: 'success', title: 'Central Package Management', message: `${id} ${version} now lives in Directory.Packages.props.` });
}
