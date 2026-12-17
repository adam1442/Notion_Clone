import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, type MenuItem } from '@/ui/menuStore';
import type { SearchResult } from './types';

const baseName = (p: string): string => p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')) + 1);

async function copy(text: string, what: string): Promise<void> {
  const ok = await writeClipboard(text);
  if (!ok) notify({ kind: 'warning', title: `Could not copy the ${what}`, message: 'Clipboard access was blocked.', timeoutMs: 3500 });
}

/**
 * Context menu of a Search Everywhere row (right-click / context-menu key). `run` closes the popup first, so the
 * menu items that navigate go through it; copy-style items keep the popup open.
 */
export function searchResultMenu(r: SearchResult, run: (r: SearchResult) => void): MenuItem[] {
  const items: MenuItem[] = [
    { id: 'se-open', label: r.kind === 'action' ? '&Run' : '&Open', icon: r.kind === 'action' ? 'run' : 'locate', shortcut: 'Enter', disabled: r.disabled, run: () => run(r) },
  ];
  if (r.path) {
    const path = r.path;
    items.push(
      menuSeparator('se-sep1'),
      { id: 'se-copy-name', label: 'Copy File &Name', icon: 'copy', run: () => void copy(baseName(path), 'file name') },
      { id: 'se-copy-path', label: 'Copy &Path', icon: 'copy', run: () => void copy(path, 'path') },
      {
        id: 'se-reveal', label: 'Reveal in File &Manager', icon: 'folder-open',
        run: () => {
          platform().system.revealInOsExplorer(path).catch((e: unknown) =>
            notify({ kind: 'error', title: 'Cannot show the file in the file manager', message: e instanceof Error ? e.message : String(e), timeoutMs: 5000 }));
        },
      },
    );
  } else if (r.kind === 'action' || r.kind === 'symbol' || r.kind === 'class') {
    items.push(menuSeparator('se-sep1'), { id: 'se-copy-title', label: '&Copy Name', icon: 'copy', run: () => void copy(r.title, 'name') });
  }
  return items;
}
