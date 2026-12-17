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
