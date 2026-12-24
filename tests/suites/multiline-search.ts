// Usage: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
// Multi-line Find (Agent 10I): pattern flags, whole-text search over MemoryFs (LF + CRLF files), line/column math.
import { MemoryFs } from '../../src/platform/web/memoryFs';
import { MemorySearch } from '../../src/platform/web/memorySearch';
import { DEFAULT_FIND, buildRegex, isMultiline, toSearchQuery, type FindOptions } from '../../src/features/search/find/pattern';
import { findMultiline, lineIndexAt, lineStartsOf } from '../../src/platform/multiline';
import type { SearchMatch } from '../../src/platform/types';

let fail = 0;
const ok = (name: string, cond: boolean, extra = ''): void => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); if (!cond) fail++; };
const o = (p: Partial<FindOptions>): FindOptions => ({ ...DEFAULT_FIND, persian: false, ...p });
const enc = new TextEncoder();

ok('isMultiline: literal newline', isMultiline(o({ pattern: 'a\nb' })));
ok('isMultiline: regex \\n', isMultiline(o({ pattern: 'a\\nb', regex: true })));
ok('isMultiline: plain \\n text is not multi-line', !isMultiline(o({ pattern: 'a\\nb' })));
ok('isMultiline: single line', !isMultiline(o({ pattern: 'abc' })));
ok('toSearchQuery sets multiline only when needed', toSearchQuery(o({ pattern: 'a\nb' }), '/r').multiline === true && toSearchQuery(o({ pattern: 'ab' }), '/r').multiline === undefined);

const starts = lineStartsOf('ab\ncd\n\nef');
ok('lineStarts/lineIndexAt', starts.join() === '0,3,6,7' && lineIndexAt(starts, 4) === 1 && lineIndexAt(starts, 7) === 3 && lineIndexAt(starts, 2) === 0);
const hits = findMultiline('x\r\nfoo\r\nbar\r\nfoo\r\nbaz', /foo\nbar/giu, 10);
ok('findMultiline CRLF folded', hits.length === 1 && hits[0].line === 2 && hits[0].column === 1 && hits[0].length === 7 && hits[0].preview === 'foo', JSON.stringify(hits));
ok('findMultiline mid-line column', findMultiline('  a(\n  b)', /\(\n\s+b/gu, 5)[0]?.column === 4);

const fs = new MemoryFs();
await fs.mkdir('/w', true);
await fs.writeBytes('/w/a.cs', enc.encode('class A\n{\n    void M()\n    {\n    }\n}\n'));
await fs.writeBytes('/w/b.cs', enc.encode('class B\r\n{\r\n    void M()\r\n    {\r\n    }\r\n}\r\n'));
await fs.writeBytes('/w/c.txt', enc.encode('nothing here'));
const search = new MemorySearch(fs);
const run = async (opts: FindOptions): Promise<SearchMatch[]> => {
  const out: SearchMatch[] = [];
  for await (const b of search.findInFiles(toSearchQuery(opts, '/w'), new AbortController().signal)) out.push(...b);
  return out;
};
const lit = await run(o({ pattern: 'M()\n    {', matchCase: true }));
ok('literal 2-line search finds LF and CRLF files', lit.length === 2 && lit.every((m) => m.line === 3 && m.column === 10 && m.length === 9), JSON.stringify(lit.map((m) => [m.path, m.line, m.column, m.length])));
const rx = await run(o({ pattern: '\\{\\n\\s*\\}', regex: true }));
ok('regex \\n across lines', rx.length === 2 && rx.every((m) => m.line === 4), JSON.stringify(rx.map((m) => [m.path, m.line, m.length])));
const rxCr = await run(o({ pattern: 'A\\r\\n\\{', regex: true }));
ok('regex \\r\\n is folded (matches LF and CRLF files alike)', rxCr.length === 1 && rxCr[0].path === '/w/a.cs' && (await run(o({ pattern: 'B\\r\\n\\{', regex: true }))).length === 1);
const anchored = await run(o({ pattern: '^\\{\\n', regex: true }));
ok('^ anchors at line starts in multi-line mode', anchored.length === 2 && anchored.every((m) => m.line === 2));
const single = await run(o({ pattern: 'void' }));
ok('single-line mode unchanged', single.length === 2 && single.every((m) => m.line === 3 && m.length === 4));
const re = buildRegex(o({ pattern: 'x\ny' }), true);
ok('buildRegex adds m flag only for multi-line', !('error' in re) && re.flags.includes('m') && !(buildRegex(o({ pattern: 'xy' })) as RegExp).flags.includes('m'));
const cap = await (async () => { const out: SearchMatch[] = []; for await (const b of search.findInFiles({ ...toSearchQuery(o({ pattern: '\n' }), '/w'), maxResults: 3 }, new AbortController().signal)) out.push(...b); return out.length; })();
ok('maxResults respected', cap <= 3 && cap > 0, String(cap));
console.log(fail === 0 ? 'ALL PASS' : `${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
