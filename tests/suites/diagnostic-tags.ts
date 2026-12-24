/** Node self-check: foreign diagnostic tags never become Deprecated; tag visibility toggles strip tags. Run: node scripts/run-ts-check.mjs tests/suites (via tests/suites.test.ts) */
import { decide, type StageCfg } from '../../src/features/diagnostics/stages';
import { sanitizeTags } from '../../src/features/diagnostics/types';

import { buildCss } from '../../src/features/diagnostics/appearance/css';
import { resolveStyles, type DiagConfig } from '../../src/features/diagnostics/config';

let fail = 0;
const eq = (name: string, a: unknown, b: unknown): void => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(a)} want ${JSON.stringify(b)}`}`);
};
const cfg = (over: Partial<Record<'unnecessary' | 'deprecated', boolean>> = {}): StageCfg => ({
  sources: {}, overrides: {}, groups: {}, anyGroupRule: false,
  show: { error: true, warning: true, info: true, hint: true, unnecessary: over.unnecessary ?? true, deprecated: over.deprecated ?? true },
});
eq('tag 1 kept', sanitizeTags([1]), [1]);
eq('tag 2 kept', sanitizeTags([2]), [2]);
eq('VS extension tags dropped (-1, 3, 4, 99)', sanitizeTags([-1, 3, 4, 99]), []);
eq('mixed + duplicates', sanitizeTags([3, 1, 1, 2, -2]), [1, 2]);
eq('undefined', sanitizeTags(undefined), []);
eq('error with foreign tag shows no tags', decide({ sev: 8, code: 'CS1002', tags: sanitizeTags([3]), src: 'lsp' }, cfg(), 'all', false), { sev: 8, tags: [] });
eq('deprecated hidden → tag stripped, warning stays', decide({ sev: 4, code: 'CS0618', tags: [2], src: 'lsp' }, cfg({ deprecated: false }), 'all', false), { sev: 4, tags: [] });
eq('deprecated hidden → tag-only hint disappears', decide({ sev: 1, code: 'X', tags: [2], src: 'lsp' }, cfg({ deprecated: false }), 'all', false), null);
// buildCss only reads theme / styles / inline.opacity — a partial config is enough for the check.
const css = (patch: unknown): string => buildCss({ theme: 'dark', styles: resolveStyles(patch), inline: { opacity: 0.7 } } as unknown as DiagConfig);
eq('defaults emit no strike rule for errors/warnings/info', /kk-dx-(error|warning|info)[^}]*line-through/.test(css({})), false);
eq('customised error squiggle (wavy, red) has no line-through', /line-through/.test(css({ error: { underline: 'wavy', dark: { underline: '#ff0000' } } })), false);
eq('deprecated strike off → rule that removes it', /showDeprecated \.squiggly-inline-deprecated\{text-decoration:none/.test(css({ deprecated: { strike: false } })), true);
eq('deprecated strike on (default) → Monaco native, nothing generated', /squiggly-inline-deprecated/.test(css({})), false);
if (fail) process.exit(1);
