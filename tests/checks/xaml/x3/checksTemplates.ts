import { parseXaml } from '@/features/xaml/parser/parse';
import { first, truthy, type Report } from '../checkKit';
import { planMergeDictionary } from '@/features/xaml/x3/templates/mergeDictionary';

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const errs = (t: string): number => parseXaml(t, 0).diagnostics.filter((d) => d.severity === 'error').length;

export function templateChecks(report: Report): void {
  const g = 'templates';
  const t = (name: string, f: () => string | null): void => {
    try { report(g, name, f()); } catch (e) { report(g, name, `threw ${String(e)}`); }
  };
  const merged = (app: string, src = 'Themes/Colors.xaml'): string => {
    const r = planMergeDictionary(app, src);
    return r.ok ? r.text : `ERR:${r.error}`;
  };
  t('merge into an empty Application', () => {
    const m = merged(`<Application ${NS}>\n</Application>\n`);
    return first(truthy(m.includes('<ResourceDictionary Source="Themes/Colors.xaml" />') && m.includes('<ResourceDictionary.MergedDictionaries>'), m), truthy(errs(m) === 0, 'parses'));
  });
  t('merge into self-closed Application', () => {
    const m = merged(`<Application ${NS} />\n`);
    return first(truthy(m.includes('</Application>') && m.includes('Source="Themes/Colors.xaml"'), m), truthy(errs(m) === 0, 'parses'));
  });
  t('merge wraps direct resource entries', () => {
    const m = merged(`<Application ${NS}>\n    <Application.Resources>\n        <SolidColorBrush x:Key="A" Color="Red" />\n    </Application.Resources>\n</Application>\n`);
    return first(truthy(m.includes('x:Key="A"') && m.includes('<ResourceDictionary>') && m.includes('MergedDictionaries'), m), truthy(errs(m) === 0, 'parses'));
  });
  t('merge appends to existing MergedDictionaries and detects duplicates', () => {
    const app = `<Application ${NS}>\n    <Application.Resources>\n        <ResourceDictionary>\n            <ResourceDictionary.MergedDictionaries>\n                <ResourceDictionary Source="Themes/A.xaml" />\n            </ResourceDictionary.MergedDictionaries>\n        </ResourceDictionary>\n    </Application.Resources>\n</Application>\n`;
    const m = merged(app);
    const dup = merged(app, './Themes/A.xaml');
    return first(truthy(m.indexOf('A.xaml') < m.indexOf('Colors.xaml'), 'appended after the existing entry'), truthy(errs(m) === 0, 'parses'), truthy(dup.startsWith('ERR:'), 'duplicate refused'));
  });
  t('merge into ResourceDictionary without MergedDictionaries', () => {
    const m = merged(`<Application ${NS}>\n    <Application.Resources>\n        <ResourceDictionary>\n            <SolidColorBrush x:Key="A" Color="Red" />\n        </ResourceDictionary>\n    </Application.Resources>\n</Application>\n`);
    return first(truthy(m.includes('MergedDictionaries') && m.includes('x:Key="A"'), m), truthy(errs(m) === 0, 'parses'));
  });
}
