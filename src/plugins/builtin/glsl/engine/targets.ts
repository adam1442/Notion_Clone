// What a shader is compiled for: API, version, profile, stage, SPIR-V version and the extension behaviours.
export type ShaderApi = 'opengl' | 'opengles' | 'vulkan';
export type ShaderProfile = 'core' | 'compatibility' | 'es';
export type ShaderStage =
  | 'vertex'
  | 'fragment'
  | 'geometry'
  | 'tess_control'
  | 'tess_evaluation'
  | 'compute'
  | 'mesh'
  | 'task'
  | 'raygen'
  | 'intersection'
  | 'anyhit'
  | 'closesthit'
  | 'miss'
  | 'callable'
  | 'unknown';
export type ExtensionBehavior = 'require' | 'enable' | 'warn' | 'disable';
export type SpirvVersion = '1.0' | '1.1' | '1.2' | '1.3' | '1.4' | '1.5' | '1.6';

export interface ShaderTarget {
  api: ShaderApi;
  version: number;
  profile: ShaderProfile;
  stage: ShaderStage;
  spirvVersion?: SpirvVersion;
  /** Targeting SPIR-V from OpenGL (`GL_ARB_gl_spirv`), defines `GL_SPIRV`. */
  spirvOpenGL?: boolean;
  extensions: Map<string, ExtensionBehavior>;
}

export const ALL_STAGES: readonly ShaderStage[] = [
  'vertex',
  'fragment',
  'geometry',
  'tess_control',
  'tess_evaluation',
  'compute',
  'mesh',
  'task',
  'raygen',
  'intersection',
  'anyhit',
  'closesthit',
  'miss',
  'callable',
  'unknown',
];

export function defaultTarget(): ShaderTarget {
  return { api: 'opengl', version: 460, profile: 'core', stage: 'unknown', extensions: new Map() };
}

export const DESKTOP_VERSIONS: readonly number[] = [110, 120, 130, 140, 150, 330, 400, 410, 420, 430, 440, 450, 460];
export const ES_VERSIONS: readonly number[] = [100, 300, 310, 320];

export type VersionCheck = { ok: true; api: ShaderApi; profile: ShaderProfile } | { ok: false; code: 'version' | 'profile'; message: string };

/**
 * Validates `#version <number> [profile]`. `ES 1.00` is written `#version 100` (no profile), ES 3.x needs `es`,
 * desktop profiles exist from 150 on.
 */
export function checkVersionDirective(version: number, profile: string | null, preferredApi: ShaderApi): VersionCheck {
  const isEsNumber = ES_VERSIONS.includes(version);
  const isDesktopNumber = DESKTOP_VERSIONS.includes(version);
  if (!isEsNumber && !isDesktopNumber) {
    return { ok: false, code: 'version', message: `'${version}' is not a valid GLSL version number` };
  }
  if (profile !== null && profile !== 'core' && profile !== 'compatibility' && profile !== 'es') {
    return { ok: false, code: 'profile', message: `'${profile}' is not a valid profile (expected core, compatibility or es)` };
  }
  if (version === 100) {
    if (profile !== null) {
      return { ok: false, code: 'profile', message: '#version 100 (OpenGL ES 1.00) takes no profile' };
    }
    return { ok: true, api: 'opengles', profile: 'es' };
  }
  if (version === 300 || version === 310 || version === 320) {
    if (profile !== 'es') {
      return { ok: false, code: 'profile', message: `#version ${version} requires the 'es' profile` };
    }
    return { ok: true, api: 'opengles', profile: 'es' };
  }
  if (profile === 'es') {
    return { ok: false, code: 'profile', message: `'es' profile is not valid with #version ${version} (use 100, 300, 310 or 320)` };
  }
  if (version < 150) {
    if (profile !== null) {
      return { ok: false, code: 'profile', message: `#version ${version} has no profiles (profiles exist from 150)` };
    }
    return { ok: true, api: preferredApi === 'vulkan' ? 'vulkan' : 'opengl', profile: 'compatibility' };
  }
  return {
    ok: true,
    api: preferredApi === 'vulkan' ? 'vulkan' : 'opengl',
    profile: profile === 'compatibility' ? 'compatibility' : 'core',
  };
}

/** Pre-core era (GL 1.x/2.x style): `attribute`/`varying`, `gl_FragColor`, fixed-function built-ins. */
export function isLegacy(target: Pick<ShaderTarget, 'api' | 'version' | 'profile'>): boolean {
  if (target.api === 'opengles') {
    return target.version < 300;
  }
  return target.version < 130;
}

export type GlslFeature =
  | 'attribute-varying'
  | 'in-out-qualifiers'
  | 'gl-FragColor'
  | 'layout-qualifier'
  | 'unsigned-int'
  | 'switch-statement'
  | 'bitwise-operators'
  | 'texture-overloads'
  | 'texture2D-legacy'
  | 'precision-qualifiers'
  | 'geometry-stage'
  | 'tessellation-stages'
  | 'compute-stage'
  | 'storage-buffers'
  | 'image-load-store'
  | 'double-precision'
  | 'subroutines'
  | 'atomic-counters'
  | 'explicit-locations'
  | 'std430'
  | 'initializer-lists'
  | 'arrays-of-arrays'
  | 'vulkan-descriptors'
  | 'push-constants'
  | 'specialization-constants';

function enabled(target: ShaderTarget, extension: string): boolean {
  const behavior = target.extensions.get(extension);
  return behavior !== undefined && behavior !== 'disable';
}

const desktop = (target: ShaderTarget): boolean => target.api !== 'opengles';

const FEATURES: Record<GlslFeature, (target: ShaderTarget) => boolean> = {
  'attribute-varying': (t) => (t.api === 'opengles' ? t.version === 100 : t.version < 150 || t.profile === 'compatibility'),
  'in-out-qualifiers': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 130),
  'gl-FragColor': (t) => (t.api === 'opengles' ? t.version === 100 : t.version < 150 || t.profile === 'compatibility'),
  'layout-qualifier': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 330 || enabled(t, 'GL_ARB_separate_shader_objects') || enabled(t, 'GL_ARB_explicit_attrib_location')),
  'unsigned-int': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 130),
  'switch-statement': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 130),
  'bitwise-operators': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 130),
  'texture-overloads': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 130),
  'texture2D-legacy': (t) => (t.api === 'opengles' ? t.version === 100 : t.version < 150 || t.profile === 'compatibility'),
  'precision-qualifiers': (t) => (t.api === 'opengles' ? true : t.version >= 130),
  'geometry-stage': (t) => (t.api === 'opengles' ? t.version >= 320 || enabled(t, 'GL_EXT_geometry_shader') : t.version >= 150),
  'tessellation-stages': (t) => (t.api === 'opengles' ? t.version >= 320 || enabled(t, 'GL_EXT_tessellation_shader') : t.version >= 400),
  'compute-stage': (t) => (t.api === 'opengles' ? t.version >= 310 : t.version >= 430 || enabled(t, 'GL_ARB_compute_shader')),
  'storage-buffers': (t) => (t.api === 'opengles' ? t.version >= 310 : t.version >= 430 || enabled(t, 'GL_ARB_shader_storage_buffer_object')),
  'image-load-store': (t) => (t.api === 'opengles' ? t.version >= 310 : t.version >= 420 || enabled(t, 'GL_ARB_shader_image_load_store')),
  'double-precision': (t) => desktop(t) && (t.version >= 400 || enabled(t, 'GL_ARB_gpu_shader_fp64')),
  subroutines: (t) => desktop(t) && t.api !== 'vulkan' && (t.version >= 400 || enabled(t, 'GL_ARB_shader_subroutine')),
  'atomic-counters': (t) => t.api !== 'vulkan' && (t.api === 'opengles' ? t.version >= 310 : t.version >= 420 || enabled(t, 'GL_ARB_shader_atomic_counters')),
  'explicit-locations': (t) => (t.api === 'opengles' ? t.version >= 300 : t.version >= 330 || enabled(t, 'GL_ARB_explicit_attrib_location')),
  std430: (t) => (t.api === 'opengles' ? t.version >= 310 : t.version >= 430 || enabled(t, 'GL_ARB_shader_storage_buffer_object')),
  'initializer-lists': (t) => (t.api === 'opengles' ? false : t.version >= 420 || enabled(t, 'GL_ARB_shading_language_420pack')),
  'arrays-of-arrays': (t) => (t.api === 'opengles' ? t.version >= 310 : t.version >= 430 || enabled(t, 'GL_ARB_arrays_of_arrays')),
  'vulkan-descriptors': (t) => t.api === 'vulkan' || enabled(t, 'GL_KHR_vulkan_glsl'),
  'push-constants': (t) => t.api === 'vulkan' || enabled(t, 'GL_KHR_vulkan_glsl'),
  'specialization-constants': (t) => t.api === 'vulkan' || enabled(t, 'GL_ARB_gl_spirv') || enabled(t, 'GL_KHR_vulkan_glsl'),
};

export function supports(target: ShaderTarget, feature: GlslFeature): boolean {
  return FEATURES[feature](target);
}

export function listFeatures(): GlslFeature[] {
  return Object.keys(FEATURES) as GlslFeature[];
}

// --- extensions ----------------------------------------------------------------------------------------------------

/**
 * Names the front-end knows about. Used for `#extension` validation (an unknown name is an error with `require`,
 * a warning otherwise) and for the predefined `GL_<NAME>` macros. The full catalog with documentation is Agent 07's.
 * Format: `<flags>:<name>` where flags are `d` (desktop GL), `e` (GL ES), `v` (Vulkan GLSL); defaults to all.
 */
const EXTENSION_TABLE = `
dv:GL_ARB_shader_ballot dv:GL_ARB_shader_viewport_layer_array dv:GL_ARB_shader_atomic_counters dv:GL_ARB_shader_image_load_store
d:GL_ARB_shader_storage_buffer_object d:GL_ARB_compute_shader d:GL_ARB_explicit_attrib_location d:GL_ARB_explicit_uniform_location
d:GL_ARB_separate_shader_objects d:GL_ARB_shading_language_420pack d:GL_ARB_shading_language_packing d:GL_ARB_arrays_of_arrays
dv:GL_ARB_gpu_shader_fp64 dv:GL_ARB_gpu_shader_int64 d:GL_ARB_shader_subroutine d:GL_ARB_tessellation_shader d:GL_ARB_geometry_shader4
d:GL_ARB_texture_rectangle d:GL_ARB_texture_query_lod d:GL_ARB_texture_query_levels d:GL_ARB_texture_cube_map_array d:GL_ARB_texture_gather
d:GL_ARB_gpu_shader5 d:GL_ARB_enhanced_layouts d:GL_ARB_conservative_depth d:GL_ARB_derivative_control d:GL_ARB_fragment_coord_conventions
d:GL_ARB_shader_bit_encoding d:GL_ARB_shader_texture_lod d:GL_ARB_shader_draw_parameters dv:GL_ARB_shader_group_vote d:GL_ARB_shader_clock
dv:GL_ARB_shader_stencil_export d:GL_ARB_sparse_texture2 d:GL_ARB_sparse_texture_clamp d:GL_ARB_bindless_texture d:GL_ARB_shading_language_include
d:GL_ARB_gl_spirv d:GL_ARB_spirv_extensions dv:GL_ARB_fragment_shader_interlock d:GL_ARB_post_depth_coverage d:GL_ARB_cull_distance
d:GL_ARB_viewport_array d:GL_ARB_draw_instanced d:GL_ARB_uniform_buffer_object d:GL_ARB_sample_shading d:GL_ARB_texture_multisample
d:GL_ARB_shader_precision d:GL_ARB_shader_objects d:GL_ARB_vertex_shader d:GL_ARB_fragment_shader d:GL_ARB_shading_language_100
dv:GL_ARB_shader_viewport_layer_array d:GL_ARB_transform_feedback3 d:GL_ARB_fragment_layer_viewport d:GL_ARB_shader_atomic_counter_ops
dv:GL_ARB_shader_ballot dv:GL_ARB_sparse_texture
dev:GL_EXT_shader_explicit_arithmetic_types dev:GL_EXT_shader_explicit_arithmetic_types_int8 dev:GL_EXT_shader_explicit_arithmetic_types_int16
dev:GL_EXT_shader_explicit_arithmetic_types_int32 dev:GL_EXT_shader_explicit_arithmetic_types_int64 dev:GL_EXT_shader_explicit_arithmetic_types_float16
dev:GL_EXT_shader_explicit_arithmetic_types_float32 dev:GL_EXT_shader_explicit_arithmetic_types_float64 dev:GL_EXT_shader_16bit_storage
dev:GL_EXT_shader_8bit_storage dev:GL_EXT_shader_atomic_int64 dev:GL_EXT_shader_atomic_float dev:GL_EXT_shader_atomic_float2
dev:GL_EXT_nonuniform_qualifier dev:GL_EXT_scalar_block_layout dev:GL_EXT_buffer_reference dev:GL_EXT_buffer_reference2
dev:GL_EXT_buffer_reference_uvec2 dev:GL_EXT_samplerless_texture_functions dev:GL_EXT_control_flow_attributes dev:GL_EXT_debug_printf
dev:GL_EXT_ray_tracing dev:GL_EXT_ray_query dev:GL_EXT_ray_flags_primitive_culling dev:GL_EXT_ray_cull_mask dev:GL_EXT_ray_tracing_position_fetch
dev:GL_EXT_mesh_shader dev:GL_EXT_fragment_shading_rate dev:GL_EXT_shader_image_load_formatted dev:GL_EXT_shader_image_int64
dev:GL_EXT_demote_to_helper_invocation dev:GL_EXT_terminate_invocation dev:GL_EXT_fragment_shader_barycentric dev:GL_EXT_shader_subgroup_vote
dev:GL_EXT_shader_subgroup_ballot dev:GL_EXT_spirv_intrinsics dev:GL_EXT_maximal_reconvergence dev:GL_EXT_expect_assume
dev:GL_EXT_shader_quad_control dev:GL_EXT_shader_realtime_clock dev:GL_EXT_null_initializer dev:GL_EXT_device_group dev:GL_EXT_multiview
dev:GL_EXT_shader_integer_mix dev:GL_EXT_post_depth_coverage dev:GL_EXT_blend_func_extended dev:GL_EXT_conservative_depth
dev:GL_EXT_shader_non_constant_global_initializers dev:GL_EXT_texture_cube_map_array dev:GL_EXT_texture_buffer
dev:GL_EXT_tessellation_shader dev:GL_EXT_tessellation_point_size dev:GL_EXT_geometry_shader dev:GL_EXT_geometry_point_size
dev:GL_EXT_gpu_shader5 dev:GL_EXT_primitive_bounding_box dev:GL_EXT_shader_framebuffer_fetch dev:GL_EXT_shader_framebuffer_fetch_non_coherent
dev:GL_EXT_draw_buffers dev:GL_EXT_frag_depth dev:GL_EXT_shader_texture_lod dev:GL_EXT_shadow_samplers dev:GL_EXT_shader_implicit_conversions
dev:GL_EXT_YUV_target dev:GL_EXT_clip_cull_distance dev:GL_EXT_texture_shadow_lod dev:GL_EXT_multisampled_render_to_texture
dev:GL_EXT_shader_group_vote dev:GL_EXT_shader_pixel_local_storage dev:GL_EXT_shader_io_blocks dev:GL_EXT_separate_shader_objects
dev:GL_EXT_texture_array dev:GL_EXT_gpu_shader4 dev:GL_EXT_shader_samples_identical dev:GL_EXT_fragment_invocation_density
dev:GL_EXT_extended_armed
d:GL_EXT_shader_image_load_store d:GL_EXT_geometry_shader4 d:GL_EXT_texture_array
e:GL_OES_standard_derivatives e:GL_OES_EGL_image_external e:GL_OES_EGL_image_external_essl3 e:GL_OES_texture_3D e:GL_OES_sample_variables
e:GL_OES_shader_multisample_interpolation e:GL_OES_texture_storage_multisample_2d_array e:GL_OES_geometry_shader e:GL_OES_tessellation_shader
e:GL_OES_shader_io_blocks e:GL_OES_texture_buffer e:GL_OES_texture_cube_map_array e:GL_OES_gpu_shader5 e:GL_OES_primitive_bounding_box
e:GL_OES_shader_image_atomic e:GL_OES_viewport_array e:GL_OES_fragment_precision_high e:GL_OES_EGL_sync e:GL_OES_depth_texture
e:GL_OES_tessellation_point_size e:GL_OES_geometry_point_size e:GL_OES_texture_view
e:GL_NV_shader_noperspective_interpolation e:GL_NV_fragment_shader_barycentric e:GL_NV_viewport_array2 e:GL_NV_shader_framebuffer_fetch
e:GL_NV_draw_buffers e:GL_NV_EGL_stream_consumer_external e:GL_ARM_shader_framebuffer_fetch e:GL_ARM_shader_framebuffer_fetch_depth_stencil
e:GL_QCOM_shader_framebuffer_fetch_noncoherent e:GL_QCOM_tile_shading e:GL_ANGLE_shader_pixel_local_storage e:GL_ANDROID_extension_pack_es31a
e:GL_KHR_blend_equation_advanced e:GL_KHR_shader_subgroup_basic
dv:GL_KHR_shader_subgroup_basic dv:GL_KHR_shader_subgroup_vote dv:GL_KHR_shader_subgroup_arithmetic dv:GL_KHR_shader_subgroup_ballot
dv:GL_KHR_shader_subgroup_shuffle dv:GL_KHR_shader_subgroup_shuffle_relative dv:GL_KHR_shader_subgroup_clustered dv:GL_KHR_shader_subgroup_quad
dv:GL_KHR_memory_scope_semantics dv:GL_KHR_cooperative_matrix dv:GL_KHR_shader_subgroup_rotate
dv:GL_NV_ray_tracing dv:GL_NV_ray_tracing_motion_blur dv:GL_NV_mesh_shader dv:GL_NV_shader_atomic_int64 dv:GL_NV_shader_atomic_float
dv:GL_NV_gpu_shader5 dv:GL_NV_shader_subgroup_partitioned dv:GL_NV_cooperative_matrix dv:GL_NV_shading_rate_image dv:GL_NV_compute_shader_derivatives
dv:GL_NV_fragment_shader_barycentric dv:GL_NV_geometry_shader_passthrough dv:GL_NV_viewport_array2 dv:GL_NV_stereo_view_rendering
dv:GL_NV_shader_sm_builtins dv:GL_NV_shader_thread_group dv:GL_NV_shader_thread_shuffle dv:GL_NV_conservative_raster_underestimation
dv:GL_NV_representative_fragment_test dv:GL_NV_integer_cooperative_matrix dv:GL_NV_cooperative_matrix2 dv:GL_NV_displacement_micromap
dv:GL_NV_ray_tracing_validation dv:GL_NV_shader_invocation_reorder dv:GL_NV_cluster_acceleration_structure dv:GL_NV_linear_swept_spheres
dv:GL_AMD_gpu_shader_half_float dv:GL_AMD_gpu_shader_int16 dv:GL_AMD_shader_ballot dv:GL_AMD_shader_trinary_minmax dv:GL_AMD_shader_explicit_vertex_parameter
dv:GL_AMD_gcn_shader dv:GL_AMD_texture_gather_bias_lod dv:GL_AMD_shader_fragment_mask dv:GL_AMD_shader_image_load_store_lod
dv:GL_AMD_gpu_shader_half_float_fetch dv:GL_AMD_shader_early_and_late_fragment_tests dv:GL_AMD_shader_atomic_counter_ops
v:GL_KHR_vulkan_glsl v:GL_GOOGLE_include_directive v:GL_GOOGLE_cpp_style_line_directive v:GL_GOOGLE_user_type
dev:GL_GOOGLE_include_directive dev:GL_GOOGLE_cpp_style_line_directive dev:GL_GOOGLE_user_type
dv:GL_INTEL_shader_integer_functions2 dv:GL_ARM_tensors dv:GL_QCOM_image_processing
`;

interface ExtensionInfo {
  readonly desktop: boolean;
  readonly es: boolean;
  readonly vulkan: boolean;
}

const KNOWN_EXTENSIONS: ReadonlyMap<string, ExtensionInfo> = (() => {
  const map = new Map<string, ExtensionInfo>();
  for (const entry of EXTENSION_TABLE.split(/\s+/)) {
    if (!entry) {
      continue;
    }
    const separator = entry.indexOf(':');
    const flags = entry.slice(0, separator);
    const name = entry.slice(separator + 1);
    const previous = map.get(name);
    map.set(name, {
      desktop: flags.includes('d') || (previous?.desktop ?? false),
      es: flags.includes('e') || (previous?.es ?? false),
      vulkan: flags.includes('v') || (previous?.vulkan ?? false),
    });
  }
  return map;
})();

export function isKnownExtension(name: string): boolean {
  return KNOWN_EXTENSIONS.has(name);
}

export function listKnownExtensions(): string[] {
  return [...KNOWN_EXTENSIONS.keys()];
}

/** Extensions the implementation can offer for this API (they get a predefined `GL_*` macro). */
export function isExtensionAvailable(target: Pick<ShaderTarget, 'api'>, name: string): boolean {
  const info = KNOWN_EXTENSIONS.get(name);
  if (!info) {
    return false;
  }
  if (target.api === 'vulkan') {
    return info.vulkan;
  }
  return target.api === 'opengles' ? info.es : info.desktop;
}

/** `GL_EXT_ray_tracing`-style names accepted by `#extension`. */
export function isExtensionName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(name);
}

/** Deterministic cache key of everything in a target that changes analysis results. */
export function targetKey(target: ShaderTarget): string {
  const extensions = [...target.extensions.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([target.api, target.version, target.profile, target.stage, target.spirvVersion ?? null, target.spirvOpenGL ?? false, extensions]);
}

export function cloneTarget(target: ShaderTarget): ShaderTarget {
  return { ...target, extensions: new Map(target.extensions) };
}
