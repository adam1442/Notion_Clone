import data from './xamlSnippets.json';

export interface XamlSnippet {
  prefix: string;
  name: string;
  description: string;
  /** `root` snippets create a whole document (Window, Page, …); `element` snippets go inside an element. */
  kind: 'root' | 'element';
  body: string[];
}

export const XAML_SNIPPETS = data as XamlSnippet[];

/**
 * `xaml.preferGridShorthand` (W2): the Grid snippets can be written with the .NET 10 string shorthand
 * (`<Grid ColumnDefinitions="Auto,*" RowDefinitions="Auto,*,Auto">`) instead of `<Grid.RowDefinitions>` blocks.
 */
export function snippetBody(s: XamlSnippet, shorthand: boolean): string {
  if (!shorthand || !s.body.some((l) => l.includes('<Grid.RowDefinitions>'))) return s.body.join('\n');
  const rows: string[] = [];
  const cols: string[] = [];
  const out: string[] = [];
  let skipping = false;
  for (const line of s.body) {
    if (line.includes('<Grid.RowDefinitions>') || line.includes('<Grid.ColumnDefinitions>')) skipping = true;
    if (skipping) {
      const r = /<RowDefinition Height="([^"]*)"/.exec(line);
      const c = /<ColumnDefinition Width="([^"]*)"/.exec(line);
      if (r) rows.push(r[1]);
      if (c) cols.push(c[1]);
      if (line.includes('</Grid.RowDefinitions>') || line.includes('</Grid.ColumnDefinitions>')) skipping = false;
      continue;
    }
    out.push(line);
  }
  const i = out.findIndex((l) => /^\s*<Grid>\s*$/.test(l));
  if (i >= 0 && (rows.length || cols.length)) out[i] = out[i].replace('<Grid>', `<Grid${cols.length ? ` ColumnDefinitions="${cols.join(',')}"` : ''}${rows.length ? ` RowDefinitions="${rows.join(',')}"` : ''}>`);
  return out.join('\n');
}
