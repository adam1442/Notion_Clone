// content/pages/*.md  +  content/toc.json + content/glossary.json  ->  src/generated/content.json
// Run: node scripts/build-content.mjs   (then: npm run build)
import fs from 'node:fs';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import katex from 'katex';
import { createHighlighter } from 'shiki';

const ROOT = process.cwd();
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const tocJson = JSON.parse(read('content/toc.json'));
const glossary = JSON.parse(read('content/glossary.json')).terms;

const LANG_ALIASES = { xaml: 'xml', csproj: 'xml', cs: 'csharp', 'c#': 'csharp', 'c++': 'cpp', sh: 'bash', shell: 'bash' };
const LANG_LABEL = { csharp: 'C#', glsl: 'GLSL', xml: 'XAML / XML', cpp: 'C++', bash: 'Shell', json: 'JSON', text: 'Text' };
const hl = await createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: ['csharp', 'glsl', 'xml', 'cpp', 'bash', 'json'],
});

const slugify = (s) =>
  'h-' + s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\u200c]+/gu, '-').replace(/^-|-$/g, '');

function codeBlock(code, infoRaw, env) {
  const info = infoRaw.trim();
  let lang = (info.split(/\s+/)[0] || 'text').toLowerCase();
  lang = LANG_ALIASES[lang] || lang;
  const inc = info.match(/include=(\S+)/);
  const title = (info.match(/title="([^"]*)"/) || [])[1] || '';
  if (inc) { code = fs.readFileSync(path.join(ROOT, inc[1]), 'utf8').replace(/\s+$/, ''); env.includes.push(inc[1]); }
  else code = code.replace(/\n$/, '');
  if (!hl.getLoadedLanguages().includes(lang)) lang = 'text';
  const body = hl.codeToHtml(code, { lang, themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false });
  env.codeBlocks++;
  return `<div class="code-block" dir="ltr" data-lang="${lang}">` +
    `<div class="code-head"><span class="code-title">${esc(title)}</span><span class="code-lang">${LANG_LABEL[lang] || lang}</span>` +
    `<button class="copy-btn" type="button" aria-label="کپی کد">کپی</button></div>${body}</div>`;
}

const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
md.renderer.rules.fence = (tokens, i, _o, env) => codeBlock(tokens[i].content, tokens[i].info, env);
md.renderer.rules.code_block = (tokens, i, _o, env) => codeBlock(tokens[i].content, '', env);
md.renderer.rules.heading_open = (tokens, i, _o, env) => {
  const level = +tokens[i].tag[1];
  const text = tokens[i + 1].children.map((t) => t.content).join('');
  const id = slugify(text) + '-' + (env.hcount = (env.hcount || 0) + 1);
  if (!env.noHeadings && (level === 2 || level === 3)) env.headings.push({ id, text, level });
  env.counts.headings++;
  return `<h${level} id="${id}"${env.noHeadings ? ' class="in-box"' : ''}>`;
};
md.renderer.rules.image = (tokens, i, _o, env) => {
  const t = tokens[i]; const src = t.attrGet('src'); const cap = t.attrGet('title') || '';
  env.images.push(src); env.counts.images++;
  const alt = esc(t.content);
  return `<figure class="figure"><img src="${esc(src)}" alt="${alt}" loading="lazy" tabindex="0" data-zoom>` +
    `<figcaption>${esc(cap)}<span class="credit">تصویر از LearnOpenGL (Joey de Vries) — CC BY 4.0</span></figcaption></figure>`;
};
const defLinkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, i, o, env, self) => {
  const href = tokens[i].attrGet('href') || ''; env.counts.links++;
  if (/^https?:/.test(href)) { tokens[i].attrSet('target', '_blank'); tokens[i].attrSet('rel', 'noopener noreferrer'); }
  return defLinkOpen(tokens, i, o, env, self);
};
md.renderer.rules.table_open = () => '<div class="table-wrap"><table>';
md.renderer.rules.table_close = () => '</table></div>';
// tight-list paragraphs are hidden and image-only paragraphs are figures: neither is a prose paragraph
md.renderer.rules.paragraph_open = (t, i, o, env, s) => {
  const c = t[i + 1]?.children; const imgOnly = c?.length === 1 && c[0].type === 'image';
  if (!t[i].hidden && !imgOnly) env.counts.paragraphs++;
  return s.renderToken(t, i, o);
};
md.renderer.rules.list_item_open = (t, i, o, env, s) => { env.counts.listItems++; return s.renderToken(t, i, o); };

function renderMath(src, env) {
  env.math = [];
  const stash = (tex, display) => {
    const k = `@@MATH${env.math.length}@@`;
    env.math.push(katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false, output: 'html' }));
    return k;
  };
  return src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => stash(t, true))
    .replace(/(?<![\\$\w])\$([^$\n]+?)\$(?![\w$])/g, (_, t) => stash(t, false));
}
const restoreMath = (html, env) => html.replace(/@@MATH(\d+)@@/g, (_, n) => env.math[+n]);

function renderBlocks(src, env) {
  const lines = src.split('\n'); const out = []; let buf = [];
  const flush = () => { if (buf.length) { out.push(md.render(buf.join('\n'), env)); buf = []; } };
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^:::([\w-]+)(?:[ \t]+(\S.*?))?\s*$/);
    if (!m) { buf.push(lines[i]); continue; }
    flush();
    let j = i + 1; const inner = [];
    while (j < lines.length && lines[j].trim() !== ':::') inner.push(lines[j++]);
    out.push(container(m[1], inner.join('\n'), env, m[2]));
    i = j;
  }
  flush();
  return out.join('\n');
}

function container(kind, inner, env, arg) {
  if (kind === 'video') { // :::video assets/x.mp4  + one markdown image line = the original <video> fallback/poster image
    const im = inner.match(/!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)/);
    // (fix: a video without a fallback image, e.g. "collisions_complete.mp4", used to crash here; the poster is now optional and only a real image is counted)
    if (im) { env.images.push(im[2]); env.counts.images++; }
    const caption = im ? (im[3] || im[1]) : inner.replace(/<[^>]+>/g, '').trim();
    return `<figure class="figure figure-video"><video controls loop muted playsinline preload="metadata"${im ? ` poster="${esc(im[2])}"` : ''}><source src="${esc(arg)}" type="video/mp4"></video>` +
      `<figcaption>${esc(caption)}<span class="credit">ویدیو از LearnOpenGL (Joey de Vries) — CC BY 4.0</span></figcaption></figure>`;
  }
  if (kind === 'tabs') {
    const toks = md.parse(inner, env).filter((t) => t.type === 'fence');
    const codeBefore = env.codeBlocks; // full-sample tabs are a translator addition: not counted against the source
    const tabs = toks.map((t, k) => ({ title: (t.info.match(/title="([^"]*)"/) || [])[1] || `Tab ${k + 1}`, html: codeBlock(t.content, t.info, env) }));
    env.codeBlocks = codeBefore;
    env.counts.tabGroups++;
    const id = 'tabs' + (env.tabId = (env.tabId || 0) + 1);
    return `<div class="code-tabs" data-tabs dir="ltr"><div class="tab-list" role="tablist">` +
      tabs.map((t, k) => `<button role="tab" id="${id}-t${k}" aria-controls="${id}-p${k}" aria-selected="${k === 0}" tabindex="${k === 0 ? 0 : -1}">${esc(t.title)}</button>`).join('') +
      `</div>` + tabs.map((t, k) => `<div role="tabpanel" id="${id}-p${k}" aria-labelledby="${id}-t${k}"${k ? ' hidden' : ''}>${t.html}</div>`).join('') + `</div>`;
  }
  const saved = env.noHeadings;
  if (kind === 'cpp') env.noHeadings = true;
  // translator-added boxes never count towards the source-parity statistics
  const quiet = ['translator-note', 'cpp', 'notice'].includes(kind);
  const realCounts = env.counts, realCode = env.codeBlocks;
  if (quiet) env.counts = { headings: 0, paragraphs: 0, listItems: 0, images: 0, links: 0, tabGroups: 0, translatorNotes: 0 };
  const body = renderBlocks(inner, env);
  if (quiet) { env.counts = realCounts; env.codeBlocks = realCode; }
  env.noHeadings = saved;
  switch (kind) {
    case 'translator-note':
      env.counts.translatorNotes++;
      return `<aside class="box box-translator" role="note"><div class="box-title">نکته مترجم</div><div class="box-body">${body}</div></aside>`;
    case 'cpp':
      return `<details class="box box-cpp"><summary>در نسخه اصلی (C++)</summary><div class="box-body">${body}</div></details>`;
    case 'note': // the original author's <note> box (counted, part of the translation)
      return `<aside class="box box-note" role="note"><div class="box-body">${body}</div></aside>`;
    case 'warning': // the original author's <warning> box
      return `<aside class="box box-warning" role="note"><div class="box-body">${body}</div></aside>`;
    case 'notice':
      return `<aside class="box box-notice" role="note"><div class="box-body">${body}</div></aside>`;
    default: throw new Error('unknown container ' + kind);
  }
}

const NOTICE = `:::notice
**این صفحه ترجمهٔ مقاله نیست.** مجوزهای Creative Commons سایت LearnOpenGL فقط **کدها** (CC BY-NC 4.0) و **تصاویر و ویدیوها** (CC BY 4.0) را پوشش می‌دهند و برای متن مقاله مجوز بازنشر یا ترجمه‌ای اعلام نشده است. به همین دلیل اینجا فقط این‌ها آمده است: یادداشت‌های مطالعهٔ مترجم (به زبان خود مترجم)، تصاویر اصلی درس به همان ترتیب، و کد پورت‌شده به C#‎ که در پوشهٔ \`samples/\` قابل اجراست. برای متن کامل، [مقالهٔ اصلی](@URL@) را بخوانید.
:::
`;

// ---- pages
const leaves = []; (function f(a, chapter) { for (const n of a) { if (n.children) f(n.children, chapter || n); else leaves.push({ ...n, chapter: chapter?.id || n.id }); } })(tocJson.items);
const byId = Object.fromEntries(leaves.map((l) => [l.id, l]));
const pages = {};
const dir = path.join(ROOT, 'content/pages');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
  const raw = fs.readFileSync(path.join(dir, f), 'utf8');
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = Object.fromEntries(fm[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const entry = byId[meta.id]; if (!entry) throw new Error('page not in toc: ' + meta.id);
  const env = { headings: [], includes: [], images: [], codeBlocks: 0, counts: { headings: 0, paragraphs: 0, listItems: 0, images: 0, links: 0, tabGroups: 0, translatorNotes: 0 } };
  let body = raw.slice(fm[0].length);
  if (entry.status !== 'done') body = NOTICE.replace('@URL@', entry.url) + '\n' + body;
  let html = renderBlocks(renderMath(body, env), env);
  html = restoreMath(html, env);
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  pages[meta.id] = {
    id: meta.id, title: meta.title, titleFa: meta.titleFa || null, url: entry.url, chapter: entry.chapter,
    status: entry.status === 'todo' ? 'companion' : entry.status, html, headings: env.headings, text,
    minutes: Math.max(1, Math.round(text.split(' ').length / 180)),
    stats: { ...env.counts, codeBlocks: env.codeBlocks, images: env.images, includes: env.includes },
  };
  console.log('built', meta.id, JSON.stringify({ ...pages[meta.id].stats, images: env.images.length }));
}

fs.mkdirSync(path.join(ROOT, 'src/generated'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'src/generated/content.json'), JSON.stringify({ toc: tocJson.items, glossary, pages }));
console.log('wrote src/generated/content.json', Object.keys(pages).length, 'pages');
