// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { profilerHost } from '@/features/profiler/host/client';
import type { InsightsResult } from '@/features/profiler/host/insightsQueries';
import type { Session } from '@/features/profiler/host/protocol';
import { useSessions } from '@/features/profiler/store/sessionsStore';
import InsightsView from '@/features/profiler/views/insights/InsightsView';

vi.mock('@/features/profiler/session/paths', () => ({ getPaths: async () => ({ sessionsDir: '/s', workspaceKey: 'w' }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Insights page', () => {
  it('renders the host golden: cards with names, what/why/fix, and asks for level and ignored rules', async () => {
    const golden = JSON.parse(fs.readFileSync('tools/ProfilerHost.Tests/golden/insights.list.response.json', 'utf8')) as InsightsResult;
    const request = vi.spyOn(profilerHost, 'request').mockImplementation((async (type: string) => (type === 'snapshot.list' ? { snapshots: [] } : golden)) as never);
    useSessions.setState({ selected: { sessionId: 'a', state: 'analyzed' } as Session });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(InsightsView)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(request).toHaveBeenCalledWith('insights.list', expect.objectContaining({ sessionId: 'a', level: 'beginner', suppressed: [] }), expect.anything());
    const heads = [...host.querySelectorAll<HTMLButtonElement>('.kp-finding-head')];
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) { expect(h.textContent?.trim()).toBeTruthy(); expect(h.getAttribute('aria-expanded')).toMatch(/true|false/); }
    const closed = heads.find((h) => h.getAttribute('aria-expanded') === 'false');
    if (closed) act(() => closed.click());
    expect(host.textContent).toContain('What happened');
    act(() => root.unmount());
    request.mockRestore();
  });
});
