#!/usr/bin/env node
// Prints the size of the shipped single-file bundle (dist/index.html) and, in GitHub Actions, appends it to the job summary.
// Later features compare against docs/plugins/BASELINE.md.
import { appendFileSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const file = 'dist/index.html';
const raw = statSync(file).size;
const gzip = gzipSync(readFileSync(file)).length;
const mb = (bytes) => (bytes / 1048576).toFixed(2);
const line = `${file}: ${raw} bytes (${mb(raw)} MiB), gzip ${gzip} bytes (${mb(gzip)} MiB)`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bundle size\n\n\`${line}\`\n`);
}
