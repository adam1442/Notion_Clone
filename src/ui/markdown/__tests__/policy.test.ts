import { describe, expect, it } from 'vitest';
import { classifyImage, classifyLink, isSafeDataImage, MAX_DATA_IMAGE_BYTES, normalizePackagePath, slugify, truncateMarkdown } from '../policy';

describe('classifyLink', () => {
  it('accepts https, http and mailto', () => {
    expect(classifyLink('https://example.com/a?b=1')).toEqual({ kind: 'external', url: 'https://example.com/a?b=1' });
    expect(classifyLink('http://example.com').kind).toBe('external');
    expect(classifyLink('mailto:a@b.co').kind).toBe('external');
  });

  it('accepts in-document anchors and decodes them', () => {
    expect(classifyLink('#install')).toEqual({ kind: 'anchor', id: 'install' });
    expect(classifyLink('#%D8%B3%D9%84%D8%A7%D9%85')).toEqual({ kind: 'anchor', id: 'سلام' });
    expect(classifyLink('#').kind).toBe('blocked');
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'java\u200bscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///C:/Windows/System32',
    'ftp://example.com',
    'tauri://localhost',
    'blob:https://x/y',
    '//evil.example/x',
    'relative/path.md',
    '',
  ])('blocks %j', (href) => {
    expect(classifyLink(href).kind).toBe('blocked');
  });

  it('blocks an http link without a host', () => {
    expect(classifyLink('http://').kind).toBe('blocked');
  });
});

describe('images', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo=';

  it('accepts small raster data URIs only', () => {
    expect(isSafeDataImage(tinyPng)).toBe(true);
    expect(isSafeDataImage('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isSafeDataImage('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
    expect(isSafeDataImage('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSafeDataImage('data:image/png,not-base64')).toBe(false);
    expect(isSafeDataImage('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
  });

  it('rejects data images above 1 MiB', () => {
    const big = `data:image/png;base64,${'A'.repeat(Math.ceil(((MAX_DATA_IMAGE_BYTES + 10) * 4) / 3))}`;
    expect(isSafeDataImage(big)).toBe(false);
    const ok = `data:image/png;base64,${'A'.repeat(1000)}`;
    expect(isSafeDataImage(ok)).toBe(true);
  });

  it('never loads remote images', () => {
    for (const src of ['https://example.com/a.png', 'http://example.com/a.png', '//example.com/a.png', 'ftp://x/a.png', 'file:///c:/a.png', 'blob:https://x/1']) {
      expect(classifyImage(src).kind).toBe('blocked');
    }
  });

  it('resolves package-relative paths and refuses escapes', () => {
    expect(classifyImage('./img/a.png')).toEqual({ kind: 'package', path: 'img/a.png' });
    expect(classifyImage('img//b.png?raw=1')).toEqual({ kind: 'package', path: 'img/b.png' });
    for (const src of ['../secret.png', 'a/../../b.png', '/etc/passwd', 'C:\\x.png', 'a\\b.png', '%2e%2e/x.png']) {
      expect(classifyImage(src).kind).toBe('blocked');
    }
    expect(normalizePackagePath('a/b/../c.png')).toBe('a/c.png');
  });
});

describe('truncateMarkdown', () => {
  it('keeps small input unchanged', () => {
    expect(truncateMarkdown('# hi', 100)).toEqual({ text: '# hi', truncated: false });
  });

  it('cuts at the byte limit without breaking a multi-byte character', () => {
    const persian = 'سلام '.repeat(200);
    const result = truncateMarkdown(persian, 101);
    expect(result.truncated).toBe(true);
    expect(new TextEncoder().encode(result.text).length).toBeLessThanOrEqual(101);
    expect(result.text).not.toContain('\ufffd');
  });

  it('caps the 256 KiB default', () => {
    const result = truncateMarkdown('a'.repeat(300 * 1024));
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBe(256 * 1024);
  });
});

describe('slugify', () => {
  it('keeps Unicode letters', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
    expect(slugify('نصب افزونه')).toBe('نصب-افزونه');
  });
});
