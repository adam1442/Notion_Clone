# Handoff 11 -> Agent 12

Branch `agent/profiler-11-ide-integration` (from `agent/profiler-10-insights-wizard`). Read [IDE_INTEGRATION.md](IDE_INTEGRATION.md) first.
Note: there is no HANDOFF-10.md and **no Insights page / wizard in the UI yet** (Agent 10 delivered the host engine `insights.list` + goldens). `host/insightsQueries.ts` (new) types it for TS.

## Summary
The selected session now lights up the IDE: editor heat bars + hover card, CodeLens, Explorer/tab badges, Problems (source Profiler), editor context menu + actions, Run banner, status gauge + lens chip, Hot-Reload notice, record-again-and-compare offer, Settings page with clean-up, and a Source Resolution Service used by the CPU views' "Go to source".

## File map (all under `src/features/profiler/`)
* `ide/pathKey.ts` (normalizePath, fileKey) · `ide/overlayStore.ts` (`useOverlay`, `feedControl`) · `ide/overlayRegister.ts` (all registrations; called from `register.ts`) · `ide/RunBanner.tsx` · `ide/StatusWidget.tsx` (+ `ProfilerLensChip`) · `ide/statusStore.ts` (+ `useProfilerGauge`, `publishGauge`) — **main bundle**.
* Lazy: `ide/overlayFeed.ts` (session → overlay data; `ensureOverlayFeed()` called by `ProfilerPanel`) · `ide/overlayModel.ts` (pure logic) · `ide/overlayController.ts` (Monaco decorations, `planDecorations`) · `ide/lensProvider.ts` · `ide/problemsSync.ts` · `ide/sourceMap.ts` (pure matching + `SourceResolver`) · `ide/resolverService.ts` (IDE wiring: fs, LSP) · `ide/navigate.ts` (`openSource`, `openResolved`, `flashLine`, `showMethod`, `showFinding`) · `ide/actionsImpl.ts` · `ide/projectOf.ts` · `ide/presetMemory.ts` · `ide/overlay.css` · `views/ProfilerSettingsPage.tsx` · `host/insightsQueries.ts`.
* Touched elsewhere (additive): `codelens/settings.ts` (`codelens.profiler`), `problems/model.ts` (`source: 'profiler'`), `problems/useProblems.ts` (status-bar filter), `problems/ProblemsPanel.tsx` (row buttons), `run/RunPanel.tsx` (banner), `run/configStore.ts` (`profilePreset?`), `cpu/sourceNav.ts` (resolver), `session/service.ts` (remembered preset), `settings.ts`, `register.ts`.

## Contracts others rely on
* `useOverlay` (`data.files[fileKey(path)]` → `{ methods, findings, stale }`, `data.explorer`, `ignored`). Anything that wants to draw profiler results reads it; the feed is the only writer.
* `resolveSource({file,line,type,member})` (`ide/resolverService.ts`) → `{ path, line, how, ambiguous } | null`; `openSource(target)` opens + flashes. Use it instead of ad-hoc text search (`memory/codeNav.ts` still has its own regexp search — candidate to switch).
* `showMethod(overlayMethod, 'hotspots'|'callers')`, `showFinding(overlayFinding, relatedView?)` open the right page.
* `findingsToProblems`, `buildLensItems`, `heatBucket`, `locateMethodLine`, `methodEndLine`, `isStale`, `explorerBadges` (pure, tested).
* `loadOverlay(session | null)` forces a reload (e.g. after Insights suppression changes).

## Tests
`npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts` (359 tests). Typecheck: `NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit`. Golden after deliberate registry changes: `KK_WRITE_GOLDEN=1 npx vitest run tests/registries.golden.test.ts`.
Windows e2e: `KK_PROFILER_HOST=... KK_FIXTURE_CPURATIO=... npx vitest run -c vitest.e2e.config.ts tests/e2e/profilerPanel.e2e.ts` (already a CI step; now has a second test for source resolution + overlay).

## Known bugs / limits
See IDE_INTEGRATION.md ▸ Limits. Biggest: nothing visual was seen; method-level only; allocation lens depends on Insights evidence; binding-error timeline markers not done; "Ignore" is per rule.

## TODO for Agent 12, in order
1. Look at the overlay on a real screen (dark + light, 100/125/150 %): bar width/contrast, hover card, lens width, Explorer badge, Run banner. Tune `overlay.css` / `HEAT_COLORS` / `HEAT_STEPS` only.
2. If Agent 10's Insights page is still a placeholder, build it on `host/insightsQueries.ts` and make *Open in Profiler* / `showFinding` land on a finding card (currently they open the related page, or `insights`).
3. Switch `memory/codeNav.ts` (`goToDeclaration`) to `resolveSource`; add a per-finding "Ignore this one" (by id) next to "ignore rule".
4. If the host gets per-method allocation bytes or line-level samples: extend `OverlayMethod` and `buildLensItems` (text is already `▲ x MB allocated (est.)`).
5. Persist "mark moment" bookmarks in the session and show them on the timeline (carried over from 07/09).
