// The GLSL type representation shared by the catalog, the checker and the language service.

export type ScalarKind = 'bool' | 'int' | 'uint' | 'float' | 'double' | 'int8' | 'uint8' | 'int16' | 'uint16' | 'int64' | 'uint64' | 'float16';

export type OpaqueFamily = 'sampler' | 'image' | 'texture' | 'samplerState' | 'subpass' | 'atomic' | 'accel' | 'rayQuery';

export type SamplerDim = '1D' | '2D' | '3D' | 'Cube' | '2DRect' | 'Buffer' | '2DMS' | 'external';

export interface StructField {
  name: string;
  type: GType;
  /** Member qualifiers such as `row_major`, `readonly`. */
  qualifiers: string[];
  /** Explicit `layout(offset = N)` / `layout(align = N)` values. */
  offset?: number;
  align?: number;
}

export type GType =
  | { kind: 'void' }
  /** Result of an earlier mistake: compatible with everything so one error is not reported twice. */
  | { kind: 'error' }
  | { kind: 'scalar'; scalar: ScalarKind }
  | { kind: 'vector'; scalar: ScalarKind; size: number }
  | { kind: 'matrix'; scalar: ScalarKind; cols: number; rows: number }
  | { kind: 'opaque'; name: string; family: OpaqueFamily; sampled: ScalarKind; dim: SamplerDim | null; arrayed: boolean; shadow: boolean }
  /** `size === null` is an unsized array (runtime-sized or implicitly sized). */
  | { kind: 'array'; of: GType; size: number | null }
  | { kind: 'struct'; name: string; fields: StructField[]; id: number; reference?: boolean };

export const VOID: GType = { kind: 'void' };
export const ERROR: GType = { kind: 'error' };

export const scalar = (s: ScalarKind): GType => ({ kind: 'scalar', scalar: s });
export const vector = (s: ScalarKind, size: number): GType => (size === 1 ? scalar(s) : { kind: 'vector', scalar: s, size });
export const matrix = (s: ScalarKind, cols: number, rows: number): GType => ({ kind: 'matrix', scalar: s, cols, rows });
export const arrayOf = (of: GType, size: number | null): GType => ({ kind: 'array', of, size });

export const BOOL = scalar('bool');
export const INT = scalar('int');
export const UINT = scalar('uint');
export const FLOAT = scalar('float');

const SCALAR_NAMES: Record<ScalarKind, string> = {
  bool: 'bool',
  int: 'int',
  uint: 'uint',
  float: 'float',
  double: 'double',
  int8: 'int8_t',
  uint8: 'uint8_t',
  int16: 'int16_t',
  uint16: 'uint16_t',
  int64: 'int64_t',
  uint64: 'uint64_t',
  float16: 'float16_t',
};

const VECTOR_PREFIX: Record<ScalarKind, string> = {
  bool: 'b',
  int: 'i',
  uint: 'u',
  float: '',
  double: 'd',
  int8: 'i8',
  uint8: 'u8',
  int16: 'i16',
  uint16: 'u16',
  int64: 'i64',
  uint64: 'u64',
  float16: 'f16',
};

const NAMED = new Map<string, GType>();

function register(name: string, type: GType): void {
  NAMED.set(name, type);
}

function buildNamedTypes(): void {
  register('void', VOID);
  for (const kind of Object.keys(SCALAR_NAMES) as ScalarKind[]) {
    register(SCALAR_NAMES[kind], scalar(kind));
    for (const n of [2, 3, 4]) {
      register(`${VECTOR_PREFIX[kind]}vec${n}`, vector(kind, n));
    }
  }
  register('int32_t', INT);
  register('uint32_t', UINT);
  register('float32_t', FLOAT);
  register('float64_t', scalar('double'));
  for (const n of [2, 3, 4]) {
    register(`i32vec${n}`, vector('int', n));
    register(`u32vec${n}`, vector('uint', n));
    register(`f32vec${n}`, vector('float', n));
    register(`f64vec${n}`, vector('double', n));
  }
  const matrixFamilies: Array<[string, ScalarKind]> = [
    ['mat', 'float'],
    ['dmat', 'double'],
    ['f16mat', 'float16'],
    ['f32mat', 'float'],
    ['f64mat', 'double'],
  ];
  for (const [prefix, kind] of matrixFamilies) {
    for (const cols of [2, 3, 4]) {
      for (const rows of [2, 3, 4]) {
        register(`${prefix}${cols}x${rows}`, matrix(kind, cols, rows));
      }
      register(`${prefix}${cols}`, matrix(kind, cols, cols));
    }
  }
  const sampledPrefixes: Array<[string, ScalarKind]> = [
    ['', 'float'],
    ['i', 'int'],
    ['u', 'uint'],
  ];
  const opaque = (name: string, family: OpaqueFamily, sampled: ScalarKind, dim: SamplerDim | null, arrayed = false, shadow = false): void =>
    register(name, { kind: 'opaque', name, family, sampled, dim, arrayed, shadow });
  const dims: Array<[string, SamplerDim, boolean, boolean]> = [
    ['1D', '1D', false, true],
    ['2D', '2D', false, true],
    ['3D', '3D', false, false],
    ['Cube', 'Cube', false, true],
    ['2DRect', '2DRect', false, true],
    ['1DArray', '1D', true, true],
    ['2DArray', '2D', true, true],
    ['CubeArray', 'Cube', true, true],
    ['Buffer', 'Buffer', false, false],
    ['2DMS', '2DMS', false, false],
    ['2DMSArray', '2DMS', true, false],
  ];
  for (const [suffix, dim, arrayed, hasShadow] of dims) {
    for (const [prefix, sampled] of sampledPrefixes) {
      opaque(`${prefix}sampler${suffix}`, 'sampler', sampled, dim, arrayed);
      opaque(`${prefix}texture${suffix}`, 'texture', sampled, dim, arrayed);
      opaque(`${prefix}image${suffix}`, 'image', sampled, dim, arrayed);
    }
    if (hasShadow) {
      opaque(`sampler${suffix}Shadow`, 'sampler', 'float', dim, arrayed, true);
    }
  }
  opaque('samplerExternalOES', 'sampler', 'float', 'external');
  opaque('sampler', 'samplerState', 'float', null);
  opaque('samplerShadow', 'samplerState', 'float', null, false, true);
  for (const [prefix, sampled] of sampledPrefixes) {
    opaque(`${prefix}subpassInput`, 'subpass', sampled, '2D');
    opaque(`${prefix}subpassInputMS`, 'subpass', sampled, '2DMS');
  }
  opaque('atomic_uint', 'atomic', 'uint', null);
  opaque('accelerationStructureEXT', 'accel', 'uint', null);
  opaque('accelerationStructureNV', 'accel', 'uint', null);
  opaque('rayQueryEXT', 'rayQuery', 'uint', null);
}

buildNamedTypes();

/** The built-in type called `name`, or `null` for user types and unknown names. */
export function builtinType(name: string): GType | null {
  return NAMED.get(name) ?? null;
}

export function builtinTypeNames(): string[] {
  return [...NAMED.keys()];
}

export function typeName(type: GType): string {
  switch (type.kind) {
    case 'void':
      return 'void';
    case 'error':
      return '<error>';
    case 'scalar':
      return SCALAR_NAMES[type.scalar];
    case 'vector':
      return `${VECTOR_PREFIX[type.scalar]}vec${type.size}`;
    case 'matrix': {
      const prefix = type.scalar === 'double' ? 'd' : type.scalar === 'float16' ? 'f16' : '';
      return type.cols === type.rows ? `${prefix}mat${type.cols}` : `${prefix}mat${type.cols}x${type.rows}`;
    }
    case 'opaque':
      return type.name;
    case 'array': {
      let base: GType = type;
      let dims = '';
      while (base.kind === 'array') {
        dims += `[${base.size ?? ''}]`;
        base = base.of;
      }
      return `${typeName(base)}${dims}`;
    }
    case 'struct':
      return type.name || 'struct';
  }
}

export function isError(type: GType): boolean {
  return type.kind === 'error' || (type.kind === 'array' && isError(type.of));
}

export function typesEqual(a: GType, b: GType): boolean {
  if (a.kind === 'error' || b.kind === 'error') {
    return true;
  }
  if (a.kind === 'array' && b.kind === 'array') {
    return (a.size === b.size || a.size === null || b.size === null) && typesEqual(a.of, b.of);
  }
  if (a.kind === 'struct' && b.kind === 'struct') {
    return a.id === b.id;
  }
  return a.kind === b.kind && typeName(a) === typeName(b);
}

export function scalarOf(type: GType): ScalarKind | null {
  return type.kind === 'scalar' || type.kind === 'vector' || type.kind === 'matrix' ? type.scalar : null;
}

export function componentCount(type: GType): number {
  switch (type.kind) {
    case 'scalar':
      return 1;
    case 'vector':
      return type.size;
    case 'matrix':
      return type.cols * type.rows;
    case 'array':
      return (type.size ?? 1) * componentCount(type.of);
    case 'struct':
      return type.fields.reduce((sum, field) => sum + componentCount(field.type), 0);
    default:
      return 0;
  }
}

export const isIntegerKind = (kind: ScalarKind): boolean => kind.startsWith('int') || kind.startsWith('uint');
export const isFloatKind = (kind: ScalarKind): boolean => kind === 'float' || kind === 'double' || kind === 'float16';

/** Whether a value of this type (or a member of it) is an opaque handle. */
export function containsOpaque(type: GType): boolean {
  if (type.kind === 'opaque') {
    return true;
  }
  if (type.kind === 'array') {
    return containsOpaque(type.of);
  }
  return type.kind === 'struct' && !type.reference && type.fields.some((field) => containsOpaque(field.type));
}
