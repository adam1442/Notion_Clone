import { describe, expect, it } from 'vitest';
import { classifyStartFailure } from '@/features/profiler/host/classify';
import { isLowMemory, lowMemorySettings, shouldExplain } from '@/features/profiler/model/lowMemory';
import { buildSettings, DEFAULT_OPTIONS, presetById } from '@/features/profiler/model/presets';
import { HIDDEN_TEXT, hideText } from '@/features/profiler/memory/redact';
import { evaluate } from '../../scripts/profiler-budgets.mjs';

const GB = 1024 ** 3;
const ram = (total: number, available: number) => ({ totalBytes: total * GB, availableBytes: available * GB, estimate: true });

describe('low-memory mode', () => {
  it('is automatic on 4 GB PCs or with little free memory, and can be forced', () => {
    expect(isLowMemory('auto', ram(3.9, 2))).toBe(true);
    expect(isLowMemory('auto', ram(16, 1.2))).toBe(true);
    expect(isLowMemory('auto', ram(16, 8))).toBe(false);
    expect(isLowMemory('auto', null)).toBe(false);
    expect(isLowMemory('on', ram(64, 32))).toBe(true);
    expect(isLowMemory('off', ram(2, 0.5))).toBe(false);
  });

  it('uses a smaller buffer and a shorter default recording but keeps a chosen length', () => {
    const base = buildSettings(presetById('find'), DEFAULT_OPTIONS);
    expect(lowMemorySettings(base)).toMatchObject({ bufferMB: 32, durationSeconds: 20, maxDurationSeconds: 120, maxFileMB: 512 });
    expect(lowMemorySettings({ ...base, durationSeconds: 60 }).durationSeconds).toBe(60);
  });

  it('explains itself once', () => {
    const map = new Map<string, string>();
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(shouldExplain(storage)).toBe(true);
    expect(shouldExplain(storage)).toBe(false);
  });
});

describe('host start failures', () => {
  it('a missing runtime points to the download', () => {
    const f = classifyStartFailure(-2147450730, 'You must install or update .NET to run this application.', '');
    expect(f.code).toBe('E_UNSUPPORTED_RUNTIME');
    expect(f.hint).toContain('https://dotnet.microsoft.com/download');
  });
  it('a blocked exe mentions antivirus', () => {
    expect(classifyStartFailure(null, '', 'Access is denied. (os error 5)').hint).toMatch(/Antivirus/);
    expect(classifyStartFailure(1, '', '').hint).toMatch(/Antivirus/);
  });
  it('anything else stays a plain start failure', () => {
    expect(classifyStartFailure(1, 'Unhandled exception: boom', '')).toMatchObject({ code: 'E_HOST_EXITED', hint: '' });
  });
});

describe('heap text is hidden unless the user opts in', () => {
  it('hides quoted text and keeps numbers, addresses and null', () => {
    expect(hideText('"hunter2"')).toBe(HIDDEN_TEXT);
    expect(hideText('Name = "Sara", Age = 3')).toBe(HIDDEN_TEXT);
    expect(hideText('42')).toBe('42');
    expect(hideText(null)).toBe(null);
  });
});

describe('budget check', () => {
  const budgets = { tolerance: 0.25, metrics: { a: { baseline: 100, unit: 'MB', what: 'A' }, b: { unit: '%', what: 'B' } } };
  it('allows 25 % and fails above it, or when a budgeted number is missing', () => {
    expect(evaluate(budgets, '{"metric":"a","value":125}').failures).toEqual([]);
    expect(evaluate(budgets, '{"metric":"a","value":90}\n{"metric":"a","value":126}').failures).toHaveLength(1);
    expect(evaluate(budgets, '').failures).toEqual(['a: not measured']);
  });
});
