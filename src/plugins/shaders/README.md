# OpenGL Shader Tools

First-party GLSL language extension for Kekenik Code.

## File extensions
`.glsl`, `.vert`, `.frag`, `.com`, `.geo`, `.geom`, `.tesc`, `.tese` and `.comp` (the requested `.com` and `.geo` aliases are retained).

## Features
- GLSL lexical syntax highlighting and comment/bracket configuration.
- Document-aware completion for uniforms, inputs, outputs, constants, buffers and functions declared in the active document.
- Completion for common GLSL keywords, scalar/vector/matrix/sampler types, built-in functions and stage variables.
- Hover help for selected GLSL built-ins and locally declared symbols.
- Document symbols for shader functions.

## Current limitations
This is an editor language service, not a GLSL compiler. It does not yet provide Khronos-version/extension-specific symbol catalogs, cross-file indexing, compiler diagnostics, SPIR-V generation, GPU execution or driver validation. Those require a versioned specification database and/or a separately provisioned trusted toolchain.
