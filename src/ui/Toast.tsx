import { suppressNotification, useNotifications, type NotificationKind } from '@/state/notifications.store';
import { createPortal } from 'react-dom';
import { useOverlayDoc } from './overlayDoc';
import { UiIcon, type UiIconName } from './icons/UiIcon';

const ICON: Record<NotificationKind, UiIconName> = { info: 'info', success: 'success', warning: 'warning', error: 'error' };

export function ToastHost() {
  const items = useNotifications((s) => s.items);
  const dismiss = useNotifications((s) => s.dismiss);
  const doc = useOverlayDoc((s) => s.doc);
  if (items.length === 0) return null;
  return createPortal(
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className="toast" data-kind={n.kind}>
          <UiIcon name={ICON[n.kind]} size={18} className="toast-icon" />
          <div className="toast-main">
            <div className="toast-title">{n.title}</div>
            {n.message && <div className="toast-msg">{n.message}</div>}
            {(n.actions || n.doNotShowAgain) && (
              <div className="toast-actions">
                {n.actions?.map((a) => (
                  <button
                    key={a.label}
                    className="link-btn"
                    onClick={() => {
                      dismiss(n.id);
                      a.run();
                    }}
                  >
                    {a.label}
                  </button>
                ))}
                {n.doNotShowAgain && <button className="link-btn" onClick={() => { dismiss(n.id); suppressNotification(n.doNotShowAgain as string); }}>Don’t show again</button>}
              </div>
            )}
          </div>
          <button className="toast-close" aria-label="Dismiss" onClick={() => dismiss(n.id)}>
            <UiIcon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>,
    doc.body,
  );
}
