# Shader Preview (Agent 09)

Tool window `glsl.preview` (View ▸ Tool Windows, Find Action, **Preview** bar above fragment shaders). WebGL2 on a canvas
in the panel; no library. It exists only after the plugin activated (a shader was opened).

## Accepted input
* **ShaderToy**: `mainImage` without `main`. `iResolution iTime iTimeDelta iFrame iMouse iDate iChannel0-3 iChannelResolution`.
* **GLSL ES 3.00** (`#version 300 es`).
* **Converted** desktop / legacy GLSL: `#version` replaced, `#extension` removed, `layout` removed from `in` and
  `uniform`, `gl_FragColor` / `texture2D` mapped. No implicit int→float conversion in ES 3.00: those errors are real.
* Every `in float|vec2|vec3|vec4` of the fragment shader receives the 0..1 screen coordinate.

Not previewable (the panel says why): other stages, `#include`, uniform blocks, Vulkan constructs, SSBOs, images,
1D / rectangle / buffer / MS / cube / 3D samplers, doubles, atomics, subroutines. No cubemaps, webcam, audio or buffers
(multi-pass).

## Uniform annotations
`// @range(min, max[, step])`, `// @default(a, b, …)`, `// @color` (vec3/vec4), `// @pad` (vec2), on the line or the one
above. `uniform float k = 2.0;` also sets the default. `u_time`, `u_resolution`, `u_mouse` (and `time`, `resolution`,
`mouse`, `uTime`…) are fed automatically. Samplers: noise, black, white or a PNG/JPG inside the workspace.

State per file: `.kekenik/shader-preview.json` (workspace) or the application store. The file is sanitised on load (no
URLs, no `..`, clamped numbers).

## Behaviour
Reload 300 ms after typing; a failed build keeps the last good program and marks lines (owner `glsl-preview`). No frame
loop while paused, hidden or closed. The watchdog pauses when the first frame of a new program (GPU-synchronised) or two
consecutive frame intervals exceed 250 ms. **It cannot interrupt a single draw call**: an infinite loop is ended by the
graphics driver (context loss, which the panel handles), not by the app.

## Verified / not verified
Node tests: wrapper, line mapping, annotations, clock, persistence, renderer and engine on a fake WebGL2 context. The
generated programs compile and link in glslang as ES 3.00. **Needs a real GPU / WebView2:** actual rendering, ANGLE log
format, textures, screenshot, fullscreen, pointer input, context loss, fps and watchdog behaviour.
