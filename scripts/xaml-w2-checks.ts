// Usage: node scripts/run-ts-check.mjs scripts/xaml-w2-checks.ts   (W2: modern WPF syntax, context-aware completion, TFM gating)
import { performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import vm from 'node:vm';
import { makeService } from '../tests/checks/xaml/selfChecksService';
import { caret } from '../tests/checks/xaml/checkKit';
import { compileDsl } from '@/features/xaml/catalog/dsl';
import { ENUMS } from '@/features/xaml/catalog/data/enums';
import { elementAt } from '@/features/xaml/parser/queries';
import type { XamlElement } from '@/features/xaml/parser/types';
import { attachedParent, isAttachedApplicable } from '@/features/xaml/service/attached';
import { registerFontProvider } from '@/features/xaml/service/fonts';
import { gridDefinitionsOf, parseGridLengthList } from '@/features/xaml/service/gridLength';
import { resolveWpfMajorFor, setWpfMajorOverride, setWpfMajorResolver, wpfMajorFromTfms } from '@/features/xaml/service/wpfVersion';
import { parseXaml } from '@/features/xaml/parser/parse';
import { validateValue } from '@/features/xaml/service/values';
import { actionById } from '@/features/xaml/x3/refactor/registry';
import { applyChanges, DEFAULT_REF_SETTINGS, type RefCtx, type RefIO } from '@/features/xaml/x3/refactor/types';
import { snippetBody, XAML_SNIPPETS } from '@/features/xaml/x3/snippets/xamlSnippets';

const P = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const D = 'http://schemas.microsoft.com/expression/blend/2008';
const results: { g: string; n: string; err: string | null }[] = [];
const t = (g: string, n: string, f: () => string | null | undefined | boolean): void => {
  let err: string | null = null;
  try {
    const r = f();
    err = r === true || r === null || r === undefined ? null : r === false ? 'expected true' : r;
  } catch (e) {
    err = `threw ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`;
  }
  results.push({ g, n, err });
};
const eq = (a: unknown, b: unknown): string | null => (JSON.stringify(a) === JSON.stringify(b) ? null : `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const has = (l: string[], ...w: string[]): string | null => (w.every((x) => l.includes(x)) ? null : `missing ${w.filter((x) => !l.includes(x)).join(',')} in [${l.slice(0, 12).join(', ')}…]`);
const lacks = (l: string[], ...w: string[]): string | null => (w.every((x) => !l.includes(x)) ? null : `unexpected ${w.filter((x) => l.includes(x)).join(',')}`);

const svc = makeService();
const doc = (body: string, extra = '', open = true): string => `<Window xmlns="${P}" xmlns:x="${X}"${extra}>\n${body}${open ? '' : '</Window>'}`;
const entries = (src: string, s = svc, wrap = true) => {
  const { text, offset } = caret(wrap && !/^<(Window|Application)\s/.test(src) ? doc(src) : src);
  return s.complete(s.parse(text, 1), offset);
};
const labels = (src: string, s = svc, wrap = true): string[] => entries(src, s, wrap).map((e) => e.label);
const codes = (text: string, s = svc): string[] => s.diagnose(s.parse(text, 1)).map((d) => d.code);
const diags = (text: string, s = svc) => s.diagnose(s.parse(text, 1));
const full = (body: string, extra = ''): string => doc(body, extra, false);
const elementWith = (text: string, needle: string): XamlElement => elementAt(parseXaml(text, 1), text.indexOf(needle) + 1) as XamlElement;

// ───────────────── A. Grid shorthand grammar (service/gridLength.ts) ─────────────────
for (const [src, n] of [['*', 1], ['Auto', 1], ['auto', 1], ['AUTO', 1], ['1*, 2*, Auto, *, 300', 5], ['1* 2*', 2], ['2 *', 2], ['2.5*', 1], ['100px', 1], ['1in, 2cm, 3pt', 3], ['.5*', 1], ['0', 1], [' * , * ', 2], ['+5', 1], ['1e2', 1], ['5.', 1], ['Auto,*\n,Auto', 3], ['', 0], ['10PX', 1]] as [string, number][]) {
  t('grammar', `valid ${JSON.stringify(src)}`, () => { const r = parseGridLengthList(src); return r.ok ? eq(r.tokens.length, n) : `rejected: ${r.error}`; });
}
for (const src of ['*,,*', ',*', '*,', '-1', 'abc', '1**', '*px', 'NaN', 'Infinity', '1e', '*, , *', '1,-2', '10 pixels', '1*2']) {
  t('grammar', `invalid ${JSON.stringify(src)}`, () => (parseGridLengthList(src).ok ? 'accepted' : null));
}
t('grammar', 'error position points at the bad token', () => { const r = parseGridLengthList('*, abc, 2*'); return !r.ok && r.start === 3 && r.end === 6 ? null : JSON.stringify(r); });
t('grammar', 'token kinds', () => { const r = parseGridLengthList('Auto, 2*, 40px'); return r.ok ? eq(r.tokens.map((x) => [x.kind, x.value, x.unit ?? '']), [['auto', 1, ''], ['star', 2, ''], ['pixel', 40, 'px']]) : 'bad'; });

// ───────────────── B. gridDefinitionsOf: both forms ─────────────────
{
  const g = (inner: string, attrs = ''): XamlElement => elementWith(full(`<Grid${attrs}>${inner}</Grid>`), '<Grid');
  t('defs', 'attribute form', () => { const d = gridDefinitionsOf(g('', ' ColumnDefinitions="Auto, *, 2*"'), 'Column'); return eq([d.form, d.count, d.lengths], ['attribute', 3, ['Auto', '*', '2*']]); });
  t('defs', 'element form', () => { const d = gridDefinitionsOf(g('<Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition/></Grid.RowDefinitions>'), 'Row'); return eq([d.form, d.count, d.lengths, d.simple], ['elements', 2, ['Auto', '*'], true]); });
  t('defs', 'both forms', () => gridDefinitionsOf(g('<Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions>', ' RowDefinitions="*"'), 'Row').form === 'both');
  t('defs', 'none', () => eq(gridDefinitionsOf(g(''), 'Row').form, 'none'));
  t('defs', 'markup extension → unknown count', () => gridDefinitionsOf(g('', ' ColumnDefinitions="{Binding Cols}"'), 'Column').count === -1);
  t('defs', 'invalid string → unknown count', () => gridDefinitionsOf(g('', ' ColumnDefinitions="*,,*"'), 'Column').count === -1);
  t('defs', 'axes are independent', () => { const el = g('<Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions>', ' ColumnDefinitions="*,*"'); return eq([gridDefinitionsOf(el, 'Row').form, gridDefinitionsOf(el, 'Column').form], ['elements', 'attribute']); });
  t('defs', 'x:Name definition is still counted', () => gridDefinitionsOf(g('<Grid.RowDefinitions><RowDefinition x:Name="r"/></Grid.RowDefinitions>'), 'Row').count === 1);
}

// ───────────────── C. completion of the shorthand (D1, D8) ─────────────────
t('shorthand-completion', 'D1: <Grid | offers ColumnDefinitions and RowDefinitions', () => has(labels('<Grid |'), 'ColumnDefinitions', 'RowDefinitions'));
t('shorthand-completion', 'insert snippet ColumnDefinitions="${1:Auto,*}"', () => { const e = entries('<Grid |').find((x) => x.label === 'ColumnDefinitions'); return e?.isSnippet && e.insertText === 'ColumnDefinitions="${1:Auto,*}"' ? null : JSON.stringify(e?.insertText); });
t('shorthand-completion', 'detail says shorthand + .NET 10', () => /shorthand/.test(entries('<Grid |').find((x) => x.label === 'RowDefinitions')?.detail ?? '') && /\.NET 10/.test(entries('<Grid |').find((x) => x.label === 'RowDefinitions')?.detail ?? ''));
t('shorthand-completion', 'not offered when <Grid.ColumnDefinitions> exists', () => lacks(labels('<Grid ><Grid.ColumnDefinitions/>', svc, true).filter(() => true), 'zzz') ?? lacks(labels('<Grid |><Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions></Grid>'), 'ColumnDefinitions'));
t('shorthand-completion', 'not offered twice once typed', () => lacks(labels('<Grid ColumnDefinitions="*,*" |'), 'ColumnDefinitions'));
t('shorthand-completion', 'not offered on StackPanel', () => lacks(labels('<StackPanel |'), 'ColumnDefinitions'));
t('shorthand-completion', 'value completion: Auto * 2*', () => has(labels('<Grid ColumnDefinitions="|"'), 'Auto', '*', '2*', '1*'));
t('shorthand-completion', 'value completion has pixel numbers', () => has(labels('<Grid RowDefinitions="|"'), '24', '48', '100'));
t('shorthand-completion', 'no {Binding} noise', () => lacks(labels('<Grid ColumnDefinitions="|"'), '{Binding }'));
t('shorthand-completion', 'presets only at the first token', () => has(labels('<Grid ColumnDefinitions="|"'), 'Auto,*,Auto') ?? lacks(labels('<Grid ColumnDefinitions="*,|"'), 'Auto,*,Auto'));
t('shorthand-completion', 'second token: detail counts definitions', () => /column 2 \(1 defined so far\)/.test(entries('<Grid ColumnDefinitions="*, |"').find((e) => e.label === 'Auto')?.detail ?? ''));
t('shorthand-completion', 'rows say row', () => /row 3 \(2 defined so far\)/.test(entries('<Grid RowDefinitions="*,Auto,|"').find((e) => e.label === '*')?.detail ?? ''));
t('shorthand-completion', 'after a number: unit suffixes + star', () => has(labels('<Grid ColumnDefinitions="2|"'), '2*', '2px', '2in', '2cm', '2pt'));
t('shorthand-completion', 'after "100" suffixes of the number only', () => lacks(labels('<Grid ColumnDefinitions="*,100|"'), 'Auto', '24'));
t('shorthand-completion', 'replace range = current token only', () => {
  const src = doc('<Grid ColumnDefinitions="Auto,*|,2*"');
  const { text, offset } = caret(src);
  const e = svc.complete(svc.parse(text, 1), offset).find((x) => x.label === '*');
  return e && text.slice(e.range.start, e.range.end) === '*' ? null : `range=${JSON.stringify(e && text.slice(e.range.start, e.range.end))}`;
});
t('shorthand-completion', 'after =  (no quotes yet) inserts quoted', () => { const e = entries('<Grid ColumnDefinitions=|').find((x) => x.label === 'Auto'); return e?.insertText === '"Auto"' ? null : String(e?.insertText); });
t('shorthand-completion', 'D8: Grid.Column values = 0..count-1 (attribute form)', () => eq(labels('<Grid ColumnDefinitions="*,*,*"><Button Grid.Column="|"/></Grid>'), ['0', '1', '2']));
t('shorthand-completion', 'D8: Grid.Row values (element form)', () => eq(labels('<Grid><Grid.RowDefinitions><RowDefinition/><RowDefinition/></Grid.RowDefinitions><Button Grid.Row="|"/></Grid>'), ['0', '1']));
t('shorthand-completion', 'D8: Grid.Row detail shows length', () => /\(Auto\)/.test(entries('<Grid RowDefinitions="Auto,*"><Button Grid.Row="|"/></Grid>').find((e) => e.label === '0')?.detail ?? ''));
t('shorthand-completion', 'D8: no definitions → 0 only', () => eq(labels('<Grid><Button Grid.Row="|"/></Grid>'), ['0']));
t('shorthand-completion', 'span bounded by remaining cells', () => eq(labels('<Grid ColumnDefinitions="*,*,*,*"><Button Grid.Column="1" Grid.ColumnSpan="|"/></Grid>'), ['1', '2', '3']));
t('shorthand-completion', 'span default start 0', () => eq(labels('<Grid RowDefinitions="*,*"><Button Grid.RowSpan="|"/></Grid>'), ['1', '2']));
t('shorthand-completion', 'Grid.Row value under StackPanel → falls back (no grid values)', () => lacks(labels('<StackPanel><Button Grid.Row="|"/></StackPanel>'), '0'));

// ───────────────── D. diagnostics: shorthand + both-form indexes (D2) ─────────────────
{
  const g = (attrs: string, child = '', inner = ''): string => full(`<Grid ${attrs}>${inner}<Button ${child}/></Grid>`);
  t('shorthand-diag', 'D2: Grid.Column out of range with ColumnDefinitions="*,*"', () => has(codes(g('ColumnDefinitions="*,*"', 'Grid.Column="5"')), 'xaml.gridIndex'));
  t('shorthand-diag', 'D2: message counts 2 columns', () => /\(2 defined\)/.test(diags(g('ColumnDefinitions="*,*"', 'Grid.Column="2"')).find((d) => d.code === 'xaml.gridIndex')?.message ?? ''));
  t('shorthand-diag', 'D2: in range → none', () => lacks(codes(g('ColumnDefinitions="*,*"', 'Grid.Column="1"')), 'xaml.gridIndex'));
  t('shorthand-diag', 'D2: rows shorthand', () => has(codes(g('RowDefinitions="Auto,*,Auto"', 'Grid.Row="3"')), 'xaml.gridIndex'));
  t('shorthand-diag', 'element form still reported', () => has(codes(g('', 'Grid.Row="2"', '<Grid.RowDefinitions><RowDefinition/><RowDefinition/></Grid.RowDefinitions>')), 'xaml.gridIndex'));
  t('shorthand-diag', 'invalid shorthand → no index diagnostic', () => lacks(codes(g('ColumnDefinitions="*,,*"', 'Grid.Column="9"')), 'xaml.gridIndex'));
  t('shorthand-diag', 'markup shorthand → no index diagnostic', () => lacks(codes(g('ColumnDefinitions="{Binding C}"', 'Grid.Column="9"')), 'xaml.gridIndex'));
  t('shorthand-diag', 'both forms → no index diagnostic (duplicate reported instead)', () => lacks(codes(g('ColumnDefinitions="*"', 'Grid.Column="9"', '<Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions>')), 'xaml.gridIndex'));
  t('shorthand-diag', 'invalid token: code + range on the token', () => {
    const text = g('ColumnDefinitions="*, abc, 2*"');
    const d = diags(text).find((x) => x.code === 'xaml.gridShorthandInvalid');
    return d && text.slice(d.range.start, d.range.end) === 'abc' ? null : JSON.stringify(d);
  });
  t('shorthand-diag', 'empty entry', () => has(codes(g('RowDefinitions="*,,*"')), 'xaml.gridShorthandInvalid'));
  t('shorthand-diag', 'negative', () => has(codes(g('RowDefinitions="-1"')), 'xaml.gridShorthandInvalid'));
  t('shorthand-diag', 'valid list → no error', () => lacks(codes(g('ColumnDefinitions="1*, 2*, Auto, *, 300"')), 'xaml.gridShorthandInvalid', 'xaml.invalidValue'));
  t('shorthand-diag', 'markup extension is not validated', () => lacks(codes(g('ColumnDefinitions="{StaticResource Cols}"')), 'xaml.gridShorthandInvalid'));
  t('shorthand-diag', 'duplicate: attribute + property element', () => has(codes(g('ColumnDefinitions="*"', '', '<Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions>')), 'xaml.gridShorthandDuplicate'));
  t('shorthand-diag', 'different axes are not a duplicate', () => lacks(codes(g('ColumnDefinitions="*"', '', '<Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions>')), 'xaml.gridShorthandDuplicate'));
  t('shorthand-diag', 'severity configurable (off)', () => lacks(codes(g('ColumnDefinitions="*,,*"'), makeService({ gridShorthand: 'off' })), 'xaml.gridShorthandInvalid'));
  t('shorthand-diag', 'severity configurable (warning)', () => eq(diags(g('ColumnDefinitions="*,,*"'), makeService({ gridShorthand: 'warning' })).find((d) => d.code === 'xaml.gridShorthandInvalid')?.severity, 'warning'));
  t('shorthand-diag', 'default severity error', () => eq(diags(g('ColumnDefinitions="*,,*"')).find((d) => d.code === 'xaml.gridShorthandInvalid')?.severity, 'error'));
  t('shorthand-diag', 'no unknownAttribute noise for ColumnDefinitions', () => lacks(codes(g('ColumnDefinitions="*,*"')), 'xaml.unknownAttribute'));
  t('shorthand-diag', 'ShowGridLines etc. unaffected', () => lacks(codes(g('ShowGridLines="True"')), 'xaml.invalidValue'));
}

// ───────────────── E. TFM / version gating (WP-D) ─────────────────
for (const [tfms, major] of [[['net8.0-windows'], 8], [['net8.0-windows', 'net10.0-windows'], 10], [['net9.0', 'net8.0-windows'], 8], [['net11.0-windows'], 11], [['net48'], undefined], [['netcoreapp3.1'], 3], [[], undefined], [['net10.0-windows10.0.19041.0'], 10], [['net9.0-windows', 'net10.0'], 9]] as [string[], number | undefined][]) {
  t('tfm', `wpfMajorFromTfms ${JSON.stringify(tfms)}`, () => eq(wpfMajorFromTfms(tfms), major));
}
t('tfm', 'resolveWpfMajorFor uses the registered resolver', () => { setWpfMajorResolver((k) => (k === 'a.xaml' ? 9 : undefined)); const r = [resolveWpfMajorFor('a.xaml'), resolveWpfMajorFor('b.xaml')]; setWpfMajorResolver(null); return eq(r, [9, undefined]); });
t('tfm', 'resolver exceptions are swallowed', () => { setWpfMajorResolver(() => { throw new Error('x'); }); const r = resolveWpfMajorFor('a'); setWpfMajorResolver(null); return eq(r, undefined); });
{
  const text = full('<Grid ColumnDefinitions="*,*"/>');
  const root = full('<Grid/>').replace('<Window ', '<Window ThemeMode="Dark" ');
  t('tfm', 'net8 project: shorthand → warning featureNeedsNet10', () => { setWpfMajorOverride(8); const d = diags(text).find((x) => x.code === 'xaml.featureNeedsNet10'); setWpfMajorOverride(undefined); return eq(d?.severity, 'warning'); });
  t('tfm', 'net9 project: shorthand → still needs 10', () => { setWpfMajorOverride(9); const c = codes(text); setWpfMajorOverride(undefined); return has(c, 'xaml.featureNeedsNet10'); });
  t('tfm', 'net10 project: no diagnostic', () => { setWpfMajorOverride(10); const c = codes(text); setWpfMajorOverride(undefined); return lacks(c, 'xaml.featureNeedsNet10'); });
  t('tfm', 'net11 project: no diagnostic', () => { setWpfMajorOverride(11); const c = codes(text); setWpfMajorOverride(undefined); return lacks(c, 'xaml.featureNeedsNet10'); });
  t('tfm', 'unknown project: hint only', () => { setWpfMajorOverride(null); const d = diags(text).find((x) => x.code === 'xaml.featureNeedsNet10'); setWpfMajorOverride(undefined); return eq(d?.severity, 'hint'); });
  t('tfm', 'configurable off', () => { setWpfMajorOverride(8); const c = codes(text, makeService({ featureNeedsNet: 'off' })); setWpfMajorOverride(undefined); return lacks(c, 'xaml.featureNeedsNet10'); });
  t('tfm', 'ThemeMode on net8 → featureNeedsNet9', () => { setWpfMajorOverride(8); const c = codes(root); setWpfMajorOverride(undefined); return has(c, 'xaml.featureNeedsNet9'); });
  t('tfm', 'ThemeMode on net9 → fine', () => { setWpfMajorOverride(9); const c = codes(root); setWpfMajorOverride(undefined); return lacks(c, 'xaml.featureNeedsNet9'); });
  t('tfm', 'element form never needs net10', () => { setWpfMajorOverride(8); const c = codes(full('<Grid><Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions></Grid>')); setWpfMajorOverride(undefined); return lacks(c, 'xaml.featureNeedsNet10'); });
  t('tfm', 'completion detail warns on net8 (never hidden)', () => { setWpfMajorOverride(8); const e = entries('<Grid |').find((x) => x.label === 'ColumnDefinitions'); setWpfMajorOverride(undefined); return e && /⚠ needs \.NET 10\+/.test(e.detail ?? '') ? null : String(e?.detail); });
  t('tfm', 'completion detail clean on net10', () => { setWpfMajorOverride(10); const e = entries('<Grid |').find((x) => x.label === 'ColumnDefinitions'); setWpfMajorOverride(undefined); return e && !/⚠/.test(e.detail ?? '') ? null : String(e?.detail); });
  t('tfm', 'ThemeMode detail warns on net8', () => { setWpfMajorOverride(8); const { text, offset } = caret(`<Window xmlns="${P}" |`); const e = svc.complete(svc.parse(text, 1), offset).find((x) => x.label === 'ThemeMode'); setWpfMajorOverride(undefined); return e && /⚠ needs \.NET 9\+/.test(e.detail ?? '') ? null : String(e?.detail); });
}

// ───────────────── F. attached-property applicability (D3) ─────────────────
{
  const att = (src: string, who: string) => labels(src).filter((l) => l === who);
  t('attached', 'D3: StackPanel > Button has no Grid.Row / DockPanel.Dock / Canvas.Left', () => lacks(labels('<StackPanel><Button |'), 'Grid.Row', 'Grid.Column', 'DockPanel.Dock', 'Canvas.Left', 'Canvas.Top'));
  t('attached', 'Grid > Button offers Grid.Row/Column/RowSpan/ColumnSpan', () => has(labels('<Grid><Button |'), 'Grid.Row', 'Grid.Column', 'Grid.RowSpan', 'Grid.ColumnSpan'));
  t('attached', 'Grid > Button: no DockPanel.Dock', () => lacks(labels('<Grid><Button |'), 'DockPanel.Dock'));
  t('attached', 'DockPanel > Button offers DockPanel.Dock', () => has(labels('<DockPanel><Button |'), 'DockPanel.Dock'));
  t('attached', 'Canvas > Rectangle offers Canvas.Left..Bottom', () => has(labels('<Canvas><Rectangle |'), 'Canvas.Left', 'Canvas.Top', 'Canvas.Right', 'Canvas.Bottom'));
  t('attached', 'Panel.ZIndex offered on any UIElement child of a panel', () => has(labels('<StackPanel><Button |'), 'Panel.ZIndex'));
  t('attached', 'Panel.ZIndex not offered on a non-UIElement (ColumnDefinition)', () => lacks(labels('<Grid><Grid.ColumnDefinitions><ColumnDefinition |'), 'Panel.ZIndex', 'Grid.Row'));
  t('attached', 'applicable Grid.* sort before others (common group)', () => { const l = entries('<Grid><Button |').sort((a, b) => (a.sortText < b.sortText ? -1 : 1)).slice(0, 16).map((e) => e.label); return l.length ? has(l, 'Grid.Row', 'Grid.Column') ?? null : 'empty'; });
  t('attached', 'typed prefix "Grid." inside StackPanel shows all Grid members, flagged', () => {
    const e = entries('<StackPanel><Button Grid.|').filter((x) => x.label.startsWith('Grid.'));
    return e.length >= 5 && e.every((x) => /not applicable here/.test(x.detail ?? '') || x.label === 'Grid.IsSharedSizeScope') ? null : `${e.length}: ${e.map((x) => x.detail).join('|')}`;
  });
  t('attached', 'typed prefix in a Grid child: flag absent', () => { const e = entries('<Grid><Button Grid.|').find((x) => x.label === 'Grid.Row'); return e && !/not applicable/.test(e.detail ?? '') ? null : String(e?.detail); });
  t('attached', 'not-applicable entries sort last (9…)', () => { const e = entries('<StackPanel><Button Grid.|').find((x) => x.label === 'Grid.Row'); return e?.sortText.startsWith('9') ? null : String(e?.sortText); });
  t('attached', 'Selector.IsSelected on ListBoxItem inside ListBox', () => has(labels('<ListBox><ListBoxItem |'), 'Selector.IsSelected'));
  t('attached', 'Selector.IsSelected not on a Button in a StackPanel', () => lacks(labels('<StackPanel><Button |'), 'Selector.IsSelected'));
  t('attached', 'ToolBar.OverflowMode: child and deep descendant', () => has(labels('<ToolBar><Button |'), 'ToolBar.OverflowMode') ?? has(labels('<ToolBar><StackPanel><Button |'), 'ToolBar.OverflowMode'));
  t('attached', 'ToolBar.OverflowMode hidden outside a ToolBar', () => lacks(labels('<StackPanel><Button |'), 'ToolBar.OverflowMode'));
  t('attached', 'ScrollViewer.* relevant on ListBox, hidden on Button', () => has(labels('<ListBox |'), 'ScrollViewer.HorizontalScrollBarVisibility') ?? lacks(labels('<Button |'), 'ScrollViewer.HorizontalScrollBarVisibility'));
  t('attached', 'VirtualizingPanel.* on ListBox only', () => has(labels('<ListBox |'), 'VirtualizingPanel.IsVirtualizing') ?? lacks(labels('<Button |'), 'VirtualizingPanel.IsVirtualizing'));
  t('attached', 'SpellCheck.IsEnabled: TextBox yes, Button no', () => has(labels('<TextBox |'), 'SpellCheck.IsEnabled') ?? lacks(labels('<Button |'), 'SpellCheck.IsEnabled'));
  t('attached', 'ToolTipService.ToolTip on everything (DependencyObject)', () => has(labels('<StackPanel><Button |'), 'ToolTipService.ToolTip', 'AutomationProperties.Name', 'Validation.ErrorTemplate'));
  t('attached', 'read-only attached (Validation.HasError, AlternationIndex) are never attributes', () => lacks(labels('<ListBox><ListBoxItem |'), 'Validation.HasError', 'ItemsControl.AlternationIndex', 'Selector.IsSelectionActive'));
  t('attached', 'JumpList.JumpList: Application yes, Window no', () => has(labels(`<Application xmlns="${P}" |`, svc, false), 'JumpList.JumpList') ?? lacks(labels('<Button |'), 'JumpList.JumpList'));
  t('attached', 'WindowChrome.WindowChrome: Window root only', () => has(labels(`<Window xmlns="${P}" |`, svc, false), 'WindowChrome.WindowChrome') ?? lacks(labels('<Button |'), 'WindowChrome.WindowChrome'));
  t('attached', 'unknown parent (3rd-party panel) → everything offered', () => has(labels(`<Window xmlns="${P}" xmlns:local="clr-namespace:My">\n<local:MyPanel><Button |`, svc, false), 'Grid.Row', 'DockPanel.Dock'));
  t('attached', 'template root (parent is DataTemplate) → offered', () => has(labels('<DataTemplate><Button |'), 'Grid.Row'));
  t('attached', 'item inside <StackPanel.Children> is judged by StackPanel', () => lacks(labels('<StackPanel><StackPanel.Children><Button |'), 'Grid.Row'));
  t('attached', 'item inside <Grid.Children> is judged by Grid', () => has(labels('<Grid><Grid.Children><Button |'), 'Grid.Row'));
  t('attached', 'attributes of a root element: attached ToolTipService fine, Grid.Row absent', () => lacks(labels(`<Window xmlns="${P}" |`, svc, false), 'Grid.Row'));
  const text = full('<StackPanel><Button Grid.Row="1"/></StackPanel><Grid><Button Grid.Row="1" Grid.Column="0"/></Grid><DockPanel><Button DockPanel.Dock="Top"/></DockPanel><Canvas><Button Canvas.Left="1"/></Canvas>');
  const dd = diags(text).filter((d) => d.code === 'xaml.attachedNotApplicable');
  t('attached', 'diagnostic exactly once (StackPanel > Button Grid.Row)', () => eq(dd.length, 1));
  t('attached', 'diagnostic severity default hint', () => eq(dd[0]?.severity, 'hint'));
  t('attached', 'diagnostic range = attribute name', () => eq(text.slice(dd[0].range.start, dd[0].range.end), 'Grid.Row'));
  t('attached', 'diagnostic message explains', () => /direct children of a Grid/.test(dd[0]?.message ?? ''));
  t('attached', 'configurable → warning', () => eq(diags(text, makeService({ attachedNotApplicable: 'warning' })).find((d) => d.code === 'xaml.attachedNotApplicable')?.severity, 'warning'));
  t('attached', 'configurable → off', () => lacks(codes(text, makeService({ attachedNotApplicable: 'off' })), 'xaml.attachedNotApplicable'));
  for (const [name, body] of [
    ['Style Setter', '<Window.Resources><Style TargetType="Button"><Setter Property="Grid.Row" Value="1"/></Style></Window.Resources>'],
    ['DataTemplate root', '<Window.Resources><DataTemplate x:Key="t"><Button Grid.Row="1"/></DataTemplate></Window.Resources>'],
    ['ControlTemplate root', '<Window.Resources><ControlTemplate x:Key="t"><Button Grid.Row="1"/></ControlTemplate></Window.Resources>'],
    ['ResourceDictionary item', '<Window.Resources><Button x:Key="b" Grid.Row="1"/></Window.Resources>'],
    ['Setter.Value element', '<Window.Resources><Style TargetType="Button"><Setter Property="Content"><Setter.Value><Button Grid.Row="1"/></Setter.Value></Setter></Style></Window.Resources>'],
    ['ItemsPanelTemplate Grid child', '<ListBox><ListBox.ItemsPanel><ItemsPanelTemplate><Grid><Button Grid.Row="1"/></Grid></ItemsPanelTemplate></ListBox.ItemsPanel></ListBox>'],
    ['Storyboard.TargetName on animation', '<Window.Resources><Storyboard x:Key="s"><DoubleAnimation Storyboard.TargetName="a" Storyboard.TargetProperty="Opacity"/></Storyboard></Window.Resources>'],
    ['unknown parent type', '<local:Panel2><Button Grid.Row="1"/></local:Panel2>'],
    ['ToolBar descendant', '<ToolBar><StackPanel><Button ToolBar.OverflowMode="Never"/></StackPanel></ToolBar>'],
    ['ToolTipService anywhere', '<StackPanel><Button ToolTipService.ToolTip="x"/></StackPanel>'],
    ['Panel.ZIndex under StackPanel', '<StackPanel><Button Panel.ZIndex="2"/></StackPanel>'],
  ] as [string, string][]) {
    t('attached-fp', `no false positive: ${name}`, () => lacks(codes(full(body, ' xmlns:local="clr-namespace:My"')), 'xaml.attachedNotApplicable'));
  }
  t('attached-unit', 'isAttachedApplicable(Grid.Row, Button in StackPanel) = false', () => { const tx = full('<StackPanel><Button/></StackPanel>'); const el = elementWith(tx, '<Button'); return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'Row')!, el, attachedParent(svc.catalog, el)) === false; });
  t('attached-unit', 'isAttachedApplicable(Grid.Row, Button in Grid) = true', () => { const tx = full('<Grid><Button/></Grid>'); const el = elementWith(tx, '<Button'); return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'Row')!, el) === true; });
  t('attached-unit', 'isAttachedApplicable(Grid.Row, UserControl root) = true (unknown parent)', () => { const tx = `<UserControl xmlns="${P}"><Button/></UserControl>`; return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'Row')!, elementWith(tx, '<UserControl')) === true; });
  t('attached-unit', 'isAttachedApplicable(Grid.Row, Window root) = false (a Window has no parent)', () => { const tx = full('<Button/>'); return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'Row')!, elementWith(tx, '<Window')) === false; });
  t('attached-unit', 'derived panel (UniformGrid is not a Grid)', () => { const tx = full('<UniformGrid><Button/></UniformGrid>'); const el = elementWith(tx, '<Button'); return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'Row')!, el) === false; });
  t('attached-unit', 'IsSharedSizeScope: UIElement target only', () => { const tx = full('<StackPanel><Button/></StackPanel>'); const el = elementWith(tx, '<StackPanel'); return isAttachedApplicable(svc.catalog, svc.catalog.attachedProp('Grid', 'IsSharedSizeScope')!, el) === true; });
  void att;
}

// ───────────────── G. context bugs (D4, D5, D6, D7) ─────────────────
{
  const w = labels('<Window.|');
  t('context', 'D4: <Window.| only property elements of Window', () => w.length > 0 && w.length < 60 && w.every((l) => l.startsWith('Window.')) ? null : `${w.length}`);
  t('context', 'D4: <Window.| has Resources + TaskbarItemInfo + Content-ish', () => has(w, 'Window.Resources', 'Window.TaskbarItemInfo'));
  t('context', 'D4: <Window.| leaks no type names', () => lacks(w, 'Button', 'Grid', 'StackPanel'));
  t('context', 'D4: <Window.| omits scalar props (Title)', () => lacks(w, 'Window.Title', 'Window.Width'));
  t('context', 'D4: <Grid.| inside Grid → definitions', () => has(labels('<Grid><Grid.|'), 'Grid.ColumnDefinitions', 'Grid.RowDefinitions'));
  t('context', 'D4: <Grid.| legal attached element flagged when not applicable', () => /not applicable/.test(entries('<StackPanel><Grid.|').find((e) => e.label === 'Grid.Row')?.detail ?? ''));
  t('context', 'D4: <Button.| inside Button → Content-ish', () => has(labels('<Button><Button.|'), 'Button.Content', 'Button.ToolTip'));
  t('context', 'D4: unknown owner → nothing', () => eq(labels('<Foo.|'), []));
  t('context', 'D4: owner prefix kept (local:Foo.)', () => eq(labels(`<Window xmlns="${P}" xmlns:local="clr-namespace:My">\n<local:Foo.|`, svc, false), []));
  t('context', 'property element used already is not offered again', () => lacks(labels('<Window.Resources/><Window.|'), 'Window.Resources'));
  t('context', 'Window.Resources first among child suggestions', () => { const e = entries('<|', svc, true).sort((a, b) => (a.sortText < b.sortText ? -1 : 1)); return eq(e[0].label, 'Window.Resources'); });
  t('context', 'Grid.RowDefinitions first inside <Grid>', () => { const e = entries('<Grid><|').sort((a, b) => (a.sortText < b.sortText ? -1 : 1)); return /^Grid\.(Resources|ColumnDefinitions|RowDefinitions)$/.test(e[0].label) ? null : e[0].label; });
  t('context', 'read-only DP never a property element', () => lacks(labels('<Button><|'), 'Button.IsMouseOver'));
  const trig = (tail: string, wrapAttr = 'TargetType="Button"') => labels(`<Window.Resources><Style ${wrapAttr}><Style.Triggers>${tail}`);
  t('context', 'D4: Trigger Property in Style.Triggers lists IsMouseOver / IsPressed', () => has(trig('<Trigger Property="|"'), 'IsMouseOver', 'IsPressed', 'IsKeyboardFocused', 'IsEnabled'));
  t('context', 'Trigger detail marks read-only DPs', () => /read-only DP/.test(entries('<Window.Resources><Style TargetType="Button"><Style.Triggers><Trigger Property="|"').find((e) => e.label === 'IsPressed')?.detail ?? ''));
  t('context', 'Trigger: {x:Type Button} form', () => has(trig('<Trigger Property="|"', 'TargetType="{x:Type Button}"'), 'IsPressed'));
  t('context', 'Trigger: ListBoxItem target has IsSelected, not IsPressed', () => has(trig('<Trigger Property="|"', 'TargetType="ListBoxItem"'), 'IsSelected', 'IsMouseOver') ?? lacks(trig('<Trigger Property="|"', 'TargetType="ListBoxItem"'), 'IsPressed'));
  t('context', 'Trigger: ItemsControl HasItems', () => has(trig('<Trigger Property="|"', 'TargetType="ListBox"'), 'HasItems'));
  t('context', 'MultiTrigger Condition Property', () => has(trig('<MultiTrigger><MultiTrigger.Conditions><Condition Property="|"'), 'IsMouseOver', 'IsPressed'));
  t('context', 'Setter Property excludes read-only DPs', () => lacks(labels('<Window.Resources><Style TargetType="Button"><Setter Property="|"'), 'IsMouseOver', 'IsPressed'));
  t('context', 'Setter Property keeps settable props', () => has(labels('<Window.Resources><Style TargetType="Button"><Setter Property="|"'), 'Background', 'IsEnabled', 'Margin'));
  t('context', 'Setter Property attached are filtered by target (no Grid.Row noise?)', () => lacks(labels('<Window.Resources><Style TargetType="Button"><Setter Property="|"'), 'SpellCheck.IsEnabled', 'JumpList.JumpList', 'ToolBar.IsOverflowItem'));
  t('context', 'Setter Value follows the property', () => has(labels('<Window.Resources><Style TargetType="Button"><Setter Property="IsEnabled" Value="|"'), 'True', 'False'));
  t('context', 'ControlTemplate TargetType + ControlTemplate.Triggers', () => has(labels('<Window.Resources><ControlTemplate TargetType="ListBoxItem"><ControlTemplate.Triggers><Trigger Property="|"'), 'IsSelected', 'IsMouseOver'));
  const tpl = '<Window.Resources><ControlTemplate TargetType="Button"><Border x:Name="bd" Background="Red"/><TextBlock Name="tb"/><ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True">';
  t('context', 'Setter TargetName → names inside the template', () => has(labels(`${tpl}<Setter TargetName="|"`), 'bd', 'tb'));
  t('context', 'Setter TargetName + Property → properties of the NAMED element', () => has(labels(`${tpl}<Setter TargetName="bd" Property="|"`), 'CornerRadius', 'BorderBrush') ?? lacks(labels(`${tpl}<Setter TargetName="bd" Property="|"`), 'Content'));
  t('context', 'Trigger SourceName completion', () => has(labels('<Window.Resources><ControlTemplate TargetType="Button"><Border x:Name="bd"/><ControlTemplate.Triggers><Trigger SourceName="|"'), 'bd'));
  t('context', 'DataTemplate DataType triggers (catalog type)', () => has(labels('<Window.Resources><DataTemplate DataType="Button"><DataTemplate.Triggers><Trigger Property="|"'), 'IsPressed'));
  t('context', 'BasedOn chain in the same document', () => has(labels('<Window.Resources><Style x:Key="B" TargetType="Button"/><Style BasedOn="{StaticResource B}"><Style.Triggers><Trigger Property="|"'), 'IsPressed'));
  t('context', 'BasedOn cycle terminates', () => eq(labels('<Window.Resources><Style x:Key="A" BasedOn="{StaticResource A}"><Style.Triggers><Trigger Property="|"'), []));
  t('context', 'EventTrigger RoutedEvent lists target events', () => has(labels('<Window.Resources><Style TargetType="Button"><Style.Triggers><EventTrigger RoutedEvent="|"'), 'Click'));
  const dx = (src: string, extra = ` xmlns:d="${D}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="d"`) => labels(src, svc, true).length ? labels(doc(src, extra), svc, false) : [];
  t('context', 'D4: d: props offered with nothing typed', () => has(dx('<Grid |'), 'd:Background', 'd:Visibility', 'd:DataContext'));
  t('context', 'd:ItemsSource / d:Text on matching types', () => has(dx('<ListBox |'), 'd:ItemsSource') ?? has(dx('<TextBox |'), 'd:Text'));
  t('context', 'd:ItemsSource absent on Button', () => lacks(dx('<Button |'), 'd:ItemsSource'));
  t('context', 'd:IsDataSource / d:LayoutOverrides directives', () => has(labels(doc('<Grid |', ` xmlns:d="${D}"`), svc, false), 'd:LayoutOverrides', 'd:IsHidden'));
  t('context', 'no d: members when d is not declared', () => eq(labels('<Grid |').filter((l) => l.startsWith('d:')), []));
  t('context', 'mc:Ignorable value suggests d + declared prefixes', () => has(labels(`<Window xmlns="${P}" xmlns:d="${D}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:local="clr-namespace:My" mc:Ignorable="|"`, svc, false), 'd', 'local'));
  t('context', 'mc:Ignorable second token skips already listed', () => lacks(labels(`<Window xmlns="${P}" xmlns:d="${D}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:local="clr-namespace:My" mc:Ignorable="d |"`, svc, false), 'd'));
  t('context', 'D5: ThemeMode on Window', () => has(labels(`<Window xmlns="${P}" |`, svc, false), 'ThemeMode'));
  t('context', 'D5: ThemeMode on Application', () => has(labels(`<Application xmlns="${P}" |`, svc, false), 'ThemeMode'));
  t('context', 'D5: ThemeMode values None Light Dark System', () => has(labels(`<Window xmlns="${P}" ThemeMode="|"`, svc, false), 'None', 'Light', 'Dark', 'System'));
  t('context', 'D5: ThemeMode enum validated', () => has(codes(`<Window xmlns="${P}" ThemeMode="Blue"></Window>`), 'xaml.invalidValue'));
  t('context', 'D5: ThemeMode="Dark" valid', () => lacks(codes(`<Window xmlns="${P}" ThemeMode="Dark"></Window>`), 'xaml.invalidValue'));
  t('context', 'D5: Slider.IsMoveToPointEnabled', () => has(labels('<Slider |'), 'IsMoveToPointEnabled'));
  t('context', 'D5: DataGrid RowDetailsVisibilityMode', () => has(labels('<DataGrid |'), 'RowDetailsVisibilityMode') ?? has(labels('<DataGrid RowDetailsVisibilityMode="|"'), 'VisibleWhenSelected'));
  t('context', 'D5: GroupStyle on ItemsControl', () => has(labels('<ListBox><ListBox.|'), 'ListBox.GroupStyle'));
  t('context', 'D5: new element types are completed', () => has(labels('<Grid><|'), 'InkCanvas', 'FlowDocumentReader', 'FlowDocumentScrollViewer', 'FlowDocumentPageViewer', 'DocumentViewer', 'Thumb', 'TickBar', 'ResizeGrip', 'AdornerDecorator', 'Track', 'Table', 'List'));
  t('context', 'D5: TaskbarItemInfo contents', () => has(labels('<Window.TaskbarItemInfo><|'), 'TaskbarItemInfo') ?? has(labels('<TaskbarItemInfo |'), 'ProgressState', 'ProgressValue'));
  t('context', 'D5: ThumbButtonInfo / WindowChrome / JumpList types', () => has(labels('<TaskbarItemInfo.ThumbButtonInfos><|'), 'ThumbButtonInfo') ?? has(labels('<WindowChrome |'), 'CaptionHeight'));
  t('context', 'D5: InkCanvas gets Canvas-like attached on children', () => has(labels('<InkCanvas><Button |'), 'InkCanvas.Left') ?? lacks(labels('<Canvas><Button |'), 'InkCanvas.Left'));
  t('context', 'D5: SystemColors accent statics', () => has(labels('<Border Background="{x:Static SystemColors.|"'), 'SystemColors.AccentColor', 'SystemColors.AccentColorBrush', 'SystemColors.AccentColorLight1', 'SystemColors.AccentColorDark3', 'SystemColors.AccentColorBrushKey'));
  t('context', 'D5: Fluent dictionary Source value', () => labels('<ResourceDictionary Source="|"').some((l) => l.includes('PresentationFramework.Fluent;component/Themes/Fluent.xaml')) );
  t('context', 'D5: Fluent in MergedDictionaries', () => labels('<Window.Resources><ResourceDictionary><ResourceDictionary.MergedDictionaries><ResourceDictionary Source="|"').some((l) => l.endsWith('Fluent.Dark.xaml')));
  t('context', 'D7: FontFamily static fallback', () => has(labels('<TextBlock FontFamily="|"'), 'Segoe UI', 'Consolas'));
  t('context', 'D7: registerFontProvider supplies installed fonts', () => { const d = registerFontProvider(() => ['Zz Installed', 'Yy Font']); const l = labels('<TextBlock FontFamily="|"'); d.dispose(); return has(l, 'Zz Installed', 'Yy Font') ?? lacks(l, 'Consolas'); });
  t('context', 'D7: provider disposed → fallback', () => has(labels('<TextBlock FontFamily="|"'), 'Segoe UI'));
  t('context', 'D7: provider failure falls back', () => { const d = registerFontProvider(() => { throw new Error('x'); }); const l = labels('<TextBlock FontFamily="|"'); d.dispose(); return has(l, 'Segoe UI'); });
  t('context', 'Image Source asks for image files only', () => { const asked: string[][] = []; const { text, offset } = caret(doc('<Image Source="|"')); svc.complete(svc.parse(text, 1), offset, { files: (e) => (asked.push(e), ['a.png']) }); return asked.length && asked[0].includes('png') && !asked[0].includes('xaml') && !asked[0].includes('mp3') ? null : JSON.stringify(asked); });
  t('context', 'Window Icon asks for image files only', () => { const asked: string[][] = []; const { text, offset } = caret(`<Window xmlns="${P}" Icon="|"`); svc.complete(svc.parse(text, 1), offset, { files: (e) => (asked.push(e), []) }); return asked.length && !asked[0].includes('xaml') ? null : JSON.stringify(asked); });
  t('context', 'Panel.ZIndex / Canvas.Left numeric hints', () => has(labels('<Canvas><Button Panel.ZIndex="|"'), '1', '10') ?? has(labels('<Canvas><Button Canvas.Left="|"'), '0', '100'));
  t('context', 'DockPanel.Dock enum values', () => has(labels('<DockPanel><Button DockPanel.Dock="|"'), 'Left', 'Top', 'Right', 'Bottom'));
}

// ───────────────── H. grouping, common sets, hover, deprecated ─────────────────
{
  const sorted = (src: string) => entries(src).sort((a, b) => (a.sortText < b.sortText ? -1 : 1));
  t('groups', 'D6: Button common set first (Content, Command, Click…)', () => has(sorted('<Button |').slice(0, 10).map((e) => e.label), 'Content', 'Command', 'Click', 'x:Name'));
  t('groups', 'TextBox common set (Text, TextWrapping, AcceptsReturn, MaxLength, IsReadOnly)', () => has(sorted('<TextBox |').slice(0, 10).map((e) => e.label), 'Text', 'TextWrapping', 'AcceptsReturn', 'MaxLength', 'IsReadOnly'));
  t('groups', 'Button common does not contain TextWrapping', () => lacks(sorted('<Button |').slice(0, 10).map((e) => e.label), 'TextWrapping'));
  t('groups', 'Window common: Title first-ish', () => has(entries(`<Window xmlns="${P}" |`, svc, false).sort((a, b) => (a.sortText < b.sortText ? -1 : 1)).slice(0, 12).map((e) => e.label), 'Title', 'Height', 'Width') );
  t('groups', 'common falls back to the global set for types without @common', () => has(sorted('<Canvas |').slice(0, 12).map((e) => e.label), 'x:Name'));
  t('groups', 'common order follows the DSL order', () => { const l = sorted('<Button |').map((e) => e.label); return l.indexOf('Content') < l.indexOf('Command') && l.indexOf('Command') < l.indexOf('Click') ? null : l.slice(0, 8).join(','); });
  t('groups', 'events sort after properties', () => { const e = entries('<Button |'); const loaded = e.find((x) => x.label === 'Loaded')!; const bg = e.find((x) => x.label === 'Background')!; return loaded.sortText > bg.sortText ? null : `${loaded.sortText} vs ${bg.sortText}`; });
  t('groups', 'layout group before appearance before behavior', () => { const e = entries('<Button |'); const s = (n: string) => e.find((x) => x.label === n)!.sortText; return s('Padding') < s('Background') && s('Background') < s('Focusable') ? null : `${s('Padding')} ${s('Background')} ${s('Focusable')}`; });
  t('groups', 'data group present for ItemsSource', () => entries('<ListBox |').find((x) => x.label === 'ItemStringFormat')?.sortText.startsWith('4') === true);
  t('groups', 'directives group after events', () => { const e = entries('<Button |'); return e.find((x) => x.label === 'x:Uid')!.sortText > e.find((x) => x.label === 'Loaded')!.sortText ? null : 'order'; });
  t('groups', 'detail shows declaring type (from Control)', () => /from Control/.test(entries('<Button |').find((e) => e.label === 'Background')?.detail ?? ''));
  t('groups', 'own member detail has no "from"', () => !/from/.test(entries('<Button |').find((e) => e.label === 'IsDefault')?.detail ?? 'from'));
  t('groups', 'event detail shows args', () => /⚡ event \(RoutedEventArgs\)/.test(entries('<Button |').find((e) => e.label === 'Click')?.detail ?? ''));
  t('groups', 'read-only DP never offered as attribute', () => lacks(labels('<Button |'), 'IsMouseOver', 'IsPressed', 'ActualWidth', 'HasItems'));
  t('groups', 'obsolete member → deprecated flag; hidden member → excluded', () => {
    const s2 = makeService();
    s2.catalog.add({ types: [{ name: 'Old', ns: 'presentation', kind: 'control', base: 'Control', props: { Legacy: { type: 'string', obsolete: true }, Secret: { type: 'string', hidden: true }, Fine: { type: 'string' } } }] });
    const e = entries('<Old |', s2);
    return e.find((x) => x.label === 'Legacy')?.deprecated === true && !e.some((x) => x.label === 'Secret') && e.find((x) => x.label === 'Fine')?.deprecated !== true ? null : 'flags';
  });
  const hover = (src: string): string => { const { text, offset } = caret(doc(src)); return svc.hover(svc.parse(text, 1), offset)?.markdown ?? ''; };
  t('hover', 'ColumnDefinitions attribute hover documents the grammar', () => /String shorthand/.test(hover('<Grid Column|Definitions="*,*"/>')) && /ColumnDefinition Width="\*"/.test(hover('<Grid Column|Definitions="*,*"/>')));
  t('hover', 'hover mentions .NET 10', () => /\.NET 10/.test(hover('<Grid Row|Definitions="*"/>')));
  t('hover', 'hover on shorthand value shows expanded XML', () => /2 columns/.test(hover('<Grid ColumnDefinitions="Auto,|*"/>')) && /<Grid\.ColumnDefinitions>/.test(hover('<Grid ColumnDefinitions="Auto,|*"/>')));
  t('hover', 'hover on invalid value shows the problem', () => /⚠/.test(hover('<Grid ColumnDefinitions="*,|,"/>')));
  t('hover', 'Grid.Row hover: direct children of Grid', () => /direct children\*\* of \*\*Grid|direct children of \*\*Grid\*\*/.test(hover('<Grid><Button Grid.R|ow="1"/></Grid>')));
  t('hover', 'ThemeMode hover: .NET 9', () => { const { text, offset } = caret(`<Window xmlns="${P}" Theme|Mode="Dark"/>`); return /\.NET 9/.test(svc.hover(svc.parse(text, 1), offset)?.markdown ?? ''); });
}

// ───────────────── I. refactorings ─────────────────
{
  const mk = (src: string, settings = DEFAULT_REF_SETTINGS, tfms?: string[]): RefCtx => {
    const i = src.indexOf('|');
    const text = src.slice(0, i) + src.slice(i + 1);
    return { path: '/p/A.xaml', text, doc: parseXaml(text, 1), start: i, end: i, eol: '\n', unit: '    ', settings, project: tfms ? ({ info: { tfms } } as never) : undefined };
  };
  const io: RefIO = { ask: async (o) => o.initial, pick: async (_t, items) => items[0].value };
  const run = async (id: string, ctx: RefCtx): Promise<string | null> => {
    const a = actionById(id)!;
    if (!a.available(ctx)) return null;
    const plan = await a.plan(ctx, io);
    return plan && plan.changes.length ? applyChanges(ctx.text, plan.changes) : null;
  };
  const W = (inner: string, attrs = ''): string => `<Window ${`xmlns="${P}" xmlns:x="${X}"`}>\n    <Grid${attrs}>\n${inner}\n    </Grid>\n</Window>\n`;
  const ELEM = W('        <Grid.RowDefinitions>\n            <RowDefinition Height="Auto" />\n            <RowDefinition Height="*" />\n        </Grid.RowDefinitions>\n        <Grid.ColumnDefinitions>\n            <ColumnDefinition Width="2*" />\n            <ColumnDefinition />\n            <ColumnDefinition Width="100" />\n        </Grid.ColumnDefinitions>\n        <TextBlock Grid.Row="1"/>');
  t('refactor', 'to-shorthand available on a convertible Grid', async () => null);
  results.pop();
  const pending: Promise<void>[] = [];
  const at = (s: string): string => s.replace('<Grid', '<|Grid');
  const aT = async (name: string, f: () => Promise<string | null>): Promise<void> => { try { results.push({ g: 'refactor', n: name, err: await f() }); } catch (e) { results.push({ g: 'refactor', n: name, err: `threw ${(e as Error).message}` }); } };
  pending.push(
    aT('convert: elements → attributes (text preserved)', async () => {
      const out = await run('xaml.gridToShorthand', mk(at(ELEM)));
      return out && out.includes('<Grid ColumnDefinitions="2*,*,100" RowDefinitions="Auto,*">') && !out.includes('RowDefinition ') && out.includes('<TextBlock Grid.Row="1"/>') ? null : out;
    }),
    aT('convert: result parses without errors', async () => { const out = await run('xaml.gridToShorthand', mk(at(ELEM))); return out && parseXaml(out, 1).diagnostics.filter((d) => d.severity === 'error').length === 0 ? null : 'errors'; }),
    aT('convert: result has no gridShorthand diagnostics', async () => { const out = await run('xaml.gridToShorthand', mk(at(ELEM))); return out && !codes(out).some((c) => c.startsWith('xaml.gridShorthand')) ? null : 'diag'; }),
    aT('convert → index diagnostics still work', async () => { const out = (await run('xaml.gridToShorthand', mk(at(ELEM))))!; return codes(out.replace('Grid.Row="1"', 'Grid.Row="5"')).includes('xaml.gridIndex') ? null : 'no gridIndex'; }),
    aT('convert: x:Name blocks (not available) + explanation', async () => {
      const c = mk(at(W('        <Grid.RowDefinitions><RowDefinition x:Name="r1" Height="*"/></Grid.RowDefinitions>')));
      const a = actionById('xaml.gridToShorthand')!;
      return !a.available(c) && /x:Name/.test(a.explain?.(c) ?? '') ? null : `${a.available(c)} ${a.explain?.(c)}`;
    }),
    aT('convert: MinWidth blocks', async () => { const c = mk(at(W('        <Grid.ColumnDefinitions><ColumnDefinition Width="*" MinWidth="20"/></Grid.ColumnDefinitions>'))); return !actionById('xaml.gridToShorthand')!.available(c) && /MinWidth/.test(actionById('xaml.gridToShorthand')!.explain!(c) ?? '') ? null : 'avail'; }),
    aT('convert: SharedSizeGroup blocks', async () => !actionById('xaml.gridToShorthand')!.available(mk(at(W('        <Grid.ColumnDefinitions><ColumnDefinition SharedSizeGroup="a"/></Grid.ColumnDefinitions>')))) ? null : 'avail'),
    aT('convert: comments block', async () => { const c = mk(at(W('        <Grid.RowDefinitions><!-- x --><RowDefinition/></Grid.RowDefinitions>'))); return !actionById('xaml.gridToShorthand')!.available(c) && /comments/.test(actionById('xaml.gridToShorthand')!.explain!(c) ?? '') ? null : 'avail'; }),
    aT('convert: one convertible axis + one blocked axis → converts the good one', async () => {
      const out = await run('xaml.gridToShorthand', mk(at(W('        <Grid.RowDefinitions><RowDefinition Height="Auto"/></Grid.RowDefinitions>\n        <Grid.ColumnDefinitions><ColumnDefinition x:Name="c"/></Grid.ColumnDefinitions>'))));
      return out && out.includes('RowDefinitions="Auto"') && out.includes('<Grid.ColumnDefinitions>') ? null : out;
    }),
    aT('convert: not offered for shorthand grids', async () => (await run('xaml.gridToShorthand', mk(at(W('', ' ColumnDefinitions="*,*"'))))) === null ? null : 'offered'),
    aT('convert: normalises 1* and auto', async () => { const out = await run('xaml.gridToShorthand', mk(at(W('        <Grid.RowDefinitions><RowDefinition Height="auto"/><RowDefinition Height="1*"/></Grid.RowDefinitions>')))); return out?.includes('RowDefinitions="Auto,*"') ? null : out; }),
    aT('expand: attributes → elements', async () => {
      const out = await run('xaml.gridExpandShorthand', mk(at(W('        <TextBlock/>', ' ColumnDefinitions="Auto, 2*" RowDefinitions="*"'))));
      return out && out.includes('<ColumnDefinition Width="Auto" />') && out.includes('<ColumnDefinition Width="2*" />') && out.includes('<RowDefinition Height="*" />') && !/ColumnDefinitions="/.test(out) ? null : out;
    }),
    aT('expand: result parses and indexes by element form', async () => { const out = (await run('xaml.gridExpandShorthand', mk(at(W('        <TextBlock Grid.Column="3"/>', ' ColumnDefinitions="*,*"')))))!; return parseXaml(out, 1).diagnostics.every((d) => d.severity !== 'error') && codes(out).includes('xaml.gridIndex') ? null : out; }),
    aT('expand: self-closing grid', async () => {
      const out = await run('xaml.gridExpandShorthand', mk(`<Window xmlns="${P}">\n    <|Grid ColumnDefinitions="*,*"/>\n</Window>`));
      return out && out.includes('</Grid>') && out.includes('<ColumnDefinition Width="*" />') && parseXaml(out, 1).diagnostics.every((d) => d.severity !== 'error') ? null : out;
    }),
    aT('expand: not offered for element-form grids', async () => (await run('xaml.gridExpandShorthand', mk(at(ELEM)))) === null ? null : 'offered'),
    aT('round trip expand → convert keeps lengths', async () => {
      const a = (await run('xaml.gridExpandShorthand', mk(at(W('        <TextBlock/>', ' ColumnDefinitions="Auto,2*,100"')))))!;
      const b = await run('xaml.gridToShorthand', mk(at(a)));
      return b && b.includes('ColumnDefinitions="Auto,2*,100"') ? null : b;
    }),
    aT('addMissing: extends the shorthand string', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Column="2"/>', ' ColumnDefinitions="*"')))); return out?.includes('ColumnDefinitions="*,*,*"') ? null : out; }),
    aT('addMissing: nothing to do when shorthand is large enough', async () => (await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Column="1"/>', ' ColumnDefinitions="*,*"'))))) === null ? null : 'offered'),
    aT('addMissing: none → element block when pref never', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Row="1"/>')), { ...DEFAULT_REF_SETTINGS, preferGridShorthand: 'never' })); return out?.includes('<Grid.RowDefinitions>') ? null : out; }),
    aT('addMissing: none → shorthand when pref always', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Row="1"/>')), { ...DEFAULT_REF_SETTINGS, preferGridShorthand: 'always' })); return out?.includes('RowDefinitions="*,*"') && !out.includes('<RowDefinition ') ? null : out; }),
    aT('auto + net10 project → shorthand', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Row="1"/>')), DEFAULT_REF_SETTINGS, ['net10.0-windows'])); return out?.includes('RowDefinitions="*,*"') ? null : out; }),
    aT('auto + net8 project → elements', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Row="1"/>')), DEFAULT_REF_SETTINGS, ['net8.0-windows'])); return out?.includes('<Grid.RowDefinitions>') ? null : out; }),
    aT('auto + unknown project → elements (safe)', async () => { const out = await run('xaml.addMissingGridDefinitions', mk(at(W('        <TextBlock Grid.Row="1"/>')))); return out?.includes('<Grid.RowDefinitions>') ? null : out; }),
    aT('insertGridDefinitions with shorthand preference', async () => { const out = await run('xaml.insertGridDefinitions', mk(at(W('        <TextBlock/>')), { ...DEFAULT_REF_SETTINGS, preferGridShorthand: 'always' })); return out?.includes('RowDefinitions="Auto,*"') && out.includes('ColumnDefinitions="*,*"') ? null : out; }),
    aT('insertGridDefinitions is not offered when both axes exist (shorthand counts)', async () => (await run('xaml.insertGridDefinitions', mk(at(W('', ' ColumnDefinitions="*" RowDefinitions="*"'))))) === null ? null : 'offered'),
  );
  Promise.all(pending);
  t('snippets', 'shorthand snippet body (grid2x2)', () => { const s = XAML_SNIPPETS.find((x) => x.prefix === 'grid2x2')!; const b = snippetBody(s, true); return /<Grid ColumnDefinitions="\$\{\d:Auto\},\$\{\d:\*\}" RowDefinitions="\$\{\d:Auto\},\$\{\d:\*\}">/.test(b) && !b.includes('Grid.RowDefinitions') ? null : b; });
  t('snippets', 'classic body unchanged when shorthand off', () => { const s = XAML_SNIPPETS.find((x) => x.prefix === 'grid2x2')!; return snippetBody(s, false) === s.body.join('\n') ? null : 'changed'; });
  t('snippets', 'non-grid snippets unchanged', () => { const s = XAML_SNIPPETS.find((x) => x.kind === 'element' && !x.body.some((l) => l.includes('Grid.RowDefinitions')))!; return snippetBody(s, true) === s.body.join('\n') ? null : 'changed'; });
}

// ───────────────── J. catalog / DSL ─────────────────
{
  const enums = new Set(Object.keys(ENUMS));
  const known = new Map();
  compileDsl('Foo : Control control -- doc\n.A:bool -- a doc\n^Att:int\n', 'presentation', enums, known);
  compileDsl('+Foo\n.A:string .B:string\n@for target=UIElement children=Grid Att\n@since net9.0 B\n@rodp IsX:bool\n@common A B\n', 'presentation', enums, known);
  const foo = known.get('Foo');
  t('dsl', '+Type extends without overwriting', () => eq([foo.props.A.type, foo.props.A.doc, foo.props.B.type], ['bool', 'a doc', 'string']));
  t('dsl', '@for sets target + attachedFor', () => eq([foo.props.Att.target, foo.props.Att.attachedFor], ['UIElement', { children: ['Grid'] }]));
  t('dsl', '@since on a prop', () => eq(foo.props.B.since, 'net9.0'));
  t('dsl', '@rodp creates a read-only DP', () => eq([foo.props.IsX.readOnlyDP, foo.props.IsX.isDP, foo.props.IsX.kind], [true, true, 'bool']));
  t('dsl', '@common', () => eq(foo.common, ['A', 'B']));
  t('dsl', 'since= flag on a type', () => eq(compileDsl('Bar : - other since=net10.0\n', 'presentation', enums)[0].since, 'net10.0'));
  t('dsl', '+Unknown is ignored safely', () => eq(compileDsl('+Nope\n.X:bool\n@common X\n', 'presentation', enums, new Map()), []));
  t('catalog', 'Window keeps its original docs after +Window', () => /top-level window|title bar/i.test(svc.catalog.findType('Window')!.props!.Title.doc ?? ''));
  t('catalog', 'Grid RowDefinitions still a collection (property element)', () => eq(svc.catalog.findType('Grid')!.props!.RowDefinitions.type, 'RowDefinition[]'));
  t('catalog', 'ThemeMode enum registered', () => eq(svc.catalog.enumMembers('ThemeMode'), ['None', 'Light', 'Dark', 'System']));
  t('catalog', 'every type chain is complete', () => { const bad = Array.from(svc.catalog.allTypes()).filter((x) => svc.catalog.hasUnknownBase(x)).map((x) => x.name); return bad.length ? bad.join(',') : null; });
  t('catalog', 'all @for owners exist (no silently ignored rules)', () => { const c = svc.catalog; const miss = ['Grid.Row', 'Grid.Column', 'Grid.RowSpan', 'Grid.ColumnSpan', 'Grid.IsSharedSizeScope', 'DockPanel.Dock', 'Canvas.Left', 'Canvas.Top', 'Canvas.Right', 'Canvas.Bottom', 'Panel.ZIndex', 'ToolBar.OverflowMode', 'Selector.IsSelected', 'SpellCheck.IsEnabled', 'WindowChrome.WindowChrome', 'JumpList.JumpList', 'InkCanvas.Left', 'ScrollViewer.PanningMode', 'ToolTipService.ToolTip', 'KeyboardNavigation.TabIndex'].filter((n) => { const [o, p] = n.split('.'); return !c.attachedProp(o, p)?.def.target; }); return miss.length ? miss.join(',') : null; });
  t('catalog', 'getter signatures from dotnet/wpf: UIElement targets', () => ['Grid.Row', 'Grid.Column', 'DockPanel.Dock', 'Canvas.Left', 'Panel.ZIndex', 'Grid.IsSharedSizeScope'].every((n) => svc.catalog.attachedProp(n.split('.')[0], n.split('.')[1])?.def.target === 'UIElement'));
  t('catalog', 'IsMouseOver etc. are read-only DPs on UIElement', () => ['IsMouseOver', 'IsKeyboardFocused', 'IsKeyboardFocusWithin'].every((n) => svc.catalog.findType('UIElement')!.props![n].readOnlyDP === true));
  t('catalog', 'validateCatalogFile keeps new optional fields (user catalogs)', () => { const c = makeService(); const f = { types: [{ name: 'Panelish', ns: 'x', kind: 'panel', props: { Pos: { type: 'int', attached: true, attachedFor: { children: ['Panelish'] }, target: 'UIElement', since: 'net9.0' } } }] }; c.catalog.add(f as never); return eq(c.catalog.getType('x', 'Panelish')!.props!.Pos.attachedFor, { children: ['Panelish'] }); });
}

// ───────────────── K. performance (budget P95 < 30 ms on a 2 000-line document) ─────────────────
{
  const rows: string[] = [];
  for (let i = 0; i < 400; i++) rows.push(`        <Button Grid.Row="${i % 7}" Grid.Column="${i % 3}" Content="Item ${i}" Margin="4" Click="OnClick${i}" />`);
  const big = `<Window xmlns="${P}" xmlns:x="${X}" xmlns:d="${D}">\n    <Grid ColumnDefinitions="*,*,*" RowDefinitions="Auto,*,Auto,*,Auto,*,Auto">\n${rows.join('\n')}\n${Array(1200).fill('        <!-- filler line -->').join('\n')}\n    </Grid>\n</Window>\n`;
  const lines = big.split('\n').length;
  const ps = [big.indexOf('Content="Item 200"') + 1, big.indexOf('Margin="4"', big.indexOf('Item 399')), big.indexOf('Grid.Row="3"') + 1, big.indexOf('RowDefinitions="Auto') + 18];
  const times: number[] = [];
  const doc0 = svc.parse(big, 1, 'perf');
  for (let i = 0; i < 160; i++) {
    const at = ps[i % ps.length];
    const text = `${big.slice(0, at)} ${big.slice(at)}`;
    const t0 = performance.now();
    const d = svc.parse(text, 100 + i, 'perf');
    svc.complete(d, at + 1);
    times.push(performance.now() - t0);
  }
  void doc0;
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  console.log(`perf: ${lines} lines, parse+complete P50=${times[80].toFixed(1)} ms P95=${p95.toFixed(1)} ms max=${times[times.length - 1].toFixed(1)} ms`);
  t('perf', `parse+complete P95 ${p95.toFixed(1)} ms < 30 ms on ${lines} lines`, () => p95 < 30);
  const cached = svc.parse(big, 1, 'perf2');
  const times2: number[] = [];
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc') as () => void;
  gc();
  const heap0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < 400; i++) { const t0 = performance.now(); svc.complete(cached, ps[i % ps.length] + 1); times2.push(performance.now() - t0); }
  times2.sort((a, b) => a - b);
  gc();
  const growth = (process.memoryUsage().heapUsed - heap0) / 1048576;
  console.log(`perf: completion only (parsed doc cached) P95=${times2[Math.floor(times2.length * 0.95)].toFixed(1)} ms; retained heap growth after GC over 400 completions ${growth.toFixed(1)} MB`);
  t('perf', 'completion only P95 < 30 ms', () => times2[Math.floor(times2.length * 0.95)] < 30);
  t('perf', `memory growth ${growth.toFixed(1)} MB < 5 MB`, () => growth < 5);
}

// ───────────────── L. value kinds (WP-E) + reflected catalog fields ─────────────────
{
  const v = (kind: string, val: string): string | null => validateValue(svc.catalog, { type: 'x', kind: kind as never }, val);
  for (const [k, good, bad] of [
    ['cornerRadius', '4', 'a'], ['cornerRadius', '4,4,0,0', '1,2,3,4,5'], ['point', '10,20', '10'], ['size', '100 50', '1,2,3'], ['rect', '0,0,10,10', '0,0,10'],
    ['duration', '0:0:1.5', 'soon'], ['duration', 'Forever', '1:2:3:4'], ['geometry', 'M 0,0 L 10,10 Z', 'M 0,0 hello'],
  ] as [string, string, string][]) {
    t('kinds', `${k}: ${good} ok`, () => v(k, good));
    t('kinds', `${k}: ${bad} rejected`, () => (v(k, bad) ? null : 'accepted'));
  }
  t('kinds', 'markup values are never validated', () => v('point', '{Binding P}'));
  t('reflect', 'merged reflected type keeps attachedFor/target/readOnlyDP/obsolete', () => {
    const c = makeService().catalog;
    c.merge({ types: [{ name: 'ReflPanel', ns: 'presentation', kind: 'panel', props: { Slot: { type: 'int', attached: true, target: 'UIElement', attachedFor: { children: ['ReflPanel'] } }, IsHot: { type: 'bool', isDP: true, readOnlyDP: true }, Old: { type: 'string', obsolete: true } } }] });
    const ty = c.findType('ReflPanel')!;
    return eq([ty.props!.Slot.attachedFor, ty.props!.IsHot.readOnlyDP, ty.props!.Old.obsolete], [{ children: ['ReflPanel'] }, true, true]);
  });
  t('reflect', 'reflected attached prop is filtered by its parent', () => {
    const s2 = makeService();
    s2.catalog.merge({ types: [{ name: 'ReflPanel', ns: 'presentation', kind: 'panel', base: 'Panel', props: { Slot: { type: 'int', attached: true, target: 'UIElement', attachedFor: { children: ['ReflPanel'] } } } }] });
    return has(labels('<ReflPanel><Button |', s2), 'ReflPanel.Slot') ?? lacks(labels('<StackPanel><Button |', s2), 'ReflPanel.Slot');
  });
}

// run async refactor tests, then report
await new Promise((r) => setTimeout(r, 50));
let failed = 0;
const groups: Record<string, [number, number]> = {};
for (const r of results) {
  (groups[r.g] ??= [0, 0])[r.err ? 1 : 0]++;
  if (r.err) { failed++; console.log(`FAIL [${r.g}] ${r.n}: ${r.err}`); }
}
console.log(JSON.stringify(groups));
console.log(failed ? `${failed} FAILED of ${results.length}` : `all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
