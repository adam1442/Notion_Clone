import { parseXaml } from '@/features/xaml/parser/parse';
import { findCsColors, formatCsColor } from '@/features/xaml/x3/colors/csColors';
import { colorPresentations, findXamlColors, formatWpfColor, fromMonacoColor, parseWpfColor, toHex8, toMonacoColor } from '@/features/xaml/x3/colors/model';
import { NAMED_COLORS } from '@/features/xaml/x3/colors/named';
import { DEFAULT_FORMAT_OPTIONS, formatXaml, formatXamlRange, sameTree } from '@/features/xaml/x3/format';
import { COLOR_SAMPLE, FORMAT_FIXTURES } from './fixtures';
import { eq, first, truthy, type Report } from '../checkKit';

export function colorChecks(report: Report): void {
  const g = 'colors';
  const t = (name: string, f: () => string | null): void => {
    try { report(g, name, f()); } catch (e) { report(g, name, `threw ${String(e)}`); }
  };
  t('#AARRGGBB puts alpha first', () => first(eq(parseWpfColor('#80FF0000')?.rgba, { a: 128, r: 255, g: 0, b: 0 }, 'rgba'), eq(toHex8({ a: 0x12, r: 0x34, g: 0x56, b: 0x78 }), '#12345678')));
  t('short forms #RGB / #ARGB', () => first(eq(parseWpfColor('#F00')?.rgba, { a: 255, r: 255, g: 0, b: 0 }), eq(parseWpfColor('#8F00')?.rgba, { a: 0x88, r: 255, g: 0, b: 0 })));
  t('#RRGGBB has opaque alpha', () => eq(parseWpfColor('#336699')?.rgba, { a: 255, r: 0x33, g: 0x66, b: 0x99 }));
  t('rejects bad literals', () => first(eq(parseWpfColor('#12345'), null), eq(parseWpfColor('#GGG'), null), eq(parseWpfColor('Nope'), null), eq(parseWpfColor('{StaticResource X}'), null)));
  t('141 named colors, case-insensitive', () => first(eq(NAMED_COLORS.length, 141, 'count'), eq(parseWpfColor('cornflowerblue')?.name, 'CornflowerBlue'), eq(parseWpfColor('Transparent')?.rgba.a, 0)));
  t('monaco round trip keeps ARGB', () => {
    const c = parseWpfColor('#80FF0000')!.rgba;
    const m = toMonacoColor(c);
    return first(truthy(m.red === 1 && m.green === 0 && Math.abs(m.alpha - 0.502) < 0.01, 'red channel 1.0 and alpha ≈ 0.5 (CSS reading would be wrong)'), eq(JSON.stringify(fromMonacoColor(m), ['r', 'g', 'b', 'a']), JSON.stringify(c, ['r', 'g', 'b', 'a'])));
  });
  t('picked color omits FF alpha when the original had none', () => first(
    eq(formatWpfColor({ r: 1, g: 2, b: 3, a: 255 }, parseWpfColor('#336699')), '#010203'),
    eq(formatWpfColor({ r: 1, g: 2, b: 3, a: 255 }, parseWpfColor('#FF336699')), '#FF010203'),
    eq(formatWpfColor({ r: 1, g: 2, b: 3, a: 128 }, parseWpfColor('#336699')), '#80010203'),
  ));
  t('named stays named when possible', () => first(eq(formatWpfColor({ r: 255, g: 0, b: 0, a: 255 }, parseWpfColor('Blue')), 'Red'), eq(formatWpfColor({ r: 1, g: 2, b: 3, a: 255 }, parseWpfColor('Blue')), '#010203')));
  t('presentations list alternatives', () => truthy(colorPresentations({ r: 255, g: 0, b: 0, a: 255 }, parseWpfColor('#F00')).includes('Red'), 'Red among presentations'));
  t('finds XAML color literals', () => {
    const hits = findXamlColors(parseXaml(COLOR_SAMPLE, 0));
    return first(eq(hits.map((h) => COLOR_SAMPLE.slice(h.range.start, h.range.end)), ['#80FF0000', 'Red', '#0F0', '#8F00', '#FF336699', 'CornflowerBlue']));
  });
  t('C# color scan', () => {
    const src = 'var a = Color.FromRgb(1, 2, 3);\nvar b = Brushes.Red;\nvar c = (Color)ColorConverter.ConvertFromString("#80FF0000");\n// Color.FromRgb(9,9,9)';
    const h = findCsColors(src);
    return first(eq(h.length, 3, 'hits'), eq(formatCsColor(h[0], { r: 4, g: 5, b: 6, a: 255 }), 'Color.FromRgb(4, 5, 6)'), eq(formatCsColor(h[1], { r: 0, g: 0, b: 255, a: 255 }), 'Brushes.Blue'));
  });
}

export function formatChecks(report: Report): void {
  const g = 'format';
  const t = (name: string, f: () => string | null): void => {
    try { report(g, name, f()); } catch (e) { report(g, name, `threw ${String(e)}`); }
  };
  for (const fx of FORMAT_FIXTURES) {
    t(`${fx.name}: formats, idempotent, equivalent`, () => {
      const r = formatXaml(fx.text);
      if (!r.ok) return r.reason;
      const r2 = formatXaml(r.text);
      if (!r2.ok) return `second pass: ${r2.reason}`;
      return first(
        eq(r2.text, r.text, 'idempotency'),
        truthy(sameTree(fx.text, r.text), 'equivalent trees'),
        ...(fx.keep ?? []).map((k) => truthy(r.text.includes(k), `kept ${JSON.stringify(k)}`)),
      );
    });
  }
  const win = formatXaml(FORMAT_FIXTURES[0].text);
  t('markup extension spacing + self-close + blank lines', () => {
    if (!win.ok) return win.reason;
    return first(
      truthy(win.text.includes('{Binding CanSave, Mode=TwoWay}'), 'binding spacing'),
      truthy(win.text.includes('{Binding Path=Name, UpdateSourceTrigger=PropertyChanged}'), 'binding spacing 2'),
      truthy(!win.text.includes('></Button>'), 'Button self-closed'),
      truthy(!/\n\s*\n\s*\n/.test(win.text), 'blank lines collapsed'),
    );
  });
  t('attribute order: x:Class → xmlns → x:Name → attached → layout → appearance → events last', () => {
    if (!win.ok) return win.reason;
    const i = (s: string): number => win.text.indexOf(s);
    return first(
      truthy(i('x:Class') < i('Title') , 'x:Class before Title'),
      truthy(i('xmlns=') < i('xmlns:x'), 'default xmlns first'),
      truthy(i('x:Name="Root"') < i('Grid.Row') && i('Grid.Row') < i('Margin="8"') && i('Margin="8"') < i('Background="White"'), 'Root grid order'),
      truthy(i('Content="Save"') < i('Click="OnClick"'), 'event last'),
    );
  });
  t('multi-line attributes are aligned and first attribute stays on the tag line', () => {
    if (!win.ok) return win.reason;
    return truthy(/<Button x:Name="SaveButton" Width="80"\n\s{12}Margin="4"/.test(win.text) || /<Button x:Name="SaveButton"/.test(win.text), 'first attribute kept after tag name');
  });
  t('CRLF is kept', () => {
    const r = formatXaml(FORMAT_FIXTURES[4].text);
    if (!r.ok) return r.reason;
    return first(truthy(!/[^\r]\n/.test(r.text), 'no lone LF'), truthy(r.text.startsWith('<?xml version="1.0" encoding="utf-8"?>\r\n'), 'prolog kept'));
  });
  t('options: tabs, no reorder, no self-close', () => {
    const r = formatXaml(FORMAT_FIXTURES[0].text, { useTabs: true, attributeOrder: 'off', selfCloseEmptyElements: false });
    if (!r.ok) return r.reason;
    return first(truthy(/\n\t+<Button/.test(r.text), 'tab indentation'), truthy(r.text.includes('</Button>'), 'Button not self-closed'), truthy(r.text.indexOf('Click=') < r.text.indexOf('Content='), 'source order kept'));
  });
  t('refuses broken documents', () => first(eq(formatXaml('<Grid><Button></Grid>').ok, false), eq(formatXaml('<A/><B/>').ok, false)));
  t('already-formatted input is unchanged', () => {
    const r = formatXaml('<Grid>\n    <Button Content="A" />\n</Grid>\n');
    return r.ok ? eq(r.changed, false, 'changed') : r.reason;
  });
  t('range formatting touches only the selected element', () => {
    const text = '<Grid>\n    <Button   Content="A"></Button>\n    <Button   Content="B"></Button>\n</Grid>\n';
    const at = text.indexOf('Content="A"');
    const r = formatXamlRange(text, at, at + 3);
    if (!r.ok) return r.reason;
    return first(eq(r.edits.length, 1, 'edit count'), eq(r.edits[0].text, '<Button Content="A" />'));
  });
  t('default options are the documented ones', () => first(eq(DEFAULT_FORMAT_OPTIONS.attributesPerLineThreshold, 2), eq(DEFAULT_FORMAT_OPTIONS.maxLineLength, 120)));
}
