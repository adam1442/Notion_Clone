import { executeAction, getAction, isActionEnabled, shortcutOf } from '@/actions/registry';
import type { MenuItem } from './contextMenu';
import type { UiIconName } from './icons/UiIcon';

/**
 * A menu item bound to a registered action: label (overridable), shortcut from the ACTIVE keymap, enablement from the
 * action's `when`/`enabled`. Unknown ids yield a disabled item instead of throwing (a feature may be absent).
 */
export function actionItem(id: string, over: { label?: string; icon?: UiIconName; id?: string; args?: unknown; disabled?: boolean } = {}): MenuItem {
  const a = getAction(id);
  return {
    id: over.id ?? id,
    label: over.label ?? a?.title ?? id,
    icon: over.icon,
    shortcut: a ? shortcutOf(id) : undefined,
    disabled: over.disabled || !a || !isActionEnabled(a, { source: 'api' }),
    run: () => void executeAction(id, over.args, 'api'),
  };
}
