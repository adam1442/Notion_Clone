# Sample shaders for the Windows test script

Used by `../../WINDOWS_TEST_SCRIPT.md`. Test material only: the cleanup step removes this folder.

| File | What it exercises |
|---|---|
| `scene.vert` + `scene.frag` | a program pair: completion, hover, cross-stage checks, `#include`, colour picker, `Alt+O` |
| `common.glsl` | included by `scene.frag` (go to definition, rename across files) |
| `explode.geom`, `outline.geo` | geometry stage, both extensions |
| `terrain.tesc`, `terrain.tese` | tessellation stages |
| `particles.comp`, `blur.com` | compute stage, both extensions (`.com` is recognised by content) |
| `vulkan.comp` | Vulkan-only constructs: target inference, SPIR-V tools |
| `meshlet.mesh`, `primary.rgen` | mesh and ray-generation stages |
| `plasma.frag` | ShaderToy-style `mainImage` with annotated uniforms (live preview) |
| `messy.frag` | badly formatted on purpose (Reformat Code) |
| `errors.frag` | three deliberate errors (diagnostics and quick fixes) |
