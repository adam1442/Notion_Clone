# DIAGNOSTICS APPEARANCE (agent 17)

Everything lives in `src/features/diagnostics/`. Entry: `register.ts` (imported from `app/bootstrap.ts`).

## Pipeline
```
Producers: LSP adapter (owner lsp) · XAML host (xaml) · build markers (build) · git conflicts (git, no producer yet) · settings preview (preview)
   │   markerPipeline.publish(owner, model, markers, origins?)
   ▼
markerPipeline (raw per-model copy — DiagnosticsStore itself is never touched)
   stage 1 source toggle → 2 per-code override → 3 group rule (only without a per-code override) → 4 severity/tag visibility
   → 5 highlighting level (per file) → 6 de-dup (range+severity+code+message, `build` loses against `lsp`) + cap (default 500, most severe kept)
   ▼
monaco.editor.setModelMarkers(model, owner, …)      ← the ONLY call site (`markerPipeline.ts`)
```
* Tags (`Unnecessary`, `Deprecated`), `relatedInformation`, `code`, `source` are preserved; `origins[i]` keeps the producer's original diagnostic (`markerPipeline.originOf`).
* Debounced (100 ms), incremental (only changed models), no polling. Models that are not shown in an editor are marked *stale* and projected when an editor attaches (models that already carry our markers keep being updated so nothing stale lingers).
* Pure decision code is in `stages.ts` (also used for the Problems window / Explorer “view” in `view.ts`).
* Owner `preview` (Settings live preview) is exempt from source toggle, highlighting level and cap.

### Severity mapping
LSP `1 Error / 2 Warning / 3 Information / 4 Hint` → Monaco `Error 8 / Warning 4 / Info 2 / Hint 1` (`MSEV_OF_LSP`). UI names: **Error, Warning, Suggestion (Info), Hint**, plus tag categories **Unnecessary code** and **Deprecated**. Roslyn notes (⏭ verify with a real server): Roslyn's *Hidden* diagnostics and many IDE “unnecessary code” fades arrive as `Hint` (often with the `Unnecessary` tag); *Suggestion* (`Info` severity in .editorconfig terms) arrives as `Information`. A Hint that only carries tags belongs to its tag category (`Show` of Hint does not hide it).
Hiding a tag category strips the tag; a hint that only existed for the tag disappears, a warning keeps its squiggle.

## Monaco 0.58 findings (inspected in `node_modules/monaco-editor/esm`)
`editor/common/services/markerDecorationsService.js` creates one decoration per marker:

| Marker | `className` (background overlay div) | `inlineClassName` (text span) |
|---|---|---|
| Error | `squiggly-error` | – |
| Warning | `squiggly-warning` | – |
| Info | `squiggly-info` | – |
| Hint (no tags) | `squiggly-hint` (range forced to 2 chars, 3-dot SVG) | – |
| Hint + Unnecessary | `squiggly-unnecessary` | `squiggly-inline-unnecessary` |
| Hint + Deprecated | – | `squiggly-inline-deprecated` |
| any severity + tag | (severity class) | tag class above |

* `squiggly-{error,warning,info,hint}` get their look from `codeEditorWidget.js` theme rules: `background: url(data:image/svg+xml…) repeat-x bottom left` (hint: `no-repeat`), plus `editor.css`: `border-bottom: 4px double var(--vscode-editor*-border)` and `::before` background `--vscode-editor*-background`. Because they are **overlay divs (no text)**, `text-decoration` has no effect on them.
* `.monaco-editor.showUnused .squiggly-inline-unnecessary { opacity: <editorUnnecessaryCode.opacity alpha> }`, `.monaco-editor.showDeprecated .squiggly-inline-deprecated { text-decoration: line-through }` — gated by the `showUnused` / `showDeprecated` editor options.
* Overview-ruler / minimap marks come from theme colors `editorOverviewRuler.{error,warning,info}Foreground` and `minimap.{error,warning,info}Highlight`; hints have none. Markers produce **no gutter glyph** in standalone Monaco.
* Options used: `renderValidationDecorations` (`on|off|editable`), `showUnused`, `showDeprecated`, `lightbulb.enabled` (`off|onCode|on`), `hover.delay/sticky`, `quickSuggestions`, `parameterHints.enabled`, `glyphMargin`.

## Appearance engine (`appearance/`)
* `css.ts` generates ONE stylesheet, `<style id="kk-diagnostics-appearance">` (contents replaced on change; editors are never re-rendered).
* A category is **native** when all its style properties equal the defaults and no color is set for the active theme → nothing is generated, Monaco's own look stays (defaults == today's look).
* Customised error/warning/info/hint: native squiggle off (`.squiggly-<cat>{background:none!important;border-bottom:none!important}`) and the range is redrawn by `editorLayer.ts` with inline class `kk-dx-<cat>` using `text-decoration-line/style/color/thickness`, `text-underline-offset`; strikethrough is `line-through` (or a gradient line when its color differs from the underline color).
* Unnecessary / Deprecated are CSS-only on Monaco's inline classes (`showUnused` / `showDeprecated` scoping preserved).
* `editorLayer.ts` (one per editor; reads `getModelMarkers`, so it shows exactly what the pipeline published): inline styling, gutter glyphs (`kk-dx-glyph-<sev>`), hint overview/minimap marks, inline messages (`kk-dx-msg`). Inline messages: off by default, visible lines only, ≤ 200, throttled (80–150 ms), disabled in Power Save Mode.
* `themeColors.ts` feeds overview/minimap colors into `themes.ts` (`defineThemes`); empty with default settings.
* `engine.ts` applies the Monaco options to every editor (`monaco.editor.onDidCreateEditor`), `quickSuggestions` / `parameterHints` only when the owner touched them.

### CSS variables (per category `error|warning|info|hint|unnecessary|deprecated`, active theme)
`--kk-dx-<cat>-underline`, `-strike`, `-text`, `-bg`, `-border`, `-overview`; global `--kk-dx-inline-opacity`. Classes: `kk-dx-<cat>`, `kk-dx-glyph kk-dx-glyph-<sev>`, `kk-dx-msg kk-dx-msg-<sev>`.

## Settings
Keys (`types.ts › SETTING_KEYS`): `diagnostics.display.*`, `diagnostics.styles` (sparse JSON, only deviations), `diagnostics.source.{lsp,xaml,build,git}` (workspace-capable), `diagnostics.highlightLevel`, `diagnostics.maxPerFile`, `diagnostics.codeOverrides` / `diagnostics.groups` (app + workspace layers merged per key), `diagnostics.inline.*`, `diagnostics.problems.*`, `diagnostics.userPresets`. All are registered declaratively (`defs.ts`), so search, Find Action, reset-category, export/import and persistence work. Pages (Editor ▸ Inspections & Diagnostics): **Display** (live preview, master switches, per-category cards, Dark/Light color sets), **Sources & Filters**, **Severity by Code & Groups** (override table, groups, .editorconfig), **Gutter, Ruler & Inline**, **Presets**. The panels write straight to the settings store (instant, like the Keymap page) — they do not use the dialog's staged draft.

Presets (`presets.ts`): Rider-like (default = no overrides), VS Code-like, Visual Studio-like, Minimal, Quiet, No decorations; custom presets; JSON export/import; reset all.

## .editorconfig (`editorconfig.ts`, `ui/EditorConfigDialog.tsx`)
`dotnet_diagnostic.<ID>.severity = error|warning|suggestion|silent|none`; edits the existing entry in an applicable section (`[*]`, `[*.cs]`, `[*.{cs,vb}]`), else appends to `[*.cs]`, else creates `[*.cs]`. CRLF/LF, BOM, indentation and unrelated lines are preserved. Dialog shows a diff and a prominent warning that this changes real compiler/analyzer behavior; after writing, a toast offers “Restart language server” (`lsp.restart`).

## Lightbulb / actions
`codeActions.ts`: extra `CodeActionProvider('*')` → “Configure ‘CSxxxx’: Hide in editor / Show as Hint|Warning|Error / Edit in settings… / Write severity to .editorconfig…” (never replaces server actions). Actions: `editor.setHighlightingLevel` (cycles, or `{level}`), `diagnostics.openSettings`. Highlighting level: status-bar widget, tab context menu ▸ Highlighting Level.

## How to add…
* **a producer**: build `IMarkerData[]` and call `markerPipeline.publish('<owner>', model, markers, origins?)`; add `<owner>` to `SourceId`/`SOURCE_LABELS`/`SOURCE_KEYS` (types.ts) and a definition in `defs.ts` if it needs its own toggle. Never call `setModelMarkers` directly.
* **a category**: extend `CategoryId`, `DEFAULT_STYLES`, `DEFAULT_COLOR_VAR`, the CSS in `css.ts`, and `categoryOf`.
* **a group**: add to `DEFAULT_GROUPS` (order = precedence).
* **a theme**: colors are stored per `ThemeKind`; extend `ThemeKind`/`ThemeColors` consumers (`config.ts › resolveStyles`, `CategoryCard`).

## Tags are whitelisted (10F)
`types.ts › sanitizeTags` keeps only `1` Unnecessary / `2` Deprecated. Never map “other” tag numbers to a Monaco tag: Roslyn sends Visual Studio extension tags, and `squiggly-inline-deprecated` is a `line-through`. Self-check: `tests/suites/diagnostic-tags.ts` (`npx vitest run tests/suites.test.ts -t diagnostic-tags.ts`).

