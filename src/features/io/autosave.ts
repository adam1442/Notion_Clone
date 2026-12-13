import { dayId } from '@/core/repo/backupRepo';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';
import { buildDaftarFile } from '@/core/io/bundle';
import { bundleRepo } from '@/core/repo/bundleRepo';
import { useWorkspaceStore } from '@/store/workspaceStore';

/**
 * Optional auto-save to a user-chosen folder via the File System Access API (Chromium). Progressive
 * enhancement: every entry point is feature-detected and the rest of the app never depends on it. The
 * directory handle is stored in IndexedDB; after a reload the browser asks again (a user gesture is required),
 * which the UI offers as "Allow access again".
 */
interface WritableStream {
  write: (data: Blob | string) => Promise<void>;
  close: () => Promise<void>;
}
interface FileHandle {
  createWritable: () => Promise<WritableStream>;
}
interface DirHandle {
  name: string;
  getFileHandle: (name: string, options: { create: boolean }) => Promise<FileHandle>;
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
}
type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode: 'readwrite' }) => Promise<DirHandle> };

const FILE_NAME = 'daftar-autosave.daftar.json';
const WRITE_DEBOUNCE_MS = 30_000;

export function isAutosaveSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

async function loadHandle(): Promise<DirHandle | null> {
  const raw = await settingsRepo.get(SETTING_KEYS.autosave);
  return typeof raw === 'object' && raw !== null && 'getFileHandle' in raw ? (raw as DirHandle) : null;
}

export interface AutosaveStatus {
  folder: string | null;
  granted: boolean;
}

export async function autosaveStatus(): Promise<AutosaveStatus> {
  const handle = await loadHandle().catch(() => null);
  if (!handle) return { folder: null, granted: false };
  const permission = (await handle.queryPermission?.({ mode: 'readwrite' }).catch(() => 'denied')) ?? 'denied';
  return { folder: handle.name, granted: permission === 'granted' };
}

export async function writeAutosave(): Promise<boolean> {
  const handle = await loadHandle().catch(() => null);
  if (!handle || (await handle.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return false;
  await useWorkspaceStore.getState().flushContent();
  const file = await buildDaftarFile({ ...(await bundleRepo.readAll()), now: Date.now(), appVersion: dayId(Date.now()) });
  const writable = await (await handle.getFileHandle(FILE_NAME, { create: true })).createWritable();
  await writable.write(new Blob([JSON.stringify(file)], { type: 'application/json' }));
  await writable.close();
  return true;
}

export async function chooseAutosaveFolder(): Promise<boolean> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) return false;
  try {
    const handle = await picker.call(window, { mode: 'readwrite' });
    await settingsRepo.set(SETTING_KEYS.autosave, handle);
    return await writeAutosave();
  } catch {
    return false; // the user dismissed the picker
  }
}

export async function reconnectAutosave(): Promise<boolean> {
  const handle = await loadHandle().catch(() => null);
  if (!handle?.requestPermission) return false;
  return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted' && (await writeAutosave());
}

export async function stopAutosave(): Promise<void> {
  await settingsRepo.set(SETTING_KEYS.autosave, null);
}

/** Debounced writer driven by page changes; returns a stop function. A failed write is retried on the next change. */
export function startAutosave(): () => void {
  if (!isAutosaveSupported()) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stopStore = useWorkspaceStore.subscribe((state, previous) => {
    if (state.pages === previous.pages) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void writeAutosave().catch(() => undefined), WRITE_DEBOUNCE_MS);
  });
  return () => {
    stopStore();
    if (timer !== null) clearTimeout(timer);
  };
}
