import type * as Monaco from 'monaco-editor';
import { ensureModels } from '@/features/lsp/adapters/navigation';
import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import { toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import type { Catalog } from '../../catalog/catalog';
import type { XamlLanguageService } from '../../service/index';
import type { ProjEnv } from '../core/project';
import type { CreateHandlerArgs } from '../providers/completeEvents';
import { envFor } from '../providers/envRegistry';
import { definitions, symbolAt, type Loc } from '../providers/navigation';
import { codeBehindOccurrences, findReferences, planRename, renameable, validateName, type CsTextSource } from '../providers/references';
import { createHandler, toWorkspaceEdit } from './edits';
import type { WpfRuntime } from './service';
import { showRenamePreview } from './ui';

type M = typeof Monaco;

/** Monaco providers for XAML navigation (definition, references, rename with preview, quick fixes) and the `xaml.createHandler` command. */
export function installBridge(monaco: M, service: XamlLanguageService, catalog: Catalog, rt: WpfRuntime): Monaco.IDisposable[] {
  const L = monaco.languages;
  const envOf = (model: Monaco.editor.ITextModel): ProjEnv | undefined => {
    const doc = service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
    return envFor(doc, catalog);
  };
  const rangeOf = (model: Monaco.editor.ITextModel, start: number, end: number): Monaco.Range => {
    const a = model.getPositionAt(start);
    const b = model.getPositionAt(end);
    return new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
  };
  const toLocations = async (locs: Loc[]): Promise<Monaco.languages.Location[]> => {
    await ensureModels(monaco, locs.map((l) => toFileUri(l.path)));
    const out: Monaco.languages.Location[] = [];
    for (const l of locs) {
      const uri = monaco.Uri.parse(toFileUri(l.path));
      const m = monaco.editor.getModel(uri);
      if (m) out.push({ uri, range: rangeOf(m, l.start, l.end) });
    }
    return out;
  };
  const csSource = (env: ProjEnv): CsTextSource => ({
    csPaths: () => Array.from(env.p.cs.allFiles(), (f) => f.path),
    read: (p) => rt.readText(p),
  });
  const out: Monaco.IDisposable[] = [];

  out.push(monaco.editor.registerCommand('xaml.createHandler', (_acc, args: CreateHandlerArgs) => void createHandler(rt, args)));

  out.push(L.registerDefinitionProvider('xaml', {
    async provideDefinition(model, pos) {
      const env = envOf(model);
      const sym = env ? symbolAt(env, model.getOffsetAt(pos)) : undefined;
      return env && sym ? toLocations(definitions(env, sym)) : null;
    },
  }));

  out.push(L.registerReferenceProvider('xaml', {
    async provideReferences(model, pos, ctx) {
      const env = envOf(model);
      const sym = env ? symbolAt(env, model.getOffsetAt(pos)) : undefined;
      if (!env || !sym) return null;
      const locs = findReferences(env, sym, ctx.includeDeclaration);
      if (sym.kind === 'name') locs.push(...(await codeBehindOccurrences(env, sym.name, csSource(env)))); // best effort (token match)
      return toLocations(locs);
    },
  }));

  out.push(L.registerRenameProvider('xaml', {
    resolveRenameLocation(model, pos): Monaco.languages.RenameLocation & Monaco.languages.Rejection {
      const env = envOf(model);
      const sym = env ? symbolAt(env, model.getOffsetAt(pos)) : undefined;
      const at = new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column);
      if (!sym || !renameable(sym)) return { range: at, text: '', rejectReason: 'Only x:Name, x:Key and event-handler names can be renamed in XAML. Rename types and properties in C#.' };
      return { range: rangeOf(model, sym.range.start, sym.range.end), text: model.getValueInRange(rangeOf(model, sym.range.start, sym.range.end)) };
    },
    async provideRenameEdits(model, pos, newName): Promise<Monaco.languages.WorkspaceEdit & Monaco.languages.Rejection> {
      const env = envOf(model);
      const sym = env ? symbolAt(env, model.getOffsetAt(pos)) : undefined;
      if (!env || !sym || !renameable(sym)) return { edits: [], rejectReason: 'Nothing to rename here.' };
      const bad = validateName(sym, newName);
      if (bad) return { edits: [], rejectReason: bad };
      const plan = await planRename(env, sym, newName, csSource(env));
      const accepted = await showRenamePreview(plan);
      if (!accepted) return { edits: [], rejectReason: 'Rename cancelled.' };
      const edit = await toWorkspaceEdit(rt, accepted.map((i) => ({ path: i.path, start: i.start, end: i.end, text: i.newText })));
      if (!edit) return { edits: [], rejectReason: 'A file could not be read.' };
      const res = await applyWorkspaceEdit(edit, { label: plan.title, verb: 'Renamed', toast: true });
      return res.applied ? { edits: [] } : { edits: [], rejectReason: res.failureReason ?? 'Rename failed.' };
    },
  }));

  out.push(L.registerCodeActionProvider('xaml', {
    provideCodeActions(model, _range, ctx) {
      const actions: Monaco.languages.CodeAction[] = [];
      for (const mk of ctx.markers) {
        const c0 = typeof mk.code === 'string' ? mk.code : mk.code?.value;
        if (c0 !== 'xaml.nameAndXName') continue;
        // delete the redundant `Name="…"` attribute together with the whitespace before it
        const end = { lineNumber: mk.endLineNumber, column: mk.endColumn };
        let start = model.getOffsetAt({ lineNumber: mk.startLineNumber, column: mk.startColumn });
        const text = model.getValue();
        while (start > 0 && /\s/.test(text[start - 1])) start--;
        const range = new monaco.Range(model.getPositionAt(start).lineNumber, model.getPositionAt(start).column, end.lineNumber, end.column);
        actions.push({ title: "Remove the redundant 'Name' attribute (keep x:Name)", kind: 'quickfix', diagnostics: [mk], isPreferred: true, edit: { edits: [{ resource: model.uri, textEdit: { range, text: '' }, versionId: model.getVersionId() }] } });
      }
      const env = envOf(model);
      if (!env) return { actions, dispose() {} };
      for (const mk of ctx.markers) {
        const code = typeof mk.code === 'string' ? mk.code : mk.code?.value;
        if (code !== 'wpf.handlerMissing') continue;
        const offset = model.getOffsetAt({ lineNumber: mk.startLineNumber, column: mk.startColumn });
        const sym = symbolAt(env, offset);
        if (sym?.kind !== 'handler' || !sym.cls) continue;
        const args: CreateHandlerArgs = { docKey: undefined, className: sym.cls.fullName, handlerName: sym.name, argsType: sym.args, async: /Async$/.test(sym.name) };
        actions.push({ title: `Create event handler '${sym.name}' in ${sym.cls.name}`, kind: 'quickfix', diagnostics: [mk], isPreferred: true, command: { id: 'xaml.createHandler', title: 'Create event handler', arguments: [args] } });
      }
      return { actions, dispose() {} };
    },
  }, { providedCodeActionKinds: ['quickfix'] }));

  void notify;
  return out;
}
