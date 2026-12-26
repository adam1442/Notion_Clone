import { describe, expect, it } from 'vitest';
import { rememberPreset, rememberedPreset } from '@/features/profiler/ide/presetMemory';
import { cleanupSet, totalBytes } from '@/features/profiler/views/ProfilerSettingsPage';
import type { Session } from '@/features/profiler/host/protocol';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('remembered preset per project', () => {
  it('round-trips, ignores path case / slash style, rejects unknown ids', () => {
    const s = mem();
    expect(rememberedPreset('C:/App/App.csproj', s)).toBeUndefined();
    rememberPreset('C:\\App\\App.csproj', 'memory', s);
    expect(rememberedPreset('c:/app/app.csproj', s)).toBe('memory');
    s.setItem([...Array(1)].map(() => 'kekenik.profiler.preset:c:/other.csproj')[0], 'bogus');
    expect(rememberedPreset('c:/other.csproj', s)).toBeUndefined();
  });
  it('a broken storage never throws', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(() => rememberPreset('a', 'cpu', bad)).not.toThrow();
    expect(rememberedPreset('a', bad)).toBeUndefined();
  });
});

describe('clean up recordings', () => {
  const day = 86_400_000;
  const now = Date.parse('2026-03-01T00:00:00Z');
  const s = (id: string, ageDays: number, bytes: number): Session => ({ sessionId: id, createdUtc: new Date(now - ageDays * day).toISOString(), fileBytes: bytes } as Session);
  const list = [s('new', 1, 10), s('mid', 14.5, 20), s('old', 40, 30), { sessionId: 'bad', createdUtc: 'nope', fileBytes: 5 } as Session];
  it('older than N days only (unparseable dates are kept)', () => expect(cleanupSet(list, 14, now).map((x) => x.sessionId)).toEqual(['mid', 'old']));
  it('0 days = everything', () => expect(cleanupSet(list, 0, now)).toHaveLength(4));
  it('sums sizes', () => expect(totalBytes(cleanupSet(list, 14, now))).toBe(50));
});
