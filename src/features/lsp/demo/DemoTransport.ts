import DemoServerWorker from './demoServer.worker.ts?worker&inline';
import { decodeBytes } from '@/features/editor/io/encoding';
import { toFileUri } from '@/platform/path';
import type { FileSystemService, LanguageServerLaunch, LspTransport, Unsubscribe } from '@/platform/types';

const SKIP = new Set(['bin', 'obj', '.git', 'node_modules', '.vs', '.idea']);

/**
 * DEMO — heuristic. Host side of the in-browser demo language server: owns the Web Worker, forwards one JSON-RPC message
 * per call and acts as the server's "file system" (the worker cannot read the virtual FS, so this class feeds it the
 * workspace's .cs files and keeps them fresh from `didChangeWatchedFiles` / `didClose`).
 */
export class DemoTransport implements LspTransport {
  private worker: Worker | null = null;
  private fs: FileSystemService | null = null;
  private readonly msgs = new Set<(j: string) => void>();
  private readonly logs = new Set<(l: string, s: 'stderr' | 'info') => void>();
  private readonly exits = new Set<(c: number | null) => void>();

  async start(l: LanguageServerLaunch): Promise<void> {
    const services = await import('@/app/services');
    this.fs = (await services.platformReady).fs;
    const w = new DemoServerWorker();
    this.worker = w;
    w.onmessage = (e: MessageEvent<{ type: string; json?: string }>) => {
      if (e.data.type === 'rpc' && e.data.json) this.msgs.forEach((cb) => cb(e.data.json as string));
    };
    w.onerror = (ev) => {
      this.logs.forEach((cb) => cb(`worker error: ${ev.message}`, 'stderr'));
      this.exits.forEach((cb) => cb(1));
    };
    this.logs.forEach((cb) => cb(`DEMO — heuristic language server started in a Web Worker (workspace ${l.cwd})`, 'info'));
    const files = await this.scan(l.cwd);
    w.postMessage({ type: 'files', files });
    this.logs.forEach((cb) => cb(`indexed ${files.length} .cs files`, 'info'));
  }

  send(json: string): void {
    this.worker?.postMessage({ type: 'rpc', json });
    if (json.includes('"workspace/didChangeWatchedFiles"') || json.includes('"textDocument/didClose"')) void this.mirror(json);
  }
  onMessage(cb: (json: string) => void): Unsubscribe {
    this.msgs.add(cb);
    return () => void this.msgs.delete(cb);
  }
  onLog(cb: (line: string, stream: 'stderr' | 'info') => void): Unsubscribe {
    this.logs.add(cb);
    return () => void this.logs.delete(cb);
  }
  onExit(cb: (code: number | null) => void): Unsubscribe {
    this.exits.add(cb);
    return () => void this.exits.delete(cb);
  }
  async stop(): Promise<void> {
    this.worker?.terminate();
    this.worker = null;
  }
  pid(): number | undefined {
    return undefined;
  }
  /** Dev tool: kills the worker as if the server process crashed. */
  simulateCrash(): void {
    this.worker?.terminate();
    this.worker = null;
    this.exits.forEach((cb) => cb(139));
  }

  private async readText(path: string): Promise<string | null> {
    try {
      return decodeBytes(await (this.fs as FileSystemService).readBytes(path)).text;
    } catch {
      return null;
    }
  }

  private async scan(root: string): Promise<{ uri: string; text: string }[]> {
    const out: { uri: string; text: string }[] = [];
    const fs = this.fs as FileSystemService;
    const walk = async (dir: string, depth: number, inObj = false): Promise<void> => {
      if (depth > 8 || out.length >= 1000) return;
      for (const e of await fs.readDir(dir).catch(() => [])) {
        // `obj/**/*.g.cs` (simulated markup-compile output) is indexed so XAML-generated members resolve; everything else in bin/obj stays out.
        if (e.kind === 'dir' && (!SKIP.has(e.name) || e.name === 'obj' || (inObj && e.name !== 'bin'))) await walk(e.path, depth + 1, inObj || e.name === 'obj');
        else if (e.kind === 'file' && e.name.endsWith('.cs') && (!inObj || /\.g(\.i)?\.cs$/i.test(e.name))) {
          const text = await this.readText(e.path);
          if (text !== null) out.push({ uri: toFileUri(e.path), text });
        }
      }
    };
    await walk(root, 0);
    return out;
  }

  private async mirror(json: string): Promise<void> {
    const msg = JSON.parse(json) as { method: string; params: { textDocument?: { uri: string }; changes?: { uri: string; type: number }[] } };
    const targets = msg.method === 'textDocument/didClose' ? [{ uri: msg.params.textDocument?.uri ?? '', type: 2 }] : (msg.params.changes ?? []);
    for (const t of targets) {
      if (!t.uri.endsWith('.cs')) continue;
      const path = decodeURIComponent(new URL(t.uri).pathname).replace(/^\/([A-Za-z]:)/, '$1');
      const text = t.type === 3 ? null : await this.readText(path);
      this.worker?.postMessage({ type: 'file-changed', uri: t.uri, text });
    }
  }
}
