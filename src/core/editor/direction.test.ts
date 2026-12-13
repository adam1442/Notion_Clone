import { describe, expect, it } from 'vitest';
import { detectDirection, resolveDirection } from './direction';

describe('detectDirection (first strong character)', () => {
  it('detects Persian, Arabic and Hebrew as rtl', () => {
    expect(detectDirection('سلام دنیا')).toBe('rtl');
    expect(detectDirection('مرحبا')).toBe('rtl');
    expect(detectDirection('שלום')).toBe('rtl');
  });

  it('detects Latin and other LTR scripts as ltr', () => {
    expect(detectDirection('Hello')).toBe('ltr');
    expect(detectDirection('Привет')).toBe('ltr');
  });

  it('uses the FIRST strong character in mixed text', () => {
    expect(detectDirection('Daftar یعنی دفتر')).toBe('ltr');
    expect(detectDirection('دفتر یعنی notebook')).toBe('rtl');
  });

  it('skips digits, punctuation, whitespace, emoji and ZWNJ (all weak/neutral)', () => {
    expect(detectDirection('123 - ۴۵۶ !? 😀 \u200c')).toBeNull();
    expect(detectDirection('۱۲۳ سلام')).toBe('rtl');
    expect(detectDirection('123 hello')).toBe('ltr');
    expect(detectDirection('(سلام)')).toBe('rtl');
  });

  it('returns null for empty text and falls back via resolveDirection', () => {
    expect(detectDirection('')).toBeNull();
    expect(resolveDirection('', 'rtl')).toBe('rtl');
    expect(resolveDirection('abc', 'rtl')).toBe('ltr');
  });
});
