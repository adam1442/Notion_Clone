import type { Catalog } from '../catalog/catalog';
import type { PropDef } from '../catalog/schema';
import { COLOR_NAMES } from '../catalog/data/enums';

const NUM = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const DOUBLE_RE = new RegExp(`^${NUM}(?:px|in|cm|pt)?$`);
const THICKNESS_RE = new RegExp(`^${NUM}(?:px|in|cm|pt)?(?:\\s*[,\\s]\\s*${NUM}(?:px|in|cm|pt)?){0,3}$`);
const GRIDLEN_RE = new RegExp(`^(?:auto|\\*|(?:${NUM})\\*?(?:px|in|cm|pt)?)$`, 'i');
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
    if (!members || v.includes(',') || v.includes('|')) return null;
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
