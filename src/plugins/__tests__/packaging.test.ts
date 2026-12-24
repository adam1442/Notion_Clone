import { deflateSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { MAX_ICON_BYTES, pngProblem, readPngInfo, svgProblems } from '../packaging/images';
import { checkRegexSource } from '../packaging/regexGuard';
import { DEFAULT_LIMITS, PackageError, crc32, readKPlugin, sha256Hex, writeKPlugin } from '../packaging/kplugin';
import { baseManifest, buildPackage, ICON_SVG } from './helpers';
import { rawZip, type RawEntry } from './rawZip';

const enc = new TextEncoder();
const manifestJson = JSON.stringify(baseManifest());
const good = (): RawEntry[] => [
  { name: 'plugin.json', data: manifestJson },
  { name: 'icon.svg', data: ICON_SVG },
  { name: 'README.md', data: '# hi' },
];
const rejects = async (bytes: Uint8Array, re: RegExp, limits = DEFAULT_LIMITS): Promise<void> => {
  const err = await readKPlugin(bytes, limits).then(() => null, (e: unknown) => e);
  expect(err, 'expected the package to be rejected').toBeInstanceOf(PackageError);
  expect((err as PackageError).message).toMatch(re);
};

function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

describe('PNG icons', () => {
  it('reads the IHDR size', () => expect(readPngInfo(png(128, 128))).toEqual({ width: 128, height: 128 }));
  it('accepts square ≥128', () => expect(pngProblem(png(256, 256))).toBeNull());
  it('rejects small icons', () => expect(pngProblem(png(64, 64))).toMatch(/at least 128/));
  it('rejects non-square icons', () => expect(pngProblem(png(256, 128))).toMatch(/square/));
  it('rejects non-PNG bytes', () => expect(pngProblem(enc.encode('GIF89a......................'))).toMatch(/not a valid PNG/));
  it('rejects truncated data', () => expect(readPngInfo(new Uint8Array(10))).toBeNull());
  it('exposes the 256 KiB limit', () => expect(MAX_ICON_BYTES).toBe(262144));
});

describe('SVG validation', () => {
  it('accepts a plain SVG', () => expect(svgProblems(ICON_SVG)).toEqual([]));
  it('accepts internal references', () => expect(svgProblems('<svg><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use href="#g"/></svg>')).toEqual([]));
  it.each([
    ['script element', '<svg><script>alert(1)</script></svg>', /<script>/],
    ['uppercase script', '<svg><SCRIPT>1</SCRIPT></svg>', /<script>/],
    ['foreignObject', '<svg><foreignObject><div/></foreignObject></svg>', /foreignobject/i],
    ['onload attribute', '<svg onload="x()"></svg>', /on\*/],
    ['onclick attribute', '<svg><rect onclick = "x()"/></svg>', /on\*/],
    ['javascript: URL', '<svg><a href="javascript:alert(1)"><rect/></a></svg>', /script URLs/],
    ['external href', '<svg><image href="http://evil.test/x.png"/></svg>', /external reference/],
    ['xlink external', '<svg><image xlink:href="https://evil.test/x.png"/></svg>', /external reference/],
    ['external url()', '<svg><rect fill="url(http://evil.test/p)"/></svg>', /external url/],
    ['@import', '<svg><rect style="@import url(#a)"/></svg>', /@import|style/],
    ['style element', '<svg><style>rect{fill:red}</style></svg>', /<style>/],
    ['DOCTYPE', '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>', /DOCTYPE/],
    ['iframe', '<svg><iframe src="#"/></svg>', /iframe/],
    ['no svg root', '<html></html>', /missing <svg>/],
    ['animate', '<svg><animate attributeName="href" to="javascript:1"/></svg>', /animate/],
  ])('rejects %s', (_n, svg, re) => expect(svgProblems(svg).join(' | ')).toMatch(re));
});

describe('regex guard', () => {
  it.each(['\\b(class|struct|enum)\\b', '[a-zA-Z_]\\w*', '//.*$', '"([^"\\\\]|\\\\.)*"', '\\d+(\\.\\d+)?', '/\\*', '#\\s*(if|else|endif)', '(?:foo|bar)+', '[+*]+', '\\w+\\s*\\('])('accepts %s', (src) => {
    expect(checkRegexSource(src)).toEqual({ ok: true });
  });
  it.each([
    ['(a+)+$', /nested quantifiers/],
    ['(a*)*b', /nested quantifiers/],
    ['(.*a){10,}', /nested quantifiers/],
    ['(x+x+)+y', /nested quantifiers/],
    ['(a|aa)+$', /overlapping/],
    ['(a|a)*$', /overlapping/],
    ['(\\w|\\d)+$', /overlapping/],
    ['(a)\\1', /back-references/],
    ['(?<n>a)\\k<n>', /back-references/],
    ['(', /does not compile/],
    ['[z-a]', /does not compile/],
    ['a'.repeat(601), /longer than/],
  ])('rejects %s', (src, re) => {
    const v = checkRegexSource(src);
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(re);
  });
  it('rejects non-strings', () => expect(checkRegexSource(5 as unknown as string).ok).toBe(false));
  it('handles flags', () => expect(checkRegexSource('abc', 'i').ok).toBe(true));
  it('evaluates quickly on pathological input for accepted patterns', () => {
    const start = Date.now();
    for (const p of ['\\w+\\s*\\(', '"([^"\\\\]|\\\\.)*"']) expect(checkRegexSource(p).ok).toBe(true);
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('readKPlugin: happy path', () => {
  it('round-trips writeKPlugin → readKPlugin with the sha256 of the bytes', async () => {
    const bytes = buildPackage();
    const r = await readKPlugin(bytes);
    expect(r.manifest.id).toBe('acme.demo');
    expect(r.files.has('icon.svg')).toBe(true);
    expect(r.sha256).toBe(await sha256Hex(bytes));
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it('is deterministic', () => expect(buildPackage()).toEqual(buildPackage()));
  it('tolerates a UTF-8 BOM in plugin.json', async () => {
    const r = await readKPlugin(writeKPlugin({ 'plugin.json': new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode(manifestJson)]), 'icon.svg': ICON_SVG, 'README.md': '#' }));
    expect(r.manifest.id).toBe('acme.demo');
  });
  it('accepts a valid PNG icon and Persian file contents', async () => {
    const m = baseManifest({ icon: 'icon.png' });
    const r = await readKPlugin(buildPackage(m, { 'icon.png': png(256, 256), 'icon.svg': null, 'README.md': '# افزونه\nسلام دنیا' }));
    expect(new TextDecoder().decode(r.files.get('README.md'))).toContain('سلام');
  });
  it('accepts directory entries and nested assets', async () => {
    const r = await readKPlugin(rawZip([...good(), { name: 'assets/' }, { name: 'assets/a.txt', data: 'x' }]));
    expect(r.files.has('assets/a.txt')).toBe(true);
  });
  it('accepts deflated entries', async () => {
    const data = enc.encode('hello '.repeat(100));
    const r = await readKPlugin(rawZip([...good(), { name: 'assets/h.txt', data, deflated: deflateSync(data) }]));
    expect(r.files.get('assets/h.txt')!.length).toBe(600);
  });
});

describe('readKPlugin: hostile archives', () => {
  it.each([
    ['zip-slip ..', '../evil.txt', /unsafe entry name/],
    ['zip-slip nested ..', 'a/../../evil.txt', /unsafe entry name/],
    ['absolute path', '/etc/passwd', /unsafe entry name/],
    ['drive letter', 'C:/Windows/x.dll', /unsafe entry name/],
    ['drive letter relative', 'C:evil.txt', /unsafe entry name/],
    ['backslash separators', 'a\\..\\evil.txt', /unsafe entry name/],
    ['NUL byte', 'a\u0000.txt', /unsafe entry name/],
    ['reserved name CON', 'assets/CON.txt', /reserved Windows name/],
    ['reserved name nul', 'nul', /reserved Windows name/],
    ['reserved name COM1', 'com1.png', /reserved Windows name/],
    ['trailing dot', 'assets/file.', /end with a dot/],
    ['trailing space', 'assets/file ', /end with a dot or a space/],
    ['invalid Windows char', 'a<b.txt', /invalid on Windows/],
    ['empty segment', 'a//b.txt', /empty/],
    ['dot segment', './a.txt', /empty/],
  ])('rejects %s', async (_n, name, re) => {
    await rejects(rawZip([...good(), { name, data: 'x' }]), re);
  });
  it('rejects duplicate entries', async () => rejects(rawZip([...good(), { name: 'README.md', data: 'again' }]), /duplicate entry/));
  it('rejects names that differ only by case', async () => rejects(rawZip([...good(), { name: 'assets/A.txt', data: '1' }, { name: 'assets/a.txt', data: '2' }]), /differs only by case/));
  it('rejects symbolic links', async () => rejects(rawZip([...good(), { name: 'link', data: '../../etc/passwd', unixMode: 0o120777 }]), /symbolic links/));
  it('accepts regular unix files', async () => expect((await readKPlugin(rawZip([...good(), { name: 'run.js', data: '1', unixMode: 0o100644 }]))).files.has('run.js')).toBe(true));
  it('rejects encrypted entries', async () => rejects(rawZip([...good(), { name: 'secret.bin', data: 'x', flags: 0x801 }]), /encrypted/));
  it('rejects unknown compression methods', async () => rejects(rawZip([...good(), { name: 'x.bin', data: 'x', method: 99 }]), /compression method 99/));
  it('rejects too many entries', async () => rejects(rawZip([...good(), { name: 'a.txt', data: '1' }, { name: 'b.txt', data: '2' }]), /entries \(limit 4\)/, { ...DEFAULT_LIMITS, maxEntries: 4 }));
  it('rejects a huge compressed archive', async () => rejects(buildPackage(), /larger than/, { ...DEFAULT_LIMITS, maxCompressedBytes: 100 }));
  it('rejects archives that expand beyond the total limit', async () => rejects(rawZip([...good(), { name: 'big.bin', data: new Uint8Array(5000) }]), /expands to/, { ...DEFAULT_LIMITS, maxUncompressedBytes: 4000 }));
  it('rejects a single file above the per-file limit', async () => rejects(rawZip([...good(), { name: 'big.bin', data: new Uint8Array(3000) }]), /is larger than/, { ...DEFAULT_LIMITS, maxFileBytes: 2000 }));
  it('rejects a zip bomb by compression ratio', async () => {
    const zeros = new Uint8Array(3 * 1024 * 1024);
    await rejects(rawZip([...good(), { name: 'assets/bomb.bin', data: zeros, deflated: deflateSync(zeros, { level: 9 }) }]), /suspiciously high/);
  });
  it('rejects headers that lie about the size', async () => rejects(rawZip([...good(), { name: 'x.bin', data: 'abcdef', claimSize: 2 }]), /corrupt/));
  it('rejects headers that lie about the CRC', async () => rejects(rawZip([...good(), { name: 'x.bin', data: 'abcdef', claimCrc: 1 }]), /corrupt/));
  it('rejects non-ZIP input', async () => rejects(enc.encode('this is not a zip file at all'), /not a ZIP archive/));
  it('rejects an empty buffer', async () => rejects(new Uint8Array(), /not a ZIP archive/));
  it('rejects a missing plugin.json', async () => rejects(rawZip(good().slice(1)), /plugin\.json/));
  it('rejects a non-UTF-8 manifest', async () => rejects(rawZip([{ name: 'plugin.json', data: new Uint8Array([0xff, 0xfe, 0x7b, 0x7d]) }, ...good().slice(1)]), /not valid UTF-8/));
  it('rejects a malformed manifest JSON', async () => rejects(rawZip([{ name: 'plugin.json', data: '{ nope' }, ...good().slice(1)]), /not valid JSON/));
  it('rejects an invalid manifest with precise messages', async () => rejects(buildPackage(baseManifest({ version: '1' })), /version: .*semantic version/));
  it('rejects a missing icon', async () => rejects(buildPackage(baseManifest(), { 'icon.svg': null }), /icon: file "icon.svg" is missing/));
  it('rejects a missing readme', async () => rejects(buildPackage(baseManifest(), { 'README.md': null }), /readme: file "README.md" is missing/));
  it('rejects an unsafe SVG icon', async () => rejects(buildPackage(baseManifest(), { 'icon.svg': '<svg><script>1</script></svg>' }), /icon: <script>/));
  it('rejects an oversized icon', async () => rejects(buildPackage(baseManifest(), { 'icon.svg': `<svg>${' '.repeat(MAX_ICON_BYTES)}</svg>` }), /larger than 256 KiB/));
  it('rejects a too-small PNG icon', async () => rejects(buildPackage(baseManifest({ icon: 'icon.png' }), { 'icon.png': png(64, 64), 'icon.svg': null }), /at least 128/));
  it('rejects a missing main for code plugins', async () => rejects(buildPackage(baseManifest({ kind: 'code', main: 'dist/main.js', activationEvents: ['onStartup'] })), /main: file "dist\/main.js" is missing/));
  it('rejects a grammar with a catastrophic regex', async () => {
    const grammar = JSON.stringify({ tokenizer: { root: [['(a+)+$', 'x']] } });
    const m = baseManifest({ contributes: { languages: [{ id: 'xyz', extensions: ['.xyz'] }], grammars: [{ language: 'xyz', path: 'grammars/x.json' }] } });
    await rejects(buildPackage(m, { 'grammars/x.json': grammar }), /nested quantifiers/);
  });
  it('rejects a grammar file that is missing', async () => {
    const m = baseManifest({ contributes: { grammars: [{ language: 'xyz', path: 'grammars/x.json' }] } });
    await rejects(buildPackage(m), /grammars\/x\.json" is missing/);
  });
  it('accepts a good grammar, language configuration and snippets', async () => {
    const m = baseManifest({
      contributes: {
        languages: [{ id: 'xyz', extensions: ['.xyz'] }],
        grammars: [{ language: 'xyz', path: 'grammars/x.json' }],
        languageConfigurations: [{ language: 'xyz', path: 'lc.json' }],
        snippets: [{ language: 'xyz', path: 'snippets/s.json' }],
      },
    });
    const files = {
      'grammars/x.json': JSON.stringify({ keywords: ['if', 'else'], tokenizer: { root: [['[a-z_]\\w*', { cases: { '@keywords': 'keyword', '@default': 'identifier' } }], ['//.*$', 'comment']] } }),
      'lc.json': JSON.stringify({ comments: { lineComment: '//' }, brackets: [['{', '}']], wordPattern: '[A-Za-z_]\\w*' }),
      'snippets/s.json': JSON.stringify({ If: { prefix: 'if', body: ['if (${1}) {', '\t$0', '}'] } }),
    };
    expect((await readKPlugin(buildPackage(m, files))).manifest.contributes.grammars).toHaveLength(1);
  });
  it('rejects bad snippet files', async () => {
    const m = baseManifest({ contributes: { snippets: [{ language: 'xyz', path: 's.json' }] } });
    await rejects(buildPackage(m, { 's.json': JSON.stringify({ A: { prefix: '', body: 5 } }) }), /prefix|body/);
  });
});

describe('crc32', () => {
  it('matches the well-known check value', () => expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926));
});
