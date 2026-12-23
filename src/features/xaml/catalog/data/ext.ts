import type { CatalogType, PropDef } from '../schema';

/** XAML-language (x:), design-time (d:) and System types plus attribute directives. Built directly (small). */
const T = (name: string, ns: string, extra: Partial<CatalogType>): CatalogType => ({ name, ns, kind: 'other', ...extra });

export const XAML_TYPES: CatalogType[] = [
  T('Static', 'xaml', { kind: 'ext', isMarkupExtension: true, positional: ['Member'], props: { Member: { type: 'string', doc: 'Static member, e.g. SystemColors.ControlBrush.' } }, doc: 'References a static field, property, constant or enumeration value.' }),
  T('Type', 'xaml', { kind: 'ext', isMarkupExtension: true, positional: ['TypeName'], props: { TypeName: { type: 'Type', doc: 'Type name, with prefix when needed.' } }, doc: 'Supplies a System.Type for a property that expects one.' }),
  T('Null', 'xaml', { kind: 'ext', isMarkupExtension: true, doc: 'Specifies null (use {x:Null}).' }),
  T('Reference', 'xaml', { kind: 'ext', isMarkupExtension: true, positional: ['Name'], props: { Name: { type: 'string', doc: 'x:Name of the referenced element.' } }, doc: 'References an element in the same XAML document by x:Name.' }),
  T('Array', 'xaml', { kind: 'ext', isMarkupExtension: true, contentKind: 'multiple', props: { Type: { type: 'Type', doc: 'Element type of the array.' } }, doc: 'Creates an array of the given element type.' }),
  T('DesignInstance', 'blend', { kind: 'ext', isMarkupExtension: true, positional: ['Type'], props: { Type: { type: 'Type' }, IsDesignTimeCreatable: { type: 'bool', kind: 'bool' }, CreateList: { type: 'bool', kind: 'bool' } }, doc: 'Design-time data context type (d:DesignInstance).' }),
  T('DesignData', 'blend', { kind: 'ext', isMarkupExtension: true, positional: ['Source'], props: { Source: { type: 'Uri', kind: 'uri' } }, doc: 'Design-time sample data (d:DesignData).' }),
  T('Object', 'system', { kind: 'resource', contentKind: 'text' }),
  T('String', 'system', { kind: 'resource', contentKind: 'text', doc: 'System.String resource.' }),
  T('Double', 'system', { kind: 'resource', contentKind: 'text', doc: 'System.Double resource.' }),
  T('Single', 'system', { kind: 'resource', contentKind: 'text' }),
  T('Int32', 'system', { kind: 'resource', contentKind: 'text', doc: 'System.Int32 resource.' }),
  T('Int64', 'system', { kind: 'resource', contentKind: 'text' }),
  T('Boolean', 'system', { kind: 'resource', contentKind: 'text', doc: 'System.Boolean resource.' }),
  T('Decimal', 'system', { kind: 'resource', contentKind: 'text' }),
  T('DateTime', 'system', { kind: 'resource', contentKind: 'text' }),
  T('TimeSpan', 'system', { kind: 'resource', contentKind: 'text' }),
  T('Char', 'system', { kind: 'resource', contentKind: 'text' }),
  T('Byte', 'system', { kind: 'resource', contentKind: 'text' }),
];

const str = (doc: string, extra: Partial<PropDef> = {}): PropDef => ({ type: 'string', kind: 'string', doc, ...extra });

export const DIRECTIVES: Record<string, Record<string, PropDef>> = {
  xaml: {
    Name: str('Unique name of the element in its XAML name scope; creates a field in the code-behind class.'),
    Key: str('Unique key of a resource inside its ResourceDictionary.'),
    Class: str('Code-behind class (full name) that the root element is compiled into.'),
    ClassModifier: str('Access level of the generated class.', { values: ['public', 'internal'] }),
    FieldModifier: str('Access level of the generated field for x:Name.', { values: ['public', 'private', 'protected', 'internal'] }),
    Uid: str('Unique identifier used for localization.'),
    Shared: { type: 'bool', kind: 'bool', doc: 'Whether a resource is shared (default True) or created per request (False).' },
    TypeArguments: str('Generic type arguments of a generic element.'),
    Subclass: str('Language-specific subclass name for the generated class.'),
    Code: str('Inline code block (not supported by WPF).'),
  },
  blend: {
    DesignWidth: { type: 'double', kind: 'double', doc: 'Width used by the designer only.' },
    DesignHeight: { type: 'double', kind: 'double', doc: 'Height used by the designer only.' },
    DataContext: str('Design-time DataContext, usually {d:DesignInstance …}.'),
    IsDataSource: { type: 'bool', kind: 'bool', doc: 'Marks the element as a design-time data source.' },
    IsDesignTimeCreatable: { type: 'bool', kind: 'bool' },
    LayoutOverrides: str('Designer layout hints.'),
    LayoutRounding: str('Designer layout rounding hint.'),
    Source: str('Design-time source.'),
    DesignSource: str('Design-time data source.'),
    IsHidden: { type: 'bool', kind: 'bool', doc: 'Hides the element in the designer only.' },
    IsLocked: { type: 'bool', kind: 'bool', doc: 'Locks the element in the designer.' },
    DesignStyle: str('Style applied in the designer only.'),
    DataStyle: str('Style used while editing sample data.'),
    DesignerHeight: { type: 'double', kind: 'double', doc: 'Designer-only height.' },
  },
  mc: { Ignorable: str('Space-separated prefixes that a XAML processor may ignore (usually "d").') },
  xml: { lang: str('Language of the element content (e.g. en-US, fa-IR).'), space: str('Whitespace handling.', { values: ['default', 'preserve'] }) },
};
