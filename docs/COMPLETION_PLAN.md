# COMPLETION PLAN (Agent 10C, run 4)

| id | owner | item | status after | priority | est. calls | blocked-by | verification |
|---|---|---|---|---|---|---|---|
| R4-1 | user / 2 | “InstantiationService has been disposed” when the completion popup opens (after any diff view) | ✅ | P0 core flow (editor) | 12 | – | Chromium: old build reproduces 3 uncaught errors, new build shows 7 completions and an empty console |
| R4-2 | 6 | Hunk-level staging | ✅ | P2 ❌ core | 14 | – | real `git apply --cached` ×31 cases + browser click-through (see PROGRESS 10C) |
| R4-3 | 3/7/8 | Spot-audit: Double Shift, SE ranking, completion, Persian typing, F2 rename input, Settings | ✅ evidence | spot-audit | 2 | – | Chromium run, console empty |
| R4-4 | 6 | Unstage single hunk / line-level staging | ❌ | P5 | ~6 | needs reverse `applyPatch` | – |
| R4-5 | 6 | Auto-merge / per-hunk arrows, interactive rebase | ❌ | P5 | – | diff UI | – |
| R4-6 | 5 | Debug (netcoredbg) | ❌ ⏭ | P5 | – | Agent 9 | – |
| R4-7 | 7 | Multi-line Find/Replace, Structure “Inherited” | ❌ | P5 | – | `SearchService` is line-based | – |
| R4-8 | all | Tauri platform, native PTY/Process/Http, real LSP servers | ⏭ | – | 0 | Agent 9 | docs/TAURI_HANDOFF.md |
