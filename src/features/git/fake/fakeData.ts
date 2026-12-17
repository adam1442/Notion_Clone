/** Deterministic demo history (≈61 commits, 4 branches, 2 merges, tags, remotes) for the browser preview. */

export interface FakeCommit {
  hash: string;
  idx: number;
  parents: string[];
  author: string;
  email: string;
  time: number;
  subject: string;
  body: string;
}
export interface FakeTag {
  hash: string;
  annotated: boolean;
  message: string;
}
export interface FakeHistory {
  commits: FakeCommit[];
  branches: Record<string, string>;
  remote: Record<string, string>;
  upstream: Record<string, string>;
  tags: Record<string, FakeTag>;
}

export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function fakeHash(seed: string): string {
  let out = '';
  let h = fnv(seed);
  while (out.length < 40) {
    h = fnv(`${h}:${seed}`);
    out += h.toString(16).padStart(8, '0');
  }
  return out.slice(0, 40);
}

export const DEMO_AUTHORS: readonly [string, string][] = [
  ['Sara Ahmadi', 'sara@example.com'],
  ['علی رضایی', 'ali@example.com'],
  ['Mehdi Karimi', 'mehdi@example.com'],
  ['Dev Bot', 'bot@example.com'],
];

const MAIN = [
  'Initial commit', 'Add solution skeleton', 'افزودن مدل مشتری', 'Add repository abstraction', 'Configure dependency injection',
  'رفع خطای نمایش تاریخ شمسی', 'Add logging middleware', 'Update README', 'Introduce OrderService', 'افزودن آزمون‌های واحد',
  'Refactor Customer validation', 'Bump package versions', 'اصلاح مسیر فایل‌ها', 'Add health checks', 'Improve startup time',
];
const DEV = ['Start develop branch', 'Add caching layer', 'افزودن صفحه تنظیمات', 'Extract IOrderRepository', 'Add retry policy', 'بهبود پیام‌های خطا', 'Update EF Core', 'Add pagination', 'Fix flaky test', 'افزودن مستندات API', 'Clean up usings', 'Add telemetry', 'Tune GC settings'];
const FEAT = ['افزودن نمای گزارش', 'Add report grid', 'Persian date column', 'Export to CSV', 'پشتیبانی از راست‌به‌چپ', 'Add print stylesheet', 'Polish report header', 'Report unit tests'];
const BUG = ['Reproduce null reference', 'Guard against null customer', 'رفع خطای مقدار تهی', 'Add regression test'];

const pick = (list: readonly string[], i: number): string => (i < list.length ? (list[i] ?? '') : `${list[i % list.length] ?? ''} (#${i})`);

export const FEATURE_BRANCH = 'feature/نمایش-گزارش';

export function buildHistory(now: number = Date.now() / 1000): FakeHistory {
  const commits: FakeCommit[] = [];
  const add = (subject: string, parents: string[]): string => {
    const idx = commits.length;
    const hash = fakeHash(`c${idx}`);
    const a = DEMO_AUTHORS[(idx * 7 + 3) % DEMO_AUTHORS.length] ?? DEMO_AUTHORS[0] ?? ['Demo', 'demo@example.com'];
    commits.push({ hash, idx, parents, author: a[0], email: a[1], time: Math.round(now - (62 - idx) * 72000), subject, body: idx % 5 === 0 ? 'توضیحات بیشتر درباره این تغییر.\n\nMore details about this change.' : '' });
    return hash;
  };
  const chain = (list: readonly string[], from: number, to: number, start: string | null): string => {
    let h = start;
    for (let i = from; i < to; i++) h = add(pick(list, i), h ? [h] : []);
    return h ?? '';
  };
  const hashes: Record<string, string> = {};
  let main = chain(MAIN, 0, 15, null);
  hashes.c9 = commits[9]?.hash ?? '';
  let dev = chain(DEV, 0, 4, main);
  main = chain(MAIN, 15, 20, main);
  hashes.c19 = main;
  dev = chain(DEV, 4, 6, dev);
  let feat = chain(FEAT, 0, 4, dev);
  main = chain(MAIN, 20, 24, main);
  dev = chain(DEV, 6, 10, dev);
  feat = chain(FEAT, 4, 8, feat);
  let bug = chain(BUG, 0, 4, main);
  dev = add(`Merge branch '${FEATURE_BRANCH}' into develop`, [dev, feat]);
  main = chain(MAIN, 24, 28, main);
  dev = chain(DEV, 10, 12, dev);
  main = add("Merge branch 'bugfix/null-check'", [main, bug]);
  const m2 = main;
  main = chain(MAIN, 28, 34, main);
  const originMain = commits[commits.length - 3]?.hash ?? main;
  const originDevOnly = add('Add rate limiting (remote only)', [dev]);
  bug = bug || '';
  return {
    commits,
    branches: { main, develop: dev, [FEATURE_BRANCH]: feat, 'bugfix/null-check': bug },
    remote: { 'origin/main': originMain, 'origin/develop': originDevOnly, [`origin/${FEATURE_BRANCH}`]: feat },
    upstream: { main: 'origin/main', develop: 'origin/develop', [FEATURE_BRANCH]: `origin/${FEATURE_BRANCH}` },
    tags: {
      'v1.0.0': { hash: hashes.c9 ?? '', annotated: false, message: '' },
      'v1.1.0': { hash: hashes.c19 ?? '', annotated: true, message: 'نسخه ۱٫۱ — Release 1.1' },
      'v2.0.0-beta': { hash: m2, annotated: true, message: 'Second beta of 2.0' },
    },
  };
}

/** The "HEAD" text of a file that is modified in the working tree: a few lines differ from the working copy. */
export function headVersion(working: string): string {
  const lines = working.split('\n');
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (i === 4 || i === 11) return; // added in the working tree
    if (i === 7 && l.trim()) out.push(`${l} // old`);
    else out.push(l);
    if (i === 14) out.push('// removed in the working tree');
  });
  return out.join('\n');
}

/** Older revisions of a file: deterministic small differences from the HEAD text. */
export function versionAt(headText: string, idx: number, headIdx: number): string {
  if (idx >= headIdx) return headText;
  return headText
    .split('\n')
    .map((l, k) => ((k + idx) % 17 === 0 && l.trim() ? `${l} // v${idx}` : l))
    .filter((_, k) => (k * 13 + idx) % 29 !== 1)
    .join('\n');
}

export const CONFLICT_OURS = 'public string Greet(string name) => $"Hello, {name}!";';
export const CONFLICT_THEIRS = 'public string Greet(string name) => $"سلام، {name}!";';
export const conflictFile = (body: string): string => `using System;\n\nnamespace SampleSolution.Services;\n\npublic class MergeConflictDemo\n{\n    ${body}\n\n    public int Count => 3;\n}\n`;
export const CONFLICT_TEXT = conflictFile(`<<<<<<< HEAD\n    ${CONFLICT_OURS}\n=======\n    ${CONFLICT_THEIRS}\n>>>>>>> develop`);
