# OpenGL Shader Tools

A first-party GLSL language experience for Kekenik Code, built on Monaco and designed to make shader authoring feel like a dedicated IDE rather than a text editor.

## Language coverage
- GLSL and OpenGL ES lexical support, preprocessor directives, comments, strings, numeric literals, brackets and indentation.
- File-stage inference: `.vert` vertex, `.frag` fragment, `.geo` / `.geom` geometry, `.tesc` tessellation control, `.tese` tessellation evaluation, `.comp` / requested `.com` compute. Generic `.glsl` remains stage-neutral.
- Compatibility aliases retained: `.com` and `.geo`.

## Language intelligence
- Context-aware completion for GLSL keywords, scalar/vector/matrix types, sampler and image types, built-in functions, stage-specific variables, local document symbols, directives, version profiles and practical shader snippets.
- Hover documentation with function signatures and concise explanations.
- Signature help while typing function calls.
- Go to definition and find references for symbols declared in the active document.
- Function outline, brace folding and semantic token highlighting.
- Live diagnostics for unmatched delimiters, duplicate/unknown version directives, missing stage entry points and stage-incompatible built-ins.

## Diagnostics and accuracy
Diagnostics are deliberately conservative and fast. They are editor-side structural checks, not a substitute for the Khronos reference compiler. The plugin does not claim that a shader compiles successfully. Compiler-grade diagnostics, include resolution, macro expansion, extension/version-specific validation and SPIR-V generation require a separately provisioned trusted toolchain such as glslang/shaderc. No compiler is downloaded or executed implicitly.

## Performance and privacy
All language intelligence runs locally against the active Monaco model. No source code is uploaded or sent to a remote service. Very large files are skipped by the lightweight diagnostic pass to avoid blocking the editor. The plugin adds no runtime dependency.

## Known limitations
- Symbol navigation is scoped to the current document; cross-file project indexing is not included yet.
- Version/profile validation is intentionally basic; extension-specific built-in availability is not exhaustively validated.
- The lightweight parser is not a complete Khronos GLSL grammar and may not understand every macro-generated construct.
- There is no GPU preview, render pipeline, frame debugger, or live driver compilation in this version.
