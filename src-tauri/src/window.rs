//! Main window creation, readiness handshake, CLI open-path queue and window-state persistence.
//!
//! * The window is built from `tauri.conf.json` (`create: false`) so that the WebView2 user-data
//!   directory can point into the portable data folder.
//! * It stays hidden until the frontend calls `app_ready` (first meaningful paint). A watchdog shows
//!   it after 8 s anyway so a broken frontend can never leave an invisible process behind.
//! * Window geometry lives in `data/settings/native-window-state.json` (physical pixels), is
//!   restored BEFORE the window is shown, clamped to the monitors that exist now, and saved
//!   debounced (400 ms) after move/resize plus on close.

use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent, Wry};

use crate::paths::{to_frontend, AppPaths};
use crate::store::KeyValueStore;

pub const LABEL: &str = "main";
/// Payload: a single frontend-style path string (folder, .sln, .slnx, .csproj or file).
pub const OPEN_PATH_EVENT: &str = "app://open-path";

/// The window is transparent so the frontend can draw rounded corners (Windows 10 has none).
const CLEAR_BG: Color = Color(0, 0, 0, 0);
const SHOW_WATCHDOG: Duration = Duration::from_secs(8);
const SAVE_DEBOUNCE: Duration = Duration::from_millis(400);
const MIN_W: u32 = 960;
const MIN_H: u32 = 600;

// ------------------------------------------------------------------------------------------
// Startup flags (read from the persisted frontend settings before the webview exists)
// ------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug)]
pub struct StartupFlags {
    /// Setting `advanced.nativeFileDrop` (default on). When off, Tauri's drag-drop handler is
    /// disabled so in-app HTML5 drag & drop (tab reordering, Explorer moves) works on Windows.
    pub native_file_drop: bool,
    /// Setting `advanced.enableDevTools` (default off); always on in debug builds.
    pub devtools: bool,
}

pub fn read_flags(settings_dir: &Path) -> StartupFlags {
    let settings = KeyValueStore::peek(settings_dir, "settings");
    let values = settings.as_ref().and_then(|v| v.get("values"));
    let get = |k: &str| values.and_then(|v| v.get(k));
    StartupFlags {
        native_file_drop: get("advanced.nativeFileDrop").and_then(|v| v.as_bool()).unwrap_or(true),
        devtools: get("advanced.enableDevTools").and_then(|v| v.as_bool()).unwrap_or(false),
    }
}

// ------------------------------------------------------------------------------------------
// App state
// ------------------------------------------------------------------------------------------

pub struct AppState {
    pub ready: AtomicBool,
    pub shown: AtomicBool,
    pub start_maximized: AtomicBool,
    pub pending: Mutex<Vec<String>>,
    pub flags: StartupFlags,
}

impl AppState {
    pub fn new(flags: StartupFlags, startup_paths: Vec<String>) -> Self {
        AppState {
            ready: AtomicBool::new(false),
            shown: AtomicBool::new(false),
            start_maximized: AtomicBool::new(false),
            pending: Mutex::new(startup_paths),
            flags,
        }
    }
}

// ------------------------------------------------------------------------------------------
// CLI arguments
// ------------------------------------------------------------------------------------------

/// Positional arguments (flags starting with `-` are ignored), resolved against `cwd`, existing only.
pub fn paths_from_args(args: &[String], cwd: &str) -> Vec<String> {
    args.iter()
        .filter(|a| !a.is_empty() && !a.starts_with('-'))
        .filter_map(|a| {
            let p = PathBuf::from(a.trim_matches('"'));
            let abs = if p.is_absolute() { p } else { Path::new(cwd).join(p) };
            if abs.exists() {
                Some(to_frontend(&abs))
            } else {
                log::warn!("cli: ignoring non-existent path argument {a:?}");
                None
            }
        })
        .collect()
}

/// Queues the paths until the frontend is ready, then emits `app://open-path` (first path wins in
/// the frontend; extra paths are forwarded in order). Also brings the window to the front.
pub fn dispatch_open_paths(app: &AppHandle, paths: Vec<String>) {
    if let Some(state) = app.try_state::<Arc<AppState>>() {
        if state.ready.load(Ordering::Acquire) {
            for p in paths {
                let _ = app.emit(OPEN_PATH_EVENT, p);
            }
        } else if let Ok(mut q) = state.pending.lock() {
            q.extend(paths);
        }
    }
    focus_main(app);
}

pub fn focus_main(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let shown = app.try_state::<Arc<AppState>>().map(|s| s.shown.load(Ordering::Acquire)).unwrap_or(false);
    if !shown {
        return; // still starting; `app_ready` will show it
    }
    if win.is_minimized().unwrap_or(false) {
        let _ = win.unminimize();
    }
    let _ = win.show();
    let _ = win.set_focus();
}

// ------------------------------------------------------------------------------------------
// Geometry persistence
// ------------------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Copy, Default, Debug)]
struct SavedState {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}

pub struct StateTracker {
    tx: Mutex<mpsc::Sender<()>>,
    state: Arc<Mutex<SavedState>>,
    file: PathBuf,
}

fn write_state(file: &Path, st: &SavedState) {
    if st.width == 0 || st.height == 0 {
        return;
    }
    let Ok(text) = serde_json::to_string(st) else { return };
    let tmp = file.with_extension("json.tmp");
    if fs::write(&tmp, text).is_ok() && fs::rename(&tmp, file).is_err() {
        let _ = fs::remove_file(&tmp);
    }
}

fn snapshot(win: &WebviewWindow, st: &mut SavedState) {
    if win.is_minimized().unwrap_or(false) || win.is_fullscreen().unwrap_or(false) {
        return;
    }
    let maximized = win.is_maximized().unwrap_or(false);
    st.maximized = maximized;
    if !maximized {
        // Keep the last *normal* rectangle while maximized so Restore returns to it next launch.
        if let (Ok(p), Ok(s)) = (win.outer_position(), win.inner_size()) {
            st.x = p.x;
            st.y = p.y;
            st.width = s.width;
            st.height = s.height;
        }
    }
}

impl StateTracker {
    pub fn notify(&self) {
        if let Ok(tx) = self.tx.lock() {
            let _ = tx.send(());
        }
    }

    pub fn save_now(&self, win: &WebviewWindow) {
        if let Ok(mut st) = self.state.lock() {
            snapshot(win, &mut st);
            write_state(&self.file, &st);
        }
    }
}

fn rect_overlap(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> i64 {
    let w = (a.0 + a.2).min(b.0 + b.2) as i64 - a.0.max(b.0) as i64;
    let h = (a.1 + a.3).min(b.1 + b.3) as i64 - a.1.max(b.1) as i64;
    if w > 0 && h > 0 {
        w * h
    } else {
        0
    }
}

/// Applies `saved` to the (still hidden) window. Returns whether it should be maximized on show.
fn restore_geometry(win: &WebviewWindow, saved: &SavedState) -> bool {
    let scale = win.scale_factor().unwrap_or(1.0);
    let min_w = (MIN_W as f64 * scale) as u32;
    let min_h = (MIN_H as f64 * scale) as u32;
    let monitors = win.available_monitors().unwrap_or_default();
    if monitors.is_empty() || saved.width == 0 || saved.height == 0 {
        return saved.maximized;
    }
    let rect = (saved.x, saved.y, saved.width as i32, saved.height as i32);
    // Monitor that holds most of the window; none with a usable overlap => leave it centred.
    let best = monitors
        .iter()
        .map(|m| {
            let (p, s) = (m.position(), m.size());
            let mr = (p.x, p.y, s.width as i32, s.height as i32);
            (rect_overlap(rect, mr), mr)
        })
        .max_by_key(|(o, _)| *o);
    let Some((overlap, (mx, my, mw, mh))) = best else { return saved.maximized };
    let visible_enough = overlap >= 160 * 80;
    let w = saved.width.clamp(min_w, (mw as u32).max(min_w));
    let h = saved.height.clamp(min_h, (mh as u32).max(min_h));
    let _ = win.set_size(PhysicalSize::new(w, h));
    if visible_enough {
        let x = saved.x.clamp(mx, (mx + mw - w as i32).max(mx));
        let y = saved.y.clamp(my, (my + mh - h as i32).max(my));
        let _ = win.set_position(PhysicalPosition::new(x, y));
    } else {
        let _ = win.center();
    }
    saved.maximized
}

fn start_tracker(win: &WebviewWindow, file: PathBuf, initial: SavedState) -> Arc<StateTracker> {
    let (tx, rx) = mpsc::channel::<()>();
    let state = Arc::new(Mutex::new(initial));
    let tracker = Arc::new(StateTracker { tx: Mutex::new(tx), state: state.clone(), file: file.clone() });
    let win = win.clone();
    let spawned = std::thread::Builder::new().name("window-state".into()).spawn(move || {
        while rx.recv().is_ok() {
            // Debounce: wait until no event arrived for SAVE_DEBOUNCE.
            loop {
                match rx.recv_timeout(SAVE_DEBOUNCE) {
                    Ok(()) => continue,
                    Err(mpsc::RecvTimeoutError::Timeout) => break,
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                }
            }
            if let Ok(mut st) = state.lock() {
                snapshot(&win, &mut st);
                write_state(&file, &st);
            }
        }
    });
    if let Err(e) = spawned {
        log::warn!("window-state thread could not start: {e}");
    }
    tracker
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != LABEL {
        return;
    }
    let app = window.app_handle();
    // Child windows must not keep the process alive after the main window is gone.
    if matches!(event, WindowEvent::Destroyed) {
        for (label, child) in app.webview_windows() {
            if label != LABEL {
                let _ = child.destroy();
            }
        }
    }
    let Some(tracker) = app.try_state::<Arc<StateTracker>>() else { return };
    match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => tracker.notify(),
        WindowEvent::CloseRequested { .. } => {
            if let Some(win) = app.get_webview_window(LABEL) {
                tracker.save_now(&win);
            }
        }
        _ => {}
    }
}

// ------------------------------------------------------------------------------------------
// Child windows (Settings, floating tool windows)
// ------------------------------------------------------------------------------------------

/// Label prefix of a floating tool window (`about:blank#float-terminal` -> `float-terminal`).
fn float_name(url: &Url) -> Option<String> {
    let name = url.fragment()?;
    let ok = name.starts_with("float-") && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then(|| name.to_owned())
}

/// Serves the frontend's `window.open('about:blank')` (Settings) and `window.open('about:blank#float-<id>')`
/// (floating tool windows): a frameless, resizable, rounded window owned by the main one. Its content is rendered by the main webview (`ui/ChildWindow.tsx`).
fn open_child_window(app: &AppHandle, url: Url, features: NewWindowFeatures) -> NewWindowResponse<Wry> {
    static SERIAL: AtomicUsize = AtomicUsize::new(0);
    if url.scheme() != "about" || url.path() != "blank" {
        return NewWindowResponse::Allow;
    }
    let Some(main) = app.get_webview_window(LABEL) else { return NewWindowResponse::Deny };
    let float = float_name(&url);
    let serial = SERIAL.fetch_add(1, Ordering::Relaxed);
    let label = format!("{}-{serial}", float.as_deref().unwrap_or("settings"));
    let (title, size, min) = if float.is_some() {
        ("Kekenik Code", (820.0, 480.0), (360.0, 220.0))
    } else {
        ("Settings - Kekenik Code", (1040.0, 720.0), (760.0, 520.0))
    };
    let built = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url))
        .title(title)
        .inner_size(size.0, size.1)
        .min_inner_size(min.0, min.1)
        .center()
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .visible(false)
        .background_color(CLEAR_BG)
        .zoom_hotkeys_enabled(false)
        .window_features(features)
        .parent(&main)
        .and_then(|b| b.build());
    match built {
        Ok(window) => NewWindowResponse::Create { window },
        Err(e) => {
            log::warn!("child window could not be created: {e}");
            NewWindowResponse::Deny
        }
    }
}

// ------------------------------------------------------------------------------------------
// Creation / show
// ------------------------------------------------------------------------------------------

fn show_main(win: &WebviewWindow, state: &AppState) {
    if state.shown.swap(true, Ordering::AcqRel) {
        return;
    }
    if state.start_maximized.load(Ordering::Acquire) {
        let _ = win.maximize();
    }
    let _ = win.show();
    let _ = win.set_focus();
}

/// Builds the hidden main window. Must run inside `setup`.
pub fn create_main_window(app: &tauri::App, paths: &AppPaths, state: Arc<AppState>) -> Result<(), Box<dyn Error>> {
    let flags = state.flags;
    let cfg = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == LABEL)
        .ok_or("tauri.conf.json has no window with label \"main\"")?
        .clone();

    let mut builder = WebviewWindowBuilder::from_config(app.handle(), &cfg)?
        .data_directory(paths.webview_dir.clone())
        // An opaque background would fill the rounded corners.
        .background_color(CLEAR_BG)
        .devtools(cfg!(debug_assertions) || flags.devtools)
        .zoom_hotkeys_enabled(false);
    let handle = app.handle().clone();
    builder = builder.on_new_window(move |url, features| open_child_window(&handle, url, features));
    if !flags.native_file_drop {
        builder = builder.disable_drag_drop_handler();
    }
    let win = builder.build()?;

    let file = paths.settings_dir.join("native-window-state.json");
    let saved: SavedState = fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    if restore_geometry(&win, &saved) {
        state.start_maximized.store(true, Ordering::Release);
    }
    let tracker = start_tracker(&win, file, saved);
    app.manage(tracker);

    // Watchdog: never leave the process running with an invisible window.
    let watch_win = win.clone();
    let watch_state = state.clone();
    let _ = std::thread::Builder::new().name("show-watchdog".into()).spawn(move || {
        std::thread::sleep(SHOW_WATCHDOG);
        if !watch_state.shown.load(Ordering::Acquire) {
            log::warn!("frontend did not signal readiness within {SHOW_WATCHDOG:?}; showing the window anyway");
            show_main(&watch_win, &watch_state);
        }
    });
    Ok(())
}

// ------------------------------------------------------------------------------------------
// Commands
// ------------------------------------------------------------------------------------------

/// Frontend handshake: call once the first meaningful paint happened AND the `app://open-path`
/// listener is registered. Shows the window and flushes queued CLI paths.
#[tauri::command]
pub fn app_ready(app: AppHandle, state: State<'_, Arc<AppState>>) -> Result<(), String> {
    state.ready.store(true, Ordering::Release);
    if let Some(win) = app.get_webview_window(LABEL) {
        show_main(&win, &state);
    }
    let pending: Vec<String> = state.pending.lock().map(|mut q| std::mem::take(&mut *q)).unwrap_or_default();
    for p in pending {
        let _ = app.emit(OPEN_PATH_EVENT, p);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlap_math() {
        assert_eq!(rect_overlap((0, 0, 10, 10), (5, 5, 10, 10)), 25);
        assert_eq!(rect_overlap((0, 0, 10, 10), (20, 0, 10, 10)), 0);
    }

    #[test]
    fn only_float_fragments_name_a_tool_window() {
        let name = |u: &str| float_name(&Url::parse(u).unwrap());
        assert_eq!(name("about:blank#float-git-log").as_deref(), Some("float-git-log"));
        assert_eq!(name("about:blank"), None);
        assert_eq!(name("about:blank#main"), None);
    }

    #[test]
    fn flags_default_to_native_drop() {
        let dir = std::env::temp_dir().join("kk-flags-test-nonexistent");
        let f = read_flags(&dir);
        assert!(f.native_file_drop && !f.devtools);
    }
}
