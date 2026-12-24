import { describe, expect, it } from 'vitest';
import { compare, isValidRange, isValidVersion, maxVersion, parseVersion, satisfies } from '../semver';

describe('semver: versions', () => {
  it.each(['0.0.0', '1.2.3', '10.20.30', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-0.3.7', '1.0.0+build.5', '1.0.0-rc.1+meta'])('accepts %s', (v) => {
    expect(isValidVersion(v)).toBe(true);
  });
  it.each(['', '1', '1.2', '01.2.3', '1.02.3', '1.2.03', 'v1.2.3', '1.2.3.4', '1.2.3-', '1.2.3-01', 'a.b.c', '1.2.3 ', ' 1.2.3'])('rejects %j', (v) => {
    expect(isValidVersion(v)).toBe(false);
  });
  it('parses the prerelease', () => {
    expect(parseVersion('1.2.3-beta.2')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: ['beta', 2] });
  });
  it.each([
    ['1.0.0', '2.0.0', -1], ['2.0.0', '1.9.9', 1], ['1.2.3', '1.2.3', 0], ['1.0.0-alpha', '1.0.0', -1], ['1.0.0-alpha', '1.0.0-alpha.1', -1],
    ['1.0.0-alpha.1', '1.0.0-alpha.beta', -1], ['1.0.0-beta.2', '1.0.0-beta.11', -1], ['1.0.0-rc.1', '1.0.0-beta.9', 1], ['1.0.0+a', '1.0.0+b', 0],
  ] as const)('compare(%s, %s) = %i', (a, b, expected) => {
    expect(Math.sign(compare(a, b))).toBe(expected);
  });
  it('compare throws on garbage', () => expect(() => compare('x', '1.0.0')).toThrow(/Invalid version/));
  it('maxVersion ignores invalid entries', () => {
    expect(maxVersion(['1.0.0', 'bad', '1.10.0', '1.9.0'])).toBe('1.10.0');
    expect(maxVersion([])).toBeNull();
  });
});

describe('semver: ranges', () => {
  it.each([
    ['1.2.3', '1.2.3', true], ['1.2.3', '=1.2.3', true], ['1.2.4', '1.2.3', false],
    ['1.2.9', '^1.2.3', true], ['1.9.0', '^1.2.3', true], ['2.0.0', '^1.2.3', false], ['1.2.2', '^1.2.3', false],
    ['0.2.5', '^0.2.3', true], ['0.3.0', '^0.2.3', false], ['0.0.3', '^0.0.3', true], ['0.0.4', '^0.0.3', false],
    ['0.0.20', '^0.0.20', true], ['0.0.21', '^0.0.20', false],
    ['1.2.9', '~1.2.3', true], ['1.3.0', '~1.2.3', false], ['1.9.0', '~1', true], ['2.0.0', '~1', false],
    ['1.5.0', '>=1.2.0', true], ['1.1.0', '>=1.2.0', false], ['1.2.0', '>1.2.0', false], ['1.2.1', '>1.2.0', true],
    ['1.2.0', '<=1.2.0', true], ['1.2.1', '<=1.2.0', false], ['1.1.9', '<1.2.0', true],
    ['1.5.0', '>=1.2.0 <2.0.0', true], ['2.0.0', '>=1.2.0 <2.0.0', false], ['1.5.0', '>= 1.2.0 < 2.0.0', true],
    ['3.0.0', '^1.0.0 || ^3.0.0', true], ['2.0.0', '^1.0.0 || ^3.0.0', false],
    ['1.4.2', '1.x', true], ['2.0.0', '1.x', false], ['1.2.9', '1.2.*', true], ['1.3.0', '1.2.*', false], ['9.9.9', '*', true], ['9.9.9', '', true],
    ['1.5.0', '1.2.0 - 2.0.0', true], ['2.0.1', '1.2.0 - 2.0.0', false], ['1.9.9', '1.2 - 1.9', true],
    ['1.0.0-beta.1', '^1.0.0-beta.0', true], ['1.1.0-beta.1', '^1.0.0', false], ['1.0.0-beta.1', '^1.0.0', false], ['1.0.0-beta.1', '>=1.0.0-alpha', true],
  ] as const)('%s satisfies %j → %s', (v, range, expected) => {
    expect(satisfies(v, range)).toBe(expected);
  });
  it.each(['^', 'abc', '>=', '1.x.3', '~~1', '^1.2.3.4', '>>1.0.0'])('rejects range %j', (r) => {
    expect(isValidRange(r)).toBe(false);
    expect(satisfies('1.0.0', r)).toBe(false);
  });
  it('rejects absurdly long ranges', () => expect(isValidRange('1.0.0 || '.repeat(40))).toBe(false));
  it('an invalid version never satisfies', () => expect(satisfies('nope', '*')).toBe(false));
});
