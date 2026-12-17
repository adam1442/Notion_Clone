import type { ToolWindowHeaderAction } from '@/shell/toolWindows';
import { notify } from '@/state/notifications.store';
import type { UiIconName } from '@/ui/icons/UiIcon';

const placeholder = () => import('@/shell/PlaceholderToolWindow');

/** Lazy loader for the shared placeholder body (replace with the real component when implementing a feature). */
export const placeholderComponent = placeholder;

/** Header action that only tells the user which agent owns the real behaviour. */
export function stubHeaderAction(id: string, title: string, icon: UiIconName, agent: number): ToolWindowHeaderAction {
  return { id, title, icon, run: () => notify({ kind: 'info', title, message: `Implemented by agent ${agent}.`, timeoutMs: 2500 }) };
}
