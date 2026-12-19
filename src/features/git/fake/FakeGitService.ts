import { platform } from '@/app/services';
import { SAMPLE_ROOT } from '@/demo/constants';
import { isUnder, join, normalize } from '@/platform/path';
import {
  GitError,
  type BlameLine, type BranchInfo, type Cancellable, type ChangedFile, type CloneOptions, type CommitDetails, type CommitInfo, type FileChange, type GitOp,
  type GitService, type LogQuery, type OpResult, type OpState, type RefLabel, type RefsResult, type RemoteInfo, type StashEntry, type StatusResult, type TagInfo,
} from '../types';
import { buildHistory, CONFLICT_OURS, CONFLICT_THEIRS, conflictFile, DEMO_AUTHORS, fakeHash, headVersion, versionAt, type FakeCommit, type FakeTag } from './fakeData';
import { listFiles, seedWorktree } from './fakeWorktree';
import { applyPatchText, patchTargetPath } from '../hunks';

interface StashRec extends StashEntry {
  entries: FileChange[];
}
interface Repo {
  root: string;
  commits: FakeCommit[];
  branches: Map<string, string>;
  remote: Map<string, string>;
  upstream: Map<string, string>;
  tags: Map<string, FakeTag>;
  head: { branch: string | null; hash: string | null };
  changes: FileChange[];
  stashes: StashRec[];
  files: string[];
  op: 'merge' | null;
  mergeHead: string | null;
  fileMap: Map<string, ChangedFile[]>;
  config: Map<string, string>;
  seq: number;
  /** Partially staged text per path (hunk staging); absent = index equals HEAD or the whole working copy. */
  indexText: Map<string, string>;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const cf = (path: string, status: string, h: number): ChangedFile => ({ status, path, added: status === 'D' ? 0 : 3 + (h % 40), deleted: status === 'A' ? 0 : h % 9, binary: false });
const mk = (p: string, x: string, y: string, kind: FileChange['kind']): FileChange => ({ path: p, x, y, kind });

export class FakeGitService implements GitService {
  readonly demo = true;
  private repos = new Map<string, Repo>();
  private ready: Promise<void> | null = null;

  private async boot(): Promise<void> {
    this.ready ??= (async () => {
      const h = buildHistory();
      const { files, changes } = await seedWorktree(SAMPLE_ROOT);
      const last = h.commits[h.commits.length - 2]?.hash ?? null;
      this.repos.set(SAMPLE_ROOT, {
        root: SAMPLE_ROOT, commits: h.commits, branches: new Map(Object.entries(h.branches)), remote: new Map(Object.entries(h.remote)),
        upstream: new Map(Object.entries(h.upstream)), tags: new Map(Object.entries(h.tags)), head: { branch: 'main', hash: h.branches.main ?? last },
        changes, stashes: [], files, op: 'merge', mergeHead: h.branches.develop ?? null, fileMap: new Map(),
        config: new Map([['user.name', 'Demo User'], ['user.email', 'demo@example.com']]), seq: 0, indexText: new Map(),
      });
      const r = this.repos.get(SAMPLE_ROOT);
      if (r) {
        const base = r.commits[r.commits.length - 4];
        r.stashes.push({ index: 0, ref: 'stash@{0}', hash: fakeHash('stash0'), time: Math.round(Date.now() / 1000 - 86400), message: 'WIP: تغییرات نیمه‌کاره', branch: 'develop', entries: [mk(files[1] ?? 'Program.cs', '.', 'M', 'modified')] });
        void base;
      }
    })();
    await this.ready;
  }

  private repo(root: string): Repo {
    const r = this.repos.get(root);
    if (!r) throw new GitError('fatal: not a git repository (demo)', '', 128);
    return r;
  }

  async discoverRoots(dir: string): Promise<string[]> {
    await this.boot();
    const d = normalize(dir);
    for (const r of this.repos.keys()) if (d === r || isUnder(r, d)) return [r];
    return [];
  }

  async init(dir: string): Promise<void> {
    await this.boot();
    const root = normalize(dir);
    const files = await listFiles(root, 300);
    this.repos.set(root, {
      root, commits: [], branches: new Map(), remote: new Map(), upstream: new Map(), tags: new Map(), head: { branch: 'main', hash: null }, files: [],
      changes: files.map((f) => mk(f, '.', '?', 'untracked')), stashes: [], op: null, mergeHead: null, fileMap: new Map(), config: new Map([['user.name', 'Demo User'], ['user.email', 'demo@example.com']]), seq: 0, indexText: new Map(),
    });
  }

  async clone(_url: string, _dir: string, o: CloneOptions = {}): Promise<void> {
    for (const [phase, pct] of [['Counting objects', 100], ['Receiving objects', 35], ['Receiving objects', 80], ['Resolving deltas', 100]] as const) {
      if (o.token?.isCancellationRequested) throw new GitError('Cancelled', '', null);
      o.onProgress?.({ phase, percent: pct, detail: `${pct * 12}/1200` });
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new GitError('Demo mode: cloning is simulated and creates no files in the browser preview.', '', 0);
  }

  /* ───────── helpers ───────── */
  private find(r: Repo, rev: string): FakeCommit | null {
    let name = rev;
    let back = 0;
    for (;;) {
      const m = /^(.*?)(\^\d*|~(\d*))$/.exec(name);
      if (!m) break;
      name = m[1] ?? '';
      back += m[3] !== undefined ? Number(m[3] || 1) : 1;
    }
    let hash: string | null | undefined;
    if (name === 'HEAD' || name === '@') hash = r.head.hash;
    else hash = r.branches.get(name) ?? r.remote.get(name) ?? r.tags.get(name)?.hash ?? (/^[0-9a-f]{4,40}$/.test(name) ? r.commits.find((c) => c.hash.startsWith(name))?.hash : undefined);
    let c = r.commits.find((x) => x.hash === hash) ?? null;
    while (c && back-- > 0) {
      const p = c.parents[0];
      c = r.commits.find((x) => x.hash === p) ?? null;
    }
    return c;
  }

  private reach(r: Repo, tips: (string | null | undefined)[]): Set<string> {
    const seen = new Set<string>();
    const byHash = new Map(r.commits.map((c) => [c.hash, c]));
    const stack = tips.filter((t): t is string => !!t);
    while (stack.length) {
      const h = stack.pop() ?? '';
      if (seen.has(h)) continue;
      seen.add(h);
      for (const p of byHash.get(h)?.parents ?? []) stack.push(p);
    }
    return seen;
  }

  private labels(r: Repo): Map<string, RefLabel[]> {
    const m = new Map<string, RefLabel[]>();
    const push = (h: string, l: RefLabel): void => void m.set(h, [...(m.get(h) ?? []), l]);
    if (r.head.hash) push(r.head.hash, { name: 'HEAD', kind: 'head' });
    r.branches.forEach((h, n) => push(h, { name: n, kind: 'local', current: r.head.branch === n }));
    r.remote.forEach((h, n) => push(h, { name: n, kind: 'remote' }));
    r.tags.forEach((t, n) => push(t.hash, { name: n, kind: 'tag' }));
    return m;
  }

  private toInfo(r: Repo, c: FakeCommit, lab: Map<string, RefLabel[]>): CommitInfo {
    return { hash: c.hash, parents: c.parents, author: c.author, email: c.email, time: c.time, refs: lab.get(c.hash) ?? [], subject: c.subject, body: c.body };
  }

  private async work(r: Repo, path: string): Promise<string | null> {
    try {
      return dec.decode(await platform().fs.readBytes(join(r.root, path)));
    } catch {
      return null;
    }
  }

  private filesOf(r: Repo, c: FakeCommit): ChangedFile[] {
    const known = r.fileMap.get(c.hash);
    if (known) return known;
    if (r.files.length === 0) return [];
    const n = 2 + (c.idx % 3);
    const out: ChangedFile[] = [];
    for (let k = 0; k < n; k++) {
      const p = r.files[(c.idx * 3 + k * 5) % r.files.length] ?? 'Program.cs';
      if (!out.some((f) => f.path === p)) out.push(cf(p, c.idx < 4 && k === 0 ? 'A' : 'M', c.idx * 7 + k));
    }
    return out;
  }

  private addCommit(r: Repo, subject: string, body: string, parents: string[], files: ChangedFile[]): FakeCommit {
    const idx = r.commits.length;
    const hash = fakeHash(`n${idx}:${subject}:${r.seq++}`);
    const c: FakeCommit = { hash, idx, parents, author: r.config.get('user.name') ?? 'Demo User', email: r.config.get('user.email') ?? 'demo@example.com', time: Math.round(Date.now() / 1000), subject, body };
    r.commits.push(c);
    r.fileMap.set(hash, files);
    return c;
  }

  private moveHead(r: Repo, hash: string | null): void {
    r.head.hash = hash;
    if (r.head.branch && hash) r.branches.set(r.head.branch, hash);
  }

  /* ───────── reads ───────── */
  async status(root: string, o: { untracked: boolean; token?: Cancellable; cap: number }): Promise<StatusResult> {
    await this.boot();
    const r = this.repo(root);
    const all = r.changes.filter((c) => o.untracked || c.kind !== 'untracked').sort((a, b) => a.path.localeCompare(b.path));
    const up = r.head.branch ? r.upstream.get(r.head.branch) : undefined;
    const upHash = up ? r.remote.get(up) : undefined;
    let ahead = 0;
    let behind = 0;
    if (upHash && r.head.hash) {
      const mine = this.reach(r, [r.head.hash]);
      const theirs = this.reach(r, [upHash]);
      mine.forEach((h) => !theirs.has(h) && ahead++);
      theirs.forEach((h) => !mine.has(h) && behind++);
    }
    return { branch: { oid: r.head.hash, head: r.head.branch, upstream: up, ahead, behind }, changes: all.slice(0, o.cap), truncated: all.length > o.cap, totalCount: all.length, elapsedMs: 4, untrackedHidden: !o.untracked };
  }

  async opState(root: string): Promise<OpState> {
    await this.boot();
    const r = this.repo(root);
    return { kind: r.op, conflicts: r.changes.filter((c) => c.kind === 'conflicted').length };
  }

  async log(root: string, q: LogQuery): Promise<CommitInfo[]> {
    await this.boot();
    const r = this.repo(root);
    const lab = this.labels(r);
    const tips = q.all ? [...r.branches.values(), ...r.remote.values(), r.head.hash] : [q.rev ? this.find(r, q.rev)?.hash : r.head.hash];
    const set = this.reach(r, tips);
    let list = r.commits.filter((c) => set.has(c.hash)).sort((a, b) => b.idx - a.idx);
    const path = q.lines?.path ?? q.path;
    if (path) list = list.filter((c) => this.filesOf(r, c).some((f) => f.path === path || f.path.startsWith(`${path}/`)));
    if (q.author) list = list.filter((c) => c.author.toLowerCase().includes(q.author?.toLowerCase() ?? ''));
    if (q.text) list = list.filter((c) => `${c.subject}\n${c.body}`.toLowerCase().includes(q.text?.toLowerCase() ?? ''));
    if (q.since) list = list.filter((c) => c.time * 1000 >= Date.parse(q.since ?? '0'));
    if (q.until) list = list.filter((c) => c.time * 1000 <= Date.parse(q.until ?? '0') + 86400000);
    return list.slice(q.skip, q.skip + q.limit).map((c) => this.toInfo(r, c, lab));
  }

  async details(root: string, hash: string): Promise<CommitDetails> {
    await this.boot();
    const r = this.repo(root);
    const c = this.find(r, hash);
    if (!c) throw new GitError(`bad revision '${hash}'`, '', 128);
    return { commit: this.toInfo(r, c, this.labels(r)), committer: c.author, committerEmail: c.email, committerTime: c.time, files: this.filesOf(r, c) };
  }

  async refs(root: string): Promise<RefsResult> {
    await this.boot();
    const r = this.repo(root);
    const sub = (h: string): { subject: string; time: number } => {
      const c = r.commits.find((x) => x.hash === h);
      return { subject: c?.subject ?? '', time: c?.time ?? 0 };
    };
    const branches: BranchInfo[] = [];
    r.branches.forEach((hash, name) => {
      const up = r.upstream.get(name);
      const upHash = up ? r.remote.get(up) : undefined;
      let ahead = 0;
      let behind = 0;
      if (upHash) {
        const a = this.reach(r, [hash]);
        const b = this.reach(r, [upHash]);
        a.forEach((h) => !b.has(h) && ahead++);
        b.forEach((h) => !a.has(h) && behind++);
      }
      branches.push({ name, isRemote: false, hash, current: r.head.branch === name, upstream: up, ahead, behind, gone: !!up && !upHash, ...sub(hash) });
    });
    r.remote.forEach((hash, name) => branches.push({ name, remote: name.split('/')[0], isRemote: true, hash, current: false, ahead: 0, behind: 0, gone: false, ...sub(hash) }));
    const tags: TagInfo[] = [...r.tags].map(([name, t]) => ({ name, hash: t.hash, annotated: t.annotated, subject: t.message, time: sub(t.hash).time }));
    return { branches, tags };
  }

  async remotes(root: string): Promise<RemoteInfo[]> {
    await this.boot();
    this.repo(root);
    return [...this.remoteList(root)];
  }

  /** Demo remotes per repository (starts with `origin`; Add/Remove Remote mutate it). */
  private readonly remoteMap = new Map<string, RemoteInfo[]>();
  private remoteList(root: string): RemoteInfo[] {
    let list = this.remoteMap.get(root);
    if (!list) {
      const url = 'https://example.com/demo/SampleSolution.git';
      list = [{ name: 'origin', fetchUrl: url, pushUrl: url }];
      this.remoteMap.set(root, list);
    }
    return list;
  }

  async stashes(root: string): Promise<StashEntry[]> {
    await this.boot();
    return this.repo(root).stashes.map(({ entries: _e, ...s }) => s);
  }

  async readFile(root: string, rev: string, path: string): Promise<Uint8Array | null> {
    await this.boot();
    const r = this.repo(root);
    const entry = r.changes.find((c) => c.path === path || c.origPath === path);
    if (rev === ':2' || rev === ':3' || rev === ':1') return enc.encode(conflictFile(rev === ':3' ? CONFLICT_THEIRS : CONFLICT_OURS));
    if (rev === ':') {
      const w = await this.work(r, path);
      const staged = r.indexText.get(path);
      if (staged !== undefined) return enc.encode(staged);
      return w !== null && entry && entry.x !== '.' ? enc.encode(w) : this.readFile(root, 'HEAD', path);
    }
    const c = this.find(r, rev);
    if (!c) return null;
    const isHead = c.hash === r.head.hash;
    if (isHead && entry && (entry.x === 'A' || entry.y === '?') && entry.path === path) return null;
    if (path === 'Legacy/OldHelper.cs') return enc.encode('namespace Legacy;\n\npublic static class OldHelper\n{\n    public static int Twice(int x) => x * 2;\n}\n');
    const w = await this.work(r, entry?.origPath && entry.origPath === path ? entry.path : path);
    if (w === null) return null;
    const head = entry && entry.kind !== 'untracked' && entry.kind !== 'conflicted' ? headVersion(w) : w;
    return enc.encode(versionAt(head, c.idx, r.head.hash ? (r.commits.find((x) => x.hash === r.head.hash)?.idx ?? c.idx) : c.idx));
  }

  async blame(root: string, path: string): Promise<BlameLine[]> {
    await this.boot();
    const r = this.repo(root);
    const w = (await this.work(r, path)) ?? '';
    const n = w.split('\n').length;
    const recent = r.commits.filter((c) => this.reach(r, [r.head.hash]).has(c.hash)).slice(-14);
    const modified = r.changes.some((c) => c.path === path && (c.y === 'M' || c.x === 'M'));
    const out: BlameLine[] = [];
    for (let i = 1; i <= n; i++) {
      if (modified && (i === 5 || i === 12 || i === 8)) {
        out[i] = { line: i, hash: '0'.repeat(40), author: 'Not Committed Yet', time: Math.round(Date.now() / 1000), summary: 'Version of file in working tree' };
        continue;
      }
      const c = recent[(Math.floor(i / 6) * 5 + path.length) % Math.max(1, recent.length)];
      if (c) out[i] = { line: i, hash: c.hash, author: c.author, time: c.time, summary: c.subject };
    }
    return out;
  }

  async diffFiles(root: string, a: string, b: string | null): Promise<ChangedFile[]> {
    await this.boot();
    const r = this.repo(root);
    const sm = /^stash@\{(\d+)\}/.exec(a);
    if (sm) return (r.stashes[Number(sm[1])]?.entries ?? []).map((e, i) => cf(e.path, 'M', i + 4));
    if (b === null) return r.changes.filter((c) => c.kind !== 'untracked').map((c) => cf(c.path, c.kind === 'added' ? 'A' : c.kind === 'deleted' ? 'D' : 'M', c.path.length));
    const ca = this.find(r, a);
    const cb = this.find(r, b);
    if (!ca || !cb || ca.hash === cb.hash) return [];
    const set = new Map<string, ChangedFile>();
    const lo = Math.min(ca.idx, cb.idx);
    const hi = Math.max(ca.idx, cb.idx);
    for (const c of r.commits.filter((x) => x.idx > lo && x.idx <= hi).slice(-10)) for (const f of this.filesOf(r, c)) set.set(f.path, f);
    return [...set.values()];
  }

  async outgoing(root: string): Promise<CommitInfo[]> {
    await this.boot();
    const r = this.repo(root);
    const up = r.head.branch ? r.remote.get(r.upstream.get(r.head.branch) ?? '') : undefined;
    if (!up) return [];
    const theirs = this.reach(r, [up]);
    const lab = this.labels(r);
    return r.commits.filter((c) => this.reach(r, [r.head.hash]).has(c.hash) && !theirs.has(c.hash)).sort((x, y) => y.idx - x.idx).map((c) => this.toInfo(r, c, lab));
  }

  async getConfig(root: string, key: string): Promise<string | null> {
    await this.boot();
    return this.repo(root).config.get(key) ?? null;
  }

  async setConfig(root: string, key: string, value: string): Promise<void> {
    await this.boot();
    this.repo(root).config.set(key, value);
  }

  async headHash(root: string): Promise<string | null> {
    await this.boot();
    return this.repo(root).head.hash;
  }

  /* ───────── mutations ───────── */
  async exec(root: string, op: GitOp): Promise<OpResult> {
    await this.boot();
    const r = this.repo(root);
    await new Promise((res) => setTimeout(res, 120));
    const ok = (stdout = ''): OpResult => ({ stdout, stderr: '' });
    const who = DEMO_AUTHORS[0]?.[0] ?? '';
    void who;
    switch (op.t) {
      case 'stage':
        for (const p of op.paths) {
          const e = r.changes.find((c) => c.path === p);
          if (!e) continue;
          r.indexText.delete(p);
          if (e.kind === 'conflicted') Object.assign(e, { x: 'M', y: '.', kind: 'modified', conflict: undefined });
          else if (e.y === '?') Object.assign(e, { x: 'A', y: '.', kind: 'added' });
          else if (e.y !== '.') Object.assign(e, { x: e.y, y: '.' });
        }
        if (!r.changes.some((c) => c.kind === 'conflicted') && r.op === 'merge') r.changes = r.changes.map((c) => c);
        return ok();
      case 'applyPatch': {
        const path = patchTargetPath(op.patch);
        const e = path ? r.changes.find((c) => c.path === path) : undefined;
        if (!path || !e || e.kind === 'untracked' || e.kind === 'conflicted') throw new GitError('error: patch does not apply to a tracked, non-conflicted file', '', 1);
        const base = dec.decode((await this.readFile(root, ':', path)) ?? new Uint8Array());
        const next = applyPatchText(base, op.patch);
        const work = await this.work(r, path);
        const head = dec.decode((await this.readFile(root, 'HEAD', path)) ?? new Uint8Array());
        r.indexText.set(path, next);
        // Unstaging every staged hunk of a modified file leaves the index equal to HEAD → nothing staged any more.
        Object.assign(e, { x: e.x === 'M' && next === head ? '.' : e.x === '.' ? 'M' : e.x, y: work === next ? '.' : 'M' });
        if (e.y === '.' || e.x === '.') r.indexText.delete(path);
        return ok();
      }
      case 'unstage':
        for (const p of op.paths) {
          const e = r.changes.find((c) => c.path === p);
          if (!e || e.x === '.') continue;
          r.indexText.delete(p);
          if (e.x === 'A') Object.assign(e, { x: '.', y: '?', kind: 'untracked' });
          else Object.assign(e, { y: e.x, x: '.' });
        }
        return ok();
      case 'commit': {
        const sel = new Set(op.paths);
        const files = r.changes.filter((c) => sel.has(c.path)).map((c) => cf(c.path, c.kind === 'added' || c.kind === 'untracked' ? 'A' : c.kind === 'deleted' ? 'D' : 'M', c.path.length));
        if (r.changes.some((c) => c.kind === 'conflicted' && sel.has(c.path))) throw new GitError('error: Committing is not possible because you have unmerged files.', '', 128);
        if (files.length === 0 && !op.amend) throw new GitError('Nothing to commit', '', 1);
        r.changes = r.changes.filter((c) => !sel.has(c.path));
        sel.forEach((p) => r.indexText.delete(p));
        const lines = op.message.replace(/\s+$/, '').split('\n');
        const subject = lines[0] ?? '';
        const body = lines.slice(1).join('\n').replace(/^\n+/, '') + (op.signoff ? `\n\nSigned-off-by: ${r.config.get('user.name') ?? ''}` : '');
        const headC = this.find(r, 'HEAD');
        let parents = r.head.hash ? [r.head.hash] : [];
        if (op.amend && headC) {
          parents = headC.parents;
          r.commits = r.commits.filter((c) => c.hash !== headC.hash);
          for (const [n, h] of r.branches) if (h === headC.hash) r.branches.delete(n);
        }
        if (r.op === 'merge' && r.mergeHead) parents = [...parents, r.mergeHead];
        r.op = null;
        r.mergeHead = null;
        const c = this.addCommit(r, subject, body, parents, files);
        if (r.head.branch) r.branches.set(r.head.branch, c.hash);
        r.head.hash = c.hash;
        return ok(`[${r.head.branch ?? 'detached'} ${c.hash.slice(0, 7)}] ${subject}`);
      }
      case 'discard':
        for (const p of op.tracked) {
          const bytes = await this.readFile(root, 'HEAD', p);
          if (bytes) await platform().fs.writeBytes(join(r.root, p), bytes);
        }
        for (const p of op.untracked) await platform().fs.remove(join(r.root, p)).catch(() => undefined);
        r.changes = r.changes.filter((c) => !op.tracked.includes(c.path) && !op.untracked.includes(c.path));
        op.tracked.forEach((p) => r.indexText.delete(p));
        return ok();
      case 'checkout': {
        if (op.create) {
          const start = op.start ? this.find(r, op.start)?.hash : r.head.hash;
          r.branches.set(op.ref, start ?? '');
          r.head = { branch: op.ref, hash: start ?? null };
          return ok(`Switched to a new branch '${op.ref}'`);
        }
        if (r.branches.has(op.ref) && !op.detach) r.head = { branch: op.ref, hash: r.branches.get(op.ref) ?? null };
        else if (r.remote.has(op.ref) && !op.detach) {
          const short = op.ref.slice(op.ref.indexOf('/') + 1);
          r.branches.set(short, r.remote.get(op.ref) ?? '');
          r.upstream.set(short, op.ref);
          r.head = { branch: short, hash: r.remote.get(op.ref) ?? null };
        } else {
          const c = this.find(r, op.ref);
          if (!c) throw new GitError(`error: pathspec '${op.ref}' did not match any file(s) known to git`, '', 1);
          r.head = { branch: null, hash: c.hash };
        }
        return ok(`Switched to ${r.head.branch ?? `detached HEAD at ${(r.head.hash ?? '').slice(0, 7)}`}`);
      }
      case 'branchRename': {
        const h = r.branches.get(op.from);
        if (!h) throw new GitError(`error: refname refs/heads/${op.from} not found`, '', 1);
        r.branches.delete(op.from);
        r.branches.set(op.to, h);
        const up = r.upstream.get(op.from);
        if (up) r.upstream.set(op.to, up);
        r.upstream.delete(op.from);
        if (r.head.branch === op.from) r.head.branch = op.to;
        return ok();
      }
      case 'branchDelete': {
        if (op.remote) {
          r.remote.delete(`${op.remote}/${op.name}`);
          return ok();
        }
        const h = r.branches.get(op.name);
        if (!h) throw new GitError(`error: branch '${op.name}' not found.`, '', 1);
        if (r.head.branch === op.name) throw new GitError(`error: Cannot delete branch '${op.name}' checked out`, '', 1);
        if (!op.force && !this.reach(r, [r.head.hash]).has(h)) throw new GitError(`error: the branch '${op.name}' is not fully merged.`, '', 1);
        r.branches.delete(op.name);
        return ok(`Deleted branch ${op.name}`);
      }
      case 'merge': {
        const t = this.find(r, op.ref);
        if (!t || !r.head.hash) throw new GitError(`merge: ${op.ref} - not something we can merge`, '', 1);
        if (this.reach(r, [r.head.hash]).has(t.hash)) return ok('Already up to date.');
        if (this.reach(r, [t.hash]).has(r.head.hash) && !op.noFf) {
          this.moveHead(r, t.hash);
          return ok('Fast-forward');
        }
        const c = this.addCommit(r, `Merge ${op.ref} into ${r.head.branch ?? 'HEAD'}`, '', [r.head.hash, t.hash], this.filesOf(r, t).slice(0, 3));
        this.moveHead(r, c.hash);
        return ok("Merge made by the 'ort' strategy.");
      }
      case 'mergeAbort':
        r.op = null;
        r.mergeHead = null;
        r.changes = r.changes.filter((c) => c.kind !== 'conflicted');
        return ok();
      case 'rebase': {
        const onto = this.find(r, op.onto);
        if (!onto || !r.head.hash) throw new GitError('invalid upstream', '', 1);
        const base = this.reach(r, [onto.hash]);
        const mine = r.commits.filter((c) => this.reach(r, [r.head.hash]).has(c.hash) && !base.has(c.hash) && c.parents.length < 2).sort((a, b) => a.idx - b.idx);
        let tip = onto.hash;
        for (const c of mine) tip = this.addCommit(r, c.subject, c.body, [tip], this.filesOf(r, c)).hash;
        this.moveHead(r, tip);
        return ok(`Successfully rebased and updated refs/heads/${r.head.branch ?? 'HEAD'}.`);
      }
      case 'rebaseContinue':
      case 'rebaseAbort':
      case 'cherryPickAbort':
        r.op = null;
        return ok();
      case 'cherryPick':
        for (const h of op.hashes) {
          const c = this.find(r, h);
          if (c && r.head.hash) this.moveHead(r, this.addCommit(r, c.subject, c.body, [r.head.hash], this.filesOf(r, c)).hash);
        }
        return ok();
      case 'revert': {
        const c = this.find(r, op.hash);
        if (c && r.head.hash) this.moveHead(r, this.addCommit(r, `Revert "${c.subject}"`, `This reverts commit ${c.hash}.`, [r.head.hash], this.filesOf(r, c)).hash);
        return ok();
      }
      case 'reset': {
        const c = this.find(r, op.hash);
        if (!c) throw new GitError(`fatal: ambiguous argument '${op.hash}'`, '', 128);
        this.moveHead(r, c.hash);
        if (op.mode === 'hard') r.changes = r.changes.filter((x) => x.kind === 'untracked');
        if (op.mode === 'mixed') r.changes = r.changes.map((x) => (x.x !== '.' && x.kind !== 'conflicted' ? { ...x, x: '.', y: x.x === 'A' ? '?' : x.x, kind: x.x === 'A' ? 'untracked' : x.kind } : x));
        return ok(`HEAD is now at ${c.hash.slice(0, 7)} ${c.subject}`);
      }
      case 'fetch':
        return ok('From origin (demo): nothing new');
      case 'pull': {
        const up = r.head.branch ? r.remote.get(r.upstream.get(r.head.branch) ?? '') : undefined;
        if (!up || !r.head.hash) throw new GitError('There is no tracking information for the current branch.', '', 1);
        if (this.reach(r, [r.head.hash]).has(up)) return ok('Already up to date.');
        if (this.reach(r, [up]).has(r.head.hash)) {
          this.moveHead(r, up);
          return ok('Fast-forward');
        }
        this.moveHead(r, this.addCommit(r, `Merge remote-tracking branch '${r.upstream.get(r.head.branch ?? '') ?? 'origin'}'`, '', [r.head.hash, up], []).hash);
        return ok('Merge made by the ort strategy.');
      }
      case 'push': {
        const b = op.branch ?? r.head.branch;
        if (!b || !r.head.hash) throw new GitError('fatal: You are not currently on a branch.', '', 128);
        const remote = op.remote ?? 'origin';
        if (!r.upstream.get(b) && !op.setUpstream && !op.branch) throw new GitError(`fatal: The current branch ${b} has no upstream branch.`, '', 128);
        r.remote.set(`${remote}/${b}`, r.branches.get(b) ?? r.head.hash);
        if (op.setUpstream) r.upstream.set(b, `${remote}/${b}`);
        return ok(`To ${remote}\n   ${b} -> ${b}`);
      }
      case 'tagCreate': {
        const c = this.find(r, op.rev);
        if (!c) throw new GitError(`fatal: Failed to resolve '${op.rev}' as a valid ref.`, '', 128);
        r.tags.set(op.name, { hash: c.hash, annotated: !!op.message, message: op.message ?? '' });
        return ok();
      }
      case 'tagDelete':
        r.tags.delete(op.name);
        return ok();
      case 'stashPush': {
        const sel = r.changes.filter((c) => c.kind !== 'conflicted' && (op.includeUntracked || c.kind !== 'untracked'));
        if (sel.length === 0) throw new GitError('No local changes to save', '', 1);
        r.stashes.forEach((s) => s.index++);
        r.stashes.unshift({ index: 0, ref: 'stash@{0}', hash: fakeHash(`stash${r.seq++}`), time: Math.round(Date.now() / 1000), message: op.message || 'WIP', branch: r.head.branch ?? '', entries: sel });
        r.stashes.forEach((s) => (s.ref = `stash@{${s.index}}`));
        r.changes = r.changes.filter((c) => !sel.includes(c));
        return ok('Saved working directory and index state');
      }
      case 'stashApply':
      case 'stashPop': {
        const s = r.stashes.find((x) => x.index === op.index);
        if (!s) throw new GitError('No stash entries found.', '', 1);
        for (const e of s.entries) if (!r.changes.some((c) => c.path === e.path)) r.changes.push({ ...e });
        if (op.t === 'stashPop') return this.exec(root, { t: 'stashDrop', index: op.index });
        return ok();
      }
      case 'stashDrop':
        r.stashes = r.stashes.filter((x) => x.index !== op.index);
        r.stashes.forEach((s, i) => ((s.index = i), (s.ref = `stash@{${i}}`)));
        return ok();
      case 'resolve':
        await platform().fs.writeBytes(join(r.root, op.path), enc.encode(conflictFile(op.side === 'ours' ? CONFLICT_OURS : CONFLICT_THEIRS)));
        return ok();
      case 'ignore':
        return ok();
      case 'remoteAdd': {
        const list = this.remoteList(root);
        if (list.some((r) => r.name === op.name)) throw new Error(`error: remote ${op.name} already exists.`);
        list.push({ name: op.name, fetchUrl: op.url, pushUrl: op.url });
        return ok();
      }
      case 'remoteRemove': {
        const list = this.remoteList(root);
        const i = list.findIndex((r) => r.name === op.name);
        if (i < 0) throw new Error(`error: No such remote: '${op.name}'`);
        list.splice(i, 1);
        return ok();
      }
    }
  }
}
