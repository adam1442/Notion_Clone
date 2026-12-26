# Handoff 12 -> Agent 13

Branch `agent/profiler-12-polish-onboarding` (from `agent/profiler-11-ide-integration`). Read [POLISH_REPORT.md](POLISH_REPORT.md).

CI: green (run 51953573389, commit 9ecfb47; later commits are docs only). The fixed Playground variants are asserted too.

## File map
`src/features/profiler/`: `views/insights/InsightsView.tsx`, `insights/insightsModel.ts` · `onboarding/` (`tourStore.ts`, `Tour.tsx`,
`tips.ts`, `TipBar.tsx`, `ShortcutsDialog.tsx`) · `learn/` (`learnStore.ts`, `articles.ts`, `LearnDrawer.tsx`) · `playground/`
(`playground.ts` pure writer, `create.ts` IDE wiring) · `strings.guide.ts` · `views/polish.css`.
Elsewhere: `templates/profiler-playground/` · `docs/profiler/LEARN/` (bundled: editing a file changes the app) ·
`tools/ProfilerHost.Tests/PlaygroundAcceptanceTests.cs` · CI step in the `windows` job · `tests/visual/` · welcome card.

## Contracts
* Actions: `profiler.playground`, `profiler.tour`, `profiler.learn` (registry golden updated).
* `useLearn.getState().show(articleId?)`; `articleFor(learnMoreKey)`; `useTour.getState().start()`.
* `Scenarios/README.md` table = `| id | button | expected rule ids in backticks | page | recording or heap snapshot |`. The C#
  test parses it; a new scenario needs a row there and an entry in `ScenarioList.cs`.
* The tour highlights `.kp-target`, `.kp-rec-btn`, rail buttons `[data-view=overview|insights]`.

## Run
```
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
node scripts/contrast-audit.mjs
# Windows:
dotnet build templates/profiler-playground/ProfilerPlayground.csproj -c Release -o out/playground
$env:KK_PLAYGROUND_DLL="$pwd/out/playground/ProfilerPlayground.dll"; dotnet test tools/ProfilerHost.Tests -c Release --filter PlaygroundAcceptance
```

## Known limits
* Leak findings appear on Insights only after a heap snapshot **of that session** (the page says so).
* "Ignore this kind" hides a whole rule, shared with the editor overlay.
* For sessions from an earlier IDE run, `userModules`/`outputDirs` are not known to the Insights query.
* The Playground ids in Learn and tips are plain text, not links.

## TODO, in order
1. Run the app on Windows: Create Playground → record each scenario through the **IDE** (CI only drives the host) → check
   Insights, Go to code, editor overlay, dark/light, 125/150 %.
2. Screenshot/review CPU, Memory, GC, Events, Threads, Freezes, Live, Sessions, Settings (extend `tests/visual` fixtures).
3. Unify the Overview score with `insights.list` health, or remove one.
4. Finish the copy pass; decide on `strings.fa.ts` (not started).
5. Older carry-overs: `memory/codeNav.ts` → `resolveSource`; "mark moment" bookmarks persisted on the timeline.
