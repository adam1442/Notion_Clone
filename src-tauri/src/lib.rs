#![forbid(unsafe_code)]

use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use thiserror::Error;

#[derive(Debug, Error, Serialize)]
enum RuntimeError {
    #[error("could not resolve application data directory: {0}")]
    AppData(String),
    #[error("could not create the data directory: {0}")]
    CreateData(String),
    #[error("could not open the data folder: {0}")]
    OpenFolder(String),
}

#[derive(Clone)]
struct RuntimeState {
    portable: bool,
    data_dir: PathBuf,
    warning: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeInfo {
    portable: bool,
    data_dir: String,
    version: String,
    webview2_version: Option<String>,
    os_build: Option<String>,
    warning: Option<String>,
}

/// Resolve `<exe-dir>/data` only when portable.flag sits beside the executable.
fn portable_root(exe_path: &Path) -> Option<PathBuf> {
    let dir = exe_path.parent()?;
    dir.join("portable.flag")
        .is_file()
        .then(|| dir.join("data"))
}

fn ensure_writable(path: &Path) -> Result<(), RuntimeError> {
    fs::create_dir_all(path).map_err(|error| RuntimeError::CreateData(error.to_string()))?;
    let probe = path.join(".daftar-write-check");
    fs::write(&probe, b"ok").map_err(|error| RuntimeError::CreateData(error.to_string()))?;
    fs::remove_file(probe).map_err(|error| RuntimeError::CreateData(error.to_string()))
}

#[tauri::command]
fn get_runtime_info(state: tauri::State<'_, RuntimeState>) -> RuntimeInfo {
    RuntimeInfo {
        portable: state.portable,
        data_dir: state.data_dir.to_string_lossy().into_owned(),
        version: env!("CARGO_PKG_VERSION").to_owned(),
        // The stable Tauri API does not expose the WebView2 runtime version; leave it explicit, not guessed.
        webview2_version: None,
        os_build: None,
        warning: state.warning.clone(),
    }
}

#[tauri::command]
fn open_data_directory(state: tauri::State<'_, RuntimeState>) -> Result<(), RuntimeError> {
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("explorer.exe")
        .arg(&state.data_dir)
        .spawn();
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open")
        .arg(&state.data_dir)
        .spawn();
    #[cfg(target_os = "linux")]
    let result = std::process::Command::new("xdg-open")
        .arg(&state.data_dir)
        .spawn();
    result
        .map(|_| ())
        .map_err(|error| RuntimeError::OpenFolder(error.to_string()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![get_runtime_info, open_data_directory])
        .setup(|app| {
            let exe = std::env::current_exe().map_err(|error| RuntimeError::AppData(error.to_string()))?;
            let requested_portable = portable_root(&exe);
            let (portable, data_dir, warning) = if let Some(root) = requested_portable {
                match ensure_writable(&root) {
                    Ok(()) => (true, root, None),
                    Err(error) => {
                        let user_dir = app.path().app_data_dir().map_err(|path_error| RuntimeError::AppData(path_error.to_string()))?;
                        ensure_writable(&user_dir)?;
                        app.dialog().message(format!(
                            "Portable storage could not be used. Daftar will use this user data folder instead.\n\nذخیره‌سازی قابل‌حمل قابل استفاده نبود. دفتر از پوشهٔ دادهٔ معمول کاربر استفاده می‌کند.\n\n{error}"
                        ))
                            .title("Daftar | ذخیره‌سازی قابل‌حمل")
                            .kind(tauri_plugin_dialog::MessageDialogKind::Warning)
                            .show(|_| {});
                        (false, user_dir, Some(error.to_string()))
                    }
                }
            } else {
                let user_dir = app.path().app_data_dir().map_err(|error| RuntimeError::AppData(error.to_string()))?;
                ensure_writable(&user_dir)?;
                (false, user_dir, None)
            };
            let webview_dir = if portable { data_dir.join("webview") } else { data_dir.clone() };
            if portable {
                for child in ["backups", "logs", "state"] {
                    ensure_writable(&data_dir.join(child))?;
                }
            }
            app.manage(RuntimeState { portable, data_dir, warning });
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Daftar")
                .inner_size(1280.0, 820.0)
                .min_inner_size(900.0, 560.0)
                .decorations(false)
                .visible(false)
                .shadow(true)
                .background_color(tauri::window::Color(18, 18, 20, 255));
            if portable {
                builder = builder.data_directory(webview_dir);
            }
            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Daftar");
}

#[cfg(test)]
mod tests {
    use super::portable_root;
    use std::path::Path;
    use tempfile::tempdir;

    #[test]
    fn portable_root_requires_flag_next_to_executable() {
        let dir = tempdir().expect("temp directory");
        let exe = dir.path().join("Daftar.exe");
        assert_eq!(portable_root(&exe), None);
        std::fs::write(dir.path().join("portable.flag"), b"").expect("flag");
        assert_eq!(portable_root(&exe), Some(dir.path().join("data")));
    }

    #[test]
    fn nested_flag_is_not_treated_as_portable() {
        let path = Path::new("/app/sub/Daftar.exe");
        assert_eq!(portable_root(path), None);
    }
}
