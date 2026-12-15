// Extraction pipeline: menu -> content/toc.json ; per-page structure, code listings and media -> source/ + public/assets/
// NOTE: article prose is intentionally NOT stored. Only structure counts, headings, code (CC BY-NC 4.0) and media (CC BY 4.0).
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeContent } from './normalize.mjs';

const BASE = 'https://learnopengl.com';
const PAGES = (process.argv[2] ? process.argv[2].split(',') : [
  'Introduction', 'Getting-started/OpenGL', 'Getting-started/Creating-a-window',
  'Getting-started/Hello-Window', 'Getting-started/Hello-Triangle',
]);

const fa = {
  'Introduction': 'مقدمه', 'Getting-started': 'شروع به کار', 'Lighting': 'نورپردازی', 'Model-Loading': 'بارگذاری مدل',
  'Advanced-OpenGL': 'OpenGL پیشرفته', 'Advanced-Lighting': 'نورپردازی پیشرفته', 'PBR': 'رندر فیزیکی (PBR)',
  'In-Practice': 'در عمل', 'Guest-Articles': 'مقالات مهمان', 'Getting-started/OpenGL': 'OpenGL',
  'Getting-started/Creating-a-window': 'ساخت پنجره', 'Getting-started/Hello-Window': 'سلام پنجره',
  'Getting-started/Hello-Triangle': 'سلام مثلث', 'Getting-started/Shaders': 'Shaderها',
  'Getting-started/Textures': 'Textureها', 'Getting-started/Transformations': 'تبدیل‌ها',
  'Getting-started/Coordinate-Systems': 'دستگاه‌های مختصات', 'Getting-started/Camera': 'دوربین',
  'Getting-started/Review': 'مرور',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, bin = false) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      return bin ? Buffer.from(await r.arrayBuffer()) : await r.text();
    } catch (e) { if (i === 2) throw e; await sleep(800); }
  }
}
const slugOf = (id) => id.replace(/\//g, '--');

// ---- 1. TOC from the site menu
const home = cheerio.load(await get(BASE + '/'));
const status = (id) => (PAGES.includes(id) ? 'companion' : 'todo');
function walk(ol, $) {
  const out = [];
  ol.children('li').each((_, li) => {
    const $li = $(li); const id = $li.attr('id');
    const a = $li.children('a').first(); const span = $li.children('span').first();
    const sub = $li.children('ol').first();
    const title = (a.length ? a.text() : span.text()).trim();
    const node = { id, title, titleFa: fa[id] || null };
    if (sub.length) node.children = walk(sub, $);
    else { node.url = a.attr('href'); node.status = status(id); }
    out.push(node);
  });
  return out;
}
const rootOl = home('li#Introduction').parent();
const toc = walk(rootOl, home);
fs.mkdirSync('content', { recursive: true });
fs.writeFileSync('content/toc.json', JSON.stringify({ source: BASE, generated: new Date().toISOString(), items: toc }, null, 2));
let n = 0; (function c(a) { a.forEach((x) => (x.children ? c(x.children) : n++)); })(toc);
console.log('TOC leaf pages:', n, '| top-level:', toc.map((t) => t.id).join(', '));

// ---- 2. Pages
fs.mkdirSync('source', { recursive: true });
const failed = [];
for (const id of PAGES) {
  const url = `${BASE}/${id}`;
  const $ = cheerio.load(await get(url));
  const root = $('#content').first();
  root.find('script,style,iframe,noscript,#disqus_thread,[id*=disqus],.ad,[class*=adsbygoogle],#menu_book,[id*=donat],[class*=donat],[class*=patreon]').remove();
  normalizeContent($, root); // drop empty <p>, wrap loose text runs: see scripts/normalize.mjs
  const chapter = id.includes('/') ? id.split('/')[0].toLowerCase() : 'introduction';
  const dir = path.join('public/assets', chapter);
  fs.mkdirSync(dir, { recursive: true });

  const blocks = []; const images = []; const videos = []; const code = [];
  const counts = { headings: 0, paragraphs: 0, listItems: 0, images: 0, videos: 0, codeBlocks: 0, math: 0, links: 0, tables: 0 };
  const headings = [];
  root.find('*').each((_, el) => {
    const t = el.tagName?.toLowerCase();
    if (/^h[1-4]$/.test(t)) { counts.headings++; headings.push({ level: +t[1], text: $(el).text().trim() }); blocks.push({ type: 'heading', level: +t[1] }); }
    else if (t === 'p') { counts.paragraphs++; blocks.push({ type: 'p' }); }
    else if (t === 'li') { counts.listItems++; }
    else if (t === 'table') { counts.tables++; blocks.push({ type: 'table' }); }
    else if (t === 'a' && $(el).attr('href')) counts.links++;
    else if (t === 'pre') {
      const text = $(el).text().replace(/\s+$/, '');
      const lang = ($(el).find('code').attr('class') || $(el).attr('class') || '').replace(/.*language-(\w+).*/, '$1');
      code.push({ index: code.length, lang, lines: text.split('\n').length, text }); counts.codeBlocks++; blocks.push({ type: 'code', index: code.length - 1 });
    } else if (t === 'img') {
      const src = $(el).attr('src'); if (!src) return;
      images.push({ src, order: blocks.length }); counts.images++; blocks.push({ type: 'image', src });
    } else if (t === 'video') {
      const src = $(el).find('source').attr('src') || $(el).attr('src'); if (!src) return;
      videos.push({ src, order: blocks.length }); counts.videos++; blocks.push({ type: 'video', src });
    }
  });
  const html = root.html() || '';
  counts.math = (html.match(/\\\(|\\\[|class="math|<mjx|katex|\\begin\{equation\}/g) || []).length;
  // download media
  for (const m of [...images, ...videos]) {
    const abs = new URL(m.src, url + '/').href;
    const file = path.basename(new URL(abs).pathname);
    m.local = `assets/${chapter}/${file}`; m.abs = abs;
    try { fs.writeFileSync(path.join('public', m.local), await get(abs, true)); m.ok = true; }
    catch (e) { m.ok = false; failed.push(abs + ' ' + e.message); }
  }
  fs.writeFileSync(`source/${slugOf(id)}.json`, JSON.stringify({ id, url, chapter, counts, headings, blocks, images, videos, code }, null, 2));
  console.log(id, JSON.stringify(counts), 'media ok:', [...images, ...videos].filter((m) => m.ok).length + '/' + (images.length + videos.length));
}
fs.writeFileSync('source/_failed-downloads.json', JSON.stringify(failed, null, 2));
console.log('FAILED:', failed);
