import { platform } from '@/app/services';
import { BuildAccumulator } from '@/features/build/msbuildParser';
import { EMPTY_SUMMARY } from '@/features/build/buildStore';
import { dotnetCommands, formatCommandLine, type DotnetCommand } from '@/features/dotnet/commands';
import { DotnetService } from '@/features/dotnet/service';
import type { TaskHandle } from '@/features/dotnet/taskRunner';
import { EditorService } from '@/features/editor/service/EditorService';
import { projectService } from '@/features/project/projectService';
import { getSetting } from '@/features/settings/api';
import { throttle } from '@/core/async';
import { basename, dirname, isUnder, join, normalize } from '@/platform/path';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import type { PublishProfile } from './model';
import { explicitArgs } from './pubxml';
import { phaseOf, resolveOutDir } from './phases';
import { defaultZipPath, smokeLaunch, zipFolder } from './postActions';
import { historyKey, publishLog, pushHistory, resetPublishLog, usePublish } from './store';
import { scanFolder } from './summary';

export interface PublishRequest { projectPath: string; profile: PublishProfile; /** The profile exists on disk and is passed as -p:PublishProfile. */ saved: boolean }

let task: TaskHandle | null = null;
let running = false;

export const isPublishing = (): boolean => running;

function isSafeToClean(projectPath: string, outDir: string): boolean {
  const pd = dirname(projectPath);
  return isUnder(pd, outDir) && normalize(outDir).toLowerCase() !== normalize(pd).toLowerCase();
}

async function step(cmd: DotnetCommand, label: string, onLine: (l: string) => void, projectPath: string): Promise<number | null> {
  publishLog.ring.push(`> ${formatCommandLine(cmd)}`);
  task = await DotnetService.exec(cmd, { cwd: dirname(projectPath), label, kind: 'build', maxLines: publishLog.ring.max, onLine });
  const r = await task.done;
  if (r.error && !r.cancelled) return r.code ?? -1;
  return r.cancelled ? null : r.code;
}

export async function runPublish(req: PublishRequest): Promise<boolean> {
  if (running) {
    notify({ kind: 'warning', title: 'Publish already running', message: 'Cancel the current publish first.', timeoutMs: 2500 });
    return false;
  }
  running = true;
  const p = req.profile;
  const fs = platform().fs;
  const outDir = resolveOutDir(req.projectPath, p.publishDir);
  const startedAt = Date.now();
  const ring = resetPublishLog(getSetting<number>('publish.logLines'));
  const flags = DotnetService.flags();
  const publish = dotnetCommands.publish(req.projectPath, flags, { configuration: p.configuration, framework: p.targetFramework || undefined, runtime: p.runtimeIdentifier || undefined, selfContained: p.selfContained });
  publish.args.push('-nologo', '-tl:off');
  if (req.saved) publish.args.push(`-p:PublishProfile=${p.name}`);
  else publish.args.push(...explicitArgs(p), `-p:PublishDir=${outDir}`);
  if (p.version.trim()) publish.args.push(`-p:Version=${p.version.trim()}`);
  const steps: { cmd: DotnetCommand; label: string }[] = [];
  if (p.runtimeIdentifier && getSetting<boolean>('publish.autoRestore')) {
    const r = dotnetCommands.restore(req.projectPath, flags);
    steps.push({ cmd: { ...r, args: [...r.args, '-r', p.runtimeIdentifier] }, label: `restore -r ${p.runtimeIdentifier}` });
  }
  steps.push({ cmd: publish, label: `publish ${basename(req.projectPath)}` });
  const acc = new BuildAccumulator({ projectOf: (f) => projectService.getProjectForFile(f)?.path });
  usePublish.setState({
    status: 'running', projectPath: req.projectPath, profileName: p.name, phase: 'Preparing', phases: ['Preparing'], startedAt, endedAt: undefined,
    commandLine: steps.map((s) => formatCommandLine(s.cmd)).join('  &&  '), rawVersion: 0, build: EMPTY_SUMMARY, result: null, message: '',
  });
  if (getSetting<boolean>('publish.revealPanel')) useLayout.getState().showToolWindow('publish');
  const push = throttle(() => usePublish.setState((s) => ({ build: acc.snapshot(), rawVersion: s.rawVersion + 1 })), 150);
  let phase = 'Preparing';
  const onLine = (line: string): void => {
    ring.push(line);
    acc.feed(line);
    const np = phaseOf(line, phase);
    if (np !== phase) { phase = np; usePublish.setState((s) => ({ phase: np, phases: s.phases.includes(np) ? s.phases : [...s.phases, np] })); }
    push();
  };

  let code: number | null = 0;
  try {
    await EditorService.saveAll().catch(() => 0);
    if (p.cleanOutput) {
      if (isSafeToClean(req.projectPath, outDir) && (await fs.stat(outDir))) {
        ring.push(`Cleaning ${outDir}`);
        await fs.remove(outDir, { recursive: true }).catch((e) => ring.push(`Could not clean the output folder: ${e instanceof Error ? e.message : String(e)}`));
      } else if (!isSafeToClean(req.projectPath, outDir)) ring.push('Output folder is outside the project: not cleaned by Kekenik (DeleteExistingFiles is passed to MSBuild instead).');
    }
    for (const s of steps) {
      code = await step(s.cmd, s.label, onLine, req.projectPath);
      if (code !== 0) break;
    }
  } catch (e) {
    ring.push(`Publish failed to start: ${e instanceof Error ? e.message : String(e)}`);
    code = -1;
  }
  task = null;
  const summary = acc.snapshot();
  const cancelled = code === null;
  const ok = code === 0 && summary.errorCount === 0;
  const endedAt = Date.now();
  if (!ok) {
    usePublish.setState((s) => ({ status: cancelled ? 'cancelled' : 'failed', endedAt, build: summary, rawVersion: s.rawVersion + 1, message: cancelled ? 'Cancelled.' : `${summary.errorCount} error(s) · exit code ${code}` }));
    running = false;
    if (!cancelled) { useLayout.getState().showToolWindow('publish'); notify({ kind: 'error', title: 'Publish failed', message: `${summary.errorCount} error(s), ${summary.warningCount} warning(s)`, timeoutMs: 4500 }); }
    return false;
  }
  usePublish.setState((s) => ({ phase: 'Collecting results', phases: [...s.phases, 'Collecting results'], build: summary }));
  const result = await finish(req, outDir, ring.push.bind(ring));
  usePublish.setState((s) => ({ status: 'succeeded', endedAt: Date.now(), build: summary, result, rawVersion: s.rawVersion + 1, phase: 'Done', phases: [...s.phases, 'Done'], message: '' }));
  void pushHistory(historyKey(req.projectPath, p.name), { at: endedAt, ok: true, ms: endedAt - startedAt, files: result.summary.files, bytes: result.summary.bytes, rid: p.runtimeIdentifier, zipBytes: result.zipBytes });
  running = false;
  notify({ kind: 'success', title: 'Publish succeeded', message: `${result.summary.files} files · ${(result.summary.bytes / 1048576).toFixed(1)} MB · ${((endedAt - startedAt) / 1000).toFixed(1)} s`, timeoutMs: 6000, actions: [{ label: 'Open folder', run: () => void platform().system.revealInOsExplorer(outDir) }] });
  return true;
}

async function finish(req: PublishRequest, outDir: string, log: (l: string) => void) {
  const fs = platform().fs;
  const p = req.profile;
  for (const rel of p.extraFiles.split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean)) {
    try { await fs.copy(join(dirname(req.projectPath), rel.replace(/\\/g, '/')), join(outDir, basename(rel.replace(/\\/g, '/')))); log(`Copied extra file ${rel}`); } catch (e) { log(`Could not copy ${rel}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const summary = await scanFolder(outDir, getSetting<number>('publish.topFiles'));
  const result = { outDir, summary } as import('./store').PublishResult;
  if (p.zipAfter) Object.assign(result, await makeZip(req.projectPath, p, outDir));
  return result;
}

export async function makeZip(projectPath: string, p: PublishProfile, outDir: string): Promise<{ zipPath?: string; zipBytes?: number; message?: string }> {
  const zipPath = defaultZipPath(outDir, `${basename(projectPath).replace(/\.[^.]+$/, '')}-${p.name}${p.runtimeIdentifier ? `-${p.runtimeIdentifier}` : ''}`);
  publishLog.ring.push(`Creating ${zipPath}`);
  const r = await zipFolder(outDir, zipPath);
  if (!r.ok) { notify({ kind: 'error', title: 'Zip failed', message: r.error ?? 'Unknown error' }); return { message: r.error }; }
  const st = await platform().fs.stat(zipPath);
  return { zipPath, zipBytes: st?.size };
}

/** Panel button: zip the last successful output. */
export async function zipLastResult(p: PublishProfile): Promise<void> {
  const s = usePublish.getState();
  if (!s.result) return;
  const z = await makeZip(s.projectPath, p, s.result.outDir);
  if (z.zipPath) usePublish.setState({ result: { ...s.result, ...z } });
  if (z.zipPath) notify({ kind: 'success', title: 'Zip created', message: z.zipPath, timeoutMs: 5000, actions: [{ label: 'Show', run: () => void platform().system.revealInOsExplorer(z.zipPath as string) }] });
}

export async function smokeLastResult(): Promise<void> {
  const s = usePublish.getState();
  const exe = s.result?.summary.exes[0];
  if (!s.result || !exe) { notify({ kind: 'info', title: 'Smoke launch', message: 'No .exe found in the output folder.' }); return; }
  usePublish.setState({ result: { ...s.result, smoke: 'Running…' } });
  const r = await smokeLaunch(join(s.result.outDir, exe.path), s.result.outDir, getSetting<number>('publish.smokeSeconds'));
  usePublish.setState((st) => (st.result ? { result: { ...st.result, smoke: `${r.ok ? '✔' : '✖'} ${r.message}` } } : {}));
}

export async function cancelPublish(): Promise<void> {
  await task?.cancel();
}
