# REMAINING (after Agent 10C)

Suggested order: 1 → 4. Every item is a declared item of an earlier agent; nothing here is new scope.

## 1. Git (Agent 6)
- Unstage a single hunk (additive `applyPatch` with `reverse: true` → `git apply --cached -R`) and line-level selection inside a hunk (`hunks.ts` already parses/applies hunks; needs a line picker).
- Merge tool auto-merge and per-hunk arrows; interactive rebase; LFS/hook UI; GPG options; submodule UI.

## 2. Editor / search / language (Agents 2, 3, 7)
- Multi-line Find/Replace (needs a whole-text mode in `SearchService`); Structure “Inherited”; Razor/XML language servers; analyzer-by-analyzer toggles.
- Still not exercised in a browser: multi-file rename + Ctrl+Z, chord typing, Windows-1256/UTF-16 round-trip dialogs, 25 MB banners, external-change banner (needs a second writer to MemoryFs).

## 3. Run/Terminal (Agent 5)
- Debug (netcoredbg); detached terminal tabs lose colours of old output; unit tests grouped by class + debug test; real `saveAs` dialog for Create Patch (Tauri).

## 4. Polish
- Visual fidelity pass against DESIGN_SPEC for every tool window; contrast audit; Show bin/obj live updates.
- Tip for the next agent: headless Chromium works in the sandbox — `npm i playwright-core` + `npx playwright-core install chromium` in a scratch dir (outside the project), and extract the missing shared libraries from Debian bookworm `.deb`s into a folder referenced by `LD_LIBRARY_PATH` (no root needed). Screenshots can be read with `read_file` when saved inside the project (`.shots/`).

## ⏭ Needs Agent 9 (desktop)
See docs/TAURI_HANDOFF.md ▸ “10A additions”, “10B additions”, “10C additions”.


## After Agent 10D (2026-12-17) — needs a real Windows run
- Retest W1–W6 from docs/COMPLETION_PLAN.md with the portable build: Welcome ▸ Open, New Solution, Add New Project into `src`/`tests`, Run (WPF), C# squiggles + Problems list, Rider colors.
- If Roslyn still shows no squiggles: open Output ▸ Language Server, look for `textDocument/diagnostic` errors; try Settings ▸ Language Servers ▸ Analysis scope = fullSolution. Requests that time out after 60 s while the solution loads are re-requested only on the ready event.
- Rider “Light” exact values (only the dark file was supplied); XAML-specific Rider colors beyond the shared token table.
- `documentSymbol` is still requested for non-C# files by some UI (Structure/breadcrumb sources) — the server answers “Failed to get language” (harmless warning).

## After Agent 10E (2026-12-18)
- Windows retest (see WINDOWS_TEST_CHECKLIST ▸ “10E”): fix `MainWindow.xaml` line with both `Name` and `x:Name` → save → Project Load shows `ok` for MainWindow and CS0103 disappears; closing a workspace no longer prints the StreamJsonRpc stack in the LS log.
- If MC3024-like errors appear that are **not** in `.xaml` files (e.g. in `.baml`/targets output) they are not treated as XAML blockers; extend `isMarkupBlocker` when seen.
- Quick fix “keep Name, remove x:Name” is not offered (x:Name kept by D10E-3).
- Everything listed above under 1–4 is unchanged.

## After Agent 10F (2026-12-19)
- Windows retest: no strike-through on ordinary diagnostics (real Roslyn), data tip reachable with the pointer (netcoredbg). See WINDOWS_TEST_CHECKLIST ▸ “10F”.
- If a tip still feels too eager/slow, the three constants are at the top of `debug/dataTip.ts` (`HIDE_MS`, `SWITCH_MS`, `SHOW_MS`).
- Everything listed under 1–4 above is unchanged.

