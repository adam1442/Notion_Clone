// Type rules: implicit conversion matrix per version, operators, layout rules.
import { describe, expect, it } from 'vitest';
import { defaultTarget } from '../../engine';
import type { ShaderTarget } from '../../engine';
import { layoutOf, locationSlots } from '../../engine/types/memory';
import { builtinType, typeName } from '../../engine/types/model';
import { binaryResult, canConvert } from '../../engine/types/rules';

const type = (name: string) => builtinType(name)!;
const gl = (version: number): ShaderTarget => ({ ...defaultTarget(), version });
const es = (version: number, extension?: string): ShaderTarget => ({ ...defaultTarget(), api: 'opengles', version, profile: 'es', extensions: new Map(extension ? [[extension, 'enable']] : []) });

describe('implicit conversions', () => {
  const targets = { '1.10': gl(110), '1.20': gl(120), '1.30': gl(130), '3.30': gl(330), '4.00': gl(400), '4.60': gl(460), 'ES 1.00': es(100), 'ES 3.20': es(320), 'ES ext': es(310, 'GL_EXT_shader_implicit_conversions') };
  // from, to, the targets that accept it
  const rows: Array<[string, string, string]> = [
    ['int', 'float', '1.20 1.30 3.30 4.00 4.60 ES ext'],
    ['uint', 'float', '1.20 1.30 3.30 4.00 4.60 ES ext'],
    ['int', 'uint', '4.00 4.60 ES ext'],
    ['uint', 'int', ''],
    ['float', 'int', ''],
    ['bool', 'float', ''],
    ['float', 'double', '4.00 4.60'],
    ['int', 'double', '4.00 4.60'],
    ['double', 'float', ''],
    ['ivec3', 'vec3', '1.20 1.30 3.30 4.00 4.60 ES ext'],
    ['ivec3', 'vec2', ''],
    ['vec3', 'dvec3', '4.00 4.60'],
    ['mat3', 'dmat3', '4.00 4.60'],
    ['float', 'vec2', ''],
  ];
  const table = rows.flatMap(([from, to, accepted]) => Object.entries(targets).map(([name, target]) => [from, to, name, target, accepted.replace('ES ext', 'ES-ext').split(' ').includes(name.replace('ES ext', 'ES-ext'))] as const));

  it.each(table)('%s → %s in %s', (from, to, _name, target, expected) => {
    expect(canConvert(type(from), type(to), target)).toBe(expected);
  });
});

describe('binary operators', () => {
  it.each([
    ['+', 'float', 'float', 'float'],
    ['+', 'vec3', 'float', 'vec3'],
    ['+', 'float', 'mat2', 'mat2'],
    ['*', 'mat3', 'vec3', 'vec3'],
    ['*', 'vec3', 'mat3', 'vec3'],
    ['*', 'mat4x3', 'vec4', 'vec3'],
    ['*', 'vec3', 'mat4x3', 'vec4'],
    ['*', 'mat4x3', 'mat2x4', 'mat2x3'],
    ['*', 'vec3', 'vec3', 'vec3'],
    ['*', 'ivec2', 'float', 'vec2'],
    ['/', 'mat2', 'mat2', 'mat2'],
    ['-', 'int', 'uint', 'uint'],
    ['%', 'ivec3', 'int', 'ivec3'],
    ['<<', 'ivec3', 'uint', 'ivec3'],
    ['&', 'uint', 'uvec4', 'uvec4'],
    ['<', 'int', 'float', 'bool'],
    ['==', 'vec4', 'vec4', 'bool'],
    ['^^', 'bool', 'bool', 'bool'],
    ['+', 'vec3', 'vec4', null],
    ['*', 'mat3', 'vec4', null],
    ['%', 'float', 'int', null],
    ['<<', 'int', 'ivec2', null],
    ['<', 'vec2', 'vec2', null],
    ['&&', 'int', 'int', null],
    ['+', 'bool', 'int', null],
    ['==', 'sampler2D', 'sampler2D', null],
  ])('%s of %s and %s', (op, a, b, expected) => {
    const result = binaryResult(op, type(a), type(b), gl(460));
    expect(result && typeName(result)).toBe(expected);
  });
});

describe('memory layouts', () => {
  const fields = (names: string[]) =>
    names.map((spec, i) => {
      const array = /^(\w+)\[(\d+)\]$/.exec(spec);
      return { name: `m${i}`, type: array ? { kind: 'array' as const, of: type(array[1]), size: Number(array[2]) } : type(spec), qualifiers: [] };
    });

  it.each([
    ['std140', ['float', 'vec3', 'float'], [0, 16, 28], 32],
    ['std140', ['float', 'vec2', 'vec4'], [0, 8, 16], 32],
    ['std140', ['float[3]', 'float'], [0, 48], 64],
    ['std430', ['float[3]', 'float'], [0, 12], 16],
    ['std140', ['mat3', 'float'], [0, 48], 64],
    ['std430', ['mat2', 'float'], [0, 16], 24],
    ['std430', ['vec3[2]', 'float'], [0, 32], 48],
    ['scalar', ['float', 'vec3', 'float'], [0, 4, 16], 20],
    ['scalar', ['mat3', 'float'], [0, 36], 40],
    ['std140', ['double', 'dvec3'], [0, 32], 64],
    ['std430', ['uint', 'uint64_t'], [0, 8], 16],
  ] as const)('%s of %j', (rule, names, offsets, size) => {
    const layout = layoutOf(fields([...names]), rule);
    expect(layout.members.map((m) => m.offset)).toEqual(offsets);
    expect(layout.size).toBe(size);
  });

  it('lays out row_major matrices by row', () => {
    expect(layoutOf([{ name: 'm', type: type('mat2x3'), qualifiers: ['row_major'] }], 'std430').size).toBe(24);
    expect(layoutOf([{ name: 'm', type: type('mat2x3'), qualifiers: [] }], 'std430').size).toBe(32);
  });

  it.each([
    ['float', 1],
    ['vec4', 1],
    ['dvec2', 1],
    ['dvec3', 2],
    ['mat4', 4],
    ['dmat3', 6],
  ])('%s takes %i locations', (name, slots) => {
    expect(locationSlots(type(name))).toBe(slots);
  });
});
