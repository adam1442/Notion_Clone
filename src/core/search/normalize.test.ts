import { describe, expect, it } from 'vitest';
import { matchesAnyTerm, normalizeText, tokenize } from './normalize';

describe('normalizeText', () => {
  it('unifies Arabic and Persian yeh and kaf', () => {
    expect(normalizeText('علي')).toBe(normalizeText('علی'));
    expect(normalizeText('ى')).toBe('ی');
    expect(normalizeText('كتاب')).toBe('کتاب');
    expect(normalizeText('ڪتاب')).toBe('کتاب');
    expect(normalizeText('ئ')).toBe('ی');
  });

  it('strips harakat and other combining marks', () => {
    expect(normalizeText('مُحَمَّد')).toBe('محمد');
    expect(normalizeText('كِتَابٌ')).toBe('کتاب');
    expect(normalizeText('\u0627\u0670')).toBe('ا'); // dagger alef
  });

  it('removes tatweel, ZWNJ, ZWJ and bidi marks', () => {
    expect(normalizeText('سلاـــم')).toBe('سلام');
    expect(normalizeText('می\u200Cروم')).toBe('میروم');
    expect(normalizeText('a\u200Db')).toBe('ab');
    expect(normalizeText('\u200Fسلام\u200E')).toBe('سلام');
    expect(normalizeText('\u2067x\u2069')).toBe('x');
  });

  it('maps alef and heh variants', () => {
    expect(normalizeText('آب')).toBe('اب');
    expect(normalizeText('أحمد')).toBe('احمد');
    expect(normalizeText('إسلام')).toBe('اسلام');
    expect(normalizeText('ٱ')).toBe('ا');
    expect(normalizeText('مدرسة')).toBe('مدرسه');
    expect(normalizeText('خانۀ')).toBe('خانه');
  });

  it('converts Persian and Arabic-Indic digits to Latin', () => {
    expect(normalizeText('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(normalizeText('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
    expect(normalizeText('سال ۱۴۰۳')).toBe('سال 1403');
  });

  it('lower-cases and de-accents Latin text', () => {
    expect(normalizeText('Café RÉSUMÉ')).toBe('cafe resume');
    expect(normalizeText('DAFTAR')).toBe('daftar');
  });

  it('expands presentation forms (NFKD)', () => {
    expect(normalizeText('\uFEFB')).toBe('لا');
  });

  it('is idempotent and total', () => {
    for (const sample of ['', ' ', 'علي ۱۲ ـ', 'مُحَمَّد', 'Café', '🙂 emoji']) {
      expect(normalizeText(normalizeText(sample))).toBe(normalizeText(sample));
    }
    expect(normalizeText('')).toBe('');
  });

  it('keeps emoji and symbols untouched', () => {
    expect(normalizeText('🙂')).toBe('🙂');
  });
});

describe('tokenize', () => {
  it('splits on whitespace and Persian/Latin punctuation', () => {
    expect(tokenize('سلام، دنیا؛ چطوری؟')).toEqual(['سلام', 'دنیا', 'چطوری']);
    expect(tokenize('Hello, world! (test)')).toEqual(['hello', 'world', 'test']);
  });

  it('normalises while tokenising', () => {
    expect(tokenize('كتاب‌هاي ۱۲')).toEqual(['کتابهای', '12']);
  });

  it('returns nothing for punctuation-only input', () => {
    expect(tokenize(' ،؛؟ !!! ')).toEqual([]);
  });
});

describe('matchesAnyTerm', () => {
  it('matches across spellings', () => {
    expect(matchesAnyTerm('علي', ['علی'])).toBe(true);
    expect(matchesAnyTerm('۱۴۰۳', ['1403'])).toBe(true);
    expect(matchesAnyTerm('کتاب', ['قلم'])).toBe(false);
  });
});
