//! Tauri glue for the native search engine (`search_core.rs`; contract: `SearchService`).
//!
//! `search_start(id, request)` validates and compiles the request synchronously (an invalid regex
//! rejects immediately), then runs the walk on ONE blocking worker and streams results:
//!
//! * `search://batch {id, matches: [{path,line,column,length,preview}]}` (text mode)
//! * `search://files {id, files: [path]}` (file-listing mode)
//! * `search://done  {id, status: done|capped|cancelled|error, filesScanned, matches, errors, elapsedMs, error?}`
//!
//! Exactly one `done` event is emitted per accepted search (also when cancelled), unless the search
//! was disposed. `search_cancel` flips an atomic flag that the walker polls per entry / 256 lines.
//! At most `MAX_ACTIVE` searches are registered; only min(4, cores-1) of them walk at the same time (the rest wait in a
//! cancellation-aware gate); each holds one file in memory at a time.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::events;
use crate::paths::{to_frontend, to_native};
use crate::search_core::{self as core, Event, GlobList, LineMatcher, Mode, Plan, Status};
use crate::util::validate_id;

/// Searches that may be registered (running + waiting for a worker slot).
const MAX_ACTIVE: usize = 8;

/// Worker slots: min(4, cores - 1), at least 1, so the UI thread and the language server keep a core on weak machines.
fn worker_limit() -> usize {
    std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2).saturating_sub(1).clamp(1, 4)
}

/// Counting gate with cancellation-aware waiting (backpressure: extra searches queue instead of competing).
struct Gate {
    used: Mutex<usize>,
    cv: Condvar,
    limit: usize,
}

impl Default for Gate {
    fn default() -> Self {
        Gate { used: Mutex::new(0), cv: Condvar::new(), limit: worker_limit() }
    }
}

struct Permit<'a>(Option<&'a Gate>);

impl Gate {
    /// Blocks until a slot is free. Returns a permit that holds nothing when the search was cancelled while waiting
    /// (the walk then ends immediately and reports `cancelled`).
    fn acquire(&self, cancel: &AtomicBool) -> Permit<'_> {
        let mut used = lock(&self.used);
        loop {
            if cancel.load(Ordering::Acquire) {
                return Permit(None);
            }
            if *used < self.limit {
                *used += 1;
                return Permit(Some(self));
            }
            used = match self.cv.wait_timeout(used, Duration::from_millis(40)) {
                Ok((g, _)) => g,
                Err(p) => p.into_inner().0,
            };
        }
    }
}

impl Drop for Permit<'_> {
    fn drop(&mut self) {
        if let Some(g) = self.0 {
            *lock(&g.used) -= 1;
            g.cv.notify_one();
        }
    }
}
const DEFAULT_MAX_RESULTS: usize = 20_000;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn yes() -> bool {
    true
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    /// "text" | "files"
    pub mode: String,
    pub root: String,
    #[serde(default)]
    pub pattern: String,
    #[serde(default)]
    pub is_regex: bool,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default)]
    pub whole_word: bool,
    pub include: Option<Vec<String>>,
    pub exclude: Option<Vec<String>>,
    #[serde(default = "yes")]
    pub respect_gitignore: bool,
    pub max_results: Option<usize>,
    pub max_file_size: Option<u64>,
}

#[derive(Serialize, Clone)]
struct MatchDto {
    path: String,
    line: u32,
    column: u32,
    length: u32,
    preview: String,
}

#[derive(Serialize, Clone)]
struct BatchPayload {
    id: String,
    matches: Vec<MatchDto>,
}

#[derive(Serialize, Clone)]
struct FilesPayload {
    id: String,
    files: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DonePayload {
    id: String,
    status: &'static str,
    files_scanned: usize,
    matches: usize,
    errors: usize,
    elapsed_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Default)]
pub struct SearchRegistry {
    jobs: Mutex<HashMap<String, Arc<AtomicBool>>>,
    gate: Gate,
}

impl SearchRegistry {
    fn cancel(&self, id: &str) {
        if let Some(f) = lock(&self.jobs).get(id) {
            f.store(true, Ordering::Release);
        }
    }

    pub fn cancel_all(&self) {
        for f in lock(&self.jobs).values() {
            f.store(true, Ordering::Release);
        }
    }
}

fn front(p: &Path) -> String {
    to_frontend(p)
}

fn build_plan(r: &SearchRequest) -> Result<Plan, String> {
    let root = to_native(&r.root)?;
    if !root.is_dir() {
        return Err(format!("ENOENT: search: {} is not a directory", r.root));
    }
    let mode = match r.mode.as_str() {
        "text" => Mode::Text,
        "files" => Mode::Files,
        other => return Err(format!("EINVAL: search: unknown mode {other:?}")),
    };
    let matcher = if mode == Mode::Text { Some(LineMatcher::new(&r.pattern, r.is_regex, r.case_sensitive, r.whole_word)?) } else { None };
    Ok(Plan {
        root,
        mode,
        matcher,
        include: GlobList::compile(r.include.as_deref().unwrap_or(&[]))?,
        exclude: GlobList::compile(r.exclude.as_deref().unwrap_or(&[]))?,
        respect_gitignore: r.respect_gitignore,
        max_results: if mode == Mode::Text { r.max_results.unwrap_or(DEFAULT_MAX_RESULTS).max(1) } else { usize::MAX },
        max_file_size: r.max_file_size.unwrap_or(core::DEFAULT_MAX_FILE_SIZE),
        to_front: front,
    })
}

#[tauri::command]
pub async fn search_start(app: AppHandle, registry: State<'_, Arc<SearchRegistry>>, id: String, request: SearchRequest) -> Result<(), String> {
    validate_id("search_start", &id)?;
    let plan = build_plan(&request)?;
    let reg = registry.inner().clone();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut jobs = lock(&reg.jobs);
        if jobs.contains_key(&id) {
            return Err(format!("EEXIST: search_start: search id {id} is already running"));
        }
        if jobs.len() >= MAX_ACTIVE {
            return Err(format!("EBUSY: search_start: {MAX_ACTIVE} searches are already running"));
        }
        jobs.insert(id.clone(), cancel.clone());
    }
    // The handle is intentionally dropped: completion is reported through `search://done`.
    drop(tauri::async_runtime::spawn_blocking(move || {
        let permit = reg.gate.acquire(&cancel);
        let started = Instant::now();
        let summary = core::run(&plan, &cancel, |ev| match ev {
            Event::Matches(v) => {
                let matches = v.into_iter().map(|m| MatchDto { path: m.path, line: m.line, column: m.column, length: m.length, preview: m.preview }).collect();
                events::emit_json(&app, "search://batch", &BatchPayload { id: id.clone(), matches });
            }
            Event::Files(files) => events::emit_json(&app, "search://files", &FilesPayload { id: id.clone(), files }),
        });
        drop(permit);
        let disposed = !lock(&reg.jobs).contains_key(&id);
        lock(&reg.jobs).remove(&id);
        if !disposed {
            let status = match summary.status {
                Status::Done => "done",
                Status::Capped => "capped",
                Status::Cancelled => "cancelled",
            };
            events::emit_json(
                &app,
                "search://done",
                &DonePayload {
                    id,
                    status,
                    files_scanned: summary.files_scanned,
                    matches: summary.matches,
                    errors: summary.errors,
                    elapsed_ms: started.elapsed().as_millis() as u64,
                    error: None,
                },
            );
        }
    }));
    Ok(())
}

/// Requests cancellation; the search still emits its final `search://done {status: "cancelled"}`.
#[tauri::command]
pub async fn search_cancel(registry: State<'_, Arc<SearchRegistry>>, id: String) -> Result<(), String> {
    registry.cancel(&id);
    Ok(())
}

/// Cancels and forgets the search: no `done` event follows.
#[tauri::command]
pub async fn search_dispose(registry: State<'_, Arc<SearchRegistry>>, id: String) -> Result<(), String> {
    registry.cancel(&id);
    lock(&registry.jobs).remove(&id);
    Ok(())
}

#[tauri::command]
pub async fn search_dispose_all(registry: State<'_, Arc<SearchRegistry>>) -> Result<(), String> {
    registry.cancel_all();
    lock(&registry.jobs).clear();
    Ok(())
}

#[cfg(test)]
mod gate_tests {
    use super::*;

    fn gate(limit: usize) -> Arc<Gate> {
        Arc::new(Gate { used: Mutex::new(0), cv: Condvar::new(), limit })
    }

    #[test]
    fn waiting_search_is_released_by_cancel() {
        let g = gate(1);
        let free = AtomicBool::new(false);
        let held = g.acquire(&free);
        let cancel = Arc::new(AtomicBool::new(false));
        let (g2, c2) = (g.clone(), cancel.clone());
        let h = std::thread::spawn(move || g2.acquire(&c2).0.is_some());
        std::thread::sleep(Duration::from_millis(120));
        cancel.store(true, Ordering::Release);
        assert!(!h.join().unwrap());
        drop(held);
        assert_eq!(*lock(&g.used), 0);
    }

    #[test]
    fn slot_is_reused_after_release() {
        let g = gate(1);
        let free = AtomicBool::new(false);
        let p1 = g.acquire(&free);
        let g2 = g.clone();
        let h = std::thread::spawn(move || g2.acquire(&AtomicBool::new(false)).0.is_some());
        std::thread::sleep(Duration::from_millis(80));
        drop(p1);
        assert!(h.join().unwrap());
    }

    #[test]
    fn worker_limit_is_between_1_and_4() {
        assert!((1..=4).contains(&worker_limit()));
    }
}
