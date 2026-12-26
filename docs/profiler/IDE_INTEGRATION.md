# Profiler ⇄ IDE integration (Agent 11)

The profiler results of the recording that is **selected in the Profiler** are drawn into the editor, CodeLens, Explorer, Problems, Run window and status bar,
and every one of them jumps back into the Profiler. Nothing is shown until a recording is open; closing / deleting it (or disabling the plugin) removes everything.

## Data flow

```
Profiler window (lazy)                         main bundle (thin)                          consumers
 ProfilerPanel ── ensureOverlayFeed() ──▶ ide/overlayFeed.ts (lazy)
   useSessions.selected ─▶ cpu.hotspots (top 400, my code) + insights.list (advanced)
        └─ host paths ─▶ SourceResolver (ide/sourceMap.ts) ─▶ workspace files, mtimes
        └─ buildOverlay() (ide/overlayModel.ts, pure) ─▶ useOverlay (ide/overlayStore.ts)
                                                              ├─ overlayRegister.ts: editor contribution ─▶ overlayController.ts (decorations)
                                                              ├─ codeLensRegistry 'profiler' ─▶ lensProvider.ts
                                                              ├─ Explorer decoration provider (precomputed map)
                                                              ├─ problemsSync.ts ─▶ setExtraProblems('profiler', …)
                                                              └─ status bar chip, editor menu, actions
```

Only these files are reachable from the main bundle (allow-listed in `tests/profiler/lazyImports.test.ts`): `ide/overlayRegister.ts`, `ide/overlayStore.ts`, `ide/pathKey.ts`, `ide/RunBanner.tsx`, `ide/StatusWidget.tsx`, `ide/statusStore.ts`. Everything else is `import()`ed on first use.

## Extension points used
| Feature | Point |
|---|---|
| Heat bars, overview ruler, minimap, hover card, stale note | `EditorService.registerEditorContribution` → Monaco `createDecorationsCollection` (tracked ranges, `NeverGrowsWhenTypingAtEdges`) |
| Lenses | `codeLensRegistry.register({ id: 'profiler', settingKey: 'profiler' })` (new `codelens.profiler` setting; respects `codelens.enabled`, Power Save, file size, `maxPerFile`) + `registerCodeLensCommand('profiler.lens.open')` |
| Explorer / tab badges | `registerDecorationProvider('profiler')` (`explorer/decorations.ts`; the tab strip uses the same provider) |
| Problems | `problems/extra.ts` owner `profiler`, `Problem.source = 'profiler'`; status-bar counters filter it out (`useProblemCounts`) unless `profiler.problems.countInStatusBar` |
| Editor context menu | `registerEditorMenuContributor` |
| Run window | `<ProfilerRunBanner/>` in `RunPanel.tsx` (reads `useProfilerStatus` / `useProfilerGauge`) |
| Status bar | widgets `profiler` (recording / live gauge) and `profiler-lens` (lens chip, click toggles) |
| Settings | page `Tools ▸ Profiler` with a custom panel (`views/ProfilerSettingsPage.tsx`: disk use + clean-up) |

## Behaviour
* **Heat**: share of the running samples, inclusive, mapped to 5 steps: `<1 %`, `<5 %`, `<15 %`, `<30 %`, `≥30 %` (`heatBucket`). Colour ramp blue → teal → yellow → orange → red; hotter bars are also wider (3 → 5 px) so colour is not the only cue. Method-level only: the host has no line data yet.
* **Method range**: located by name near the recorded line (±60 lines), end found by brace counting (comments / strings ignored, 800-line cap). If the name is not found the method is **not drawn** (never a wrong line).
* **Lens texts** (short): `● 38 % of running time · 412 ms` (wall-clock sample time, estimate), `⚠ 3 exceptions thrown here`, `🧊 UI freeze 820 ms started here`, `▲ 12.4 MB allocated (est.)` / `▲ allocates a lot`, `✔ healthy` (method ran ≥ 0.5 % and has no finding). Capped by `profiler.editor.maxLenses` (strongest first). Heuristic findings carry “(suspected)”.
* **Stale**: a file whose mtime is newer than the end of the recording (+2 s slack), or a model edited since the overlay was attached → faded, dashed bars and “⏱ recorded before your latest edit”. Open models follow edits through tracked decorations; unsaved-edit detection compares the model version.
* **Problems**: critical → warning (setting: info / error), warning → warning, info → info; “good” never. Max 200, deduped by file+line+rule, “(Suspected)” / “(estimate)” appended. Row buttons: *Open in Profiler*, *Ignore* (ignores the rule; list persisted per folder in localStorage, “Show them again” in settings).
* **Source Resolution Service** (`ide/sourceMap.ts`): exact (case/slash/drive/NFC-insensitive) → exists on disk → generated (`X.g.cs` → `X.xaml.cs` → `X.xaml`; obj files without a counterpart are *not* guessed) → deterministic/SourceLink (`/_/src/…`, GitHub raw URLs) → longest common path suffix (ambiguity flagged, shallowest wins) → type name (file `Type.cs`, verified by a declaration regexp) → LSP `workspace/symbol` → text search over the indexed files. Index = bounded walk (20 000 source files, depth 12, skipping bin/obj/.git/node_modules); cache 2 000 answers incl. negatives.
* **Go to source** in the CPU views now uses the resolver (`cpu/sourceNav.ts`), reveals the line and flashes it for 1.2 s.
* **Actions** (Find Action, aliases perf/slow/leak/memory/freeze/cpu/gc/flame/hot): `profiler.revealInProfiler` (**Ctrl+Alt+Shift+R**, no conflict found in the keymap schemes), `showCallers`, `findAllocations`, `profileMethodProject`, `toggleOverlay`, `toggleExplorerBadges`, `bookmarkFinding`, `openFinding`, `cleanup`.
* **Run**: banner “Recording 00:12 · Stop · Open Profiler”, “Recording saved · Open the results”; status-bar gauge `CPU 12 % · 85 MB` (from the Live feed, ≤ 1 publish/s, only while a live feed is on); one-time Hot Reload notice when a recording starts while `dotnet watch` runs; after a successful build following a recording a notice offers *Record again & compare* (sets the CPU compare partner, then starts a profile). Remembered preset per project (`ide/presetMemory.ts`, plus optional additive `RunConfig.profilePreset`).

## Settings
Basic: `profiler.enabled`, `profiler.mode`, `profiler.defaultDurationSeconds`, `profiler.editor.overlay`, `profiler.problems.show`. Editor: `profiler.editor.healthyLens`, `profiler.editor.maxLenses`, `profiler.explorer.badges`, `profiler.statusBar.gauge`, `codelens.profiler`. Problems: `profiler.problems.criticalAs`, `profiler.problems.countInStatusBar`. Advanced: host path, idle stop, max duration, buffer MB, disk quota.

## Limits (honest list)
* Method-level only (no line-level shading: the host has no line data). Per-method allocation bytes are not in the host: the allocation lens only appears when an Insights finding with a location and an allocation figure exists.
* The overlay is built from the **top 400 user-code methods** and the Insights findings; methods outside that list have no lens.
* “Show callers” selects the method and opens the Callers & callees tab; the time range of the Profiler is kept, but a finding’s time is only focused for freeze / exception / GC findings.
* Binding-error markers on the master timeline are **not done**: `bindingErrors` stores group-level first/last wall-clock times, not per-occurrence times tied to a recording, and the timeline lanes have no marker kind for them.
* Line numbers reported by the host come from the PDB of the build that was recorded; if the file changed since, the method is re-located by name or hidden.
* Not seen on a real screen: gutter bar widths, colours (dark / light), hover card layout, CodeLens text width, Explorer badge look, Run banner look, 125 / 150 % DPI.
