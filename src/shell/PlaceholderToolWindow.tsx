import { UiIcon } from '@/ui/icons/UiIcon';
import { useToolWindow } from './ToolWindowContext';

/** Shared placeholder body used until a feature agent provides the real tool window component. */
export default function PlaceholderToolWindow() {
  const d = useToolWindow();
  return (
    <div className="tw-placeholder">
      <UiIcon name={d.icon} size={28} strokeWidth={1.3} />
      <div className="tw-placeholder-title">{d.title}</div>
      <div className="tw-placeholder-sub">Placeholder tool window ({d.anchor})</div>
    </div>
  );
}
