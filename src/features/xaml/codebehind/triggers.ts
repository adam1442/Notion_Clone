import { debounce } from '@/core/async';
import { docEvents, listDocs, useDocs, type Doc } from '@/features/editor/service/documents';
import { isPowerSave } from '@/features/resources/powerSave';
import { normalizeKey } from '@/platform/path';
import { getRuntime } from '../project/runtime/service';
import { inspectGenerated } from './generated/inspect';
import { notifyFilesChanged, reopenProjects, waitFor } from './generated/lsNotify';
import { regenerate, resolveProject, rawUnresolved } from './generated/service';
import { genStatus } from './generated/status';
import { extractFor } from './nameMap';
import { signatureOf } from './names';
import { getCodeBehindSettings } from './settings';
import { setSuppressedListener } from './transform';

/** Automatic triggers: workspace open / first document of a project, XAML save with changed names, persistent false diagnostics. Never on keystrokes. */
const checked = new Set<string>();
const baseline = new Map<string, string>();
const lastDiag = new Map<string, number>();
const DIAG_COOLDOWN_MS = 90_000;
const tracked = new WeakSet<object>();

async function signatureFor(path: string): Promise<string | undefined> {
  const c = await resolveProject(path);
  if (!c) return undefined;
  const ex = extractFor(c.rt, c.p, path);
  return ex ? signatureOf(ex) : undefined;
}

async function onOpenCheck(path: string): Promise<void> {
  if (getCodeBehindSettings().autoSync === 'off') return;
  const c = await resolveProject(path);
  if (!c || checked.has(c.key)) return;
  checked.add(c.key);
  await waitFor(() => c.p.ready, 30_000, 500);
  const insp = await inspectGenerated(c.rt, c.p);
  genStatus.inspection(c.key, insp.namesOk && insp.xamls.length > 0);
  if (insp.needs && !isPowerSave()) void regenerate({ reason: 'open', path });
}

function trackXaml(doc: Doc): void {
  if (tracked.has(doc.model)) return;
  tracked.add(doc.model);
  void waitForIndex(doc.path).then(async () => {
    const sig = await signatureFor(doc.path);
    if (sig && !baseline.has(normalizeKey(doc.path))) baseline.set(normalizeKey(doc.path), sig);
  });
}

async function waitForIndex(path: string): Promise<void> {
  const c = await resolveProject(path);
  if (c) await waitFor(() => c.p.ready && c.p.hasXaml(path), 20_000, 500);
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
function onXamlSaved(doc: Doc): void {
  if (getCodeBehindSettings().autoSync !== 'onSave') return;
  const k = normalizeKey(doc.path);
  const t = saveTimers.get(k);
  if (t) clearTimeout(t);
  saveTimers.set(k, setTimeout(() => {
    saveTimers.delete(k);
    void (async () => {
      await new Promise((r) => setTimeout(r, 450)); // the runtime re-indexes the document 300 ms after its last change
      const sig = await signatureFor(doc.path);
      if (!sig) return;
      const prev = baseline.get(k);
      baseline.set(k, sig);
      if (prev === undefined) {
        const c = await resolveProject(doc.path);
        const insp = c ? await inspectGenerated(c.rt, c.p) : undefined;
        if (insp?.needs) void regenerate({ reason: 'save', path: doc.path }).then((r) => r && !r.ok && baseline.delete(k));
      } else if (prev !== sig) {
        void regenerate({ reason: 'save', path: doc.path }).then((r) => r && !r.ok && baseline.delete(k));
      }
    })();
  }, 800));
}

/** The server keeps reporting names that exist in XAML: regenerate when files are missing, otherwise only re-notify/reload (bounded). */
const onPersistentDiagnostics = debounce((path: string) => {
  void (async () => {
    if (getCodeBehindSettings().autoSync === 'off' || isPowerSave()) return;
    const c = await resolveProject(path);
    if (!c) return;
    const last = lastDiag.get(c.key) ?? 0;
    if (Date.now() - last < DIAG_COOLDOWN_MS) return;
    lastDiag.set(c.key, Date.now());
    const insp = await inspectGenerated(c.rt, c.p);
    genStatus.inspection(c.key, insp.namesOk && insp.xamls.length > 0);
    if (insp.needs) return void regenerate({ reason: 'diagnostics', path });
    notifyFilesChanged([...insp.files.map((f) => ({ path: f.path, created: false })), { path: c.p.info.path, created: false }]);
    if (!(await waitFor(() => rawUnresolved(c.p) === 0, 15_000))) await reopenProjects();
  })();
}, 2500);

export function onDocOpened(doc: Doc): void {
  const isXaml = /\.xaml$/i.test(doc.path);
  const isCodeBehind = /\.xaml\.cs$/i.test(doc.path);
  if (!isXaml && !isCodeBehind && !(getRuntime() && /\.cs$/i.test(doc.path))) return;
  if (isXaml) trackXaml(doc);
  if (isCodeBehind) void import('./activate').then((a) => a.activateFor(doc.path));
  void onOpenCheck(doc.path);
}

export function installTriggers(): void {
  docEvents.opened.event(onDocOpened);
  listDocs().forEach(onDocOpened);
  docEvents.dirtyChanged.event((doc) => {
    if (/\.xaml$/i.test(doc.path) && useDocs.getState().docs[doc.key]?.dirty === false) onXamlSaved(doc);
  });
  setSuppressedListener((path) => onPersistentDiagnostics(path));
}
