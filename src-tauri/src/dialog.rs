//! Native dialogs (contract: `DialogService`) on top of tauri-plugin-dialog.
//! The blocking variants run on async worker threads (never on the UI thread) and are parented to
//! the main window so they are modal. Results are converted to frontend paths.

use std::path::Path;

use serde::Deserialize;
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::paths::{to_frontend, to_native};

#[derive(Deserialize)]
pub struct FileFilter {
    name: String,
    extensions: Vec<String>,
}

fn into_frontend(p: FilePath) -> Option<String> {
    p.into_path().ok().map(|p| to_frontend(&p))
}

#[tauri::command]
pub async fn dialog_pick_folder(app: AppHandle, window: WebviewWindow, title: Option<String>) -> Result<Option<String>, String> {
    let mut d = app.dialog().file().set_parent(&window);
    if let Some(t) = title {
        d = d.set_title(t);
    }
    Ok(d.blocking_pick_folder().and_then(into_frontend))
}

#[tauri::command]
pub async fn dialog_pick_file(
    app: AppHandle,
    window: WebviewWindow,
    title: Option<String>,
    filters: Option<Vec<FileFilter>>,
) -> Result<Option<String>, String> {
    let mut d = app.dialog().file().set_parent(&window);
    if let Some(t) = title {
        d = d.set_title(t);
    }
    for f in filters.unwrap_or_default() {
        let exts: Vec<&str> = f.extensions.iter().map(|e| e.trim_start_matches('.')).collect();
        d = d.add_filter(f.name, &exts);
    }
    Ok(d.blocking_pick_file().and_then(into_frontend))
}

#[tauri::command]
pub async fn dialog_save_as(app: AppHandle, window: WebviewWindow, default_path: Option<String>) -> Result<Option<String>, String> {
    let mut d = app.dialog().file().set_parent(&window);
    if let Some(dp) = default_path.filter(|s| !s.trim().is_empty()) {
        let native = to_native(&dp)?;
        if native.is_dir() {
            d = d.set_directory(native);
        } else {
            if let Some(parent) = native.parent().filter(|p| p.is_dir()) {
                d = d.set_directory(parent);
            }
            if let Some(name) = Path::new(&native).file_name() {
                d = d.set_file_name(name.to_string_lossy().into_owned());
            }
        }
    }
    Ok(d.blocking_save_file().and_then(into_frontend))
}
