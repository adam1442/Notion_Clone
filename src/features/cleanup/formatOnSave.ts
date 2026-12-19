import { delay } from '@/core/async';
import { createLogger } from '@/core/log';
import { reloadDoc, getDoc, getDocState } from '@/features/editor/service/documents';
import { registerFormatter, saveEvents } from '@/features/editor/service/saveService';
import { historyHooks } from '@/features/history/hooks';
import { getSetting } from '@/features/settings/api';

const log = createLogger('format.onSave');
export type FormatOnSave = 'off' | 'lsp' | 'lsp+usings' | 'dotnetFormatWhitespace';
const mode = (): FormatOnSave => getSetting<FormatOnSave>('format.onSave');
const isCs = (p: string): boolean => /\.cs$/i.test(p);
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let busy = false;

/** Pre-save formatter (LSP). Bounded to ~3 s per step and silently skipped when the server is not ready — it can never prevent a save. */
async function preSave(path: string): Promise<void> {
  const m = mode();
  if ((m !== 'lsp' && m !== 'lsp+usings') || !isCs(path)) return;
  const { lspFormatReady, lspFormatDoc, lspOrganizeUsings } = await import('./lspFormat');
  if (!lspFormatReady()) return;
  await historyHooks.beforeOperation('Before format on save', [path]);
  await lspFormatDoc(path, 3000);
  if (m === 'lsp+usings') await lspOrganizeUsings(path, 3000);
}

async function postSaveDotnet(path: string): Promise<void> {
  if (busy || !getDoc(path)) return;
  busy = true;
  try {
    const [{ planScope }, { runDotnetFormat, dotnetFormatAvailable }] = await Promise.all([import('./scope'), import('./dotnetFormat')]);
    if (!(await dotnetFormatAvailable()).ok) return;
    const plan = await planScope({ scope: 'file', path });
    if (!plan.target) return;
    await historyHooks.beforeOperation('Before dotnet format (on save)', [path]);
    const r = await runDotnetFormat({ kind: 'whitespace', target: plan.target, folder: plan.folderMode, include: plan.include, lowMemory: getSetting<boolean>('build.lowMemoryMode') }, 'dotnetWhitespace', { cwd: plan.cwd, label: 'dotnet format whitespace (on save)' });
    const doc = getDoc(path);
    if (r.code === 0 && doc && !getDocState(path)?.dirty) await reloadDoc(path);
  } catch (e) {
    log.warn('dotnet format on save failed', e);
  } finally {
    busy = false;
  }
}

export function installFormatOnSave(): void {
  registerFormatter(async ({ path }) => { await preSave(path); });
  saveEvents.afterSave.event(({ path }) => {
    if (mode() !== 'dotnetFormatWhitespace' || !isCs(path)) return;
    const prev = timers.get(path);
    if (prev) clearTimeout(prev);
    timers.set(path, setTimeout(() => { timers.delete(path); void delay(0).then(() => postSaveDotnet(path)); }, 2000));
  });
}
