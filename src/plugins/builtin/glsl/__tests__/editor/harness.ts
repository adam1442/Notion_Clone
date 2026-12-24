// Headless editor: real Monaco (jsdom) + the real integration + the real worker server, connected in-process.
import type * as Monaco from 'monaco-editor';
import type { Transport } from '../../editor/client';
import type { GlslHost } from '../../editor/host';
import type { FromServer, MarkerDto, ServerSettings, ToServer, FileEditDto } from '../../editor/protocol';
import { DEFAULT_SERVER_SETTINGS, GlslServer } from '../../editor/server';

export function stubBrowser(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  const w = window as unknown as Record<string, unknown>;
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  w.matchMedia = matchMedia;
  g.matchMedia = matchMedia;
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  g.ResizeObserver = Observer;
  g.CSS = { escape: (s: string) => s, supports: () => false };
  (document as unknown as Record<string, unknown>).queryCommandSupported = () => false;
}

/** The real server behind asynchronous message passing, like a worker. */
export function loopbackTransport(log: { created: number; terminated: number }): Transport & { crash(reason: string): void } {
  let listener: (m: FromServer) => void = () => {};
  let crashed: (reason: string) => void = () => {};
  let alive = true;
  const server = new GlslServer({ post: (m) => void setTimeout(() => alive && listener(m), 0) });
  log.created++;
  return {
    post: (m: ToServer) => void setTimeout(() => alive && server.handle(structuredClone(m)), 0),
    onMessage: (l) => (listener = l),
    onCrash: (l) => (crashed = l),
    terminate() {
      alive = false;
      log.terminated++;
      server.dispose();
    },
    crash: (reason) => crashed(reason),
  };
}

export interface FakeHost extends GlslHost {
  files: Map<string, string>;
  problems: Map<string, readonly MarkerDto[]>;
  statuses: Map<string, { target: string; errors: number; warnings: number }>;
  appliedEdits: FileEditDto[];
  workers: { created: number; terminated: number };
  flags: Record<string, boolean>;
  server: ServerSettings;
  root: string | null;
  trusted: boolean;
}

export function fakeHost(monaco: typeof Monaco): FakeHost {
  const files = new Map<string, string>();
  const host: FakeHost = {
    monaco,
    files,
    problems: new Map(),
    statuses: new Map(),
    appliedEdits: [],
    workers: { created: 0, terminated: 0 },
    flags: { 'inlayHints.parameter': true, semanticHighlighting: true },
    server: { ...DEFAULT_SERVER_SETTINGS, delayMs: 5 },
    root: '/ws',
    trusted: true,
    createTransport: () => loopbackTransport(host.workers),
    pathOf: (model) => model.uri.path,
    uriOf: (path) => monaco.Uri.file(path),
    workspaceRoot: () => host.root,
    isTrusted: () => host.trusted,
    includePaths: () => [],
    read: async (path) => files.get(path) ?? null,
    publishMarkers: (model, markers) => monaco.editor.setModelMarkers(model, 'glsl', markers),
    setProblems: (path, markers) => void (markers.length ? host.problems.set(path, markers) : host.problems.delete(path)),
    settings: () => host.server,
    flag: (key) => host.flags[key] ?? false,
    formatPreferences: () => ({ braceStyle: 'allman', maxBlankLines: 1, alignConsecutiveAssignments: false, indentDirectives: false }),
    finalNewline: () => true,
    defaultTarget: () => ({}),
    listDir: async (dir) => [...files.keys()].filter((p) => p.slice(0, p.lastIndexOf('/')) === dir).map((path) => ({ path, directory: false })),
    readWorkspaceFile: async (name) => files.get(`/ws/.kekenik/${name}`) ?? null,
    writeWorkspaceFile: async (name, text) => void files.set(`/ws/.kekenik/${name}`, text),
    applyFileEdits: async (_label, edits) => void host.appliedEdits.push(...edits),
    openFile: () => {},
    showText: () => {},
    status: (uri, value) => void (value ? host.statuses.set(uri, value) : host.statuses.delete(uri)),
    warn: () => {},
    notice: () => {},
  };
  return host;
}

export async function until<T>(read: () => T | undefined | null | false, what = 'condition', timeoutMs = 8000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}
