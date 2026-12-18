import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { getInlaySettings, inlayGate, onInlayChanged } from '@/features/inlay/settings';
import { registerBasicHints } from '@/features/inlay/basicHints';
import { setInlayServer } from '@/features/inlay/state';
import { setProvider } from '../featureTelemetry';
import { coreToken, fromLspPos, fromLspRange, guard, textDocument, toLspRange, toSingleMarkdown } from './convert';
import { combine, type Adapter } from './context';
import type { Command, InlayHint } from '../types';

const EXEC = 'kk.lsp.executeCommand';

/**
 * Inlay hints.
 * Root cause of “hints do nothing” (see DECISIONS D-IH1): Roslyn LS only computes hints for the categories answered through
 * workspace/configuration, and our answers came from the launch-time settings snapshot, so no change ever reached the server.
 * This adapter additionally:
 *  - registers the real provider only when the server advertises inlayHint (static OR dynamic registration, re-checked on
 *    client/registerCapability) and otherwise registers the labelled built-in “basic hints”;
 *  - never asks before the project finished loading (the ready signal triggers a refresh);
 *  - uses the range Monaco passes (visible region) unless “visible region only” is off;
 *  - honours the settings gate (master switch, Power Save, file size) and refreshes on settings changes / server refresh.
 */
export const inlayHintsAdapter: Adapter = ({ monaco, client, languages, sync }) => {
  const changed = new Emitter<void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => changed.fire(), getInlaySettings().debounceMs);
  };
  const serverName = client.serverInfo?.name ?? client.profile.displayName;
  const originals = new WeakMap<M.languages.InlayHint, InlayHint>();
  let real: M.IDisposable | null = null;
  let basic: M.IDisposable | null = null;

  const cmd = (c: Command | undefined): M.languages.Command | undefined => (c ? { id: EXEC, title: c.title, arguments: [c] } : undefined);
  const label = (l: InlayHint['label']): M.languages.InlayHint['label'] =>
    typeof l === 'string'
      ? l
      : l.map((p) => ({
          label: p.value,
          tooltip: toSingleMarkdown(p.tooltip as never),
          command: cmd(p.command),
          location: p.location ? { uri: monaco.Uri.parse(p.location.uri), range: fromLspRange(p.location.range) } : undefined,
        }));

  const registerReal = (): M.IDisposable =>
    monaco.languages.registerInlayHintsProvider([...languages], {
      onDidChangeInlayHints: (cb) => ({ dispose: changed.event(() => cb()) }),
      async provideInlayHints(model, range, token) {
        if (!sync.isOpen(model)) return undefined; // diff / in-memory models are not known to the server
        const s = getInlaySettings();
        if (!inlayGate(s, model.getValueLength()).on) return { hints: [], dispose() {} };
        if (!client.isReady) return { hints: [], dispose() {} }; // project still loading: the ready signal refreshes us
        const r = s.visibleOnly ? range : model.getFullModelRange();
        const res = await guard(client.request<InlayHint[] | null>('textDocument/inlayHint', { textDocument: textDocument(model), range: toLspRange(r) }, coreToken(token)), null, 'inlayHint');
        if (token.isCancellationRequested) return undefined;
        const hints = (res ?? []).map((h) => {
          const out: M.languages.InlayHint = {
            label: label(h.label),
            position: fromLspPos(h.position),
            kind: h.kind === 1 ? monaco.languages.InlayHintKind.Type : h.kind === 2 ? monaco.languages.InlayHintKind.Parameter : undefined,
            paddingLeft: h.paddingLeft,
            paddingRight: h.paddingRight,
            tooltip: toSingleMarkdown(h.tooltip as never),
            textEdits: h.textEdits?.map((e) => ({ range: fromLspRange(e.range), text: e.newText })),
          };
          originals.set(out, h);
          return out;
        });
        return { hints, dispose() {} };
      },
      async resolveInlayHint(hint, token) {
        const o = originals.get(hint);
        if (!o || !client.supports('inlayHint/resolve')) return hint;
        const r = await guard(client.request<InlayHint>('inlayHint/resolve', o, coreToken(token)), null, 'inlayHint/resolve');
        if (r?.tooltip) hint.tooltip = toSingleMarkdown(r.tooltip as never);
        if (r?.textEdits) hint.textEdits = r.textEdits.map((e) => ({ range: fromLspRange(e.range), text: e.newText }));
        return hint;
      },
    });

  const evaluate = (): void => {
    const supported = client.supports('textDocument/inlayHint');
    setInlayServer({ supported, serverName, serverId: client.profile.id });
    if (supported && !real) {
      basic?.dispose();
      basic = null;
      real = registerReal();
      setProvider('inlayHints', { registered: true, languages: [...languages], note: 'LSP provider' });
      setInlayServer({ basicActive: false });
    } else if (!supported && !basic) {
      real?.dispose();
      real = null;
      basic = registerBasicHints(monaco, languages);
      setInlayServer({ basicActive: true });
    }
  };
  evaluate();
  const offCaps = client.onCapabilitiesChanged.event(evaluate);
  const offRefresh = client.onRefresh.event((k) => k === 'inlayHint' && fire());
  const offSettings = onInlayChanged(fire);
  return combine(
    { dispose: offCaps }, { dispose: offRefresh }, { dispose: offSettings },
    { dispose: () => { if (timer) clearTimeout(timer); real?.dispose(); basic?.dispose(); setInlayServer({ supported: null, basicActive: false }); setProvider('inlayHints', { registered: false, languages: [] }); } },
  );
};
