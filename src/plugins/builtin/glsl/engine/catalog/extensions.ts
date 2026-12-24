// Extension database. What an extension *enables* is derived from the other tables, so it can never drift.
import { listKnownExtensions } from '../targets';
import { parseAvailability } from './availability';
import { builtinFunctions } from './builtins';
import { layoutEntries } from './layouts';
import { builtinVariables } from './variables';

export interface ExtensionInfo {
  name: string;
  vendor: string;
  status: 'khronos' | 'arb' | 'ext' | 'vendor';
  apis: Array<'opengl' | 'opengles' | 'vulkan'>;
  doc: string;
  url: string;
  functions: string[];
  variables: string[];
  layouts: string[];
}

const DOCS: Record<string, [string, string]> = {
  GL_EXT_nonuniform_qualifier: ['ev', 'Allows indexing resource arrays with values that differ between invocations (nonuniformEXT).'],
  GL_EXT_ray_tracing: ['v', 'Ray tracing pipeline stages, traceRayEXT and the ray built-ins.'],
  GL_EXT_ray_query: ['v', 'Inline ray queries from any shader stage.'],
  GL_EXT_mesh_shader: ['v', 'Task and mesh shader stages.'],
  GL_EXT_buffer_reference: ['v', 'Pointer-like references to buffer blocks.'],
  GL_EXT_buffer_reference2: ['v', 'Arithmetic on buffer references.'],
  GL_EXT_scalar_block_layout: ['v', 'The scalar block layout.'],
  GL_EXT_shader_explicit_arithmetic_types: ['dv', 'Sized integer and floating point types (int8_t … float64_t).'],
  GL_EXT_shader_16bit_storage: ['v', '16-bit members in buffer and uniform blocks.'],
  GL_EXT_shader_8bit_storage: ['v', '8-bit members in buffer and uniform blocks.'],
  GL_EXT_debug_printf: ['v', 'debugPrintfEXT for shader debugging with validation layers.'],
  GL_EXT_control_flow_attributes: ['dev', 'Attributes such as [[unroll]], [[flatten]] and [[branch]].'],
  GL_EXT_demote_to_helper_invocation: ['dv', 'The demote statement and helperInvocationEXT().'],
  GL_EXT_shader_realtime_clock: ['dv', 'Device wide clock functions.'],
  GL_EXT_shader_atomic_float: ['v', 'Atomic operations on floats.'],
  GL_EXT_multiview: ['ev', 'gl_ViewIndex for multiview rendering.'],
  GL_EXT_fragment_shader_barycentric: ['dv', 'Barycentric coordinates in fragment shaders.'],
  GL_EXT_fragment_shading_rate: ['v', 'Variable rate shading built-ins.'],
  GL_KHR_vulkan_glsl: ['dev', 'Vulkan semantics: descriptor sets, push constants, specialisation constants.'],
  GL_GOOGLE_include_directive: ['dev', 'The #include directive (glslang).'],
  GL_GOOGLE_cpp_style_line_directive: ['dev', 'File names in #line directives.'],
  GL_ARB_gpu_shader5: ['d', 'fma, bitfield operations, textureGather offsets and geometry instancing.'],
  GL_ARB_gpu_shader_fp64: ['dv', 'Double precision types and functions.'],
  GL_ARB_gpu_shader_int64: ['dv', '64-bit integer types.'],
  GL_ARB_shading_language_420pack: ['d', 'binding qualifiers, initializer lists and const from 4.20.'],
  GL_ARB_shading_language_include: ['d', '#include through named strings.'],
  GL_ARB_explicit_attrib_location: ['d', 'layout(location) on vertex inputs and fragment outputs.'],
  GL_ARB_explicit_uniform_location: ['d', 'layout(location) on uniforms.'],
  GL_ARB_separate_shader_objects: ['d', 'Separable programs and location based interface matching.'],
  GL_ARB_shader_draw_parameters: ['dv', 'gl_BaseVertexARB, gl_BaseInstanceARB and gl_DrawIDARB.'],
  GL_ARB_compute_shader: ['d', 'Compute shaders before GLSL 4.30.'],
  GL_ARB_shader_storage_buffer_object: ['d', 'buffer blocks and atomic memory functions before GLSL 4.30.'],
  GL_ARB_bindless_texture: ['d', 'Samplers and images as 64-bit handles.'],
  GL_OES_standard_derivatives: ['e', 'dFdx, dFdy and fwidth in GLSL ES 1.00.'],
  GL_EXT_frag_depth: ['e', 'gl_FragDepthEXT in GLSL ES 1.00.'],
  GL_EXT_shader_implicit_conversions: ['e', 'Implicit int to float conversions in GLSL ES.'],
  GL_OES_EGL_image_external: ['e', 'samplerExternalOES for external images.'],
  GL_EXT_geometry_shader: ['e', 'Geometry shaders in GLSL ES 3.10.'],
  GL_EXT_tessellation_shader: ['e', 'Tessellation shaders in GLSL ES 3.10.'],
  GL_EXT_gpu_shader5: ['e', 'fma and texture gather offsets in GLSL ES 3.10.'],
};

const VENDORS: Record<string, string> = { ARB: 'ARB', KHR: 'Khronos', EXT: 'multi-vendor', NV: 'NVIDIA', NVX: 'NVIDIA', AMD: 'AMD', INTEL: 'Intel', OES: 'Khronos ES', GOOGLE: 'Google', OVR: 'Meta', ANDROID: 'Android', QCOM: 'Qualcomm', ARM: 'Arm' };

function urlFor(name: string, vendor: string): string {
  return `https://registry.khronos.org/OpenGL/extensions/${vendor}/${name.slice(3)}.txt`;
}

let index: Map<string, ExtensionInfo> | null = null;

/** Extensions the catalog can describe: everything the front-end knows plus everything a built-in refers to. */
export function extensionDatabase(): ReadonlyMap<string, ExtensionInfo> {
  if (index) {
    return index;
  }
  index = new Map();
  const entry = (name: string): ExtensionInfo => {
    let info = index?.get(name);
    if (!info) {
      const vendor = name.split('_')[1] ?? '';
      const documented = DOCS[name];
      const flags = documented?.[0] ?? (vendor === 'OES' ? 'e' : vendor === 'ARB' ? 'd' : 'dv');
      info = {
        name,
        vendor: VENDORS[vendor] ?? vendor,
        status: vendor === 'ARB' ? 'arb' : vendor === 'KHR' || vendor === 'OES' ? 'khronos' : vendor === 'EXT' ? 'ext' : 'vendor',
        apis: (['opengl', 'opengles', 'vulkan'] as const).filter((api) => flags.includes(api === 'opengl' ? 'd' : api === 'opengles' ? 'e' : 'v')),
        doc: documented?.[1] ?? `${VENDORS[vendor] ?? vendor} extension ${name}.`,
        url: urlFor(name, vendor),
        functions: [],
        variables: [],
        layouts: [],
      };
      index?.set(name, info);
    }
    return info;
  };
  for (const name of [...listKnownExtensions(), ...Object.keys(DOCS)]) {
    entry(name);
  }
  const link = (availability: string, name: string, key: 'functions' | 'variables' | 'layouts'): void => {
    for (const extension of parseAvailability(availability).extensions) {
      const list = entry(extension)[key];
      if (!list.includes(name)) {
        list.push(name);
      }
    }
  };
  for (const [name, overloads] of builtinFunctions()) {
    overloads.forEach((overload) => link(overload.availability, name, 'functions'));
  }
  for (const [name, variables] of builtinVariables()) {
    variables.forEach((variable) => link(variable.availability, name, 'variables'));
  }
  for (const layout of layoutEntries().values()) {
    link(layout.availability, layout.name, 'layouts');
  }
  return index;
}
