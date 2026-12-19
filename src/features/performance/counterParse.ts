/**
 * Tolerant parsing of `dotnet-counters` output (pure; no platform access).
 * Three shapes are understood, because the tool changed between versions and modes (⏭ verify on the installed version):
 *  1. JSON lines of `monitor --format json` / `collect --format json`:
 *     `{"timestamp":"…","provider":"System.Runtime","name":"gc-heap-size","displayName":"GC Heap Size","unit":"MB","value":12.3}`
 *     (older collect files wrap events in `{"Events":[ … ]}`; each event is on its own line and ends with a comma).
 *  2. The table printed by `monitor` without --format: `    GC Heap Size (MB)        12.3`.
 */
export type MetricKey = 'heap' | 'gen0' | 'gen1' | 'gen2' | 'alloc' | 'exceptions' | 'tpQueue' | 'lock' | 'tpThreads';
export const METRICS: { key: MetricKey; label: string; unit: string; kind: 'gauge' | 'rate' }[] = [
  { key: 'heap', label: 'GC heap size', unit: 'MB', kind: 'gauge' },
  { key: 'alloc', label: 'Allocation rate', unit: 'MB/s', kind: 'gauge' },
  { key: 'gen0', label: 'Gen 0 collections', unit: '/ interval', kind: 'rate' },
  { key: 'gen1', label: 'Gen 1 collections', unit: '/ interval', kind: 'rate' },
  { key: 'gen2', label: 'Gen 2 collections', unit: '/ interval', kind: 'rate' },
  { key: 'exceptions', label: 'Exceptions', unit: '/ interval', kind: 'rate' },
  { key: 'tpQueue', label: 'Thread-pool queue length', unit: '', kind: 'gauge' },
  { key: 'lock', label: 'Lock contentions', unit: '/ interval', kind: 'rate' },
  { key: 'tpThreads', label: 'Thread-pool threads', unit: '', kind: 'gauge' },
];

const RULES: [MetricKey, RegExp][] = [
  ['heap', /gc[ -]?heap[ -]?size/],
  ['alloc', /alloc(ation)?[ -]?rate/],
  ['gen0', /gen[ -]?0[ -]?(gc[ -]?)?count/],
  ['gen1', /gen[ -]?1[ -]?(gc[ -]?)?count/],
  ['gen2', /gen[ -]?2[ -]?(gc[ -]?)?count/],
  ['exceptions', /exception[ -]?count/],
  ['tpQueue', /thread[ -]?pool[ -]?queue[ -]?length|threadpool[ -]?queue[ -]?length/],
  ['lock', /lock[ -]?contention[ -]?count/],
  ['tpThreads', /thread[ -]?pool[ -]?thread[ -]?count|threadpool[ -]?thread[ -]?count/],
];

export interface CounterReading { key: MetricKey; value: number }

const ESC = /\u001b\[[0-9;?]*[A-Za-z]/g;

/** Normalises units: heap → MB, allocation rate → MB/s (the tool reports bytes). */
function convert(key: MetricKey, value: number, text: string, unit: string): number {
  if (key === 'heap') return /\(b\)|\bunit":"b"|^b$/i.test(unit) || (/ b\b|\(b\)/i.test(text) && !/mb/i.test(text)) ? value / 1048576 : value;
  if (key === 'alloc') return /mb/i.test(unit + text) ? value : value / 1048576;
  return value;
}

export function classify(name: string, display: string, unit: string, value: number): CounterReading | null {
  const text = `${name} ${display}`.toLowerCase();
  for (const [key, re] of RULES) if (re.test(text)) return Number.isFinite(value) ? { key, value: convert(key, value, text, unit) } : null;
  return null;
}

export function parseCounterLine(raw: string): CounterReading | null {
  const line = raw.replace(ESC, '').trim().replace(/,$/, '');
  if (!line) return null;
  const a = line.indexOf('{');
  const b = line.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      const o = JSON.parse(line.slice(a, b + 1)) as Record<string, unknown>;
      const name = String(o.name ?? o.Name ?? '');
      const display = String(o.displayName ?? o.DisplayName ?? '');
      const value = Number(o.value ?? o.Value ?? o['Mean/Increment']);
      const unit = String(o.unit ?? o.Unit ?? '');
      return name || display ? classify(name, display, unit, value) : null;
    } catch { return null; }
  }
  const m = /^(.+?)\s{2,}(-?[\d.,]+(?:[eE][+-]?\d+)?)$/.exec(line);
  if (!m) return null;
  return classify(m[1], '', '', Number(m[2].replace(/,/g, '')));
}

export function runCounterSelfChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  let passed = 0;
  const eq = (n: string, a: unknown, b: unknown): void => { if (JSON.stringify(a) === JSON.stringify(b)) passed++; else failed.push(`${n}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
  eq('json', parseCounterLine('{"timestamp":"2024-01-01T00:00:00","provider":"System.Runtime","name":"gc-heap-size","displayName":"GC Heap Size","unit":"MB","value":12.5},'), { key: 'heap', value: 12.5 });
  eq('events-wrapper', parseCounterLine('{ "timestamp": "x", "provider": "System.Runtime", "name": "Gen 0 GC Count (Count / 1 sec)", "counterType": "Rate", "value": 3 },'), { key: 'gen0', value: 3 });
  eq('alloc-bytes', parseCounterLine('{"name":"alloc-rate","displayName":"Allocation Rate","unit":"B / 1 sec","value":2097152}'), { key: 'alloc', value: 2 });
  eq('table', parseCounterLine('    ThreadPool Queue Length                                  4'), { key: 'tpQueue', value: 4 });
  eq('table-thousands', parseCounterLine('    Exception Count (Count / 1 sec)           1,204'), { key: 'exceptions', value: 1204 });
  eq('ansi+noise', parseCounterLine('\u001b[2J[System.Runtime]'), null);
  return { passed, failed };
}
