import { platform } from '@/app/services';
import { dirname, join, normalize } from '@/platform/path';
import { parseBlame } from '../parsers/blame';
import { mergeNumstat, parseConfigValue, parseNameStatus, parseNulList, parseNumstat, parseProgress, looksLikeAuthFailure } from '../parsers/diff';
import { DETAILS_FORMAT, LOG_FORMAT, parseDetails, parseLog } from '../parsers/log';
import { parseRefs, parseRemotes, parseStashList, REF_FORMAT, STASH_FORMAT } from '../parsers/refs';
import { parseStatusV2 } from '../parsers/status';
import {
  GitError,
  type BlameLine, type Cancellable, type ChangedFile, type CloneOptions, type CommitDetails, type CommitInfo, type GitOp, type GitService,
  type LogQuery, type OpResult, type OpState, type RefsResult, type RemoteInfo, type StashEntry, type StatusResult,
} from '../types';
import { planOp } from './ops';
import { decodeUtf8, gitRun, gitText } from './runner';

const enc = new TextEncoder();
const gitDirs = new Map<string, string>();
const remoteNames = new Map<string, string[]>();

async function gitDir(root: string): Promise<string> {
  const c = gitDirs.get(root);
  if (c) return c;
  const d = normalize((await gitText(root, ['rev-parse', '--absolute-git-dir'], { quiet: true })).trim());
  gitDirs.set(root, d);
  return d;
}

async function remotesOf(root: string): Promise<string[]> {
  const c = remoteNames.get(root);
  if (c) return c;
  const names = (await gitText(root, ['remote'], { quiet: true, ok: [0, 128] }).catch(() => '')).split(/\r?\n/).filter(Boolean);
  remoteNames.set(root, names);
  return names;
}

/** Writes a message to a file inside .git and returns its path (UTF-8 without BOM; avoids stdin/quoting issues for Persian text). */
async function messageFile(root: string, text: string): Promise<string> {
  const p = join(await gitDir(root), 'KEKENIK_MSG');
  await platform().fs.writeBytes(p, enc.encode(text.endsWith('\n') ? text : `${text}\n`));
  return p;
}

const unique = (a: string[]): string[] => [...new Set(a)];

function logArgs(q: LogQuery): string[] {
  const a = ['log', `--format=${LOG_FORMAT}`, '--topo-order', `--max-count=${q.limit}`, `--skip=${q.skip}`];
  if (q.all) a.push('--all');
  if (q.author) a.push(`--author=${q.author}`);
  if (q.since) a.push(`--since=${q.since}`);
  if (q.until) a.push(`--until=${q.until}`);
  if (q.text) a.push('--regexp-ignore-case', '--fixed-strings', `--grep=${q.text}`);
  if (q.follow && q.path) a.push('--follow');
  if (q.lines) a.push('-s', `-L${q.lines.start},${q.lines.end}:${q.lines.path}`);
  if (q.rev && !q.all) a.push(q.rev);
  if (q.path && !q.lines) a.push('--', q.path);
  return a;
}

export class CliGitService implements GitService {
  readonly demo = false;

  async discoverRoots(dir: string): Promise<string[]> {
    const roots: string[] = [];
    try {
      const top = normalize((await gitText(dir, ['rev-parse', '--show-toplevel'], { quiet: true })).trim());
      roots.push(top);
      const mods = await gitText(top, ['config', '--file', '.gitmodules', '--get-regexp', '^submodule\\..*\\.path$'], { quiet: true, ok: [0, 1, 128] }).catch(() => '');
      for (const line of mods.split(/\r?\n/)) {
        const p = line.split(' ').slice(1).join(' ');
        if (!p) continue;
        const abs = join(top, p);
        if (await platform().fs.stat(join(abs, '.git'))) roots.push(abs);
      }
    } catch {
      /* not a repository */
    }
    return roots;
  }

  async init(dir: string, o?: { branch?: string; gitignore?: string }): Promise<void> {
    await platform().fs.mkdir(dir, true);
    await gitText(dir, ['init', ...(o?.branch ? ['-b', o.branch] : [])], { write: true });
    if (o?.gitignore) await platform().fs.writeBytes(join(dir, '.gitignore'), enc.encode(o.gitignore));
  }

  async clone(url: string, dir: string, o: CloneOptions = {}): Promise<void> {
    const parent = dirname(dir);
    await platform().fs.mkdir(parent, true);
    const args = ['clone', '--progress', ...(o.branch ? ['--branch', o.branch] : []), ...(o.depth ? ['--depth', String(o.depth)] : []), url, dir];
    const r = await gitRun(parent, args, {
      write: true, timeoutMs: 3_600_000, token: o.token,
      onStderr: (t) => {
        const p = parseProgress(t);
        if (p) o.onProgress?.(p);
      },
    });
    if (r.code !== 0) throw new GitError(r.stderr.trim().split('\n').slice(-2).join('\n') || 'clone failed', r.stderr, r.code, looksLikeAuthFailure(r.stderr), 'git clone');
  }

  async status(root: string, o: { untracked: boolean; token?: Cancellable; cap: number }): Promise<StatusResult> {
    const t0 = performance.now();
    const out = await gitText(root, ['status', '--porcelain=v2', '--branch', '-z', `--untracked-files=${o.untracked ? 'all' : 'no'}`], { quiet: true, token: o.token, timeoutMs: 60_000 });
    const parsed = parseStatusV2(out);
    const total = parsed.changes.length;
    return { ...parsed, changes: total > o.cap ? parsed.changes.slice(0, o.cap) : parsed.changes, truncated: total > o.cap, totalCount: total, elapsedMs: Math.round(performance.now() - t0), untrackedHidden: !o.untracked };
  }

  async opState(root: string): Promise<OpState> {
    const gd = await gitDir(root);
    const fs = platform().fs;
    const has = async (n: string): Promise<boolean> => !!(await fs.stat(join(gd, n)));
    let kind: OpState['kind'] = null;
    if (await has('MERGE_HEAD')) kind = 'merge';
    else if ((await has('rebase-merge')) || (await has('rebase-apply'))) kind = 'rebase';
    else if (await has('CHERRY_PICK_HEAD')) kind = 'cherry-pick';
    else if (await has('REVERT_HEAD')) kind = 'revert';
    let conflicts = 0;
    if (kind) conflicts = parseNulList(await gitText(root, ['diff', '--name-only', '--diff-filter=U', '-z'], { quiet: true })).length;
    return { kind, conflicts };
  }

  async log(root: string, q: LogQuery, token?: Cancellable): Promise<CommitInfo[]> {
    const out = await gitText(root, logArgs(q), { token, ok: [0, 128], timeoutMs: 120_000 });
    return parseLog(out, await remotesOf(root));
  }

  async details(root: string, hash: string, token?: Cancellable): Promise<CommitDetails> {
    const [head, names, nums] = await Promise.all([
      gitText(root, ['show', '-s', `--format=${DETAILS_FORMAT}`, hash], { token }),
      gitText(root, ['diff-tree', '-r', '-z', '-M', '--root', '--no-commit-id', '--name-status', '-m', '--first-parent', hash], { token }),
      gitText(root, ['diff-tree', '-r', '-z', '-M', '--root', '--no-commit-id', '--numstat', '-m', '--first-parent', hash], { token }),
    ]);
    const d = parseDetails(head, await remotesOf(root));
    if (!d) throw new GitError('Cannot parse commit details', '', 0);
    return { commit: d.commit, committer: d.committer, committerEmail: d.committerEmail, committerTime: d.committerTime, files: mergeNumstat(parseNameStatus(names), parseNumstat(nums)) };
  }

  async refs(root: string): Promise<RefsResult> {
    return parseRefs(await gitText(root, ['for-each-ref', `--format=${REF_FORMAT}`, 'refs/heads', 'refs/remotes', 'refs/tags'], { quiet: true }));
  }

  async remotes(root: string): Promise<RemoteInfo[]> {
    const r = parseRemotes(await gitText(root, ['remote', '-v'], { quiet: true }));
    remoteNames.set(root, r.map((x) => x.name));
    return r;
  }

  async stashes(root: string): Promise<StashEntry[]> {
    return parseStashList(await gitText(root, ['stash', 'list', `--format=${STASH_FORMAT}`], { quiet: true }));
  }

  async readFile(root: string, rev: string, path: string): Promise<Uint8Array | null> {
    const r = await gitRun(root, ['show', `${rev === ':' ? ':' : `${rev}:`}${path}`], { quiet: true, maxBytes: 100 * 1024 * 1024 });
    return r.code === 0 ? r.stdout : null;
  }

  async blame(root: string, path: string, token?: Cancellable): Promise<BlameLine[]> {
    return parseBlame(await gitText(root, ['blame', '--incremental', '-w', '--', path], { quiet: true, token, timeoutMs: 120_000 }));
  }

  async diffFiles(root: string, a: string, b: string | null, path?: string): Promise<ChangedFile[]> {
    const tail = [a, ...(b ? [b] : []), ...(path ? ['--', path] : [])];
    const [names, nums] = await Promise.all([
      gitText(root, ['diff', '--name-status', '-z', '-M', ...tail], { quiet: true }),
      gitText(root, ['diff', '--numstat', '-z', '-M', ...tail], { quiet: true }),
    ]);
    return mergeNumstat(parseNameStatus(names), parseNumstat(nums));
  }

  async outgoing(root: string): Promise<CommitInfo[]> {
    const r = await gitRun(root, ['log', `--format=${LOG_FORMAT}`, '--topo-order', '--max-count=500', '@{u}..HEAD'], { quiet: true });
    return r.code === 0 ? parseLog(decodeUtf8(r.stdout), await remotesOf(root)) : [];
  }

  async getConfig(root: string, key: string): Promise<string | null> {
    return parseConfigValue(await gitText(root, ['config', '--get', key], { quiet: true, ok: [0, 1] }));
  }

  async setConfig(root: string, key: string, value: string, global: boolean): Promise<void> {
    await gitText(root, ['config', ...(global ? ['--global'] : []), key, value], { write: true });
  }

  async headHash(root: string): Promise<string | null> {
    const r = await gitRun(root, ['rev-parse', '--verify', '-q', 'HEAD'], { quiet: true });
    return r.code === 0 ? decodeUtf8(r.stdout).trim() : null;
  }

  async exec(root: string, op: GitOp, token?: Cancellable): Promise<OpResult> {
    switch (op.t) {
      case 'stage':
        return this.simple(root, ['add', '-A', '--', ...op.paths], token);
      case 'discard': {
        if (op.tracked.length > 0) await this.simple(root, ['checkout', 'HEAD', '--', ...op.tracked], token);
        if (op.untracked.length > 0) await this.simple(root, ['clean', '-f', '-q', '--', ...op.untracked], token);
        return { stdout: '', stderr: '' };
      }
      case 'ignore': {
        const p = join(root, '.gitignore');
        const old = (await platform().fs.stat(p)) ? decodeUtf8(await platform().fs.readBytes(p)) : '';
        const line = `/${op.path.replace(/^\/+/, '')}`;
        if (!old.split(/\r?\n/).includes(line)) await platform().fs.writeBytes(p, enc.encode(`${old}${old && !old.endsWith('\n') ? '\n' : ''}${line}\n`));
        return { stdout: '', stderr: '' };
      }
      case 'applyPatch': {
        const file = join(await gitDir(root), 'KEKENIK_PATCH');
        await platform().fs.writeBytes(file, enc.encode(op.patch));
        return this.simple(root, ['apply', '--cached', '--recount', '--whitespace=nowarn', file], token);
      }
      case 'commit':
        return this.commit(root, op, token);
      case 'tagCreate': {
        if (op.message) return this.simple(root, ['tag', '-a', '-F', await messageFile(root, op.message), op.name, op.rev], token);
        return this.simple(root, ['tag', op.name, op.rev], token);
      }
      default: {
        const plan = planOp(op);
        if (!plan) throw new GitError(`Unsupported operation ${op.t}`, '', null);
        const r = await gitRun(root, plan.args, { write: true, token, timeoutMs: plan.timeoutMs ?? (plan.network ? 900_000 : 180_000) });
        const stdout = decodeUtf8(r.stdout);
        if (r.code === 0) return { stdout, stderr: r.stderr };
        if (plan.mergeLike && /CONFLICT|could not apply|Automatic merge failed|conflict/i.test(stdout + r.stderr)) return { stdout, stderr: r.stderr, conflicts: true };
        throw new GitError(r.stderr.trim().split('\n').filter(Boolean).slice(-3).join('\n') || stdout.trim() || `git exited with ${String(r.code)}`, r.stderr, r.code, looksLikeAuthFailure(r.stderr), `git ${plan.args.join(' ')}`);
      }
    }
  }

  private async simple(root: string, args: string[], token?: Cancellable): Promise<OpResult> {
    const stdout = await gitText(root, args, { write: true, token });
    return { stdout, stderr: '' };
  }

  /**
   * Commit selected paths. New/changed files are staged; if other staged paths exist that were not selected, `--only` keeps
   * them staged (not possible during a merge, where everything is committed).
   */
  private async commit(root: string, op: Extract<GitOp, { t: 'commit' }>, token?: Cancellable): Promise<OpResult> {
    const paths = unique(op.paths);
    if (paths.length > 0) await gitText(root, ['add', '-A', '--', ...paths], { write: true, token });
    const staged = parseNulList(await gitText(root, ['diff', '--cached', '--name-only', '-z'], { quiet: true }));
    const inMerge = !!(await this.opState(root)).kind;
    const extra = staged.filter((p) => !paths.includes(p));
    const args = ['commit', '-F', await messageFile(root, op.message)];
    if (op.amend) args.push('--amend');
    if (op.signoff) args.push('--signoff');
    if (op.noVerify) args.push('--no-verify');
    if (!op.includeAll && !inMerge && extra.length > 0 && paths.length > 0) args.push('--only', '--', ...paths);
    else if (staged.length === 0 && !op.amend) throw new GitError('Nothing to commit', '', 1);
    return this.simple(root, args, token);
  }
}
