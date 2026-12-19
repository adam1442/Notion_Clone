import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGroups } from '@/features/editor/service/groupsStore';
import { showContextMenu } from '@/ui/menuStore';
import { VirtualTree, type TreeRowContext } from '@/ui/VirtualTree';
import type { WpfProject } from '../../project/core/project';
import { getRuntime } from '../../project/runtime/service';
import { copyReference, deleteResource, findUsages, openDefinition, renameResource } from './actions';
import { buildModel, DEFAULT_MODEL_OPTIONS, scanUsages, type ModelOptions, type ResNode } from './model';
import { Dropdown } from '@/ui/Select';

const getId = (n: ResNode): string => n.id;
const getChildren = (n: ResNode): readonly ResNode[] | undefined => n.children;
const field: React.CSSProperties = { background: 'transparent', color: 'inherit', border: '1px solid rgba(128,128,128,.4)', borderRadius: 4, padding: '2px 6px', font: 'inherit', minWidth: 0 };

function useProject(): WpfProject | undefined {
  const active = useGroups((s) => s.groups[s.focused]?.active ?? null);
  const [, bump] = useState(0);
  useEffect(() => {
    const rt = getRuntime();
    if (!rt) return undefined;
    let t: ReturnType<typeof setTimeout> | undefined;
    const d = rt.onDidChange(() => {
      clearTimeout(t);
      t = setTimeout(() => bump((v) => v + 1), 300);
    });
    return () => {
      clearTimeout(t);
      d();
    };
  }, []);
  const rt = getRuntime();
  return (active ? rt?.projectFor(active) : undefined) ?? rt?.allProjects()[0];
}

/** “WPF Resources” tool window: dictionary → resource tree with swatches, search, type filter, usages and the unused report. */
export default function ResourceExplorer() {
  const p = useProject();
  const [o, setO] = useState<ModelOptions>(DEFAULT_MODEL_OPTIONS);
  const version = p ? p.res.version + p.version : 0;
  const usage = useMemo(() => (p ? scanUsages(p) : { counts: new Map(), sites: new Map() }), [p, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const model = useMemo(() => (p ? buildModel(p, usage, o) : { roots: [], types: [], total: 0, unused: 0 }), [p, usage, o, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderRow = useCallback(
    ({ node }: TreeRowContext<ResNode>) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        {node.swatch && <span aria-hidden style={{ width: 12, height: 12, borderRadius: 2, border: '1px solid rgba(128,128,128,.6)', background: `rgba(${node.swatch.r},${node.swatch.g},${node.swatch.b},${node.swatch.a / 255})`, flex: 'none' }} />}
        <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: node.kind === 'group' ? 600 : 400 }}>{node.label}</span>
        <span style={{ opacity: 0.55, fontSize: 11, whiteSpace: 'nowrap' }}>{node.detail}</span>
        {node.kind === 'res' && node.uses !== undefined && <span style={{ opacity: node.uses ? 0.55 : 0.9, color: node.uses ? undefined : '#d9a343', fontSize: 11 }}>{node.uses ? `${node.uses}×` : 'unused?'}</span>}
      </span>
    ),
    [],
  );

  const onContextMenu = useCallback(
    (n: ResNode | null, e: React.MouseEvent) => {
      if (!n || !p || n.kind !== 'res') return;
      showContextMenu(e, [
        { id: 'open', label: 'Go to Definition', run: () => void openDefinition(p, n) },
        { id: 'usages', label: 'Find Usages', disabled: !!n.entry?.implicit, run: () => void findUsages(p, n, usage) },
        { id: 'rename', label: 'Rename…', disabled: !!n.entry?.implicit, run: () => void renameResource(p, n) },
        { id: 'copy', label: 'Copy {StaticResource Key}', disabled: !!n.entry?.implicit, run: () => void copyReference(n) },
        { id: 'sep', label: '', separator: true },
        { id: 'delete', label: 'Delete…', danger: true, run: () => void deleteResource(p, n, usage) },
      ]);
    },
    [p, usage],
  );

  if (!p) return <div style={{ padding: 12, opacity: 0.7 }}>Open a WPF project and a XAML file to index its resources.</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 6, padding: 6, flexWrap: 'wrap' }}>
        <input aria-label="Search resources" dir="auto" placeholder="Search key, type, value…" value={o.query} onChange={(e) => setO({ ...o, query: e.target.value })} style={{ ...field, flex: '1 1 120px' }} />
        <Dropdown aria-label="Filter by type" value={o.type} onChange={(e) => setO({ ...o, type: e.target.value })} style={field}>
          <option value="">All types</option>
          {model.types.map((t) => <option key={t} value={t}>{t}</option>)}
        </Dropdown>
        <Dropdown aria-label="Group by" value={o.group} onChange={(e) => setO({ ...o, group: e.target.value as ModelOptions['group'] })} style={field}>
          <option value="file">Group by file</option>
          <option value="type">Group by type</option>
        </Dropdown>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '0 8px 6px', fontSize: 12 }} title="Counts StaticResource/DynamicResource references in XAML only; resources can also be looked up from code or by implicit keys.">
        <input type="checkbox" checked={o.unusedOnly} onChange={(e) => setO({ ...o, unusedOnly: e.target.checked })} />
        Unused only ({model.unused}) <span style={{ opacity: 0.6 }}>— may be referenced dynamically</span>
      </label>
      <div style={{ flex: 1, minHeight: 0 }}>
        {model.roots.length === 0 ? (
          <div style={{ padding: 12, opacity: 0.7 }}>{model.total ? 'No resources match the filter.' : 'No resources found in this project yet.'}</div>
        ) : (
          <VirtualTree<ResNode>
            roots={model.roots}
            getId={getId}
            getChildren={getChildren}
            renderRow={renderRow}
            version={version + model.roots.length + o.query.length}
            defaultExpandedIds={model.roots.length <= 8 ? model.roots.map((r) => r.id) : undefined}
            onActivate={(n) => void (n.kind === 'res' && openDefinition(p, n))}
            onContextMenu={onContextMenu}
            ariaLabel="WPF resources"
          />
        )}
      </div>
      <div style={{ padding: '4px 8px', fontSize: 11, opacity: 0.6 }}>{model.total} resources · {model.unused} possibly unused</div>
    </div>
  );
}
