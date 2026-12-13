import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore, normalizeSearch } from './fuzzy';

describe('normalizeSearch', () => {
  it('unifies Arabic/Persian letter variants, digits, ZWNJ and diacritics', () => {
    expect(normalizeSearch('كتاب')).toBe(normalizeSearch('کتاب'));
    expect(normalizeSearch('علي')).toBe(normalizeSearch('علی'));
    expect(normalizeSearch('می‌خواهم')).toBe(normalizeSearch('میخواهم'));
    expect(normalizeSearch('عنوان ۱')).toBe('عنوان 1');
    expect(normalizeSearch('عنوان ١')).toBe('عنوان 1');
    expect(normalizeSearch('آب')).toBe(normalizeSearch('اب'));
    expect(normalizeSearch('Heading')).toBe('heading');
  });
});

describe('fuzzyScore', () => {
  it('ranks exact > prefix > word prefix > substring > subsequence > none', () => {
    const scores = [
      fuzzyScore('head', 'head'),
      fuzzyScore('head', 'heading'),
      fuzzyScore('head', 'big heading'),
      fuzzyScore('ead', 'heading'),
      fuzzyScore('hdg', 'heading'),
      fuzzyScore('xyz', 'heading'),
    ];
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(scores[5]).toBe(0);
    expect(scores[4]).toBeGreaterThan(0);
  });

  it('treats an empty query as a match for everything', () => {
    expect(fuzzyScore('', 'anything')).toBeGreaterThan(0);
  });
});

describe('fuzzyFilter', () => {
  const items = ['Heading 1', 'Bulleted list', 'To-do list'];
  const fields = (s: string) => [{ text: s, weight: 1 }];

  it('filters and orders by relevance, keeps order for an empty query', () => {
    expect(fuzzyFilter(items, '', fields)).toEqual(items);
    expect(fuzzyFilter(items, 'list', fields)).toEqual(['Bulleted list', 'To-do list']);
    expect(fuzzyFilter(items, 'zzz', fields)).toEqual([]);
  });
});
