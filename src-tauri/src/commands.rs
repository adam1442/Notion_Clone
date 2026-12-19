//! Central command registry and managed-state setup.
//!
//! AGENT 09B: add your modules in `lib.rs` (`mod pty; mod lsp; mod search;`), construct their state in
//! `init_state` and append the commands to `handler()` at the marked extension points. Nothing else
//! in the foundation needs to change. All commands use `Result<T, String>`; disk/network work must
//! be `async` + `util::blocking` (sync commands run on the UI thread).

use std::sync::Arc;

use tauri::Manager;

use crate::fs::WatchRegistry;
use crate::paths::AppPaths;
use crate::process::ProcessRegistry;
use crate::store::KeyValueStore;
use crate::system::SystemMonitor;
use crate::window::{AppState, StartupFlags};

/// Registers every piece of managed state (`State<'_, Arc<T>>` in commands).
pub fn init_state(app: &tauri::App, paths: Arc<AppPaths>, flags: StartupFlags, startup_paths: Vec<String>) -> Arc<AppState> {
    let app_state = Arc::new(AppState::new(flags, startup_paths));
    app.manage(paths.clone());
    app.manage(app_state.clone());
    app.manage(Arc::new(KeyValueStore::new(paths.settings_dir.clone())));
    app.manage(Arc::new(ProcessRegistry::default()));
    app.manage(Arc::new(WatchRegistry::default()));
    app.manage(Arc::new(SystemMonitor::new()));
    // 09B: native terminal, language-server host + provisioning, search (pids are also tracked in ProcessRegistry)
    app.manage(Arc::new(crate::pty::PtyRegistry::default()));
    app.manage(Arc::new(crate::lsp::LspRegistry::default()));
    app.manage(Arc::new(crate::lsp_install::Provisioner::default()));
    app.manage(Arc::new(crate::search::SearchRegistry::default()));
    app_state
}

/// The one and only invoke handler. Frontend argument names are camelCase versions of the Rust
/// parameter names (`to_trash` <-> `toTrash`).
pub fn handler() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        // app / window
        crate::window::app_ready,
        crate::window::window_set_background,
        // filesystem
        crate::fs::fs_read_bytes,
        crate::fs::fs_write_bytes,
        crate::fs::fs_stat,
        crate::fs::fs_read_dir,
        crate::fs::fs_mkdir,
        crate::fs::fs_remove,
        crate::fs::fs_rename,
        crate::fs::fs_copy,
        crate::fs::fs_watch,
        crate::fs::fs_unwatch,
        crate::fs::fs_dispose,
        // process
        crate::process::process_spawn,
        crate::process::process_write_stdin,
        crate::process::process_kill,
        crate::process::process_run,
        crate::process::process_which,
        crate::process::process_dispose,
        crate::process::process_dispose_all,
        // key-value store
        crate::store::store_get,
        crate::store::store_set,
        crate::store::store_delete,
        // system
        crate::system::system_info,
        crate::system::system_memory,
        crate::system::system_process_stats,
        crate::system::system_env,
        crate::system::system_open_external,
        crate::system::system_reveal_in_explorer,
        // http
        crate::http::http_request,
        // dialogs
        crate::dialog::dialog_pick_folder,
        crate::dialog::dialog_pick_file,
        crate::dialog::dialog_save_as,
        // pty (09B)
        crate::pty::pty_create,
        crate::pty::pty_write,
        crate::pty::pty_resize,
        crate::pty::pty_kill,
        crate::pty::pty_dispose,
        crate::pty::pty_dispose_all,
        crate::pty::pty_detect_shells,
        // language servers (09B)
        crate::lsp::lsp_start,
        crate::lsp::lsp_send,
        crate::lsp::lsp_cancel,
        crate::lsp::lsp_shutdown,
        crate::lsp::lsp_dispose,
        crate::lsp::lsp_dispose_all,
        crate::lsp_install::lsp_server_status,
        crate::lsp_install::lsp_install,
        crate::lsp_install::lsp_install_cancel,
        // self-update (agent 30)
        crate::update::update_download,
        crate::update::update_cancel,
        crate::update::update_apply,
        // search (09B)
        crate::search::search_start,
        crate::search::search_cancel,
        crate::search::search_dispose,
        crate::search::search_dispose_all,
    ]
}
