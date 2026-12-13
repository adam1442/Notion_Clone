/**
 * Engineering rule 5 gate: CSS must use logical properties (inline/block), never
 * left/right. Fails with file:line for every violation. Part of `npm run lint`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN: Array<[RegExp, string]> = [
  [/(^|[\s;{])(margin|padding)-(left|right)\s*:/, 'use margin/padding-inline-start/end'],
  [/(^|[\s;{])border-(left|right)(-[a-z]+)?\s*:/, 'use border-inline-start/end'],
  [/(^|[\s;{])(left|right)\s*:/, 'use inset-inline-start/end'],
  [/text-align\s*:\s*(left|right)\b/, 'use text-align: start/end'],
  [/(^|[\s;{])(float|clear)\s*:\s*(left|right)\b/, 'use inline-start/end'],
  [/border-(top|bottom)-(left|right)-radius/, 'use border-start-start-radius and friends'],
];

function* cssFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* cssFiles(path);
    else if (path.endsWith('.css')) yield path;
  }
}

let violations = 0;
for (const file of cssFiles('src')) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const [pattern, hint] of FORBIDDEN) {
        if (pattern.test(line)) {
          violations += 1;
          console.error(`${file}:${i + 1}: physical property (${hint}): ${line.trim()}`);
        }
      }
    });
}

if (violations > 0) {
  console.error(`\n${violations} physical-direction CSS declaration(s) found.`);
  process.exit(1);
}
console.log('CSS uses logical properties only.');
