// Expands the template rows into concrete overloads and indexes them by name.
import { builtinType } from '../types/model';
import type { GType } from '../types/model';
import { arrayOf, ERROR } from '../types/model';
import { functionRows, subgroupArithmeticRows } from './functions';
import type { FunctionRow } from './functions';
import { textureRows } from './textures';

export interface BuiltinParameter {
  qualifier: 'in' | 'out' | 'inout';
  type: GType;
  typeName: string;
  name: string;
  arraySize: number | null;
}

export interface BuiltinOverload {
  name: string;
  returnType: GType;
  returnTypeName: string;
  params: BuiltinParameter[];
  availability: string;
  family: string;
  doc: string;
  url: string;
}

const GENERIC: Record<string, string[]> = {
  genType: ['float', 'vec2', 'vec3', 'vec4'],
  genDType: ['double', 'dvec2', 'dvec3', 'dvec4'],
  genIType: ['int', 'ivec2', 'ivec3', 'ivec4'],
  genUType: ['uint', 'uvec2', 'uvec3', 'uvec4'],
  genBType: ['bool', 'bvec2', 'bvec3', 'bvec4'],
};
const VECTOR_GENERIC: Record<string, string> = { vec: '', dvec: 'd', ivec: 'i', uvec: 'u', bvec: 'b' };
const MATRIX_SHAPES = ['2', '3', '4', '2x3', '2x4', '3x2', '3x4', '4x2', '4x3'];

const REFPAGES = 'https://registry.khronos.org/OpenGL-Refpages/gl4/html/';
const EXTENSIONS = 'https://github.com/KhronosGroup/GLSL/blob/main/extensions/';

export function referenceUrl(page: string, name: string): string {
  if (page.startsWith('ext:')) {
    const [folder, file] = page.slice(4).split('/');
    if (folder === 'NV') {
      return `https://registry.khronos.org/OpenGL/extensions/NV/${file}.txt`;
    }
    return `${EXTENSIONS}${folder.toLowerCase()}/${file.startsWith('GL') ? file : `GL_${file}`}.${folder === 'KHR' ? 'txt' : 'txt'}`;
  }
  // Ray, mesh and vendor names have no GL man page; the rest follow the man page naming.
  return `${REFPAGES}${name}.xhtml`;
}

/** Instantiates the generic placeholders of one signature. */
function expand(signature: string): string[] {
  const words: string[] = signature.match(/[A-Za-z0-9_]+/g) ?? [];
  const has = (name: string): boolean => words.includes(name);
  if (words.some((word) => word in GENERIC)) {
    return [0, 1, 2, 3].map((i) => signature.replace(/\bgen[DIUB]?Type\b/g, (word) => GENERIC[word][i]));
  }
  if (Object.keys(VECTOR_GENERIC).some(has)) {
    return [2, 3, 4].map((n) => signature.replace(/\b[diub]?vec\b/g, (word) => `${VECTOR_GENERIC[word]}vec${n}`));
  }
  if (has('mat') || has('dmat')) {
    return MATRIX_SHAPES.map((shape) => signature.replace(/\bd?mat\b/g, (word) => `${word}${shape}`));
  }
  if (has('gnum')) {
    return ['int', 'uint'].map((type) => signature.replace(/\bgnum\b/g, type));
  }
  return [signature];
}

function parseSignature(signature: string, row: FunctionRow): BuiltinOverload {
  const match = /^(\S+) (\w+)\((.*)\)$/.exec(signature);
  if (!match) {
    throw new Error(`bad builtin signature '${signature}'`);
  }
  const [, returnTypeName, name, list] = match;
  const params: BuiltinParameter[] = list
    ? list.split(', ').map((text) => {
        const words = text.split(' ');
        const qualifier = words.length === 3 ? (words.shift() as 'out' | 'inout') : 'in';
        const [typeText, rawName] = words;
        const array = /^(\w+)\[(\d+)\]$/.exec(rawName);
        const base = builtinType(typeText) ?? ERROR;
        return {
          qualifier,
          typeName: typeText,
          name: array ? array[1] : rawName,
          arraySize: array ? Number(array[2]) : null,
          type: array ? arrayOf(base, Number(array[2])) : base,
        };
      })
    : [];
  return { name, returnType: builtinType(returnTypeName) ?? ERROR, returnTypeName, params, availability: row.availability, family: row.family, doc: row.doc, url: referenceUrl(row.page, name) };
}

export function signatureText(overload: BuiltinOverload): string {
  const params = overload.params.map((p) => `${p.qualifier === 'in' ? '' : `${p.qualifier} `}${p.typeName} ${p.name}${p.arraySize === null ? '' : `[${p.arraySize}]`}`);
  return `${overload.returnTypeName} ${overload.name}(${params.join(', ')})`;
}

let index: Map<string, BuiltinOverload[]> | null = null;

/** Every built-in function, built on first use (startup costs nothing until a shader is analysed). */
export function builtinFunctions(): ReadonlyMap<string, readonly BuiltinOverload[]> {
  if (index) {
    return index;
  }
  index = new Map();
  const seen = new Set<string>();
  for (const row of [...functionRows(), ...subgroupArithmeticRows(), ...textureRows()]) {
    for (const signature of expand(row.signature)) {
      const overload = parseSignature(signature, row);
      const key = `${overload.name}(${overload.params.map((p) => p.typeName + (p.arraySize ?? '')).join(',')})`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const list = index.get(overload.name);
      if (list) {
        list.push(overload);
      } else {
        index.set(overload.name, [overload]);
      }
    }
  }
  return index;
}
