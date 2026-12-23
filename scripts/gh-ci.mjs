#!/usr/bin/env node
// Tiny GitHub Actions client for the agent relay (no dependencies).
//
//   node scripts/gh-ci.mjs runs [branch]                 list the latest runs (default: current git branch)
//   node scripts/gh-ci.mjs jobs <runId>                  jobs of a run + failing steps (ZERO jobs = invalid workflow YAML)
//   node scripts/gh-ci.mjs logs <jobId> [--tail N]       job log (default tail: 120 lines)
//   node scripts/gh-ci.mjs dispatch <workflowFile> [ref] [key=value ...]   workflow_dispatch (inputs as key=value)
//   node scripts/gh-ci.mjs wait <runId> [--timeout s]    poll until the run completes; exit 0 only when it succeeded
//   node scripts/gh-ci.mjs artifacts <runId>             list artifacts of a run
//
// Needs GITHUB_TOKEN in the environment. The token is only ever sent as an Authorization header and is never printed.
import { execSync } from 'node:child_process';

const REPO = process.env.GITHUB_REPOSITORY || 'adam1442/Notion_Clone';
const API = `https://api.github.com/repos/${REPO}`;
const token = process.env.GITHUB_TOKEN;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!token) {
  fail('GITHUB_TOKEN is not set.');
}

/** Calls the REST API. `raw` returns the Response (used for log downloads, which redirect). */
async function call(path, { method = 'GET', body, raw = false } = {}) {
  const response = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    redirect: 'follow',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'kekenik-gh-ci',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) {
    return response;
  }
  if (!response.ok) {
    const text = await response.text();
    fail(`HTTP ${response.status} for ${method} ${path}: ${text.slice(0, 400)}`);
  }
  if (response.status === 204) {
    return null;
  }
  return response.json();
}

function currentBranch() {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'main';
  }
}

function flagValue(args, name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) {
    return fallback;
  }
  return args[index + 1];
}

function runLine(run) {
  const state = run.status === 'completed' ? run.conclusion : run.status;
  return `${run.id}  ${String(state).padEnd(12)} ${run.name}  [${run.event}]  ${run.head_sha.slice(0, 7)}  ${run.html_url}`;
}

const commands = {
  async runs([branch = currentBranch()]) {
    const data = await call(`/actions/runs?branch=${encodeURIComponent(branch)}&per_page=10`);
    for (const run of data.workflow_runs) {
      console.log(runLine(run));
    }
    if (data.workflow_runs.length === 0) {
      console.log(`(no runs on ${branch})`);
    }
  },

  async jobs([runId]) {
    if (!runId) {
      fail('usage: jobs <runId>');
    }
    const data = await call(`/actions/runs/${runId}/jobs?per_page=50`);
    if (data.total_count === 0) {
      console.log('ZERO jobs: the workflow file is most likely invalid YAML (run `npm run lint:workflows`).');
    }
    for (const job of data.jobs) {
      const failed = job.steps.filter((step) => step.conclusion === 'failure').map((step) => step.name);
      const state = job.status === 'completed' ? job.conclusion : job.status;
      console.log(`${job.id}  ${String(state).padEnd(12)} ${job.name}${failed.length ? `  FAILED STEPS: ${failed.join(' | ')}` : ''}`);
    }
  },

  async logs(args) {
    const [jobId] = args;
    if (!jobId) {
      fail('usage: logs <jobId> [--tail N]');
    }
    const tail = Number(flagValue(args, '--tail', '120'));
    const response = await call(`/actions/jobs/${jobId}/logs`, { raw: true });
    if (!response.ok) {
      fail(`HTTP ${response.status} while downloading the log`);
    }
    const lines = (await response.text()).split(/\r?\n/);
    console.log(lines.slice(-tail).join('\n'));
  },

  async dispatch(args) {
    const [workflow, ref = currentBranch(), ...pairs] = args;
    if (!workflow) {
      fail('usage: dispatch <workflowFile> [ref] [key=value ...]');
    }
    const inputs = {};
    for (const pair of pairs) {
      const at = pair.indexOf('=');
      if (at > 0) {
        inputs[pair.slice(0, at)] = pair.slice(at + 1);
      }
    }
    await call(`/actions/workflows/${workflow}/dispatches`, { method: 'POST', body: { ref, inputs } });
    console.log(`dispatched ${workflow} on ${ref}`);
  },

  async wait(args) {
    const [runId] = args;
    if (!runId) {
      fail('usage: wait <runId> [--timeout s]');
    }
    const timeoutSeconds = Number(flagValue(args, '--timeout', '165'));
    const deadline = Date.now() + timeoutSeconds * 1000;
    for (;;) {
      const run = await call(`/actions/runs/${runId}`);
      if (run.status === 'completed') {
        console.log(`${run.name}: ${run.conclusion}  ${run.html_url}`);
        process.exit(run.conclusion === 'success' ? 0 : 1);
      }
      if (Date.now() > deadline) {
        console.log(`still ${run.status} after ${timeoutSeconds}s  ${run.html_url}`);
        process.exit(2);
      }
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  },

  async artifacts([runId]) {
    if (!runId) {
      fail('usage: artifacts <runId>');
    }
    const data = await call(`/actions/runs/${runId}/artifacts`);
    for (const artifact of data.artifacts) {
      console.log(`${artifact.id}  ${artifact.name}  ${(artifact.size_in_bytes / 1048576).toFixed(1)} MB  expired=${artifact.expired}`);
    }
    if (data.artifacts.length === 0) {
      console.log('(no artifacts)');
    }
  },
};

const [command, ...rest] = process.argv.slice(2);
if (!command || !commands[command]) {
  fail(`usage: node scripts/gh-ci.mjs <${Object.keys(commands).join('|')}> ...`);
}
await commands[command](rest);
