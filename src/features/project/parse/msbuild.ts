/**
 * MSBuild-lite evaluator. It NEVER executes MSBuild: it reads PropertyGroup / ItemGroup / Import / Choose elements,
 * evaluates a small condition language (`==`, `!=`, `and`, `or`, `!`, quoted literals) and does `$(Prop)` substitution.
 * Unsupported: property functions `$([…]::…)`, item transforms `@(…)`, `Exists()` (unknown → group skipped),
 * targets/tasks, wildcard expansion, metadata batching. Unknown conditions skip their group (documented in docs/PROJECT_SYSTEM.md).
 */
import { dirname, join, normalize, relative } from '@/platform/path';
import type { CompileItem, PackageRef } from '../types';
import { attr, attrOrChild, kids, nameOf, parseXml, text } from './xml';

export interface EvalState {
  props: Map<string, { name: string; value: string }>;
  packageRefs: (PackageRef & { versionOverride?: string })[];
  packageVersions: Map<string, string>;
  projectRefs: string[];
  frameworkRefs: string[];
  compile: CompileItem[];
  dependentUpon: Record<string, string>;
  usings: string[];
  sdks: string[];
  importCount: number;
}

export interface EvalCtx {
  filePath: string;
  projectPath: string;
  load(path: string): Promise<string | null>;
  depth: number;
}

export function createEvalState(): EvalState {
  return { props: new Map(), packageRefs: [], packageVersions: new Map(), projectRefs: [], frameworkRefs: [], compile: [], dependentUpon: {}, usings: [], sdks: [], importCount: 0 };
}

export const getProp = (st: EvalState, name: string): string | undefined => st.props.get(name.toLowerCase())?.value;
export const setProp = (st: EvalState, name: string, value: string): void => void st.props.set(name.toLowerCase(), { name, value });
export const isTrue = (v: string | undefined): boolean => v !== undefined && /^(true|enable|yes|on)$/i.test(v.trim());

const PROP_RE = /\$\(([A-Za-z_][\w.-]*)\)/g;

function builtin(st: EvalState, ctx: EvalCtx, nameLower: string): string | undefined {
  switch (nameLower) {
    case 'msbuildprojectname': return stem(ctx.projectPath);
    case 'msbuildprojectdirectory': return dirname(ctx.projectPath);
    case 'msbuildprojectfile': return ctx.projectPath.slice(ctx.projectPath.lastIndexOf('/') + 1);
    case 'msbuildprojectfullpath': return ctx.projectPath;
    case 'msbuildthisfiledirectory': return `${dirname(ctx.filePath)}/`;
    case 'msbuildthisfile': return ctx.filePath.slice(ctx.filePath.lastIndexOf('/') + 1);
    case 'msbuildthisfilename': return stem(ctx.filePath);
    case 'configuration': return getProp(st, 'Configuration') ?? 'Debug';
    case 'platform': return getProp(st, 'Platform') ?? 'AnyCPU';
    default: return undefined;
  }
}

function stem(p: string): string {
  const b = p.slice(p.lastIndexOf('/') + 1);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}

/** `$(X)` substitution. Unknown names stay literal unless `emptyUnknown` (conditions treat them as empty, like MSBuild). */
export function substitute(st: EvalState, ctx: EvalCtx, input: string, emptyUnknown = false): string {
  let out = input;
  for (let pass = 0; pass < 3 && out.includes('$('); pass++) {
    const next = out.replace(PROP_RE, (m, n: string) => getProp(st, n) ?? builtin(st, ctx, n.toLowerCase()) ?? (emptyUnknown ? '' : m));
    if (next === out) break;
    out = next;
  }
  return emptyUnknown ? out.replace(PROP_RE, '') : out;
}

const unquote = (s: string): string => s.trim().replace(/^'(.*)'$/s, '$1').replace(/^"(.*)"$/s, '$1');

function atom(a0: string): boolean | null {
  let a = a0.trim();
  while (a.startsWith('(') && a.endsWith(')')) a = a.slice(1, -1).trim();
  if (/^!/.test(a) && !/^!\s*=/.test(a)) {
    const inner = atom(a.slice(1));
    return inner === null ? null : !inner;
  }
  if (/^true$/i.test(a)) return true;
  if (/^false$/i.test(a)) return false;
  const m = /^(.*?)\s*(==|!=)\s*(.*)$/s.exec(a);
  if (m) {
    const eq = unquote(m[1]).toLowerCase() === unquote(m[3]).toLowerCase();
    return m[2] === '==' ? eq : !eq;
  }
  return null; // Exists(), HasTrailingSlash(), numeric comparisons… are not evaluated
}

/** true / false, or null when the expression is outside the supported subset. */
export function evalCondition(st: EvalState, ctx: EvalCtx, cond: string | undefined): boolean | null {
  if (cond === undefined || cond.trim() === '') return true;
  const s = substitute(st, ctx, cond, true);
  let unknownOr = false;
  for (const orPart of s.split(/\s+or\s+/i)) {
    let r: boolean | null = true;
    for (const a of orPart.split(/\s+and\s+/i)) {
      const v = atom(a);
      if (v === false) { r = false; break; }
      if (v === null) r = null;
    }
    if (r === true) return true;
    if (r === null) unknownOr = true;
  }
  return unknownOr ? null : false;
}

function addSdks(st: EvalState, value: string): void {
  for (const part of value.split(';')) {
    const name = part.trim().split('/')[0];
    if (name && !st.sdks.includes(name)) st.sdks.push(name);
  }
}

const toAbs = (dir: string, rel: string): string => normalize(join(dir, rel.replaceAll('\\', '/')));

function evalItem(el: Element, st: EvalState, ctx: EvalCtx): void {
  const dir = dirname(ctx.filePath);
  const projDir = dirname(ctx.projectPath);
  const sub = (v: string | undefined): string | undefined => (v === undefined ? undefined : substitute(st, ctx, v));
  const include = sub(attr(el, 'Include'));
  const update = sub(attr(el, 'Update'));
  const remove = sub(attr(el, 'Remove'));
  const name = nameOf(el);
  const dep = sub(attrOrChild(el, 'DependentUpon'));

  if (name === 'packagereference' || name === 'globalpackagereference') {
    const version = sub(attrOrChild(el, 'Version'));
    const versionOverride = sub(attrOrChild(el, 'VersionOverride'));
    if (include) {
      for (const id of include.split(';').filter(Boolean)) {
        const rest = st.packageRefs.filter((p) => p.id.toLowerCase() !== id.toLowerCase());
        st.packageRefs = [...rest, { id, version: versionOverride ?? version, versionOverride, source: 'csproj' }];
      }
    } else if (update) {
      for (const p of st.packageRefs) if (p.id.toLowerCase() === update.toLowerCase() && version) p.version = version;
    } else if (remove) st.packageRefs = st.packageRefs.filter((p) => p.id.toLowerCase() !== remove.toLowerCase());
    return;
  }
  if (name === 'packageversion') {
    const v = sub(attrOrChild(el, 'Version'));
    const id = include ?? update;
    if (id && v) st.packageVersions.set(id.toLowerCase(), v);
    return;
  }
  if (name === 'projectreference') {
    if (include) for (const p of include.split(';').filter(Boolean)) st.projectRefs.push(toAbs(dir, p));
    if (remove) st.projectRefs = st.projectRefs.filter((p) => p.toLowerCase() !== toAbs(dir, remove).toLowerCase());
    return;
  }
  if (name === 'frameworkreference') {
    if (include && !st.frameworkRefs.includes(include)) st.frameworkRefs.push(include);
    return;
  }
  if (name === 'using') {
    if (include) st.usings.push(include);
    if (remove) st.usings = st.usings.filter((u) => u !== remove);
    return;
  }
  const file = include ?? update;
  if (file && dep && !file.includes('*')) st.dependentUpon[toAbs(dir, file)] = toAbs(dir, dep);
  if (name === 'compile' && include) {
    const abs = toAbs(dir, include);
    const link = sub(attrOrChild(el, 'Link'));
    st.compile.push({ include: include.includes('*') ? include.replaceAll('\\', '/') : relative(projDir, abs), link: link?.replaceAll('\\', '/'), dependentUpon: dep?.replaceAll('\\', '/') });
  }
}

async function evalChildren(parent: Element, st: EvalState, ctx: EvalCtx): Promise<void> {
  for (const el of kids(parent)) {
    const n = nameOf(el);
    if (n === 'propertygroup') {
      if (evalCondition(st, ctx, attr(el, 'Condition')) !== true) continue;
      for (const p of kids(el)) {
        if (evalCondition(st, ctx, attr(p, 'Condition')) === true) setProp(st, p.localName ?? p.nodeName, substitute(st, ctx, text(p)));
      }
    } else if (n === 'itemgroup') {
      if (evalCondition(st, ctx, attr(el, 'Condition')) !== true) continue;
      for (const item of kids(el)) if (evalCondition(st, ctx, attr(item, 'Condition')) !== false) evalItem(item, st, ctx);
    } else if (n === 'sdk') {
      const nm = attr(el, 'Name');
      if (nm) addSdks(st, nm);
    } else if (n === 'import') {
      const sdk = attr(el, 'Sdk');
      if (sdk) addSdks(st, sdk);
      const proj = attr(el, 'Project');
      if (!sdk && proj && ctx.depth < 5 && st.importCount < 20 && evalCondition(st, ctx, attr(el, 'Condition')) !== false) {
        const target = substitute(st, ctx, proj).replaceAll('\\', '/');
        if (!target.includes('$(') && !target.includes('$([')) {
          const abs = target.startsWith('/') || /^[A-Za-z]:/.test(target) ? normalize(target) : toAbs(dirname(ctx.filePath), target);
          const content = await ctx.load(abs);
          if (content !== null) {
            st.importCount++;
            const { doc } = parseXml(content);
            if (doc) await evalDocument(doc, st, { ...ctx, filePath: abs, depth: ctx.depth + 1 });
          }
        }
      }
    } else if (n === 'choose') {
      for (const w of kids(el)) {
        const wn = nameOf(w);
        if (wn === 'when' && evalCondition(st, ctx, attr(w, 'Condition')) === true) {
          await evalChildren(w, st, ctx);
          break;
        }
        if (wn === 'otherwise') await evalChildren(w, st, ctx);
      }
    }
  }
}

export async function evalDocument(doc: Document, st: EvalState, ctx: EvalCtx): Promise<void> {
  const root = doc.documentElement;
  if (!root || nameOf(root) !== 'project') return;
  const sdk = attr(root, 'Sdk');
  if (sdk) addSdks(st, sdk);
  await evalChildren(root, st, ctx);
}
