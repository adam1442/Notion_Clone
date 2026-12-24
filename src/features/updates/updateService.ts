import { create } from 'zustand';
import { BUILD_STAMP } from '@/app/buildStamp';
import { APP_VERSION } from '@/app/version';
import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { compareVersions, parseCertutilHash, parseManifest, resolveManifestUrl, type UpdateManifest } from './semver';

export type UpdatePhase = 'idle' | 'checking' | 'uptodate' | 'available' | 'downloading' | 'verifying' | 'ready' | 'applying' | 'error';

export interface UpdateState {
  phase: UpdatePhase;
  manifest?: UpdateManifest;
  /** The manifest is OLDER than the running app (only reported for manual checks; needs explicit confirmation). */
  downgrade: boolean;
  progress: { received: number; total: number };
  stagedPath?: string;
  error?: string;
  checkedAt?: number;
}

export const useUpdates = create<UpdateState>(() => ({ phase: 'idle', downgrade: false, progress: { received: 0, total: 0 } }));
const set = (p: Partial<UpdateState>): void => useUpdates.setState(p);
const fail = (error: string): void => set({ phase: 'error', error });

let controller: AbortController | null = null;

/** Background checks run at most this often (a manual check is always possible). */
const AUTO_CHECK_INTERVAL_MS = 6 * 3600 * 1000;

export const updateChannel = (): string => getSetting<string>('updates.channel') || 'stable';

/** Fetches latest.json through HttpService and classifies it. `silent` = background check (no downgrades, honours “skip”). */
export async function checkForUpdates(o: { silent?: boolean } = {}): Promise<void> {
  const cur = useUpdates.getState().phase;
  if (cur === 'checking' || cur === 'downloading' || cur === 'verifying' || cur === 'applying') return;
  const u = resolveManifestUrl(getSetting<string>('updates.manifestUrl'), updateChannel());
  if (!u.url) { if (!o.silent) fail(u.error ?? 'No manifest URL.'); return; }
  set({ phase: 'checking', error: undefined });
  try {
    const res = await platform().http.request({ url: u.url, method: 'GET', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' }, timeoutMs: 20000 });
    useSettings.getState().setValue('updates.lastCheck', Date.now(), 'app');
    if (res.status !== 200) return void (o.silent ? set({ phase: 'idle' }) : fail(res.status === 404 ? 'No release with a latest.json has been published yet (HTTP 404).' : `The update server answered HTTP ${res.status}.`));
    const parsed = parseManifest(res.body, u.url);
    if (!parsed.manifest) return void (o.silent ? set({ phase: 'idle' }) : fail(parsed.error ?? 'Invalid manifest.'));
    const m = parsed.manifest;
    const cmp = compareVersions(m.version, APP_VERSION) ?? 0;
    const skipped = getSetting<string>('updates.skippedVersion') === m.version;
    if (cmp === 0 || (cmp < 0 && o.silent) || (o.silent && skipped)) return void set({ phase: o.silent ? 'idle' : 'uptodate', manifest: m, checkedAt: Date.now() });
    set({ phase: 'available', manifest: m, downgrade: cmp < 0, checkedAt: Date.now(), progress: { received: 0, total: m.size } });
    if (o.silent) {
      notify({ kind: 'info', title: `Kekenik Code ${m.version} is available`, group: 'general', timeoutMs: 0, actions: [{ label: 'View…', run: () => void import('./UpdateDialog').then((d) => d.showUpdateDialog()) }] });
    }
  } catch (e) {
    if (o.silent) set({ phase: 'idle' });
    else fail(`Could not reach the update server: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function sha256File(path: string): Promise<string> {
  const p = platform();
  if (p.system.capabilities.nativeFs) {
    const r = await p.process.run({ command: 'certutil', args: ['-hashfile', path.replace(/\//g, '\\'), 'SHA256'], timeoutMs: 180000 });
    const h = parseCertutilHash(r.stdout);
    if (!h) throw new Error('Could not compute the SHA-256 of the download (certutil failed).');
    return h;
  }
  const bytes = await p.fs.readBytes(path); // only reached without a native file system, where the whole file fits in memory
  const digest = await crypto.subtle.digest('SHA-256', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function downloadUpdate(): Promise<void> {
  const m = useUpdates.getState().manifest;
  if (!m) return;
  const p = platform();
  if (!p.updater) return fail('Downloading and applying updates is only available in the desktop app.');
  const maxBytes = Math.max(10, getSetting<number>('updates.maxDownloadMb')) * 1048576;
  if (m.size > maxBytes) return fail(`The update is ${Math.round(m.size / 1048576)} MB, more than the allowed maximum (${Math.round(maxBytes / 1048576)} MB, Settings ▸ Updates).`);
  const info = await p.system.info();
  const dest = join(info.appDataDir, 'cache', 'updates', `KekenikCode-${m.version.replace(/[^0-9A-Za-z.-]/g, '_')}.zip`);
  controller = new AbortController();
  const signal = controller.signal;
  set({ phase: 'downloading', error: undefined, progress: { received: 0, total: m.size } });
  try {
    await p.updater.download({ url: m.url, dest, maxBytes: Math.min(maxBytes, m.size), signal, onProgress: (pr) => set({ progress: pr.total > 0 ? pr : { received: pr.received, total: m.size } }) });
    set({ phase: 'verifying' });
    const st = await p.fs.stat(dest);
    if (!st || st.size !== m.size) throw new Error(`The downloaded file has the wrong size (${st?.size ?? 0} instead of ${m.size} bytes).`);
    const hash = await sha256File(dest);
    if (hash !== m.sha256) {
      await p.fs.remove(dest).catch(() => undefined);
      throw new Error('The SHA-256 of the download does not match the manifest. The file was deleted.');
    }
    set({ phase: 'ready', stagedPath: dest });
  } catch (e) {
    await p.fs.remove(dest + '.part').catch(() => undefined);
    if (signal.aborted) set({ phase: 'available', error: undefined, progress: { received: 0, total: m.size } });
    else fail(e instanceof Error ? e.message : String(e));
  } finally {
    controller = null;
  }
}

export const cancelDownload = (): void => controller?.abort();

/** Starts the detached helper and closes the app. The caller has already asked for confirmation. */
export async function applyUpdate(): Promise<void> {
  const { stagedPath } = useUpdates.getState();
  const p = platform();
  if (!stagedPath || !p.updater) return;
  set({ phase: 'applying', error: undefined });
  try {
    const log = await p.updater.apply(stagedPath);
    notify({ kind: 'info', title: 'Installing the update', message: `The app closes now and restarts by itself. Log: ${log}`, timeoutMs: 8000 });
    await p.window.close();
    // Still alive after a while = the user answered "Cancel" in the unsaved-changes prompt. The helper keeps waiting for
    // the process to exit, so the update is installed as soon as the app is closed later on.
    setTimeout(() => {
      if (useUpdates.getState().phase !== 'applying') return;
      set({ phase: 'ready' });
      notify({ kind: 'info', title: 'Update is ready', message: 'It will be installed automatically as soon as you close Kekenik Code (within one hour).', timeoutMs: 10000 });
    }, 8000);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

export function skipVersion(): void {
  const m = useUpdates.getState().manifest;
  if (m) useSettings.getState().setValue('updates.skippedVersion', m.version, 'app');
  set({ phase: 'idle' });
}

/**
 * A test build of an unmerged branch must not nudge the tester to replace it with an official release, which would not
 * contain what is being tested. “Check for Updates” still works when asked for.
 */
export const isBranchPreview = (branch: string): boolean => /^(feature|agent)\//.test(branch);

/** One-shot background check (called once, shortly after start; never a timer loop). */
export function autoCheckIfDue(): void {
  if (isBranchPreview(BUILD_STAMP.branch)) return;
  if (!getSetting<boolean>('updates.autoCheck')) return;
  if (getSetting<boolean>('system.powerSave') || document.visibilityState === 'hidden') return;
  const last = getSetting<number>('updates.lastCheck');
  if (Date.now() - last < AUTO_CHECK_INTERVAL_MS) return;
  void checkForUpdates({ silent: true });
}
