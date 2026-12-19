import { parseCs } from '@/features/xaml/project/csindex/parser';
import type { CsAttribute, CsMember, CsType } from '@/features/xaml/project/csindex/types';
import type { ProjectModel } from '@/features/project/types';
import type { ClassLoc, Framework, ProjectTests, TestEntry } from './types';

/** Static discovery: attribute scan through the CsIndex parser (no build needed). Pure functions + one bounded file walk. */
const TEST_ATTRS: Record<Framework, ReadonlySet<string>> = {
  xunit: new Set(['Fact', 'Theory']),
  nunit: new Set(['Test', 'TestCase', 'TestCaseSource', 'Theory']),
  mstest: new Set(['TestMethod', 'DataTestMethod', 'DynamicData']),
};
const DATA_ATTRS = new Set(['Theory', 'InlineData', 'MemberData', 'ClassData', 'TestCase', 'TestCaseSource', 'DataRow', 'DynamicData', 'DataTestMethod', 'Values', 'Range', 'Combinatorial']);
const SKIP_ATTRS = new Set(['Ignore', 'Explicit']);
const QUICK = /\[\s*(?:[\w.]+\.)?(?:Fact|Theory|Test|TestCase|TestCaseSource|TestMethod|DataTestMethod|InlineData|MemberData|DataRow)(?:Attribute)?\b/;
const SKIP_DIRS = new Set(['bin', 'obj', 'node_modules', '.git', '.vs', '.idea', 'packages', 'TestResults']);

export function detectFrameworks(m: Pick<ProjectModel, 'packageRefs' | 'properties'>): { frameworks: Framework[]; isTest: boolean } {
  const ids = m.packageRefs.map((p) => p.id.toLowerCase());
  const frameworks: Framework[] = [];
  if (ids.some((i) => i.startsWith('xunit'))) frameworks.push('xunit');
  if (ids.some((i) => i.startsWith('nunit'))) frameworks.push('nunit');
  if (ids.some((i) => i.startsWith('mstest'))) frameworks.push('mstest');
  const sdk = ids.includes('microsoft.net.test.sdk') || /^true$/i.test(m.properties.IsTestProject ?? '');
  return { frameworks, isTest: sdk || frameworks.length > 0 };
}

const normAttr = (a: CsAttribute): string => a.name.replace(/Attribute$/, '').split('.').pop() ?? a.name;

function lineStarts(text: string): number[] {
  const out = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) out.push(i + 1);
  return out;
}
function lineOf(starts: number[], off: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= off) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** `Ns.Outer+Inner` (VSTest style) for nested types; plain `fullName` otherwise. */
function clsName(t: CsType, byFull: Map<string, CsType>): string {
  const parent = t.parentFull ? byFull.get(t.parentFull) : undefined;
  return parent ? `${clsName(parent, byFull)}+${t.name}` : t.fullName;
}

export function scanText(path: string, text: string, project: string, frameworks: readonly Framework[]): { entries: TestEntry[]; classes: Record<string, ClassLoc> } {
  const entries: TestEntry[] = [];
  const classes: Record<string, ClassLoc> = {};
  if (!QUICK.test(text)) return { entries, classes };
  const info = parseCs(path, text, 'tests');
  const byFull = new Map(info.types.map((t) => [t.fullName, t] as const));
  const starts = lineStarts(text);
  const fws: readonly Framework[] = frameworks.length ? frameworks : ['xunit', 'nunit', 'mstest'];
  for (const t of info.types) {
    if (t.kind === 'interface' || t.kind === 'enum' || t.kind === 'delegate' || t.isAbstract) continue;
    const cls = clsName(t, byFull);
    const classSkip = t.attrs.some((a) => SKIP_ATTRS.has(normAttr(a)));
    for (const m of t.members as CsMember[]) {
      if (m.kind !== 'method' || m.source !== 'declared') continue;
      const names = m.attrs.map(normAttr);
      const fw = fws.find((f) => names.some((n) => TEST_ATTRS[f].has(n)));
      if (!fw) continue;
      const id = `${cls}.${m.name}`;
      const skip = classSkip || m.attrs.some((a) => SKIP_ATTRS.has(normAttr(a)) || (/^(Fact|Theory)$/.test(normAttr(a)) && /\bSkip\s*=/.test(a.args)));
      const theory = names.some((n) => DATA_ATTRS.has(n)) || m.params.length > 0;
      const line = lineOf(starts, m.nameStart);
      entries.push({ key: `${project}::${id}`, id, project, ns: t.ns, cls, name: m.name, file: path, line, framework: fw, theory, skip, source: 'static' });
      classes[cls] ??= { file: path, line: lineOf(starts, t.nameStart) };
    }
  }
  return { entries, classes };
}

/** Replaces the entries of one file (live edits of an open document). */
export function replaceFileEntries(p: ProjectTests, path: string, text: string): ProjectTests {
  const r = scanText(path, text, p.path, p.frameworks);
  const key = (s: string): string => s.replace(/\\/g, '/').toLowerCase();
  const mine = (e: TestEntry): boolean => !!e.file && key(e.file) === key(path);
  const old = p.entries.filter(mine);
  const oldById = new Map(old.map((e) => [e.id, e] as const));
  const merged = r.entries.map((e) => {
    const o = oldById.get(e.id);
    return o && o.source === 'both' ? { ...e, source: 'both' as const, theory: e.theory || o.theory } : e;
  });
  const classes = { ...p.classes };
  for (const [k, v] of Object.entries(classes)) if (key(v.file) === key(path)) delete classes[k];
  Object.assign(classes, r.classes);
  return { ...p, entries: [...p.entries.filter((e) => !mine(e)), ...merged], classes };
}

export const owningTestProject = (projects: Record<string, ProjectTests>, file: string): ProjectTests | undefined => {
  const f = file.replace(/\\/g, '/').toLowerCase();
  let best: ProjectTests | undefined;
  for (const p of Object.values(projects)) {
    const d = p.dir.replace(/\\/g, '/').toLowerCase().replace(/\/$/, '');
    if (f.startsWith(`${d}/`) && (!best || d.length > best.dir.length)) best = p;
  }
  return best;
};

