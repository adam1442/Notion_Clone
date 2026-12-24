// Memory layout of buffer-backed data (std140, std430, scalar) and interface location slots.
import type { GType, ScalarKind, StructField } from './model';

export type LayoutRule = 'std140' | 'std430' | 'scalar';

export interface MemberLayout {
  name: string;
  type: GType;
  offset: number;
  size: number;
  align: number;
  /** Distance between array elements (arrays only). */
  arrayStride: number | null;
  matrixStride: number | null;
  /** Bytes skipped before this member. */
  padding: number;
}

export interface BlockLayout {
  rule: LayoutRule;
  members: MemberLayout[];
  size: number;
  align: number;
}

const roundUp = (value: number, multiple: number): number => Math.ceil(value / multiple) * multiple;

const SCALAR_BYTES: Record<ScalarKind, number> = {
  bool: 4,
  int: 4,
  uint: 4,
  float: 4,
  double: 8,
  int8: 1,
  uint8: 1,
  int16: 2,
  uint16: 2,
  int64: 8,
  uint64: 8,
  float16: 2,
};

interface Sizing {
  size: number;
  align: number;
  arrayStride: number | null;
  matrixStride: number | null;
}

function vectorSizing(kind: ScalarKind, count: number, rule: LayoutRule): { size: number; align: number } {
  const bytes = SCALAR_BYTES[kind];
  const align = rule === 'scalar' || count === 1 ? bytes : bytes * (count === 2 ? 2 : 4);
  return { size: bytes * count, align };
}

export function sizingOf(type: GType, rule: LayoutRule, rowMajor = false): Sizing {
  const plain = (size: number, align: number): Sizing => ({ size, align, arrayStride: null, matrixStride: null });
  switch (type.kind) {
    case 'scalar':
      return plain(SCALAR_BYTES[type.scalar], SCALAR_BYTES[type.scalar]);
    case 'vector': {
      const v = vectorSizing(type.scalar, type.size, rule);
      return plain(v.size, v.align);
    }
    case 'matrix': {
      const vectors = rowMajor ? type.rows : type.cols;
      const v = vectorSizing(type.scalar, rowMajor ? type.cols : type.rows, rule);
      const align = rule === 'std140' ? roundUp(v.align, 16) : v.align;
      const stride = roundUp(v.size, align);
      return { size: stride * vectors, align, arrayStride: null, matrixStride: stride };
    }
    case 'array': {
      const element = sizingOf(type.of, rule, rowMajor);
      const align = rule === 'std140' ? roundUp(element.align, 16) : element.align;
      const stride = roundUp(element.size, align);
      // A runtime-sized array contributes no size of its own.
      return { size: stride * (type.size ?? 0), align, arrayStride: stride, matrixStride: element.matrixStride };
    }
    case 'struct': {
      if (type.reference) {
        return plain(8, 8);
      }
      const layout = layoutOf(type.fields, rule, rowMajor);
      return plain(layout.size, layout.align);
    }
    default:
      return plain(0, 1);
  }
}

export function layoutOf(fields: readonly StructField[], rule: LayoutRule, rowMajorDefault = false): BlockLayout {
  const members: MemberLayout[] = [];
  let cursor = 0;
  let maxAlign = 1;
  for (const field of fields) {
    const rowMajor = field.qualifiers.includes('row_major') || (rowMajorDefault && !field.qualifiers.includes('column_major'));
    const sizing = sizingOf(field.type, rule, rowMajor);
    const align = Math.max(sizing.align, field.align ?? 1);
    const offset = field.offset ?? roundUp(cursor, align);
    members.push({
      name: field.name,
      type: field.type,
      offset,
      size: sizing.size,
      align,
      arrayStride: sizing.arrayStride,
      matrixStride: sizing.matrixStride,
      padding: offset - cursor,
    });
    cursor = offset + sizing.size;
    maxAlign = Math.max(maxAlign, align);
  }
  if (rule === 'std140') {
    maxAlign = roundUp(maxAlign, 16);
  }
  return { rule, members, size: rule === 'scalar' ? cursor : roundUp(cursor, maxAlign), align: maxAlign };
}

/** Number of consecutive `location`s a value of this type occupies on a stage interface. */
export function locationSlots(type: GType, vertexInput = false): number {
  switch (type.kind) {
    case 'scalar':
      return 1;
    case 'vector':
      return !vertexInput && type.size > 2 && SCALAR_BYTES[type.scalar] === 8 ? 2 : 1;
    case 'matrix':
      return type.cols * locationSlots({ kind: 'vector', scalar: type.scalar, size: type.rows }, vertexInput);
    case 'array':
      return (type.size ?? 1) * locationSlots(type.of, vertexInput);
    case 'struct':
      return type.fields.reduce((sum, field) => sum + locationSlots(field.type, vertexInput), 0);
    default:
      return 1;
  }
}
