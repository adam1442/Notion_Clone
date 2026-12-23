import type { AttachedFor, CatalogType, PropDef, TypeKind, WpfVersion } from './schema';

/**
 * Compact authoring format for the built-in catalog (one line per type / member group), compiled once at load time.
 *
 *   Name : Base kind [abs] [ext] [strict] [cp=Prop] [cs=single|multiple|text] [pos=A,B] [since=net9.0] -- one-sentence doc
 *   +Name                           -- EXTEND an already compiled type (existing members are never overwritten)
 *   .Prop:type  .Other:type=a|b|c  -- doc (the doc applies to every token on the line)
 *   ^Attached:type                  -- attached property owned by the current type
 *   !Event:ArgsType                 -- event with its handler argument type
 *   @common A B C                   -- attribute names offered first for this type (and its subtypes)
 *   @since net9.0 [Prop …]          -- first WPF version (no Prop: the whole type)
 *   @for [target=T] [children=A,B] [descendants] [types=A,B] [rel=A,B] Attached …   -- attached-property applicability
 *   @rodp IsMouseOver:bool …        -- read-only dependency properties (Trigger/Condition `Property`, never attributes)
 *   @readonly Prop …               -- marks existing props as read-only DPs (attached: AlternationIndex)
 *   @kind gridLengthList Prop …     -- value kind of existing props; @shorthand net10.0 Prop … (string form of a collection)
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

const list = (v: string): string[] => v.split(',').filter(Boolean);

function applyMeta(cur: CatalogType, cmd: string, args: string[], enums: ReadonlySet<string>, doc: string | undefined): void {
  const props = (cur.props ??= {});
  switch (cmd) {
    case 'common':
      cur.common = args;
      break;
    case 'since': {
      const [v, ...names] = args;
      if (!names.length) cur.since = v as WpfVersion;
      for (const n of names) if (props[n]) props[n].since = v as WpfVersion;
      break;
    }
    case 'shorthand': {
      const [v, ...names] = args;
      for (const n of names) if (props[n]) props[n].shorthandSince = v as WpfVersion;
      break;
    }
    case 'kind': {
      const [k, ...names] = args;
      for (const n of names) if (props[n]) props[n].kind = k as PropDef['kind'];
      break;
    }
    case 'rodp':
      for (const tok of args) {
        const [n, d] = propOf(tok, false, doc ?? 'Read-only dependency property.', enums);
        if (!props[n]) props[n] = { ...d, isDP: true, readOnlyDP: true };
      }
      break;
    case 'readonly':
      for (const n of args) if (props[n]) { props[n].readOnlyDP = true; props[n].isDP = true; }
      break;
    case 'dp':
      for (const n of args) if (props[n]) props[n].isDP = true;
      break;
    case 'for': {
      const af: AttachedFor = {};
      let target: string | undefined;
      const names: string[] = [];
      for (const a of args) {
        if (a.startsWith('target=')) target = a.slice(7);
        else if (a.startsWith('children=')) af.children = list(a.slice(9));
        else if (a === 'descendants') af.descendants = true;
        else if (a.startsWith('types=')) af.types = list(a.slice(6));
        else if (a.startsWith('rel=')) af.relevant = list(a.slice(4));
        else if (a.startsWith('when=')) af.whenAttribute = a.slice(5);
        else names.push(a);
      }
      for (const n of names) {
        const p = props[n];
        if (!p?.attached) continue;
        if (Object.keys(af).length) p.attachedFor = { ...af };
        if (target) p.target = target;
      }
      break;
    }
    default:
      break;
  }
}

/**
 * `existing` maps names of already compiled types (earlier DSL sources of the same build) so `+Name` blocks can extend them.
 * The map is updated with every new type.
 */
export function compileDsl(src: string, ns: string, enums: ReadonlySet<string>, existing: Map<string, CatalogType> = new Map()): CatalogType[] {
  const out: CatalogType[] = [];
  let cur: CatalogType | null = null;
  let extending = false;
  for (const rawLine of src.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const di = line.indexOf(' -- ');
    const doc = di >= 0 ? line.slice(di + 4).trim() : undefined;
    const body = di >= 0 ? line.slice(0, di).trim() : line;
    const lead = body[0];
    if (lead === '+') {
      cur = existing.get(body.slice(1).trim().split(/\s+/)[0]) ?? null;
      extending = true;
      continue;
    }
    if (lead === '@') {
      if (!cur) continue;
      const [cmd, ...args] = body.slice(1).trim().split(/\s+/);
      applyMeta(cur, cmd, args, enums, doc);
      continue;
    }
    if (lead === '.' || lead === '^' || lead === '!') {
      if (!cur) continue;
      for (const raw of body.slice(1).trim().split(/\s+/)) {
        const tok = raw.replace(/^[.^!]/, '');
        if (!tok) continue;
        if (lead === '!') {
          const c = tok.indexOf(':');
          const name = c < 0 ? tok : tok.slice(0, c);
          const events = (cur.events ??= {});
          if (extending && events[name]) continue;
          events[name] = { args: c < 0 ? 'RoutedEventArgs' : tok.slice(c + 1), ...(doc ? { doc } : {}) };
        } else {
          const [n, d] = propOf(tok, lead === '^', doc, enums);
          const props = (cur.props ??= {});
          if (extending && props[n]) continue;
          props[n] = d;
        }
      }
      continue;
    }
    const toks = body.split(/\s+/);
    if (toks[1] !== ':') continue;
    extending = false;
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
      else if (f.startsWith('since=')) t.since = f.slice(6) as WpfVersion;
    }
    if (doc) t.doc = doc;
    out.push(t);
    existing.set(t.name, t);
    cur = t;
  }
  return out;
}
