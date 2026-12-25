//! Native process service (contract: `ProcessService`).
//!
//! * `process_spawn` streams stdout/stderr through `events::byte_stream` (`process://stdout|stderr`)
//!   and emits `process://exit` once both streams are flushed.
//! * The frontend supplies the resource `id`, so it can register listeners BEFORE the process exists.
//! * Every child is assigned to the kill-on-close Job Object and tracked in `ProcessRegistry`
//!   (id -> pid), which also feeds `system_memory`. 09B registers PTY / language-server pids with
//!   `ProcessRegistry::track`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::{ChildStdin, Command};

use crate::events::{self, ByteStream, StreamConfig};
use crate::job;
use crate::paths::{to_frontend, to_native};
use crate::util::{blocking, new_id, validate_id};

pub const EXIT_EVENT: &str = "process://exit";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const RUN_OUTPUT_CAP: usize = 32 * 1024 * 1024;
const READER_GRACE: Duration = Duration::from_secs(2);

/// Injected for `dotnet` unless the caller (or the parent environment) already sets them.
const DOTNET_DEFAULTS: [(&str, &str); 5] = [
    ("DOTNET_NOLOGO", "1"),
    ("DOTNET_CLI_TELEMETRY_OPTOUT", "1"),
    ("DOTNET_SKIP_FIRST_TIME_EXPERIENCE", "1"),
    ("MSBUILDDISABLENODEREUSE", "1"),
    ("DOTNET_CLI_UI_LANGUAGE", "en"),
];

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SpawnOptions {
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub cwd: Option<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    #[serde(default)]
    pub kill_tree_on_exit: bool,
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct SpawnResult {
    id: String,
    pid: u32,
}

#[derive(Serialize)]
pub struct RunResult {
    code: Option<i32>,
    stdout: String,
    stderr: String,
}

#[derive(Serialize, Clone)]
struct ExitPayload {
    id: String,
    code: Option<i32>,
}

// ------------------------------------------------------------------------------------------
// Registry
// ------------------------------------------------------------------------------------------

struct Entry {
    pid: u32,
    stdin: Option<Arc<tokio::sync::Mutex<ChildStdin>>>,
    streams: Vec<ByteStream>,
    disposed: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct ProcessRegistry {
    map: Mutex<HashMap<String, Entry>>,
}

impl ProcessRegistry {
    /// Registers a pid owned by another service (PTY, language server) so that it shows up in
    /// `system_memory` and is killed on shutdown.
    pub fn track(&self, id: String, pid: u32) {
        if let Ok(mut m) = self.map.lock() {
            m.insert(id, Entry { pid, stdin: None, streams: Vec::new(), disposed: Arc::new(AtomicBool::new(false)) });
        }
    }

    pub fn untrack(&self, id: &str) {
        if let Ok(mut m) = self.map.lock() {
            m.remove(id);
        }
    }

    pub fn pids(&self) -> Vec<u32> {
        self.map.lock().map(|m| m.values().map(|e| e.pid).collect()).unwrap_or_default()
    }

    fn contains(&self, id: &str) -> bool {
        self.map.lock().map(|m| m.contains_key(id)).unwrap_or(false)
    }

    fn insert(&self, id: String, e: Entry) {
        if let Ok(mut m) = self.map.lock() {
            m.insert(id, e);
        }
    }

    fn pid_of(&self, id: &str) -> Option<u32> {
        self.map.lock().ok().and_then(|m| m.get(id).map(|e| e.pid))
    }

    fn stdin_of(&self, id: &str) -> Option<Arc<tokio::sync::Mutex<ChildStdin>>> {
        self.map.lock().ok().and_then(|m| m.get(id).and_then(|e| e.stdin.clone()))
    }

    /// Removes the entry, cancels its streams (no further output events) and returns the pid.
    fn dispose(&self, id: &str) -> Option<u32> {
        let e = self.map.lock().ok()?.remove(id)?;
        e.disposed.store(true, Ordering::Release);
        for s in &e.streams {
            s.cancel();
        }
        Some(e.pid)
    }

    /// Synchronous shutdown path (`RunEvent::Exit`). The Job Object is the backstop.
    pub fn kill_all_blocking(&self) {
        let all: Vec<(String, Entry)> = self.map.lock().map(|mut m| m.drain().collect()).unwrap_or_default();
        for (_, e) in all {
            kill_tree_blocking(e.pid, true);
        }
    }
}

// ------------------------------------------------------------------------------------------
// Program resolution
// ------------------------------------------------------------------------------------------

fn pathext() -> Vec<String> {
    if !cfg!(windows) {
        return vec![String::new()];
    }
    let raw = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string());
    raw.split(';').filter(|s| !s.is_empty()).map(|s| s.to_lowercase()).collect()
}

fn is_executable_file(p: &Path) -> bool {
    let Ok(m) = std::fs::metadata(p) else { return false };
    if !m.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        return m.permissions().mode() & 0o111 != 0;
    }
    #[cfg(not(unix))]
    true
}

fn probe(base: &Path, exts: &[String]) -> Option<PathBuf> {
    let has_ext = base.extension().is_some();
    if has_ext && is_executable_file(base) {
        return Some(base.to_path_buf());
    }
    if cfg!(windows) {
        for ext in exts {
            let mut s = base.as_os_str().to_os_string();
            s.push(ext);
            let cand = PathBuf::from(s);
            if is_executable_file(&cand) {
                return Some(cand);
            }
        }
        None
    } else if is_executable_file(base) {
        Some(base.to_path_buf())
    } else {
        None
    }
}

/// `where`/`which` equivalent (PATH + PATHEXT on Windows; the current directory is NOT searched).
pub fn which(cmd: &str) -> Option<PathBuf> {
    let cmd = cmd.trim().trim_matches('"');
    if cmd.is_empty() {
        return None;
    }
    let exts = pathext();
    if cmd.contains('/') || cmd.contains('\\') {
        return probe(&to_native(cmd).ok()?, &exts);
    }
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        if dir.as_os_str().is_empty() {
            continue;
        }
        if let Some(found) = probe(&dir.join(cmd), &exts) {
            return Some(found);
        }
    }
    None
}

fn is_dotnet(program: &Path) -> bool {
    program.file_stem().map(|s| s.to_string_lossy().eq_ignore_ascii_case("dotnet")).unwrap_or(false)
}

pub fn build_command(op: &str, o: &SpawnOptions, piped_stdin: bool) -> Result<Command, String> {
    if o.command.trim().is_empty() {
        return Err(format!("EINVAL: {op}: empty command"));
    }
    let program = which(&o.command).unwrap_or_else(|| PathBuf::from(&o.command));
    let mut cmd = Command::new(&program);
    cmd.args(&o.args);
    if let Some(cwd) = &o.cwd {
        let native = to_native(cwd)?;
        if !native.is_dir() {
            return Err(format!("ENOENT: {op} {}: working directory does not exist: {cwd}", o.command));
        }
        cmd.current_dir(native);
    }
    if is_dotnet(&program) {
        for (k, v) in DOTNET_DEFAULTS {
            let user_set = o.env.keys().any(|e| e.eq_ignore_ascii_case(k));
            if !user_set && std::env::var_os(k).is_none() {
                cmd.env(k, v);
            }
        }
    }
    cmd.envs(&o.env);
    cmd.stdin(if piped_stdin { Stdio::piped() } else { Stdio::null() });
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.kill_on_drop(false);
    Ok(cmd)
}

// ------------------------------------------------------------------------------------------
// Tree kill
// ------------------------------------------------------------------------------------------

/// `taskkill /PID <pid> /T /F` (documented fallback in the spec; compatible with the Job Object,
/// which still guarantees cleanup when the app itself exits).
pub fn kill_tree_blocking(pid: u32, tree: bool) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let exe = std::env::var_os("SystemRoot")
            .map(|r| PathBuf::from(r).join("System32").join("taskkill.exe"))
            .filter(|p| p.exists())
            .unwrap_or_else(|| PathBuf::from("taskkill"));
        let mut c = std::process::Command::new(exe);
        c.arg("/PID").arg(pid.to_string());
        if tree {
            c.arg("/T");
        }
        c.arg("/F").stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(CREATE_NO_WINDOW);
        if let Err(e) = c.status() {
            log::warn!("taskkill {pid} failed: {e}");
        }
    }
    #[cfg(not(windows))]
    {
        let _ = tree;
        let _ = std::process::Command::new("kill").arg("-9").arg(pid.to_string()).status();
    }
}

async fn kill_tree(pid: u32, tree: bool) {
    let _ = blocking(move || {
        kill_tree_blocking(pid, tree);
        Ok(())
    })
    .await;
}

// ------------------------------------------------------------------------------------------
// Commands
// ------------------------------------------------------------------------------------------

#[tauri::command]
pub async fn process_spawn(
    app: AppHandle,
    registry: State<'_, Arc<ProcessRegistry>>,
    id: Option<String>,
    options: SpawnOptions,
) -> Result<SpawnResult, String> {
    let reg = registry.inner().clone();
    let id = match id {
        Some(i) => {
            validate_id("process_spawn", &i)?;
            i
        }
        None => new_id("p"),
    };
    if reg.contains(&id) {
        return Err(format!("EEXIST: process_spawn {}: resource id {id} is already in use", options.command));
    }
    let mut child = build_command("process_spawn", &options, true)?
        .spawn()
        .map_err(|e| format!("process_spawn {}: {e}", options.command))?;
    let pid = child.id().ok_or_else(|| format!("process_spawn {}: process exited immediately", options.command))?;
    if let Err(e) = job::assign_pid(pid) {
        log::warn!("process_spawn {}: {e}", options.command);
    }

    let (out_stream, out_flushed) = events::byte_stream(&app, "process://stdout", id.clone(), StreamConfig::default());
    let (err_stream, err_flushed) = events::byte_stream(&app, "process://stderr", id.clone(), StreamConfig::default());
    let disposed = Arc::new(AtomicBool::new(false));
    reg.insert(
        id.clone(),
        Entry {
            pid,
            stdin: child.stdin.take().map(|s| Arc::new(tokio::sync::Mutex::new(s))),
            streams: vec![out_stream.clone(), err_stream.clone()],
            disposed: disposed.clone(),
        },
    );

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let mut out_task = tauri::async_runtime::spawn(async move {
        match stdout {
            Some(r) => events::pump(r, out_stream).await,
            None => drop(out_stream),
        }
    });
    let mut err_task = tauri::async_runtime::spawn(async move {
        match stderr {
            Some(r) => events::pump(r, err_stream).await,
            None => drop(err_stream),
        }
    });

    let task_app = app.clone();
    let task_id = id.clone();
    tauri::async_runtime::spawn(async move {
        let code = child.wait().await.ok().and_then(|s| s.code());
        // Grandchildren may keep the pipes open after the root process died: give the readers a short
        // grace period, then cut them off so the exit event is never held back.
        if tokio::time::timeout(READER_GRACE, async {
            let _ = (&mut out_task).await;
            let _ = (&mut err_task).await;
        })
        .await
        .is_err()
        {
            out_task.abort();
            err_task.abort();
        }
        // The registry entry holds clones of both ByteStreams; the coalescers only finish once every
        // sender is dropped, so the entry MUST be removed before awaiting the flush (otherwise the
        // exit event below would never be emitted).
        reg.untrack(&task_id);
        let _ = out_flushed.await;
        let _ = err_flushed.await;
        if !disposed.load(Ordering::Acquire) {
            events::emit_json(&task_app, EXIT_EVENT, &ExitPayload { id: task_id, code });
        }
    });

    Ok(SpawnResult { id, pid })
}

/// `data` is base64.
#[tauri::command]
pub async fn process_write_stdin(registry: State<'_, Arc<ProcessRegistry>>, id: String, data: String) -> Result<(), String> {
    use base64::Engine as _;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.as_bytes())
        .map_err(|e| format!("EINVAL: process_write_stdin {id}: invalid base64: {e}"))?;
    let stdin = registry.stdin_of(&id).ok_or_else(|| format!("ENOENT: process_write_stdin {id}: no such process or stdin closed"))?;
    let mut g = stdin.lock().await;
    g.write_all(&bytes).await.map_err(|e| format!("process_write_stdin {id}: {e}"))?;
    g.flush().await.map_err(|e| format!("process_write_stdin {id}: {e}"))
}

/// `tree` defaults to true (kill the whole process tree).
#[tauri::command]
pub async fn process_kill(registry: State<'_, Arc<ProcessRegistry>>, id: String, tree: Option<bool>) -> Result<(), String> {
    let Some(pid) = registry.pid_of(&id) else { return Ok(()) }; // already gone
    kill_tree(pid, tree.unwrap_or(true)).await;
    Ok(())
}

/// Kills (tree) and forgets one process; no further events are emitted for it.
#[tauri::command]
pub async fn process_dispose(registry: State<'_, Arc<ProcessRegistry>>, id: String) -> Result<(), String> {
    if let Some(pid) = registry.dispose(&id) {
        kill_tree(pid, true).await;
    }
    Ok(())
}

/// Webview reload / shutdown: dispose everything.
#[tauri::command]
pub async fn process_dispose_all(registry: State<'_, Arc<ProcessRegistry>>) -> Result<(), String> {
    let ids: Vec<String> = registry.map.lock().map(|m| m.keys().cloned().collect()).unwrap_or_default();
    for id in ids {
        if let Some(pid) = registry.dispose(&id) {
            kill_tree(pid, true).await;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn process_which(command: String) -> Result<Option<String>, String> {
    blocking(move || Ok(which(&command).map(|p| to_frontend(&p)))).await
}

async fn read_capped<R: tokio::io::AsyncRead + Unpin>(mut r: R, sink: Arc<Mutex<Vec<u8>>>) {
    let mut buf = vec![0u8; 16 * 1024];
    loop {
        match r.read(&mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(n) => {
                if let Ok(mut s) = sink.lock() {
                    // Keep draining past the cap so the child never blocks on a full pipe.
                    let room = RUN_OUTPUT_CAP.saturating_sub(s.len());
                    s.extend_from_slice(&buf[..n.min(room)]);
                }
            }
        }
    }
}

fn decode(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// Runs to completion (stdin closed). On timeout the process tree is killed and `code` is `null`.
#[tauri::command]
pub async fn process_run(registry: State<'_, Arc<ProcessRegistry>>, options: SpawnOptions) -> Result<RunResult, String> {
    let reg = registry.inner().clone();
    let mut child = build_command("process_run", &options, false)?
        .spawn()
        .map_err(|e| format!("process_run {}: {e}", options.command))?;
    let pid = child.id().ok_or_else(|| format!("process_run {}: process exited immediately", options.command))?;
    if let Err(e) = job::assign_pid(pid) {
        log::warn!("process_run {}: {e}", options.command);
    }
    let run_id = new_id("run");
    reg.track(run_id.clone(), pid);

    let out_buf = Arc::new(Mutex::new(Vec::new()));
    let err_buf = Arc::new(Mutex::new(Vec::new()));
    let mut out_task = child.stdout.take().map(|r| tauri::async_runtime::spawn(read_capped(r, out_buf.clone())));
    let mut err_task = child.stderr.take().map(|r| tauri::async_runtime::spawn(read_capped(r, err_buf.clone())));

    let code = match options.timeout_ms {
        Some(ms) => match tokio::time::timeout(Duration::from_millis(ms), child.wait()).await {
            Ok(r) => r.ok().and_then(|s| s.code()),
            Err(_) => {
                kill_tree(pid, true).await;
                let _ = child.wait().await;
                None
            }
        },
        None => child.wait().await.ok().and_then(|s| s.code()),
    };
    let _ = tokio::time::timeout(READER_GRACE, async {
        if let Some(t) = out_task.as_mut() {
            let _ = t.await;
        }
        if let Some(t) = err_task.as_mut() {
            let _ = t.await;
        }
    })
    .await;
    if let Some(t) = &out_task {
        t.abort();
    }
    if let Some(t) = &err_task {
        t.abort();
    }
    reg.untrack(&run_id);

    // Take (not clone) the buffers: they can be up to RUN_OUTPUT_CAP each.
    let stdout = decode(&out_buf.lock().map(|mut b| std::mem::take(&mut *b)).unwrap_or_default());
    let stderr = decode(&err_buf.lock().map(|mut b| std::mem::take(&mut *b)).unwrap_or_default());
    Ok(RunResult { code, stdout, stderr })
}
