// Reflection table rows, from `spirv-cross --reflect` JSON or from the built-in engine (worker method `reflect`).
export interface ReflectionRow {
  category: string;
  name: string;
  type: string;
  /** `set=0 binding=1`, `location=2`, `offset 16`, `default 4`… */
  layout: string;
}

interface CrossType {
  name: string;
  members?: CrossMember[];
}
interface CrossMember {
  name: string;
  type: string;
  offset?: number;
  array?: number[];
}
interface CrossResource {
  name: string;
  type: string;
  set?: number;
  binding?: number;
  location?: number;
  block_size?: number;
  array?: number[];
}
interface CrossJson {
  types?: Record<string, CrossType>;
  entryPoints?: { name: string; mode: string }[];
  specialization_constants?: { name: string; id: number; type: string; default_value?: number | boolean }[];
  [category: string]: unknown;
}

const CATEGORIES: readonly [string, string][] = [
  ['inputs', 'Input'],
  ['outputs', 'Output'],
  ['ubos', 'Uniform block'],
  ['push_constants', 'Push constants'],
  ['ssbos', 'Storage block'],
  ['textures', 'Sampled image'],
  ['separate_images', 'Texture'],
  ['separate_samplers', 'Sampler'],
  ['images', 'Storage image'],
  ['subpass_inputs', 'Subpass input'],
  ['acceleration_structures', 'Acceleration structure'],
  ['counters', 'Atomic counter'],
];

const arrayText = (array?: number[]): string => (array ?? []).map((n) => `[${n || ''}]`).join('');

export function rowsFromSpirvCross(json: string): ReflectionRow[] {
  const data = JSON.parse(json) as CrossJson;
  const rows: ReflectionRow[] = [];
  const types = data.types ?? {};
  const typeName = (t: string): string => types[t]?.name ?? t;
  for (const e of data.entryPoints ?? []) rows.push({ category: 'Entry point', name: e.name, type: e.mode, layout: '' });
  for (const [key, category] of CATEGORIES) {
    for (const r of (data[key] as CrossResource[] | undefined) ?? []) {
      const layout = [
        r.set !== undefined ? `set=${r.set}` : '',
        r.binding !== undefined ? `binding=${r.binding}` : '',
        r.location !== undefined ? `location=${r.location}` : '',
        r.block_size !== undefined ? `${r.block_size} bytes` : '',
      ];
      rows.push({ category, name: r.name, type: typeName(r.type) + arrayText(r.array), layout: layout.filter(Boolean).join(' ') });
      for (const m of types[r.type]?.members ?? []) {
        rows.push({ category, name: `${r.name}.${m.name}`, type: typeName(m.type) + arrayText(m.array), layout: m.offset === undefined ? '' : `offset ${m.offset}` });
      }
    }
  }
  for (const c of data.specialization_constants ?? []) {
    rows.push({ category: 'Specialization constant', name: c.name, type: c.type, layout: `constant_id=${c.id}${c.default_value === undefined ? '' : ` default ${c.default_value}`}` });
  }
  return rows;
}
