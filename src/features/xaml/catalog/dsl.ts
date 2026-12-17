import type { CatalogType, PropDef, TypeKind } from './schema';

/**
 * Compact authoring format for the built-in catalog (one line per type / member group), compiled once at load time.
 *
 *   Name : Base kind [abs] [ext] [strict] [cp=Prop] [cs=single|multiple|text] [pos=A,B] -- one-sentence doc
 *   .Prop:type  .Other:type=a|b|c  -- doc (the doc applies to every token on the line)
 *   ^Attached:type                  -- attached property owned by the current type
 *   !Event:ArgsType                 -- event with its handler argument type
 *
 * `Base` is `-` for none. A prop type that names a catalog enum becomes an enum prop; `T[]` is a collection of T.
 * `kind` is one of the TypeKind words (default `other`).
 */
const KINDS = new Set<string>(['element', 'panel', 'control', 'shape', 'brush', 'transform', 'animation', 'template', 'resource', 'ext', 'enum', 'other']);

const KIND_OF_TYPE: Record<string, PropDef['kind']> = {
  bool: 'bool', 'bool?': 'bool', double: 'double', int: 'int', string: 'string', Brush: 'brush', Thickness: 'thickness', GridLength: 'gridlength',
  Color: 'color', FontFamily: 'font', Uri: 'uri', ImageSource: 'uri',
};

function propOf(spec: string, attached: boolean, doc: string | undefined, enums: ReadonlySet<string>): [string, PropDef] {
  const colon = spec.indexOf(':');
  const name = colon < 0 ? spec : spec.slice(0, colon);
  let type = colon < 0 ? 'string' : spec.slice(colon + 1);
  let values: string[] | undefined;
  const eq = type.indexOf('=');
  if (eq >= 0) {
    values = type.slice(eq + 1).split('|');
    type = type.slice(0, eq);
  }
  const def: PropDef = { type };
  if (attached) def.attached = true;
  if (doc) def.doc = doc;
  if (values) def.values = values;
  const bare = type.replace(/\?$/, '');
  if (enums.has(bare)) def.enum = bare;
  const kind = KIND_OF_TYPE[type];
  if (kind) def.kind = kind;
  return [name, def];
}

export function compileDsl(src: string, ns: string, enums: ReadonlySet<string>): CatalogType[] {
  const out: CatalogType[] = [];
  let cur: CatalogType | null = null;
  for (const rawLine of src.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const di = line.indexOf(' -- ');
    const doc = di >= 0 ? line.slice(di + 4).trim() : undefined;
    const body = di >= 0 ? line.slice(0, di).trim() : line;
    const lead = body[0];
    if (lead === '.' || lead === '^' || lead === '!') {
      if (!cur) continue;
      for (const raw of body.slice(1).trim().split(/\s+/)) {
        const tok = raw.replace(/^[.^!]/, '');
        if (!tok) continue;
        if (lead === '!') {
          const c = tok.indexOf(':');
          (cur.events ??= {})[c < 0 ? tok : tok.slice(0, c)] = { args: c < 0 ? 'RoutedEventArgs' : tok.slice(c + 1), ...(doc ? { doc } : {}) };
        } else {
          const [n, d] = propOf(tok, lead === '^', doc, enums);
          (cur.props ??= {})[n] = d;
        }
      }
      continue;
    }
    const toks = body.split(/\s+/);
    if (toks[1] !== ':') continue;
    const t: CatalogType = { name: toks[0], ns, kind: 'other' };
    if (toks[2] && toks[2] !== '-') t.base = toks[2];
    for (const f of toks.slice(3)) {
      if (f === 'ext') {
        t.isMarkupExtension = true;
        t.kind = 'ext';
      } else if (KINDS.has(f)) t.kind = f as TypeKind;
      else if (f === 'abs') t.isAbstract = true;
      else if (f === 'strict') t.strict = true;
      else if (f.startsWith('cp=')) t.contentProperty = f.slice(3);
      else if (f.startsWith('cs=')) t.contentKind = f.slice(3) as CatalogType['contentKind'];
      else if (f.startsWith('pos=')) t.positional = f.slice(4).split(',');
    }
    if (doc) t.doc = doc;
    out.push(t);
    cur = t;
  }
  return out;
}
