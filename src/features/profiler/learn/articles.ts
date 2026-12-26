/** The Learn articles live in docs/profiler/LEARN and are bundled as separate lazy chunks. */
const FILES = import.meta.glob('../../../../docs/profiler/LEARN/*.md', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const IMAGES = import.meta.glob('../../../../docs/profiler/LEARN/img/*.svg', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const BASE = '../../../../docs/profiler/LEARN/';

export const ARTICLES: readonly { id: string; title: string }[] = [
  { id: 'first-profile', title: 'Your first profile in 2 minutes' },
  { id: 'flame-graph', title: 'Reading a flame graph' },
  { id: 'gc', title: 'Understanding the GC in 5 minutes' },
  { id: 'memory-leak', title: 'Finding a memory leak step by step' },
  { id: 'ui-freezes', title: 'Fixing UI freezes in WPF' },
  { id: 'wall-clock', title: 'Wall-clock vs CPU time' },
  { id: 'release-debug', title: 'Release vs Debug' },
];

/** The article text and its diagrams as data URLs (the only images the Markdown view accepts from a bundle). */
export async function loadArticle(id: string): Promise<{ text: string; images: Record<string, string> }> {
  const load = FILES[`${BASE}${id}.md`];
  if (!load) throw new Error(`unknown article ${id}`);
  const text = await load();
  const images: Record<string, string> = {};
  for (const [, path] of text.matchAll(/\]\((img\/[a-z-]+\.svg)\)/g)) {
    const svg = await IMAGES[BASE + path]?.();
    if (svg) images[path] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  return { text, images };
}
