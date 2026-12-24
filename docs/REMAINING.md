# REMAINING (after Agent 10C)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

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


## After Agent 10G (2026-12-20)
- Done in 10G (removed from the lists above): unstage a single hunk (line-level selection inside a hunk is still open), .csproj problems in the Problems window, Tab ▸ Go to Related, Git ▸ external diff entry.
- Click-test the “Unstage Hunks…” dialog once a demo/real repo has a staged, modified file; run a scratch with a compile error on Windows to see it in Problems; launch a real external diff tool (⏭).
- Still open from earlier lists: multi-line Find/Replace, analyzer-by-analyzer toggles, Razor/XML servers (D35), interactive rebase, debugger gaps (hit-count/log points, data breakpoints), P3 XAML stretch items, WPF CodeLens in .xaml.
- XAML tab-menu shortcut hint is static (`Ctrl+Alt+P`).


## After Agent 10H (2026-12-21)
- Click-test in a browser/desktop: Explorer ▸ right-click folder ▸ New ▸ *Resource File (.resx)*, *Localized Resource Set (.resx)* (opens the Grid editor with Persian column), *File…* (type `notes.md`). Logic is covered by `node scripts/run-vite-check.mjs scripts/newitem-checks.ts` (13/13).
- Windows: confirm the new icon on the portable exe, taskbar, Alt-Tab and title bar after the next `build-windows-portable` run (see TAURI_HANDOFF ▸ 10H).
- Run `node scripts/audit.mjs` somewhere with `jsdom` installed (not available in the agent sandbox).
- Optional: “New ▸ Localized Resource Set” could also run Generate Designer for the neutral file when the project is SDK-style (not done; users use the Grid toolbar button).
- Everything listed in the earlier sections (multi-line Find/Replace, analyzer toggles, Razor/XML servers, interactive rebase, debugger gaps, Windows retests) is unchanged.


## After Agent 10I (2026-12-22)
- Done in 10I (removed from the lists above): multi-line Find/Replace (preview; the Rust matcher is ⏭, TAURI_HANDOFF ▸ 10I), Structure “Inherited”, contrast audit of colour tokens, browser verification of rename-across-files + undo.
- Still open: line-level selection inside a hunk; merge auto-merge/per-hunk arrows; interactive rebase; Razor/XML servers; debugger gaps; unit tests grouped by class; click-test of Diagnostics ▸ Codes/Groups as the “analyzer toggle”; Windows retests (earlier sections).
- Not yet exercised in a browser: chord typing, Windows-1256/UTF-16 reopen dialogs, 25 MB banners, external-change banner (needs a second writer to MemoryFs), session restore.
- Cosmetic: Monaco's screen-reader alert after rename says “Made 0 edits in 0 files”.

# After Agent 10J

1. **Server trace for the 60 s timeouts** (MrTerrain: ready at 15:38:44, `documentSymbol` timed out from 15:40). Capture `--logLevel Trace` and a `workspace/diagnostic` timing; suspects: analyzers/source generators on the big solution blocking the request queue; consider capping concurrent per-document requests (documentSymbol/folding/inlay/codeLens/codeAction fire together on every tab switch).
2. **Setting to disable auto-restore** (`lsp.autoRestore`) + a Settings page row; currently guarded only by trust and Power Save.
3. **Windows verification** of everything marked ⏭ in the Agent 10J section: checklist 10J-1…10J-5 in WINDOWS_TEST_CHECKLIST.md.
4. **Reflection catalog polish**: doc strings (read the XML doc files next to the SDK reference assemblies), attached-event members, `Setter.Property` value lists from reflected enums, third-party `xmlns` prefixes in xmlns completion.
5. Older items unchanged (see sections above).


## After Agent 11 (editing intelligence) — exact order for the next agent
1. **Windows retest with real Roslyn** (WINDOWS_TEST_CHECKLIST-style): `override ons` in a WPF `App.xaml.cs` (Enter/Tab/click); open Output ▸ Language Server and confirm `completionItem/resolve` returns `command: roslyn.client.completionComplexEdit`. If Roslyn uses a different shape (e.g. `textEdit` on resolve), adjust only `parseComplexEdit` in `intelligence/complexEdit.ts` + `applyResolved`.
2. Real-server retest of auto parentheses/generics: confirm the resolved documentation really starts with a ```csharp signature block (`parseSignature` input). If not, add `textDocument/signatureHelp` as a fallback source (no second server).
3. Format on `;`: confirm Roslyn advertises `documentOnTypeFormattingProvider` (`;`, `}`) and that edits stay inside the statement.
4. Read `.editorconfig` `csharp_new_line_before_open_brace` in Smart Enter (currently Allman only, D11-5).
5. Make the *accepted-before-resolve* path atomic for undo (currently 2+ undo steps) — e.g. group via `model.pushEditOperations` inside the accept command after Monaco's after-undo-stop is skipped, or pre-resolve the focused item on list focus with higher priority.
6. Delegate-invocation callables (variables/properties of delegate type) do not get `()`; needs resolved-type info.
7. Light-theme visual check of the completion widget; E2E for commit-character acceptance and signature help; unimported-type completion with real `additionalTextEdits`.
8. Typing `}` outdent / smart-indent has no dedicated test.
