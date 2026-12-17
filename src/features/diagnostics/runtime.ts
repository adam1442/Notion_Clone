import type * as M from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { useSettings } from '@/state/settings.store';
import { installAppearanceEngine } from './appearance/engine';
import { registerConfigureActions } from './codeActions';
import { getDiagConfig, pipelineSig } from './config';
import { useHighlightLevels } from './highlightLevel';
import { markerPipeline } from './markerPipeline';
import { bumpDiagView } from './view';

let started: Promise<typeof M> | null = null;

/** Wires pipeline + appearance engine + lightbulb entries to Monaco once it is loaded (idempotent, lazy). */
export function ensureDiagnosticsInstalled(): Promise<typeof M> {
  started ??= loadMonaco().then((monaco) => {
    markerPipeline.install(monaco);
    installAppearanceEngine(monaco);
    registerConfigureActions(monaco);
    return monaco;
  });
  return started;
}

let subscribed = false;
/** Cheap store subscriptions (no Monaco needed): settings/level changes re-project markers and bump the Problems/Explorer view. */
export function subscribeDiagnosticsRuntime(): void {
  if (subscribed) return;
  subscribed = true;
  let last = pipelineSig(getDiagConfig());
  useSettings.subscribe((s, prev) => {
    if (s.values === prev.values && s.appValues === prev.appValues && s.workspaceValues === prev.workspaceValues) return;
    const sig = pipelineSig(getDiagConfig());
    if (sig === last) return;
    last = sig;
    markerPipeline.rerunAll();
    bumpDiagView();
  });
  useHighlightLevels.subscribe((s, prev) => {
    for (const uri of new Set([...Object.keys(s.levels), ...Object.keys(prev.levels)])) if (s.levels[uri] !== prev.levels[uri]) markerPipeline.rerunModel(uri);
    bumpDiagView();
  });
  // Problems/Explorer views also depend on the Problems-window options.
  let lastProblems = JSON.stringify(getDiagConfig().problems);
  useSettings.subscribe(() => {
    const p = JSON.stringify(getDiagConfig().problems);
    if (p !== lastProblems) {
      lastProblems = p;
      bumpDiagView();
    }
  });
}
