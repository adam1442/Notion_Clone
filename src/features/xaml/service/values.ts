import type { Catalog } from '../catalog/catalog';
import type { PropDef } from '../catalog/schema';
import { COLOR_NAMES } from '../catalog/data/enums';

const NUM = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const DOUBLE_RE = new RegExp(`^${NUM}(?:px|in|cm|pt)?$`);
const THICKNESS_RE = new RegExp(`^${NUM}(?:px|in|cm|pt)?(?:\\s*[,\\s]\\s*${NUM}(?:px|in|cm|pt)?){0,3}$`);
const GRIDLEN_RE = new RegExp(`^(?:auto|\\*|(?:${NUM})\\*?(?:px|in|cm|pt)?)$`, 'i');
const NUMS = (min: number, max: number): RegExp => new RegExp(`^${NUM}(?:\\s*[,\\s]\\s*${NUM}){${min - 1},${max - 1}}$`);
const CORNER_RE = NUMS(1, 4);
const POINT_RE = NUMS(2, 2);
const RECT_RE = new RegExp(`^(?:Empty|${NUMS(4, 4).source.slice(1, -1)})$`, 'i');
const SIZE_RE = new RegExp(`^(?:Empty|${NUMS(2, 2).source.slice(1, -1)})$`, 'i');
/** `[d.]hh:mm:ss[.fffffff]`, `Automatic`, `Forever`, `Uniform`, `Paced`, `10%`, or a plain number of days/ticks (TimeSpan / Duration / KeyTime). */
const DURATION_RE = /^(?:Automatic|Forever|Uniform|Paced|[+-]?\d+(?:\.\d+)?%|[+-]?(?:\d+\.)?\d{1,2}:\d{1,2}(?::\d{1,2}(?:\.\d{1,7})?)?|[+-]?\d+(?:\.\d+)?)$/i;
/** Path mini-language: figure commands + numbers only (F0/F1 fill rule, M L H V C Q S T A Z, relative lowercase). */
const GEOMETRY_RE = /^[\s,.\deE+\-MmLlHhVvCcQqSsTtAaZzFf]*$/;
const INT_RE = /^[+-]?\d+$/;
const COLOR_RE = /^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|sc#.+)$/;
const LOOSE_ENUMS = new Set(['Key', 'ModifierKeys', 'MouseAction', 'FontWeight', 'FontStretch']);
const COLOR_SET = new Set(COLOR_NAMES.map((c) => c.toLowerCase()));

/**
 * Validates a literal (non-markup) value for a typed property. Returns an error message or null.
 * Conservative: unknown kinds, markup extensions and anything uncertain are accepted.
 */
export function validateValue(cat: Catalog, def: PropDef, value: string): string | null {
  const v = value.trim();
  if (v === '' || v.startsWith('{')) return null;
  if (def.enum) {
    // enums whose converters accept more spellings than we list (aliases, 'Ctrl', numeric weights): never validated
    if (LOOSE_ENUMS.has(def.enum)) return null;
    const members = cat.enumMembers(def.enum);
    // numeric values are accepted by WPF's enum converter
    if (!members || v.includes(',') || v.includes('|') || INT_RE.test(v)) return null;
    if (!members.some((m) => m.toLowerCase() === v.toLowerCase())) return `'${v}' is not a valid ${def.enum} value. Expected one of: ${members.slice(0, 8).join(', ')}${members.length > 8 ? ', …' : ''}.`;
    return null;
  }
  switch (def.kind) {
    case 'bool':
      if (/^(true|false)$/i.test(v)) return null;
      return def.type.endsWith('?') && v === '' ? null : `'${v}' is not a valid Boolean value. Use True or False.`;
    case 'double':
      if (DOUBLE_RE.test(v) || /^(auto|nan|[+-]?infinity)$/i.test(v)) return null;
      return `'${v}' is not a valid number.`;
    case 'int':
      return INT_RE.test(v) ? null : `'${v}' is not a valid integer.`;
    case 'thickness':
      return THICKNESS_RE.test(v) ? null : `'${v}' is not a valid Thickness. Use 1, 2 or 4 numbers, e.g. 5 or 10,5 or 1,2,3,4.`;
    case 'gridlength':
      return GRIDLEN_RE.test(v) ? null : `'${v}' is not a valid GridLength. Use Auto, *, 2* or a number.`;
    case 'cornerRadius':
      return CORNER_RE.test(v) ? null : `'${v}' is not a valid CornerRadius. Use 1 or 4 numbers, e.g. 4 or 4,4,0,0.`;
    case 'point':
      return POINT_RE.test(v) ? null : `'${v}' is not a valid Point. Use two numbers, e.g. 10,20.`;
    case 'size':
      return SIZE_RE.test(v) ? null : `'${v}' is not a valid Size. Use two numbers, e.g. 100,50.`;
    case 'rect':
      return RECT_RE.test(v) ? null : `'${v}' is not a valid Rect. Use four numbers: x,y,width,height.`;
    case 'duration':
      return DURATION_RE.test(v) ? null : `'${v}' is not a valid duration. Use hh:mm:ss, d.hh:mm:ss.fff, Automatic or Forever.`;
    case 'geometry':
      return GEOMETRY_RE.test(v) ? null : `'${v}' is not a valid path geometry (mini-language: M 0,0 L 10,10 Z).`;
    case 'color':
      if (COLOR_RE.test(v) || COLOR_SET.has(v.toLowerCase())) return null;
      return `'${v}' is not a valid color. Use a name, #RRGGBB or #AARRGGBB.`;
    default:
      return null;
  }
}

export interface ValueHint {
  label: string;
  detail?: string;
  insert?: string;
  snippet?: boolean;
}

/** Suggestions for typed literals that have no member list (thickness, gridlength, …). */
export function hintValues(def: PropDef): ValueHint[] {
  switch (def.kind) {
    case 'thickness':
      return [
        { label: '0', detail: 'all sides' }, { label: '5', detail: 'all sides' }, { label: '10', detail: 'all sides' },
        { label: '10,5', detail: 'horizontal, vertical' }, { label: '5,0,5,0', detail: 'left, top, right, bottom' }, { label: '0,0,0,0', detail: 'left, top, right, bottom' },
      ];
    case 'gridlength':
      return [{ label: 'Auto', detail: 'size to content' }, { label: '*', detail: 'fill (star)' }, { label: '2*', detail: 'weighted star' }, { label: '100', detail: 'pixels' }];
    case 'bool':
      return [{ label: 'True' }, { label: 'False' }];
    case 'double':
      return def.type === 'double' && /Width|Height/.test(def.doc ?? '') ? [{ label: 'Auto' }] : [];
    default:
      return [];
  }
}
