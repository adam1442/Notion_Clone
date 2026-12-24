// Per-shader preview state: `.kekenik/shader-preview.json` in a workspace, else the application store.
import { join } from '@/platform/path';
import type { FileSystemService, KeyValueStore } from '@/platform/types';

export interface PreviewState {
  values: Record<string, number[]>;
  /** Sampler name → `black` | `white` | `noise` | image path (workspace-relative inside a workspace). */
  textures: Record<string, string>;
  speed: number;
  scale: number;
}

export const DEFAULT_STATE: PreviewState = { values: {}, textures: {}, speed: 1, scale: 1 };
export const PREVIEW_FILE = 'shader-preview.json';
const STORE_KEY = 'glsl.preview';
const MAX_FILES = 200;

interface Document {
  version: 1;
  files: Record<string, PreviewState>;
}

export interface PersistEnv {
  fs: FileSystemService;
  store: KeyValueStore;
  root: string | null;
}

const keyOf = (env: PersistEnv, path: string): string => (env.root && path.startsWith(`${env.root}/`) ? path.slice(env.root.length + 1) : path);
const inWorkspace = (env: PersistEnv, path: string): boolean => Boolean(env.root) && keyOf(env, path) !== path;

/** Workspace files are data from strangers: keep only values of the expected shape. */
export function sanitize(value: unknown): PreviewState {
  const v = (typeof value === 'object' && value ? value : {}) as Partial<PreviewState>;
  const number = (x: unknown, fallback: number, min: number, max: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fallback);
  return {
    values: Object.fromEntries(Object.entries(v.values ?? {}).filter(([, a]) => Array.isArray(a) && a.length <= 16 && a.every((n) => Number.isFinite(n)))),
    textures: Object.fromEntries(Object.entries(v.textures ?? {}).filter(([, t]) => typeof t === 'string' && !/^[a-z][a-z0-9+.-]+:/i.test(t) && !t.split(/[\\/]/).includes('..'))),
    speed: number(v.speed, 1, 0.1, 8),
    scale: number(v.scale, 1, 0.25, 2),
  };
}

async function readDocument(env: PersistEnv, workspace: boolean): Promise<Document> {
  try {
    const raw = workspace
      ? (JSON.parse(new TextDecoder().decode(await env.fs.readBytes(join(env.root!, '.kekenik', PREVIEW_FILE)))) as Document)
      : await env.store.get<Document>(STORE_KEY);
    return { version: 1, files: raw?.files && typeof raw.files === 'object' ? raw.files : {} };
  } catch {
    return { version: 1, files: {} };
  }
}

export async function loadState(env: PersistEnv, path: string): Promise<PreviewState> {
  const document = await readDocument(env, inWorkspace(env, path));
  return sanitize(document.files[keyOf(env, path)]);
}

export async function saveState(env: PersistEnv, path: string, state: PreviewState): Promise<void> {
  const workspace = inWorkspace(env, path);
  const document = await readDocument(env, workspace);
  document.files[keyOf(env, path)] = state;
  document.files = Object.fromEntries(Object.entries(document.files).slice(-MAX_FILES));
  if (!workspace) return env.store.set(STORE_KEY, document);
  await env.fs.mkdir(join(env.root!, '.kekenik'), true);
  await env.fs.writeBytes(join(env.root!, '.kekenik', PREVIEW_FILE), new TextEncoder().encode(`${JSON.stringify(document, null, 2)}\n`), { atomic: true });
}
