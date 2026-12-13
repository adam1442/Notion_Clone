import { isReadOnlyType, type Property } from '../model/database';
import type { PropValue } from '../model/types';
import { normalizeUrl } from '../editor/url';
import { isIsoDate } from './values';

export type ValidationResult =
  { valid: true } | { valid: false; reason: 'readonly' | 'type' | 'option' | 'format' | 'range' };

const OK: ValidationResult = { valid: true };
const bad = (reason: 'readonly' | 'type' | 'option' | 'format' | 'range'): ValidationResult => ({
  valid: false,
  reason,
});

/**
 * Checks that `value` is storable in a property of this type. `null` (empty) is valid for every
 * writable type. Used by cell editors, paste, import and type coercion so malformed data can
 * never reach IndexedDB.
 */
export function validatePropValue(prop: Property, value: PropValue): ValidationResult {
  if (isReadOnlyType(prop.type)) return bad('readonly');
  if (value === null) return prop.type === 'title' ? bad('type') : OK;
  const optionIds = new Set((prop.options ?? []).map((o) => o.id));
  switch (prop.type) {
    case 'title':
    case 'text':
      return typeof value === 'string' ? OK : bad('type');
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? OK : bad('type');
    case 'checkbox':
      return typeof value === 'boolean' ? OK : bad('type');
    case 'relation':
      if (!Array.isArray(value) || !value.every((id) => typeof id === 'string')) return bad('type');
      return new Set(value).size === value.length ? OK : bad('format');
    case 'url':
      if (typeof value !== 'string') return bad('type');
      return value === '' || normalizeUrl(value) !== null ? OK : bad('format');
    case 'select':
    case 'status':
      if (typeof value !== 'string') return bad('type');
      return optionIds.has(value) ? OK : bad('option');
    case 'multiSelect':
      if (!Array.isArray(value)) return bad('type');
      if (new Set(value).size !== value.length) return bad('format');
      return value.every((id) => optionIds.has(id)) ? OK : bad('option');
    case 'date': {
      if (typeof value === 'string') return isIsoDate(value) ? OK : bad('format');
      if (typeof value !== 'object' || Array.isArray(value)) return bad('type');
      if (!isIsoDate(value.start) || (value.end !== undefined && !isIsoDate(value.end))) {
        return bad('format');
      }
      return value.end !== undefined && value.end < value.start ? bad('range') : OK;
    }
    default:
      return bad('type');
  }
}
