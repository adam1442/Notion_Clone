import type * as M from 'monaco-editor';
import { MSEV, TAG_DEPRECATED, TAG_UNNECESSARY, type SevName } from '../types';

export const PREVIEW_OWNER = 'preview';

export const CS_SAMPLE = `using System;
using System.Linq;

namespace Shop;

public class Order
{
    [Obsolete("Use Total")]
    public decimal Sum() => 0m;

    private int unusedCounter;
    public string Name { get; set; }

    public decimal Total(List<decimal> prices)
    {
        var count = prices.Count;
        decimal total = Sum();
        return totl + count;
    }
}
`;

export const XAML_SAMPLE = `<Window x:Class="Shop.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:local="clr-namespace:Shop">
    <StackPanel>
        <TextBlock Text="{Binding Titl}" />
        <Button Content="Save" Clck="Save_Click" />
        <Label Content="Old" Style="{StaticResource Missing}" />
    </StackPanel>
</Window>
`;

interface Spec { needle: string; nth?: number; sev: SevName; code: string; message: string; tags?: number[] }

export const CS_SPECS: Spec[] = [
  { needle: 'using System.Linq;', sev: 'hint', code: 'CS8019', message: 'Unnecessary using directive.', tags: [TAG_UNNECESSARY] },
  { needle: 'Shop', sev: 'info', code: 'IDE0160', message: 'Convert to block scoped namespace (suggestion).' },
  { needle: 'unusedCounter', sev: 'hint', code: 'IDE0051', message: "Private member 'unusedCounter' is unused.", tags: [TAG_UNNECESSARY] },
  { needle: 'Name', sev: 'warning', code: 'CS8618', message: "Non-nullable property 'Name' must contain a non-null value when exiting constructor." },
  { needle: 'count', sev: 'hint', code: 'IDE0008', message: "Use explicit type instead of 'var'." },
  { needle: 'Sum()', nth: 1, sev: 'warning', code: 'CS0618', message: "'Order.Sum()' is obsolete: 'Use Total'.", tags: [TAG_DEPRECATED] },
  { needle: 'totl', sev: 'error', code: 'CS0103', message: "The name 'totl' does not exist in the current context." },
];

export const XAML_SPECS: Spec[] = [
  { needle: 'xmlns:local="clr-namespace:Shop"', sev: 'hint', code: 'xaml.unusedNamespace', message: "Namespace prefix 'local' is never used.", tags: [TAG_UNNECESSARY] },
  { needle: 'Titl', sev: 'warning', code: 'xaml.binding.unknownProperty', message: "Binding path 'Titl' was not found on the data context." },
  { needle: 'Clck', sev: 'error', code: 'xaml.attribute.unknown', message: "Unknown attribute 'Clck' on 'Button'." },
  { needle: 'Missing', sev: 'info', code: 'xaml.resource.missing', message: "StaticResource 'Missing' was not found (suggestion)." },
  { needle: 'Label', sev: 'hint', code: 'xaml.deprecated', message: "'Label' is deprecated here; prefer TextBlock.", tags: [TAG_DEPRECATED] },
  { needle: 'StackPanel', sev: 'hint', code: 'xaml.style.hint', message: 'Consider a Grid for this layout.' },
];

/** Synthetic markers with correct ranges (found by text search in the sample). */
export function buildPreviewMarkers(model: M.editor.ITextModel, specs: readonly Spec[]): M.editor.IMarkerData[] {
  const out: M.editor.IMarkerData[] = [];
  for (const s of specs) {
    const hits = model.findMatches(s.needle, false, false, true, null, false);
    const r = hits[s.nth ?? 0]?.range;
    if (!r) continue;
    out.push({
      severity: MSEV[s.sev] as M.MarkerSeverity,
      message: s.message,
      code: s.code,
      source: PREVIEW_OWNER,
      tags: s.tags as M.MarkerTag[] | undefined,
      startLineNumber: r.startLineNumber,
      startColumn: r.startColumn,
      endLineNumber: r.endLineNumber,
      endColumn: r.endColumn,
    });
  }
  return out;
}
