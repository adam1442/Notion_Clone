import { useCallback, useEffect, useMemo } from 'react';
import { showContextMenu } from '@/ui/contextMenu';
import { UiIcon } from '@/ui/icons/UiIcon';
import { FileIcon } from '@/ui/icons/FileIcon';
import { VirtualTree } from '@/ui/VirtualTree';
import { basename } from '@/platform/path';
import { platform } from '@/app/services';
import { projectService } from '../project/projectService';
import { useProjects } from '../project/projectStore';
import { dispatch } from './commands';
import { collator } from './tree';

interface PkgNode { id: string; label: string; secondary?: string; children?: PkgNode[]; packageId?: string; projectPath?: string; version?: string }
const getId = (n: PkgNode): string => n.id;
const getChildren = (n: PkgNode): readonly PkgNode[] | undefined => n.children;

/** Packages view: every PackageReference of every project, with versions and "used by". */
export default function PackagesView() {
  const refs = useProjects((s) => s.refs);
  const models = useProjects((s) => s.models);
  const version = useProjects((s) => s.version);

  useEffect(() => {
    const missing = refs.filter((r) => !Object.values(models).some((m) => m.path === r.path));
    if (missing.length === 0) return;
    void Promise.all(missing.slice(0, 50).map((r) => projectService.loadProject(r.path))).then((ms) => useProjects.getState().setModels(ms));
  }, [refs, models]);

  const roots = useMemo<PkgNode[]>(() => {
    const byId = new Map<string, { users: { project: string; version?: string; path: string }[] }>();
    for (const m of Object.values(models)) {
      for (const p of m.packageRefs) {
        const e = byId.get(p.id) ?? { users: [] };
        e.users.push({ project: m.name, version: p.version, path: m.path });
        byId.set(p.id, e);
      }
    }
    return Array.from(byId.entries()).sort((a, b) => collator.compare(a[0], b[0])).map(([id, e]) => {
      const versions = Array.from(new Set(e.users.map((u) => u.version ?? '?')));
      return {
        id: `pk:${id}`, label: id, secondary: `${versions.join(', ')} · ${e.users.length} project${e.users.length === 1 ? '' : 's'}`, packageId: id, version: versions[0],
        children: e.users.map((u) => ({ id: `pku:${id}:${u.path}`, label: u.project, secondary: u.version, packageId: id, projectPath: u.path, version: u.version })),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models, version]);

  const renderRow = useCallback(({ node }: { node: PkgNode }) => (
    <>
      {node.projectPath ? <FileIcon symbol="project-cs" /> : <UiIcon name="package" size={15} />}
      <span className="kk-name">{node.label}</span>
      {node.secondary && <span className="kk-secondary">{node.secondary}</span>}
    </>
  ), []);

  const onContextMenu = useCallback((node: PkgNode | null, e: React.MouseEvent) => {
    if (!node?.packageId) return;
    showContextMenu(e, [
      { id: 'upd', label: 'Update…', run: () => dispatch('nuget.updatePackage', { projectPath: node.projectPath, id: node.packageId, version: node.version }, 'agent 5 (NuGet)') },
      { id: 'rm', label: 'Remove', danger: true, disabled: !node.projectPath, run: () => dispatch('nuget.removePackage', { projectPath: node.projectPath, id: node.packageId }, 'agent 5 (NuGet)') },
      { id: 'web', label: 'Open on nuget.org', run: () => void platform().system.openExternal(`https://www.nuget.org/packages/${node.packageId}`) },
    ]);
  }, []);

  if (roots.length === 0) return <div className="kk-empty">{refs.length ? 'Loading projects…' : 'No packages referenced.'}</div>;
  return (
    <div className="kk-tree-wrap">
      <VirtualTree<PkgNode> roots={roots} getId={getId} getChildren={getChildren} renderRow={renderRow} onContextMenu={onContextMenu} getTypeAheadText={(n) => n.label} ariaLabel="Packages" version={version} />
      <div className="kk-footer kk-dim">{roots.length} packages · {Object.keys(models).length} projects{refs.length > 0 && basename(refs[0].path) ? '' : ''}</div>
    </div>
  );
}
