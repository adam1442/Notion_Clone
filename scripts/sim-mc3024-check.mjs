// Browser-demo backend check: a XAML with Name + x:Name on one element makes the simulated markup compile emit MC3024 (like Windows),
// the real output parser classifies it as a markup blocker and no generated file is written. Run: node scripts/sim-mc3024-check.mjs
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'node_modules/.cache/sim-mc3024.mjs');
await build({
  stdin: { contents: `export { runSimDotnet } from './src/platform/web/simDotnet'; export { MemoryFs } from './src/platform/web/memoryFs'; export { parseMsbuildIssues, isMarkupBlocker } from './src/features/xaml/codebehind/generated/msbuildDiag';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') }, logLevel: 'error', loader: { '.css': 'empty' },
});
const m = await import(pathToFileURL(out).href);
const fs = new m.MemoryFs();
const enc = new TextEncoder();
const put = async (p, t) => { await fs.mkdir(p.slice(0, p.lastIndexOf('/')), true).catch(() => {}); await fs.writeBytes(p, enc.encode(t)); };
const D = 'C:/Demo/Kekenik Anim/App';
await put(`${D}/App.Wpf.csproj`, '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>net8.0-windows</TargetFramework><UseWPF>true</UseWPF></PropertyGroup></Project>');
const xaml = (attrs) => `<Window x:Class="App.MainWindow" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">\n  <Grid ${attrs}>\n  </Grid>\n</Window>\n`;
await put(`${D}/MainWindow.xaml`, xaml('x:Name="Root" Name="Root"'));
const run = async () => { const lines = []; const code = await m.runSimDotnet(['msbuild', `${D}/App.Wpf.csproj`, '-t:ResolveReferences;MarkupCompilePass1'], D, fs, { out: (s) => lines.push(...s.split(/\r?\n/)), cancelled: () => false, sleep: async () => {} }); return { code, lines }; };
const has = async () => (await fs.readDir(`${D}/obj/Debug/net8.0-windows`).catch(() => [])).length > 0;
let r = await run();
const issues = m.parseMsbuildIssues(r.lines);
let fail = 0;
const ok = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) fail++; };
console.log(r.lines.filter(Boolean)[0]);
ok('MC3024 reported with line/column', issues.length === 1 && issues[0].code === 'MC3024' && issues[0].line === 2 && issues[0].column === 23);
ok('classified as markup blocker', issues.length === 1 && m.isMarkupBlocker(issues[0]));
ok('no generated file written', !(await has()));
await put(`${D}/MainWindow.xaml`, xaml('x:Name="Root"'));
r = await run();
ok('fixed XAML: no issues and generated file written', m.parseMsbuildIssues(r.lines).length === 0 && (await has()));
process.exit(fail ? 1 : 0);
