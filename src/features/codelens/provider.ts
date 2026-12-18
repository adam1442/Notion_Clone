import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { getDocState } from '@/features/editor/service/documents';
import { modelPath } from '@/features/lsp/adapters/convert';
import { recordRequest } from '@/features/lsp/featureTelemetry';
import { lspLogStore } from '@/features/lsp/stores/logStore';
import { fileExcluded, passesTargets, symbolAt } from './classify';
import { execLensCommand, toMonacoCommand } from './commands';
import { codeLensChanged, codeLensRegistry, isEnabled, type CodeLensContributor, type Lens, type LensCommand } from './registry';
import { codeLensGate, getCodeLensSettings, onCodeLensChanged, type CodeLensSettings } from './settings';

/**
 * ONE Monaco code-lens provider per language set; it merges every enabled contributor of the registry.
 * Requests are skipped entirely for disabled contributors, gated by Power Save / file size, delayed by `debounceMs`
 * (so Monaco's cancel-on-edit drops superseded requests), and resolved lazily (only lenses in the viewport) unless the
 * resolve mode says otherwise.
 */
interface Meta { lens: Lens; contributor: CodeLensContributor; key: string; model: M.editor.ITextModel }
interface Resolved { t: number; command?: LensCommand; zero?: boolean; hidden?: boolean }

const meta = new WeakMap<object, Meta>();
const resolvedCache = new Map<string, Resolved>();
const CACHE_MAX = 600;
const EMPTY = { lenses: [] as M.languages.CodeLens[], dispose() {} };

const putCache = (key: string, r: Resolved): void => {
  resolvedCache.set(key, r);
  if (resolvedCache.size > CACHE_MAX) resolvedCache.delete(resolvedCache.keys().next().value as string);
};
export const clearCodeLensCache = (): number => { const n = resolvedCache.size; resolvedCache.clear(); return n; };

const wait = (ms: number, token: M.CancellationToken): Promise<void> =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    token.onCancellationRequested(() => { clearTimeout(t); resolve(); });
  });

export function registerCodeLensProvider(monaco: typeof M, languages: readonly string[]): M.IDisposable {
  const changed = new Emitter<void>();
  const log = (s: CodeLensSettings, text: string): void => { if (s.logRequests) lspLogStore.append('info', `[codelens] ${text}`); };
  const fresh = (key: string, s: CodeLensSettings): Resolved | undefined => {
    const r = resolvedCache.get(key);
    return r && Date.now() - r.t <= s.cacheTtlSec * 1000 ? r : undefined;
  };
  /** Pending lenses of “on demand” mode, by key. */
  const pending = new Map<string, Meta>();
  const lastGood = new Map<string, { ids: string[]; lenses: M.languages.CodeLens[]; version: number }>();

  async function resolveOne(m: Meta, token: M.CancellationToken, s: CodeLensSettings): Promise<Resolved> {
    const hit = fresh(m.key, s);
    if (hit) return hit;
    const t0 = performance.now();
    let r: Resolved;
    if (m.lens.command) r = { t: Date.now(), command: m.lens.command, zero: m.lens.zero };
    else if (!m.contributor.resolve) r = { t: Date.now(), hidden: true };
    else {
      try {
        const out = await m.contributor.resolve(m.model, m.lens, token);
        r = { t: Date.now(), command: out.command, zero: out.zero, hidden: out.hidden || !out.command };
      } catch {
        r = { t: Date.now(), hidden: true };
      }
    }
    if (r.zero && s.hideZero) r.hidden = true;
    log(s, `resolve ${m.contributor.id} @${m.lens.range.startLineNumber}: ${r.hidden ? 'hidden' : (r.command?.title ?? '')} (${Math.round(performance.now() - t0)} ms)`);
    if (!token.isCancellationRequested) putCache(m.key, r);
    return r;
  }

  const toMonaco = (m: Meta, s: CodeLensSettings): M.languages.CodeLens | null => {
    const cached = fresh(m.key, s);
    if (cached?.hidden) return null;
    const lens: M.languages.CodeLens = { range: m.lens.range };
    const cmd = cached?.command ?? m.lens.command;
    if (cmd) lens.command = toMonacoCommand(cmd);
    else if (s.resolveMode === 'hover') {
      pending.set(m.key, m);
      if (pending.size > 300) pending.delete(pending.keys().next().value as string);
      lens.command = { id: 'kk.codelens.resolveNow', title: '…', tooltip: 'Click to load', arguments: [m.key] };
    }
    meta.set(lens, m);
    return lens;
  };

  const provider: M.languages.CodeLensProvider = {
    onDidChange: (cb) => ({ dispose: changed.event(() => cb(provider)) }),
    async provideCodeLenses(model, token) {
      const s = getCodeLensSettings();
      if (model.uri.scheme !== 'file') return EMPTY;
      if (!codeLensGate(s, model.getValueLength()).on || fileExcluded(s, model.uri.path)) return EMPTY;
      const lang = model.getLanguageId();
      const active = codeLensRegistry.list().filter((c) => c.languages.includes(lang) && isEnabled(c, s));
      if (active.length === 0) return EMPTY;
      const uri = model.uri.toString();
      // “Refresh on save”: while the file has unsaved edits keep the last result, moved by Monaco's tracked decorations.
      const prev = lastGood.get(uri);
      if (s.refreshOn === 'save' && prev && prev.version !== model.getVersionId() && getDocState(modelPath(model))?.dirty) {
        const moved = prev.lenses.flatMap((l, i) => {
          const r = model.getDecorationRange(prev.ids[i]);
          return r ? [{ ...l, range: r }] : [];
        });
        return { lenses: moved, dispose() {} };
      }
      if (s.debounceMs > 0) await wait(s.debounceMs, token);
      if (token.isCancellationRequested) return undefined;
      const t0 = performance.now();
      const lists = await Promise.all(active.map(async (c) => {
        try {
          return (await c.provide(model, token)).map((lens) => ({ lens, c }));
        } catch {
          return [];
        }
      }));
      if (token.isCancellationRequested) return undefined;
      const ver = model.getVersionId();
      const metas: Meta[] = lists
        .flat()
        .filter(({ lens }) => passesTargets(s, symbolAt(model, lens.range)))
        .sort((a, b) => a.lens.range.startLineNumber - b.lens.range.startLineNumber || a.lens.range.startColumn - b.lens.range.startColumn)
        .slice(0, s.maxPerFile)
        .map(({ lens, c }, i) => ({ lens, contributor: c, model, key: `${uri}|${ver}|${c.id}|${lens.range.startLineNumber}:${lens.range.startColumn}|${i}` }));
      if (s.resolveMode === 'eager') {
        const queue = metas.filter((m) => !m.lens.command && !fresh(m.key, s));
        await Promise.all(Array.from({ length: 4 }, async () => { for (let m = queue.shift(); m && !token.isCancellationRequested; m = queue.shift()) await resolveOne(m, token, s); }));
        if (token.isCancellationRequested) return undefined;
      }
      const lenses = metas.map((m) => toMonaco(m, s)).filter((l): l is M.languages.CodeLens => l !== null);
      log(s, `provide ${uri.split('/').pop()}: ${lenses.length} lenses from ${active.map((c) => c.id).join(',')} (${Math.round(performance.now() - t0)} ms)`);
      recordRequest('codeLens', { t: Date.now(), method: 'codelens/provide (merged)', params: uri.split('/').pop() ?? '', ms: Math.round(performance.now() - t0), count: lenses.length });
      if (s.refreshOn === 'save') {
        const ids = model.deltaDecorations([], lenses.map((l) => ({ range: l.range, options: {} })));
        const old = lastGood.get(uri);
        if (old) model.deltaDecorations(old.ids, []);
        lastGood.set(uri, { ids, lenses, version: ver });
        if (lastGood.size > 20) lastGood.delete(lastGood.keys().next().value as string);
      }
      return { lenses, dispose() {} };
    },
    async resolveCodeLens(_model, lens, token) {
      const m = meta.get(lens);
      if (!m) return lens;
      const s = getCodeLensSettings();
      const r = await resolveOne(m, token, s);
      if (token.isCancellationRequested) return lens;
      lens.command = r.hidden || !r.command ? { id: '', title: '' } : toMonacoCommand(r.command);
      return lens;
    },
  };

  const reg = monaco.languages.registerCodeLensProvider([...languages], provider);
  const c1 = monaco.editor.registerCommand('kk.codelens.exec', (_a, d: { commandId: string; args?: unknown[] }) => void execLensCommand(monaco, d));
  // “On demand” mode: the first click resolves the lens and then performs its action.
  const c2 = monaco.editor.registerCommand('kk.codelens.resolveNow', (_a, key: string) => {
    const m = pending.get(key);
    if (!m) return;
    const s = getCodeLensSettings();
    void resolveOne(m, new monaco.CancellationTokenSource().token, s).then((r) => {
      pending.delete(key);
      changed.fire();
      if (r.command) void execLensCommand(monaco, { commandId: r.command.id, args: r.command.args });
    });
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  const refresh = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => changed.fire(), 300);
  };
  const offSettings = onCodeLensChanged(refresh);
  const offRegistry = codeLensChanged.event(refresh);
  return {
    dispose: () => {
      if (timer) clearTimeout(timer);
      offSettings();
      offRegistry();
      reg.dispose();
      c1.dispose();
      c2.dispose();
      resolvedCache.clear();
    },
  };
}
