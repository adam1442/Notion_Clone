/** Table-of-contents model: a flat heading list (from the live document) nested by level. */
export interface FlatHeading {
  level: number;
  text: string;
  /** ProseMirror position of the heading node, used to scroll to it. */
  pos: number;
}

export interface TocEntry extends FlatHeading {
  children: TocEntry[];
}

/**
 * Nests headings by level. A heading becomes a child of the nearest previous heading with a smaller level,
 * so an H3 directly under an H1 (skipped H2) is still nested rather than dropped or promoted.
 */
export function nestHeadings(headings: readonly FlatHeading[]): TocEntry[] {
  const root: TocEntry[] = [];
  const stack: TocEntry[] = [];
  for (const heading of headings) {
    const entry: TocEntry = { ...heading, children: [] };
    while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= entry.level) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(entry);
    else root.push(entry);
    stack.push(entry);
  }
  return root;
}

export function countEntries(entries: readonly TocEntry[]): number {
  return entries.reduce((sum, e) => sum + 1 + countEntries(e.children), 0);
}
