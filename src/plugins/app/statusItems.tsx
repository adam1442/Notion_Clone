import type { ReactElement } from 'react';
import { create } from 'zustand';
import { executeAction } from '@/actions/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { StatusText } from '@/shell/StatusBar';
import { useDocs } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { normalizeKey } from '@/platform/path';
import type { StatusBarHandle } from '../host/env';

interface ItemState {
  text: string;
  tooltip?: string;
  command?: string;
  visible: boolean;
}

/**
 * One status-bar widget per plugin item. Items share nothing but this factory; each has its own tiny store so a
 * text update re-renders exactly one cell.
 */
export function createStatusBarItem(spec: { id: string; alignment: 'left' | 'right'; priority: number; language?: string }): StatusBarHandle {
  const useItem = create<ItemState>(() => ({ text: '', visible: false }));
  const Widget = (): ReactElement | null => {
    const item = useItem();
    const activeLanguage = useDocs((s) => {
      const g = useGroups.getState();
      const path = g.groups[g.focused]?.active;
      return path ? s.docs[normalizeKey(path)]?.languageId : undefined;
    });
    if (!item.visible || !item.text || (spec.language && spec.language !== activeLanguage)) return null;
    return (
      <StatusText tooltip={item.tooltip} onClick={item.command ? () => void executeAction(item.command!, undefined, 'api') : undefined}>
        {item.text}
      </StatusText>
    );
  };
  statusBarWidgets.register({ id: `plugin:${spec.id}`, title: spec.id, align: spec.alignment, priority: 100 + spec.priority, component: Widget });
  return {
    update: (props) => useItem.setState({ text: props.text, tooltip: props.tooltip, command: props.command }),
    setVisible: (visible) => useItem.setState({ visible }),
    dispose: () => statusBarWidgets.unregister(`plugin:${spec.id}`),
  };
}
