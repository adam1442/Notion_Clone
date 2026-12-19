import type * as M from 'monaco-editor';
import { defineThemes, themeForApp } from '@/features/editor/monaco/themes';
import { useSettings } from '@/state/settings.store';
import { appearanceSig, getDiagConfig, type DiagConfig } from '../config';
import { buildCss, LAYERED } from './css';
import { DiagnosticsLayer } from './editorLayer';
import { diagnosticThemeColors } from './themeColors';

export const STYLE_ELEMENT_ID = 'kk-diagnostics-appearance';

/**
 * AppearanceEngine: settings → ONE `<style id="kk-diagnostics-appearance">` (contents replaced, editors never re-rendered)
 * + Monaco editor options + overview/minimap theme colors + the per-editor decoration layer.
 */
export function installAppearanceEngine(monaco: typeof M): () => void {
  let style = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ELEMENT_ID;
    document.head.appendChild(style);
  }
  const el = style;
  const layers = new Map<M.editor.ICodeEditor, DiagnosticsLayer>();
  const glyphOwned = new WeakSet<M.editor.ICodeEditor>();
  const optionsApplied = new WeakMap<M.editor.ICodeEditor, { qs: boolean; ph: boolean }>();
  let lastCss = '';
  let lastSig = '';
  let lastThemeSig = JSON.stringify(diagnosticThemeColors());

  const applyOptions = (ed: M.editor.ICodeEditor, cfg: DiagConfig): void => {
    const preview = !!ed.getContainerDomNode().closest('[data-kk-dx-preview]');
    const gutter = LAYERED.some((c) => cfg.styles[c].gutter);
    const prev = optionsApplied.get(ed) ?? { qs: false, ph: false };
    const opts: M.editor.IEditorOptions = {
      // Read-only editors show no validation decorations with Monaco's default `editable`; the preview is read-only on purpose.
      renderValidationDecorations: cfg.masters.squiggles ? (preview ? 'on' : 'editable') : 'off',
      showUnused: cfg.masters.showUnused,
      showDeprecated: cfg.masters.showDeprecated,
      lightbulb: { enabled: cfg.masters.lightbulb as M.editor.IEditorLightbulbOptions['enabled'] },
      hover: { delay: cfg.masters.hoverDelay, sticky: cfg.masters.hoverSticky },
    };
    // Options owned by other settings pages are only written when the owner touched them here (or to undo that).
    if (cfg.touched.quickSuggestions || prev.qs) opts.quickSuggestions = cfg.masters.quickSuggestions ? { other: 'on', comments: 'off', strings: 'off' } : false;
    if (cfg.touched.parameterHints || prev.ph) opts.parameterHints = { enabled: cfg.masters.parameterHints };
    optionsApplied.set(ed, { qs: cfg.touched.quickSuggestions, ph: cfg.touched.parameterHints });
    if (gutter) {
      opts.glyphMargin = true;
      glyphOwned.add(ed);
    } else if (glyphOwned.has(ed)) {
      // Never switch the glyph margin off: breakpoints (debug feature) live there too.
      glyphOwned.delete(ed);
    }
    ed.updateOptions(opts);
  };

  const attach = (ed: M.editor.ICodeEditor): void => {
    if (layers.has(ed)) return;
    applyOptions(ed, getDiagConfig());
    const layer = new DiagnosticsLayer(monaco, ed);
    layers.set(ed, layer);
    ed.onDidDispose(() => layers.delete(ed));
  };

  const run = (force: boolean): void => {
    const cfg = getDiagConfig();
    const sig = appearanceSig(cfg);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    const css = buildCss(cfg);
    if (css !== lastCss) {
      lastCss = css;
      el.textContent = css;
    }
    const themeSig = JSON.stringify(diagnosticThemeColors());
    if (themeSig !== lastThemeSig) {
      lastThemeSig = themeSig;
      defineThemes(monaco);
      monaco.editor.setTheme(themeForApp(useSettings.getState().theme));
    }
    for (const ed of monaco.editor.getEditors()) {
      attach(ed);
      applyOptions(ed, cfg);
      layers.get(ed)?.refresh();
    }
  };

  run(true);
  const offCreate = monaco.editor.onDidCreateEditor(attach);
  monaco.editor.getEditors().forEach(attach);
  const offSettings = useSettings.subscribe((s, prev) => {
    if (s.values !== prev.values || s.appValues !== prev.appValues || s.workspaceValues !== prev.workspaceValues || s.theme !== prev.theme) run(false);
  });
  return () => {
    offCreate.dispose();
    offSettings();
    layers.forEach((l) => l.dispose());
    layers.clear();
    el.remove();
  };
}
