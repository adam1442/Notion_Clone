use std::{fs, path::PathBuf};

const SOURCE_ARCHIVE: &[u8] = include_bytes!("../../resources/source.zip");

#[tauri::command]
fn save_source_archive(path: String) -> Result<(), String> {
    let destination = PathBuf::from(path);
    fs::write(&destination, SOURCE_ARCHIVE)
        .map_err(|error| format!("Unable to write {}: {error}", destination.display()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_source_archive])
        .run(tauri::generate_context!())
        .expect("error while running CSharp GPU paint Academy");
}
