import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import { DEFAULT_FORMAT_OPTIONS, type AttributeOrderProfile, type FormatOptions } from './format/options';
import { DEFAULT_REF_SETTINGS, type RefSettings } from './refactor/types';

const FMT = ['Editor', 'Code Style', 'XAML'];
const XML = ['Editor', 'XAML'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, category: string[], group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category, scope: 'app', group, ...extra });

/** `xaml.format.*`, `xaml.colors.*`, `xaml.refactor.*` (X3). The format group is the “XAML” sub-page of Code Style. */
export const X3_DEFINITIONS: SettingDefinition[] = [
  d('xaml.format.attributesPerLineThreshold', 'number', DEFAULT_FORMAT_OPTIONS.attributesPerLineThreshold, 'Attributes per line before breaking', FMT, 'Formatter', { min: 0, max: 20, step: 1, description: 'Tags with more attributes than this get one attribute per line (also when they exceed the maximum line length).' }),
  d('xaml.format.maxLineLength', 'number', DEFAULT_FORMAT_OPTIONS.maxLineLength, 'Maximum line length', FMT, 'Formatter', { min: 40, max: 400, step: 10 }),
  d('xaml.format.keepFirstAttributeOnSameLine', 'boolean', true, 'Keep first attribute on the tag line', FMT, 'Formatter'),
  d('xaml.format.attributeOrder', 'enum', 'default', 'Attribute ordering', FMT, 'Formatter', { enum: ['default', 'alphabetical', 'off'], description: 'default: x:Class, xmlns, x:Key, x:Name, attached (Grid.*), layout, appearance, font, content, behavior, others A–Z, events. Note: XAML applies attributes in order, so reorder with care for order-sensitive properties (Slider Minimum/Maximum/Value).' }),
  d('xaml.format.normalizeMarkupExtensions', 'boolean', true, 'Normalize spaces in markup extensions', FMT, 'Formatter', { description: '{Binding Path=A,Mode=TwoWay} → {Binding Path=A, Mode=TwoWay}' }),
  d('xaml.format.selfCloseEmptyElements', 'boolean', true, 'Self-close empty elements', FMT, 'Formatter', { description: '<Foo></Foo> → <Foo />' }),
  d('xaml.format.spaceBeforeSelfClose', 'boolean', true, 'Space before />', FMT, 'Formatter'),
  d('xaml.format.maxBlankLines', 'number', 1, 'Maximum blank lines', FMT, 'Formatter', { min: 0, max: 5, step: 1 }),
  d('xaml.format.onSave', 'boolean', false, 'Format XAML on save', FMT, 'Formatter', { description: 'Runs the formatter (with the same equivalence safety net) before a .xaml file is saved.' }),
  d('xaml.colors.enabled', 'boolean', true, 'Color swatches and pickers in XAML', XML, 'Colors', { description: 'Inline swatches for #AARRGGBB literals and named colors (alpha first, as WPF reads it).' }),
  d('xaml.colors.csharp', 'boolean', false, 'Color swatches in C#', XML, 'Colors', { description: 'Also detect Color.FromRgb/FromArgb(...), "#AARRGGBB" strings and Brushes.Name in C# files.' }),
  d('xaml.refactor.styleProperties', 'string[]', DEFAULT_REF_SETTINGS.styleProperties, 'Properties moved by “Extract style”', XML, 'Refactoring', { description: 'Attributes of the element that become setters. Name, Grid.*, content and event attributes are never moved.' }),
  d('xaml.refactor.resourceReference', 'enum', 'static', 'Resource reference kind', XML, 'Refactoring', { enum: ['static', 'dynamic', 'ask'], description: 'What “Extract to resource” writes at the use site.' }),
  d('xaml.refactor.extractDestination', 'enum', 'ask', 'Extract destination', XML, 'Refactoring', { enum: ['ask', 'element', 'root', 'app'], description: 'Where extracted resources go (ask = quick pick, listing existing project dictionaries).' }),
  d('xaml.refactor.gridDefaultLength', 'string', '*', 'Length of added Grid rows/columns', XML, 'Refactoring'),
];

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = getSetting<T>(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export function getFormatSettings(): Partial<FormatOptions> {
  const D = DEFAULT_FORMAT_OPTIONS;
  return {
    attributesPerLineThreshold: read('xaml.format.attributesPerLineThreshold', D.attributesPerLineThreshold),
    maxLineLength: read('xaml.format.maxLineLength', D.maxLineLength),
    keepFirstAttributeOnSameLine: read('xaml.format.keepFirstAttributeOnSameLine', D.keepFirstAttributeOnSameLine),
    attributeOrder: read<AttributeOrderProfile>('xaml.format.attributeOrder', D.attributeOrder),
    normalizeMarkupExtensions: read('xaml.format.normalizeMarkupExtensions', D.normalizeMarkupExtensions),
    selfCloseEmptyElements: read('xaml.format.selfCloseEmptyElements', D.selfCloseEmptyElements),
    spaceBeforeSelfClose: read('xaml.format.spaceBeforeSelfClose', D.spaceBeforeSelfClose),
    maxBlankLines: read('xaml.format.maxBlankLines', D.maxBlankLines),
  };
}

export const formatOnSave = (): boolean => read('xaml.format.onSave', false);
export const colorsEnabled = (): boolean => read('xaml.colors.enabled', true);
export const csharpColorsEnabled = (): boolean => read('xaml.colors.csharp', false);

export function getRefactorSettings(): RefSettings {
  const D = DEFAULT_REF_SETTINGS;
  return {
    styleProperties: read('xaml.refactor.styleProperties', D.styleProperties),
    resourceReference: read('xaml.refactor.resourceReference', D.resourceReference),
    extractDestination: read('xaml.refactor.extractDestination', D.extractDestination),
    gridDefaultLength: read('xaml.refactor.gridDefaultLength', D.gridDefaultLength),
    preferGridShorthand: read('xaml.preferGridShorthand', D.preferGridShorthand ?? 'auto'),
  };
}
