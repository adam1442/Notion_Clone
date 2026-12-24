# CI tools for agents

All commands need `GITHUB_TOKEN` in the environment (never write it to a file, a commit or a log; the tools never print it).
Repository: `adam1442/Notion_Clone` (override with `GITHUB_REPOSITORY=owner/name`).

## `scripts/gh-ci.mjs` (npm alias: `npm run ci -- <subcommand>`)

| Command | What it does |
|---|---|
| `node scripts/gh-ci.mjs runs [branch]` | Last 10 runs of a branch (default: the current git branch): id, state, workflow, event, short SHA, URL. |
| `node scripts/gh-ci.mjs jobs <runId>` | Jobs of a run and the **names of the failing steps**. `ZERO jobs` is printed when the workflow file is invalid YAML. |
| `node scripts/gh-ci.mjs logs <jobId> [--tail N]` | Last N lines (default 120) of a job log (follows GitHub's redirect). Pipe through `grep -E "error\|FAIL"`. |
| `node scripts/gh-ci.mjs dispatch <workflow.yml> [ref] [key=value ...]` | `workflow_dispatch`; e.g. `dispatch build-windows-portable.yml feature/plugin-platform note="agent 02 check"`. |
| `node scripts/gh-ci.mjs wait <runId> [--timeout s]` | Polls every 10 s. Exit code 0 = success, 1 = completed but not successful, 2 = still running after the timeout (default 165 s, so it fits in one 180 s tool call — just call it again). |
| `node scripts/gh-ci.mjs artifacts <runId>` | Artifact names, sizes, expiry. |

Typical loop after a push:

```bash
export GITHUB_TOKEN=...            # from the task prompt, never committed
node scripts/gh-ci.mjs runs        # newest run is first
node scripts/gh-ci.mjs jobs <runId>
node scripts/gh-ci.mjs wait <runId>        # repeat while it exits with 2
node scripts/gh-ci.mjs logs <failingJobId> --tail 200
```

A newly pushed commit cancels the still-running `ci-check` of the *same ref* (`concurrency: cancel-in-progress`). Do not push again while the slow
`desktop-preview` job (first run without a Rust cache: ~10–15 min) is the only job still running, unless you want to cancel it.

## Git without storing the token

```bash
B=$(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 -w0)
git -c http.extraheader="Authorization: Basic $B" push origin feature/plugin-platform
```

(`git clone https://x-access-token:$TOKEN@…` also works but stores the token in `.git/config`.)

## Workflow files

| File | Trigger | Purpose |
|---|---|---|
| `ci-check.yml` | push to `main`/`master`/`feature/**`/`agent/**` (path filtered), `pull_request`, manual | `lint-workflows` → `linux` (`npm run verify:ci` + xUnit), `windows` (WPF host selftest), `desktop-preview` (Tauri release exe, rust-cache) |
| `build-windows-portable.yml` | manual (`note` input) | the portable ZIP the human downloads: artifact `KekenikCode-portable-win10-x64`; run summary shows branch, SHA, sizes, `APP_VERSION` |
| `release-windows-portable.yml` | manual | publishes a GitHub release + `latest.json` (do not run on the feature branch) |

## Local helpers

* `npm run lint:workflows` — YAML syntax + structure check (`scripts/validate-workflows.mjs`). **Run it before every push that touches `.github/workflows/`.**
  An invalid workflow file produces a run with zero jobs and a "failure" label — nothing is tested and nothing explains why. CI also runs `actionlint` (shellcheck/pyflakes disabled).
* `npm run verify` — workflows + case collisions + `tsc` + 16 WPF suites + vitest (~40 s). `npm run verify:ci` adds `npm run build` and the bundle size line.
* `npm run unreferenced` — modules of `src/` not reachable from `src/main.tsx` (informational).
* `node scripts/stamp-build.mjs` — writes branch + commit into `src/app/buildStamp.ts` and regenerates `src/app/buildInfo.ts`. CI does it before building; **do not commit the stamped file** (`git checkout src/app/buildStamp.ts` after a local run; `buildInfo.ts` may be committed when dependencies changed).

## Low-memory recipe (≈2 GB sandbox)

`.npmrc` sets `node-options=--max-old-space-size=6144` (an upper bound, fine on GitHub runners). In a 2 GB sandbox the production build is **OOM-killed
(exit −9 at ≈1.5 GB RSS, measured)** even with `GOGC=20 GOMAXPROCS=1 NODE_OPTIONS=--max-old-space-size=1700 node node_modules/vite/bin/vite.js build`.
Do not retry; let the `linux` CI job build (≈18 s there). Everything else in `npm run verify` fits easily.
