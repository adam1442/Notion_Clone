import { CancellationTokenSource, type CancellationToken } from '@/core/async';
import { createLogger } from '@/core/log';
import { platformReady } from '@/app/services';
import { BuildService } from '@/features/build/buildService';
import { EMPTY_SUMMARY, getBuildRaw, resetBuildRaw, useBuild } from '@/features/build/buildStore';
import { decodeBytes, encodeText } from '@/features/editor/io/encoding';
import { getDoc, getDocState, listDocs, reloadDoc } from '@/features/editor/service/documents';
import { saveDoc } from '@/features/editor/service/saveService';
import { contentHash } from '@/features/history/hash';
import { currentBytes, listRevisions, looksBinary, markOwnWrite, restoreRevision, snapshotPaths } from '@/features/history/service';
import { getSetting } from '@/features/settings/api';
import { formatXaml } from '@/features/xaml/x3/format';
import { getFormatSettings } from '@/features/xaml/x3/settings';
import { useLayout } from '@/state/layout.store';
import { notify, useNotifications } from '@/state/notifications.store';
import { normalizeKey } from '@/platform/path';
import { dotnetFormatAvailable, runDotnetFormat, specForStep, stepToKind } from './dotnetFormat';
import { lspFormatDoc, lspOrganizeUsings } from './lspFormat';
import { replaceModelText } from './modelEdit';
import { STEP_META } from './profiles';
import { planScope } from './scope';
import { TEXT_STEPS } from './textSteps';
import type { CleanupOutcome, CleanupProfile, CleanupRequest, CleanupStepId, Finding, PreviewResult } from './types';

const log = createLogger('cleanup');
const MAX_SNAPSHOT = 2000;
const MAX_TEXT_PREVIEW = 800;
const ext = (p: string): string => p.slice(p.lastIndexOf('.')).toLowerCase();

type Transform = (text: string) => string | null;

function transformFor(step: CleanupStepId): { fn: Transform; exts?: string[] } | null {
  if (step === 'trimWhitespace' || step === 'finalNewline') return { fn: TEXT_STEPS[step] };
  if (step === 'xamlFormat') return { fn: (t) => { const r = formatXaml(t, getFormatSettings()) as { ok: boolean; text?: string }; return r.ok && typeof r.text === 'string' ? r.text : null; }, exts: ['.xaml'] };
  return null;
}

/** Applies a text transform to one file: through the model when it is open (undoable), otherwise on disk with its own encoding. */
async function transformFile(path: string, fn: Transform, touched: Set<string>): Promise<boolean> {
  const doc = getDoc(path);
  if (doc) {
    if (getDocState(path)?.readOnly) return false;
    const next = fn(doc.model.getValue());
    if (next === null || !replaceModelText(doc.model, next)) return false;
    touched.add(path);
    return true;
  }
  const fs = (await platformReady).fs;
  const bytes = await fs.readBytes(path).catch(() => null);
  if (!bytes || looksBinary(bytes)) return false;
  const dec = decodeBytes(bytes);
  const next = fn(dec.text);
  if (next === null || next === dec.text) return false;
  markOwnWrite(path);
  await fs.writeBytes(path, encodeText(next, dec.encoding, dec.bom).bytes, { atomic: true });
  return true;
}

const inScopeDocs = (files: string[]): string[] => {
  const keys = new Set(files.map(normalizeKey));
  return listDocs().filter((d) => keys.has(d.key)).map((d) => d.path);
};

async function saveTouched(touched: Set<string>): Promise<void> {
  for (const p of touched) if (getDocState(p)?.dirty) await saveDoc(p, { raw: true });
  touched.clear();
}

async function reloadChangedDocs(files: string[]): Promise<void> {
  const fs = (await platformReady).fs;
  for (const p of inScopeDocs(files)) {
    const st = await fs.stat(p).catch(() => null);
    const doc = getDoc(p);
    if (st && doc && !getDocState(p)?.dirty && Math.abs(st.mtimeMs - doc.mtimeMs) > 1) await reloadDoc(p).catch((e) => log.warn('reload failed', e));
  }
}

export async function previewCleanup(req: CleanupRequest, profile: CleanupProfile, token?: CancellationToken): Promise<PreviewResult> {
  const plan = await planScope(req);
  const res: PreviewResult = { findings: [], files: 0, byRule: {}, notes: [...plan.notes], dotnetOk: true };
  const add = (f: Finding): void => { res.findings.push(f); res.byRule[f.rule] = (res.byRule[f.rule] ?? 0) + 1; };
  const textSteps = profile.steps.filter((s) => s === 'trimWhitespace' || s === 'finalNewline');
  if (textSteps.length) {
    const fs = (await platformReady).fs;
    for (const p of plan.files.slice(0, MAX_TEXT_PREVIEW)) {
      if (token?.isCancellationRequested) break;
      const text = getDoc(p)?.model.getValue() ?? decodeBytes(await fs.readBytes(p).catch(() => new Uint8Array())).text;
      if (profile.steps.includes('trimWhitespace')) { const i = text.split('\n').findIndex((l) => /[ \t]+\r?$/.test(l)); if (i >= 0) add({ file: p, line: i + 1, col: 1, rule: 'TrailingWhitespace', text: 'Trailing whitespace', step: 'trimWhitespace' }); }
      if (profile.steps.includes('finalNewline') && text.length > 0 && !text.endsWith('\n')) add({ file: p, line: text.split('\n').length, col: 1, rule: 'FinalNewline', text: 'Missing final newline', step: 'finalNewline' });
    }
    if (plan.files.length > MAX_TEXT_PREVIEW) res.notes.push(`Text steps were previewed for the first ${MAX_TEXT_PREVIEW} of ${plan.files.length} files.`);
  }
  if (profile.steps.some((s) => s === 'lspFormat' || s === 'organizeUsings' || s === 'xamlFormat')) res.notes.push('Language-server and XAML steps cannot be previewed; they run on open documents (XAML also on disk).');
  const dn = profile.steps.filter((s) => stepToKind(s));
  if (dn.length) {
    const avail = await dotnetFormatAvailable();
    if (!avail.ok) { res.dotnetOk = false; res.notes.push(avail.reason ?? 'dotnet format is unavailable.'); }
    else if (!plan.target) res.notes.push('No project or solution for this scope — dotnet steps skipped.');
    else {
      for (const step of dn) {
        if (token?.isCancellationRequested) break;
        const s = specForStep(step, profile);
        if (!s || (plan.folderMode && s.kind !== 'whitespace')) continue;
        const r = await runDotnetFormat({ ...s, target: plan.target, folder: plan.folderMode, include: plan.include, verify: true, lowMemory: getSetting<boolean>('build.lowMemoryMode') }, step, { cwd: plan.cwd, token, label: `Preview: ${STEP_META[step].label}` });
        r.findings.forEach(add);
        if (r.code !== 0 && r.code !== 2 && !r.cancelled) res.notes.push(`${STEP_META[step].label}: dotnet format exited with code ${r.code} — ${r.lines.slice(-3).join(' | ')}`);
      }
    }
  }
  res.files = new Set(res.findings.map((f) => normalizeKey(f.file))).size;
  return res;
}

export async function runCleanup(req: CleanupRequest, profile: CleanupProfile, o: { token?: CancellationToken; progress?: (msg: string) => void; out?: (line: string) => void }): Promise<CleanupOutcome> {
  const say = (m: string): void => { o.progress?.(m); o.out?.(m); };
  const plan = await planScope(req);
  const out: CleanupOutcome = { snapshots: {}, changed: [], notes: [...plan.notes], cancelled: false };
  const cancelled = (): boolean => !!o.token?.isCancellationRequested;
  const touched = new Set<string>();

  say('Saving modified files in scope…');
  for (const p of inScopeDocs(plan.files)) if (getDocState(p)?.dirty && !getDocState(p)?.readOnly) await saveDoc(p, { raw: true });

  say(`Local History: snapshot “Before cleanup” (${Math.min(plan.files.length, MAX_SNAPSHOT)} files)…`);
  const snaps = await snapshotPaths(plan.files.slice(0, MAX_SNAPSHOT), 'before', { label: 'Before cleanup', urgent: true });
  snaps.forEach((r, p) => (out.snapshots[p] = r.id));
  if (plan.files.length > MAX_SNAPSHOT) out.notes.push(`Only ${MAX_SNAPSHOT} files were snapshotted (scope has ${plan.files.length}); undo covers those.`);

  let i = 0;
  for (const step of profile.steps) {
    if (cancelled()) { out.cancelled = true; break; }
    i++;
    say(`[${i}/${profile.steps.length}] ${STEP_META[step].label}…`);
    const tf = transformFor(step);
    if (tf) {
      let n = 0;
      for (const p of plan.files) {
        if (cancelled()) break;
        if (tf.exts && !tf.exts.includes(ext(p))) continue;
        if (await transformFile(p, tf.fn, touched).catch(() => false)) n++;
      }
      say(`    ${n} file(s) modified`);
      continue;
    }
    if (step === 'lspFormat' || step === 'organizeUsings') {
      const docs = inScopeDocs(plan.files).filter((p) => ext(p) === '.cs');
      let n = 0;
      for (const p of docs) {
        if (cancelled()) break;
        if (step === 'lspFormat') { const r = await lspFormatDoc(p, 6000); if (r === 'applied') { n++; touched.add(p); } else if (r === 'unavailable') { out.notes.push('Language server is not ready — LSP steps skipped.'); break; } }
        else if (await lspOrganizeUsings(p, 6000)) { n++; touched.add(p); }
      }
      const skipped = plan.files.filter((p) => ext(p) === '.cs').length - docs.length;
      say(`    ${n} open file(s) changed${skipped > 0 ? `, ${skipped} closed file(s) skipped (language-server steps work on open documents)` : ''}`);
      continue;
    }
    // dotnet format steps work on disk
    await saveTouched(touched);
    const s = specForStep(step, profile);
    if (!s) continue;
    if (!plan.target || (plan.folderMode && s.kind !== 'whitespace')) { say('    skipped (no project / solution for this scope)'); continue; }
    const avail = await dotnetFormatAvailable();
    if (!avail.ok) { out.notes.push(avail.reason ?? 'dotnet format unavailable'); say(`    skipped: ${avail.reason}`); continue; }
    const r = await runDotnetFormat({ ...s, target: plan.target, folder: plan.folderMode, include: plan.include, lowMemory: getSetting<boolean>('build.lowMemoryMode') }, step, { cwd: plan.cwd, token: o.token, onLine: o.out, label: STEP_META[step].label });
    if (r.cancelled) { out.cancelled = true; break; }
    if (r.code !== 0) { out.notes.push(`${STEP_META[step].label}: exit code ${r.code}`); say(`    exit code ${r.code}`); }
    await reloadChangedDocs(plan.files);
  }
  await saveTouched(touched);
  await reloadChangedDocs(plan.files);

  for (const [p, id] of Object.entries(out.snapshots)) {
    const bytes = await currentBytes(p);
    const rev = (await listRevisions(p)).find((r) => r.id === id);
    if (bytes && rev && (await contentHash(bytes)) !== rev.hash) out.changed.push(p);
  }
  say(`Done: ${out.changed.length} file(s) changed${out.cancelled ? ' (cancelled)' : ''}.`);
  return out;
}

export async function undoCleanup(o: CleanupOutcome): Promise<number> {
  let n = 0;
  for (const p of o.changed) {
    const rev = (await listRevisions(p)).find((r) => r.id === o.snapshots[p]);
    if (rev) { await restoreRevision(p, rev, 'Before undo cleanup'); n++; }
  }
  return n;
}

let running = false;
export const isCleanupRunning = (): boolean => running;

/** Dialog / action entry point: progress notification with Cancel, output in the Build window, Undo offer. */
export async function runCleanupWithUi(req: CleanupRequest, profile: CleanupProfile): Promise<CleanupOutcome | null> {
  if (running) { notify({ kind: 'warning', title: 'Cleanup Code', message: 'A cleanup is already running.', timeoutMs: 2500 }); return null; }
  running = true;
  const cts = new CancellationTokenSource();
  const useOutput = !BuildService.isRunning;
  let flush = (): void => undefined;
  if (useOutput) {
    resetBuildRaw(getSetting<number>('build.bufferLines'));
    useBuild.setState({ status: 'running', title: `Cleanup Code — ${profile.name}`, commandLine: `${profile.steps.map((s) => STEP_META[s].label).join(' → ')}`, startedAt: Date.now(), endedAt: undefined, summary: EMPTY_SUMMARY, rawVersion: 0, cursor: -1 });
    useLayout.getState().showToolWindow('build');
    flush = () => useBuild.setState((s) => ({ rawVersion: s.rawVersion + 1 }));
  }
  const id = notify({ kind: 'info', title: `Cleanup Code — ${profile.name}`, message: 'Starting…', timeoutMs: 0, group: 'build', actions: [{ label: 'Cancel', run: () => cts.cancel() }] });
  const setMsg = (m: string): void => useNotifications.setState((s) => ({ items: s.items.map((n) => (n.id === id ? { ...n, message: m } : n)) }));
  try {
    const outcome = await runCleanup(req, profile, { token: cts.token, progress: setMsg, out: (l) => { if (useOutput) { getBuildRaw().push(l); flush(); } } });
    useNotifications.getState().dismiss(id);
    if (useOutput) useBuild.setState({ status: outcome.cancelled ? 'cancelled' : 'succeeded', endedAt: Date.now() });
    notify({
      kind: outcome.cancelled ? 'warning' : 'success', title: outcome.cancelled ? 'Cleanup cancelled' : 'Cleanup finished',
      message: `${outcome.changed.length} file(s) changed. Snapshot “Before cleanup” is in Local History.${outcome.notes.length ? ` ${outcome.notes[0]}` : ''}`,
      timeoutMs: 12000, group: 'build',
      actions: outcome.changed.length ? [{ label: 'Undo cleanup', run: () => void undoCleanup(outcome).then((n) => notify({ kind: 'info', title: 'Cleanup undone', message: `${n} file(s) restored from history.`, timeoutMs: 3500 })) }] : undefined,
    });
    return outcome;
  } catch (e) {
    useNotifications.getState().dismiss(id);
    if (useOutput) useBuild.setState({ status: 'failed', endedAt: Date.now() });
    notify({ kind: 'error', title: 'Cleanup failed', message: e instanceof Error ? e.message : String(e), timeoutMs: 8000 });
    return null;
  } finally {
    running = false;
  }
}
