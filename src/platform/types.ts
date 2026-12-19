export type Unsubscribe = () => void;
export interface Disposable { dispose(): void }

export interface FileStat { path: string; kind: 'file' | 'dir' | 'symlink'; size: number; mtimeMs: number; readonly?: boolean }
export interface DirEntry { name: string; path: string; kind: FileStat['kind']; size: number; mtimeMs: number }
export type FsChange = { type: 'created' | 'modified' | 'deleted' | 'renamed'; path: string; oldPath?: string };

export interface FileSystemService {
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, data: Uint8Array, opts?: { atomic?: boolean }): Promise<void>;
  stat(path: string): Promise<FileStat | null>;
  readDir(path: string): Promise<DirEntry[]>;
  mkdir(path: string, recursive?: boolean): Promise<void>;
  remove(path: string, opts?: { recursive?: boolean; toTrash?: boolean }): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  watch(root: string, onChange: (batch: FsChange[]) => void, opts?: { ignore?: string[] }): Promise<Unsubscribe>;
}

export interface SpawnOptions { command: string; args: string[]; cwd?: string; env?: Record<string, string>; killTreeOnExit?: boolean }
export interface ProcessHandle {
  id: string; pid?: number;
  write(data: Uint8Array | string): Promise<void>;
  kill(tree?: boolean): Promise<void>;
  onStdout(cb: (chunk: Uint8Array) => void): Unsubscribe;
  onStderr(cb: (chunk: Uint8Array) => void): Unsubscribe;
  onExit(cb: (code: number | null) => void): Unsubscribe;
  exited: Promise<number | null>;
}
export interface ProcessService {
  spawn(o: SpawnOptions): Promise<ProcessHandle>;
  run(o: SpawnOptions & { timeoutMs?: number }): Promise<{ code: number | null; stdout: string; stderr: string }>;
  which(cmd: string): Promise<string | null>;
}

export interface ShellProfile { id: string; name: string; command: string; args: string[] }
export interface PtyOptions { shell: string; args?: string[]; cwd?: string; env?: Record<string, string>; cols: number; rows: number; /** Desktop: start PowerShell / cmd in UTF-8 (default true). */ utf8?: boolean }
export interface PtyHandle {
  id: string; /** OS process id when known (shown in the Services window). */ pid?: number; write(data: string): void; resize(cols: number, rows: number): void; kill(): void;
  onData(cb: (d: string) => void): Unsubscribe; onExit(cb: (code: number | null) => void): Unsubscribe;
}
export interface PtyService { create(o: PtyOptions): Promise<PtyHandle>; detectShells(): Promise<ShellProfile[]> }

export interface LanguageServerLaunch { serverId: string; command: string; args: string[]; cwd: string; env: Record<string, string> }
export interface LspTransport {
  start(l: LanguageServerLaunch): Promise<void>;
  send(json: string): void;                         // one JSON-RPC message; framing is the host's job
  onMessage(cb: (json: string) => void): Unsubscribe;
  onLog(cb: (line: string, stream: 'stderr' | 'info') => void): Unsubscribe;
  onExit(cb: (code: number | null) => void): Unsubscribe;
  stop(): Promise<void>;
  pid(): number | undefined;
}
export type LspServerId = 'roslyn' | 'csharp-ls';
export type LspInstallState = 'not-installed' | 'downloading' | 'extracting' | 'ready' | 'failed' | 'cancelled';
export interface LspInstallStatus { serverId: LspServerId; state: LspInstallState; version?: string | null; /** Roslyn: the .dll; csharp-ls: the .exe. */ path?: string | null; receivedBytes: number; totalBytes: number; message: string; error?: string | null }
/** Native hosts install language servers into the portable `data/tools/` folder (absent in the browser preview). */
export interface LspProvisioner {
  status(serverId: LspServerId): Promise<LspInstallStatus>;
  install(serverId: LspServerId, o?: { force?: boolean; dotnetPath?: string; signal?: AbortSignal; onProgress?: (s: LspInstallStatus) => void }): Promise<LspInstallStatus>;
  cancel(serverId: LspServerId): Promise<void>;
}
export interface LanguageServerHost { createTransport(kind: 'native' | 'demo'): LspTransport; readonly provisioner?: LspProvisioner }

export interface SearchQuery { root: string; pattern: string; isRegex: boolean; caseSensitive: boolean; wholeWord: boolean; include?: string[]; exclude?: string[]; respectGitignore: boolean; maxResults: number; /** Skip files larger than this (bytes). Optional: backends default to 2 MB. */ maxFileSize?: number; /** Additive (10I): the pattern may span lines (`\n` in the text or regex). Whole-file matching; `SearchMatch.length` then counts `\n` as one char and `preview` is the first line. Backends that ignore it only find single-line matches. */ multiline?: boolean }
export interface SearchMatch { path: string; line: number; column: number; length: number; preview: string }
export interface SearchService {
  findInFiles(q: SearchQuery, signal: AbortSignal): AsyncIterable<SearchMatch[]>;
  listFiles(root: string, opts: { exclude?: string[]; respectGitignore: boolean }, signal: AbortSignal): AsyncIterable<string[]>;
}

/** One process of a sampled tree (Live Performance Monitor). `cpu` is percent of ONE core; `threads` is absent when the host cannot report it. */
export interface ProcessStat { pid: number; parent?: number | null; name: string; cpu: number; workingSet: number; privateBytes: number; threads?: number | null }
export interface ProcessStats { cpuCount: number; procs: ProcessStat[] }

export interface SystemService {
  readonly capabilities: { nativeFs: boolean; nativePty: boolean; nativeLsp: boolean };
  info(): Promise<{ os: 'windows' | 'linux' | 'macos' | 'web'; arch: string; appDataDir: string; exeDir: string; portable: boolean; homeDir: string }>;
  memory(): Promise<{ appBytes: number; childBytes: Record<string, number>; totalBytes: number; freeBytes: number }>;
  /** Per-process CPU / memory of the trees rooted at `pids` (optional: older hosts lack it). The first call returns cpu = 0. */
  processStats?(pids: number[]): Promise<ProcessStats>;
  env(): Promise<Record<string, string>>;
  openExternal(url: string): Promise<void>;
  revealInOsExplorer(path: string): Promise<void>;
}
export interface DialogService { pickFolder(o?: { title?: string }): Promise<string | null>; pickFile(o?: { title?: string; filters?: { name: string; extensions: string[] }[] }): Promise<string | null>; saveAs(o?: { defaultPath?: string }): Promise<string | null> }
export interface WindowService { minimize(): Promise<void>; toggleMaximize(): Promise<void>; close(): Promise<void>; isMaximized(): Promise<boolean>; onMaximizedChange(cb: (m: boolean) => void): Unsubscribe; setTitle(t: string): Promise<void> }
export interface HttpService { request(o: { url: string; method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }): Promise<{ status: number; headers: Record<string, string>; body: string }> }
export interface KeyValueStore { get<T>(key: string): Promise<T | undefined>; set<T>(key: string, v: T): Promise<void>; delete(key: string): Promise<void> }

/** Portable self-update (desktop only; absent in the browser preview). See docs/UPDATES.md. */
export interface UpdaterService {
  /** HTTPS download into `<data>/cache/updates/` with progress, size cap and cancellation (abort => native cancel). */
  download(o: { url: string; dest: string; maxBytes: number; onProgress(p: { received: number; total: number }): void; signal?: AbortSignal }): Promise<{ size: number }>;
  /** Extracts the staged ZIP and starts the detached helper. The caller must close the app afterwards. Resolves with the log path. */
  apply(stagedZip: string): Promise<string>;
}

export interface Platform { updater?: UpdaterService; fs: FileSystemService; process: ProcessService; pty: PtyService; lsp: LanguageServerHost; search: SearchService; system: SystemService; dialog: DialogService; window: WindowService; http: HttpService; store: KeyValueStore }
