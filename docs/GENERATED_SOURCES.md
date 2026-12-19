# Generated Sources viewer (Agent 29, part 13/14)

Code: `src/features/generated/` (+ small hooks in `explorer/tree.ts`, `explorer/menus.ts`, `decompile/virtualDocs.ts`, `decompile/metadata.ts`).

## What it does
* **Explorer ▸ project ▸ Generated** (read-only). Lazily scanned on first expand (`obj/` breadth-first, depth ≤ 9, ≤ `generated.maxFiles` files, never reads contents, skips `ref/`, `refint/`, `TempPE/`). Groups: *Markup (XAML / Razor)* (`*.g.cs`, `*.g.i.cs`), *Source generators* (`obj/**/generated/**.cs`, or anything under an explicit `CompilerGeneratedFilesOutputPath`), *Global usings* (`*.GlobalUsings.g.cs`), *Assembly info* (`*.AssemblyInfo.cs`, `*.AssemblyAttributes.cs`).
* Classification is a pure function (`patterns.ts#classifyGenerated`), also used to make the **editor read-only** (`isVirtualReadOnly`) and to show the **“Generated — do not edit”** banner (`GeneratedBar`). The banner offers *Open source markup* (resolved from the `#pragma checksum "…\MainWindow.xaml"` line of WPF output), *Copy path*, *Reveal*.
* Context menu on generated files/groups is restricted (Open, Copy Path, Reveal, Refresh); Delete / F2 rename are ignored for them.
* **Refresh after builds:** the workspace watcher ignores `obj/`, so `watch.ts` starts a dedicated watcher on `<project>/obj` only for projects whose Generated node was loaded (max 3), throttled (`generated.refreshThrottleMs`). A finishing build/run/restore task also triggers one throttled refresh (covers the first build, when `obj/` does not exist yet). Watchers stop on workspace change.
* **Emit generated files** (Tools ▸ Generated Sources ▸ Emit Generated Files…, or project context menu): adds/removes `<EmitCompilerGeneratedFiles>true</EmitCompilerGeneratedFiles>` and `<CompilerGeneratedFilesOutputPath>$(BaseIntermediateOutputPath)Generated</CompilerGeneratedFilesOutputPath>` through `MsbuildXmlEditor` (format-preserving; Local History snapshot first via `editProjectFile`), after a +/- preview. Disabling removes the output path only when it still has our value. It affects **build output only** (what the compiler writes under `obj/`); keeping the folder under `obj/` stops the SDK from compiling the emitted files a second time.
* **Show Generated Code for This Class** (`Ctrl+Alt+Shift+G`, Navigate menu, editor context menu): class at the caret (C# index → word → file name) → generated files by name (`Ns.Class.g.cs`, `Class.g.cs`) and by `partial class Class` text inside generator output (≤ 300 files, ≤ 300 KB each) → open or choose.
* **Language-server documents (P2, ⏭ unverified):** `serverDocs.ts` holds the Roslyn strings (`roslyn-source-generated:` URI, request `sourceGeneratedDocument/_roslyn_getText`). Locations with that scheme go through the same pipeline as metadata-as-source (`kk-metadata:` model + read-only cache file). If the request fails the location is dropped; the on-disk files remain.

## Verified vs assumed
* ✅ Verified (Node self-checks / tsc): classification table, name matching, markup-source parsing, `planEmit` (BOM, CRLF, Persian text, comments preserved; disable restores the original bytes; idempotent). Run in the app: *Generated Sources: Run Self-Checks*.
* ⏭ On device: real `obj` layouts, watcher behaviour on NTFS, `EmitCompilerGeneratedFiles` output folder naming of the installed SDK, Roslyn request name.

## Settings (`generated.*`)
`showNode`, `readOnly`, `autoRefresh`, `refreshThrottleMs`, `maxFiles`, `serverDocuments`.
