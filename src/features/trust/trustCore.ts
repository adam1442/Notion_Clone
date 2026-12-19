/**
 * Workspace Trust — state + the central guard (`requireTrust`).
 *
 * Model (docs/WORKSPACE_TRUST.md): a workspace is trusted when its root lies under an entry of
 * `trust.trustedPaths` (longest-prefix match, case-insensitive for Windows paths), when Workspace Trust is
 * switched off, or (browser preview only) when it is the demo workspace. Everything else is “restricted”.
 *
 * The trust settings are read from the APP layer only (`appValues`): a workspace-level settings file can never
 * switch trust on, because workspace values are untrusted input.
 */
import { create } from 'zustand';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';

export const K_ENABLED = 'security.workspaceTrust.enabled';
export const K_PROMPT = 'security.workspaceTrust.startupPrompt';
export const K_PATHS = 'trust.trustedPaths';
export const K_RESTRICTED = 'trust.restrictedPaths';

export type StartupPrompt = 'always' | 'untrustedOnly' | 'never';
export type TrustReason = 'disabled' | 'trusted-path' | 'demo' | 'no-folder' | 'restricted';

export interface TrustState { root?: string; trusted: boolean; reason: TrustReason; matched?: string }

/** Thrown by every service that refuses to run in Restricted Mode. The message is user-facing. */
export class TrustError extends Error {
  readonly code = 'ETRUST';
  constructor(readonly what: string) {
    super(`Requires a trusted workspace: ${what} is disabled in Restricted Mode.`);
    this.name = 'TrustError';
  }
}

/** Comparison key: forward slashes, no trailing slash; lower-cased for drive-letter / UNC paths (Windows is case-insensitive). */
export function trustKey(p: string): string {
  const s = p.replace(/\\/g, '/').replace(/\/+$/, '');
  return /^([a-z]:|\/\/)/i.test(s) ? s.toLowerCase() : s;
}

/** Longest trusted entry that contains `path` (or equals it). Pure; used by the settings page and the Node checks. */
export function matchTrusted(path: string, list: readonly string[]): string | null {
  const k = trustKey(path);
  let best: string | null = null;
  let bestLen = -1;
  for (const entry of list) {
    const e = trustKey(entry);
    if (!e) continue;
    if ((k === e || k.startsWith(`${e}/`)) && e.length > bestLen) { best = entry; bestLen = e.length; }
  }
  return best;
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

export interface TrustConfig { enabled: boolean; prompt: StartupPrompt; paths: string[]; restricted: string[] }

export function trustConfig(): TrustConfig {
  const v = useSettings.getState().appValues;
  const prompt = v[K_PROMPT];
  return {
    enabled: v[K_ENABLED] !== false,
    prompt: prompt === 'untrustedOnly' || prompt === 'never' ? prompt : 'always',
    paths: strArr(v[K_PATHS]),
    restricted: strArr(v[K_RESTRICTED]),
  };
}

const IS_WEB = typeof window !== 'undefined' && !(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
/** Browser preview only: `?restricted` makes the demo workspace untrusted so Restricted Mode can be tried. */
const demoRestricted = (): boolean => typeof location !== 'undefined' && /[?&]restricted\b/.test(location.search);

export function evaluateTrust(root: string | undefined, cfg: TrustConfig = trustConfig()): Pick<TrustState, 'trusted' | 'reason' | 'matched'> {
  if (!cfg.enabled) return { trusted: true, reason: 'disabled' };
  if (!root) return { trusted: false, reason: 'no-folder' };
  if (IS_WEB && !demoRestricted() && trustKey(root).startsWith('c:/demo')) return { trusted: true, reason: 'demo' };
  const m = matchTrusted(root, cfg.paths);
  return m ? { trusted: true, reason: 'trusted-path', matched: m } : { trusted: false, reason: 'restricted' };
}

export const useTrust = create<TrustState>(() => ({ trusted: false, reason: 'no-folder' }));

let bypass = 0;
/** True when execution features may run now. */
export const isTrusted = (): boolean => bypass > 0 || useTrust.getState().trusted;

/**
 * Runs `fn` with the guard open. ONLY for user-initiated actions that create a brand-new folder from the Welcome
 * screen (New Project: `dotnet new`). Not re-entrant per task: concurrent work shares the window (documented limit).
 */
export async function runWithTrustBypass<T>(fn: () => Promise<T>): Promise<T> {
  bypass++;
  try { return await fn(); } finally { bypass--; }
}

let tracking = false;
export function recomputeTrust(): void {
  const root = useWorkspace.getState().root;
  const next = { root, ...evaluateTrust(root) };
  const cur = useTrust.getState();
  if (cur.root === next.root && cur.trusted === next.trusted && cur.reason === next.reason && cur.matched === next.matched) return;
  useTrust.setState(next);
}

/** Idempotent. Keeps `useTrust` in sync with the open folder and the app-level trust settings. */
export function startTrustTracking(): void {
  if (tracking) return;
  tracking = true;
  recomputeTrust();
  useWorkspace.subscribe((s, p) => { if (s.root !== p.root) recomputeTrust(); });
  useSettings.subscribe((s, p) => { if (s.appValues !== p.appValues) recomputeTrust(); });
}

export function setAppList(key: string, list: string[]): void {
  useSettings.getState().setValue(key, list, 'app');
}

export function addTrustedPath(path: string): void {
  const cfg = trustConfig();
  const k = trustKey(path);
  if (!cfg.paths.some((p) => trustKey(p) === k)) setAppList(K_PATHS, [...cfg.paths, path.replace(/\\/g, '/').replace(/(?<=.)\/+$/, '')]);
  setAppList(K_RESTRICTED, cfg.restricted.filter((p) => trustKey(p) !== k));
}

export function removeTrustedPath(path: string): void {
  const k = trustKey(path);
  setAppList(K_PATHS, trustConfig().paths.filter((p) => trustKey(p) !== k));
}

export function rememberRestricted(path: string): void {
  const cfg = trustConfig();
  const k = trustKey(path);
  if (!cfg.restricted.some((p) => trustKey(p) === k)) setAppList(K_RESTRICTED, [...cfg.restricted, path].slice(-200));
}

let lastToast = 0;
/** One consistent “Requires a trusted workspace” message with a Trust… shortcut (de-duplicated for 4 s). */
export function notifyRestricted(what: string): void {
  const now = Date.now();
  if (now - lastToast < 4000) return;
  lastToast = now;
  const hasRoot = !!useWorkspace.getState().root;
  notify({
    kind: 'warning',
    title: 'Requires a trusted workspace',
    message: hasRoot ? `${what} is disabled in Restricted Mode.` : `${what} needs an open folder that you trust. Open a folder first.`,
    group: 'general',
    timeoutMs: 7000,
    actions: hasRoot ? [{ label: 'Trust…', run: () => void import('./trustFlow').then((m) => m.trustCurrentWorkspace()) }] : undefined,
  });
}

/** Non-throwing check for UI code: shows the message and returns false when restricted. */
export function checkTrust(what: string): boolean {
  if (isTrusted()) return true;
  notifyRestricted(what);
  return false;
}

/** THE guard. Throws `TrustError` (and shows the message) when the workspace is not trusted. */
export function requireTrust(what: string): void {
  if (isTrusted()) return;
  notifyRestricted(what);
  throw new TrustError(what);
}

/** Tooltip / disabled reason for UI that is unavailable in Restricted Mode (empty string when allowed). */
export const restrictedReason = (what = 'This'): string => (isTrusted() ? '' : `${what} requires a trusted workspace (Restricted Mode).`);
