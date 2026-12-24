import { findConflicts } from '@/features/git/editor/conflictScan';
import { lineDiff } from '@/features/git/editor/lineDiff';
import { GraphLayout, type GraphInput } from '@/features/git/graph/layout';
import { parseBlame } from '@/features/git/parsers/blame';
import { parseNameStatus, parseNumstat, parseProgress, parseNulList } from '@/features/git/parsers/diff';
import { parseDecorations, parseLog } from '@/features/git/parsers/log';
import { parseRefs, parseRemotes, parseStashList, parseTrack } from '@/features/git/parsers/refs';
import { parseStatusV2 } from '@/features/git/parsers/status';
import { relTime, validateBranchName } from '@/features/git/utils';

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

const H = (c: string): string => c.repeat(40);
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const t = (name: string, fn: () => boolean | string): Check => {
  try {
    const r = fn();
    return r === true ? { name, ok: true } : { name, ok: false, detail: typeof r === 'string' ? r : 'assertion failed' };
  } catch (e) {
    return { name, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
};

/** Linear, merge, octopus and criss-cross sample topologies (newest first). Exported for the visual check. */
export const TOPOLOGIES: Record<string, GraphInput[]> = {
  linear: [{ hash: 'c', parents: ['b'] }, { hash: 'b', parents: ['a'] }, { hash: 'a', parents: [] }],
  merge: [{ hash: 'M', parents: ['B', 'F'] }, { hash: 'F', parents: ['A'] }, { hash: 'B', parents: ['A'] }, { hash: 'A', parents: [] }],
  octopus: [{ hash: 'O', parents: ['x', 'y', 'z'] }, { hash: 'z', parents: ['r'] }, { hash: 'y', parents: ['r'] }, { hash: 'x', parents: ['r'] }, { hash: 'r', parents: [] }],
  crisscross: [
    { hash: 'm2', parents: ['a2', 'b2'] }, { hash: 'm1', parents: ['a1', 'b1'] }, { hash: 'b2', parents: ['b1'] }, { hash: 'a2', parents: ['a1'] },
    { hash: 'b1', parents: ['r'] }, { hash: 'a1', parents: ['r'] }, { hash: 'r', parents: [] },
  ],
};

export function runGitSelfTests(): Check[] {
  const status = [
    '# branch.oid 1111111111111111111111111111111111111111', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1',
    '1 .M N... 100644 100644 100644 aaaa bbbb src/My File.cs',
    '1 M. N... 100644 100644 100644 aaaa bbbb مدل‌ها/مشتری.cs',
    '2 R. N... 100644 100644 100644 aaaa bbbb R100 new name.cs', 'old name.cs',
    'u UU N... 100644 100644 100644 100644 a b c Services/Conflict.cs',
    '? یادداشت‌ها/گزارش نهایی.md', '! bin/', '',
  ].join('\0');
  const st = parseStatusV2(status);
  const rec = (h: string, p: string, a: string, d: string, s: string, b: string): string => `${[h, p, a, 'a@x.io', '1700000000', d, s, b].join('\x1f')}\x1e`;
  const log = parseLog(rec(H('a'), H('b'), 'علی رضایی', 'HEAD -> main, tag: v1.0, origin/main, origin/HEAD, feature/x', 'رفع خطا', 'متن اول\n\nمتن دوم') + '\n' + rec(H('b'), '', 'Sara', '', 'Initial commit', ''));
  const refs = parseRefs([
    ['*', 'refs/heads/main', H('a'), 'origin/main', '[ahead 2, behind 1]', 'subject', '1700000000', '', '1700000000'],
    ['', 'refs/heads/feature/نمایش', H('b'), 'origin/x', '[gone]', 'x', '1', '', '1'],
    ['', 'refs/remotes/origin/main', H('a'), '', '', 's', '1', '', '1'], ['', 'refs/remotes/origin/HEAD', H('a'), '', '', 's', '1', '', '1'],
    ['', 'refs/tags/v1', H('c'), '', '', 'rel', '1', H('d'), '5'],
  ].map((f) => `${f.join('\x1f')}\x1e`).join('\n'));
  const blameInc = `${H('1')} 1 1 2\nauthor Ali\nauthor-time 1700000000\nsummary Fix\nfilename x.cs\n${H('2')} 3 3 1\nauthor Sara\nauthor-time 1700001000\nsummary Other\nfilename x.cs\n`;
  const blamePor = `${H('1')} 1 1 2\nauthor Ali\nauthor-time 1700000000\nsummary Fix\nfilename x.cs\n\tline1\n${H('1')} 2 2\n\tline2\n`;
  const g = new GraphLayout();
  g.append(TOPOLOGIES.merge ?? []);
  const gl = new GraphLayout();
  gl.append(TOPOLOGIES.linear ?? []);
  const gc = new GraphLayout();
  gc.append(TOPOLOGIES.crisscross ?? []);
  const go = new GraphLayout();
  go.append(TOPOLOGIES.octopus ?? []);

  return [
    t('status: branch header, upstream, ahead/behind', () => eq([st.branch.head, st.branch.upstream, st.branch.ahead, st.branch.behind], ['main', 'origin/main', 2, 1])),
    t('status: spaces in path', () => st.changes[0]?.path === 'src/My File.cs' && st.changes[0].y === 'M'),
    t('status: Persian path (staged)', () => st.changes[1]?.path === 'مدل‌ها/مشتری.cs' && st.changes[1].x === 'M'),
    t('status: rename with origPath (-z)', () => st.changes[2]?.kind === 'renamed' && st.changes[2].path === 'new name.cs' && st.changes[2].origPath === 'old name.cs'),
    t('status: unmerged entry', () => st.changes[3]?.kind === 'conflicted' && st.changes[3].conflict === 'UU' && st.changes[3].path === 'Services/Conflict.cs'),
    t('status: untracked Persian path with spaces', () => st.changes[4]?.kind === 'untracked' && st.changes[4].path === 'یادداشت‌ها/گزارش نهایی.md'),
    t('status: ignored entry + total count', () => st.changes[5]?.kind === 'ignored' && st.changes.length === 6),
    t('status: detached + initial', () => { const s = parseStatusV2('# branch.oid (initial)\0# branch.head (detached)\0'); return s.branch.oid === null && s.branch.head === null; }),
    t('log: two records, Persian author/subject, body', () => log.length === 2 && log[0]?.author === 'علی رضایی' && log[0].subject === 'رفع خطا' && log[0].body === 'متن اول\n\nمتن دوم'),
    t('log: parents and decorations', () => eq(log[0]?.parents, [H('b')]) && log[1]?.parents.length === 0 && eq(log[0]?.refs.map((r) => `${r.kind}:${r.name}`), ['head:HEAD', 'local:main', 'tag:v1.0', 'remote:origin/main', 'remote:origin/HEAD', 'local:feature/x'])),
    t('log: decoration remote list', () => parseDecorations('upstream/dev, origin/dev', ['upstream'])[0]?.kind === 'remote' && parseDecorations('upstream/dev, origin/dev', ['upstream'])[1]?.kind === 'local'),
    t('refs: current branch + tracking', () => { const m = refs.branches[0]; return !!m && m.current && m.ahead === 2 && m.behind === 1 && m.upstream === 'origin/main'; }),
    t('refs: gone upstream + Persian slash name', () => refs.branches[1]?.gone === true && refs.branches[1].name === 'feature/نمایش'),
    t('refs: remote branches (origin/HEAD skipped), annotated tag', () => refs.branches.filter((b) => b.isRemote).length === 1 && refs.tags[0]?.annotated === true && refs.tags[0].hash === H('d')),
    t('refs: track parsing', () => eq(parseTrack('[ahead 3]'), { ahead: 3, behind: 0, gone: false }) && eq(parseTrack('[behind 4]'), { ahead: 0, behind: 4, gone: false })),
    t('stash list', () => { const s = parseStashList(`stash@{0}\x1f${H('a')}\x1f1700000000\x1fOn main: کار نیمه‌کاره\x1e\nstash@{1}\x1f${H('b')}\x1f1\x1fWIP on dev: abc1234 subject\x1e`); return s.length === 2 && s[0]?.message === 'کار نیمه‌کاره' && s[0].branch === 'main' && s[1]?.branch === 'dev'; }),
    t('remote -v', () => { const r = parseRemotes('origin\thttps://x/y.git (fetch)\norigin\thttps://x/y.git (push)\nup\tgit@h:a/b.git (fetch)\n'); return r.length === 2 && r[0]?.pushUrl === 'https://x/y.git'; }),
    t('name-status -z incl. rename + Persian', () => { const f = parseNameStatus('M\0a b.cs\0R100\0old.cs\0new.cs\0A\0فایل.cs\0'); return f.length === 3 && f[1]?.origPath === 'old.cs' && f[1].path === 'new.cs' && f[2]?.path === 'فایل.cs'; }),
    t('numstat -z incl. binary + rename', () => { const m = parseNumstat('3\t1\ta b.cs\0-\t-\timg.png\0' + '0\t0\t\0old.cs\0new.cs\0'); return m.get('a b.cs')?.added === 3 && m.get('img.png')?.binary === true && m.has('new.cs'); }),
    t('ls-files / check-ignore NUL list', () => eq(parseNulList('a b\0ب\0'), ['a b', 'ب'])),
    t('blame --incremental', () => { const b = parseBlame(blameInc); return b[1]?.author === 'Ali' && b[2]?.author === 'Ali' && b[3]?.author === 'Sara' && b[3].time === 1700001000; }),
    t('blame --porcelain', () => { const b = parseBlame(blamePor); return b[1]?.summary === 'Fix' && b[2]?.author === 'Ali'; }),
    t('clone progress parsing', () => { const p = parseProgress('remote: Counting objects: 100% (5/5), done.\rReceiving objects:  45% (450/1000), 1.20 MiB | 2.00 MiB/s\r'); return p?.phase === 'Receiving objects' && p.percent === 45; }),
    t('branch names: Persian ok, rules enforced', () => validateBranchName('feature/نمایش-گزارش') === null && !!validateBranchName('a b') && !!validateBranchName('a..b') && !!validateBranchName('x.lock') && !!validateBranchName('/x') && !!validateBranchName('m', ['m'])),
    t('relative time', () => relTime(1000, 1000 * 1000 + 3 * 86400000) === '3 days ago'),
    t('lineDiff: identical → none', () => lineDiff(['a', 'b'], ['a', 'b']).length === 0),
    t('lineDiff: add / delete / modify', () => eq(lineDiff(['a', 'b', 'c'], ['a', 'b', 'X', 'c']), [{ aStart: 2, aCount: 0, bStart: 2, bCount: 1 }]) && eq(lineDiff(['a', 'b', 'c'], ['a', 'c']), [{ aStart: 1, aCount: 1, bStart: 1, bCount: 0 }]) && eq(lineDiff(['a', 'b', 'c'], ['a', 'Z', 'c']), [{ aStart: 1, aCount: 1, bStart: 1, bCount: 1 }])),
    t('lineDiff: two separate hunks', () => lineDiff(['1', '2', '3', '4', '5', '6'], ['1', 'x', '3', '4', 'y', 'z', '6']).length === 2),
    t('lineDiff: Persian lines', () => lineDiff(['سلام', 'دنیا'], ['سلام', 'جهان']).length === 1),
    t('conflict markers (incl. diff3)', () => { const b = findConflicts(['x', '<<<<<<< HEAD', 'a', '=======', 'b', '>>>>>>> dev', 'y', '<<<<<<< HEAD', 'o', '||||||| base', 'z', '=======', 't', '>>>>>>> m']); return b.length === 2 && b[0]?.start === 2 && b[0].mid === 4 && b[0].end === 6 && b[1]?.base === 10; }),
    t('graph: linear stays in lane 0', () => gl.rows.every((r) => r.lane === 0) && gl.maxWidth === 1),
    t('graph: merge forks to lane 1 and converges', () => g.rows[0]?.outs.length === 2 && g.rows[1]?.lane === 1 && g.rows[3]?.ins.length === 2 && g.maxWidth === 2),
    t('graph: octopus uses 3 lanes', () => go.rows[0]?.outs.length === 3 && go.maxWidth === 3 && go.rows[4]?.ins.length === 3),
    t('graph: criss-cross bounded width, ends with root', () => gc.maxWidth <= 4 && gc.rows[6]?.ins.length === 2),
    t('graph: incremental append equals one-shot', () => { const a = new GraphLayout(); const all = TOPOLOGIES.crisscross ?? []; a.append(all.slice(0, 3)); a.append(all.slice(3)); return eq(a.rows, gc.rows); }),
  ];
}
