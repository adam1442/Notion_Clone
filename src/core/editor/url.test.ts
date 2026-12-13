import { describe, expect, it } from 'vitest';
import { hostnameOf, normalizeUrl } from './url';

describe('normalizeUrl', () => {
  it('accepts http(s), mailto and tel as typed', () => {
    expect(normalizeUrl('https://a.io/x')).toBe('https://a.io/x');
    expect(normalizeUrl('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(normalizeUrl('tel:+989121234567')).toBe('tel:+989121234567');
  });

  it('adds https:// to bare domains, including IDN', () => {
    expect(normalizeUrl('example.com/path')).toBe('https://example.com/path');
    expect(normalizeUrl('دفتر.ایران')).toBe('https://دفتر.ایران');
  });

  it('rejects dangerous or non-link input', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('data:text/html,hi')).toBeNull();
    expect(normalizeUrl('not a link')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
    expect(normalizeUrl('word')).toBeNull();
  });
});

describe('hostnameOf', () => {
  it('strips www and survives garbage', () => {
    expect(hostnameOf('https://www.daftar.app/x')).toBe('daftar.app');
    expect(hostnameOf('nonsense')).toBe('nonsense');
  });
});
