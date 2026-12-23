import { memo, useEffect, useRef } from 'react';
import { Input } from '@/ui/Input';
import { FileIcon } from '@/ui/icons/FileIcon';
import { UiIcon } from '@/ui/icons/UiIcon';
import type { SymbolId } from '@/ui/icons/sprite';
import { extname } from '@/platform/path';
import { modelFor } from '../project/projectStore';
import { decorationFor } from './decorations';
import type { ExpNode } from './nodes';

export function nodeIcon(n: ExpNode, expanded: boolean, solutionExt: string): { symbol?: SymbolId; name?: string; ui?: 'package' | 'warning' | 'error' | 'folder' } {
  switch (n.kind) {
    case 'solution': return { symbol: solutionExt === '.slnx' ? 'slnx' : 'sln' };
    case 'solutionFolder': return { symbol: 'solution-folder' };
    case 'project': {
      if (n.error) return { ui: 'error' };
      const ext = extname(n.path ?? '').toLowerCase();
      if (ext === '.fsproj') return { symbol: 'fsproj' };
      if (ext === '.vbproj') return { symbol: 'vbproj' };
      const k = modelFor(n.path ?? '')?.kind;
      return { symbol: k === 'web' || k === 'blazor' ? 'project-web' : 'project-cs' };
    }
    case 'projectRef': return { symbol: 'project-ref' };
    case 'generated': return { symbol: 'generated' };
    case 'deps': return { symbol: 'dependencies' };
    case 'frameworks': return { symbol: 'frameworks' };
    case 'packages': return { symbol: 'packages' };
    case 'projects': return { symbol: 'projects' };
    case 'framework': return { symbol: 'framework' };
    case 'package': return { symbol: 'package' };
    case 'dir': case 'root': {
      if (n.name.includes('/')) return { symbol: 'namespace' };
      const l = n.name.toLowerCase();
      return { symbol: l === 'wwwroot' ? 'folder-web' : l === 'src' ? 'folder-src' : /^tests?$/.test(l) ? 'folder-test' : expanded ? 'folder-open' : 'folder' };
    }
    case 'file': return { name: n.name };
    case 'member': return { symbol: (typeof n.data?.sprite === 'string' ? n.data.sprite : 'file') as SymbolId };
    case 'message': return { ui: n.error ? 'warning' : 'package' };
    default: return {};
  }
}

interface RowProps { node: ExpNode; expanded: boolean; cut: boolean; startup: boolean; solutionExt: string; tick: number }

export const ExplorerRow = memo(function ExplorerRow({ node, expanded, cut, startup, solutionExt }: RowProps) {
  const ic = nodeIcon(node, expanded, solutionExt);
  const deco = node.path && (node.kind === 'file' || node.kind === 'dir' || node.kind === 'root') ? decorationFor(node.path) : undefined;
  const model = node.kind === 'project' && node.path ? modelFor(node.path) : undefined;
  const secondary = node.kind === 'project' ? (node.data?.unloaded ? 'unloaded' : model?.targetFrameworks.join(', ')) : node.secondary;
  return (
    <>
      {ic.ui ? <UiIcon name={ic.ui} size={15} className={`kk-ui-icon${ic.ui === 'error' || ic.ui === 'warning' ? ' kk-err' : ''}`} /> : <FileIcon {...(ic.symbol ? { symbol: ic.symbol } : { name: ic.name })} />}
      <span
        className="kk-name"
        data-cut={cut || undefined}
        data-startup={startup || undefined}
        data-deco={deco?.color}
        data-underline={deco?.underline}
        data-nested={node.data?.nested || undefined}
        data-kind={node.kind}
        title={deco?.tooltip ?? node.error}
      >
        {node.name}
      </span>
      {secondary && <span className="kk-secondary">{secondary}</span>}
      {deco?.badge && <span className="kk-badge" data-deco={deco.color}>{deco.badge}</span>}
    </>
  );
});

export function RenameInput({ node, onCommit, onCancel }: { node: ExpNode; onCommit(name: string): void; onCancel(): void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const dot = node.kind === 'file' ? node.name.lastIndexOf('.') : -1;
    el.setSelectionRange(0, dot > 0 ? dot : node.name.length);
  }, [node]);
  const finish = (commit: boolean): void => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(ref.current?.value ?? node.name);
    else onCancel();
  };
  return (
    <Input
      ref={ref}
      className="kk-rename"
      defaultValue={node.name}
      dir="auto"
      aria-label="Rename"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}
