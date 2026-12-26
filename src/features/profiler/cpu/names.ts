import type { Method, ThreadRow } from '../host/protocol';

/**
 * Defensive clean-up of compiler-generated names. The host already turns `<Load>d__3.MoveNext` into `Load (async)`; this keeps the
 * UI readable if an older cache or a rare shape slips through. `Method.rawName` always keeps the original text.
 */
export function cleanName(name: string): string {
  return name
    .replace(/<>c__DisplayClass\d+_\d+\.<([^>]+)>b__\d+(?:_\d+)?/g, '$1 (lambda)')
    .replace(/<>c\.<([^>]+)>b__\d+(?:_\d+)?/g, '$1 (lambda)')
    .replace(/<([^>]+)>d__\d+\.MoveNext/g, '$1 (async)')
    .replace(/<([^>]+)>g__(\w+)\|\d+(?:_\d+)?/g, '$1 › $2 (local function)');
}

export interface FriendlyName {
  /** Dimmed prefix, with its trailing dot ("MyApp.Reports."), or "". */
  namespace: string;
  /** `Type.Method` as the host prettified it. */
  name: string;
  /** Everything in one string (copy, search, tooltips). */
  full: string;
}

export function friendlyName(m: Pick<Method, 'name' | 'namespace' | 'rawName'>): FriendlyName {
  const name = cleanName(m.name || m.rawName || '?');
  const namespace = m.namespace ? `${m.namespace}.` : '';
  return { namespace, name, full: namespace + name };
}

export type ThreadKind = 'ui' | 'main' | 'pool' | 'idle' | 'other';

/** Kind of a thread for the badge. A thread that was only ever idle is "idle". */
export function threadKind(t: Pick<ThreadRow, 'isUi' | 'isMain' | 'isThreadPool' | 'samples' | 'idleSamples'>): ThreadKind {
  if (t.isUi) return 'ui';
  if (t.samples > 0 && t.idleSamples >= t.samples) return 'idle';
  if (t.isMain) return 'main';
  if (t.isThreadPool) return 'pool';
  return 'other';
}

/** Source path for the editor: forward slashes, never a `file://` URL. Persian / non-ASCII names pass through untouched. */
export const editorPath = (file: string): string => file.replace(/\\/g, '/');
