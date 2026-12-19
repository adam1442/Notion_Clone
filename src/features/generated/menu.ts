import { platform } from '@/app/services';
import type { ExpNode } from '@/features/explorer/nodes';
import { EditorService } from '@/features/editor/service/EditorService';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import type { MenuItem } from '@/ui/menuStore';
import { menuSeparator } from '@/ui/menuStore';

/** Restricted context menu for generated files / groups: nothing that modifies them. */
export function generatedNodeMenu(nodes: ExpNode[]): MenuItem[] {
  const files = nodes.filter((n) => n.kind === 'file' && n.path);
  const one = files.length === 1 ? files[0] : undefined;
  const items: MenuItem[] = [];
  if (one?.path) {
    const p = one.path;
    items.push({ id: 'gen:open', label: 'Open (read-only)', run: () => void EditorService.openFile(p) });
    items.push(menuSeparator('gen:s1'));
    items.push({ id: 'gen:copy', label: 'Copy Path', run: () => void writeClipboard(p).then(() => notify({ kind: 'info', title: 'Path copied', timeoutMs: 1500 })) });
    items.push({ id: 'gen:reveal', label: 'Reveal in File Manager', run: () => void platform().system.revealInOsExplorer(p) });
  }
  items.push({ id: 'gen:refresh', label: 'Refresh Generated Files', run: () => void import('@/features/explorer/tree').then((m) => m.explorerTree.refreshGenerated()) });
  return items;
}
