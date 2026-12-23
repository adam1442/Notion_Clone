// Texture and image built-ins, generated from the sampler shapes exactly as the specification tabulates them.
import type { FunctionRow } from './functions';

interface Shape {
  suffix: string;
  /** Coordinate components without the array layer. */
  coords: number;
  arrayed: boolean;
  cube: boolean;
  rect: boolean;
  buffer: boolean;
  ms: boolean;
  availability: string;
}

const shape = (suffix: string, coords: number, availability: string, flags: Partial<Shape> = {}): Shape => ({
  suffix,
  coords,
  availability,
  arrayed: false,
  cube: false,
  rect: false,
  buffer: false,
  ms: false,
  ...flags,
});

const SHAPES: Shape[] = [
  shape('1D', 1, '130'),
  shape('2D', 2, '130 es300'),
  shape('3D', 3, '130 es300'),
  shape('Cube', 3, '130 es300', { cube: true }),
  shape('2DRect', 2, '140', { rect: true }),
  shape('1DArray', 1, '130', { arrayed: true }),
  shape('2DArray', 2, '130 es300', { arrayed: true }),
  shape('CubeArray', 3, '400 es320 ext=GL_ARB_texture_cube_map_array,GL_EXT_texture_cube_map_array', { cube: true, arrayed: true }),
  shape('Buffer', 1, '140 es320 ext=GL_EXT_texture_buffer', { buffer: true }),
  shape('2DMS', 2, '150 es310', { ms: true }),
  shape('2DMSArray', 2, '150 es320', { ms: true, arrayed: true }),
];

const vec = (n: number): string => (n === 1 ? 'float' : `vec${n}`);
const ivec = (n: number): string => (n === 1 ? 'int' : `ivec${n}`);

export function textureRows(): FunctionRow[] {
  const rows: FunctionRow[] = [];
  const add = (family: string, availability: string, signature: string, doc: string): void => {
    rows.push({ family, availability, page: 'gl4', signature, doc });
  };
  for (const s of SHAPES) {
    const layered = s.coords + (s.arrayed ? 1 : 0);
    const sizeCount = (s.cube ? 2 : s.coords) + (s.arrayed ? 1 : 0);
    const mipmapped = !s.rect && !s.buffer && !s.ms;
    const filtered = !s.buffer && !s.ms;
    const offsettable = filtered && !s.cube;
    for (const prefix of ['', 'i', 'u']) {
      const sampler = `${prefix}sampler${s.suffix}`;
      const result = `${prefix}vec4`;
      const t = (signature: string, doc: string, availability = s.availability): void => add('texture', availability, signature, doc);
      t(`${ivec(sizeCount)} textureSize(${sampler} sampler${mipmapped ? ', int lod' : ''})`, 'Dimensions of a texture level (array layers are the last component).');
      if (s.ms) {
        t(`int textureSamples(${sampler} sampler)`, 'Number of samples per texel.', '450 ext=GL_ARB_shader_texture_image_samples');
        t(`${result} texelFetch(${sampler} sampler, ${ivec(layered)} P, int sample)`, 'Reads one sample of a multisample texel without filtering.');
        continue;
      }
      if (s.buffer) {
        t(`${result} texelFetch(${sampler} sampler, int P)`, 'Reads one element of a buffer texture.');
        continue;
      }
      const lodArg = s.rect ? '' : ', int lod';
      if (!s.cube) {
        t(`${result} texelFetch(${sampler} sampler, ${ivec(layered)} P${lodArg})`, 'Reads one texel by integer coordinate, without filtering.');
        t(`${result} texelFetchOffset(${sampler} sampler, ${ivec(layered)} P${lodArg}, ${ivec(s.coords)} offset)`, 'texelFetch with a constant texel offset.');
      }
      const bias = (signature: string, doc: string): void => {
        t(`${result} ${signature})`, doc);
        if (!s.rect) {
          t(`${result} ${signature}, float bias)`, `${doc} Adds a level-of-detail bias.`, `${s.availability} stage=deriv`);
        }
      };
      bias(`texture(${sampler} sampler, ${vec(layered)} P`, 'Samples the texture with filtering.');
      if (offsettable) {
        bias(`textureOffset(${sampler} sampler, ${vec(layered)} P, ${ivec(s.coords)} offset`, 'Samples with a constant texel offset.');
      }
      if (!s.rect) {
        t(`${result} textureLod(${sampler} sampler, ${vec(layered)} P, float lod)`, 'Samples an explicit level of detail.');
        if (offsettable) {
          t(`${result} textureLodOffset(${sampler} sampler, ${vec(layered)} P, float lod, ${ivec(s.coords)} offset)`, 'Explicit level of detail with a texel offset.');
        }
        t(`int textureQueryLevels(${sampler} sampler)`, 'Number of accessible mip levels.', '430 ext=GL_ARB_texture_query_levels');
        t(`vec2 textureQueryLod(${sampler} sampler, ${vec(s.coords)} P)`, 'Mip level that would be accessed and the computed level of detail.', '400 ext=GL_ARB_texture_query_lod stage=deriv');
      }
      t(`${result} textureGrad(${sampler} sampler, ${vec(layered)} P, ${vec(s.coords)} dPdx, ${vec(s.coords)} dPdy)`, 'Samples using explicit derivatives.');
      if (offsettable) {
        t(`${result} textureGradOffset(${sampler} sampler, ${vec(layered)} P, ${vec(s.coords)} dPdx, ${vec(s.coords)} dPdy, ${ivec(s.coords)} offset)`, 'Explicit derivatives with a texel offset.');
      }
      if (!s.cube && !s.arrayed) {
        const coords = [...new Set([s.coords + 1, 4])];
        for (const c of coords) {
          bias(`textureProj(${sampler} sampler, vec${c} P`, 'Projective sampling: the coordinate is divided by its last component.');
          bias(`textureProjOffset(${sampler} sampler, vec${c} P, ${ivec(s.coords)} offset`, 'Projective sampling with a texel offset.');
          if (!s.rect) {
            t(`${result} textureProjLod(${sampler} sampler, vec${c} P, float lod)`, 'Projective sampling at an explicit level.');
            t(`${result} textureProjLodOffset(${sampler} sampler, vec${c} P, float lod, ${ivec(s.coords)} offset)`, 'Projective, explicit level, with offset.');
          }
          t(`${result} textureProjGrad(${sampler} sampler, vec${c} P, ${vec(s.coords)} dPdx, ${vec(s.coords)} dPdy)`, 'Projective sampling with explicit derivatives.');
          t(`${result} textureProjGradOffset(${sampler} sampler, vec${c} P, ${vec(s.coords)} dPdx, ${vec(s.coords)} dPdy, ${ivec(s.coords)} offset)`, 'Projective, explicit derivatives, with offset.');
        }
      }
      // Gather works on 2D-like faces only.
      if (s.suffix.startsWith('2D') || s.cube) {
        const gather = '400 es310 ext=GL_ARB_texture_gather,GL_ARB_gpu_shader5';
        const offsets = '400 es320 ext=GL_ARB_gpu_shader5,GL_EXT_gpu_shader5';
        for (const comp of ['', ', int comp']) {
          t(`${result} textureGather(${sampler} sampler, ${vec(layered)} P${comp})`, 'Gathers one component from the four texels of a bilinear footprint.', gather);
          if (!s.cube) {
            t(`${result} textureGatherOffset(${sampler} sampler, ${vec(layered)} P, ivec2 offset${comp})`, 'textureGather with a texel offset.', gather);
            t(`${result} textureGatherOffsets(${sampler} sampler, ${vec(layered)} P, ivec2 offsets[4]${comp})`, 'textureGather with four independent offsets.', offsets);
          }
        }
      }
      if (s.suffix === '2D' || s.suffix === '3D' || s.suffix === 'Cube' || s.suffix === '2DArray') {
        const sparse = '- ext=GL_ARB_sparse_texture2';
        t(`int sparseTextureARB(${sampler} sampler, ${vec(layered)} P, out ${result} texel)`, 'Sparse sample returning a residency code.', sparse);
        t(`${result} textureClampARB(${sampler} sampler, ${vec(layered)} P, float lodClamp)`, 'Samples with a minimum level of detail.', '- ext=GL_ARB_sparse_texture_clamp');
      }
    }
  }
  shadowRows(add);
  legacyRows(add);
  imageRows(add);
  add('texture', '- ext=GL_ARB_sparse_texture2', 'bool sparseTexelsResidentARB(int code)', 'Whether a sparse fetch touched only resident memory.');
  return rows;
}

type Adder = (family: string, availability: string, signature: string, doc: string) => void;

function shadowRows(add: Adder): void {
  const doc = 'Depth comparison sample; the result is the fraction that passes.';
  const t = (availability: string, signature: string): void => add('texture', availability, signature, doc);
  // [sampler, coordinate of texture(), availability, offset size, has lod]
  const shapes: Array<[string, number, string, number, boolean]> = [
    ['sampler1DShadow', 3, '130', 1, true],
    ['sampler2DShadow', 3, '130 es300', 2, true],
    ['samplerCubeShadow', 4, '130 es300', 0, false],
    ['sampler2DRectShadow', 3, '140', 2, false],
    ['sampler1DArrayShadow', 3, '130', 1, true],
    ['sampler2DArrayShadow', 4, '130 es300', 2, false],
  ];
  for (const [sampler, coords, availability, offset, lod] of shapes) {
    const derivative = offset === 1 || (offset === 2 && !sampler.includes('Array') && !sampler.includes('Rect')) ? 'float' : offset === 0 ? 'vec3' : 'vec2';
    t(availability, `float texture(${sampler} sampler, vec${coords} P)`);
    if (!sampler.includes('Rect') && !sampler.includes('2DArray')) {
      t(`${availability} stage=deriv`, `float texture(${sampler} sampler, vec${coords} P, float bias)`);
    }
    if (offset > 0) {
      t(availability, `float textureOffset(${sampler} sampler, vec${coords} P, ${ivec(offset)} offset)`);
      t(availability, `float textureGradOffset(${sampler} sampler, vec${coords} P, ${derivative} dPdx, ${derivative} dPdy, ${ivec(offset)} offset)`);
    }
    t(availability, `float textureGrad(${sampler} sampler, vec${coords} P, ${derivative} dPdx, ${derivative} dPdy)`);
    if (lod) {
      t(availability, `float textureLod(${sampler} sampler, vec${coords} P, float lod)`);
    }
    t(availability, `${ivec(sampler.includes('Array') ? (sampler.includes('1D') ? 2 : 3) : offset === 1 ? 1 : 2)} textureSize(${sampler} sampler${sampler.includes('Rect') ? '' : ', int lod'})`);
    if (!sampler.includes('Array') && !sampler.includes('Cube')) {
      t(availability, `float textureProj(${sampler} sampler, vec4 P)`);
      t(availability, `float textureProjOffset(${sampler} sampler, vec4 P, ${ivec(offset)} offset)`);
    }
  }
  const array = '400 es320 ext=GL_ARB_texture_cube_map_array';
  t(array, 'float texture(samplerCubeArrayShadow sampler, vec4 P, float compare)');
  t(array, 'ivec3 textureSize(samplerCubeArrayShadow sampler, int lod)');
  for (const [sampler, coords] of [
    ['sampler2DShadow', 2],
    ['sampler2DArrayShadow', 3],
    ['samplerCubeShadow', 3],
    ['samplerCubeArrayShadow', 4],
    ['sampler2DRectShadow', 2],
  ] as Array<[string, number]>) {
    t('400 es310 ext=GL_ARB_texture_gather,GL_ARB_gpu_shader5', `vec4 textureGather(${sampler} sampler, vec${coords} P, float refZ)`);
    if (!sampler.includes('Cube')) {
      t('400 es310 ext=GL_ARB_gpu_shader5', `vec4 textureGatherOffset(${sampler} sampler, vec${coords} P, float refZ, ivec2 offset)`);
      t('400 es320 ext=GL_ARB_gpu_shader5', `vec4 textureGatherOffsets(${sampler} sampler, vec${coords} P, float refZ, ivec2 offsets[4])`);
    }
  }
}

function legacyRows(add: Adder): void {
  const availability = '110 es100 until=150 esuntil=300 dep=130 vk=never';
  const doc = (replacement: string): string => `Legacy sampling function, replaced by ${replacement}.`;
  const desktopOnly = '110 until=150 dep=130 vk=never';
  const lodStage = `${availability} stage=vert`;
  for (const [name, sampler, coords, proj, where] of [
    ['texture1D', 'sampler1D', 'float', ['vec2', 'vec4'], desktopOnly],
    ['texture2D', 'sampler2D', 'vec2', ['vec3', 'vec4'], availability],
    ['texture3D', 'sampler3D', 'vec3', ['vec4'], '110 es- ext=GL_OES_texture_3D until=150 dep=130 vk=never'],
    ['textureCube', 'samplerCube', 'vec3', [], availability],
    ['texture2DRect', 'sampler2DRect', 'vec2', ['vec3', 'vec4'], '- ext=GL_ARB_texture_rectangle'],
  ] as Array<[string, string, string, string[], string]>) {
    add('texture-legacy', where, `vec4 ${name}(${sampler} sampler, ${coords} coord)`, doc('texture()'));
    add('texture-legacy', `${where} stage=deriv`, `vec4 ${name}(${sampler} sampler, ${coords} coord, float bias)`, doc('texture()'));
    add('texture-legacy', lodStage.replace(availability, where), `vec4 ${name}Lod(${sampler} sampler, ${coords} coord, float lod)`, doc('textureLod()'));
    for (const p of proj) {
      add('texture-legacy', where, `vec4 ${name}Proj(${sampler} sampler, ${p} coord)`, doc('textureProj()'));
      add('texture-legacy', `${where} stage=vert`, `vec4 ${name}ProjLod(${sampler} sampler, ${p} coord, float lod)`, doc('textureProjLod()'));
    }
  }
  for (const d of ['1D', '2D']) {
    add('texture-legacy', desktopOnly, `vec4 shadow${d}(sampler${d}Shadow sampler, vec3 coord)`, doc('texture()'));
    add('texture-legacy', desktopOnly, `vec4 shadow${d}Proj(sampler${d}Shadow sampler, vec4 coord)`, doc('textureProj()'));
    add('texture-legacy', `${desktopOnly} stage=vert`, `vec4 shadow${d}Lod(sampler${d}Shadow sampler, vec3 coord, float lod)`, doc('textureLod()'));
  }
}

function imageRows(add: Adder): void {
  const base = '420 es310 ext=GL_ARB_shader_image_load_store';
  for (const s of SHAPES) {
    const coords = s.cube ? 3 : s.coords + (s.arrayed ? 1 : 0);
    const sample = s.ms ? ', int sample' : '';
    for (const prefix of ['', 'i', 'u']) {
      const image = `${prefix}image${s.suffix}`;
      const value = `${prefix}vec4`;
      const args = `${image} image, ${ivec(coords)} P${sample}`;
      add('image', base, `${value} imageLoad(${args})`, 'Reads a texel from an image.');
      add('image', base, `void imageStore(${args}, ${value} data)`, 'Writes a texel to an image.');
      add('image', '430 es310 ext=GL_ARB_shader_image_size', `${ivec((s.cube ? 2 : s.coords) + (s.arrayed ? 1 : 0))} imageSize(${image} image)`, 'Dimensions of an image.');
      if (s.ms) {
        add('image', '450 ext=GL_ARB_shader_texture_image_samples', `int imageSamples(${image} image)`, 'Sample count of a multisample image.');
      }
      if (prefix !== '') {
        const atomic = '420 es320 ext=GL_ARB_shader_image_load_store,GL_OES_shader_image_atomic';
        const t = prefix === 'i' ? 'int' : 'uint';
        for (const op of ['Add', 'Min', 'Max', 'And', 'Or', 'Xor', 'Exchange']) {
          add('image-atomic', atomic, `${t} imageAtomic${op}(${args}, ${t} data)`, `Atomic ${op.toLowerCase()} on one image texel; returns the old value.`);
        }
        add('image-atomic', atomic, `${t} imageAtomicCompSwap(${args}, ${t} compare, ${t} data)`, 'Compare-and-swap on one image texel.');
      } else {
        add('image-atomic', '450 es320 ext=GL_OES_shader_image_atomic', `float imageAtomicExchange(${args}, float data)`, 'Atomic exchange on an r32f image texel.');
      }
    }
  }
  const subpass = '140 es310 vk=only stage=frag';
  for (const prefix of ['', 'i', 'u']) {
    add('subpass', subpass, `${prefix}vec4 subpassLoad(${prefix}subpassInput subpass)`, 'Reads the input attachment at the current fragment.');
    add('subpass', subpass, `${prefix}vec4 subpassLoad(${prefix}subpassInputMS subpass, int sample)`, 'Reads one sample of a multisample input attachment.');
  }
}
