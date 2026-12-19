import { addTrustedPath, runWithTrustBypass } from '@/features/trust/trustCore';
import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { dirname, join } from '@/platform/path';
import { dotnetCommands } from '@/features/dotnet/commands';
import { DotnetService } from '@/features/dotnet/service';
import type { DotnetTemplate } from '@/features/dotnet/templateCatalog';

const log = createLogger('new-project');

export type SolutionFormat = 'slnx' | 'sln';
export interface TemplateOptions {
  topLevelStatements: boolean;
  nullable: boolean;
  implicitUsings: boolean;
  useControllers: boolean;
  https: boolean;
  authNone: boolean;
  docker: boolean;
  openApi: boolean;
}
export const DEFAULT_OPTIONS: TemplateOptions = { topLevelStatements: true, nullable: true, implicitUsings: true, useControllers: true, https: true, authNone: true, docker: false, openApi: true };

export interface NewRequest {
  /** `solution` = brand-new solution; `project` = add a project to `existingSolution`. */
  mode: 'solution' | 'project';
  /** null = “Solution only”. */
  template: DotnetTemplate | null;
  solutionName: string;
  projectName: string;
  location: string;
  createSolutionDir: boolean;
  format: SolutionFormat;
  framework: string;
  language: 'C#' | 'F#' | 'VB';
  options: TemplateOptions;
  git: boolean;
  existingSolution?: string;
}

const ILLEGAL = /[<>:"|?*\\/\u0000-\u001f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** Name check: Persian/Unicode letters are fine; path separators, reserved device names, trailing dots/spaces are not. */
export function validateName(name: string, what: string): string | undefined {
  if (!name.trim()) return `${what} is required.`;
  if (ILLEGAL.test(name)) return `${what} contains illegal characters (< > : " | ? * / \\).`;
  if (RESERVED.test(name)) return `“${name}” is a reserved Windows name.`;
  if (/[. ]$/.test(name) || /^\s/.test(name)) return `${what} cannot start with a space or end with a dot or space.`;
  if (name.length > 100) return `${what} is too long.`;
  return undefined;
}

export interface Planned { solutionDir: string; solutionFile?: string; projectDir?: string; projectFile?: string }

const ext = (t: DotnetTemplate | null, lang: string): string => (lang === 'F#' ? 'fsproj' : lang === 'VB' ? 'vbproj' : t ? 'csproj' : 'csproj');

export function plan(r: NewRequest): Planned {
  const base = r.location.replace(/\/+$/, '');
  if (r.mode === 'project') {
    const solutionDir = r.existingSolution ? dirname(r.existingSolution) : base;
    // The project goes into the chosen location (e.g. <solution>/src or <solution>/tests); `dotnet sln add` mirrors that as a solution folder.
    const projectDir = join(base || solutionDir, r.projectName);
    return { solutionDir, solutionFile: r.existingSolution, projectDir, projectFile: join(projectDir, `${r.projectName}.${ext(r.template, r.language)}`) };
  }
  const solutionDir = r.createSolutionDir ? join(base, r.solutionName) : base;
  const solutionFile = join(solutionDir, `${r.solutionName}.${r.format}`);
  if (!r.template || r.template.kind === 'solution') return { solutionDir, solutionFile };
  const projectDir = join(solutionDir, r.projectName);
  return { solutionDir, solutionFile, projectDir, projectFile: join(projectDir, `${r.projectName}.${ext(r.template, r.language)}`) };
}

/** Async checks that need the file system (existing, non-empty target directory). */
export async function validatePaths(r: NewRequest): Promise<string | undefined> {
  const fs = platform().fs;
  const p = plan(r);
  const target = r.mode === 'project' ? p.projectDir : r.createSolutionDir ? p.solutionDir : p.solutionFile;
  if (!target) return undefined;
  const st = await fs.stat(target).catch(() => null);
  if (!st) return undefined;
  if (st.kind === 'file') return `“${target}” already exists.`;
  if (r.mode === 'project' || r.createSolutionDir) {
    const entries = await fs.readDir(target).catch(() => []);
    if (entries.length > 0) return `The directory “${target}” already exists and is not empty.`;
  }
  return undefined;
}

/** Extra `dotnet new` arguments for the chosen template options (only options the template supports). */
export function templateArgs(t: DotnetTemplate, o: TemplateOptions): string[] {
  const a: string[] = [];
  if (t.shortName === 'console' && !o.topLevelStatements) a.push('--use-program-main');
  if (t.shortName === 'webapi') {
    if (o.useControllers) a.push('--use-controllers');
    if (!o.openApi) a.push('--no-openapi');
  }
  if (['web', 'webapi', 'mvc', 'razor', 'blazor'].includes(t.shortName)) {
    if (!o.https) a.push('--no-https');
    if (!o.authNone && (t.shortName === 'mvc' || t.shortName === 'razor' || t.shortName === 'blazor')) a.push('-au', 'Individual');
  }
  if (o.docker && ['web', 'webapi', 'mvc', 'razor', 'blazor', 'worker'].includes(t.shortName)) a.push('--enable-docker');
  return a;
}

/** Applies Nullable / ImplicitUsings choices to a generated project file. */
export function patchProjectText(text: string, o: TemplateOptions): string {
  const set = (src: string, tag: string, on: boolean): string => {
    const re = new RegExp(`<${tag}>[^<]*</${tag}>`);
    if (re.test(src)) return src.replace(re, `<${tag}>${on ? 'enable' : 'disable'}</${tag}>`);
    return on ? src : src.replace(/<\/PropertyGroup>/, `  <${tag}>disable</${tag}>\n  </PropertyGroup>`);
  };
  return set(set(text, 'Nullable', o.nullable), 'ImplicitUsings', o.implicitUsings);
}

const GITIGNORE = `## .NET\nbin/\nobj/\n.vs/\n.idea/\n*.user\n*.suo\n*.log\nTestResults/\n[Dd]ebug/\n[Rr]elease/\n*.nupkg\n`;

export type StepState = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export interface Step { id: string; label: string; state: StepState; detail?: string }
export interface CreateResult { solutionFile?: string; projectFile?: string; mainFile?: string; gitOk?: boolean }

class StepError extends Error {}

/** The creation pipeline: dotnet new sln|slnx → dotnet new <template> → dotnet sln add → optional git init. */
export async function createFromRequest(r: NewRequest, report: (steps: Step[]) => void): Promise<CreateResult> {
  const p = plan(r);
  const fs = platform().fs;
  const hasProject = !!p.projectDir && !!r.template && r.template.kind !== 'solution';
  const steps: Step[] = [
    ...(r.mode === 'solution' ? [{ id: 'sln', label: `Create ${r.format === 'slnx' ? '.slnx' : '.sln'} solution`, state: 'pending' as StepState }] : []),
    ...(hasProject ? [{ id: 'proj', label: `Create ${r.template?.name ?? 'project'} (${r.framework})`, state: 'pending' as StepState }, { id: 'add', label: 'Add project to solution', state: 'pending' as StepState }] : []),
    ...(r.git && r.mode === 'solution' ? [{ id: 'git', label: 'Initialize Git repository', state: 'pending' as StepState }] : []),
  ];
  const set = (id: string, state: StepState, detail?: string): void => { const s = steps.find((x) => x.id === id); if (s) { s.state = state; s.detail = detail; } report(steps.map((x) => ({ ...x }))); };
  const run = async (id: string, cmd: ReturnType<typeof dotnetCommands.new>, cwd: string): Promise<void> => {
    set(id, 'running');
    const res = await runWithTrustBypass(() => DotnetService.capture(cmd, { cwd, label: `dotnet ${cmd.args.slice(0, 2).join(' ')}` }));
    if (res.code !== 0) { set(id, 'failed', res.lines.slice(-4).join('\n')); throw new StepError(res.lines.slice(-4).join('\n') || `dotnet exited with ${res.code}`); }
    set(id, 'done');
  };
  report(steps);
  await fs.mkdir(p.solutionDir, true);
  addTrustedPath(p.solutionDir); // the user just created this folder from a template: it is trusted from the start
  const out: CreateResult = { solutionFile: p.solutionFile };

  if (r.mode === 'solution') {
    try {
      await run('sln', dotnetCommands.new(r.format === 'slnx' ? 'slnx' : 'sln', { name: r.solutionName, output: p.solutionDir }), p.solutionDir);
    } catch (err) {
      if (r.format !== 'slnx') throw err;
      log.warn('slnx template failed, retrying with --format slnx');
      await run('sln', dotnetCommands.new('sln', { name: r.solutionName, output: p.solutionDir, extra: ['--format', 'slnx'] }), p.solutionDir);
    }
  }
  if (hasProject && r.template && p.projectDir && p.projectFile) {
    const t = r.template;
    await run('proj', dotnetCommands.new(t.shortName, { name: r.projectName, output: p.projectDir, framework: t.framework ? r.framework : undefined, language: r.language === 'C#' ? undefined : r.language, extra: templateArgs(t, r.options) }), p.solutionDir);
    try {
      const bytes = await fs.readBytes(p.projectFile);
      const text = new TextDecoder().decode(bytes);
      const patched = patchProjectText(text, r.options);
      if (patched !== text) await fs.writeBytes(p.projectFile, new TextEncoder().encode(patched));
    } catch (err) { log.warn('could not patch project file', err); }
    if (p.solutionFile) await run('add', dotnetCommands.slnAdd(p.solutionFile, [p.projectFile]), p.solutionDir);
    out.projectFile = p.projectFile;
    for (const f of ['Program.cs', 'Program.fs', 'Program.vb', 'Class1.cs']) {
      if (await fs.stat(join(p.projectDir, f))) { out.mainFile = join(p.projectDir, f); break; }
    }
  }
  if (r.git && r.mode === 'solution') {
    set('git', 'running');
    try {
      const res = await platform().process.run({ command: 'git', args: ['init'], cwd: p.solutionDir, timeoutMs: 15000 });
      if (res.code !== 0) throw new Error(res.stderr || 'git init failed');
      await fs.writeBytes(join(p.solutionDir, '.gitignore'), new TextEncoder().encode(GITIGNORE));
      out.gitOk = true;
      set('git', 'done');
    } catch (err) {
      out.gitOk = false;
      set('git', 'failed', err instanceof Error ? err.message : String(err));
    }
  }
  return out;
}
