/**
 * Shared plumbing for the Tauri clients. This is the ONLY place that loads `@tauri-apps/api/core` and
 * `@tauri-apps/api/event`, and it does so with dynamic `import()` so that the browser preview never
 * evaluates (or even fetches, in multi-chunk builds) any Tauri code.
 */
import type { InvokeArgs, InvokeOptions } from '@tauri-apps/api/core';
import { FsError, type FsErrorCode } from '../errors';
import type { Unsubscribe } from '../types';

type CoreApi = typeof import('@tauri-apps/api/core');
type EventApi = typeof import('@tauri-apps/api/event');

let corePromise: Promise<CoreApi> | undefined;
let eventPromise: Promise<EventApi> | undefined;

export const loadCore = (): Promise<CoreApi> => (corePromise ??= import('@tauri-apps/api/core'));
export const loadEvent = (): Promise<EventApi> => (eventPromise ??= import('@tauri-apps/api/event'));

/** Rust commands reject with a plain string (`CODE: operation path: os error`). */
export function toError(e: unknown): Error {
  if (e instanceof Error) return e;
  if (typeof e === 'string') return new Error(e);
  if (e && typeof e === 'object' && 'message' in e) return new Error(String((e as { message: unknown }).message));
  return new Error(JSON.stringify(e));
}

const FS_CODES = /^(ENOENT|EEXIST|ENOTDIR|EISDIR|ENOTEMPTY|EINVAL|EPERM): /;

export function toFsError(e: unknown, path: string): Error {
  const err = toError(e);
  if (err instanceof FsError) return err;
  const m = FS_CODES.exec(err.message);
  return m ? new FsError(m[1] as FsErrorCode, path, err.message) : err;
}

export async function invoke<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  const { invoke: raw } = await loadCore();
  try {
    return await raw<T>(cmd, args, options);
  } catch (e) {
    throw toError(e);
  }
}

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter = (idCounter + 1) % 0x7fffffff;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------------------------
// base64 <-> bytes
// ---------------------------------------------------------------------------------------------

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let s = '';
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Event router: ONE Tauri listener per event name, fan-out by resource id.
// ---------------------------------------------------------------------------------------------

/**
 * Routes `{ id, ... }` payloads to the handler registered for that id. The underlying `listen()` is
 * installed with the first route and removed (unlisten) when the last route is removed, so a
 * finished process / watcher never leaves a listener behind. `add()` resolves only after the
 * native listener is active, which lets callers register routes BEFORE starting the Rust resource
 * (no lost first events).
 */
export class EventRouter<P extends { id: string }> {
  private readonly routes = new Map<string, (p: P) => void>();
  private installing: Promise<() => void> | undefined;

  constructor(private readonly event: string) {}

  async add(id: string, handler: (p: P) => void): Promise<Unsubscribe> {
    this.routes.set(id, handler);
    this.installing ??= loadEvent().then(({ listen }) => listen<P>(this.event, (e) => this.routes.get(e.payload.id)?.(e.payload)));
    try {
      await this.installing;
    } catch (e) {
      // Do not keep the handler (and its closure) or a permanently rejected installation around.
      this.routes.delete(id);
      this.installing = undefined;
      throw e;
    }
    return () => {
      if (this.routes.get(id) === handler) this.routes.delete(id);
      if (this.routes.size === 0) this.teardown();
    };
  }

  get size(): number {
    return this.routes.size;
  }

  private teardown(): void {
    const pending = this.installing;
    this.installing = undefined;
    void pending?.then((unlisten) => unlisten());
  }
}
