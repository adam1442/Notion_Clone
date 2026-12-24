// Output shapes recorded from glslang 16.7.0, SPIRV-Tools 2026.5 and glslc's documented format.
import { describe, expect, it } from 'vitest';
import { cleanDefines, glslangArgs, glslcArgs, parseToolOutput, utf16Column } from '../../toolchain/glslang';

/** [name, output, [severity, file, line, column, token, message-substring][]] */
type Expected = [string, string | null, number, number, string, string];
const SAMPLES: [string, string, Expected[]][] = [
  ['undeclared identifier', "ERROR: a.comp:5:13: 'y' : undeclared identifier ", [['error', 'a.comp', 5, 13, 'y', 'undeclared identifier']]],
  ['no column', "ERROR: g.frag:2: 'float' : type requires declaration of default precision qualifier ", [['error', 'g.frag', 2, 0, 'float', 'precision']]],
  ['empty token', "ERROR: a.comp:5:14: '' : compilation terminated ", [['error', 'a.comp', 5, 14, '', 'compilation terminated']]],
  ['syntax error', "ERROR: input.frag:4:6: '' :  syntax error, unexpected LAYOUT, expecting COMMA or SEMICOLON", [['error', 'input.frag', 4, 6, '', 'syntax error']]],
  ['string index as file', "ERROR: 0:2:39: 'yy' : undeclared identifier ", [['error', '0', 2, 39, 'yy', 'undeclared']]],
  ['windows drive', "ERROR: C:\\Users\\me\\shaders\\a.frag:12:3: 'foo' : no matching overloaded function found", [['error', 'C:\\Users\\me\\shaders\\a.frag', 12, 3, 'foo', 'overloaded']]],
  ['windows forward slashes', "ERROR: D:/p/a.vert:1:1: 'x' : undeclared identifier", [['error', 'D:/p/a.vert', 1, 1, 'x', 'undeclared']]],
  ['path with spaces', "ERROR: C:\\My Shaders\\a b.frag:7:2: 'v' : redefinition", [['error', 'C:\\My Shaders\\a b.frag', 7, 2, 'v', 'redefinition']]],
  ['persian folder', "ERROR: C:\\پروژه\\سایه.frag:3:1: 'x' : undeclared identifier", [['error', 'C:\\پروژه\\سایه.frag', 3, 1, 'x', 'undeclared']]],
  ['persian token', "ERROR: a.frag:3:1: 'رنگ' : unexpected token", [['error', 'a.frag', 3, 1, 'رنگ', 'unexpected']]],
  ['relative include', "ERROR: ./common.glsl:1:23: 'zz' : undeclared identifier ", [['error', './common.glsl', 1, 23, 'zz', 'undeclared']]],
  ['nested include', "ERROR: ./lib/noise.glsl:40:5: 'fbm' : no function", [['error', './lib/noise.glsl', 40, 5, 'fbm', 'no function']]],
  ['include failure', "ERROR: n.frag:3: '#include' : Could not process include directive for header name: nope.h", [['error', 'n.frag', 3, 0, '#include', 'nope.h']]],
  ['include needs extension', "ERROR: n.frag:3: '#include' : required extension not requested: Possible extensions include:\nGL_GOOGLE_include_directive\nGL_ARB_shading_language_include", [['error', 'n.frag', 3, 0, '#include', 'GL_GOOGLE_include_directive GL_ARB_shading_language_include']]],
  ['include header name', "ERROR: n.frag:3: '#include' : must be followed by a header name ", [['error', 'n.frag', 3, 0, '#include', 'header name']]],
  ['warning', "WARNING: a.frag:4:10: 'x' : used before initialisation", [['warning', 'a.frag', 4, 10, 'x', 'before']]],
  ['version warning', 'WARNING: a.frag:1: \'#version\' : statement should be first', [['warning', 'a.frag', 1, 0, '#version', 'first']]],
  ['info', "INFO: a.frag:4: 'x' : note", [['info', 'a.frag', 4, 0, 'x', 'note']]],
  ['location required', "ERROR: g.frag:2: 'location' : SPIR-V requires location for user input/output ", [['error', 'g.frag', 2, 0, 'location', 'requires location']]],
  ['binding required', "ERROR: v.comp:3:1: 'binding' : sampler/texture/image requires layout(binding=X) ", [['error', 'v.comp', 3, 1, 'binding', 'requires layout']]],
  ['non-opaque uniforms', "ERROR: v.frag:2:1: 'non-opaque uniforms outside a block' : not allowed when using GLSL for Vulkan", [['error', 'v.frag', 2, 1, 'non-opaque uniforms outside a block', 'Vulkan']]],
  ['extension', "ERROR: a.frag:5:1: 'GL_EXT_foo' : extension not supported", [['error', 'a.frag', 5, 1, 'GL_EXT_foo', 'not supported']]],
  ['operator', "ERROR: a.frag:6:9: '=' :  cannot convert from ' const float' to ' temp highp 3-component vector of float'", [['error', 'a.frag', 6, 9, '=', 'cannot convert']]],
  ['constructor', "ERROR: a.frag:6:9: 'constructor' : not enough data provided for construction ", [['error', 'a.frag', 6, 9, 'constructor', 'not enough']]],
  ['swizzle', "ERROR: a.frag:8:4: 'xyzq' :  unknown swizzle selection", [['error', 'a.frag', 8, 4, 'xyzq', 'swizzle']]],
  ['#error directive', "ERROR: a.frag:2: '#error' : broken on purpose  ", [['error', 'a.frag', 2, 0, '#error', 'broken on purpose']]],
  ['file-less version', 'ERROR: #version: versions 300, 310, and 320 support only the es profile', [['error', null, 0, 0, '', 'versions 300']]],
  ['linking entry point', 'ERROR: Linking fragment stage: Missing entry point: Each stage requires one entry point', [['error', null, 0, 0, '', 'Missing entry point']]],
  ['linking multi-line', 'ERROR: Linking fragment stage: No function definition (body) found: \n    f(\n', [['error', null, 0, 0, '', 'found: f(']]],
  ['linking warning', 'WARNING: Linking vertex stage: something odd', [['warning', null, 0, 0, '', 'something odd']]],
  ['summary is noise', 'ERROR: 2 compilation errors.  No code generated.', []],
  ['single summary', 'ERROR: 1 compilation errors.  No code generated.', []],
  ['spirv noise', 'SPIR-V is not generated for failed compile or link', []],
  ['file echo only', 'a.comp\n', []],
  ['empty output', '', []],
  ['two errors with echo and summary', "a.comp\nERROR: a.comp:5:13: 'y' : undeclared identifier \nERROR: a.comp:6:1: 'v' : wrong operand types\nERROR: 2 compilation errors.  No code generated.\n\n\nSPIR-V is not generated for failed compile or link", [['error', 'a.comp', 5, 13, 'y', 'undeclared'], ['error', 'a.comp', 6, 1, 'v', 'operand']]],
  ['CRLF', "ERROR: a.frag:1:1: 'x' : bad\r\nERROR: a.frag:2:1: 'y' : worse\r\n", [['error', 'a.frag', 1, 1, 'x', 'bad'], ['error', 'a.frag', 2, 1, 'y', 'worse']]],
  ['warning and error', "WARNING: a.frag:1: 'a' : w\nERROR: a.frag:2: 'b' : e", [['warning', 'a.frag', 1, 0, 'a', 'w'], ['error', 'a.frag', 2, 0, 'b', 'e']]],
  ['indented detail', "ERROR: a.frag:2: 'f' : ambiguous call\n    candidates: f(int), f(uint)", [['error', 'a.frag', 2, 0, 'f', 'candidates']]],
  ['quote inside message', "ERROR: a.frag:2:2: 'layout-id' : can't use with 'uniform'", [['error', 'a.frag', 2, 2, 'layout-id', "with 'uniform'"]]],
  ['spirv-val magic', 'error: line 0: Invalid SPIR-V magic number.', [['error', null, 0, 0, '', 'magic number']]],
  ['spirv-val version', 'error: line 0: Invalid SPIR-V binary version 1.6 for target environment SPIR-V 1.0 (under Vulkan 1.0 semantics).', [['error', null, 0, 0, '', 'binary version 1.6']]],
  ['spirv-dis header', 'error: Module has incomplete header: only 2 words instead of 5', [['error', null, 0, 0, '', 'incomplete header']]],
  ['spirv-as position', 'error: 12: 5: Invalid opcode name.', [['error', null, 0, 0, '', 'opcode']]],
  ['glslc error', "a.frag:3: error: 'x' : undeclared identifier", [['error', 'a.frag', 3, 0, '', 'undeclared']]],
  ['glslc windows', 'C:\\x\\a.frag:3: warning: something', [['warning', 'C:\\x\\a.frag', 3, 0, '', 'something']]],
  ['glslc driver', "glslc: error: cannot open input file: 'no.frag'", [['error', null, 0, 0, '', 'cannot open']]],
  ['glslc summary', '2 errors generated.', []],
  ['unrelated chatter', 'hello\nworld', []],
];

describe('parseToolOutput', () => {
  it('covers at least 40 real-world shapes', () => expect(SAMPLES.length).toBeGreaterThanOrEqual(40));

  it.each(SAMPLES)('%s', (_name, output, expected) => {
    const found = parseToolOutput(output);
    expect(found.map((d) => [d.severity, d.file, d.line, d.column, d.token])).toEqual(expected.map((e) => e.slice(0, 5)));
    found.forEach((d, i) => expect(d.message).toContain(expected[i][5]));
  });
});

describe('utf16Column', () => {
  it('converts glslang byte columns for Persian and emoji text', () => {
    const line = 'void main(){ /* سلام */ float x = yy; }';
    expect(utf16Column(line, 39)).toBe(line.indexOf('yy') + 1); // recorded: glslang reports 39, the editor column is 35
    expect(utf16Column('/*😀*/ y', 10)).toBe('/*😀*/ '.length + 1);
    expect(utf16Column('abc', 2)).toBe(2);
    expect(utf16Column('', 7)).toBe(1);
  });
});

describe('command lines', () => {
  const base = { stage: 'fragment' as const, input: 'C:/data/tmp/input.frag', includeDirs: ['.', 'D:/My Shaders/پوشه'], defines: ['A', 'B=1 + 2', '-o', 'bad name'] };

  it('keeps paths with spaces and Unicode as single arguments and drops invalid defines', () => {
    expect(glslangArgs({ ...base, target: 'opengl' })).toEqual(['-l', '--error-column', '-S', 'frag', '-I.', '-ID:/My Shaders/پوشه', '-DA', '-DB=1 + 2', 'C:/data/tmp/input.frag']);
    expect(cleanDefines(['X=', '9', ' Y '])).toEqual(['X=', 'Y']);
  });

  it('selects Vulkan and matrix semantics', () => {
    expect(glslangArgs({ ...base, target: 'vk13', output: 'o.spv', spirvVal: true, debug: true })).toEqual(
      expect.arrayContaining(['-V', '--target-env', 'vulkan1.3', '-gVS', '--spirv-val', '-o', 'o.spv']),
    );
    expect(glslangArgs({ ...base, target: 'gl460' })).toEqual(expect.arrayContaining(['--glsl-version', '460']));
    expect(glslangArgs({ ...base, target: 'es320' })).toEqual(expect.arrayContaining(['--glsl-version', '320es']));
    expect(glslangArgs({ ...base, target: 'opengl', output: 'o.spv' })).toContain('-G');
    expect(glslangArgs({ ...base, target: 'opengl' })).not.toContain('-V');
  });

  it('uses glslc stage names', () => {
    expect(glslcArgs({ ...base, stage: 'tess_control', target: 'vk11', output: 'o.spv' })).toEqual(expect.arrayContaining(['-fshader-stage=tesscontrol', '--target-env=vulkan1.1', '-I', '.']));
    expect(glslcArgs({ ...base, stage: 'raygen', target: 'vk12', output: 'o.spv' })[0]).toBe('-fshader-stage=rgen');
  });
});
