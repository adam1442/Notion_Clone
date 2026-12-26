# Updates for the portable app (agent 30)

## Flow
1. **Manifest** (`updates.manifestUrl`, HTTPS only; default and blank fallback = `https://github.com/adam1442/Kekenik-Code/releases/latest/download/latest.json`, see `DEFAULT_MANIFEST_URL` in `semver.ts`). `latest.json`:
   `{ "version": "0.2.0", "notes": "…", "url": "https://…/KekenikCode-portable-win10-x64-0.2.0.zip", "sha256": "<64 hex>", "size": 12345678, "publishedAt": "2026-01-01T00:00:00Z" }`. `url` may be relative to the manifest. `{channel}` in the manifest URL is replaced by `updates.channel` (`stable` | `preview`, shown in About).
2. **Check** (`Help ▸ Check for Updates…`, or `updates.autoCheck`, default **on**, one shot ~20 s after start, at most every 6 hours, never in Power Save Mode / hidden window) uses `HttpService` (Rust ureq on desktop). semver comparison with `APP_VERSION` (`src/app/version.ts`). Older/equal versions are not offered; a manual check that finds an *older* manifest shows it with a checkbox “Install it anyway” (downgrades are refused otherwise). **Skip this version** is stored in `updates.skippedVersion`.
3. **Download** → `data/cache/updates/KekenikCode-<version>.zip` through Rust `update_download` (HTTPS only, resumable downloader shared with the language-server installer, progress events `update://progress`, cancel, hard cap = `min(updates.maxDownloadMb, manifest.size)`), then size check and **SHA-256** (`certutil -hashfile`, the only extra program allowed in Restricted Mode). A mismatch deletes the file.
4. **Apply** (confirmation = the “Restart and update” button): Rust `update_apply` extracts the ZIP to `data/cache/updates/staging/` (zip-slip safe, accepts the exe at the root or in one top-level folder), writes `data/cache/updates/apply.ps1` and starts it detached (`CREATE_BREAKAWAY_FROM_JOB`, retried without it if refused). The frontend then closes the window. The helper waits (max 60 min) for the process to exit → moves `<exe>` to `<exe>.old` and `tools\` to `tools.old\` → copies everything from the package **except `data\`** → relaunches. On any error it restores `<exe>.old` / `tools.old`, relaunches the old version and writes `data\logs\update.log`. Backups stay until the next update replaces them.

## Safety properties
HTTPS only (UI, TS and Rust each check) · hash must match · size cap · no downgrade without explicit consent · no automatic restart · unsigned-binary warning in the dialog · `data\` never touched · helper script is generated from a constant in the binary (no downloaded script is executed).

## Limits
* Files other than the exe and `tools\` that the helper overwrites are **not** rolled back.
* The package’s exe name must equal the running exe’s name (`KekenikCode.exe`).
* If closing the window is cancelled (unsaved-changes prompt) the helper keeps waiting (up to 60 minutes) and installs the update as soon as the app is closed; the app tells the user so. After 60 minutes it logs a failure and does nothing.
* Everything native here is **⏭ unverified on Windows** (no Rust toolchain in the authoring environment).

## Release workflow
`.github/workflows/release-windows-portable.yml` (manual; input `version`, optional `notes`, `prerelease`): stamps the version into `src/app/version.ts`, `tauri.conf.json`, `Cargo.toml`, builds like the normal workflow, zips the folder contents, computes SHA-256, creates release `v<version>` with the zip and `latest.json`. Point the setting at `https://github.com/<owner>/<repo>/releases/latest/download/latest.json` (stable) — pre-releases are not “latest”, use a fixed tag URL for the preview channel.  Release notes are passed through an environment variable, so quotes/newlines in them are safe; `latest.json` is written as UTF-8 without BOM.

## Publishing a release (e.g. 0.0.20)
1. Make sure the version in `src/app/version.ts`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (+ `Cargo.lock`) and `package.json` is the one you release (the workflow also stamps it).
2. GitHub ▸ Actions ▸ **Release Windows portable (x64)** ▸ Run workflow ▸ `version` = `0.0.20`, optional notes.
3. Installed copies check `releases/latest/download/latest.json` on start (and via Help ▸ Check for Updates…), show the notes, download the ZIP, verify SHA-256 and restart into the new version.
4. Copies older than this change have an empty manifest URL setting: set it once (Settings ▸ Appearance & Behavior ▸ Updates) to the URL above, or install the new ZIP manually one time.
