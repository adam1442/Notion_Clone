/** Domain types shared by parsers, CliGitService, FakeGitService and the UI. All paths repo-relative with `/` unless stated. */

export type ChangeKind = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'typechange' | 'untracked' | 'ignored' | 'conflicted';

export interface FileChange {
  path: string;
  /** Source path for renames/copies. */
  origPath?: string;
  /** Index (staged) status char or `.` */
  x: string;
  /** Working tree status char or `.` */
  y: string;
  kind: ChangeKind;
  /** Two-letter unmerged code (`UU`, `AA`, `DU` …) for conflicted entries. */
  conflict?: string;
}

export interface BranchHead {
  oid: string | null;
  /** null = detached HEAD */
  head: string | null;
  upstream?: string;
  ahead: number;
  behind: number;
}

export interface ParsedStatus {
  branch: BranchHead;
  changes: FileChange[];
}

export interface StatusResult extends ParsedStatus {
  /** True when `changes` was cut to the display cap. */
  truncated: boolean;
  totalCount: number;
  elapsedMs: number;
  /** True when untracked files were not collected (-uno). */
  untrackedHidden: boolean;
}

export type RefKind = 'head' | 'local' | 'remote' | 'tag';
export interface RefLabel {
  name: string;
  kind: RefKind;
  /** The checked-out branch (HEAD -> name). */
  current?: boolean;
}

export interface CommitInfo {
  hash: string;
  parents: string[];
  author: string;
  email: string;
  /** Author time, unix seconds. */
  time: number;
  refs: RefLabel[];
  subject: string;
  body: string;
}

export interface BranchInfo {
  /** Short name (`main`, `origin/main`). */
  name: string;
  remote?: string;
  isRemote: boolean;
  hash: string;
  current: boolean;
  upstream?: string;
  ahead: number;
  behind: number;
  gone: boolean;
  subject: string;
  time: number;
}

export interface TagInfo {
  name: string;
  hash: string;
  annotated: boolean;
  subject: string;
  time: number;
}

export interface RefsResult {
  branches: BranchInfo[];
  tags: TagInfo[];
}

export interface StashEntry {
  index: number;
  ref: string;
  hash: string;
  time: number;
  message: string;
  branch: string;
}

export interface RemoteInfo {
  name: string;
  fetchUrl: string;
  pushUrl: string;
}

export interface ChangedFile {
  /** A/M/D/R/C/T */
  status: string;
  path: string;
  origPath?: string;
  added: number | null;
  deleted: number | null;
  binary: boolean;
}

export interface CommitDetails {
  commit: CommitInfo;
  committer: string;
  committerEmail: string;
  committerTime: number;
  files: ChangedFile[];
}

export interface BlameLine {
  line: number;
  hash: string;
  author: string;
  time: number;
  summary: string;
}

export type OpKind = 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null;
export interface OpState {
  kind: OpKind;
  /** Number of unmerged paths, if known. */
  conflicts: number;
}

export interface LogQuery {
  limit: number;
  skip: number;
  /** Revision/branch to start from; undefined = HEAD. */
  rev?: string;
  all?: boolean;
  author?: string;
  since?: string;
  until?: string;
  text?: string;
  path?: string;
  follow?: boolean;
  /** `git log -L start,end:path` (1-based, inclusive). */
  lines?: { path: string; start: number; end: number };
}

export interface CommandLogEntry {
  id: number;
  time: number;
  cwd: string;
  command: string;
  code: number | null;
  ms: number;
  stderr: string;
  running: boolean;
  quiet: boolean;
}

export type ResetMode = 'soft' | 'mixed' | 'hard';

export type GitOp =
  | { t: 'stage'; paths: string[] }
  | { t: 'unstage'; paths: string[] }
  | { t: 'commit'; message: string; paths: string[]; amend?: boolean; signoff?: boolean; noVerify?: boolean; includeAll?: boolean }
  | { t: 'discard'; tracked: string[]; untracked: string[] }
  | { t: 'checkout'; ref: string; create?: boolean; start?: string; detach?: boolean }
  | { t: 'branchRename'; from: string; to: string }
  | { t: 'branchDelete'; name: string; force?: boolean; remote?: string }
  | { t: 'merge'; ref: string; noFf?: boolean }
  | { t: 'mergeAbort' }
  | { t: 'rebase'; onto: string }
  | { t: 'rebaseContinue' }
  | { t: 'rebaseAbort' }
  | { t: 'cherryPick'; hashes: string[] }
  | { t: 'cherryPickAbort' }
  | { t: 'revert'; hash: string }
  | { t: 'reset'; hash: string; mode: ResetMode }
  | { t: 'fetch'; remote?: string; prune?: boolean }
  | { t: 'pull'; strategy: 'merge' | 'rebase' | 'ff-only' }
  | { t: 'push'; remote?: string; branch?: string; setUpstream?: boolean; forceWithLease?: boolean; tags?: boolean }
  | { t: 'tagCreate'; name: string; rev: string; message?: string }
  | { t: 'tagDelete'; name: string }
  | { t: 'stashPush'; message: string; includeUntracked: boolean }
  | { t: 'stashApply'; index: number }
  | { t: 'stashPop'; index: number }
  | { t: 'stashDrop'; index: number }
  | { t: 'resolve'; path: string; side: 'ours' | 'theirs' }
  | { t: 'ignore'; path: string }
  | { t: 'remoteAdd'; name: string; url: string }
  | { t: 'remoteRemove'; name: string }
  /** Additive (10C): applies a single-file unified patch to the index only (`git apply --cached --recount`); used for hunk-level staging. */
  | { t: 'applyPatch'; patch: string; cached: true };

export interface OpResult {
  stdout: string;
  stderr: string;
  /** Merge-like operation stopped with conflicts (not an error). */
  conflicts?: boolean;
}

export class GitError extends Error {
  constructor(message: string, readonly stderr: string, readonly code: number | null, readonly auth = false, readonly command = '') {
    super(message);
    this.name = 'GitError';
  }
}

export interface Cancellable {
  readonly isCancellationRequested: boolean;
  onCancellationRequested(cb: () => void): () => void;
}

export interface CloneOptions {
  branch?: string;
  depth?: number;
  onProgress?: (p: { phase: string; percent: number; detail: string }) => void;
  token?: Cancellable;
}

export interface GitService {
  readonly demo: boolean;
  discoverRoots(dir: string): Promise<string[]>;
  init(dir: string, o?: { branch?: string; gitignore?: string }): Promise<void>;
  clone(url: string, dir: string, o?: CloneOptions): Promise<void>;
  status(root: string, o: { untracked: boolean; token?: Cancellable; cap: number }): Promise<StatusResult>;
  opState(root: string): Promise<OpState>;
  log(root: string, q: LogQuery, token?: Cancellable): Promise<CommitInfo[]>;
  details(root: string, hash: string, token?: Cancellable): Promise<CommitDetails>;
  refs(root: string): Promise<RefsResult>;
  remotes(root: string): Promise<RemoteInfo[]>;
  stashes(root: string): Promise<StashEntry[]>;
  /** Bytes of `rev:path`; rev `:` = index; null when the path does not exist at that revision. */
  readFile(root: string, rev: string, path: string): Promise<Uint8Array | null>;
  blame(root: string, path: string, token?: Cancellable): Promise<BlameLine[]>;
  /** Changed files between two revisions (b = null → working tree vs a). */
  diffFiles(root: string, a: string, b: string | null, path?: string): Promise<ChangedFile[]>;
  /** Commits that `push` would send (empty when there is no upstream). */
  outgoing(root: string): Promise<CommitInfo[]>;
  getConfig(root: string, key: string): Promise<string | null>;
  setConfig(root: string, key: string, value: string, global: boolean): Promise<void>;
  exec(root: string, op: GitOp, token?: Cancellable): Promise<OpResult>;
  /** Content hash used to key blame/HEAD-blob caches (HEAD commit or blob id). */
  headHash(root: string): Promise<string | null>;
}
