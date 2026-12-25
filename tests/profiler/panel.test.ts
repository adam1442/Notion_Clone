// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { profilerHost } from '@/features/profiler/host/client';
import { envRows } from '@/features/profiler/views/model';
import ProfilerPanel from '@/features/profiler/views/ProfilerPanel';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@/app/services', () => ({
  platform: () => ({
    system: { info: async () => ({ os: 'windows', arch: 'x64', appDataDir: 'C:/data', exeDir: 'C:/app', portable: true, homeDir: 'C:/u' }) },
    fs: { stat: async () => null },
    process: {},
  }),
}));

vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true, useTrust: (s: (t: { trusted: boolean }) => unknown) => s({ trusted: true }) }));

const env = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'tools/ProfilerHost.Tests/golden/env.check.response.json'), 'utf8')).result;

describe('profiler panel', () => {
  it('explains a missing host instead of failing', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const el = document.createElement('div');
    const root = createRoot(el);
    await act(async () => { root.render(createElement(ProfilerPanel)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(el.textContent).toContain('Not installed');
    expect(el.textContent).toContain('was not found');
    expect(el.textContent).toContain('Check again');
    act(() => root.unmount());
    profilerHost.dispose();
  });

  it('turns the environment check into rows with tones', () => {
    const rows = envRows({ status: 'ready', checking: false, env });
    expect(rows.map((r) => [r.id, r.tone])).toEqual([['host', 'ok'], ['runtime', 'ok'], ['memory', 'warn'], ['disk', 'ok']]);
    expect(rows[1]!.value).toBe('.NET 10.0.1');
    expect(rows[2]!.value).toBe('1.2 GB of 4.0 GB');
  });
});
