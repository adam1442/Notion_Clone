import { describe, expect, it } from 'vitest';
import { countGroups, filterAndSort, parseQuery, queryChips, serializeQuery, tokenize, toggleFlagInQuery } from '../query';
import { makeRecord } from './helpers';

const ctx = { updates: new Set<string>(['acme.lint']), showBuiltin: true };

const plugins = [
  makeRecord({ manifest: { id: 'acme.hello', displayName: 'Hello World', publisher: 'Acme Inc', categories: ['Productivity'], keywords: ['greeting'] }, installedAt: 300, activationMs: 5 }),
  makeRecord({ manifest: { id: 'acme.lint', displayName: 'Linter', publisher: 'Acme Inc', categories: ['Linters'] }, enabled: false, status: 'disabled', installedAt: 100 }),
  makeRecord({ manifest: { id: 'zed.glsl', displayName: 'GLSL', publisher: 'Zed', categories: ['Languages'], description: 'Shaders: سایه‌زن' }, status: 'error', lastError: 'boom', installedAt: 200, activationMs: 40 }),
  makeRecord({ manifest: { id: 'kekenik.core', displayName: 'Core', kind: 'builtin', core: true, publisher: 'kekenik' } }),
];

const ids = (list: readonly { id: string }[]): string[] => list.map((p) => p.id);

describe('parseQuery', () => {
  it('splits free text, flags, filters and sort', () => {
    const q = parseQuery('shader @enabled @Category:Languages @publisher:"Acme Inc" @sort:recent "two words"');
    expect(q).toEqual({ terms: ['shader', 'two words'], flags: ['enabled'], categories: ['languages'], publishers: ['acme inc'], sort: 'recent' });
  });

  it('treats unknown @tokens as plain text and ignores bad sort keys', () => {
    expect(parseQuery('@nonsense @sort:random')).toMatchObject({ terms: ['@nonsense', '@sort:random'], sort: null });
  });

  it('deduplicates flags and tolerates empty input', () => {
    expect(parseQuery('@enabled @enabled').flags).toEqual(['enabled']);
    expect(parseQuery('   ')).toEqual({ terms: [], flags: [], categories: [], publishers: [], sort: null });
  });

  it('round-trips through serializeQuery', () => {
    const text = '@enabled @category:linters @publisher:"acme inc" @sort:name shader "two words"';
    expect(parseQuery(serializeQuery(parseQuery(text)))).toEqual(parseQuery(text));
  });

  it('keeps an unterminated quote together', () => {
    expect(tokenize('a "b c')).toEqual(['a', '"b c']);
  });
});

describe('chips', () => {
  it('mirror the structured part and remove themselves', () => {
    const chips = queryChips('@enabled @category:linters hello');
    expect(chips.map((c) => c.label)).toEqual(['@enabled', 'category: linters']);
    expect(chips[0].remove()).toBe('@category:linters hello');
    expect(chips[1].remove()).toBe('@enabled hello');
  });

  it('toggles flags; enabled and disabled exclude each other', () => {
    expect(toggleFlagInQuery('hello', 'enabled')).toBe('@enabled hello');
    expect(toggleFlagInQuery('@enabled hello', 'enabled')).toBe('hello');
    expect(toggleFlagInQuery('@enabled', 'disabled')).toBe('@disabled');
  });
});

describe('filterAndSort', () => {
  it('filters by flags', () => {
    expect(ids(filterAndSort(plugins, '@enabled', ctx))).toEqual(['kekenik.core', 'zed.glsl', 'acme.hello']);
    expect(ids(filterAndSort(plugins, '@disabled', ctx))).toEqual(['acme.lint']);
    expect(ids(filterAndSort(plugins, '@builtin', ctx))).toEqual(['kekenik.core']);
    expect(ids(filterAndSort(plugins, '@installed', ctx)).sort()).toEqual(['acme.hello', 'acme.lint', 'zed.glsl']);
    expect(ids(filterAndSort(plugins, '@error', ctx))).toEqual(['zed.glsl']);
    expect(ids(filterAndSort(plugins, '@update', ctx))).toEqual(['acme.lint']);
  });

  it('hides built-ins unless asked for', () => {
    const hidden = { ...ctx, showBuiltin: false };
    expect(ids(filterAndSort(plugins, '', hidden))).not.toContain('kekenik.core');
    expect(ids(filterAndSort(plugins, '@builtin', hidden))).toEqual(['kekenik.core']);
  });

  it('matches free text across name, id, publisher, description, keywords and Unicode', () => {
    expect(ids(filterAndSort(plugins, 'greeting', ctx))).toEqual(['acme.hello']);
    expect(ids(filterAndSort(plugins, 'zed', ctx))).toEqual(['zed.glsl']);
    expect(ids(filterAndSort(plugins, 'سایه‌زن', ctx))).toEqual(['zed.glsl']);
    expect(ids(filterAndSort(plugins, 'hello nothing', ctx))).toEqual([]);
  });

  it('combines category (OR) and publisher filters', () => {
    expect(ids(filterAndSort(plugins, '@category:linters @category:languages', ctx)).sort()).toEqual(['acme.lint', 'zed.glsl']);
    expect(ids(filterAndSort(plugins, '@publisher:acme @category:linters', ctx))).toEqual(['acme.lint']);
  });

  it('sorts by name, recent install and activation time', () => {
    // display names: Core, GLSL, Hello World, Linter
    expect(ids(filterAndSort(plugins, '@sort:name', ctx))).toEqual(['kekenik.core', 'zed.glsl', 'acme.hello', 'acme.lint']);
    expect(ids(filterAndSort(plugins, '@installed @sort:recent', ctx))).toEqual(['acme.hello', 'zed.glsl', 'acme.lint']);
    expect(ids(filterAndSort(plugins, '@installed @sort:activation', ctx))).toEqual(['zed.glsl', 'acme.hello', 'acme.lint']);
  });
});

describe('countGroups', () => {
  it('counts every group', () => {
    expect(countGroups(plugins, ctx.updates)).toEqual({ all: 4, enabled: 3, disabled: 1, builtin: 1, error: 1, update: 1 });
  });
});
