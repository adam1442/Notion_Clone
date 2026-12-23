// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { collectRelativeImages, Markdown } from '../Markdown';

/** Renders to a real DOM (test-only `innerHTML`) so the assertions look at elements, not strings. */
function render(source: string, props: Partial<Parameters<typeof Markdown>[0]> = {}): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(createElement(Markdown, { source, ...props }));
  return host;
}

const FORBIDDEN_TAGS = 'script, iframe, object, embed, style, svg, form, link, meta, base, video, audio';

function assertInert(root: HTMLElement): void {
  expect(root.querySelector(FORBIDDEN_TAGS)).toBeNull();
  for (const el of Array.from(root.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.name.toLowerCase().startsWith('on'), `${el.tagName} has ${attr.name}`).toBe(false);
    }
  }
  for (const a of Array.from(root.querySelectorAll('a[href]'))) {
    expect(/^(https?:|mailto:|#)/i.test(a.getAttribute('href') ?? ''), `href ${a.getAttribute('href')}`).toBe(true);
  }
  for (const img of Array.from(root.querySelectorAll('img'))) {
    expect(/^(data:image\/(png|jpeg|gif|webp);base64,|blob:)/i.test(img.getAttribute('src') ?? ''), `src ${img.getAttribute('src')}`).toBe(true);
  }
}

describe('Markdown rendering (GFM)', () => {
  it('renders headings, emphasis, lists, quotes, rules and code', () => {
    const root = render('# Title\n\nSome *em* and **strong** and `code` and ~~gone~~.\n\n- a\n- b\n\n1. one\n2. two\n\n> quote\n\n---\n\n```cs\nvar x = 1;\n```\n');
    expect(root.querySelector('h1')?.textContent).toBe('Title');
    expect(root.querySelector('em')?.textContent).toBe('em');
    expect(root.querySelector('strong')?.textContent).toBe('strong');
    expect(root.querySelector('del')?.textContent).toBe('gone');
    expect(root.querySelector('code.md-code-inline')?.textContent).toBe('code');
    expect(root.querySelectorAll('ul > li')).toHaveLength(2);
    expect(root.querySelectorAll('ol > li')).toHaveLength(2);
    expect(root.querySelector('blockquote')?.textContent).toContain('quote');
    expect(root.querySelector('hr')).not.toBeNull();
    expect(root.querySelector('.md-code-lang')?.textContent).toBe('cs');
    expect(root.querySelector('pre code')?.textContent).toBe('var x = 1;');
    expect(root.querySelector('.md-copy')).not.toBeNull();
  });

  it('renders task lists and tables', () => {
    const root = render('- [x] done\n- [ ] todo\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n');
    const boxes = Array.from(root.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
    expect(boxes.map((b) => b.hasAttribute('checked'))).toEqual([true, false]);
    expect(boxes.every((b) => b.disabled)).toBe(true);
    expect(root.querySelectorAll('th')).toHaveLength(2);
    expect(root.querySelector('td:last-child')?.getAttribute('style')).toContain('right');
  });

  it('marks every block dir="auto" so Persian renders right-to-left', () => {
    const root = render('# عنوان\n\nاین یک **افزونه** است.\n\n- مورد\n');
    expect(root.querySelector('h1')?.getAttribute('dir')).toBe('auto');
    expect(root.querySelector('p')?.getAttribute('dir')).toBe('auto');
    expect(root.querySelector('ul')?.getAttribute('dir')).toBe('auto');
    expect(root.querySelector('p')?.textContent).toBe('این یک افزونه است.');
  });

  it('gives headings anchors that in-document links point at', () => {
    const root = render('# Install\n\n[go](#install)');
    const heading = root.querySelector('h1');
    expect(heading?.id.endsWith('-install')).toBe(true);
    expect(root.querySelector('a')?.getAttribute('href')).toBe('#install');
  });

  it('shows external links as anchors and keeps the title', () => {
    const root = render('[site](https://example.com "tip")');
    const a = root.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://example.com/');
    expect(a?.getAttribute('title')).toBe('tip');
  });

  it('resolves package images through the resolver only', () => {
    const root = render('![logo](./img/logo.png)', { resolveImage: (p) => (p === 'img/logo.png' ? 'blob:app/1' : undefined) });
    expect(root.querySelector('img')?.getAttribute('src')).toBe('blob:app/1');
    const missing = render('![logo](./img/logo.png)');
    expect(missing.querySelector('img')).toBeNull();
    expect(missing.querySelector('.md-img-missing')).not.toBeNull();
  });

  it('lists the relative images of a document', () => {
    expect(collectRelativeImages('![a](x/a.png) ![b](https://e.com/b.png)\n\n- ![c](./c.gif)\n\n| t |\n|---|\n| ![d](d.webp) |')).toEqual(['x/a.png', 'c.gif', 'd.webp']);
  });

  it('shows a notice when the input is truncated', () => {
    const root = render(`# Big\n\n${'word '.repeat(100)}`, { maxBytes: 64 });
    expect(root.querySelector('.md-truncated')).not.toBeNull();
  });
});

const XSS_CORPUS: Record<string, string> = {
  script: '<script>alert(1)</script>\n\nhello',
  scriptInline: 'text <script>alert(1)</script> text',
  jsLink: '[x](javascript:alert(1))',
  jsLinkCase: '[x](JaVaScRiPt:alert(1))',
  jsLinkTab: '[x](java&#9;script:alert(1))',
  jsLinkEncoded: '[x](&#106;avascript:alert(1))',
  dataLink: '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  fileLink: '[x](file:///C:/Windows/win.ini)',
  autolink: '<javascript:alert(1)>',
  bareJs: 'javascript:alert(1)',
  imgOnerror: '<img src=x onerror=alert(1)>',
  imgOnerrorMd: '![x" onerror="alert(1)](https://e.com/a.png)',
  remoteImg: '![tracker](https://tracker.example/pixel.png)',
  protoRelImg: '![t](//tracker.example/p.png)',
  svgDataImg: '![x](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSkgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIi8+)',
  svgDataRaw: '![x](data:image/svg+xml,<svg onload=alert(1)>)',
  htmlDataImg: '![x](data:text/html,<script>alert(1)</script>)',
  svgBlock: '<svg onload=alert(1)><script>alert(2)</script></svg>',
  iframe: '<iframe src="javascript:alert(1)"></iframe>',
  nestedHtml: '<div><div><div><a href="javascript:alert(1)" onclick="alert(2)">x</a></div></div></div>',
  style: '<style>body{display:none}</style>',
  form: '<form action="https://evil"><input name=x></form>',
  linkInHtmlAttr: '<a href="javascript:alert(1)">x</a>',
  titleBreakout: '[x](https://e.com "\\" onmouseover=\\"alert(1)")',
  codeFence: '```html\n<script>alert(1)</script>\n```',
  tableXss: '| a |\n|---|\n| <img src=x onerror=alert(1)> |',
  refLink: '[x][1]\n\n[1]: javascript:alert(1)',
  meta: '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
  mixedCase: '<ScRiPt>alert(1)</sCrIpT>',
  entityTag: '&lt;script&gt;alert(1)&lt;/script&gt;',
  nulByte: '[x](java\u0000script:alert(1))',
};

describe('XSS corpus', () => {
  for (const [name, source] of Object.entries(XSS_CORPUS)) {
    it(`stays inert: ${name}`, () => {
      assertInert(render(source));
    });
  }

  it('shows raw HTML as text instead of dropping or running it', () => {
    const root = render('<script>alert(1)</script>');
    expect(root.textContent).toContain('<script>alert(1)</script>');
    expect(root.querySelector('script')).toBeNull();
  });

  it('marks blocked links so they are visibly dead', () => {
    const root = render('[x](javascript:alert(1))');
    expect(root.querySelector('a')).toBeNull();
    expect(root.querySelector('.md-link-blocked')?.textContent).toBe('x');
  });

  it('survives a huge document and a nesting bomb', () => {
    const huge = `${'# h\n\ntext **bold** [l](https://e.com)\n\n'.repeat(20_000)}`;
    const started = Date.now();
    const root = render(huge);
    expect(root.querySelector('.md-truncated')).not.toBeNull();
    expect(Date.now() - started).toBeLessThan(15_000);
    const bomb = `${'>'.repeat(5000)} deep`;
    assertInert(render(bomb));
  });
});
