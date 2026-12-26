export interface Tip { id: string; text: string }

export const TIPS: readonly Tip[] = [
  { id: 'release', text: 'Profile a Release build to get realistic numbers.' },
  { id: 'one-thing', text: 'Record one slow action at a time. Results are easier to read.' },
  { id: 'short', text: 'Short recordings of 10 to 30 seconds are usually enough.' },
  { id: 'wallclock', text: 'Sample time is wall-clock time. A waiting thread also counts.' },
  { id: 'brush', text: 'Drag on the timeline to look at one moment only.' },
  { id: 'esc', text: 'Press Esc to clear the selected time range.' },
  { id: 'my-code', text: 'Start with your own methods. Framework frames are rarely the fix.' },
  { id: 'self', text: 'Self time is work in the method itself. Total includes its calls.' },
  { id: 'flame-width', text: 'In a flame graph, wider means more time. Order is not time.' },
  { id: 'two-snapshots', text: 'For leaks, compare two snapshots taken before and after an action.' },
  { id: 'repeat', text: 'Repeat the action ten times. Leaks then stand out clearly.' },
  { id: 'paths', text: 'Open "Why is it alive?" to see what keeps an object.' },
  { id: 'unsubscribe', text: 'Unsubscribe from static events when a window closes.' },
  { id: 'timers', text: 'Stop a DispatcherTimer when its view goes away.' },
  { id: 'async', text: 'Avoid .Result and .Wait() on the UI thread. Use await.' },
  { id: 'taskrun', text: 'Move heavy loops off the UI thread with Task.Run.' },
  { id: 'tryparse', text: 'Use TryParse for input that is often invalid.' },
  { id: 'builder', text: 'Use StringBuilder when joining many strings in a loop.' },
  { id: 'loh', text: 'Arrays of 85 KB or more are costly. Reuse them with ArrayPool.' },
  { id: 'again', text: 'After a fix, record again and compare. Trust numbers, not feelings.' },
  { id: 'snapshot-pause', text: 'A heap snapshot pauses your app for a moment. That is normal.' },
  { id: 'ram', text: 'On a low-memory PC, close other apps before recording.' },
  { id: 'lost', text: 'If events were lost, record a shorter or calmer run.' },
  { id: 'suspected', text: '"Suspected" means inferred. Check the code before changing it.' },
];

const KEY = 'kekenik.profiler.tips.v1';
export interface TipState { index: number; dismissed: string[] }

/** The next tip that was not dismissed, starting at `from` and wrapping; null when all are gone. */
export function pickTip(state: TipState, from = state.index, tips: readonly Tip[] = TIPS): { tip: Tip; index: number } | null {
  for (let i = 0; i < tips.length; i++) {
    const index = (from + i) % tips.length;
    if (!state.dismissed.includes(tips[index].id)) return { tip: tips[index], index };
  }
  return null;
}

export function loadTips(): TipState {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<TipState>;
    return { index: Number(p.index) >= 0 ? Number(p.index) : 0, dismissed: Array.isArray(p.dismissed) ? p.dismissed : [] };
  } catch { return { index: 0, dismissed: [] }; }
}

export function saveTips(s: TipState): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not remembered */ }
}
