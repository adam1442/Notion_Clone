// Normalises the fetched learnopengl.com DOM so that "paragraph" counts are meaningful:
//  1. empty <p></p> (parser artefacts of stray </p> tags and ad slots) are removed;
//  2. loose text runs that sit directly inside <note>/<warning>/<div>/<blockquote>/root (no <p>) are wrapped in a <p>.
// Used by scripts/extract.mjs (counts) and by the translator's dump tool, so both see the same blocks.
const INLINE = new Set(['a', 'code', 'var', 'function', 'fun', 'def', 'strong', 'em', 'b', 'i', 'span', 'sup', 'sub', 'br', 'small', 'u', 'kbd']);
export function normalizeContent($, root) {
  root.find('p').each((_, p) => { const e = $(p); if (!e.text().trim() && !e.find('img,video').length) e.remove(); });
  // deepest containers first; a container is rebuilt from HTML only if it actually has a loose text run
  const containers = [root, ...root.find('note,warning,div,blockquote').toArray().map((x) => $(x))].reverse();
  const txt = (n) => (n.type === 'text' ? n.data : $(n).text()).trim();
  for (const c of containers) {
    const parts = []; let run = []; let wrapped = false;
    const flush = () => {
      if (run.some((n) => txt(n))) { parts.push('<p>' + run.map((n) => $.html(n)).join('') + '</p>'); wrapped = true; }
      else run.forEach((n) => parts.push($.html(n)));
      run = [];
    };
    for (const n of c.contents().toArray()) {
      if (n.type === 'text' || (n.type === 'tag' && INLINE.has(n.tagName))) run.push(n);
      else { flush(); parts.push($.html(n)); }
    }
    flush();
    if (wrapped) c.html(parts.join(''));
  }
}
