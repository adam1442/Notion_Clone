import { executeAction } from '@/actions/registry';
import { useGroups } from '@/features/editor/service/groupsStore';
import { getSetting, setSetting } from '@/features/settings/api';
import { showMenuBelow, menuSeparator, type MenuItem } from '@/ui/contextMenu';

const flag = (key: string, def: boolean): boolean => {
  try {
    const v = getSetting<boolean | undefined>(key);
    return v === undefined ? def : v;
  } catch {
    return def;
  }
};

function items(): MenuItem[] {
  const toggle = (id: string, label: string, key: string, def: boolean): MenuItem => ({ id, label, checked: flag(key, def), run: () => void setSetting(key, !flag(key, def)) });
  return [
    toggle('x3-colors', 'Color swatches', 'xaml.colors.enabled', true),
    toggle('x3-diag', 'Schema diagnostics', 'xaml.diagnostics.enabled', true),
    toggle('x3-save', 'Format on save', 'xaml.format.onSave', false),
    menuSeparator('x3-sep'),
    { id: 'x3-format', label: 'Reformat Code', run: () => void executeAction('xaml.format') },
    { id: 'x3-res', label: 'Open WPF Resources', run: () => void executeAction('wpf.openResourceExplorer') },
  ];
}

/** “XAML ▾” status-bar menu (toggles + shortcuts); shown only while a .xaml file is active. */
export function XamlToolsWidget() {
  const path = useGroups((s) => s.groups[s.focused]?.active ?? null);
  if (!path || !/\.xaml$/i.test(path)) return null;
  return (
    <button type="button" data-tooltip="XAML tools: colors, diagnostics, format on save" onClick={(e) => showMenuBelow(e.currentTarget, items())} style={{ background: 'transparent', border: 0, color: 'inherit', font: 'inherit', padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      XAML ▾
    </button>
  );
}
