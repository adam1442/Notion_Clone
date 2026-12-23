import { describe, expect, it } from 'vitest';
import { checkVersionDirective, defaultTarget, hasGlslExtension, inferStage, isAmbiguousExtension, isExtensionAvailable, isKnownExtension, isLegacy, listFeatures, looksLikeGlsl, shaderTargetKey, sniffStage, stageFromFileName, stageFromMarker, stageFromName, supports } from '../engine';
import type { GlslFeature, ShaderTarget } from '../engine';

describe('stage from file name', () => {
  const ROWS: Array<[string, string | null]> = [
    ['a.vert', 'vertex'],
    ['a.frag', 'fragment'],
    ['a.geom', 'geometry'],
    ['a.geo', 'geometry'],
    ['a.tesc', 'tess_control'],
    ['a.tese', 'tess_evaluation'],
    ['a.comp', 'compute'],
    ['a.com', 'compute'],
    ['a.mesh', 'mesh'],
    ['a.task', 'task'],
    ['a.rgen', 'raygen'],
    ['a.rint', 'intersection'],
    ['a.rahit', 'anyhit'],
    ['a.rchit', 'closesthit'],
    ['a.rmiss', 'miss'],
    ['a.rcall', 'callable'],
    ['a.vs', 'vertex'],
    ['a.fs', 'fragment'],
    ['a.gs', 'geometry'],
    ['a.cs', 'compute'],
    ['a.glslv', 'vertex'],
    ['a.glslf', 'fragment'],
    ['a.glslg', 'geometry'],
    ['a.glslc', 'compute'],
    ['shader.vert.glsl', 'vertex'],
    ['shader.FRAG.GLSL', 'fragment'],
    ['dir/with.dots/x.comp.glsl', 'compute'],
    ['C:\\proj\\lit.rgen.glsl', 'raygen'],
    ['a.glsl', null],
    ['a.txt', null],
    ['noext', null],
    ['a.glsl.bak', null],
  ];
  it.each(ROWS)('%s → %s', (name, expected) => {
    expect(stageFromFileName(name)?.stage ?? null).toBe(expected);
  });

  it('prefers the first extension of a double extension', () => {
    expect(stageFromFileName('a.vert.glsl')?.viaDoubleExtension).toBe(true);
    expect(stageFromFileName('a.vert')?.viaDoubleExtension).toBe(false);
    expect(stageFromFileName('a.frag.vert')?.stage).toBe('vertex');
  });

  it.each([
    ['a.com', true],
    ['a.vs', true],
    ['a.h', true],
    ['a.inc', true],
    ['a.glsli', true],
    ['a.frag', false],
    ['a.glsl', false],
  ])('%s ambiguous = %s', (name, expected) => {
    expect(isAmbiguousExtension(name)).toBe(expected);
  });

  it.each([
    ['a.glsl', true],
    ['a.vert', true],
    ['a.vs', false],
    ['a.txt', false],
  ])('%s is plain GLSL = %s', (name, expected) => {
    expect(hasGlslExtension(name)).toBe(expected);
  });
});

describe('stage markers and sniffing', () => {
  it.each([
    ['// #pragma shader_stage(fragment)\nvoid main(){}', 'fragment'],
    ['#pragma shader_stage(compute)', 'compute'],
    ['#pragma stage(vertex)', 'vertex'],
    ['// @stage geometry\n', 'geometry'],
    ['#pragma shader_stage(tesscontrol)', 'tess_control'],
    ['#pragma shader_stage(rgen)', 'raygen'],
    ['void main(){}', null],
    ['#pragma shader_stage(banana)', null],
  ])('marker %j → %s', (text, expected) => {
    expect(stageFromMarker(text)).toBe(expected);
  });

  it('only reads the first 20 lines', () => {
    expect(stageFromMarker(`${'\n'.repeat(25)}// @stage vertex`)).toBeNull();
    expect(stageFromMarker(`${'\n'.repeat(18)}// @stage vertex`)).toBe('vertex');
  });

  it.each([
    ['layout(local_size_x = 8) in;\nvoid main() {}', 'compute'],
    ['void main() { gl_Position = vec4(0.0); }', 'vertex'],
    ['void main() { gl_FragColor = vec4(1.0); }', 'fragment'],
    ['out vec4 color;\nvoid main() { color = vec4(1.0); }', 'fragment'],
    ['void main() { float d = gl_FragCoord.z; }', 'fragment'],
    ['void main() { EmitVertex(); }', 'geometry'],
    ['void main() { vec3 p = gl_TessCoord; }', 'tess_evaluation'],
    ['layout(vertices = 3) out;\nvoid main() { gl_TessLevelOuter[0] = 1.0; int i = gl_InvocationID; }', 'tess_control'],
    ['void main() { EmitMeshTasksEXT(1u, 1u, 1u); }', 'task'],
    ['void main() { SetMeshOutputsEXT(3u, 1u); }', 'mesh'],
    ['void main() { reportIntersectionEXT(1.0, 0u); }', 'intersection'],
    ['layout(location = 0) rayPayloadInEXT vec3 p;\nvoid main() {}', 'miss'],
    ['void main() { int x = 1; }', 'unknown'],
  ])('sniffs %j → %s', (text, expected) => {
    expect(sniffStage(text)).toBe(expected);
  });

  it('resolves in the documented order: marker, file name, extension, content', () => {
    expect(inferStage('a.frag', '// @stage vertex\n')).toEqual({ stage: 'vertex', source: 'pragma' });
    expect(inferStage('a.vert.glsl', 'void main() { gl_FragColor = vec4(1.0); }')).toEqual({ stage: 'vertex', source: 'filename' });
    expect(inferStage('a.frag', '')).toEqual({ stage: 'fragment', source: 'extension' });
    expect(inferStage('a.glsl', 'void main() { gl_Position = vec4(0.0); }')).toEqual({ stage: 'vertex', source: 'content' });
    expect(inferStage('a.glsl', 'float a;')).toEqual({ stage: 'unknown', source: 'unknown' });
    expect(inferStage(null, 'float a;').stage).toBe('unknown');
  });

  it.each([
    ['#version 450\nvoid main() {}', true],
    ['layout(location = 0) in vec3 p;', true],
    ['void main() { }', true],
    ['x = gl_Position;', true],
    ['MZ\u0000\u0000binary', false],
    ['hello world', false],
    ['@echo off\r\nREM batch file', false],
  ])('sniffer %j → %s', (text, expected) => {
    expect(looksLikeGlsl(text)).toBe(expected);
  });

  it('maps stage names', () => {
    expect(stageFromName('tesseval')).toBe('tess_evaluation');
    expect(stageFromName(' RCHIT ')).toBe('closesthit');
    expect(stageFromName('nope')).toBeNull();
  });
});

describe('targets', () => {
  const VERSION_ROWS: Array<[number, string | null, boolean]> = [
    [110, null, true],
    [120, null, true],
    [130, null, true],
    [140, null, true],
    [150, null, true],
    [150, 'core', true],
    [150, 'compatibility', true],
    [330, 'core', true],
    [400, 'core', true],
    [410, 'compatibility', true],
    [420, null, true],
    [430, null, true],
    [440, null, true],
    [450, 'core', true],
    [460, 'compatibility', true],
    [100, null, true],
    [300, 'es', true],
    [310, 'es', true],
    [320, 'es', true],
    [100, 'es', false],
    [100, 'core', false],
    [300, null, false],
    [300, 'core', false],
    [330, 'es', false],
    [450, 'es', false],
    [120, 'core', false],
    [140, 'compatibility', false],
    [200, null, false],
    [123, null, false],
    [0, null, false],
    [450, 'weird', false],
  ];
  it.each(VERSION_ROWS)('#version %i %s valid = %s', (version, profile, valid) => {
    expect(checkVersionDirective(version, profile, 'opengl').ok).toBe(valid);
  });

  const target = (api: ShaderTarget['api'], version: number, extra: Partial<ShaderTarget> = {}): ShaderTarget => ({
    ...defaultTarget(),
    api,
    version,
    profile: api === 'opengles' ? 'es' : version >= 150 ? 'core' : 'compatibility',
    ...extra,
  });
  const FEATURE_ROWS: Array<[GlslFeature, ShaderTarget, boolean]> = [
    ['attribute-varying', target('opengl', 120), true],
    ['attribute-varying', target('opengl', 330), false],
    ['attribute-varying', target('opengl', 330, { profile: 'compatibility' }), true],
    ['attribute-varying', target('opengles', 100), true],
    ['attribute-varying', target('opengles', 300), false],
    ['in-out-qualifiers', target('opengl', 120), false],
    ['in-out-qualifiers', target('opengl', 130), true],
    ['in-out-qualifiers', target('opengles', 300), true],
    ['gl-FragColor', target('opengl', 120), true],
    ['gl-FragColor', target('opengl', 450), false],
    ['gl-FragColor', target('opengles', 100), true],
    ['gl-FragColor', target('opengles', 300), false],
    ['layout-qualifier', target('opengl', 120), false],
    ['layout-qualifier', target('opengl', 330), true],
    ['layout-qualifier', target('opengl', 130, { extensions: new Map([['GL_ARB_explicit_attrib_location', 'enable' as const]]) }), true],
    ['compute-stage', target('opengl', 420), false],
    ['compute-stage', target('opengl', 430), true],
    ['compute-stage', target('opengles', 310), true],
    ['geometry-stage', target('opengl', 150), true],
    ['geometry-stage', target('opengles', 310), false],
    ['geometry-stage', target('opengles', 320), true],
    ['tessellation-stages', target('opengl', 330), false],
    ['tessellation-stages', target('opengl', 400), true],
    ['double-precision', target('opengl', 400), true],
    ['double-precision', target('opengl', 330), false],
    ['double-precision', target('opengles', 320), false],
    ['subroutines', target('opengl', 400), true],
    ['subroutines', target('vulkan', 450), false],
    ['initializer-lists', target('opengl', 420), true],
    ['initializer-lists', target('opengl', 330), false],
    ['initializer-lists', target('opengl', 330, { extensions: new Map([['GL_ARB_shading_language_420pack', 'require' as const]]) }), true],
    ['vulkan-descriptors', target('vulkan', 450), true],
    ['vulkan-descriptors', target('opengl', 450), false],
    ['push-constants', target('vulkan', 450), true],
    ['specialization-constants', target('opengl', 450, { extensions: new Map([['GL_ARB_gl_spirv', 'enable' as const]]) }), true],
    ['std430', target('opengl', 420), false],
    ['std430', target('opengl', 430), true],
    ['image-load-store', target('opengles', 300), false],
    ['image-load-store', target('opengles', 310), true],
    ['arrays-of-arrays', target('opengl', 430), true],
    ['atomic-counters', target('vulkan', 450), false],
    ['unsigned-int', target('opengl', 120), false],
    ['unsigned-int', target('opengles', 300), true],
    ['texture2D-legacy', target('opengl', 120), true],
    ['texture2D-legacy', target('opengl', 330), false],
    ['texture-overloads', target('opengl', 130), true],
    ['switch-statement', target('opengles', 100), false],
  ];
  it.each(FEATURE_ROWS.map(([feature, tgt, expected]) => [feature, `${tgt.api} ${tgt.version}${tgt.extensions.size ? ' +ext' : ''}`, expected, tgt] as const))('supports(%s) on %s = %s', (feature, _label, expected, tgt) => {
    expect(supports(tgt, feature)).toBe(expected);
  });

  it('describes every feature exactly once', () => {
    const features = listFeatures();
    expect(new Set(features).size).toBe(features.length);
    expect(features.length).toBeGreaterThanOrEqual(25);
  });

  it('knows what legacy means', () => {
    expect(isLegacy(target('opengl', 120))).toBe(true);
    expect(isLegacy(target('opengl', 130))).toBe(false);
    expect(isLegacy(target('opengles', 100))).toBe(true);
    expect(isLegacy(target('opengles', 300))).toBe(false);
  });

  it('knows extensions and where they are available', () => {
    expect(isKnownExtension('GL_EXT_ray_tracing')).toBe(true);
    expect(isKnownExtension('GL_NOPE')).toBe(false);
    expect(isExtensionAvailable({ api: 'vulkan' }, 'GL_KHR_vulkan_glsl')).toBe(true);
    expect(isExtensionAvailable({ api: 'opengl' }, 'GL_KHR_vulkan_glsl')).toBe(false);
    expect(isExtensionAvailable({ api: 'opengles' }, 'GL_OES_standard_derivatives')).toBe(true);
    expect(isExtensionAvailable({ api: 'opengl' }, 'GL_OES_standard_derivatives')).toBe(false);
  });

  it('builds a stable target key independent of extension insertion order', () => {
    const a = target('opengl', 450, { extensions: new Map([['A', 'enable' as const], ['B', 'require' as const]]) });
    const b = target('opengl', 450, { extensions: new Map([['B', 'require' as const], ['A', 'enable' as const]]) });
    expect(shaderTargetKey(a)).toBe(shaderTargetKey(b));
    expect(shaderTargetKey(a)).not.toBe(shaderTargetKey(target('vulkan', 450)));
  });
});
