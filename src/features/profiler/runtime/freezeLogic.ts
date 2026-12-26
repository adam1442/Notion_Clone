/** Pure helpers of the UI Freezes page: how-to-fix texts per cause, ordering, GC overlap. */
import type { FreezeKind, FreezeRow, FreezeSeverity, MarkerRow } from '../host/protocol';

export interface FixAdvice { title: string; text: string; before: string; after: string }

export const FIX: Record<FreezeKind, FixAdvice> = {
  busy: {
    title: 'Move the heavy work off the UI thread',
    text: 'The window thread was busy calculating, so it could not draw or react. Run the heavy part on a background thread and update the screen when it is done.',
    before: 'private void Load_Click(object s, RoutedEventArgs e)\n{\n    var data = BuildBigReport();   // blocks the window\n    Grid.ItemsSource = data;\n}',
    after: 'private async void Load_Click(object s, RoutedEventArgs e)\n{\n    var data = await Task.Run(() => BuildBigReport());\n    Grid.ItemsSource = data;       // back on the UI thread\n}',
  },
  sleep: {
    title: 'Do not sleep on the UI thread',
    text: 'Thread.Sleep stops the window completely. Use await Task.Delay, which lets the window keep working while it waits.',
    before: 'Thread.Sleep(2000);\nStatus.Text = "Done";',
    after: 'await Task.Delay(2000);\nStatus.Text = "Done";',
  },
  syncOverAsync: {
    title: 'Use await instead of .Result or .Wait()',
    text: 'Waiting for an async method with .Result, .Wait() or .GetResult() blocks the window until it finishes, and can even dead-lock. Make the caller async and await.',
    before: 'private void Refresh_Click(object s, RoutedEventArgs e)\n{\n    var users = _api.GetUsersAsync().Result;   // blocks\n    List.ItemsSource = users;\n}',
    after: 'private async void Refresh_Click(object s, RoutedEventArgs e)\n{\n    var users = await _api.GetUsersAsync();\n    List.ItemsSource = users;\n}',
  },
  syncIo: {
    title: 'Read files and the network asynchronously',
    text: 'Disk and network calls can take a long time. Use the async versions so the window stays responsive.',
    before: 'var text = File.ReadAllText(path);   // waits for the disk\nEditor.Text = text;',
    after: 'var text = await File.ReadAllTextAsync(path);\nEditor.Text = text;',
  },
  lock: {
    title: 'Hold locks briefly; never wait for a lock on the UI thread',
    text: 'The window thread waited for a lock held by another thread. Keep locked sections tiny, do slow work outside the lock, and send results to the UI with Dispatcher.InvokeAsync instead of Invoke.',
    before: 'lock (_cache)\n{\n    LoadFromDisk();            // slow work inside the lock\n}\nDispatcher.Invoke(() => Update());   // waits',
    after: 'var data = LoadFromDisk();     // slow work outside\nlock (_cache) { _cache.Add(data); }\nawait Dispatcher.InvokeAsync(() => Update());',
  },
  gc: {
    title: 'Create fewer temporary objects',
    text: 'A garbage collection stopped the whole app. Reduce allocations in hot code, cache results instead of rebuilding them, and avoid very large arrays. Do not call GC.Collect().',
    before: 'foreach (var row in rows)\n    items.Add(new RowView(row.ToString()));   // new objects every refresh',
    after: 'private readonly Dictionary<int, RowView> _cache = new();\n...\nitems.Add(_cache.TryGetValue(row.Id, out var v) ? v : _cache[row.Id] = new RowView(row));',
  },
  unknown: {
    title: 'Check drawing and layout cost',
    text: 'The thread was outside managed code and the cause could not be identified: drawing, layout, a native call or a window being moved. In WPF this is often a list with thousands of items. Turn on virtualization so only visible rows are created.',
    before: '<ItemsControl ItemsSource="{Binding Items}">\n  <!-- creates every item, even the invisible ones -->\n</ItemsControl>',
    after: '<ListBox ItemsSource="{Binding Items}"\n         VirtualizingPanel.IsVirtualizing="True"\n         VirtualizingPanel.VirtualizationMode="Recycling" />',
  },
};

export const SEVERITY_ORDER: Record<FreezeSeverity, number> = { hang: 0, freeze: 1, janky: 2 };
export const severityTone = (s: FreezeSeverity): 'bad' | 'warn' | 'idle' => (s === 'hang' ? 'bad' : s === 'freeze' ? 'warn' : 'idle');

/** Longest first, hangs before freezes before jank on ties. */
export function sortFreezes(rows: readonly FreezeRow[]): FreezeRow[] {
  return [...rows].sort((a, b) => b.durationMs - a.durationMs || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.startMs - b.startMs);
}

/** GC pause markers that overlap a freeze (a hint for the cross-link). */
export function overlappingGc(f: Pick<FreezeRow, 'startMs' | 'durationMs'>, markers: readonly MarkerRow[]): MarkerRow[] {
  const end = f.startMs + f.durationMs;
  return markers.filter((m) => m.kind === 'gc' && m.startMs < end && m.startMs + Math.max(m.durationMs, 0.001) > f.startMs);
}

/** The row whose time span is nearest to `t` (for "click on the timeline marker"). */
export function nearestByTime<T>(rows: readonly T[], t: number, start: (r: T) => number, dur: (r: T) => number): number {
  let best = -1;
  let bestD = Infinity;
  rows.forEach((r, i) => {
    const a = start(r);
    const b = a + dur(r);
    const d = t >= a && t <= b ? 0 : Math.min(Math.abs(t - a), Math.abs(t - b));
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Frames that belong to the framework (not the user's code) can be hidden in the stack. */
export const stackFrames = <T extends { isUserCode: boolean }>(frames: readonly T[], showFramework: boolean): T[] => (showFramework ? [...frames] : frames.filter((f) => f.isUserCode));
