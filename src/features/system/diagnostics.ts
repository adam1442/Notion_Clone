import { downloadBlob } from '@/features/io/download';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

/**
 * "Report / export diagnostics": a small JSON file saved on the user's device. Deliberately contains no
 * page titles or content, only environment and error facts. Nothing is ever transmitted.
 */
export interface Diagnostics {
  app: string;
  at: string;
  language: string;
  theme: string;
  userAgent: string;
  online: boolean;
  pageCount: number;
  storage: { usage: number | null; quota: number | null };
  error: { area: string; name: string; message: string; stack: string | null; componentStack: string | null } | null;
}

export async function collectDiagnostics(
  area: string,
  error: Error | null,
  componentStack: string | null,
): Promise<Diagnostics> {
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  const settings = useSettingsStore.getState();
  return {
    app: 'Daftar',
    at: new Date().toISOString(),
    language: settings.language,
    theme: settings.resolvedTheme,
    userAgent: navigator.userAgent,
    online: navigator.onLine,
    pageCount: Object.keys(useWorkspaceStore.getState().pages).length,
    storage: { usage: estimate?.usage ?? null, quota: estimate?.quota ?? null },
    error: error
      ? { area, name: error.name, message: error.message, stack: error.stack ?? null, componentStack }
      : null,
  };
}

export async function exportDiagnostics(area: string, error: Error | null, componentStack: string | null): Promise<void> {
  const report = await collectDiagnostics(area, error, componentStack);
  downloadBlob('daftar-diagnostics.json', new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  useUiStore.getState().pushToast({ key: 'err.diagnosticsSaved', tone: 'success' });
}
