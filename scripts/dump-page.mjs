// Temporary translation aid: dump the fetched, normalized article in reading order.
// Output goes to .work/ and is deliberately excluded from the delivered archive.
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import { normalizeContent } from './normalize.mjs';

const ids = process.argv.slice(2);
if (!ids.length) throw new Error('Usage: node scripts/dump-page.mjs <page-id> [...]');
fs.mkdirSync('.work', { recursive: true });

for (const id of ids) {
  const url = `https://learnopengl.com/${id}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const $ = cheerio.load(await response.text());
  const root = $('#content').first();
  root.find('script,style,iframe,noscript,#disqus_thread,[id*=disqus],.ad,[class*=adsbygoogle],#menu_book,[id*=donat],[class*=donat],[class*=patreon]').remove();
  normalizeContent($, root);

  const math = [];
  root.find('.math').each((_, el) => {
    const node = $(el);
    const raw = node.text().trim();
    const display = raw.startsWith('\\[') || raw.startsWith('$$') || node.is('.math.display') || node.parent().is('div');
    const tex = raw.replace(/^\\\[|^\\\(|^\$\$?/, '').replace(/\\\]$|\\\)$|\$\$?$/, '');
    const token = `⟪M${math.length}${display ? 'D' : ''}⟫`;
    math.push({ token, display, tex });
    node.replaceWith(token);
  });

  const out = [`SOURCE: ${url}`];
  let p = 0;
  let c = 0;
  let l = 0;

  function textWithMath(text) {
    return text.replace(/\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g, (_, displayTex, inlineTex) => {
      const display = displayTex !== undefined;
      const token = `⟪M${math.length}${display ? 'D' : ''}⟫`;
      math.push({ token, display, tex: (display ? displayTex : inlineTex).trim() });
      return token;
    });
  }

  function inline(node) {
    if (node.type === 'text') return textWithMath(node.data);
    if (node.type !== 'tag') return '';
    const el = $(node);
    const tag = node.tagName.toLowerCase();
    const children = () => node.children.map(inline).join('');
    if (tag === 'a') return `[${children()}](${el.attr('href') || ''})`;
    if (['code', 'var', 'function', 'fun'].includes(tag)) return `\`${el.text()}\``;
    if (['def', 'strong', 'b'].includes(tag)) return `**${children()}**`;
    if (['em', 'i'].includes(tag)) return `*${children()}*`;
    if (tag === 'br') return '  \n';
    return children();
  }

  function image(el) {
    const node = $(el);
    out.push(`IMAGE src=${node.attr('src')} alt=${JSON.stringify(node.attr('alt') || '')} title=${JSON.stringify(node.attr('title') || '')}`);
  }

  function walk(el, container = '') {
    for (const node of el.childNodes || []) {
      if (node.type === 'text') {
        const text = node.data.trim();
        if (text) out.push(`LOOSE ${text}`);
        continue;
      }
      if (node.type !== 'tag') continue;
      const tag = node.tagName.toLowerCase();
      const n = $(node);
      if (/^h[1-4]$/.test(tag)) out.push(`H${tag[1]} id=${n.attr('id') || ''} ${n.text().trim()}`);
      else if (tag === 'p') {
        if (!n.text().trim() && n.find('img,video').length) walk(node, container);
        else {
          out.push(`P${++p}${container ? ` ${container}` : ''} ${node.children.map(inline).join('').trim()}`);
          n.find('img').each((_, img) => image(img));
          n.find('video').each((_, video) => {
            const src = $(video).find('source').attr('src') || $(video).attr('src');
            out.push(`VIDEO src=${src}`);
          });
        }
      } else if (tag === 'pre') {
        out.push(`CODE${++c}\n${n.text().replace(/^\n|\s+$/g, '')}\nENDCODE`);
      } else if (tag === 'img') image(node);
      else if (tag === 'video') {
        const src = n.find('source').attr('src') || n.attr('src');
        out.push(`VIDEO src=${src}`);
        n.find('img').each((_, img) => image(img));
        out.push('ENDVIDEO');
      } else if (tag === 'note' || tag === 'warning') {
        out.push(`BEGIN ${tag.toUpperCase()}`);
        walk(node, tag.toUpperCase());
        out.push(`END ${tag.toUpperCase()}`);
      } else if (tag === 'ul' || tag === 'ol') {
        n.children('li').each((i, li) => {
          const clone = $(li).clone();
          clone.children('ul,ol').remove();
          out.push(`LI${++l} ${tag.toUpperCase()}[${i + 1}] ${clone[0].children.map(inline).join('').trim()}`);
          $(li).children('ul,ol').each((_, sub) => walk(sub, container));
        });
      } else if (tag === 'table') out.push(`TABLE\n${n.text().replace(/\s+/g, ' ').trim()}\nENDTABLE`);
      else walk(node, container);
    }
  }

  walk(root[0]);
  const slug = id.replaceAll('/', '--');
  fs.writeFileSync(`.work/${slug}.txt`, out.join('\n\n') + '\n');
  fs.writeFileSync(`.work/${slug}-math.json`, JSON.stringify(math, null, 2));
  console.log(`${id}: ${out.length} records, ${math.length} formulas -> .work/${slug}.txt`);
}
