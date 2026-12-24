// Shader Tools — GLSL for OpenGL, OpenGL ES & Vulkan (`kekenik.glsl-shader-tools`).
//
// NOT WIRED YET: this folder holds the pure-TypeScript engine — front-end (Agent 06), semantics and language service
// (Agent 07). Agent 08 adds plugin.json, activation and the Monaco integration. Nothing imports this file, so the
// plugin costs 0 bytes at startup.
export * from './engine';
export * from './engine/service';
