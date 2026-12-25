import { installHotkeys } from '@/actions/hotkeys';
import { trackToolWindowFocus } from '@/actions/contextSync';
import { notify } from '@/state/notifications.store';
import { DEFAULT_FLOAT_SIZE, useLayout } from '@/state/layout.store';
import { ChildWindow } from '@/ui/ChildWindow';
import { ToolWindowIsland } from './ToolWindowHost';
import { useToolWindowRegistry, type ToolWindowDescriptor } from './toolWindows';
import { IS_NATIVE } from './NativeTitleBar';
import './floating.css';

/** Search and navigation popups (and their results) live in the main window, so bring it forward first. */
function focusMainFor(actionId: string): void {
  if (!/^(search|nav)\./.test(actionId)) return;
  if (IS_NATIVE) void import('@tauri-apps/api/window').then((m) => m.getCurrentWindow().setFocus());
  else window.focus();
}

/** Keyboard shortcuts and `toolWindowFocus:*` keep working while a floating window has the focus. */
function wire(win: Window): () => void {
  const offKeys = installHotkeys(win, focusMainFor);
  const offFocus = trackToolWindowFocus(win.document);
  return () => { offKeys(); offFocus(); };
}

function FloatingToolWindow({ d, focusKey }: { d: ToolWindowDescriptor; focusKey: number }) {
  const size = useLayout.getState().floating[d.id] ?? DEFAULT_FLOAT_SIZE;
  const { hideToolWindow, setFloatSize, setFloating } = useLayout.getState();
  return (
    <ChildWindow
      name={`float-${d.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
      kind="tool"
      title={`${d.title} – Kekenik Code`}
      width={size.width}
      height={size.height}
      focusKey={focusKey}
      onClose={() => hideToolWindow(d.id)}
      onFail={() => {
        setFloating(d.id, false);
        notify({ kind: 'warning', title: `${d.title} could not float`, message: 'The window could not be created, so it was docked again.', timeoutMs: 5000 });
      }}
      onResize={(width, height) => setFloatSize(d.id, { width, height })}
      onWindow={wire}
    >
      {(win) => <div className="tw-window"><ToolWindowIsland d={d} win={win} /></div>}
    </ChildWindow>
  );
}

/** Mounted once in App: one native window per open floating tool window. */
export function FloatingToolWindows() {
  const open = useLayout((s) => s.floatOpen);
  const items = useToolWindowRegistry((s) => s.items);
  return <>{items.filter((d) => open[d.id]).map((d) => <FloatingToolWindow key={d.id} d={d} focusKey={open[d.id]} />)}</>;
}
