#!/usr/bin/env node
// Validates every .github/workflows/*.yml BEFORE it reaches GitHub.
//
// Why: an invalid workflow file does not fail loudly — GitHub creates a run with ZERO jobs, marks it "failure" and shows
// the file path instead of the workflow name. That is how `ci-check` silently tested nothing on `main`
// (a `with: { dotnet-version: |` block scalar inside a flow mapping). This script catches syntax errors and the most
// common structural mistakes locally; CI additionally runs `actionlint` when it can download it.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = join(root, '.github', 'workflows');
const files = readdirSync(directory).filter((name) => /\.ya?ml$/.test(name)).sort();
const problems = [];

function report(file, message) {
  problems.push(`${file}: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

for (const file of files) {
  const document = parseDocument(readFileSync(join(directory, file), 'utf8'), { prettyErrors: true });
  for (const error of document.errors) {
    report(file, `YAML error: ${error.message.split('\n').join(' ')}`);
  }
  if (document.errors.length > 0) {
    continue;
  }

  const workflow = document.toJS();
  if (!isObject(workflow)) {
    report(file, 'top level must be a mapping');
    continue;
  }
  if (typeof workflow.name !== 'string' || workflow.name.length === 0) {
    report(file, 'missing `name` (without it GitHub shows the file path as the run title)');
  }
  // YAML 1.1 loaders turn the key `on` into boolean true; `yaml` (1.2) keeps it a string. Accept both.
  if (workflow.on === undefined && workflow.true === undefined) {
    report(file, 'missing `on` trigger');
  }
  if (!isObject(workflow.jobs) || Object.keys(workflow.jobs).length === 0) {
    report(file, 'no `jobs` defined');
    continue;
  }

  const jobIds = new Set(Object.keys(workflow.jobs));
  for (const [jobId, job] of Object.entries(workflow.jobs)) {
    if (!isObject(job)) {
      report(file, `job "${jobId}" must be a mapping`);
      continue;
    }
    const isReusable = typeof job.uses === 'string';
    if (!isReusable && job['runs-on'] === undefined) {
      report(file, `job "${jobId}" has no \`runs-on\``);
    }
    if (!isReusable && (!Array.isArray(job.steps) || job.steps.length === 0)) {
      report(file, `job "${jobId}" has no steps`);
    }
    for (const need of [job.needs].flat().filter(Boolean)) {
      if (!jobIds.has(need)) {
        report(file, `job "${jobId}" needs unknown job "${need}"`);
      }
    }
    for (const [index, step] of (job.steps ?? []).entries()) {
      if (!isObject(step) || (step.run === undefined && step.uses === undefined)) {
        report(file, `job "${jobId}" step #${index + 1} has neither \`run\` nor \`uses\``);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`workflow validation FAILED (${problems.length}):`);
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}
console.log(`workflow validation OK (${files.length} files: ${files.join(', ')})`);
