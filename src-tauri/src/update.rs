//! Portable self-update helpers (see docs/UPDATES.md and docs/RUST_NOTES.md).
//!
//! * `update_download` - HTTPS-only download of the update ZIP into `<data>/cache/updates/` with progress events
//!   (`update://progress`), a hard size cap and cancellation. Reuses the resumable downloader of `lsp_install`.
//! * `update_cancel`   - flips the cancel flag of the running download.
//! * `update_apply`    - extracts the staged ZIP, writes `apply.ps1` and starts it as a detached helper. The helper
//!   waits for this process to exit, swaps `<exe>` (+ `tools/`), keeps `<exe>.old` / `tools.old` for rollback, never
//!   touches `data/`, relaunches the app and logs to `<data>/logs/update.log`. On any failure it restores the backup.
//!
//! The SHA-256 check is done by the frontend (certutil) BEFORE `update_apply` is called.
//! Windows only for `update_apply`; other platforms return an error.

use std::fs::{self, File};
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::lsp_install::download;
use crate::paths::AppPaths;
use crate::util::blocking;

pub const PROGRESS_EVENT: &str = "update://progress";

static CANCEL: AtomicBool = AtomicBool::new(false);
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    received: u64,
    total: u64,
}

fn updates_dir(paths: &AppPaths) -> PathBuf {
    paths.cache_dir.join("updates")
}

fn norm(p: &Path) -> String {
    p.to_string_lossy().replace('\\', "/").to_ascii_lowercase()
}

/// The file must be a `.zip` directly inside (or below) the updates directory; no `..` segments.
fn check_in_dir(dir: &Path, file: &Path, op: &str) -> Result<(), String> {
    let d = norm(dir);
    let f = norm(file);
    let prefix = format!("{}/", d.trim_end_matches('/'));
    if f.starts_with(&prefix) && !f.contains("/../") && f.ends_with(".zip") {
        Ok(())
    } else {
        Err(format!("EINVAL: {op}: the file must be a .zip inside {}", dir.display()))
    }
}

#[tauri::command]
pub async fn update_download(app: AppHandle, paths: State<'_, Arc<AppPaths>>, url: String, dest: String, max_bytes: u64) -> Result<u64, String> {
    if !url.to_ascii_lowercase().starts_with("https://") {
        return Err("EINVAL: update_download: only https:// URLs are accepted".into());
    }
    let paths = paths.inner().clone();
    let dir = updates_dir(&paths);
    let dest_path = PathBuf::from(&dest);
    check_in_dir(&dir, &dest_path, "update_download")?;
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("EBUSY: an update download is already running".into());
    }
    CANCEL.store(false, Ordering::Release);
    let res = blocking(move || {
        fs::create_dir_all(&dir).map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
        let part = PathBuf::from(format!("{}.part", dest_path.to_string_lossy()));
        let _ = fs::remove_file(&part);
        let _ = fs::remove_file(&dest_path);
        let mut too_big = false;
        let outcome = {
            let mut report = |received: u64, total: u64| {
                let _ = app.emit(PROGRESS_EVENT, Progress { received, total });
                if max_bytes > 0 && (total > max_bytes || received > max_bytes) {
                    too_big = true;
                    CANCEL.store(true, Ordering::Release);
                }
            };
            download(&url, &part, &CANCEL, &mut report)
        };
        if too_big {
            let _ = fs::remove_file(&part);
            return Err("the update is larger than the maximum download size set in Settings".to_string());
        }
        if let Err(e) = outcome {
            let _ = fs::remove_file(&part);
            return Err(e);
        }
        fs::rename(&part, &dest_path).map_err(|e| format!("cannot move the finished download into place: {e}"))?;
        let size = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
        Ok(size)
    })
    .await;
    BUSY.store(false, Ordering::Release);
    res
}

#[tauri::command]
pub async fn update_cancel() -> Result<(), String> {
    CANCEL.store(true, Ordering::Release);
    Ok(())
}

fn extract_zip(zip_path: &Path, dest: &Path) -> Result<(), String> {
    let file = File::open(zip_path).map_err(|e| format!("cannot open the update package: {e}"))?;
    let mut zip = zip::ZipArchive::new(BufReader::new(file)).map_err(|e| format!("the update package is not a valid ZIP archive: {e}"))?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| format!("the update package is corrupt (entry {i}): {e}"))?;
        let Some(rel) = entry.enclosed_name() else { continue }; // refuses `..` and absolute names
        let out = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| format!("cannot create {}: {e}", out.display()))?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
        }
        let mut f = File::create(&out).map_err(|e| format!("cannot create {}: {e}", out.display()))?;
        std::io::copy(&mut entry, &mut f).map_err(|e| format!("the update package is corrupt ({}): {e}", out.display()))?;
    }
    Ok(())
}

/// The folder that holds the new executable: the staging root, or its single top-level sub-folder.
fn source_root(staging: &Path, exe_name: &std::ffi::OsStr) -> Result<PathBuf, String> {
    if staging.join(exe_name).is_file() {
        return Ok(staging.to_path_buf());
    }
    let entries: Vec<PathBuf> = fs::read_dir(staging)
        .map_err(|e| format!("cannot read {}: {e}", staging.display()))?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .collect();
    for d in entries.iter().filter(|p| p.is_dir()) {
        if d.join(exe_name).is_file() {
            return Ok(d.clone());
        }
    }
    Err(format!("the update package does not contain {}", exe_name.to_string_lossy()))
}

#[allow(dead_code)]
const SCRIPT: &str = r##"param([int]$ProcId, [string]$ExeDir, [string]$Source, [string]$ExeName, [string]$Log)
$ErrorActionPreference = 'Stop'
function Log([string]$m) { try { Add-Content -LiteralPath $Log -Value ('{0} {1}' -f (Get-Date -Format 's'), $m) -Encoding UTF8 } catch { } }
$exe = Join-Path $ExeDir $ExeName
$old = $exe + '.old'
$toolsDir = Join-Path $ExeDir 'tools'
$toolsOld = Join-Path $ExeDir 'tools.old'
$movedExe = $false
$movedTools = $false
try {
  Log ('update helper started; waiting for process ' + $ProcId)
  $p = Get-Process -Id $ProcId -ErrorAction SilentlyContinue
  if ($p) { if (-not $p.WaitForExit(3600000)) { throw 'the application did not exit within 60 minutes' } }
  Start-Sleep -Milliseconds 800
  if (-not (Test-Path -LiteralPath (Join-Path $Source $ExeName))) { throw 'the staged package has no executable' }
  if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force }
  if (Test-Path -LiteralPath $toolsOld) { Remove-Item -LiteralPath $toolsOld -Recurse -Force }
  Move-Item -LiteralPath $exe -Destination $old -Force
  $movedExe = $true
  if (Test-Path -LiteralPath $toolsDir) { Move-Item -LiteralPath $toolsDir -Destination $toolsOld -Force; $movedTools = $true }
  Log 'previous executable and tools moved aside; copying the new files'
  foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
    if ($item.Name -ieq 'data') { continue }
    $dest = Join-Path $ExeDir $item.Name
    if ($item.PSIsContainer) {
      if (-not (Test-Path -LiteralPath $dest)) { New-Item -ItemType Directory -Path $dest | Out-Null }
      Copy-Item -Path (Join-Path $item.FullName '*') -Destination $dest -Recurse -Force
    } else {
      Copy-Item -LiteralPath $item.FullName -Destination $dest -Force
    }
  }
  if (-not (Test-Path -LiteralPath $exe)) { throw 'the new executable is missing after copying' }
  Log 'update installed; relaunching'
  try { Remove-Item -LiteralPath (Split-Path -Parent $Source) -Recurse -Force -ErrorAction SilentlyContinue } catch { }
  Start-Process -FilePath $exe -WorkingDirectory $ExeDir
  Log 'done'
} catch {
  Log ('FAILED: ' + $_.Exception.Message)
  try {
    if ($movedExe) {
      if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
      Move-Item -LiteralPath $old -Destination $exe -Force
      Log 'restored the previous executable'
    }
    if ($movedTools) {
      if (Test-Path -LiteralPath $toolsDir) { Remove-Item -LiteralPath $toolsDir -Recurse -Force }
      Move-Item -LiteralPath $toolsOld -Destination $toolsDir -Force
      Log 'restored the previous tools folder'
    }
  } catch { Log ('ROLLBACK FAILED: ' + $_.Exception.Message) }
  if (-not (Get-Process -Id $ProcId -ErrorAction SilentlyContinue)) {
    try { Start-Process -FilePath $exe -WorkingDirectory $ExeDir } catch { }
  }
}
"##;

#[cfg(windows)]
fn spawn_helper(script: &Path, exe_dir: &Path, source: &Path, exe_name: &str, log: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;
    let build = |flags: u32| {
        let mut c = Command::new("powershell.exe");
        c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File"])
            .arg(script)
            .arg("-ProcId")
            .arg(std::process::id().to_string())
            .arg("-ExeDir")
            .arg(exe_dir)
            .arg("-Source")
            .arg(source)
            .arg("-ExeName")
            .arg(exe_name)
            .arg("-Log")
            .arg(log)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(flags);
        c
    };
    // The app's job object kills children when the app exits; the helper must break away (job.rs allows it).
    // If breakaway is refused (the app runs inside somebody else's job), retry without it.
    match build(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB).spawn() {
        Ok(_) => Ok(()),
        Err(first) => {
            log::warn!("update helper: breakaway spawn failed ({first}); retrying without CREATE_BREAKAWAY_FROM_JOB");
            build(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP).spawn().map(|_| ()).map_err(|e| format!("cannot start the update helper: {e}"))
        }
    }
}

#[cfg(not(windows))]
fn spawn_helper(_script: &Path, _exe_dir: &Path, _source: &Path, _exe_name: &str, _log: &Path) -> Result<(), String> {
    Err("EPERM: applying updates is only supported on Windows".into())
}

/// Extracts `staged_zip`, writes the helper script and starts it. Returns the log path. The caller must exit the app
/// afterwards (the helper waits up to 60 minutes for that).
#[tauri::command]
pub async fn update_apply(paths: State<'_, Arc<AppPaths>>, staged_zip: String) -> Result<String, String> {
    let paths = paths.inner().clone();
    let dir = updates_dir(&paths);
    let zip_path = PathBuf::from(&staged_zip);
    check_in_dir(&dir, &zip_path, "update_apply")?;
    if !zip_path.is_file() {
        return Err("ENOENT: update_apply: the staged update package does not exist".into());
    }
    blocking(move || {
        let exe = std::env::current_exe().map_err(|e| format!("cannot locate the running executable: {e}"))?;
        let exe_dir = exe.parent().ok_or_else(|| "the executable has no folder".to_string())?.to_path_buf();
        let exe_name = exe.file_name().ok_or_else(|| "the executable has no name".to_string())?.to_os_string();
        let staging = dir.join("staging");
        if staging.exists() {
            fs::remove_dir_all(&staging).map_err(|e| format!("cannot clear {}: {e}", staging.display()))?;
        }
        fs::create_dir_all(&staging).map_err(|e| format!("cannot create {}: {e}", staging.display()))?;
        extract_zip(&zip_path, &staging)?;
        let source = source_root(&staging, &exe_name)?;
        let script = dir.join("apply.ps1");
        // UTF-8 with BOM so Windows PowerShell 5 reads non-ASCII paths correctly.
        let mut text = String::from("\u{feff}");
        text.push_str(SCRIPT);
        fs::write(&script, text).map_err(|e| format!("cannot write {}: {e}", script.display()))?;
        fs::create_dir_all(&paths.logs_dir).map_err(|e| format!("cannot create {}: {e}", paths.logs_dir.display()))?;
        let log_path = paths.logs_dir.join("update.log");
        spawn_helper(&script, &exe_dir, &source, &exe_name.to_string_lossy(), &log_path)?;
        log::info!("update helper started (source {})", source.display());
        Ok(log_path.to_string_lossy().into_owned())
    })
    .await
}
