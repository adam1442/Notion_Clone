import {
  isFilterGroup,
  type Filter,
  type FilterGroup,
  type FilterOp,
  type Property,
  type PropType,
} from '../model/database';
import type { Page, PropValue } from '../model/types';
import { normalizeText } from './text';
import { dayOf, getCellValue, isEmptyValue, toDateSpan } from './values';

/** Nested at most two levels: the root group plus one level of sub-groups. */
export const MAX_FILTER_DEPTH = 2;

const TEXT_OPS: readonly FilterOp[] = [
  'contains',
  'notContains',
  'is',
  'isNot',
  'startsWith',
  'endsWith',
  'isEmpty',
  'isNotEmpty',
];
const NUMBER_OPS: readonly FilterOp[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'isEmpty',
  'isNotEmpty',
];
const CHOICE_OPS: readonly FilterOp[] = ['is', 'isNot', 'isEmpty', 'isNotEmpty'];
const MULTI_OPS: readonly FilterOp[] = ['contains', 'notContains', 'isEmpty', 'isNotEmpty'];
const DATE_OPS: readonly FilterOp[] = [
  'is',
  'before',
  'after',
  'onOrBefore',
  'onOrAfter',
  'isEmpty',
  'isNotEmpty',
];
const CHECKBOX_OPS: readonly FilterOp[] = ['is'];

/** The operator vocabulary depends on the property type. */
export function filterOpsFor(type: PropType): readonly FilterOp[] {
  switch (type) {
    case 'title':
    case 'text':
    case 'url':
      return TEXT_OPS;
    case 'number':
      return NUMBER_OPS;
    case 'select':
    case 'status':
      return CHOICE_OPS;
    case 'multiSelect':
    case 'relation':
      return MULTI_OPS;
    case 'rollup':
    case 'formula':
      return TEXT_OPS; // never reached with effective properties (core/computed maps them first)
    case 'date':
    case 'createdTime':
    case 'updatedTime':
      return DATE_OPS;
    case 'checkbox':
      return CHECKBOX_OPS;
  }
}

export function opNeedsValue(op: FilterOp): boolean {
  return op !== 'isEmpty' && op !== 'isNotEmpty';
}

export function defaultFilterFor(prop: Property): Filter {
  const op = filterOpsFor(prop.type)[0] ?? 'is';
  return prop.type === 'checkbox' ? { propId: prop.id, op, value: true } : { propId: prop.id, op };
}

export function filterDepth(group: FilterGroup): number {
  let deepest = 0;
  for (const item of group.items) {
    if (isFilterGroup(item)) deepest = Math.max(deepest, filterDepth(item));
  }
  return deepest + 1;
}

export function countFilters(group: FilterGroup): number {
  return group.items.reduce((n, item) => n + (isFilterGroup(item) ? countFilters(item) : 1), 0);
}

type Predicate = (page: Page) => boolean;
const ALWAYS: Predicate = () => true;

function compareNumber(op: FilterOp, cell: number, target: number): boolean {
  switch (op) {
    case 'eq':
      return cell === target;
    case 'neq':
      return cell !== target;
    case 'gt':
      return cell > target;
    case 'gte':
      return cell >= target;
    case 'lt':
      return cell < target;
    case 'lte':
      return cell <= target;
    default:
      return true;
  }
}

function compileFilter(filter: Filter, prop: Property): Predicate {
  const { op } = filter;
  if (!filterOpsFor(prop.type).includes(op)) return ALWAYS; // stale operator after a type change
  if (op === 'isEmpty') {
    return (page) => isEmptyValue(getCellValue(page, prop)) && prop.type !== 'checkbox';
  }
  if (op === 'isNotEmpty') {
    return (page) => !isEmptyValue(getCellValue(page, prop)) || prop.type === 'checkbox';
  }
  const target: PropValue = filter.value ?? null;

  switch (prop.type) {
    case 'title':
    case 'text':
    case 'url': {
      const needle = normalizeText(typeof target === 'string' ? target : '');
      return (page) => {
        const raw = getCellValue(page, prop);
        const hay = normalizeText(typeof raw === 'string' ? raw : '');
        switch (op) {
          case 'contains':
            return hay.includes(needle);
          case 'notContains':
            return !hay.includes(needle);
          case 'is':
            return hay === needle;
          case 'isNot':
            return hay !== needle;
          case 'startsWith':
            return hay.startsWith(needle);
          case 'endsWith':
            return hay.endsWith(needle);
          default:
            return true;
        }
      };
    }
    case 'number': {
      if (typeof target !== 'number' || !Number.isFinite(target)) return ALWAYS;
      return (page) => {
        const cell = getCellValue(page, prop);
        if (typeof cell !== 'number') return op === 'neq';
        return compareNumber(op, cell, target);
      };
    }
    case 'select':
    case 'status': {
      if (typeof target !== 'string') return ALWAYS;
      return (page) => {
        const equal = getCellValue(page, prop) === target;
        return op === 'is' ? equal : !equal;
      };
    }
    case 'rollup':
    case 'formula':
      return ALWAYS;
    case 'relation':
    case 'multiSelect': {
      if (typeof target !== 'string') return ALWAYS;
      return (page) => {
        const cell = getCellValue(page, prop);
        const has = Array.isArray(cell) && cell.includes(target);
        return op === 'contains' ? has : !has;
      };
    }
    case 'checkbox': {
      const want = target !== false;
      return (page) => (getCellValue(page, prop) === true) === want;
    }
    case 'date':
    case 'createdTime':
    case 'updatedTime': {
      const spanOfTarget = toDateSpan(target);
      if (!spanOfTarget) return ALWAYS;
      const day = dayOf(spanOfTarget.start);
      return (page) => {
        const span = toDateSpan(getCellValue(page, prop));
        if (!span) return false;
        const start = dayOf(span.start);
        const end = dayOf(span.end ?? span.start);
        switch (op) {
          case 'is':
            return start <= day && day <= end;
          case 'before':
            return start < day;
          case 'after':
            return end > day;
          case 'onOrBefore':
            return start <= day;
          case 'onOrAfter':
            return end >= day;
          default:
            return true;
        }
      };
    }
  }
}

/** Compiles a (nested) filter tree once; evaluating it per row is then allocation-free. */
export function compileFilterGroup(group: FilterGroup, properties: readonly Property[]): Predicate {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const build = (g: FilterGroup): Predicate | null => {
    const parts: Predicate[] = [];
    for (const item of g.items) {
      if (isFilterGroup(item)) {
        const nested = build(item);
        if (nested) parts.push(nested);
      } else {
        const prop = byId.get(item.propId);
        if (prop) parts.push(compileFilter(item, prop)); // filters on a deleted property are inert
      }
    }
    if (parts.length === 0) return null;
    if (g.mode === 'and') return (page) => parts.every((p) => p(page));
    return (page) => parts.some((p) => p(page));
  };
  return build(group) ?? ALWAYS;
}

/** Keeps the rows matching the filter tree, in their original order. */
export function applyFilter(
  rows: readonly Page[],
  group: FilterGroup,
  properties: readonly Property[],
): Page[] {
  const predicate = compileFilterGroup(group, properties);
  return rows.filter(predicate);
}
