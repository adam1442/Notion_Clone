//! Shared streaming-event infrastructure (reused by process output now, and by PTY output and
//! language-server notifications in AGENT 09B).
//!
//! ```ignore
//! // Byte streams (process stdout, PTY data, LSP stderr ...):
//! let (stream, flushed) = events::byte_stream(&app, "pty://data", id.clone(), StreamConfig::default());
//! events::pump(reader, stream).await;   // reads 16 KB chunks, ends at EOF, drops the stream
//! let _ = flushed.await;                // coalescer has emitted everything -> now emit "exit"
//!
//! // Discrete messages (LSP JSON-RPC): events::emit_json(&app, "lsp://message", &payload);
//! ```
//!
//! Guarantees
//! * Chunks are coalesced for `StreamConfig::flush` (default 24 ms) and sliced to at most
//!   `max_event_bytes` (default 64 KB raw, base64 on the wire) per event.
//! * Memory is bounded: the queue holds at most 32 chunks; a full queue back-pressures the producer
//!   (for pipes that means the child blocks on write instead of us buffering without limit).
//! * Every stream has an independent resource `id`; `ByteStream::cancel()` discards pending data
//!   and makes all further `send`s fail immediately.
//! * No event is emitted for an empty buffer.
//!
//! Wire payload: `{ id: string, data: base64 }` (see `BytesPayload`).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::sync::{mpsc, Notify};
use tokio::time::{sleep_until, Instant};

pub const DEFAULT_FLUSH: Duration = Duration::from_millis(24);
pub const MAX_EVENT_BYTES: usize = 64 * 1024;
const QUEUE_DEPTH: usize = 32;
const READ_CHUNK: usize = 16 * 1024;

#[derive(Serialize, Clone)]
pub struct BytesPayload {
    pub id: String,
    pub data: String,
}

#[derive(Clone, Copy)]
pub struct StreamConfig {
    pub flush: Duration,
    pub max_event_bytes: usize,
}

impl Default for StreamConfig {
    fn default() -> Self {
        StreamConfig { flush: DEFAULT_FLUSH, max_event_bytes: MAX_EVENT_BYTES }
    }
}

struct Ctl {
    cancelled: AtomicBool,
    notify: Notify,
}

/// Producer side of a coalescing byte stream. Cheap to clone; the stream ends (after flushing)
/// when the last clone is dropped.
#[derive(Clone)]
pub struct ByteStream {
    tx: mpsc::Sender<Vec<u8>>,
    ctl: Arc<Ctl>,
}

impl ByteStream {
    /// Queues a chunk. Returns `false` when the stream is cancelled/closed (stop producing).
    pub async fn send(&self, chunk: Vec<u8>) -> bool {
        if chunk.is_empty() {
            return true;
        }
        if self.ctl.cancelled.load(Ordering::Acquire) {
            return false;
        }
        self.tx.send(chunk).await.is_ok()
    }

    /// Discards pending output and stops the stream.
    pub fn cancel(&self) {
        self.ctl.cancelled.store(true, Ordering::Release);
        self.ctl.notify.notify_one();
    }

    pub fn is_cancelled(&self) -> bool {
        self.ctl.cancelled.load(Ordering::Acquire)
    }
}

fn emit_bytes(app: &AppHandle, event: &str, id: &str, buf: &mut Vec<u8>, max: usize) {
    for part in buf.chunks(max.max(1)) {
        let payload = BytesPayload { id: id.to_string(), data: STANDARD.encode(part) };
        if let Err(e) = app.emit(event, payload) {
            log::debug!("emit {event} failed: {e}");
        }
    }
    buf.clear();
}

/// Starts the coalescer task. The returned handle completes after the final flush, i.e. once every
/// `ByteStream` clone is dropped (or the stream is cancelled).
pub fn byte_stream(
    app: &AppHandle,
    event: impl Into<String>,
    id: impl Into<String>,
    cfg: StreamConfig,
) -> (ByteStream, tauri::async_runtime::JoinHandle<()>) {
    let (tx, mut rx) = mpsc::channel::<Vec<u8>>(QUEUE_DEPTH);
    let ctl = Arc::new(Ctl { cancelled: AtomicBool::new(false), notify: Notify::new() });
    let task_ctl = ctl.clone();
    let app = app.clone();
    let event: String = event.into();
    let id: String = id.into();

    let handle = tauri::async_runtime::spawn(async move {
        let mut buf: Vec<u8> = Vec::with_capacity(cfg.max_event_bytes);
        'outer: loop {
            if task_ctl.cancelled.load(Ordering::Acquire) {
                break;
            }
            let first = tokio::select! {
                _ = task_ctl.notify.notified() => break 'outer,
                m = rx.recv() => m,
            };
            let Some(first) = first else { break };
            buf.extend_from_slice(&first);
            let deadline = Instant::now() + cfg.flush;
            let mut closed = false;
            while buf.len() < cfg.max_event_bytes {
                tokio::select! {
                    _ = task_ctl.notify.notified() => break 'outer,
                    _ = sleep_until(deadline) => break,
                    m = rx.recv() => match m {
                        Some(c) => buf.extend_from_slice(&c),
                        None => { closed = true; break }
                    },
                }
            }
            emit_bytes(&app, &event, &id, &mut buf, cfg.max_event_bytes);
            if closed {
                break;
            }
        }
        // Cancelled: pending data is intentionally dropped. Closed: buffer was flushed above.
    });

    (ByteStream { tx, ctl }, handle)
}

/// Reads `reader` until EOF in 16 KB chunks and forwards everything to `stream`.
/// Consumes the stream so it closes (and flushes) automatically at EOF.
pub async fn pump<R: AsyncRead + Unpin>(mut reader: R, stream: ByteStream) {
    let mut buf = vec![0u8; READ_CHUNK];
    loop {
        match reader.read(&mut buf).await {
            Ok(0) => break,
            Ok(n) => {
                if !stream.send(buf[..n].to_vec()).await {
                    break;
                }
            }
            Err(e) => {
                log::debug!("stream read ended: {e}");
                break;
            }
        }
    }
}

/// Emits one discrete event (LSP messages, process exit, fs changes ...).
pub fn emit_json<T: Serialize + Clone>(app: &AppHandle, event: &str, payload: &T) {
    if let Err(e) = app.emit(event, payload.clone()) {
        log::debug!("emit {event} failed: {e}");
    }
}
