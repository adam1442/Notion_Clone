import { DirectionProvider } from '@radix-ui/react-direction';
import { useEffect, type ReactNode } from 'react';
import { DIRECTION } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { installUnloadFlush, useWorkspaceStore } from '@/store/workspaceStore';
import { useDatabaseStore } from '@/store/databaseStore';
import { useRecentStore } from '@/store/recentStore';
import { Toast, ToastProvider } from '@/ui/Toast';

function ToastHost() {
  const t = useT();
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  return (
    <>
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          tone={toast.tone}
          message={t(toast.key, toast.params)}
          dismissLabel={t('toast.dismiss')}
          onClose={() => dismiss(toast.id)}
          action={
            toast.action ? { label: t(toast.action.labelKey), onRun: toast.action.run } : undefined
          }
        />
      ))}
    </>
  );
}

/** Polite live region for outcomes of non-visual interactions (e.g. keyboard moves). */
function Announcer() {
  const { text, n } = useUiStore((s) => s.announcement);
  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {text}
      {n % 2 === 1 ? '\u00A0' : ''}
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const t = useT();
  const language = useSettingsStore((s) => s.language);

  // Boot order matters: preferences (language drives the seed content) before the workspace.
  useEffect(() => {
    void Promise.all([useSettingsStore.getState().hydrate(), useUiStore.getState().hydrate()]).then(
      () => Promise.all([useWorkspaceStore.getState().load(), useDatabaseStore.getState().load()]),
    );
    void useRecentStore.getState().hydrate();
    // Search index, daily backup and folder auto-save start when the browser is idle (separate chunk).
    let stopBackground: (() => void) | null = null;
    let cancelled = false;
    const start = (): void => {
      void import('@/features/system/background').then((m) => {
        if (!cancelled) stopBackground = m.startBackground();
      });
    };
    const idle = window.setTimeout(start, 1200);
    const stopUnload = installUnloadFlush();
    return () => {
      cancelled = true;
      window.clearTimeout(idle);
      stopBackground?.();
      stopUnload();
    };
  }, []);

  return (
    <DirectionProvider dir={DIRECTION[language]}>
      <ToastProvider label={t('toast.region')}>
        {children}
        <ToastHost />
      </ToastProvider>
      <Announcer />
    </DirectionProvider>
  );
}
