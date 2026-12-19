import type { BindingError, BindingKind } from './parser';

export const KIND_TITLE: Record<BindingKind, string> = {
  'path-not-found': 'Path not found',
  'source-not-found': 'Source not found',
  'invalid-value': 'Invalid value for target',
  convert: 'Converter failed',
  'convert-back': 'ConvertBack failed',
  'update-source': 'Cannot update source',
  'get-value': 'Cannot get value',
  'type-conversion': 'Type conversion failed',
  other: 'Binding diagnostic',
};

const BY_KIND: Record<BindingKind, string> = {
  'path-not-found': 'The property in Path does not exist on the data item. Check the spelling/case, that it is a public property (not a field), and that the DataContext is the object you expect.',
  'source-not-found': 'WPF could not find the binding source (RelativeSource ancestor, ElementName or DataContext). Check AncestorType, the element name and that the element is in the visual tree when the binding resolves.',
  'invalid-value': 'The value produced by the binding cannot be used by the target property. Add a converter, a StringFormat or a FallbackValue, or fix the property type.',
  convert: 'A value converter threw or returned an unusable value. Open the converter and check the input types and null handling.',
  'convert-back': 'Writing the target value back to the source failed in ConvertBack / the default conversion. Check the converter, the input text format and UpdateSourceTrigger.',
  'update-source': 'The target value could not be saved to the source property. Check that the property has a public setter and the Binding Mode is not OneWay.',
  'get-value': 'Reading the source property or indexer failed (it threw, or the type does not match). Check the getter and the declared type.',
  'type-conversion': 'No default conversion exists between the two types. Use a converter or change the property type.',
  other: 'Informational WPF binding trace. Read the message text for details.',
};

/** Number-specific hints (numbers are internal WPF ids and are only used as a fallback; the text is the source of truth). */
const BY_NUMBER: Record<number, string> = {
  40: '40: path not found on data item — check property name, visibility (must be public) and the DataContext.',
  39: '39: path not found on a UI element source (ElementName / RelativeSource) — check the property on that element.',
  4: '4: cannot find source for binding — check RelativeSource AncestorType/AncestorLevel or the element in the visual tree.',
  5: '5: value is not valid for the target property — check the type or add a converter.',
  6: '6: converter failed to convert the value.',
  7: '7: ConvertBack could not convert the target value back to the source type.',
  8: '8: cannot save the value from target back to source — missing setter or OneWay mode.',
  17: '17: cannot get a property/indexer value from the source.',
  23: '23: cannot convert a value between the two types with the default converter.',
};

export function explain(e: Pick<BindingError, 'kind' | 'number'>): string {
  return BY_NUMBER[e.number] ?? `${e.number}: ${BY_KIND[e.kind]}`;
}

export const explainKind = (k: BindingKind): string => BY_KIND[k];

export function titleOf(e: BindingError): string {
  const tgt = e.targetElement ? `${e.targetElement}${e.targetName ? ` “${e.targetName}”` : ''}.${e.targetProperty ?? '?'}` : '';
  const what = e.kind === 'path-not-found' ? `“${e.failedMember ?? e.path ?? '?'}” not found${e.onType ? ` on ${e.onType}` : ''}` : KIND_TITLE[e.kind];
  return tgt ? `${what} → ${tgt}` : what;
}
