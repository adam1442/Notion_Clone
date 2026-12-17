import type * as M from 'monaco-editor';
import { reapplyDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { ensureRuntime, nameMaps } from './nameMap';
import { installCodeBehindProviders } from './provider';
import { setFilterContext } from './transform';

let installed: Promise<boolean> | null = null;
const disposables: M.IDisposable[] = [];

function applyContext(csPath: string): void {
  const m = nameMaps.get(csPath);
  setFilterContext(csPath, m ? { names: m.nameSet, className: m.simpleName, paired: true } : null);
  reapplyDiagnostics(csPath);
}

/** Lazy activation of the fallback layer (providers, index subscription); idempotent. Resolves the name map of `path` too. */
export async function activateFor(path: string): Promise<void> {
  installed ??= (async () => {
    const rt = await ensureRuntime();
    if (!rt) return false;
    nameMaps.start(rt);
    nameMaps.onDidChange((p) => applyContext(p));
    disposables.push(...(await installCodeBehindProviders()));
    return true;
  })().then((ok) => {
    if (!ok) installed = null;
    return ok;
  });
  if (!(await installed)) return;
  const had = nameMaps.get(path);
  const m = await nameMaps.ensure(path);
  if (m && had === m) applyContext(path);
}

export function deactivate(): void {
  disposables.splice(0).forEach((d) => d.dispose());
  installed = null;
}
