/**
 * Pure project loader: turns a project file (+ Directory.Build.props chain, Directory.Packages.props, launchSettings.json)
 * into a ProjectModel. It only needs a `reader`, so it runs in the browser (platform fs) and in Node tests.
 */
import { basename, dirname, extname, join } from '@/platform/path';
import type { LaunchProfile, ProjectKind, ProjectLanguage, ProjectModel } from './types';
import { createEvalState, evalDocument, getProp, isTrue, setProp, type EvalCtx, type EvalState } from './parse/msbuild';
import { parseXml } from './parse/xml';
import { sanitizeNamespace } from './namespace';

export interface ProjectReader {
  readText(path: string): Promise<string | null>;
}

const MAX_WALK = 24;

export function languageOf(path: string): ProjectLanguage {
  const e = extname(path).toLowerCase();
  return e === '.fsproj' ? 'fsharp' : e === '.vbproj' ? 'vb' : 'csharp';
}

/** Existing files named `fileName` in `startDir` and each ancestor, nearest first. */
export async function findUp(reader: ProjectReader, startDir: string, fileName: string): Promise<{ path: string; text: string }[]> {
  const out: { path: string; text: string }[] = [];
  let dir = startDir;
  for (let i = 0; i < MAX_WALK; i++) {
    const p = join(dir, fileName);
    const t = await reader.readText(p);
    if (t !== null) out.push({ path: p, text: t });
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return out;
}

function stripJsonComments(s: string): string {
  return s.replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str: string | undefined) => str ?? '').replace(/,(\s*[}\]])/g, '$1');
}

export function parseLaunchSettings(text: string): LaunchProfile[] {
  try {
    const json = JSON.parse(stripJsonComments(text.replace(/^\uFEFF/, ''))) as { profiles?: Record<string, Omit<LaunchProfile, 'name'>> };
    return Object.entries(json.profiles ?? {}).map(([name, p]) => ({ name, ...p }));
  } catch {
    return [];
  }
}

const GUID_WEB = ['349C5851-65DF-11DA-9384-00065B846F21', 'E3E379DF-F4C6-4180-9B81-6769533ABE47', 'E53F8FEA-EAE0-44A6-8774-FFD645390401'];
const GUID_TEST = '3AC096D0-A1C2-E12C-1390-A8335801FDAB';
const GUID_WPF = '60DC8134-EBA5-43B8-BCC9-BB4BC16C2548';

export function inferKind(opts: { sdk?: string; props: EvalState; packageIds: string[]; legacyGuids: string[] }): ProjectKind {
  const { sdk = '', props: st, packageIds, legacyGuids } = opts;
  const ids = new Set(packageIds.map((p) => p.toLowerCase()));
  const sdkL = sdk.toLowerCase();
  const out = (getProp(st, 'OutputType') ?? '').toLowerCase();
  const hasPrefix = (pre: string): boolean => packageIds.some((p) => p.toLowerCase().startsWith(pre));
  if (isTrue(getProp(st, 'IsTestProject')) || ids.has('microsoft.net.test.sdk') || hasPrefix('xunit') || ids.has('nunit') || hasPrefix('mstest') || legacyGuids.includes(GUID_TEST)) return 'test';
  if (isTrue(getProp(st, 'UseMaui')) || sdkL.includes('maui')) return 'maui';
  if (sdkL.includes('blazorwebassembly') || sdkL.endsWith('.razor') || ids.has('microsoft.aspnetcore.components.webassembly')) return 'blazor';
  if (sdkL.endsWith('.web') || sdkL.includes('.sdk.web') || st.frameworkRefs.includes('Microsoft.AspNetCore.App') || legacyGuids.some((g) => GUID_WEB.includes(g))) return 'web';
  if (isTrue(getProp(st, 'UseWPF')) || legacyGuids.includes(GUID_WPF)) return 'wpf';
  if (isTrue(getProp(st, 'UseWindowsForms'))) return 'winforms';
  if (sdkL.endsWith('.worker')) return 'worker';
  if (out === 'exe' || out === 'winexe') return 'console';
  if (out === 'library' || out === '') return 'library';
  return 'unknown';
}

export async function loadProjectModel(path: string, reader: ProjectReader): Promise<ProjectModel> {
  const dir = dirname(path);
  const name = basename(path, extname(path));
  const language = languageOf(path);
  const shell = (error: string): ProjectModel => ({
    path, name, language, style: 'sdk', targetFrameworks: [], kind: 'unknown', rootNamespace: sanitizeNamespace(name), assemblyName: name, packageRefs: [], projectRefs: [],
    frameworkRefs: [], properties: {}, dependentUpon: {}, usings: [], implicitUsings: false, nullable: false, error,
  });
  const text = await reader.readText(path);
  if (text === null) return shell('Project file not found');
  const parsed = parseXml(text);
  if (!parsed.doc) return shell(parsed.error ?? 'Invalid project file');

  const st = createEvalState();
  const ctxFor = (filePath: string): EvalCtx => ({ filePath, projectPath: path, load: (p) => reader.readText(p), depth: 0 });

  // Directory.Build.props: every ancestor, outermost first so the nearest file wins (best effort; MSBuild uses the nearest + explicit imports).
  const chain = (await findUp(reader, dir, 'Directory.Build.props')).reverse();
  for (const f of chain) {
    const d = parseXml(f.text).doc;
    if (d) await evalDocument(d, st, ctxFor(f.path));
  }
  // Central package management: nearest Directory.Packages.props.
  const cpmFile = (await findUp(reader, dir, 'Directory.Packages.props'))[0];
  const cpmSt = createEvalState();
  if (cpmFile) {
    const d = parseXml(cpmFile.text).doc;
    if (d) await evalDocument(d, cpmSt, ctxFor(cpmFile.path));
  }
  const inheritedCount = st.packageRefs.length;
  void inheritedCount;

  await evalDocument(parsed.doc, st, ctxFor(path));

  const root = parsed.doc.documentElement;
  const sdkAttr = Array.from(root.attributes).find((a) => (a.localName ?? a.name).toLowerCase() === 'sdk');
  const style: 'sdk' | 'legacy' = sdkAttr || st.sdks.length > 0 ? 'sdk' : 'legacy';
  const sdk = st.sdks[0];

  const tfmsRaw = getProp(st, 'TargetFrameworks') ?? getProp(st, 'TargetFramework') ?? getProp(st, 'TargetFrameworkVersion') ?? '';
  const targetFrameworks = tfmsRaw.split(';').map((t) => t.trim()).filter(Boolean).map((t) => (/^\d/.test(t) ? `v${t}` : t));

  const cpmOn = isTrue(getProp(st, 'ManagePackageVersionsCentrally')) || isTrue(getProp(cpmSt, 'ManagePackageVersionsCentrally'));
  const packageRefs = st.packageRefs.map((p) => {
    if (p.version) return { id: p.id, version: p.version, source: 'csproj' as const };
    const v = cpmOn ? (cpmSt.packageVersions.get(p.id.toLowerCase()) ?? st.packageVersions.get(p.id.toLowerCase())) : undefined;
    return v ? { id: p.id, version: v, source: 'cpm' as const } : { id: p.id, source: (cpmOn ? 'cpm' : 'csproj') as 'cpm' | 'csproj' };
  });
  for (const [id, version] of cpmSt.packageVersions) {
    void id;
    void version; // PackageVersion without a PackageReference is intentionally not listed
  }

  const projectTypeGuids = (getProp(st, 'ProjectTypeGuids') ?? '').toUpperCase().match(/[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}/g) ?? [];
  const kind = inferKind({ sdk, props: st, packageIds: packageRefs.map((p) => p.id), legacyGuids: projectTypeGuids });

  const assemblyName = getProp(st, 'AssemblyName') || name;
  const rootNamespace = sanitizeNamespace(getProp(st, 'RootNamespace') || getProp(st, 'AssemblyName') || name);
  if (getProp(st, 'RootNamespace') === undefined) setProp(st, 'RootNamespace', rootNamespace);

  const implicitUsings = isTrue(getProp(st, 'ImplicitUsings'));
  const properties: Record<string, string> = {};
  for (const { name: n, value } of st.props.values()) properties[n] = value;

  const launchText = await reader.readText(join(dir, 'Properties', 'launchSettings.json'));
  return {
    path, name, language, style, sdk, targetFrameworks, kind, rootNamespace, assemblyName, packageRefs,
    projectRefs: Array.from(new Set(st.projectRefs)), frameworkRefs: st.frameworkRefs, properties,
    compileItems: style === 'legacy' ? st.compile : undefined,
    launchProfiles: launchText ? parseLaunchSettings(launchText) : undefined,
    dependentUpon: st.dependentUpon, usings: st.usings, implicitUsings,
    nullable: /^(enable|annotations|warnings)$/i.test(getProp(st, 'Nullable') ?? ''), langVersion: getProp(st, 'LangVersion'),
  };
}
