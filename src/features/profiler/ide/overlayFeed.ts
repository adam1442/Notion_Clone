import { platform } from '@/app/services';
import { useWorkspace } from '@/state/workspace.store';
import { profilerHost } from '../host/client';
import { CpuQueries } from '../host/cpuQueries';
import type { Finding } from '../host/insightsQueries';
import type { HotSpotRow, Session } from '../host/protocol';
import { getPaths } from '../session/paths';
import { useSessions } from '../store/sessionsStore';
import { getSetting } from '@/features/settings/api';
import { buildOverlay } from './overlayModel';
import { feedControl, useOverlay } from './overlayStore';
import { fileKey } from './pathKey';
import { syncProblems } from './problemsSync';
import { publishGauge } from './statusStore';
import { resolveSource } from './resolverService';

/**
 * Keeps the overlay store equal to the session selected in the Profiler: top methods (Hot spots) + findings (Insights) with
 * source locations resolved to workspace files. Started once by ProfilerPanel; stays active when the window is closed (the
 * overlay is meant to be used while editing), stopped when the plugin is disabled.
 */
let seq = 0;
const IGNORE_KEY = 'kekenik.profiler.ignored:';

function loadIgnored(): void {
  try { const raw = localStorage.getItem(IGNORE_KEY + (useWorkspace.getState().root ?? '')); useOverlay.getState().setIgnored(raw ? (JSON.parse(raw) as string[]) : []); } catch { /* not remembered */ }
}

export async function loadOverlay(session: Session | null): Promise<void> {
  const my = ++seq;
  if (!session || (session.state !== 'saved' && session.state !== 'analyzed' && session.state !== 'incomplete')) { useOverlay.getState().clear(); syncProblems(); return; }
  if (getSetting<boolean>('profiler.editor.overlay') === false && getSetting<boolean>('profiler.problems.show') === false) return;
  try {
    const paths = await getPaths();
    const ref = { sessionId: session.sessionId, ...paths };
    const q = new CpuQueries(profilerHost, ref);
    const hot = await q.hotSpots({ limit: 400, myCodeOnly: true, sort: { key: 'inclusive', desc: true } }).catch(() => null);
    const rows: HotSpotRow[] = hot?.rows ?? [];
    let findings: Finding[] = [];
    try { findings = (await profilerHost.request('insights.list', { ...ref, level: 'advanced', suppressed: useOverlay.getState().ignored }, { timeoutMs: 120_000 })).findings; } catch { /* the overlay still works with the hot spots only */ }
    if (my !== seq) return;

    // Resolve every host path once (cache inside the resolver); findings without a file are located by type / member.
    const resolved = new Map<string, string | null>();
    const fs = platform().fs;
    const mtimes = new Map<string, number>();
    const hostFiles = new Set<string>([...rows.map((r) => r.method.file), ...findings.flatMap((f) => f.locations.map((l) => l.file))].filter((x): x is string => !!x));
    for (const f of hostFiles) resolved.set(fileKey(f), (await resolveSource({ file: f }))?.path ?? null);
    const enriched: Finding[] = [];
    for (const f of findings) {
      const locations = [];
      for (const l of f.locations) {
        if (l.file || !l.type) { locations.push(l); continue; }
        const r = await resolveSource({ type: l.type, member: l.method });
        if (r) { resolved.set(fileKey(r.path), r.path); locations.push({ ...l, file: r.path, line: r.line ?? l.line }); } else locations.push(l);
      }
      enriched.push({ ...f, locations });
    }
    for (const p of new Set([...resolved.values()].filter((x): x is string => !!x))) { const st = await fs.stat(p).catch(() => null); if (st) mtimes.set(fileKey(p), st.mtimeMs); }
    if (my !== seq) return;
    const startMs = Date.parse(session.createdUtc);
    useOverlay.getState().setData(buildOverlay({
      sessionId: session.sessionId, title: session.title, recordedEndMs: (Number.isFinite(startMs) ? startMs : Date.now()) + (session.durationMs || 0),
      lostEvents: session.lostEvents, rows, findings: enriched, resolved, mtimes,
    }));
    syncProblems();
  } catch {
    if (my === seq) { useOverlay.getState().clear(); syncProblems(); }
  }
}

/** Idempotent. */
export function ensureOverlayFeed(): void {
  if (feedControl.stop) return;
  loadIgnored();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubSessions = useSessions.subscribe((s, p) => {
    if (s.selected?.sessionId === p.selected?.sessionId && s.selected?.state === p.selected?.state) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void loadOverlay(useSessions.getState().selected), 300);
  });
  const unsubIgnored = useOverlay.subscribe((s, p) => {
    if (s.ignored === p.ignored) return;
    try { localStorage.setItem(IGNORE_KEY + (useWorkspace.getState().root ?? ''), JSON.stringify(s.ignored)); } catch { /* ignore */ }
    syncProblems();
  });
  void loadOverlay(useSessions.getState().selected);
  // Live gauge for the status bar: at most one publish per second, only while a live feed is on.
  let gaugeOff: (() => void) | undefined;
  let lastGauge = 0;
  void import('../store/liveStore').then(({ useLive }) => {
    if (!feedControl.stop) return;
    gaugeOff = useLive.subscribe((s) => {
      const now = Date.now();
      if (s.status !== 'on') { publishGauge({ live: false }); return; }
      if (now - lastGauge < 1000 || !s.latest) return;
      lastGauge = now;
      publishGauge({ live: true, cpu: s.latest.cpuPercent, mb: s.latest.workingSetBytes === null ? null : s.latest.workingSetBytes / 1048576 });
    });
  });
  feedControl.stop = () => { seq++; gaugeOff?.(); publishGauge({ live: false }); if (timer) clearTimeout(timer); unsubSessions(); unsubIgnored(); feedControl.stop = null; };
}
