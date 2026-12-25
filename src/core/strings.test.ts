import { describe, expect, it } from 'vitest';
import { detachString } from './strings';

describe('detachString', () => {
  it('returns an equal string for short, long and non-ASCII input', () => {
    for (const s of ['', 'abc', 'VeryLongIdentifierName', 'متن فارسی نسبتاً طولانی‌تر 😀']) expect(detachString(s)).toBe(s);
  });
});
