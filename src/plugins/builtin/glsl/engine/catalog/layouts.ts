// Layout qualifier table.  Row: `ids | value | targets | availability | description`
//   value:   int (constant expression), none
//   targets: in out uniform buffer block member global-in global-out image const fragcoord depth

export type LayoutTarget = 'in' | 'out' | 'uniform' | 'buffer' | 'block' | 'member' | 'global-in' | 'global-out' | 'image' | 'const' | 'fragcoord' | 'depth' | 'payload';

export interface LayoutEntry {
  name: string;
  value: 'int' | 'none';
  targets: LayoutTarget[];
  availability: string;
  doc: string;
  /** For image formats: component class of the matching image type. */
  format?: 'float' | 'int' | 'uint';
}

const TABLE = `
location | int | in,out,uniform,member,block,payload | 330 es300 ext=GL_ARB_explicit_attrib_location,GL_ARB_separate_shader_objects,GL_ARB_explicit_uniform_location | Interface slot of an input, output or uniform.
component | int | in,out,member | 440 ext=GL_ARB_enhanced_layouts | First component used within a location.
index | int | out | 330 ext=GL_ARB_blend_func_extended stage=frag | Blend source index for dual-source blending.
binding | int | uniform,buffer,block,image | 420 es310 ext=GL_ARB_shading_language_420pack | Binding point of a resource.
set | int | uniform,buffer,block,image | 140 es310 vk=only | Descriptor set of a resource (Vulkan).
offset | int | member,uniform | 420 es310 ext=GL_ARB_enhanced_layouts,GL_ARB_shader_atomic_counters | Byte offset of a block member or atomic counter.
align | int | member,block | 440 ext=GL_ARB_enhanced_layouts | Minimum byte alignment of a block member.
xfb_buffer | int | out,block,global-out | 440 ext=GL_ARB_enhanced_layouts | Transform feedback buffer.
xfb_offset | int | out,member | 440 ext=GL_ARB_enhanced_layouts | Byte offset in the transform feedback buffer.
xfb_stride | int | out,block,global-out | 440 ext=GL_ARB_enhanced_layouts | Transform feedback vertex stride.
input_attachment_index | int | uniform | 140 es310 vk=only | Subpass input attachment index.
constant_id | int | const | 140 es310 ext=GL_ARB_gl_spirv,GL_KHR_vulkan_glsl vk=only | Specialisation constant id.
push_constant | none | block | 140 es310 vk=only | Places a uniform block in push constant storage.
shared | none | block,global-in | 140 es300 | Implementation defined block layout, consistent between programs.
packed | none | block | 140 es300 vk=never | Implementation defined, possibly optimised block layout.
std140 | none | block | 140 es300 ext=GL_ARB_uniform_buffer_object | Portable block layout with 16 byte array and struct alignment.
std430 | none | block | 430 es310 ext=GL_ARB_shader_storage_buffer_object | Tighter portable layout for storage buffers and push constants.
scalar | none | block | - ext=GL_EXT_scalar_block_layout | Every member aligned to its scalar component.
row_major,column_major | none | uniform,block,member,buffer | 140 es300 | Matrix memory order.
origin_upper_left | none | fragcoord | 150 ext=GL_ARB_fragment_coord_conventions stage=frag | gl_FragCoord origin at the upper left.
pixel_center_integer | none | fragcoord | 150 ext=GL_ARB_fragment_coord_conventions stage=frag | gl_FragCoord pixel centres at integers.
depth_any,depth_greater,depth_less,depth_unchanged | none | depth | 420 ext=GL_ARB_conservative_depth,GL_EXT_conservative_depth stage=frag | Promise about how gl_FragDepth changes, enabling early depth tests.
early_fragment_tests | none | global-in | 420 es310 ext=GL_ARB_shader_image_load_store stage=frag | Runs depth and stencil tests before the shader.
post_depth_coverage | none | global-in | - ext=GL_ARB_post_depth_coverage,GL_EXT_post_depth_coverage stage=frag | gl_SampleMaskIn reflects the depth test.
local_size_x,local_size_y,local_size_z | int | global-in | 430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | Work group size in one dimension.
local_size_x_id,local_size_y_id,local_size_z_id | int | global-in | 430 es310 vk=only stage=computelike | Specialisation constant id for the work group size.
derivative_group_quadsNV,derivative_group_linearNV | none | global-in | - ext=GL_NV_compute_shader_derivatives stage=computelike | Derivative grouping in compute-like stages.
points | none | global-in,global-out | 150 es320 ext=GL_EXT_geometry_shader,GL_EXT_mesh_shader stage=geom,mesh | Point primitives.
lines | none | global-in,global-out | 150 es320 ext=GL_EXT_geometry_shader,GL_EXT_mesh_shader stage=geom,mesh,tese | Primitive type.
lines_adjacency,triangles_adjacency | none | global-in | 150 es320 ext=GL_EXT_geometry_shader stage=geom | Input primitive with adjacency.
triangles | none | global-in,global-out | 150 es320 ext=GL_EXT_geometry_shader,GL_EXT_tessellation_shader,GL_EXT_mesh_shader stage=geom,tese,mesh | Triangle primitives.
line_strip,triangle_strip | none | global-out | 150 es320 ext=GL_EXT_geometry_shader stage=geom | Geometry shader output strip type.
invocations | int | global-in | 400 es320 ext=GL_ARB_gpu_shader5,GL_EXT_geometry_shader stage=geom | Number of geometry shader instances.
max_vertices | int | global-out | 150 es320 ext=GL_EXT_geometry_shader,GL_EXT_mesh_shader stage=geom,mesh | Maximum number of vertices emitted.
max_primitives | int | global-out | - ext=GL_EXT_mesh_shader,GL_NV_mesh_shader stage=mesh | Maximum number of primitives emitted.
stream | int | out,block,global-out | 400 ext=GL_ARB_gpu_shader5 stage=geom | Transform feedback stream.
vertices | int | global-out | 400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tesc | Number of vertices in the output patch.
quads,isolines,equal_spacing,fractional_even_spacing,fractional_odd_spacing,cw,ccw,point_mode | none | global-in | 400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tese | Tessellation primitive generator mode.
buffer_reference | none | block | - ext=GL_EXT_buffer_reference | Declares a buffer reference (pointer) type.
buffer_reference_align | int | block | - ext=GL_EXT_buffer_reference | Alignment of referenced buffers.
shaderRecordEXT | none | block | - ext=GL_EXT_ray_tracing | Block read from the shader binding table.
blend_support_all_equations | none | global-out | - es320 ext=GL_KHR_blend_equation_advanced stage=frag | Declares support for every advanced blend equation.
triangle_strip_adjacency | none | global-out | - | Not a valid GLSL layout.
`;

const FORMATS: Record<'float' | 'int' | 'uint', { es: string[]; desktop: string[] }> = {
  float: {
    es: ['rgba32f', 'rgba16f', 'r32f', 'rgba8', 'rgba8_snorm'],
    desktop: ['rg32f', 'rg16f', 'r11f_g11f_b10f', 'r16f', 'rgba16', 'rgb10_a2', 'rg16', 'rg8', 'r16', 'r8', 'rgba16_snorm', 'rg16_snorm', 'rg8_snorm', 'r16_snorm', 'r8_snorm'],
  },
  int: { es: ['rgba32i', 'rgba16i', 'rgba8i', 'r32i'], desktop: ['rg32i', 'rg16i', 'rg8i', 'r16i', 'r8i'] },
  uint: { es: ['rgba32ui', 'rgba16ui', 'rgba8ui', 'r32ui'], desktop: ['rgb10_a2ui', 'rg32ui', 'rg16ui', 'rg8ui', 'r16ui', 'r8ui'] },
};

let index: Map<string, LayoutEntry> | null = null;

export function layoutEntries(): ReadonlyMap<string, LayoutEntry> {
  if (index) {
    return index;
  }
  index = new Map();
  for (const line of TABLE.split('\n')) {
    if (line === '') {
      continue;
    }
    const [ids, value, targets, availability, doc] = line.split(' | ');
    for (const name of ids.split(',')) {
      index.set(name, { name, value: value as LayoutEntry['value'], targets: targets.split(',') as LayoutTarget[], availability, doc });
    }
  }
  index.delete('triangle_strip_adjacency');
  for (const format of Object.keys(FORMATS) as Array<keyof typeof FORMATS>) {
    for (const [group, availability] of [
      ['es', '420 es310 ext=GL_ARB_shader_image_load_store'],
      ['desktop', '420 ext=GL_ARB_shader_image_load_store,GL_NV_image_formats'],
    ] as const) {
      for (const name of FORMATS[format][group]) {
        index.set(name, { name, value: 'none', targets: ['image'], availability, doc: `Image format qualifier for ${format === 'float' ? 'floating point / normalised' : format} images.`, format });
      }
    }
  }
  return index;
}
