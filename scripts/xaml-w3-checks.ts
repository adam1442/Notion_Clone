// Usage: node scripts/run-ts-check.mjs scripts/xaml-w3-checks.ts   (W3: preview protocol v2, runtime/TFM logic, installed fonts, diagnostics report)
import { useTrust } from '@/features/trust/trustCore';
import { makeService } from '../tests/checks/xaml/selfChecksService';
import { previewHost } from '@/features/xaml/preview/hostClient';
import { usePreviewHost } from '@/features/xaml/preview/hostStore';
import { formatDiagnosticsReport, probeVerdict } from '@/features/xaml/preview/diagnosticsReport';
import { MIN_PROTOCOL_VERSION, PROTOCOL_VERSION, type DiagnosticsResult } from '@/features/xaml/preview/protocol';
import { compareRuntime, downloadUrl, parseDesktopRuntimes, runtimeHelp, runtimeMessage, wpfMajorOfHello } from '@/features/xaml/preview/runtimeCheck';
import { SPAWN_ENV, type HostTransport } from '@/features/xaml/preview/transport';
import { fontNames, registerFontProvider } from '@/features/xaml/service/fonts';
import { buildFontIndex, evaluateFontFamily, fontKey, lookupFont, setFontIndex, setFontLoader, splitFontFamilyList } from '@/features/xaml/service/fontIndex';

// headless: the preview client refuses to start in Restricted Mode (this is what made 8 checks of xaml-preview-checks fail on Linux)
useTrust.setState({ trusted: true, reason: 'trusted-path' });
const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
let fail = 0;
let total = 0;
const check = (name: string, ok: boolean, extra = ''): void => {
  total++;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${extra}`}`);
};
const eq = (name: string, a: unknown, b: unknown): void => check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ── runtime / TFM logic ───────────────────────────────────────────────────
eq('protocol constants', [PROTOCOL_VERSION, MIN_PROTOCOL_VERSION], [2, 1]);
eq('spawn env forces LatestMajor', SPAWN_ENV.DOTNET_ROLL_FORWARD, 'LatestMajor');
eq('spawn env keeps the old variables', [SPAWN_ENV.DOTNET_DISABLE_GUI_ERRORS, SPAWN_ENV.DOTNET_NOLOGO], ['1', '1']);
eq('runtimeHelp 8', runtimeHelp(8).command, 'winget install Microsoft.DotNet.DesktopRuntime.8');
eq('runtimeHelp 10', runtimeHelp(10).command, 'winget install Microsoft.DotNet.DesktopRuntime.10');
eq('runtimeHelp 11 (id verified on learn.microsoft.com)', runtimeHelp(11), { command: 'winget install Microsoft.DotNet.DesktopRuntime.11', url: downloadUrl(11) });
eq('runtimeHelp 12: unverified id ⇒ download page only', runtimeHelp(12), { url: 'https://dotnet.microsoft.com/download/dotnet/12.0' });
eq('runtimeHelp unknown ⇒ 8', runtimeHelp(undefined).command, 'winget install Microsoft.DotNet.DesktopRuntime.8');
check('runtimeMessage unknown target keeps the generic text', /\.NET 8\+ Desktop Runtime/.test(runtimeMessage(undefined)));
check('runtimeMessage names the project major', /\.NET 11 Desktop Runtime/.test(runtimeMessage(11)) && /net11\.0-windows/.test(runtimeMessage(11)));
eq('compare: host 8 vs project 11 → older + fix', [compareRuntime(8, 11).level, compareRuntime(8, 11).help?.url], ['older', downloadUrl(11)]);
check('compare: banner text', /WPF 8 but this project targets net11\.0-windows/.test(compareRuntime(8, 11).message ?? ''));
eq('compare: equal → ok', compareRuntime(10, 10).level, 'ok');
eq('compare: host newer → newer (no banner)', compareRuntime(10, 8).level, 'newer');
eq('compare: unknown project → unknown', compareRuntime(10, undefined).level, 'unknown');
eq('compare: unknown host → unknown', compareRuntime(undefined, 8).level, 'unknown');
eq('wpfMajorOfHello from wpfVersion', wpfMajorOfHello({ wpfVersion: '10.0.0.0' }), 10);
eq('wpfMajorOfHello prefers wpfMajor', wpfMajorOfHello({ wpfMajor: 9, wpfVersion: '8.0.0.0' }), 9);
const rt = parseDesktopRuntimes('Microsoft.AspNetCore.App 8.0.1 [C:\\a]\nMicrosoft.WindowsDesktop.App 8.0.11 [C:\\Program Files\\dotnet\\shared\\Microsoft.WindowsDesktop.App]\nMicrosoft.WindowsDesktop.App 10.0.0-rc.2.25502.107 [C:\\x]\nMicrosoft.NETCore.App 10.0.0 [C:\\b]\n');
eq('dotnet --list-runtimes: only WindowsDesktop, newest first', rt.map((r) => [r.version, r.major]), [['10.0.0-rc.2.25502.107', 10], ['8.0.11', 8]]);
eq('dotnet --list-runtimes: empty', parseDesktopRuntimes(''), []);

// ── font index ────────────────────────────────────────────────────────────
eq('fontKey: case + spaces + quotes', fontKey("  'Segoe   UI' "), 'segoe ui');
eq('fontKey: NFC', fontKey('e\u0301'), fontKey('\u00e9'));
eq('split: offsets', splitFontFamilyList('Segoe UI, Tahoma').map((p) => [p.text, p.start, p.end]), [['Segoe UI', 0, 8], ['Tahoma', 10, 16]]);
eq('split: empty parts skipped', splitFontFamilyList(' , A ,, B').map((p) => p.text), ['A', 'B']);
check('lookup before any index = unknown (never guess)', lookupFont('Segoe UI').state === 'unknown');
check('evaluate before any index: nothing is missing', evaluateFontFamily('Foo')?.parts.every((p) => p.status.state === 'unknown') === true);
let kicks = 0;
setFontLoader(() => void kicks++);
lookupFont('x');
lookupFont('y');
fontNames();
eq('loader is kicked exactly once', kicks, 1);
check('fontNames before load = static fallback list', fontNames().includes('Segoe UI'));
setFontIndex(buildFontIndex([
  { name: 'Segoe UI', source: 'system' },
  { name: 'Vazirmatn', localizedNames: ['وزیرمتن'], source: 'user', isMonospace: false },
  { name: 'Cascadia Mono', source: 'system', isMonospace: true },
  { name: 'MyProjectFont', source: 'project' },
], 'sig1'));
eq('lookup: installed', lookupFont('segoe ui').state, 'installed');
eq('lookup: localized Persian name', (lookupFont('وزیرمتن') as { font: { name: string } }).font.name, 'Vazirmatn');
eq('lookup: missing', lookupFont('Comic Neue').state, 'missing');
eq('lookup: builtin composite font', lookupFont('Global User Interface').state, 'installed');
eq('fontNames from the index (sorted, includes user + project fonts)', fontNames().filter((n) => ['Vazirmatn', 'MyProjectFont', 'Segoe UI'].includes(n)).sort(), ['MyProjectFont', 'Segoe UI', 'Vazirmatn']);
const dispose = registerFontProvider(() => ['OnlyThis']);
eq('registerFontProvider wins over the index', [...fontNames()], ['OnlyThis']);
dispose.dispose();
check('after dispose the index is used again', fontNames().includes('Vazirmatn'));
const ev = evaluateFontFamily('Comic Neue, Segoe UI')!;
eq('evaluate: fallback list', [ev.parts.map((p) => p.status.state), ev.effective], [['missing', 'installed'], 'Segoe UI']);
eq('evaluate: markup extension skipped', evaluateFontFamily('{Binding Font}'), null);
eq('evaluate: folder forms are unknown', evaluateFontFamily('/Fonts/#Nope')!.parts.map((p) => p.status.state), ['unknown']);
eq('evaluate: pack uri is unknown', evaluateFontFamily('pack://application:,,,/Fonts/#Nope')!.parts.map((p) => p.status.state).includes('missing'), false);

// ── diagnostics: xaml.fontNotInstalled ───────────────────────────────────
const svc = makeService();
const win = (inner: string): string => `<Window xmlns="${P}" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">\n${inner}\n</Window>`;
const fontDiags = (inner: string) => svc.diagnose(svc.parse(win(inner), 1)).filter((d) => d.code === 'xaml.fontNotInstalled');
eq('diag: installed family → nothing', fontDiags('<TextBlock FontFamily="Segoe UI"/>').length, 0);
eq('diag: case-insensitive', fontDiags('<TextBlock FontFamily="SEGOE ui"/>').length, 0);
eq('diag: localized Persian name → nothing', fontDiags('<TextBlock FontFamily="وزیرمتن"/>').length, 0);
const missing = fontDiags('<TextBlock FontFamily="Comic Neue"/>');
eq('diag: missing family → one hint', missing.length, 1);
check('diag: message names the font and the fallback', /Comic Neue/.test(missing[0]?.message ?? '') && /fall back/i.test(missing[0]?.message ?? ''));
const fb = fontDiags('<TextBlock FontFamily="Comic Neue, Segoe UI"/>');
check('diag: fallback list mentions the effective font', fb.length === 1 && /Segoe UI/.test(fb[0].message));
eq('diag: {Binding} / {StaticResource} never checked', fontDiags('<TextBlock FontFamily="{Binding Font}"/><TextBlock FontFamily="{StaticResource F}"/>').length, 0);
eq('diag: pack:// and Folder/#Family forms never checked', fontDiags('<TextBlock FontFamily="pack://application:,,,/Fonts/#Nope"/><TextBlock FontFamily="/Fonts/#Nope"/><TextBlock FontFamily="./Fonts/#Nope"/>').length, 0);
eq('diag: project font is installed', fontDiags('<TextBlock FontFamily="MyProjectFont"/>').length, 0);
eq('diag: range covers only the missing part', (() => {
  const text = win('<TextBlock FontFamily="Segoe UI, Comic Neue"/>');
  const d = fontDiags('<TextBlock FontFamily="Segoe UI, Comic Neue"/>')[0];
  return text.slice(d.range.start, d.range.end);
})(), 'Comic Neue');
setFontIndex(null);
eq('diag: no index → nothing is reported', fontDiags('<TextBlock FontFamily="Comic Neue"/>').length, 0);

// ── diagnostics report formatter ─────────────────────────────────────────
const res: DiagnosticsResult = {
  ok: true, elapsedMs: 42,
  diagnostics: [{ section: 'Host', key: 'runtime', value: '.NET 10.0.1', status: 'ok' }, { section: 'Process', key: 'session id', value: '1', status: 'ok' }],
  probes: [{ font: 'Vazirmatn', width: 300, baselineWidth: 250, applied: true }, { font: 'Nope', width: 250, baselineWidth: 250, applied: false, note: 'same width as the fallback' }, { font: 'Bad', width: 0, baselineWidth: 250, applied: false, note: 'FAILED System.IO.FileNotFoundException: x' }],
};
const rep = formatDiagnosticsReport(res, { demo: false, hostPath: 'C:\\app\\XamlPreviewHost.exe', hostState: 'ready', targetMajor: 11, hostMajor: 8, runtimes: ['8.0.11'] });
check('report: sections + probe lines', /\[Host\]/.test(rep) && /Vazirmatn\s+width\s+300\.0/.test(rep) && /APPLIED/.test(rep));
check('report: flags the older runtime', /OLDER than the project/.test(rep));
check('report: demo renderer is labelled', /DEMO RENDERER/.test(formatDiagnosticsReport(null, { demo: true, hostState: 'ready' })));
check('report: no answer is explained', /--diagnostics/.test(formatDiagnosticsReport(null, { demo: false, hostState: 'stopped' })));
eq('probe verdicts', [probeVerdict(res, 'vazirmatn'), probeVerdict(res, 'Nope'), probeVerdict(res, 'Bad'), probeVerdict(res, 'x')], ['applied', 'fallback', 'failed', 'unknown']);

// ── protocol v2 client against a fake host ───────────────────────────────
type Msg = { type: string; id: number; sessionId?: string; priority?: string; protocol?: number; targetId?: number };
interface Fake extends HostTransport { sent: Msg[]; crash(code: number): void }
function makeFake(opts: { hostProtocol: number; delay?: number; renderError?: object; forceProtocol?: number } = { hostProtocol: 2 }): Fake {
  let msg: (j: string) => void = () => undefined;
  let exit: (c: number | null) => void = () => undefined;
  const t: Fake = {
    demo: false, pid: 5151, sent: [],
    send(json) {
      const m = JSON.parse(json) as Msg;
      t.sent.push(m);
      const v2 = opts.hostProtocol >= 2 && (m.protocol ?? 1) >= 2;
      let out: object;
      switch (m.type) {
        case 'hello': out = { type: 'hello', id: m.id, ok: true, version: '1.0', runtime: '.NET 10.0.1', wpfVersion: opts.hostProtocol >= 2 ? '10.0.0.0' : '8.0.0.0', protocol: opts.forceProtocol ?? (v2 ? 2 : 1), pid: 5151, ...(v2 ? { capabilities: ['sessions', 'cancel', 'listFonts', 'diagnostics'], wpfMajor: 10 } : {}) }; break;
        case 'render': out = { type: 'render', id: m.id, ok: !opts.renderError, pngBase64: 'AA==', elapsedMs: 1, ...(v2 ? { sessionId: m.sessionId } : {}), ...(opts.renderError ? { error: opts.renderError } : {}) }; break;
        case 'listFonts': out = { type: 'listFonts', id: m.id, ok: true, families: [{ name: 'Vazirmatn', source: 'user', faces: [] }], signature: 'sig-9', elapsedMs: 3 }; break;
        case 'selfDiagnostics': out = { type: 'selfDiagnostics', id: m.id, ok: true, diagnostics: [], probes: [] }; break;
        default: out = { type: m.type, id: m.id, ok: true };
      }
      setTimeout(() => msg(JSON.stringify(out)), opts.delay ?? 5);
    },
    onMessage(cb) { msg = cb; }, onStderr() { /* none */ }, onExit(cb) { exit = cb as (c: number | null) => void; },
    async kill() { /* gone */ }, crash(code) { exit(code); },
  };
  return t;
}
const renders = (f: Fake): Msg[] => f.sent.filter((m) => m.type === 'render');

let current = makeFake({ hostProtocol: 2, delay: 25 });
previewHost.setTransportFactory(async () => current);
previewHost.setVisible(true);

const [a1, b1] = await Promise.all([previewHost.render({ xamlText: 'a', sessionId: 'A' }), previewHost.render({ xamlText: 'b', sessionId: 'B' })]);
eq('v2: hello announces protocol 2', current.sent.find((m) => m.type === 'hello')?.protocol, 2);
eq('v2: negotiated protocol, capabilities and WPF major are stored', [usePreviewHost.getState().protocol, usePreviewHost.getState().capabilities?.includes('sessions'), usePreviewHost.getState().wpfMajor], [2, true, 10]);
eq('sessions: interleaved renders of two sessions both complete', [a1.ok, b1.ok, a1.cancelled, b1.cancelled], [true, true, undefined, undefined]);
eq('sessions: both reached the host with their ids', renders(current).map((m) => m.sessionId), ['A', 'B']);
const same = await Promise.all([previewHost.render({ xamlText: '1', sessionId: 'A' }), previewHost.render({ xamlText: '2', sessionId: 'A' }), previewHost.render({ xamlText: '3', sessionId: 'A' })]);
eq('sessions: latest wins inside ONE session', same.map((x) => (x.cancelled ? 'c' : 'ok')), ['ok', 'c', 'ok']);
const mixed = await Promise.all([previewHost.render({ xamlText: '1', sessionId: 'A' }), previewHost.render({ xamlText: '2', sessionId: 'B' }), previewHost.render({ xamlText: '3', sessionId: 'A' })]);
eq('sessions: a newer render of A does not cancel B', mixed.map((x) => (x.cancelled ? 'c' : 'ok')), ['ok', 'ok', 'ok']);
const before = renders(current).length;
const pr = await Promise.all([previewHost.render({ xamlText: 'x', sessionId: 'X' }), previewHost.render({ xamlText: 'bg', sessionId: 'BG', priority: 'background' }), previewHost.render({ xamlText: 'act', sessionId: 'ACT', priority: 'active' })]);
eq('priority: active session is served before the queued background one', [pr.every((x) => x.ok), renders(current).slice(before).map((m) => m.sessionId)], [true, ['X', 'ACT', 'BG']]);
eq('sessions: ids are remembered', previewHost.sessionIds().sort(), ['A', 'ACT', 'B', 'BG', 'X']);
await previewHost.closeSession('BG');
check('closeSession sends the message and forgets the id', current.sent.some((m) => m.type === 'closeSession' && m.sessionId === 'BG') && !previewHost.sessionIds().includes('BG'));
await previewHost.cancel({ targetId: 77 });
eq('cancel sends targetId', current.sent.find((m) => m.type === 'cancel')?.targetId, 77);
await previewHost.hitTest(1, 2, 'A');
eq('hitTest carries the sessionId', current.sent.filter((m) => m.type === 'hitTest').map((m) => m.sessionId), ['A']);
const fonts = await previewHost.listFonts({ projectDir: 'C:\\p' });
eq('listFonts: families + signature', [fonts?.families[0].name, fonts?.signature], ['Vazirmatn', 'sig-9']);
const dg = await previewHost.diagnostics({ fonts: ['X'] });
check('diagnostics: answered by a v2 host', dg?.ok === true);

// crash: the session list survives the restart
let restarted = 0;
previewHost.onRestarted(() => restarted++);
const next = makeFake({ hostProtocol: 2 });
const crashed = current;
current = next;
crashed.crash(1);
await sleep(900);
eq('crash: automatic restart fires onRestarted', [restarted, usePreviewHost.getState().state], [1, 'ready']);
check('crash: session list survives', ['A', 'B', 'X'].every((s) => previewHost.sessionIds().includes(s)));
const afterCrash = await previewHost.render({ xamlText: 'again', sessionId: 'A' });
eq('crash: sessions render again on the fresh host', [afterCrash.ok, renders(next).at(-1)?.sessionId], [true, 'A']);

// error detail is passed through verbatim
await previewHost.stop('test');
current = makeFake({ hostProtocol: 2, renderError: { kind: 'font', message: 'Could not load font', exceptionType: 'System.IO.FileNotFoundException', detail: 'System.Windows.Markup.XamlParseException: boom ← System.IO.FileNotFoundException: Could not load font' } });
const er = await previewHost.render({ xamlText: 'e', sessionId: 'E' });
eq('error: kind/exceptionType/detail preserved', [er.error?.kind, er.error?.exceptionType, /FileNotFoundException: Could not load font$/.test(er.error?.detail ?? '')], ['font', 'System.IO.FileNotFoundException', true]);

// v1 host: everything degrades to the implicit session
await previewHost.stop('test');
current = makeFake({ hostProtocol: 1 });
const v1 = await Promise.all([previewHost.render({ xamlText: 'a', sessionId: 'A' }), previewHost.render({ xamlText: 'b', sessionId: 'B' })]);
eq('v1 host: still renders (sessions share the implicit slot)', v1.map((x) => (x.cancelled ? 'c' : x.ok ? 'ok' : 'bad')), ['ok', 'ok']);
eq('v1 host: sessionId/priority are not sent', renders(current).some((m) => 'sessionId' in m || 'priority' in m), false);
eq('v1 host: negotiated protocol 1, no capabilities', [usePreviewHost.getState().protocol, usePreviewHost.getState().capabilities], [1, []]);
eq('v1 host: listFonts/diagnostics/cancel are unavailable, not errors', [await previewHost.listFonts(), await previewHost.diagnostics(), await previewHost.cancel({ sessionId: 'A' })], [null, null, false]);
await previewHost.closeSession('A');
eq('v1 host: closeSession sends nothing', current.sent.some((m) => m.type === 'closeSession'), false);

// protocol outside 1..2 is refused with the real number
await previewHost.stop('test');
current = makeFake({ hostProtocol: 2, forceProtocol: 3 });
const odd = await previewHost.test();
eq('protocol 3 is refused, message names both sides', [odd.ok, /protocol 3/.test(odd.text), /1–2/.test(odd.text)], [false, true, true]);
await previewHost.stop('test');
current = makeFake({ hostProtocol: 2, forceProtocol: 1 });
const old = await previewHost.test();
eq('protocol 1 host is accepted by the v2 client', old.ok, true);

previewHost.dispose();
setFontLoader(null);
console.log(fail ? `\n${fail} FAILED of ${total}` : `\nall passed (${total} assertions)`);
process.exit(fail ? 1 : 0);
