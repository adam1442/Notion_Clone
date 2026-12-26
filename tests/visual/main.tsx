/**
 * Dev-only harness: renders the real Profiler panel with fixture data, for screenshots. Never part of the app bundle.
 * URL: ?screen=start|insights|healthy|learn|tour|shortcuts|debug&theme=dark|light
 */
import '@/styles/index.css';
import '@/styles/polish.css';
import { createRoot } from 'react-dom/client';
import dark from '@/features/themes/builtin/islands-dark.json';
import light from '@/features/themes/builtin/islands-light.json';
import { profilerHost } from '@/features/profiler/host/client';
import type { Session } from '@/features/profiler/host/protocol';
import { useLearn } from '@/features/profiler/learn/learnStore';
import { TOUR_KEY } from '@/features/profiler/onboarding/tourStore';
import { patchHostState } from '@/features/profiler/store/hostStore';
import { useRecording } from '@/features/profiler/store/recordingStore';
import { IDLE } from '@/features/profiler/model/recordingMachine';
import { useSessions } from '@/features/profiler/store/sessionsStore';
import { useProfilerUi } from '@/features/profiler/store/uiStore';
import ProfilerPanel from '@/features/profiler/views/ProfilerPanel';
import { useTrust } from '@/features/trust/trustCore';
import { useWorkspace } from '@/state/workspace.store';
import golden from '../../tools/ProfilerHost.Tests/golden/insights.list.response.json';
import env from '../../tools/ProfilerHost.Tests/golden/env.check.response.json';

const q = new URLSearchParams(location.search);
const screen = q.get('screen') ?? 'start';
const theme = q.get('theme') === 'light' ? light : dark;
for (const [k, v] of Object.entries(theme.ui as Record<string, string>)) document.documentElement.style.setProperty(`--${k}`, v);
document.documentElement.dataset.theme = q.get('theme') === 'light' ? 'light' : 'dark';
document.body.style.cssText = 'margin:0;height:100vh;background:var(--bg-tool);color:var(--text)';
document.getElementById('root')!.style.height = '100vh';

const session = { sessionId: 's1', title: 'MyApp', state: 'analyzed', createdUtc: '2026-01-01T12:00:00Z', durationMs: 30_000, fileBytes: 1e6, lostEvents: 0, partial: false, truncated: false, target: { name: 'MyApp', configuration: 'release', runtimeVersion: '10.0' } } as unknown as Session;
const healthy = { ...golden, findings: (golden as { findings: { severity: string }[] }).findings.filter((f) => f.severity === 'good') };

localStorage.clear();
if (screen !== 'tour') localStorage.setItem(TOUR_KEY, 'seen');
profilerHost.envCheck = async () => (env as unknown as { result: never }).result;
profilerHost.request = (async (type: string) =>
  type === 'insights.list' ? (screen === 'healthy' ? healthy : golden) : type === 'session.list' ? { total: 0, sessions: [] } : type === 'snapshot.list' ? { snapshots: [] } : Promise.reject(Object.assign(new Error('no fixture'), { code: 'E_NO_FIXTURE' }))) as never;
useTrust.setState({ trusted: true });
useWorkspace.setState({ root: 'C:/work/MyApp' });
patchHostState({ status: 'ready' });
useProfilerUi.setState({ explainOpen: false });
if (screen === 'debug') setTimeout(() => useProfilerUi.setState({ configuration: 'Debug' }), 300);
if (screen === 'insights' || screen === 'healthy') { useSessions.setState({ selected: session }); setTimeout(() => useProfilerUi.setState({ view: 'insights' }), 100); }
if (screen === 'learn') useLearn.getState().show(q.get('article') ?? 'ui-freezes');

if (screen === 'untrusted') useTrust.setState({ trusted: false });
if (screen === 'missing') { profilerHost.envCheck = async () => { throw new Error('missing'); }; patchHostState({ status: 'missing' }); }
if (screen === 'recording') useRecording.setState({ m: { ...IDLE, state: 'recording', elapsedMs: 12_000, pid: 1 } as never });
if (screen === 'failed') useRecording.setState({ m: { ...IDLE, state: 'failed', failure: { code: 'E_BUILD', message: 'The build failed', hint: 'Open the Build window and fix the first error.' } } as never });
if (screen === 'overview') useSessions.setState({ selected: session });

createRoot(document.getElementById('root')!).render(<ProfilerPanel />);
if (screen === 'shortcuts') setTimeout(() => document.querySelector<HTMLButtonElement>('[aria-label^="Keyboard shortcuts"]')?.click(), 500);
