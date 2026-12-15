import {
  courseToc, data, glossaryMap, leafById, leafIds, leaves, metaLinks, pageTitle, search, store, normalizeFa,
  type Hit, type TocNode,
} from './lib';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ICON: Record<string, string> = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  book: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
const icon = (n: string, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

const STATUS_LABEL: Record<string, string> = { todo: 'به‌زودی', companion: 'همراه', done: 'ترجمه‌شده' };
const ORIGINAL = 'https://learnopengl.com/';

let root: HTMLElement;
let cleanupPage: (() => void) | null = null;

export function mount(el: HTMLElement) {
  root = el;
  applyTheme(store.theme);
  applyFont();
  root.innerHTML = `
  <a class="skip" href="#main">پرش به محتوا</a>
  <div class="read-progress" id="readProgress" role="progressbar" aria-label="پیشرفت مطالعهٔ صفحه" aria-valuemin="0" aria-valuemax="100"></div>
  <header class="topbar">
    <button class="btn icon-btn" id="menuBtn" aria-label="باز و بسته کردن فهرست" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
    <a class="brand" href="#/"><span class="brand-mark" aria-hidden="true">▲</span><span>یادگیری <bdi>OpenGL</bdi> با <bdi>C#</bdi></span></a>
    <button class="search-trigger" id="searchBtn" aria-label="جست‌وجو (Ctrl+K)">${icon('search')}<span>جست‌وجو در درس‌ها…</span><kbd dir="ltr">Ctrl K</kbd></button>
    <div class="tools">
      <button class="btn icon-btn show-sm" id="searchBtn2" aria-label="جست‌وجو">${icon('search')}</button>
      <div class="font-ctl" role="group" aria-label="اندازهٔ متن">
        <button class="btn" id="fontDown" aria-label="کوچک‌تر کردن متن">آ−</button>
        <button class="btn" id="fontUp" aria-label="بزرگ‌تر کردن متن">آ+</button>
      </div>
      <a class="btn icon-btn" href="#/glossary" aria-label="واژه‌نامه" title="واژه‌نامه">${icon('book')}</a>
      <button class="btn icon-btn" id="themeBtn" aria-label="تغییر پوسته"></button>
    </div>
  </header>
  <div class="shell">
    <nav class="sidebar" id="sidebar" aria-label="فهرست درس‌ها"></nav>
    <div class="backdrop" id="backdrop"></div>
    <main id="main" tabindex="-1"></main>
  </div>
  <footer class="site-footer">
    <p>این سایت <strong>ترجمه و اقتباسی</strong> از <a href="${ORIGINAL}" target="_blank" rel="noopener noreferrer"><bdi>LearnOpenGL</bdi></a> نوشتهٔ <bdi>Joey de Vries</bdi> است؛ هر صفحه به مقالهٔ اصلی خودش پیوند دارد.
    کدها تحت مجوز <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer"><bdi>CC BY-NC 4.0</bdi></a>
    و تصاویر و ویدیوها تحت مجوز <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer"><bdi>CC BY 4.0</bdi></a> منتشر شده‌اند.
    نویسنده: <a href="https://twitter.com/JoeyDeVriez" target="_blank" rel="noopener noreferrer"><bdi>@JoeyDeVriez</bdi></a>.</p>
    <p><strong>تغییرات اعمال‌شده:</strong> کدها از C++‎ (GLFW/GLAD/GLM) به C#‎ با OpenTK و WPF GLWpfControl منتقل شده‌اند؛ متن‌های فارسی (یادداشت‌های مطالعه و «نکته مترجم») توسط مترجم نوشته شده‌اند و ترجمهٔ کامل مقاله نیستند؛ تصاویر بدون تغییر هستند. این سایت غیرتجاری و برای مطالعهٔ شخصی است.</p>
  </footer>
  <div class="palette-wrap" id="palette" hidden>
    <div class="palette" role="dialog" aria-modal="true" aria-label="جست‌وجو">
      <input id="palInput" type="search" placeholder="جست‌وجو در عنوان و متن درس‌ها…" autocomplete="off" aria-controls="palList" aria-label="عبارت جست‌وجو">
      <ul id="palList" role="listbox" aria-label="نتایج"></ul>
      <div class="pal-foot" dir="ltr"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
    </div>
  </div>
  <div class="lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="نمایش تصویر"><button class="btn lb-close" aria-label="بستن">✕</button><figure><img alt=""><figcaption></figcaption></figure></div>
  <div class="tooltip" id="tooltip" role="tooltip" hidden></div>`;

  renderSidebar();
  syncThemeBtn();
  bindGlobal();
  window.addEventListener('hashchange', route);
  route();
}

// ---------------- theme / font
function applyTheme(t: string) { document.documentElement.dataset.theme = t; }
function syncThemeBtn() { const b = $('#themeBtn')!; b.innerHTML = icon(store.theme === 'dark' ? 'sun' : 'moon'); b.title = store.theme === 'dark' ? 'پوستهٔ روشن' : 'پوستهٔ تیره'; }
function applyFont() { document.documentElement.style.setProperty('--fs', String(store.fontSize)); }

// ---------------- sidebar
function renderSidebar(currentId?: string) {
  const open = new Set<string>();
  if (currentId) { const l = leafById.get(currentId); if (l) open.add(l.chapterId); }
  const prevOpen = new Set([...document.querySelectorAll<HTMLDetailsElement>('#sidebar details[open]')].map((d) => d.dataset.id!));
  const group = (n: TocNode, depth: number): string => {
    if (!n.children) {
      const status = store.isRead(n.id) ? 'read' : n.status || 'todo';
      const label = status === 'read' ? 'خوانده‌شده' : STATUS_LABEL[status];
      return `<li><a class="nav-link" href="#/p/${n.id}" data-id="${n.id}" data-status="${status}"${n.id === currentId ? ' aria-current="page"' : ''}>
        <span class="nav-title">${esc(pageTitle(n))}</span><span class="badge b-${status}" title="${label}">${status === 'read' ? icon('check') : label}</span></a></li>`;
    }
    const ids = leafIds(n); const read = ids.filter((i) => store.isRead(i)).length;
    const isOpen = open.has(n.id) || prevOpen.has(n.id) || (!currentId && depth === 0 && n.id === 'Getting-started') || (currentId && ids.includes(currentId));
    return `<li><details data-id="${n.id}"${isOpen ? ' open' : ''}><summary><span class="sum-title">${esc(n.titleFa || n.title)}${n.titleFa && n.titleFa !== n.title ? ` <small dir="ltr">${esc(n.title)}</small>` : ''}</span>
      <span class="prog" title="${read} از ${ids.length} صفحه خوانده شده"><span class="prog-bar"><i style="width:${(read / ids.length) * 100}%"></i></span><span class="prog-n">${read}/${ids.length}</span></span></summary>
      <ul>${n.children.map((c) => group(c, depth + 1)).join('')}</ul></details></li>`;
  };
  const marks = store.bookmarks.filter((id) => leafById.has(id));
  const bm = marks.length ? `<div class="side-sec"><h2>نشان‌شده‌ها</h2><ul>${marks.map((id) => `<li><a class="nav-link" href="#/p/${id}"><span class="nav-title">${icon('bookmark', 'sm')} ${esc(pageTitle(leafById.get(id)!))}</span></a></li>`).join('')}</ul></div>` : '';
  const all = leaves.length; const readAll = leaves.filter((l) => store.isRead(l.id)).length;
  $('#sidebar')!.innerHTML = `
    <div class="side-sec overall"><span>پیشرفت کل</span><span class="prog"><span class="prog-bar"><i style="width:${(readAll / all) * 100}%"></i></span><span class="prog-n">${readAll}/${all}</span></span></div>
    ${bm}
    <div class="side-sec"><h2>فهرست درس‌ها</h2><ul class="tree">${courseToc.map((n) => group(n, 0)).join('')}</ul></div>
    <div class="side-sec"><h2>پیوندها</h2><ul>${metaLinks.map((m) => `<li><a class="nav-link" href="${m.url}" target="_blank" rel="noopener noreferrer"><span class="nav-title">${esc(m.title)}</span>${icon('ext', 'sm')}</a></li>`).join('')}
      <li><a class="nav-link" href="#/glossary"><span class="nav-title">واژه‌نامه</span></a></li></ul></div>`;
}

// ---------------- routing
function route() {
  cleanupPage?.(); cleanupPage = null;
  closeNav();
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  const main = $('#main')!;
  if (h.startsWith('/p/')) renderPage(h.slice(3), main);
  else if (h === '/glossary') renderGlossary(main);
  else renderHome(main);
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  $('#readProgress')!.style.width = '0%';
}

function renderHome(main: HTMLElement) {
  document.title = 'یادگیری OpenGL با C# — همراه فارسی LearnOpenGL';
  renderSidebar();
  const done = leaves.filter((l) => data.pages[l.id]);
  const last = store.last && leafById.get(store.last);
  const cards = courseToc.map((n) => {
    const ids = leafIds(n); const avail = ids.filter((i) => data.pages[i]).length;
    const first = ids.find((i) => data.pages[i]) || ids[0];
    return `<a class="card" href="#/p/${first}"><h3>${esc(n.titleFa || n.title)}${n.titleFa ? ` <small dir="ltr">${esc(n.title)}</small>` : ''}</h3>
      <p>${avail} از ${ids.length} صفحه آماده</p><span class="prog-bar"><i style="width:${(avail / ids.length) * 100}%"></i></span></a>`;
  }).join('');
  const marks = store.bookmarks.filter((id) => leafById.has(id));
  main.innerHTML = `<div class="home">
    <section class="hero"><h1>یادگیری <bdi>OpenGL</bdi> مدرن<br>با <bdi>C#</bdi>، <bdi>OpenTK</bdi> و <bdi>WPF</bdi></h1>
      <p>همراه فارسی دورهٔ <bdi>LearnOpenGL</bdi>: یادداشت‌های مطالعه، تصاویر اصلی و کدهای کامل و قابل اجرا برای ویندوز.</p>
      <div class="hero-actions"><a class="btn primary" href="#/p/${last ? last.id : 'Introduction'}">${last ? `ادامهٔ مطالعه: ${esc(pageTitle(last))}` : 'شروع از مقدمه'}</a>
      <button class="btn" id="heroSearch">${icon('search')} جست‌وجو</button></div></section>
    <aside class="box box-notice"><div class="box-body"><p><strong>وضعیت پروژه:</strong> ${done.length} صفحه از ${leaves.length} صفحه آماده است. این صفحه‌ها «همراه» هستند، یعنی ترجمهٔ کامل متن مقاله نیستند؛ فقط یادداشت‌های مترجم، تصاویر اصلی (CC BY 4.0) و کد پورت‌شده به C#‎ (برگرفته از کد CC BY-NC 4.0) دارند. دلیل: مجوز Creative Commons سایت اصلی فقط کد و تصویر را پوشش می‌دهد.</p></div></aside>
    ${marks.length ? `<h2 class="sec">نشان‌شده‌ها</h2><ul class="plain">${marks.map((id) => `<li><a href="#/p/${id}">${esc(pageTitle(leafById.get(id)!))}</a></li>`).join('')}</ul>` : ''}
    <h2 class="sec">فصل‌ها</h2><div class="cards">${cards}</div></div>`;
  $('#heroSearch')!.addEventListener('click', openPalette);
}

function renderGlossary(main: HTMLElement) {
  document.title = 'واژه‌نامه — یادگیری OpenGL با C#';
  renderSidebar();
  const terms = [...data.glossary].sort((a, b) => a.term.localeCompare(b.term));
  main.innerHTML = `<article class="article"><h1>واژه‌نامه</h1>
    <p class="lead">اصطلاحات فنی در سراسر سایت به همین صورت انگلیسی نوشته می‌شوند. با نگه داشتن نشانگر روی هر اصطلاح در متن، توضیح کوتاه آن را می‌بینید.</p>
    <input class="gl-filter" id="glFilter" type="search" placeholder="فیلتر اصطلاحات…" aria-label="فیلتر اصطلاحات">
    <dl class="glossary" id="glList">${terms.map((g) => `<div class="gl-item" data-k="${esc(normalizeFa(g.term + ' ' + g.fa))}"><dt dir="ltr"><bdi>${esc(g.term)}</bdi></dt><dd>${esc(g.fa)}</dd></div>`).join('')}</dl></article>`;
  $('#glFilter')!.addEventListener('input', (e) => {
    const q = normalizeFa((e.target as HTMLInputElement).value);
    document.querySelectorAll<HTMLElement>('#glList .gl-item').forEach((i) => (i.hidden = !!q && !i.dataset.k!.includes(q)));
  });
}

function renderPage(id: string, main: HTMLElement) {
  const leaf = leafById.get(id);
  if (!leaf) { main.innerHTML = '<article class="article"><h1>صفحه پیدا نشد</h1><p><a href="#/">بازگشت به خانه</a></p></article>'; return; }
  const page = data.pages[id];
  store.setLast(id);
  document.title = `${pageTitle(leaf)} — یادگیری OpenGL با C#`;
  renderSidebar(id);
  const idx = leaves.findIndex((l) => l.id === id);
  const prev = leaves[idx - 1]; const next = leaves[idx + 1];
  const statusKey = page ? page.status : 'todo';
  const url = leaf.url || ORIGINAL + id;
  const pager = `<nav class="pager" aria-label="صفحهٔ قبل و بعد">
    ${prev ? `<a class="pg prev" href="#/p/${prev.id}" rel="prev"><span>${icon('right')} قبلی</span><strong>${esc(pageTitle(prev))}</strong></a>` : '<span></span>'}
    ${next ? `<a class="pg next" href="#/p/${next.id}" rel="next"><span>بعدی ${icon('left')}</span><strong>${esc(pageTitle(next))}</strong></a>` : '<span></span>'}</nav>`;
  const heads = page?.headings || [];
  main.innerHTML = `<div class="page-grid">
    <article class="article" data-id="${id}">
      <div class="crumbs"><a href="#/">خانه</a> ‹ ${esc(leaf.chapterTitle)}</div>
      <h1>${esc(pageTitle(leaf))}${leaf.titleFa && leaf.titleFa !== leaf.title ? ` <small dir="ltr">${esc(leaf.title)}</small>` : ''}</h1>
      <div class="meta">
        <span class="badge b-${statusKey}">${STATUS_LABEL[statusKey]}</span>
        ${page ? `<span>حدود ${page.minutes} دقیقه مطالعه</span>` : ''}
        <a href="${url}" target="_blank" rel="noopener noreferrer">مقالهٔ اصلی ${icon('ext', 'sm')}</a>
        <span class="spacer"></span>
        <button class="btn chip" id="bmBtn" aria-pressed="${store.isBookmarked(id)}">${icon('bookmark', 'sm')}<span></span></button>
        <button class="btn chip" id="readBtn" aria-pressed="${store.isRead(id)}">${icon('check', 'sm')}<span></span></button>
      </div>
      <div class="prose" id="prose">${page ? page.html : `<aside class="box box-notice"><div class="box-body"><p>این درس هنوز به این سایت اضافه نشده است. فعلاً می‌توانید <a href="${url}" target="_blank" rel="noopener noreferrer">مقالهٔ اصلی</a> را بخوانید.</p></div></aside>`}</div>
      ${pager}
    </article>
    ${heads.length ? `<aside class="toc" aria-label="فهرست این صفحه"><h2>در این صفحه</h2><ul>${heads.map((h) => `<li class="l${h.level}"><a href="#${h.id}" data-h="${h.id}">${esc(h.text)}</a></li>`).join('')}</ul></aside>` : ''}
  </div>`;
  const syncBtns = () => {
    const bm = $('#bmBtn')!, rd = $('#readBtn')!;
    bm.setAttribute('aria-pressed', String(store.isBookmarked(id))); bm.lastElementChild!.textContent = store.isBookmarked(id) ? 'نشان‌شده' : 'نشان‌گذاری';
    rd.setAttribute('aria-pressed', String(store.isRead(id))); rd.lastElementChild!.textContent = store.isRead(id) ? 'خوانده شد' : 'علامت «خوانده شد»';
  };
  syncBtns();
  $('#bmBtn')!.addEventListener('click', () => { store.toggleBookmark(id); syncBtns(); renderSidebar(id); });
  $('#readBtn')!.addEventListener('click', () => { store.toggleRead(id); syncBtns(); renderSidebar(id); });
  decorateTerms($('#prose')!);
  cleanupPage = setupReading(heads.map((h) => h.id));
}

// glossary tooltips on <bdi> terms
function decorateTerms(scope: HTMLElement) {
  scope.querySelectorAll<HTMLElement>('bdi').forEach((b) => {
    if (b.closest('pre,code,.code-block')) return;
    const g = glossaryMap.get((b.textContent || '').trim().toLowerCase());
    if (!g) return;
    b.classList.add('term'); b.tabIndex = 0; b.dataset.term = g.term;
  });
}

// scroll spy + reading progress
function setupReading(ids: string[]): () => void {
  const bar = $('#readProgress')!;
  let ticking = false;
  const upd = () => {
    ticking = false;
    const art = $('.article'); if (!art) return;
    const r = art.getBoundingClientRect();
    const total = r.height - window.innerHeight; const pct = total > 0 ? Math.min(100, Math.max(0, (-r.top / total) * 100)) : 100;
    bar.style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(Math.round(pct)));
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(upd); } };
  window.addEventListener('scroll', onScroll, { passive: true }); upd();
  let io: IntersectionObserver | null = null;
  if (ids.length) {
    const visible = new Set<string>();
    io = new IntersectionObserver((es) => {
      es.forEach((e) => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
      const cur = ids.find((i) => visible.has(i)) ?? [...ids].reverse().find((i) => (document.getElementById(i)?.getBoundingClientRect().top ?? 1) < 100);
      document.querySelectorAll<HTMLElement>('.toc a').forEach((a) => a.classList.toggle('active', a.dataset.h === cur));
    }, { rootMargin: '-72px 0px -65% 0px' });
    ids.forEach((i) => { const el = document.getElementById(i); if (el) io!.observe(el); });
  }
  return () => { window.removeEventListener('scroll', onScroll); io?.disconnect(); };
}

// ---------------- global handlers
function closeNav() { document.body.classList.remove('nav-open'); $('#menuBtn')?.setAttribute('aria-expanded', 'false'); }
function bindGlobal() {
  $('#menuBtn')!.addEventListener('click', () => {
    const o = document.body.classList.toggle('nav-open'); $('#menuBtn')!.setAttribute('aria-expanded', String(o));
  });
  $('#backdrop')!.addEventListener('click', closeNav);
  $('#searchBtn')!.addEventListener('click', openPalette);
  $('#searchBtn2')!.addEventListener('click', openPalette);
  $('#themeBtn')!.addEventListener('click', () => { const t = store.theme === 'dark' ? 'light' : 'dark'; store.setTheme(t); applyTheme(t); syncThemeBtn(); });
  $('#fontUp')!.addEventListener('click', () => { store.setFontSize(store.fontSize + 1); applyFont(); });
  $('#fontDown')!.addEventListener('click', () => { store.setFontSize(store.fontSize - 1); applyFont(); });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (e.key === 'Escape') { closePalette(); closeLightbox(); closeNav(); }
  });

  // delegated: copy, tabs, zoom, toc smooth scroll
  document.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const copy = t.closest<HTMLButtonElement>('.copy-btn');
    if (copy) {
      const pre = copy.closest('.code-block')?.querySelector('pre');
      try { await navigator.clipboard.writeText(pre?.textContent || ''); copy.textContent = 'کپی شد ✓'; }
      catch { copy.textContent = 'ناموفق'; }
      setTimeout(() => (copy.textContent = 'کپی'), 1600); return;
    }
    const tab = t.closest<HTMLElement>('[role=tab]'); if (tab) { selectTab(tab); return; }
    const img = t.closest<HTMLImageElement>('img[data-zoom]'); if (img) { openLightbox(img); return; }
    if (t.closest('#lightbox') && !t.closest('#lightbox img')) { closeLightbox(); return; }
    const toc = t.closest<HTMLAnchorElement>('.toc a');
    if (toc) { e.preventDefault(); const el = document.getElementById(toc.dataset.h!); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.setAttribute('tabindex', '-1'); el?.focus({ preventScroll: true }); }
    if (t.closest('.sidebar .nav-link')) closeNav();
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.matches('[role=tab]')) {
      const tabs = [...t.parentElement!.querySelectorAll<HTMLElement>('[role=tab]')]; const i = tabs.indexOf(t);
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % tabs.length; else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
      if (n >= 0) { e.preventDefault(); selectTab(tabs[n]); tabs[n].focus(); }
    } else if ((e.key === 'Enter' || e.key === ' ') && t.matches('img[data-zoom]')) { e.preventDefault(); openLightbox(t as HTMLImageElement); }
  });

  // glossary tooltip
  const tip = $('#tooltip')!;
  const show = (el: HTMLElement) => {
    const g = glossaryMap.get(el.dataset.term!.toLowerCase()); if (!g) return;
    tip.innerHTML = `<strong dir="ltr">${esc(g.term)}</strong><span>${esc(g.fa)}</span>`; tip.hidden = false;
    const r = el.getBoundingClientRect(); const w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    const below = r.bottom + 8 + tip.offsetHeight < innerHeight;
    tip.style.top = (below ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + 'px';
  };
  const hide = () => (tip.hidden = true);
  document.addEventListener('mouseover', (e) => { const el = (e.target as HTMLElement).closest<HTMLElement>('.term'); if (el) show(el); });
  document.addEventListener('mouseout', (e) => { if ((e.target as HTMLElement).closest('.term')) hide(); });
  document.addEventListener('focusin', (e) => { const el = (e.target as HTMLElement).closest<HTMLElement>('.term'); if (el) show(el); });
  document.addEventListener('focusout', hide);
}

function selectTab(tab: HTMLElement) {
  const group = tab.closest('[data-tabs]')!;
  group.querySelectorAll<HTMLElement>('[role=tab]').forEach((b) => { const on = b === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  group.querySelectorAll<HTMLElement>('[role=tabpanel]').forEach((p) => (p.hidden = p.id !== tab.getAttribute('aria-controls')));
}

// ---------------- lightbox
let lbFrom: HTMLElement | null = null;
function openLightbox(img: HTMLImageElement) {
  lbFrom = img; const lb = $('#lightbox')!;
  const i = $<HTMLImageElement>('img', lb)!; i.src = img.currentSrc || img.src; i.alt = img.alt;
  $('figcaption', lb)!.textContent = img.alt; lb.hidden = false; $<HTMLButtonElement>('.lb-close', lb)!.focus();
}
function closeLightbox() { const lb = $('#lightbox')!; if (lb.hidden) return; lb.hidden = true; lbFrom?.focus(); }

// ---------------- command palette (Ctrl+K)
let hits: Hit[] = []; let sel = 0;
function openPalette() {
  closeNav();
  const p = $('#palette')!; p.hidden = false;
  const inp = $<HTMLInputElement>('#palInput')!; inp.value = ''; renderHits(''); inp.focus();
}
function closePalette() { const p = $('#palette'); if (p && !p.hidden) p.hidden = true; }
function renderHits(q: string) {
  const list = $('#palList')!;
  if (q.trim()) hits = search(q);
  else hits = leaves.filter((l) => data.pages[l.id]).map((l) => ({ id: l.id, title: pageTitle(l), sub: l.title, chapter: l.chapterTitle, status: l.status || 'todo', snippet: '' }));
  sel = 0;
  list.innerHTML = hits.length ? hits.map((h, i) => `<li role="option" id="pal-${i}" aria-selected="${i === sel}" data-id="${h.id}"><div class="pal-t"><strong>${esc(h.title)}</strong> <small dir="ltr">${esc(h.sub)}</small><span class="pal-ch">${esc(h.chapter)}</span></div>${h.snippet ? `<div class="pal-s">${h.snippet}</div>` : ''}</li>`).join('')
    : '<li class="pal-empty">نتیجه‌ای پیدا نشد.</li>';
}
function moveSel(d: number) {
  if (!hits.length) return; sel = (sel + d + hits.length) % hits.length;
  document.querySelectorAll('#palList li').forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
  $(`#pal-${sel}`)?.scrollIntoView({ block: 'nearest' });
}
function go(id: string) { closePalette(); location.hash = '#/p/' + id; }
document.addEventListener('input', (e) => { if ((e.target as HTMLElement).id === 'palInput') renderHits((e.target as HTMLInputElement).value); });
document.addEventListener('keydown', (e) => {
  if ($('#palette')?.hidden !== false) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1); }
  else if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); go(hits[sel].id); }
  else if (e.key === 'Tab') { e.preventDefault(); }
});
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const li = t.closest<HTMLElement>('#palList li[data-id]'); if (li) { go(li.dataset.id!); return; }
  if (t.id === 'palette') closePalette();
});
