import { useMemo } from 'react';
import { suppressNotification, useNotifications, type AppNotification } from '@/state/notifications.store';
import { UiIcon } from '@/ui/icons/UiIcon';
import { Button } from '@/ui/Button';

const ago = (t?: number): string => {
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString();
};

/** Notification center: history grouped by notification group, with actions and “Don’t show again”. */
export default function NotificationsPanel() {
  const history = useNotifications((s) => s.history);
  const clear = useNotifications((s) => s.clearHistory);
  const remove = useNotifications((s) => s.removeFromHistory);
  const groups = useMemo(() => {
    const m = new Map<string, AppNotification[]>();
    for (const n of history) m.set(n.group ?? 'general', [...(m.get(n.group ?? 'general') ?? []), n]);
    return Array.from(m.entries());
  }, [history]);
  if (history.length === 0) return <div className="tw-placeholder"><div className="tw-placeholder-sub">No notifications</div></div>;
  return (
    <div className="notif-center">
      <div className="notif-toolbar"><Button variant="ghost" onClick={clear}>Clear All</Button></div>
      {groups.map(([g, list]) => (
        <section key={g} aria-label={g}>
          <h4 className="notif-group">{g} <span className="st-unit">({list.length})</span></h4>
          <ul className="notif-list">
            {list.map((n) => (
              <li key={n.id} className="notif" data-kind={n.kind}>
                <UiIcon name={n.kind === 'warning' ? 'warning' : n.kind} size={16} />
                <div style={{ minWidth: 0 }}>
                  <div className="toast-title">{n.title} <span className="st-unit">{ago(n.createdAt)}</span></div>
                  {n.message && <div className="toast-msg">{n.message}</div>}
                  <div className="toast-actions">
                    {n.actions?.map((a) => <button key={a.label} className="link-btn" onClick={a.run}>{a.label}</button>)}
                    {n.doNotShowAgain && <button className="link-btn" onClick={() => { suppressNotification(n.doNotShowAgain as string); remove(n.id); }}>Don’t show again</button>}
                  </div>
                </div>
                <button className="toast-close" aria-label="Remove notification" onClick={() => remove(n.id)}><UiIcon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
