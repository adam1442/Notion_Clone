//! Native language-server host (contract: `LanguageServerHost` / `LspTransport`).
//!
//! * One session = one child process speaking JSON-RPC over stdio with `Content-Length` framing
//!   (see `lsp_frame.rs`: incremental parser, arbitrary read boundaries, bounded buffers).
//! * **Server -> app**: the stdout reader task feeds the frame parser and emits ONE `lsp://message`
//!   event per read, carrying every message completed by that read (`{id, messages: string[]}`), so a
//!   burst of diagnostics costs one IPC round trip. Invalid frames become `lsp://error`, they never
//!   kill the session. stderr goes through the shared byte coalescer (`lsp://stderr`).
//! * **App -> server**: `lsp_send` frames one message and writes it under a per-session async mutex.
//!   The TypeScript client keeps one write in flight, so request order is preserved.
//! * **Cancellation**: `lsp_cancel` sends the standard `$/cancelRequest` notification.
//! * **Shutdown**: `lsp_shutdown` performs the polite `shutdown` -> `exit` handshake (skipped when the
//!   client already sent `exit`), waits for the process, then kills its tree. `lsp_dispose` forgets
//!   the session and kills whatever is left. Pids are assigned to the Job Object and tracked in
//!   `ProcessRegistry` (`lsp:<id>`), so nothing survives the application.
//! * Crash recovery (back-off and restart) is the frontend `LanguageServerManager`'s job: the host
//!   reports `lsp://exit {id, code}` and a new session is a new `lsp_start`.
//!
//! Events: `lsp://message`, `lsp://stderr` (bytes), `lsp://error {id, message}`, `lsp://exit {id, code}`.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::ChildStdin;
use tokio::sync::{oneshot, Mutex as AsyncMutex};

use crate::events::{self, ByteStream, StreamConfig};
use crate::job;
use crate::lsp_frame::{self, FrameParser};
use crate::process::{self, ProcessRegistry, SpawnOptions};
use crate::util::{blocking, new_id, validate_id};

pub const MESSAGE_EVENT: &str = "lsp://message";
pub const STDERR_EVENT: &str = "lsp://stderr";
pub const ERROR_EVENT: &str = "lsp://error";
pub const EXIT_EVENT: &str = "lsp://exit";
const MAX_SESSIONS: usize = 4;
const READER_GRACE: Duration = Duration::from_secs(2);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LspLaunch {
    pub server_id: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub cwd: String,
    #[serde(default)]
    pub env: HashMap<String, String>,
}

#[derive(Serialize)]
pub struct LspStarted {
    id: String,
    pid: u32,
}

#[derive(Serialize, Clone)]
struct MessagesPayload {
    id: String,
    messages: Vec<String>,
}

#[derive(Serialize, Clone)]
struct ErrorPayload {
    id: String,
    message: String,
}

#[derive(Serialize, Clone)]
struct ExitPayload {
    id: String,
    code: Option<i32>,
}

struct Session {
    pid: u32,
    stdin: AsyncMutex<Option<ChildStdin>>,
    stderr: Mutex<Option<ByteStream>>,
    disposed: AtomicBool,
    exited: AtomicBool,
    exit_sent: AtomicBool,
    next_req: AtomicU64,
    /// (request id, completion) of the host-owned `shutdown` request.
    shutdown_waiter: Mutex<Option<(String, oneshot::Sender<()>)>>,
}

#[derive(Default)]
pub struct LspRegistry {
    map: Mutex<HashMap<String, Arc<Session>>>,
}

impl LspRegistry {
    fn get(&self, id: &str) -> Option<Arc<Session>> {
        lock(&self.map).get(id).cloned()
    }

    fn remove(&self, id: &str) -> Option<Arc<Session>> {
        lock(&self.map).remove(id)
    }

    /// Synchronous shutdown path (`RunEvent::Exit`).
    pub fn shutdown_blocking(&self) {
        let all: Vec<Arc<Session>> = lock(&self.map).drain().map(|(_, s)| s).collect();
        for s in all {
            s.silence();
            process::kill_tree_blocking(s.pid, true);
        }
    }
}

impl Session {
    fn silence(&self) {
        self.disposed.store(true, Ordering::Release);
        if let Some(s) = lock(&self.stderr).take() {
            s.cancel();
        }
    }

    async fn write(&self, body: &[u8]) -> Result<(), String> {
        let frame = lsp_frame::encode(body);
        let mut g = self.stdin.lock().await;
        let stdin = g.as_mut().ok_or_else(|| "EPIPE: the language server's stdin is closed".to_string())?;
        stdin.write_all(&frame).await.map_err(|e| format!("EPIPE: cannot write to the language server: {e}"))?;
        stdin.flush().await.map_err(|e| format!("EPIPE: cannot write to the language server: {e}"))
    }

    /// Consumes the response to the host-owned shutdown request. Returns true when `text` was it.
    fn take_shutdown_response(&self, text: &str) -> bool {
        let mut w = lock(&self.shutdown_waiter);
        let Some((rid, _)) = w.as_ref() else { return false };
        if !text.contains(rid.as_str()) {
            return false;
        }
        let Ok(v) = serde_json::from_str::<serde_json::Value>(text) else { return false };
        if v.get("id").and_then(|x| x.as_str()) == Some(rid.as_str()) && v.get("method").is_none() {
            if let Some((_, tx)) = w.take() {
                let _ = tx.send(());
            }
            return true;
        }
        false
    }

    async fn wait_exit(&self, grace: Duration) -> bool {
        let deadline = tokio::time::Instant::now() + grace;
        while !self.exited.load(Ordering::Acquire) {
            if tokio::time::Instant::now() >= deadline {
                return false;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        true
    }
}

#[tauri::command]
pub async fn lsp_start(
    app: AppHandle,
    registry: State<'_, Arc<LspRegistry>>,
    procs: State<'_, Arc<ProcessRegistry>>,
    id: Option<String>,
    launch: LspLaunch,
) -> Result<LspStarted, String> {
    let reg = registry.inner().clone();
    let procs = procs.inner().clone();
    let id = match id {
        Some(i) => {
            validate_id("lsp_start", &i)?;
            i
        }
        None => new_id("l"),
    };
    if lock(&reg.map).contains_key(&id) {
        return Err(format!("EEXIST: lsp_start: session id {id} is already in use"));
    }
    if lock(&reg.map).len() >= MAX_SESSIONS {
        return Err(format!("EBUSY: lsp_start: at most {MAX_SESSIONS} language servers can run at once"));
    }
    let spawn_opts = SpawnOptions {
        command: launch.command.clone(),
        args: launch.args.clone(),
        cwd: Some(launch.cwd.clone()).filter(|c| !c.trim().is_empty()),
        env: launch.env.clone(),
        kill_tree_on_exit: true,
        timeout_ms: None,
    };
    let mut child = process::build_command("lsp_start", &spawn_opts, true)?
        .spawn()
        .map_err(|e| format!("lsp_start {}: {e}", launch.command))?;
    let pid = child.id().ok_or_else(|| format!("lsp_start {}: the process exited immediately", launch.command))?;
    if let Err(e) = job::assign_pid(pid) {
        log::warn!("lsp_start {}: {e}", launch.command);
    }
    procs.track(format!("lsp:{id}"), pid);

    let (err_stream, err_flushed) = events::byte_stream(&app, STDERR_EVENT, id.clone(), StreamConfig::default());
    let session = Arc::new(Session {
        pid,
        stdin: AsyncMutex::new(child.stdin.take()),
        stderr: Mutex::new(Some(err_stream.clone())),
        disposed: AtomicBool::new(false),
        exited: AtomicBool::new(false),
        exit_sent: AtomicBool::new(false),
        next_req: AtomicU64::new(1),
        shutdown_waiter: Mutex::new(None),
    });
    lock(&reg.map).insert(id.clone(), session.clone());
    log::info!("lsp_start {} ({}) pid {pid}", launch.server_id, launch.command);

    // stderr -> coalesced bytes
    let stderr = child.stderr.take();
    let mut err_task = tauri::async_runtime::spawn(async move {
        match stderr {
            Some(r) => events::pump(r, err_stream).await,
            None => drop(err_stream),
        }
    });

    // stdout -> frame parser -> one event per read
    let stdout = child.stdout.take();
    let (r_app, r_id, r_session) = (app.clone(), id.clone(), session.clone());
    let mut out_task = tauri::async_runtime::spawn(async move {
        let Some(mut stdout) = stdout else { return };
        let mut parser = FrameParser::new(lsp_frame::DEFAULT_MAX_BODY);
        let mut buf = vec![0u8; 64 * 1024];
        loop {
            let n = match stdout.read(&mut buf).await {
                Ok(0) => break,
                Ok(n) => n,
                Err(e) => {
                    if !r_session.disposed.load(Ordering::Acquire) {
                        events::emit_json(&r_app, ERROR_EVENT, &ErrorPayload { id: r_id.clone(), message: format!("reading the language server output failed: {e}") });
                    }
                    break;
                }
            };
            if r_session.disposed.load(Ordering::Acquire) {
                break;
            }
            parser.push(&buf[..n]);
            let mut messages: Vec<String> = Vec::new();
            while let Some(item) = parser.next_frame() {
                match item {
                    Ok(body) => {
                        let text = match String::from_utf8(body) {
                            Ok(t) => t,
                            Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
                        };
                        if !r_session.take_shutdown_response(&text) {
                            messages.push(text);
                        }
                    }
                    Err(e) => events::emit_json(&r_app, ERROR_EVENT, &ErrorPayload { id: r_id.clone(), message: e.to_string() }),
                }
            }
            if !messages.is_empty() {
                events::emit_json(&r_app, MESSAGE_EVENT, &MessagesPayload { id: r_id.clone(), messages });
            }
        }
    });

    // exit watcher
    let (w_app, w_id, w_session, w_reg) = (app.clone(), id.clone(), session.clone(), reg.clone());
    tauri::async_runtime::spawn(async move {
        let code = child.wait().await.ok().and_then(|s| s.code());
        w_session.exited.store(true, Ordering::Release);
        w_session.stdin.lock().await.take();
        // A grandchild may keep the pipes open: bounded wait, then cut the readers off.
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
        drop(lock(&w_session.stderr).take()); // lets the stderr coalescer finish
        let _ = err_flushed.await;
        w_reg.remove(&w_id);
        procs.untrack(&format!("lsp:{w_id}"));
        if !w_session.disposed.load(Ordering::Acquire) {
            events::emit_json(&w_app, EXIT_EVENT, &ExitPayload { id: w_id, code });
        }
    });

    Ok(LspStarted { id, pid })
}

/// `message` is one complete JSON-RPC message; framing is added here.
#[tauri::command]
pub async fn lsp_send(registry: State<'_, Arc<LspRegistry>>, id: String, message: String) -> Result<(), String> {
    let s = registry.get(&id).ok_or_else(|| format!("ENOENT: lsp_send {id}: no such language-server session"))?;
    if message.len() > lsp_frame::DEFAULT_MAX_BODY {
        return Err(format!("EINVAL: lsp_send {id}: message larger than {} MB", lsp_frame::DEFAULT_MAX_BODY / 1024 / 1024));
    }
    if message.len() < 512 && message.contains("\"exit\"") && message.contains("\"method\"") {
        s.exit_sent.store(true, Ordering::Release);
    }
    s.write(message.as_bytes()).await
}

/// Sends `$/cancelRequest` for `request_id` (a JSON number or string).
#[tauri::command]
pub async fn lsp_cancel(registry: State<'_, Arc<LspRegistry>>, id: String, request_id: serde_json::Value) -> Result<(), String> {
    if !(request_id.is_number() || request_id.is_string()) {
        return Err("EINVAL: lsp_cancel: requestId must be a number or a string".to_string());
    }
    let Some(s) = registry.get(&id) else { return Ok(()) }; // nothing left to cancel
    let body = serde_json::json!({ "jsonrpc": "2.0", "method": "$/cancelRequest", "params": { "id": request_id } }).to_string();
    s.write(body.as_bytes()).await
}

/// `shutdown` request -> `exit` notification -> wait -> kill the tree. Safe to call twice.
#[tauri::command]
pub async fn lsp_shutdown(registry: State<'_, Arc<LspRegistry>>, id: String, grace_ms: Option<u64>) -> Result<(), String> {
    let Some(s) = registry.get(&id) else { return Ok(()) };
    let grace = Duration::from_millis(grace_ms.unwrap_or(3000).clamp(100, 15_000));
    if !s.exited.load(Ordering::Acquire) && !s.exit_sent.load(Ordering::Acquire) {
        let rid = format!("kk-shutdown-{}", s.next_req.fetch_add(1, Ordering::Relaxed));
        let (tx, rx) = oneshot::channel();
        *lock(&s.shutdown_waiter) = Some((rid.clone(), tx));
        let req = serde_json::json!({ "jsonrpc": "2.0", "id": rid, "method": "shutdown" }).to_string();
        if tokio::time::timeout(grace, s.write(req.as_bytes())).await.is_ok_and(|r| r.is_ok()) {
            let _ = tokio::time::timeout(grace, rx).await;
        }
        lock(&s.shutdown_waiter).take();
        let exit = serde_json::json!({ "jsonrpc": "2.0", "method": "exit" }).to_string();
        let _ = tokio::time::timeout(Duration::from_secs(1), s.write(exit.as_bytes())).await;
        s.exit_sent.store(true, Ordering::Release);
    }
    if !s.wait_exit(grace).await {
        log::warn!("lsp_shutdown {id}: the server did not exit within {grace:?}, killing its process tree");
        let pid = s.pid;
        blocking(move || {
            process::kill_tree_blocking(pid, true);
            Ok(())
        })
        .await?;
        s.wait_exit(Duration::from_secs(2)).await;
    }
    Ok(())
}

/// Forgets the session (no more events) and kills the process tree if it is still alive.
#[tauri::command]
pub async fn lsp_dispose(registry: State<'_, Arc<LspRegistry>>, procs: State<'_, Arc<ProcessRegistry>>, id: String) -> Result<(), String> {
    let Some(s) = registry.remove(&id) else { return Ok(()) };
    procs.untrack(&format!("lsp:{id}"));
    s.silence();
    s.stdin.lock().await.take();
    if !s.exited.load(Ordering::Acquire) {
        let pid = s.pid;
        blocking(move || {
            process::kill_tree_blocking(pid, true);
            Ok(())
        })
        .await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn lsp_dispose_all(registry: State<'_, Arc<LspRegistry>>, procs: State<'_, Arc<ProcessRegistry>>) -> Result<(), String> {
    let all: Vec<(String, Arc<Session>)> = lock(&registry.map).drain().collect();
    for (id, _) in &all {
        procs.untrack(&format!("lsp:{id}"));
    }
    blocking(move || {
        for (_, s) in all {
            s.silence();
            process::kill_tree_blocking(s.pid, true);
        }
        Ok(())
    })
    .await
}
