# GLSL Shader Tools

Write OpenGL, OpenGL ES and Vulkan shaders with the same help you get for C#. Everything runs locally, inside a
background worker; no tool has to be installed.

## Features

| Feature | Try it |
| --- | --- |
| Highlighting | Immediate, then refined semantically (uniforms, inputs, outputs, built-ins, swizzles) |
| Completion | `gl_`, `layout(`, `v.` (swizzles), `#`, `#include "` |
| Hover and signatures | Hover `texture`, type `mix(` |
| Diagnostics | Type, stage and version errors in the editor and the Problems window; *Explain GLSLxxxx* on the light bulb |
| Navigation | Go to definition (also into includes), find usages, outline, symbol search |
| Rename | `Shift+F6`, across include files |
| Refactoring | Extract, inline, convert legacy GLSL to modern, port to Vulkan or OpenGL ES |
| Formatting | Document, selection and while typing; honours `.editorconfig` |
| Programs | `water.vert` and `water.frag` are checked against each other |
| Colours | A picker on `vec3` / `vec4` colour literals |

## Files

`.glsl .vert .frag .geom .geo .tesc .tese .comp .mesh .task .rgen .rint .rahit .rchit .rmiss .rcall .glslv .glslf .glslg .glslc`,
plus double extensions such as `water.vs.glsl`. `.spvasm` gets SPIR-V assembly highlighting.

`.com .vs .fs .gs .glsli .glslinc .inc` are shared with other tools, so they open as GLSL only when the content looks
like a shader. To force it, add `files.associations`, for example `"*.com": "glsl"`.

## Targets

The status bar shows the target, for example `OpenGL 4.6 Core · Fragment`. Click it to choose OpenGL 3.3–4.6,
OpenGL ES 1.00–3.2 or Vulkan 1.0–1.3 (SPIR-V 1.0–1.6) and to override the stage. Precedence:

1. `#version` and `#pragma shader_stage(...)` in the file
2. the file's entry in `.kekenik/shader-targets.json`
3. the workspace default in that file
4. the setting **Default target**
5. the file name and content

Program groups are guessed from names; *Edit Shader Program Groups* writes `.kekenik/shader-programs.json`:

```json
{ "programs": [{ "name": "water", "files": ["shaders/water.vert", "shaders/foam.frag"] }] }
```

## Settings (Settings ▸ Editor ▸ Languages ▸ GLSL)

| Key | Default | Meaning |
| --- | --- | --- |
| `glsl.defaultTarget` | `auto` | Target when a file does not say |
| `glsl.diagnostics.enable` | `true` | Squiggles and Problems entries |
| `glsl.diagnostics.delayMs` | `200` | Pause after typing |
| `glsl.diagnostics.severity.*` | `default` | Severity per group |
| `glsl.diagnostics.overrides` | empty | `GLSL6007=off` and similar |
| `glsl.semanticHighlighting` | `true` | Colours from analysis |
| `glsl.inlayHints.*` | parameter, localSize | Hint categories |
| `glsl.codeLens.references` | `false` | Reference counts |
| `glsl.completion.*` | `true` | Snippets, parentheses, deprecated names |
| `glsl.format.*` | Allman | Formatter style |
| `glsl.includePaths` | empty | Extra folders; `${workspaceFolder}` works |
| `glsl.maxFileSizeKB` | `1500` | Above it only highlighting, folding and formatting |

## Shortcuts

| Action | Keys |
| --- | --- |
| Go to other stage | `Alt+O` |
| Quick documentation | `Ctrl+Q` |
| Go to definition / find usages / rename | your keymap's usual keys |
| New shader | File ▸ New ▸ Shader File… |

Other commands (Find Action): *Change Shader Target*, *Create Paired Shader*, *Edit Shader Program Groups*,
*Open GLSL Reference for Symbol*.

## FAQ and troubleshooting

* **Why is my `.com` file plain text?** `.com` is also a DOS executable extension. See *Files* above.
* **An include is "not found".** It is searched next to the file, in the workspace root and in `glsl.includePaths`.
  In an untrusted folder only files inside that folder are read.
* **No squiggles.** Check `glsl.diagnostics.enable`, the size limit, and that the status bar shows a target.
* **The checker disagrees with my driver.** Silence the code with `glsl.diagnostics.overrides`, and please report it.

## Credits

Analysis is this project's own TypeScript front-end. Built-in function and variable descriptions are short summaries
written for this plugin from the public Khronos specifications; the reference links open Khronos pages. Behaviour
was compared against Khronos `glslang` in tests. OpenGL, Vulkan, SPIR-V and GLSL are trademarks of their owners.

## Compiler tools (optional)

Run **Install Khronos Shader Tools…** (Windows) or use the Vulkan SDK / PATH to get compiler diagnostics from glslang,
*Validate for All Targets*, *Compile to SPIR-V*, disassembly (also by opening a `.spv`), optimisation, cross-compiling and
reflection. Tools run only in trusted workspaces. Results are in the **Shader Tools** window.

## Live preview

**Preview** above a fragment or ShaderToy shader opens a WebGL2 preview with controls for your uniforms
(`// @range(0,1)`, `// @color`, `// @default(…)`).
