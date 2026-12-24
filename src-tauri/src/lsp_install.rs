//! Language-server provisioning into `data/tools/` (never bundled into the executable).
//!
//! * `roslyn`    -> NuGet package `roslyn-language-server.win-x64` from nuget.org
//!                  (~65 MB, needs the .NET 10+ runtime). Extracted to
//!                  `data/tools/roslyn-ls/<version>/`, entry point `Microsoft.CodeAnalysis.LanguageServer.dll`.
//! * `csharp-ls` -> `dotnet tool install csharp-ls --tool-path data/tools/csharp-ls` (needs a .NET SDK).
//!
//! Safety properties: downloads go to `data/cache/downloads/*.part` (resumable with HTTP Range, 3
//! attempts) and are validated (length, ZIP structure, per-entry CRC, required files) before anything
//! under `tools/` is touched; extraction happens in a `.tmp-*` directory that is renamed into place
//! only when complete, so an interrupted install can never be mistaken for a valid one. An install is
//! "valid" only if `.kekenik-installed` exists, and a valid install is never downloaded again
//! (unless `force`). Cancellation is polled per 64 KB chunk / per archive entry.
//!
//! Events: `lsp://install {serverId, state, version?, path?, receivedBytes, totalBytes, message, error?}`
//! with `state` = not-installed | downloading | extracting | ready | failed | cancelled.

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::events;
use crate::paths::{to_frontend, AppPaths};
use crate::process;
use crate::util::blocking;

pub const INSTALL_EVENT: &str = "lsp://install";
const ROSLYN_PACKAGE: &str = "roslyn-language-server.win-x64";
/// Used only when nuget.org's version index cannot be read.
const ROSLYN_FALLBACK_VERSION: &str = "5.13.0-1.26514.10";
/// Older installs cannot analyse current C# (partial properties, C# 14/15), so they are replaced.
const ROSLYN_MIN_VERSION: &str = "5.13.0";
const ROSLYN_DLL: &str = "Microsoft.CodeAnalysis.LanguageServer.dll";
const MARKER: &str = ".kekenik-installed";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct InstallStatus {
    pub server_id: String,
    pub state: String,
    pub version: Option<String>,
    pub path: Option<String>,
    pub received_bytes: u64,
    pub total_bytes: u64,
    pub message: String,
    pub error: Option<String>,
}

impl InstallStatus {
    fn new(server_id: &str, state: &str, message: &str) -> Self {
        InstallStatus { server_id: server_id.into(), state: state.into(), version: None, path: None, received_bytes: 0, total_bytes: 0, message: message.into(), error: None }
    }
}

#[derive(Default)]
pub struct Provisioner {
    status: Mutex<HashMap<String, InstallStatus>>,
    running: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl Provisioner {
    fn set(&self, app: &AppHandle, st: &InstallStatus) {
        lock(&self.status).insert(st.server_id.clone(), st.clone());
        events::emit_json(app, INSTALL_EVENT, st);
    }

    pub fn cancel_all(&self) {
        for f in lock(&self.running).values() {
            f.store(true, Ordering::Release);
        }
    }
}

fn is_known(server_id: &str) -> Result<(), String> {
    match server_id {
        "roslyn" | "csharp-ls" => Ok(()),
        other => Err(format!("EINVAL: unknown language server {other:?} (expected roslyn or csharp-ls)")),
    }
}

// ------------------------------------------------------------------------------------------
// Detection
// ------------------------------------------------------------------------------------------

fn roslyn_root(paths: &AppPaths) -> PathBuf {
    paths.tools_dir.join("roslyn-ls")
}

fn csharp_ls_dir(paths: &AppPaths) -> PathBuf {
    paths.tools_dir.join("csharp-ls")
}

fn csharp_ls_exe(paths: &AppPaths) -> PathBuf {
    csharp_ls_dir(paths).join(if cfg!(windows) { "csharp-ls.exe" } else { "csharp-ls" })
}

/// Sortable NuGet version: (release numbers, is stable, prerelease numbers).
fn version_key(v: &str) -> (Vec<u64>, bool, Vec<u64>) {
    let nums = |s: &str| s.split(['.', '-']).map(|p| p.parse().unwrap_or(0)).collect::<Vec<u64>>();
    match v.split_once('-') {
        Some((core, pre)) => (nums(core), false, nums(pre)),
        None => (nums(v), true, Vec::new()),
    }
}

fn is_supported_roslyn(version: &str) -> bool {
    version_key(version).0 >= version_key(ROSLYN_MIN_VERSION).0
}

/// Path of a package entry relative to `tools/net<N>.0/win-x64/`, whatever N the package targets.
fn roslyn_entry(name: &str) -> Option<&str> {
    let (tfm, rest) = name.strip_prefix("tools/")?.split_once('/')?;
    if !tfm.starts_with("net") {
        return None;
    }
    rest.strip_prefix("win-x64/")
}

/// Newest complete and supported Roslyn install: (version, dll path).
fn find_roslyn(paths: &AppPaths) -> Option<(String, PathBuf)> {
    let mut found: Vec<(String, PathBuf)> = fs::read_dir(roslyn_root(paths))
        .ok()?
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let dir = e.path();
            (!name.starts_with('.') && is_supported_roslyn(&name) && dir.join(MARKER).is_file() && dir.join(ROSLYN_DLL).is_file()).then(|| (name, dir.join(ROSLYN_DLL)))
        })
        .collect();
    found.sort_by_key(|(v, _)| version_key(v));
    found.pop()
}

fn disk_status(paths: &AppPaths, server_id: &str) -> InstallStatus {
    match server_id {
        "roslyn" => match find_roslyn(paths) {
            Some((v, dll)) => {
                let mut s = InstallStatus::new(server_id, "ready", "Roslyn language server is installed");
                s.version = Some(v);
                s.path = Some(to_frontend(&dll));
                s
            }
            None => InstallStatus::new(server_id, "not-installed", "Roslyn language server is not installed"),
        },
        _ => {
            let exe = csharp_ls_exe(paths);
            if csharp_ls_dir(paths).join(MARKER).is_file() && exe.is_file() {
                let mut s = InstallStatus::new(server_id, "ready", "csharp-ls is installed");
                s.path = Some(to_frontend(&exe));
                s
            } else {
                InstallStatus::new(server_id, "not-installed", "csharp-ls is not installed")
            }
        }
    }
}

// ------------------------------------------------------------------------------------------
// HTTP download (resumable)
// ------------------------------------------------------------------------------------------

enum DlError {
    Cancelled,
    Retry(String),
    Fatal(String),
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .redirects(5)
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(30))
        .user_agent(concat!("KekenikCode/", env!("CARGO_PKG_VERSION")))
        .build()
}

fn attempt(agent: &ureq::Agent, url: &str, part: &Path, cancel: &AtomicBool, report: &mut dyn FnMut(u64, u64)) -> Result<(), DlError> {
    let existing = fs::metadata(part).map(|m| m.len()).unwrap_or(0);
    let mut req = agent.get(url);
    if existing > 0 {
        req = req.set("Range", &format!("bytes={existing}-"));
    }
    let resp = match req.call() {
        Ok(r) => r,
        Err(ureq::Error::Status(416, _)) => {
            let _ = fs::remove_file(part); // stale partial file: start over
            return Err(DlError::Retry("the partial download was rejected by the server; restarting".into()));
        }
        Err(ureq::Error::Status(code, _)) if code >= 500 || code == 429 => return Err(DlError::Retry(format!("server answered HTTP {code}"))),
        Err(ureq::Error::Status(code, _)) => return Err(DlError::Fatal(format!("HTTP {code} from {url}"))),
        Err(ureq::Error::Transport(t)) => return Err(DlError::Retry(format!("network error: {t}"))),
    };
    let (mut file, mut received, total) = if resp.status() == 206 {
        let total = resp.header("Content-Range").and_then(|v| v.rsplit('/').next()).and_then(|t| t.trim().parse::<u64>().ok()).unwrap_or(0);
        let f = OpenOptions::new().append(true).open(part).map_err(|e| DlError::Fatal(format!("cannot open {}: {e}", part.display())))?;
        (f, existing, total)
    } else {
        let total = resp.header("Content-Length").and_then(|t| t.trim().parse::<u64>().ok()).unwrap_or(0);
        let f = File::create(part).map_err(|e| DlError::Fatal(format!("cannot create {}: {e}", part.display())))?;
        (f, 0, total)
    };
    let mut reader = resp.into_reader();
    let mut buf = vec![0u8; 64 * 1024];
    let mut last = Instant::now();
    report(received, total);
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(DlError::Cancelled);
        }
        let n = reader.read(&mut buf).map_err(|e| DlError::Retry(format!("connection interrupted: {e}")))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| DlError::Fatal(format!("cannot write {}: {e} (disk full?)", part.display())))?;
        received += n as u64;
        if last.elapsed() >= Duration::from_millis(200) {
            report(received, total);
            last = Instant::now();
        }
    }
    file.sync_all().map_err(|e| DlError::Fatal(format!("cannot flush {}: {e}", part.display())))?;
    report(received, total);
    if total > 0 && received != total {
        if received > total {
            let _ = fs::remove_file(part);
        }
        return Err(DlError::Retry(format!("incomplete download ({received} of {total} bytes)")));
    }
    Ok(())
}

pub(crate) fn download(url: &str, part: &Path, cancel: &AtomicBool, report: &mut dyn FnMut(u64, u64)) -> Result<(), String> {
    let agent = agent();
    let mut last = String::new();
    for n in 1..=3u64 {
        match attempt(&agent, url, part, cancel, report) {
            Ok(()) => return Ok(()),
            Err(DlError::Cancelled) => return Err("cancelled".into()),
            Err(DlError::Fatal(m)) => return Err(m),
            Err(DlError::Retry(m)) => {
                log::warn!("download attempt {n}/3 failed: {m}");
                last = m;
                for _ in 0..(n * 20) {
                    if cancel.load(Ordering::Relaxed) {
                        return Err("cancelled".into());
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
            }
        }
    }
    Err(format!("download failed after 3 attempts: {last}. Check the network / proxy settings and try again."))
}

fn resolve_roslyn_version() -> String {
    let url = format!("https://api.nuget.org/v3-flatcontainer/{ROSLYN_PACKAGE}/index.json");
    let latest = agent()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .call()
        .ok()
        .and_then(|r| r.into_string().ok())
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.get("versions")?.as_array()?.last()?.as_str().map(str::to_string));
    latest.unwrap_or_else(|| {
        log::warn!("could not read the NuGet version index; using the pinned Roslyn LS version {ROSLYN_FALLBACK_VERSION}");
        ROSLYN_FALLBACK_VERSION.to_string()
    })
}

// ------------------------------------------------------------------------------------------
// Roslyn install
// ------------------------------------------------------------------------------------------

fn rename_retry(from: &Path, to: &Path) -> Result<(), String> {
    let mut last = String::new();
    for _ in 0..8 {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last = e.to_string();
                std::thread::sleep(Duration::from_millis(250)); // antivirus scanners briefly lock new files
            }
        }
    }
    Err(format!("cannot move {} to {}: {last}", from.display(), to.display()))
}

fn extract_roslyn(nupkg: &Path, dest: &Path, cancel: &AtomicBool, report: &mut dyn FnMut(usize, usize)) -> Result<(), String> {
    let file = File::open(nupkg).map_err(|e| format!("cannot open the downloaded package: {e}"))?;
    let mut zip = zip::ZipArchive::new(BufReader::new(file)).map_err(|e| format!("the downloaded package is corrupt (not a valid ZIP archive): {e}"))?;
    let total = zip.len();
    let mut last = Instant::now();
    for i in 0..total {
        if cancel.load(Ordering::Relaxed) {
            return Err("cancelled".into());
        }
        let mut entry = zip.by_index(i).map_err(|e| format!("the downloaded package is corrupt (entry {i}): {e}"))?;
        let Some(name) = entry.enclosed_name() else { continue }; // refuses `..` / absolute names
        let name = name.to_string_lossy().replace('\\', "/");
        let Some(rel) = roslyn_entry(&name) else { continue };
        let lower = rel.to_ascii_lowercase();
        if rel.is_empty() || entry.is_dir() || lower.ends_with(".pdb") || lower.ends_with(".xml") {
            continue;
        }
        let out = dest.join(rel);
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
        }
        let mut f = File::create(&out).map_err(|e| format!("cannot create {}: {e}", out.display()))?;
        // The zip reader verifies each entry's CRC-32 at EOF: corruption surfaces here as an error.
        std::io::copy(&mut entry, &mut f).map_err(|e| format!("the downloaded package is corrupt ({rel}): {e}"))?;
        if last.elapsed() >= Duration::from_millis(200) {
            report(i, total);
            last = Instant::now();
        }
    }
    report(total, total);
    if !dest.join(ROSLYN_DLL).is_file() {
        return Err(format!("the package does not contain {ROSLYN_DLL} under tools/net*/win-x64/"));
    }
    Ok(())
}

fn install_roslyn(app: &AppHandle, prov: &Provisioner, paths: &AppPaths, cancel: &AtomicBool, force: bool) -> Result<InstallStatus, String> {
    let sid = "roslyn";
    if !cfg!(windows) {
        return Err("the Roslyn language server package provided for Kekenik Code is win-x64 only".into());
    }
    if !force {
        let st = disk_status(paths, sid);
        if st.state == "ready" {
            return Ok(st); // valid install: never download again
        }
    }
    let root = roslyn_root(paths);
    fs::create_dir_all(&root).map_err(|e| format!("cannot create {}: {e}", root.display()))?;
    // Remove leftovers of interrupted installs.
    for e in fs::read_dir(&root).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with(".tmp-") {
            let _ = fs::remove_dir_all(e.path());
        }
    }
    let mut st = InstallStatus::new(sid, "downloading", "Looking up the latest Roslyn language server...");
    prov.set(app, &st);
    let version = resolve_roslyn_version();
    st.version = Some(version.clone());
    let url = format!("https://api.nuget.org/v3-flatcontainer/{ROSLYN_PACKAGE}/{0}/{ROSLYN_PACKAGE}.{0}.nupkg", version.to_ascii_lowercase());
    let dl_dir = paths.cache_dir.join("downloads");
    fs::create_dir_all(&dl_dir).map_err(|e| format!("cannot create {}: {e}", dl_dir.display()))?;
    let part = dl_dir.join(format!("roslyn-ls-{version}.nupkg.part"));

    {
        let mut st2 = st.clone();
        let mut report = |got: u64, total: u64| {
            st2.state = "downloading".into();
            st2.received_bytes = got;
            st2.total_bytes = total;
            st2.message = format!("Downloading Roslyn language server {version}...");
            prov.set(app, &st2);
        };
        download(&url, &part, cancel, &mut report)?;
    }

    let tmp = root.join(format!(".tmp-{version}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| format!("cannot create {}: {e}", tmp.display()))?;
    let extracted = {
        let mut st2 = st.clone();
        let mut report = |i: usize, n: usize| {
            st2.state = "extracting".into();
            st2.received_bytes = i as u64;
            st2.total_bytes = n as u64;
            st2.message = format!("Extracting Roslyn language server ({i}/{n})...");
            prov.set(app, &st2);
        };
        extract_roslyn(&part, &tmp, cancel, &mut report)
    };
    if let Err(e) = extracted {
        let _ = fs::remove_dir_all(&tmp);
        if e.contains("corrupt") {
            let _ = fs::remove_file(&part); // never reuse a bad download
        }
        return Err(e);
    }
    fs::write(tmp.join(MARKER), format!("{{\"server\":\"roslyn\",\"version\":\"{version}\",\"source\":\"{url}\"}}")).map_err(|e| format!("cannot write the install marker: {e}"))?;
    let final_dir = root.join(&version);
    if final_dir.exists() {
        fs::remove_dir_all(&final_dir).map_err(|e| format!("cannot replace {}: {e} (is the language server running?)", final_dir.display()))?;
    }
    rename_retry(&tmp, &final_dir)?;
    let _ = fs::remove_file(&part);
    // Drop older versions (best effort: a running old server keeps its files locked).
    for e in fs::read_dir(&root).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy() != version && e.path().is_dir() {
            let _ = fs::remove_dir_all(e.path());
        }
    }
    Ok(disk_status(paths, sid))
}

// ------------------------------------------------------------------------------------------
// csharp-ls install (dotnet tool)
// ------------------------------------------------------------------------------------------

fn install_csharp_ls(app: &AppHandle, prov: &Provisioner, paths: &AppPaths, cancel: &AtomicBool, force: bool, dotnet_path: Option<String>) -> Result<InstallStatus, String> {
    let sid = "csharp-ls";
    if !force {
        let st = disk_status(paths, sid);
        if st.state == "ready" {
            return Ok(st);
        }
    }
    let dotnet = dotnet_path
        .filter(|p| !p.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| process::which("dotnet"))
        .ok_or_else(|| "the .NET SDK was not found: csharp-ls is installed with `dotnet tool install`. Install the .NET SDK or set Settings > Language Server > dotnet path.".to_string())?;
    let dir = csharp_ls_dir(paths);
    // A valid install is updated in place (`dotnet tool update`); anything else (missing / half-installed) is replaced.
    let verb = if disk_status(paths, sid).state == "ready" { "update" } else { "install" };
    if verb == "install" && dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("cannot replace {}: {e} (is csharp-ls running?)", dir.display()))?;
    }
    fs::create_dir_all(&paths.tools_dir).map_err(|e| format!("cannot create {}: {e}", paths.tools_dir.display()))?;
    prov.set(app, &InstallStatus::new(sid, "downloading", &format!("Running `dotnet tool {verb} csharp-ls` (downloads from nuget.org)...")));

    let mut cmd = std::process::Command::new(&dotnet);
    cmd.args(["tool", verb, "csharp-ls", "--tool-path"]).arg(&dir);
    cmd.env("DOTNET_CLI_TELEMETRY_OPTOUT", "1").env("DOTNET_NOLOGO", "1").env("DOTNET_SKIP_FIRST_TIME_EXPERIENCE", "1").env("DOTNET_CLI_UI_LANGUAGE", "en");
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd.spawn().map_err(|e| format!("cannot run {}: {e}", dotnet.display()))?;
    let drain = |r: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut s = String::new();
            if let Some(mut r) = r {
                let mut b = Vec::new();
                let _ = r.by_ref().take(256 * 1024).read_to_end(&mut b);
                s = String::from_utf8_lossy(&b).into_owned();
            }
            s
        })
    };
    let out_t = drain(child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>));
    let err_t = drain(child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>));
    let started = Instant::now();
    let status = loop {
        if cancel.load(Ordering::Relaxed) {
            process::kill_tree_blocking(child.id(), true);
            let _ = child.wait();
            let _ = fs::remove_dir_all(&dir);
            return Err("cancelled".into());
        }
        if started.elapsed() > Duration::from_secs(15 * 60) {
            process::kill_tree_blocking(child.id(), true);
            let _ = child.wait();
            let _ = fs::remove_dir_all(&dir);
            return Err("`dotnet tool install csharp-ls` timed out after 15 minutes".into());
        }
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(format!("waiting for dotnet failed: {e}")),
        }
    };
    let out = out_t.join().unwrap_or_default();
    let err = err_t.join().unwrap_or_default();
    if !status.success() || !csharp_ls_exe(paths).is_file() {
        let _ = fs::remove_dir_all(&dir);
        let detail = format!("{out}\n{err}").trim().to_string();
        return Err(format!("`dotnet tool install csharp-ls` failed (exit {:?}). {detail}", status.code()));
    }
    fs::write(dir.join(MARKER), "{\"server\":\"csharp-ls\"}").map_err(|e| format!("cannot write the install marker: {e}"))?;
    Ok(disk_status(paths, sid))
}

// ------------------------------------------------------------------------------------------
// Commands
// ------------------------------------------------------------------------------------------

/// Current state (an install in progress reports its live progress; otherwise the disk decides).
#[tauri::command]
pub async fn lsp_server_status(prov: State<'_, Arc<Provisioner>>, paths: State<'_, Arc<AppPaths>>, server_id: String) -> Result<InstallStatus, String> {
    is_known(&server_id)?;
    if lock(&prov.running).contains_key(&server_id) {
        if let Some(s) = lock(&prov.status).get(&server_id) {
            return Ok(s.clone());
        }
    }
    let paths = paths.inner().clone();
    blocking(move || Ok(disk_status(&paths, &server_id))).await
}

/// Starts (or joins) an installation and returns immediately; progress and the result arrive as
/// `lsp://install` events. Installing an already valid server is a no-op that reports `ready`.
#[tauri::command]
pub async fn lsp_install(
    app: AppHandle,
    prov: State<'_, Arc<Provisioner>>,
    paths: State<'_, Arc<AppPaths>>,
    server_id: String,
    force: Option<bool>,
    dotnet_path: Option<String>,
) -> Result<InstallStatus, String> {
    is_known(&server_id)?;
    let prov = prov.inner().clone();
    let paths = paths.inner().clone();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut running = lock(&prov.running);
        if running.contains_key(&server_id) {
            return Ok(lock(&prov.status).get(&server_id).cloned().unwrap_or_else(|| InstallStatus::new(&server_id, "downloading", "Installation in progress")));
        }
        running.insert(server_id.clone(), cancel.clone());
    }
    let first = InstallStatus::new(&server_id, "downloading", "Preparing installation...");
    prov.set(&app, &first);
    let force = force.unwrap_or(false);
    drop(tauri::async_runtime::spawn_blocking(move || {
        let result = match server_id.as_str() {
            "roslyn" => install_roslyn(&app, &prov, &paths, &cancel, force),
            _ => install_csharp_ls(&app, &prov, &paths, &cancel, force, dotnet_path),
        };
        let fin = match result {
            Ok(st) => st,
            Err(e) if e == "cancelled" => InstallStatus::new(&server_id, "cancelled", "Installation cancelled"),
            Err(e) => {
                log::error!("language server install ({server_id}) failed: {e}");
                let mut st = InstallStatus::new(&server_id, "failed", "Installation failed");
                st.error = Some(e);
                st
            }
        };
        lock(&prov.running).remove(&server_id);
        prov.set(&app, &fin);
    }));
    Ok(first)
}

#[tauri::command]
pub async fn lsp_install_cancel(prov: State<'_, Arc<Provisioner>>, server_id: String) -> Result<(), String> {
    if let Some(f) = lock(&prov.running).get(&server_id) {
        f.store(true, Ordering::Release);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_the_old_server_and_orders_versions_numerically() {
        assert!(!is_supported_roslyn("5.0.0-1.25277.114"));
        assert!(!is_supported_roslyn("5.9.0-1.26303.1"));
        assert!(is_supported_roslyn(ROSLYN_FALLBACK_VERSION));
        assert!(version_key("5.13.0") > version_key("5.9.0"));
        assert!(version_key("5.13.0") > version_key("5.13.0-1.26514.10"));
    }

    #[test]
    fn finds_entries_for_any_target_framework() {
        assert_eq!(roslyn_entry("tools/net10.0/win-x64/a.dll"), Some("a.dll"));
        assert_eq!(roslyn_entry("tools/net11.0/win-x64/BuildHost-netcore/b.dll"), Some("BuildHost-netcore/b.dll"));
        assert_eq!(roslyn_entry("content/LanguageServer/win-x64/a.dll"), None);
    }
}
