import { readText, writeText } from '../fsUtils';
import type { FileSystemService } from '../types';
import { simWatch } from './simWatch';
import { simState } from './simRegistry';
import { isWpfProject, simGenerateMarkup, simRestoreAssets, type NameClash } from './simMarkup';

/**
 * Canned `dotnet` CLI for the browser preview (SIMULATED — the real CLI arrives with the native ProcessService).
 * Shared by `FakeProcess` (ProcessService) and `SimulatedShell` (PtyService). Output mimics MSBuild “minimal”
 * verbosity so that the real parser, Build/Run/Problems windows and editor markers are exercised end to end.
 */
import { simEf, simTool, simToolManifest } from './simEf';

export interface SimIo {
  out(s: string): void;
  cancelled(): boolean;
  sleep(ms: number): Promise<void>;
}

export const SIM_SDKS = ['8.0.404 [C:/Program Files/dotnet/sdk]', '11.0.100 [C:/Program Files/dotnet/sdk]'];
const RUNTIMES = ['Microsoft.AspNetCore.App 8.0.11 [C:/Program Files/dotnet/shared/Microsoft.AspNetCore.App]', 'Microsoft.AspNetCore.App 11.0.0 [C:/Program Files/dotnet/shared/Microsoft.AspNetCore.App]', 'Microsoft.NETCore.App 8.0.11 [C:/Program Files/dotnet/shared/Microsoft.NETCore.App]', 'Microsoft.NETCore.App 11.0.0 [C:/Program Files/dotnet/shared/Microsoft.NETCore.App]'];

const win = (p: string): string => p.replace(/\//g, '\\');
const join = (a: string, b: string): string => `${a.replace(/\/+$/, '')}/${b}`;
const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/'));
const baseOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1);
const stemOf = (p: string): string => baseOf(p).replace(/\.[^.]+$/, '');
const clashLine = (c: NameClash, proj: string, sev: 'error' | 'warning'): string =>
  `${win(c.file)}(${c.line},${c.column}): ${sev} MC3024: '${c.type}.Name' property has already been set and can be set only once. Line ${c.line} Position ${c.column}. [${win(proj)}]\r\n`;
const eolLines = (...l: string[]): string => l.join('\r\n') + '\r\n';
const SKIP = new Set(['bin', 'obj', '.git', 'node_modules', '.vs']);

async function walk(fs: FileSystemService, dir: string, pick: (name: string) => boolean, depth = 5, out: string[] = []): Promise<string[]> {
  if (depth < 0 || out.length > 400) return out;
  let entries;
  try {
    entries = await fs.readDir(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.kind === 'dir') {
      if (!SKIP.has(e.name.toLowerCase())) await walk(fs, e.path, pick, depth - 1, out);
    } else if (pick(e.name)) out.push(e.path);
  }
  return out;
}

interface Proj { path: string; dir: string; name: string; exe: boolean; web: boolean; tfm: string; text: string }

async function loadProject(fs: FileSystemService, path: string): Promise<Proj> {
  let text = '';
  try {
    text = await readText(fs, path);
  } catch { /* missing */ }
  const tfm = /<TargetFrameworks?>([^;<]+)/i.exec(text)?.[1]?.trim() ?? 'net11.0';
  return { path, dir: dirOf(path), name: stemOf(path), exe: /<OutputType>\s*(Win)?Exe/i.test(text), web: /Sdk\s*=\s*"Microsoft\.NET\.Sdk\.Web"/i.test(text), tfm, text };
}

/** Resolves `[target]` to project files (a solution expands to every project below it, libraries first). */
async function resolveTargets(fs: FileSystemService, cwd: string, target?: string): Promise<Proj[] | string> {
  const isProj = (n: string): boolean => /\.(cs|fs|vb)proj$/i.test(n);
  let paths: string[] = [];
  const abs = target ? (/^([A-Za-z]:)?\//.test(target.replace(/\\/g, '/')) ? target.replace(/\\/g, '/') : join(cwd, target.replace(/\\/g, '/'))) : undefined;
  if (abs && isProj(abs)) paths = [abs];
  else if (abs && /\.(sln|slnx)$/i.test(abs)) paths = await walk(fs, dirOf(abs), isProj);
  else {
    const dir = abs ?? cwd;
    const here = (await fs.readDir(dir).catch(() => [])).filter((e) => e.kind === 'file' && isProj(e.name)).map((e) => e.path);
    if (here.length) paths = here;
    else if ((await fs.readDir(dir).catch(() => [])).some((e) => /\.(sln|slnx)$/i.test(e.name))) paths = await walk(fs, dir, isProj);
    else return `MSBUILD : error MSB1003: Specify a project or solution file. The current working directory does not contain a project or solution file.`;
  }
  const projs = await Promise.all(paths.map((p) => loadProject(fs, p)));
  return projs.sort((a, b) => Number(a.exe) - Number(b.exe) || a.name.localeCompare(b.name));
}

async function csFiles(fs: FileSystemService, p: Proj): Promise<string[]> {
  return (await walk(fs, p.dir, (n) => n.toLowerCase().endsWith('.cs'))).sort((a, b) => a.localeCompare(b));
}

interface BuildOutcome { ok: boolean; errors: number; warnings: number }

async function emitBuild(fs: FileSystemService, projs: Proj[], io: SimIo, opts: { quiet?: boolean; summary: boolean }): Promise<BuildOutcome> {
  const t0 = Date.now();
  let errors = 0;
  let warnings = 0;
  const diag: string[] = [];
  if (!opts.quiet) {
    io.out('  Determining projects to restore...\r\n');
    for (const p of projs) io.out(`  Restored ${win(p.path)} (in ${120 + (p.name.length * 37) % 300} ms).\r\n`);
  }
  for (const p of projs) {
    if (io.cancelled()) return { ok: false, errors, warnings };
    await io.sleep(260);
    const files = await csFiles(fs, p);
    let failed = false;
    for (const f of files) {
      const text = await readText(fs, f).catch(() => '');
      const lines = text.split(/\r?\n/);
      const marker = lines.findIndex((l) => l.includes('KC_BUILD_ERROR'));
      if (marker >= 0) {
        diag.push(`${win(f)}(${marker + 1},${lines[marker].length + 1}): error CS1002: ; expected [${win(p.path)}]`);
        errors++;
        failed = true;
      }
    }
    if (!failed && simState.forceBuildError && files.length) {
      const f = files.find((x) => /program\.cs$/i.test(x)) ?? files[0];
      const n = Math.max(1, Math.min(12, (await readText(fs, f).catch(() => '')).split(/\r?\n/).length));
      diag.push(`${win(f)}(${n},35): error CS1002: ; expected [${win(p.path)}]`);
      errors++;
      failed = true;
    }
    for (const f of files) {
      const lines = (await readText(fs, f).catch(() => '')).split(/\r?\n/);
      const i = lines.findIndex((l) => /\bvar\s+\S+\s*=/.test(l));
      if (i < 0) continue;
      const m = /\bvar\s+(\S+)\s*=/.exec(lines[i])!;
      diag.push(`${win(f)}(${i + 1},${(m.index ?? 0) + 5},${i + 1},${(m.index ?? 0) + 5 + m[1].length}): warning CS0219: The variable '${m[1]}' is assigned but its value is never used [${win(p.path)}]`);
      warnings++;
      break;
    }
    if (!failed) io.out(`  ${p.name} -> ${win(p.dir)}\\bin\\Debug\\${p.tfm}\\${p.name}.${p.exe ? 'dll' : 'dll'}\r\n`);
    for (const d of diag.splice(0)) io.out(`${d}\r\n`);
  }
  const ok = errors === 0;
  if (opts.summary) {
    const s = ((Date.now() - t0) / 1000 + 0.4).toFixed(2).padStart(5, '0');
    io.out(`\r\nBuild ${ok ? 'succeeded' : 'FAILED'}.\r\n`);
    io.out(`    ${warnings} Warning(s)\r\n    ${errors} Error(s)\r\n\r\nTime Elapsed 00:00:${s}\r\n`);
  }
  return { ok, errors, warnings };
}

function argValue(args: string[], ...names: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) if (names.includes(args[i])) return args[i + 1];
  return undefined;
}

/** First positional argument after the verb that is not an option value. */
function target(args: string[]): string | undefined {
  const withValue = new Set(['-c', '--configuration', '-f', '--framework', '-o', '--output', '-v', '--verbosity', '--project', '-p', '--filter', '--logger', '--results-directory', '-r', '--runtime', '-m']);
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--') return undefined;
    if (withValue.has(args[i])) i++;
    else if (!args[i].startsWith('-')) return args[i];
  }
  return undefined;
}

const c = (code: string, s: string): string => `\u001b[${code}m${s}\u001b[0m`;

async function simRun(fs: FileSystemService, args: string[], cwd: string, io: SimIo): Promise<number | null> {
  const projArg = argValue(args, '--project');
  const targets = await resolveTargets(fs, cwd, projArg);
  if (typeof targets === 'string') {
    io.out(`${targets}\r\n`);
    return 1;
  }
  const proj = targets.find((p) => p.exe || p.web) ?? targets[0];
  if (!proj) return 1;
  const refs = [...proj.text.matchAll(/<ProjectReference\s+Include="([^"]+)"/gi)].map((m) => m[1]);
  const all = await Promise.all(
    refs.map(async (r) => {
      const parts = `${proj.dir}/${r.replace(/\\/g, '/')}`.split('/');
      const out: string[] = [];
      for (const s of parts) (s === '..' ? out.pop() : s !== '.' && out.push(s));
      return loadProject(fs, out.join('/'));
    }),
  );
  const built = args.includes('--no-build') ? { ok: true } : await emitBuild(fs, [...all, proj], io, { quiet: true, summary: false });
  if (!built.ok) {
    io.out('\r\nThe build failed. Fix the build errors and run again.\r\n');
    return 1;
  }
  if (io.cancelled()) return null;
  const noProfile = args.includes('--no-launch-profile');
  const profile = argValue(args, '--launch-profile');
  const ls = await readText(fs, `${proj.dir}/Properties/launchSettings.json`).catch(() => '');
  const url = (!noProfile && ls && (new RegExp(`"${profile ?? '[^"]+'}"[\\s\\S]*?"applicationUrl"\\s*:\\s*"([^";]+)`).exec(ls)?.[1])) || 'http://localhost:5000';
  const rest = args.includes('--') ? args.slice(args.indexOf('--') + 1) : [];
  if (proj.web) {
    io.out(`${c('32', 'info')}: Microsoft.Hosting.Lifetime[14]\r\n      Now listening on: ${url}\r\n`);
    io.out(`${c('32', 'info')}: Microsoft.Hosting.Lifetime[0]\r\n      Application started. Press ${c('1', 'Ctrl+C')} to shut down.\r\n`);
    io.out(`${c('32', 'info')}: Microsoft.Hosting.Lifetime[0]\r\n      Hosting environment: Development\r\n`);
    io.out(`${c('32', 'info')}: Microsoft.Hosting.Lifetime[0]\r\n      Content root path: ${win(proj.dir)}\r\n`);
    let n = 0;
    while (!io.cancelled()) {
      await io.sleep(1000);
      if (++n % 5 === 0) io.out(`${c('32', 'info')}: Microsoft.AspNetCore.Hosting.Diagnostics[1]\r\n      Request starting HTTP/1.1 GET ${url}/weatherforecast - -\r\n`);
    }
    return null;
  }
  io.out(`${c('1;36', 'Kekenik simulated run')} ${c('2', `(${proj.name}, ${argValue(args, '-c', '--configuration') ?? 'Debug'}, ${argValue(args, '-f', '--framework') ?? proj.tfm})`)}\r\n`);
  await io.sleep(250);
  io.out(`${c('32', '✔')} Loaded configuration\r\n`);
  await io.sleep(200);
  io.out(`${c('33', '⚠ warning:')} cache is cold, ${c('4', 'warming up')}\r\n`);
  await io.sleep(200);
  const prog = await readText(fs, `${proj.dir}/Program.cs`).catch(() => '');
  for (const m of [...prog.matchAll(/Console\.WriteLine\(\$?"([^"{}]*)"\)/g)].slice(0, 5)) io.out(`${m[1]}\r\n`);
  if (rest.length) io.out(`args: ${rest.join(' ')}\r\n`);
  io.out(`${c('31', 'fail')}: ${proj.name}.Program[0]\r\n      Sample exception logged at ${win(proj.dir)}\\Program.cs:line 9\r\n`);
  io.out(`${c('2', `Server hint: browse http://localhost:5000 (not really)`)}\r\n`);
  return io.cancelled() ? null : 0;
}

function trx(tests: { name: string; ok: boolean; ms: number }[]): string {
  const rows = tests.map((t, i) => `    <UnitTestResult testName="${t.name}" outcome="${t.ok ? 'Passed' : 'Failed'}" duration="00:00:00.${String(t.ms).padStart(3, '0')}0000" testId="${i}">${t.ok ? '' : `<Output><ErrorInfo><Message>Assert.Equal() Failure: Expected: 5, Actual: 4</Message><StackTrace>   at ${t.name}() in C:\\Demo\\Tests\\Calc.cs:line 21</StackTrace></ErrorInfo></Output>`}</UnitTestResult>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<TestRun id="sim" name="sim" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010">\n  <Results>\n${rows}\n  </Results>\n</TestRun>\n`;
}

async function simTest(fs: FileSystemService, args: string[], cwd: string, io: SimIo): Promise<number> {
  const targets = await resolveTargets(fs, cwd, target(args));
  if (typeof targets === 'string') {
    io.out(`${targets}\r\n`);
    return 1;
  }
  const all = [
    { name: 'Tests.CalculatorTests.Add', ok: true, ms: 3 }, { name: 'Tests.CalculatorTests.Subtract', ok: true, ms: 1 },
    { name: 'Tests.CalculatorTests.Multiply', ok: false, ms: 12 }, { name: 'Tests.TextTests.NormalizeDigits_Persian', ok: true, ms: 2 },
  ];
  if (args.includes('--list-tests')) {
    io.out('The following Tests are available:\r\n');
    for (const t of all) io.out(`    ${t.name}\r\n`);
    return 0;
  }
  const built = await emitBuild(fs, targets, io, { summary: false });
  if (!built.ok) return 1;
  // `--filter "FullyQualifiedName=A|FullyQualifiedName~B"` (the only dialect the IDE emits).
  const filter = argValue(args, '--filter');
  const clauses = filter ? filter.split('|').map((c) => /^(?:FullyQualifiedName|Name)\s*([=~])\s*(.+)$/.exec(c.trim())).filter((m): m is RegExpExecArray => !!m) : [];
  const tests = clauses.length ? all.filter((t) => clauses.some((m) => (m[1] === '=' ? t.name === m[2] : t.name.includes(m[2])))) : all;
  if (filter && tests.length === 0) {
    io.out('No test matches the given testcase filter.\r\n');
    return 0;
  }
  io.out('Starting test execution, please wait...\r\nA total of 1 test files matched the specified pattern.\r\n');
  for (const t of tests) {
    await io.sleep(120);
    io.out(`  ${t.ok ? 'Passed' : 'Failed'} ${t.name} [${t.ms} ms]\r\n`);
  }
  const lg = argValue(args, '--logger');
  const file = /LogFileName=([^;]+)/.exec(lg ?? '')?.[1];
  if (file) {
    const dir = argValue(args, '--results-directory') ?? `${targets[0].dir}/TestResults`;
    await fs.mkdir(dir, true).catch(() => undefined);
    await writeText(fs, `${dir}/${file}`, trx(tests));
    io.out(`Results File: ${win(dir)}\\${file}\r\n`);
  }
  const failed = tests.filter((t) => !t.ok).length;
  io.out(`\r\n${failed ? 'Failed!' : 'Passed!'}  - Failed: ${failed}, Passed: ${tests.length - failed}, Skipped: 0, Total: ${tests.length}, Duration: ${tests.reduce((a, t) => a + t.ms, 0)} ms\r\n`);
  return failed ? 1 : 0;
}

async function simNew(fs: FileSystemService, args: string[], cwd: string, io: SimIo): Promise<number> {
  const tpl = args[1];
  if (!tpl || tpl === 'list') {
    io.out('Template Name        Short Name   Language    Tags\r\n-------------------  -----------  ----------  ----------------\r\nConsole App          console      [C#],F#,VB  Common/Console\r\nClass Library        classlib     [C#],F#,VB  Common/Library\r\nASP.NET Core Empty   web          [C#],F#     Web/Empty\r\nSolution File        sln,solution             Solution\r\n');
    return 0;
  }
  const out = argValue(args, '-o', '--output');
  const name = argValue(args, '-n', '--name') ?? (out ? baseOf(out) : baseOf(cwd));
  const dir = out ? (/^([A-Za-z]:)?\//.test(out) ? out : join(cwd, out)) : cwd;
  await fs.mkdir(dir, true).catch(() => undefined);
  const tfm = argValue(args, '-f', '--framework') ?? 'net11.0';
  if (tpl === 'sln' || tpl === 'slnx') {
    await writeText(fs, `${dir}/${name}.${tpl}`, tpl === 'slnx' ? '<Solution>\n</Solution>\n' : 'Microsoft Visual Studio Solution File, Format Version 12.00\r\n');
  } else if (tpl === 'gitignore' || tpl === 'editorconfig' || tpl === 'globaljson') {
    await writeText(fs, `${dir}/${tpl === 'globaljson' ? 'global.json' : '.' + tpl}`, tpl === 'globaljson' ? '{\n  "sdk": { "version": "11.0.100", "rollForward": "latestFeature" }\n}\n' : '# generated (simulated)\n');
  } else {
    const web = tpl === 'web' || tpl === 'webapi';
    const exe = web || tpl === 'console' || tpl === 'worker';
    await writeText(fs, `${dir}/${name}.csproj`, `<Project Sdk="Microsoft.NET.Sdk${web ? '.Web' : ''}">\n\n  <PropertyGroup>\n${exe ? '    <OutputType>Exe</OutputType>\n' : ''}    <TargetFramework>${tfm}</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n  </PropertyGroup>\n\n</Project>\n`);
    await writeText(fs, `${dir}/${exe ? 'Program.cs' : 'Class1.cs'}`, exe ? (web ? 'var app = WebApplication.CreateBuilder(args).Build();\napp.MapGet("/", () => "Hello World!");\napp.Run();\n' : 'Console.WriteLine("Hello, World!");\n') : `namespace ${name};\n\npublic class Class1\n{\n}\n`);
  }
  io.out(`The template "${tpl}" was created successfully.\r\n`);
  return 0;
}

async function simPackages(fs: FileSystemService, args: string[], cwd: string, io: SimIo): Promise<number> {
  const verb = args[0];
  if (verb === 'list') {
    const t = await resolveTargets(fs, cwd, args[1] && !args[1].startsWith('-') ? args[1] : undefined);
    const projs = typeof t === 'string' ? [] : t;
    const items = projs.map((p) => ({
      path: p.path.replace(/\//g, '\\'),
      frameworks: [{ framework: p.tfm, topLevelPackages: [...p.text.matchAll(/<PackageReference\s+Include="([^"]+)"(?:\s+Version="([^"]+)")?/gi)].filter((m) => m[2]).map((m) => ({ id: m[1], requestedVersion: m[2], resolvedVersion: m[2], latestVersion: m[2].replace(/^(\d+)\.(\d+)/, (_s, a: string, b: string) => `${a}.${Number(b) + 1}`) })) }],
    }));
    io.out(JSON.stringify({ version: 1, parameters: '--outdated', sources: ['https://api.nuget.org/v3/index.json'], projects: items }, null, 2) + '\r\n');
    return 0;
  }
  const projPath = args[1];
  const abs = projPath && /^([A-Za-z]:)?\//.test(projPath.replace(/\\/g, '/')) ? projPath.replace(/\\/g, '/') : join(cwd, projPath ?? '');
  let text = '';
  try {
    text = await readText(fs, abs);
  } catch {
    io.out(`error: Could not find project or directory '${projPath}'.\r\n`);
    return 1;
  }
  const id = args[3];
  if (verb === 'add') {
    const version = argValue(args, '--version') ?? '1.0.0';
    const next = /<ItemGroup>/.test(text) ? text.replace(/<\/ItemGroup>/, `  <PackageReference Include="${id}" Version="${version}" />\n  </ItemGroup>`) : text.replace('</Project>', `  <ItemGroup>\n    <PackageReference Include="${id}" Version="${version}" />\n  </ItemGroup>\n\n</Project>`);
    await writeText(fs, abs, next);
    io.out(`info : Adding PackageReference for package '${id}' into project '${win(abs)}'.\r\ninfo : Restored ${win(abs)} (in 190 ms).\r\ninfo : PackageReference for package '${id}' version '${version}' added to file '${win(abs)}'.\r\n`);
    return 0;
  }
  const re = new RegExp(`^[ \\t]*<PackageReference\\s+Include="${id}"[^>]*/>[ \\t]*\\r?\\n?`, 'im');
  if (!re.test(text)) {
    io.out(`error: Project '${win(abs)}' does not have a reference to '${id}'.\r\n`);
    return 1;
  }
  await writeText(fs, abs, text.replace(re, ''));
  io.out(`info : Removing PackageReference for package '${id}' from project '${win(abs)}'.\r\n`);
  return 0;
}

/** Runs one simulated `dotnet <args>`; resolves with the exit code (null = killed). */
/** DEMO ONLY: `dotnet format` over MemoryFs — finds trailing whitespace / missing final newline and writes the documented report shape. */
async function simFormat(fs: FileSystemService, args: string[], cwd: string, io: SimIo): Promise<number> {
  if (args.includes('--version')) {
    io.out('8.3.0-simulated\r\n');
    return 0;
  }
  const inc: string[] = [];
  const at = args.indexOf('--include');
  if (at >= 0) for (let i = at + 1; i < args.length && !args[i].startsWith('--'); i++) inc.push(args[i]);
  const abs = inc.map((p) => (/^([A-Za-z]:)?\//.test(p) ? p : `${cwd}/${p}`.replace(/\/\.$/, '')));
  const all = await walk(fs, cwd, (n) => /\.(cs|xaml)$/i.test(n));
  const files = abs.length ? all.filter((f) => abs.some((a) => f === a || f.startsWith(a + '/'))) : all;
  const verify = args.includes('--verify-no-changes');
  const report: { FileName: string; FilePath: string; FileChanges: { LineNumber: number; CharNumber: number; DiagnosticId: string; FormatDescription: string }[] }[] = [];
  io.out('(simulated dotnet format — demo backend)\r\n');
  for (const f of files) {
    const text = await readText(fs, f);
    const changes: { LineNumber: number; CharNumber: number; DiagnosticId: string; FormatDescription: string }[] = [];
    text.split('\n').forEach((l, i) => { if (/[ \t]+\r?$/.test(l)) changes.push({ LineNumber: i + 1, CharNumber: l.replace(/\r$/, '').trimEnd().length + 1, DiagnosticId: 'WHITESPACE', FormatDescription: 'Fix whitespace formatting. Delete 1 characters.' }); });
    if (changes.length === 0) continue;
    report.push({ FileName: f.slice(f.lastIndexOf('/') + 1), FilePath: f, FileChanges: changes });
    if (!verify) await writeText(fs, f, text.replace(/[ \t]+$/gm, ''));
  }
  const rd = argValue(args, '--report');
  if (verify && rd) {
    await fs.mkdir(rd, true);
    await writeText(fs, `${rd}/format-report.json`, JSON.stringify(report));
  }
  io.out(`Formatted ${verify ? 0 : report.length} of ${files.length} files.\r\n`);
  return verify && report.length ? 2 : 0;
}

export async function runSimDotnet(args: string[], cwd: string, fs: FileSystemService, io: SimIo): Promise<number | null> {
  const verb = args[0] ?? '';
  switch (verb) {
    case '--version':
      io.out('11.0.100\r\n');
      return 0;
    case '--list-sdks':
      io.out(SIM_SDKS.join('\r\n') + '\r\n');
      return 0;
    case '--list-runtimes':
      io.out(RUNTIMES.join('\r\n') + '\r\n');
      return 0;
    case '--info':
      io.out(eolLines('.NET SDK:', ' Version:           11.0.100', ' Commit:            sim', '', 'Runtime Environment:', ' OS Name:     Windows (simulated)', ' RID:         win-x64', ' Base Path:   C:/Program Files/dotnet/sdk/11.0.100/', '', 'Host:', '  Version:      11.0.0', '  Architecture: x64'));
      return 0;
    case 'restore':
    case 'clean': {
      const t = await resolveTargets(fs, cwd, target(args));
      if (typeof t === 'string') {
        io.out(`${t}\r\n`);
        return 1;
      }
      for (const p of t) {
        io.out(verb === 'restore' ? `  Restored ${win(p.path)} (in 143 ms).\r\n` : `  Cleaned ${win(p.dir)}\\bin\\Debug\r\n`);
        if (verb === 'restore' && isWpfProject(p.text)) await simRestoreAssets(fs, p.dir);
      }
      return 0;
    }
    case 'format':
      return simFormat(fs, args, cwd, io);
    case 'msbuild': {
      const t = await resolveTargets(fs, cwd, args.find((a, i) => i > 0 && !a.startsWith('-')));
      if (typeof t === 'string') {
        io.out(`${t}\r\n`);
        return 1;
      }
      for (const p of t) {
        if (!isWpfProject(p.text) || !args.some((a) => /MarkupCompilePass1|-t:Compile|-target:Compile/i.test(a))) continue;
        const files = await simGenerateMarkup(fs, p.dir, p.tfm, (c) => io.out(clashLine(c, p.path, 'warning')));
        for (const f of files) io.out(`  [simulated markup compile] ${f}\r\n`);
      }
      return 0;
    }
    case 'build':
    case 'publish': {
      const t = await resolveTargets(fs, cwd, target(args));
      if (typeof t === 'string') {
        io.out(`${t}\r\n\r\nBuild FAILED.\r\n    0 Warning(s)\r\n    1 Error(s)\r\n`);
        return 1;
      }
      const r = await emitBuild(fs, t, io, { summary: true });
      let clashed = false;
      if (r.ok) for (const p of t) if (isWpfProject(p.text)) await simGenerateMarkup(fs, p.dir, p.tfm, (c) => { clashed = true; io.out(clashLine(c, p.path, 'error')); });
      if (clashed) io.out('\r\nBuild FAILED.\r\n    0 Warning(s)\r\n    1 Error(s)\r\n');
      return io.cancelled() ? null : r.ok && !clashed ? 0 : 1;
    }
    case 'run':
      return simRun(fs, args, cwd, io);
    case 'watch':
      return simWatch(args, io);
    case 'test':
      return simTest(fs, args, cwd, io);
    case 'new':
      if (args[1] === 'tool-manifest') return simToolManifest(io);
      return simNew(fs, args, cwd, io);
    case 'ef':
      return simEf(args, fs, io);
    case 'tool':
      return simTool(args, fs, io);
    case 'add':
    case 'remove':
    case 'list':
      return simPackages(fs, args, cwd, io);
    case 'sln':
      io.out(`Project(s) added to the solution.\r\n`);
      return 0;
    default:
      io.out(`Could not execute because the specified command or file was not found.\r\n`);
      return 1;
  }
}
