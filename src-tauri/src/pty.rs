//! Native interactive terminal (contract: `PtyService`), built on ConPTY through `portable-pty`.
//!
//! One session = one pseudo console + one shell process.
//!
//! * **Output**: a dedicated reader thread blocks on the PTY and forwards raw bytes (ANSI escape
//!   sequences untouched) to the shared coalescing emitter (`events::byte_stream`, event `pty://data`,
//!   24 ms / 64 KB slices, queue depth 32). A full queue back-pressures the reader, and ConPTY in turn
//!   back-pressures the shell, so output memory is bounded.
//! * **Input**: `pty_write` writes UTF-8 text to the pseudo console. The TypeScript client serialises
//!   writes per session (one in flight), so key order is preserved.
//! * **Resize**: `pty_resize` calls `ResizePseudoConsole` (a real resize, not a redraw trick).
//! * **Exit**: a waiter thread blocks on the shell process. When it exits the reader gets a short
//!   grace period to drain the final screen, the pseudo console is closed (this is what makes the reader
//!   see EOF on Windows), the coalescer is flushed and only then `pty://exit` is emitted - exactly one
//!   exit event per session, after all data events.
//! * **Cleanup**: `pty_kill` kills the shell's process TREE (taskkill /T, as for `process_kill`) and the
//!   normal exit path follows. `pty_dispose` additionally forgets the session and suppresses every
//!   later event. Every pid is assigned to the Job Object and tracked in `ProcessRegistry` (memory
//!   accounting and the kill-everything-on-exit path); the Job Object remains the backstop.
//!
//! Events: `pty://data {id, data(base64)}`, `pty://exit {id, code}`,
//! `pty://state {id, state: running|resized|exited, pid?, cols?, rows?}`, `pty://error {id, message}`.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::events::{self, ByteStream, StreamConfig};
use crate::job;
use crate::paths::to_native;
use crate::process::{self, ProcessRegistry};
use crate::util::{blocking, new_id, validate_id};

pub const DATA_EVENT: &str = "pty://data";
pub const EXIT_EVENT: &str = "pty://exit";
pub const STATE_EVENT: &str = "pty://state";
pub const ERROR_EVENT: &str = "pty://error";
const MAX_SESSIONS: usize = 16;
const DRAIN_GRACE: Duration = Duration::from_millis(250);
const CLOSE_GRACE: Duration = Duration::from_secs(2);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PtyOptions {
    pub shell: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub cwd: Option<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    pub cols: u16,
    pub rows: u16,
    /// Switch PowerShell / cmd to UTF-8 at start-up (setting `terminal.forceUtf8`).
    #[serde(default = "default_true")]
    pub utf8: bool,
}

fn default_true() -> bool {
    true
}

/// Extra start-up arguments that put the console in UTF-8. Never touches a shell the user configured with their own
/// command-line (`-Command`, `-File`, `/K`, `/C`, ...). Git Bash / WSL are UTF-8 already.
fn utf8_startup_args(program: &std::path::Path, args: &[String]) -> Vec<String> {
    let stem = program.file_stem().map(|s| s.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let has = |names: &[&str]| args.iter().any(|a| names.iter().any(|n| a.eq_ignore_ascii_case(n)));
    match stem.as_str() {
        "pwsh" | "powershell" if !has(&["-command", "-c", "-file", "-f", "-encodedcommand", "-e", "-ec"]) => {
            // No spaces on purpose: the argument needs no quoting on the ConPTY command line.
            vec!["-NoExit".into(), "-Command".into(), "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;$OutputEncoding=[System.Text.Encoding]::UTF8".into()]
        }
        "cmd" if !has(&["/k", "/c", "/r"]) => vec!["/K".into(), "chcp".into(), "65001".into(), ">nul".into()],
        _ => Vec::new(),
    }
}

#[derive(Serialize)]
pub struct PtyCreated {
    id: String,
    pid: u32,
}

#[derive(Serialize, Clone)]
pub struct ShellProfile {
    id: String,
    name: String,
    command: String,
    args: Vec<String>,
}

#[derive(Serialize, Clone)]
struct ExitPayload {
    id: String,
    code: Option<i32>,
}

#[derive(Serialize, Clone)]
struct StatePayload {
    id: String,
    state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pid: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cols: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rows: Option<u16>,
}

#[derive(Serialize, Clone)]
struct ErrorPayload {
    id: String,
    message: String,
}

struct Session {
    pid: u32,
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    writer: Mutex<Option<Box<dyn Write + Send>>>,
    /// Kept only so that `dispose` can cancel pending output; taken (dropped) on exit so the
    /// coalescer can finish.
    stream: Mutex<Option<ByteStream>>,
    size: Mutex<(u16, u16)>,
    disposed: AtomicBool,
}

#[derive(Default)]
pub struct PtyRegistry {
    map: Mutex<HashMap<String, Arc<Session>>>,
}

impl PtyRegistry {
    fn get(&self, id: &str) -> Option<Arc<Session>> {
        lock(&self.map).get(id).cloned()
    }

    fn contains(&self, id: &str) -> bool {
        lock(&self.map).contains_key(id)
    }

    fn len(&self) -> usize {
        lock(&self.map).len()
    }

    fn remove(&self, id: &str) -> Option<Arc<Session>> {
        lock(&self.map).remove(id)
    }

    /// Synchronous shutdown path (`RunEvent::Exit`): silence every session and kill its tree.
    pub fn shutdown_blocking(&self) {
        let all: Vec<Arc<Session>> = lock(&self.map).drain().map(|(_, s)| s).collect();
        for s in all {
            s.silence();
            process::kill_tree_blocking(s.pid, true);
        }
    }
}

impl Session {
    /// No further events; pending output is discarded.
    fn silence(&self) {
        self.disposed.store(true, Ordering::Release);
        if let Some(s) = lock(&self.stream).take() {
            s.cancel();
        }
    }
}

struct Spawned {
    child: Box<dyn portable_pty::Child + Send + Sync>,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    reader: Box<dyn Read + Send>,
    pid: u32,
}

fn pty_size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.clamp(1, 500), cols: cols.clamp(1, 1000), pixel_width: 0, pixel_height: 0 }
}

fn spawn_pty(op: &str, o: &PtyOptions) -> Result<Spawned, String> {
    if o.shell.trim().is_empty() {
        return Err(format!("EINVAL: {op}: empty shell command"));
    }
    let program = process::which(&o.shell).unwrap_or_else(|| PathBuf::from(&o.shell));
    let mut cmd = CommandBuilder::new(&program);
    cmd.args(&o.args);
    if o.utf8 {
        cmd.args(utf8_startup_args(&program, &o.args));
    }
    if let Some(cwd) = o.cwd.as_deref().filter(|c| !c.trim().is_empty()) {
        let native = to_native(cwd)?;
        if !native.is_dir() {
            return Err(format!("ENOENT: {op} {}: working directory does not exist: {cwd}", o.shell));
        }
        cmd.cwd(native);
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("TERM_PROGRAM", "KekenikCode");
    cmd.env("COLORTERM", "truecolor");
    for (k, v) in &o.env {
        if !k.is_empty() && !k.contains('=') {
            cmd.env(k, v);
        }
    }
    let pair = native_pty_system().openpty(pty_size(o.cols, o.rows)).map_err(|e| format!("{op}: cannot open a pseudo console: {e}"))?;
    let child = pair.slave.spawn_command(cmd).map_err(|e| format!("{op} {}: {e}", o.shell))?;
    drop(pair.slave); // only the shell may hold the slave side, otherwise EOF is never seen
    let pid = child.process_id().ok_or_else(|| format!("{op} {}: the shell exited immediately", o.shell))?;
    let reader = pair.master.try_clone_reader().map_err(|e| format!("{op}: cannot read from the pseudo console: {e}"))?;
    let writer = pair.master.take_writer().map_err(|e| format!("{op}: cannot write to the pseudo console: {e}"))?;
    Ok(Spawned { child, master: pair.master, writer, reader, pid })
}

#[tauri::command]
pub async fn pty_create(
    app: AppHandle,
    registry: State<'_, Arc<PtyRegistry>>,
    procs: State<'_, Arc<ProcessRegistry>>,
    id: Option<String>,
    options: PtyOptions,
) -> Result<PtyCreated, String> {
    let reg = registry.inner().clone();
    let procs = procs.inner().clone();
    let id = match id {
        Some(i) => {
            validate_id("pty_create", &i)?;
            i
        }
        None => new_id("t"),
    };
    if reg.contains(&id) {
        return Err(format!("EEXIST: pty_create: session id {id} is already in use"));
    }
    if reg.len() >= MAX_SESSIONS {
        return Err(format!("EBUSY: pty_create: at most {MAX_SESSIONS} terminals can be open at once"));
    }
    let opts = options.clone();
    let spawned = blocking(move || spawn_pty("pty_create", &opts)).await?;
    let Spawned { mut child, master, writer, mut reader, pid } = spawned;
    if let Err(e) = job::assign_pid(pid) {
        log::warn!("pty_create {}: {e}", options.shell);
    }

    let (stream, flushed) = events::byte_stream(&app, DATA_EVENT, id.clone(), StreamConfig::default());
    let session = Arc::new(Session {
        pid,
        master: Mutex::new(Some(master)),
        writer: Mutex::new(Some(writer)),
        stream: Mutex::new(Some(stream.clone())),
        size: Mutex::new((options.cols, options.rows)),
        disposed: AtomicBool::new(false),
    });
    lock(&reg.map).insert(id.clone(), session.clone());
    procs.track(format!("pty:{id}"), pid);

    // Reader thread: blocking PTY read -> coalescing emitter.
    let (done_tx, done_rx) = std::sync::mpsc::channel::<()>();
    let read_app = app.clone();
    let read_id = id.clone();
    let read_session = session.clone();
    let spawn_reader = std::thread::Builder::new().name(format!("pty-read-{id}")).spawn(move || {
        let mut buf = vec![0u8; 16 * 1024];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if !tauri::async_runtime::block_on(stream.send(buf[..n].to_vec())) {
                        break; // cancelled or closed
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(e) => {
                    // ConPTY reports a broken pipe once the pseudo console is closed: that is the normal end.
                    if !read_session.disposed.load(Ordering::Acquire) && e.kind() != std::io::ErrorKind::BrokenPipe {
                        events::emit_json(&read_app, ERROR_EVENT, &ErrorPayload { id: read_id.clone(), message: format!("terminal read failed: {e}") });
                    }
                    break;
                }
            }
        }
        drop(stream);
        let _ = done_tx.send(());
    });
    if let Err(e) = spawn_reader {
        session.silence();
        reg.remove(&id);
        procs.untrack(&format!("pty:{id}"));
        process::kill_tree_blocking(pid, true);
        return Err(format!("pty_create: cannot start the reader thread: {e}"));
    }

    // Waiter thread: shell exit -> drain -> close pseudo console -> flush -> one exit event.
    let wait_app = app.clone();
    let wait_id = id.clone();
    let wait_session = session.clone();
    let wait_reg = reg.clone();
    let spawn_waiter = std::thread::Builder::new().name(format!("pty-wait-{id}")).spawn(move || {
        let code = child.wait().ok().map(|s| s.exit_code() as i32);
        let drained = done_rx.recv_timeout(DRAIN_GRACE).is_ok();
        // Dropping the master closes the pseudo console, which ends the reader on Windows. Done on a
        // helper thread because very old ConPTY builds can block here until output is drained.
        if let Some(master) = lock(&wait_session.master).take() {
            std::thread::spawn(move || drop(master));
        }
        lock(&wait_session.writer).take();
        if !drained {
            let _ = done_rx.recv_timeout(CLOSE_GRACE);
        }
        drop(lock(&wait_session.stream).take()); // lets the coalescer finish
        let _ = tauri::async_runtime::block_on(flushed);
        wait_reg.remove(&wait_id);
        procs.untrack(&format!("pty:{wait_id}"));
        if !wait_session.disposed.load(Ordering::Acquire) {
            events::emit_json(&wait_app, EXIT_EVENT, &ExitPayload { id: wait_id.clone(), code });
            events::emit_json(&wait_app, STATE_EVENT, &StatePayload { id: wait_id, state: "exited", pid: Some(pid), cols: None, rows: None });
        }
    });
    if let Err(e) = spawn_waiter {
        session.silence();
        reg.remove(&id);
        process::kill_tree_blocking(pid, true);
        return Err(format!("pty_create: cannot start the exit watcher: {e}"));
    }

    events::emit_json(
        &app,
        STATE_EVENT,
        &StatePayload { id: id.clone(), state: "running", pid: Some(pid), cols: Some(options.cols), rows: Some(options.rows) },
    );
    Ok(PtyCreated { id, pid })
}

/// `data` is the raw text typed / pasted by the user (UTF-8).
#[tauri::command]
pub async fn pty_write(registry: State<'_, Arc<PtyRegistry>>, id: String, data: String) -> Result<(), String> {
    let s = registry.get(&id).ok_or_else(|| format!("ENOENT: pty_write {id}: no such terminal session"))?;
    blocking(move || {
        let mut g = lock(&s.writer);
        let w = g.as_mut().ok_or_else(|| "EPIPE: pty_write: the terminal has closed".to_string())?;
        w.write_all(data.as_bytes()).map_err(|e| format!("pty_write: {e}"))?;
        w.flush().map_err(|e| format!("pty_write: {e}"))
    })
    .await
}

#[tauri::command]
pub async fn pty_resize(app: AppHandle, registry: State<'_, Arc<PtyRegistry>>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    let s = registry.get(&id).ok_or_else(|| format!("ENOENT: pty_resize {id}: no such terminal session"))?;
    let size = pty_size(cols, rows);
    let (c, r) = (size.cols, size.rows);
    let changed = blocking(move || {
        {
            let cur = lock(&s.size);
            if *cur == (c, r) {
                return Ok(false);
            }
        }
        let g = lock(&s.master);
        let m = g.as_ref().ok_or_else(|| "EPIPE: pty_resize: the terminal has closed".to_string())?;
        m.resize(size).map_err(|e| format!("pty_resize: {e}"))?;
        *lock(&s.size) = (c, r);
        Ok(true)
    })
    .await?;
    if changed {
        events::emit_json(&app, STATE_EVENT, &StatePayload { id, state: "resized", pid: None, cols: Some(c), rows: Some(r) });
    }
    Ok(())
}

/// Kills the shell and its descendants; the session ends through the normal exit path.
#[tauri::command]
pub async fn pty_kill(registry: State<'_, Arc<PtyRegistry>>, id: String) -> Result<(), String> {
    let Some(s) = registry.get(&id) else { return Ok(()) }; // already gone
    let pid = s.pid;
    blocking(move || {
        process::kill_tree_blocking(pid, true);
        Ok(())
    })
    .await
}

/// Kills and forgets the session; no further events are emitted for it.
#[tauri::command]
pub async fn pty_dispose(registry: State<'_, Arc<PtyRegistry>>, procs: State<'_, Arc<ProcessRegistry>>, id: String) -> Result<(), String> {
    let Some(s) = registry.remove(&id) else { return Ok(()) };
    procs.untrack(&format!("pty:{id}"));
    s.silence();
    blocking(move || {
        process::kill_tree_blocking(s.pid, true);
        lock(&s.writer).take();
        if let Some(m) = lock(&s.master).take() {
            std::thread::spawn(move || drop(m));
        }
        Ok(())
    })
    .await
}

/// Window reload / shutdown: disposes every session.
#[tauri::command]
pub async fn pty_dispose_all(registry: State<'_, Arc<PtyRegistry>>, procs: State<'_, Arc<ProcessRegistry>>) -> Result<(), String> {
    let all: Vec<(String, Arc<Session>)> = lock(&registry.map).drain().collect();
    for (id, _) in &all {
        procs.untrack(&format!("pty:{id}"));
    }
    blocking(move || {
        for (_, s) in all {
            s.silence();
            process::kill_tree_blocking(s.pid, true);
            lock(&s.writer).take();
            if let Some(m) = lock(&s.master).take() {
                std::thread::spawn(move || drop(m));
            }
        }
        Ok(())
    })
    .await
}

// ------------------------------------------------------------------------------------------
// Shell detection
// ------------------------------------------------------------------------------------------

fn profile(id: &str, name: &str, command: &std::path::Path, args: &[&str]) -> ShellProfile {
    ShellProfile { id: id.into(), name: name.into(), command: command.to_string_lossy().into_owned(), args: args.iter().map(|s| s.to_string()).collect() }
}

#[cfg(windows)]
fn detect_shells_impl() -> Vec<ShellProfile> {
    let env = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    let sysroot = env("SystemRoot").or_else(|| env("windir")).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let mut out = Vec::new();

    // PowerShell 7+: PATH first, then the MSI install locations.
    let mut pwsh: Vec<PathBuf> = process::which("pwsh").into_iter().collect();
    for var in ["ProgramW6432", "ProgramFiles"] {
        if let Some(pf) = env(var) {
            pwsh.push(pf.join("PowerShell").join("7").join("pwsh.exe"));
        }
    }
    if let Some(p) = pwsh.into_iter().find(|p| p.is_file()) {
        out.push(profile("pwsh", "PowerShell 7", &p, &["-NoLogo"]));
    }
    let winps = sysroot.join("System32").join("WindowsPowerShell").join("v1.0").join("powershell.exe");
    if winps.is_file() {
        out.push(profile("powershell", "Windows PowerShell", &winps, &["-NoLogo"]));
    }
    let cmd = env("ComSpec").filter(|p| p.is_file()).unwrap_or_else(|| sysroot.join("System32").join("cmd.exe"));
    if cmd.is_file() {
        out.push(profile("cmd", "Command Prompt", &cmd, &[]));
    }
    let mut git: Vec<PathBuf> = Vec::new();
    for var in ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(pf) = env(var) {
            git.push(pf.join("Git").join("bin").join("bash.exe"));
        }
    }
    if let Some(la) = env("LOCALAPPDATA") {
        git.push(la.join("Programs").join("Git").join("bin").join("bash.exe"));
    }
    if let Some(p) = git.into_iter().find(|p| p.is_file()) {
        out.push(profile("git-bash", "Git Bash", &p, &["--login", "-i"]));
    }
    let wsl = sysroot.join("System32").join("wsl.exe");
    if wsl.is_file() {
        out.push(profile("wsl", "WSL", &wsl, &[]));
    }
    out
}

#[cfg(not(windows))]
fn detect_shells_impl() -> Vec<ShellProfile> {
    let mut out = Vec::new();
    if let Some(sh) = std::env::var_os("SHELL").map(PathBuf::from).filter(|p| p.is_file()) {
        out.push(profile("shell", "Default shell", &sh, &[]));
    }
    for (id, name) in [("bash", "bash"), ("sh", "sh")] {
        if let Some(p) = process::which(id) {
            if !out.iter().any(|s| s.command == p.to_string_lossy()) {
                out.push(profile(id, name, &p, &[]));
            }
        }
    }
    out
}

/// Detects the shells that are actually installed (no assumptions about identical machines).
#[tauri::command]
pub async fn pty_detect_shells() -> Result<Vec<ShellProfile>, String> {
    blocking(|| Ok(detect_shells_impl())).await
}

#[cfg(test)]
mod utf8_tests {
    use super::utf8_startup_args;
    use std::path::Path;

    fn args(program: &str, a: &[&str]) -> Vec<String> {
        utf8_startup_args(Path::new(program), &a.iter().map(|x| x.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn cmd_gets_chcp_and_user_command_lines_are_left_alone() {
        assert_eq!(args("cmd.exe", &[]), vec!["/K", "chcp", "65001", ">nul"]);
        assert!(args("cmd.exe", &["/C", "dir"]).is_empty());
    }

    #[test]
    fn powershell_gets_one_space_free_command() {
        let a = args("pwsh.exe", &["-NoLogo"]);
        assert_eq!(a.len(), 3);
        assert!(!a[2].contains(' '));
        assert!(args("powershell.exe", &["-File", "x.ps1"]).is_empty());
        assert!(args("bash.exe", &["--login"]).is_empty());
    }
}
