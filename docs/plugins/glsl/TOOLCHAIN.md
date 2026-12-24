# External shader toolchain (Agent 09)

Optional. The built-in engine keeps giving diagnostics with no external tool.

## Layout (`src/plugins/builtin/glsl/`)
`toolchain/` (services injected, tested with a fake process service): `discovery`, `provision` + `tools-manifest.json`,
`run` (spawn wrapper), `glslang` (arguments, output parser), `validate` (temp file, matrix, de-duplication), `scheduler`,
`spirv`, `reflection`. `app/toolchain/` wires it to the application.

## Discovery
Per tool (`glslang`/`glslangValidator`, `glslc`, `spirv-val|dis|as|opt`, `spirv-cross`): **setting** `glsl.tools.<tool>Path`
(application scope only, so a workspace cannot choose an executable; a wrong path is an error, not a fallback) →
**installed by the app** → **`%VULKAN_SDK%\Bin`** → **PATH**. `naga` is not supported (nothing would use it).

## Provisioning (Windows desktop, never automatic)
| Package | Version | Source | Size |
|---|---|---|---|
| glslang | 16.7.0 | official GitHub release asset; the pinned SHA-256 equals the digest GitHub publishes | 12.7 MB |
| SPIRV-Tools | continuous build 332 | Google Cloud Storage artifact linked from KhronosGroup/SPIRV-Tools | 115 MB |

Trade-offs, stated plainly:
* SPIRV-Tools publishes **no release binaries**. The pinned artifact is an *untested automated build* and Google's bucket
  expires it (`x-goog-expiration`: **15 Dec 2027**). After that the install of that package fails (glslang still installs);
  update URL, size and hash in the manifest. The hash was computed from the download on the day of pinning, so it
  proves "same file as then", not authorship.
* **SPIRV-Cross** and **glslc** have no stable official Windows download. They are used when found in the Vulkan SDK, on
  PATH or via a setting. To use your own `glslc`: Settings ▸ GLSL ▸ Tool paths ▸ *Path to glslc*, or install the Vulkan SDK.
* The Windows executables may need the Microsoft Visual C++ runtime (not checked).

Flow: `updater.download` into `<data>/cache/updates/*.zip` (size cap, progress, cancel) → SHA-256 → central directory
validated (zip-slip, CRC) → only the listed files extracted to `<data>/tools/shader-tools/<package>/<version>/` →
`ready.json` with the hash of every extracted file, re-checked once per session. The updater has one download slot, shared
with application updates.

## Running tools
`platform().process.spawn` (so Workspace Trust applies), argument arrays, 20 s timeout with tree kill, 1 MB output cap
per stream, cancellation, two processes at a time. In **Restricted Mode nothing is run** (the guard is fail-closed; no
consent override was added). A single file opened without a folder is untrusted too.

The process service cannot close stdin, so `--stdin` is not used: the buffer goes to
`<data>/cache/shader-tools/<id>/input.<stage>`, the working directory is the shader's folder and `-I.` resolves includes.
Non-ASCII folder and file names therefore never appear on the command line. Exception: a non-ASCII **data folder** or
**include path setting** does, and glslang uses the ANSI command line on Windows (unverified).
`#include` needs `#extension GL_GOOGLE_include_directive`, as glslang requires.

## Diagnostics
`glsl.validator.mode`: `off`, `onSave` (default; on open and save), `onType` (800 ms). Marker owner `glslang`; byte
columns are converted to UTF-16. Same line + similar message ⇒ one marker (external wins for errors). Edits clear them.
*Validate for All Targets* overrides `#version` (`--glsl-version 460 / 320es`) and uses `-V` for Vulkan 1.3 / 1.0.

## SPIR-V
OpenGL targets compile with `-G`, which requires explicit `location`s: an ordinary GL shader can validate fine and still
fail to compile to SPIR-V. Disassembly uses `-gVS`; `DebugLine` / `OpLine` drive the source ⇄ assembly highlight.
Views are read-only files under `<data>/cache/shader-tools/views/`, capped at 5 MB, refreshed on save.
Reflection uses `spirv-cross --reflect`, else the built-in engine (worker method `reflect`).

## Tests
`npx vitest run src/plugins/builtin/glsl/__tests__/toolchain`. `real.test.ts` uses real binaries from `tools-cache/`
(CI: glslang only) or `KK_SHADER_TOOLS=<folder>` (all five; passed locally with glslang 16.7.0, SPIRV-Tools 2026.5 and
SPIRV-Cross 1.4 on Linux).
