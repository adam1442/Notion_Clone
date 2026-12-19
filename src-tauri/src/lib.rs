//! Kekenik Code - native desktop foundation (AGENT 09A).
//!
//! Module map: see docs/PROGRESS.md "Handoff to AGENT 09B".

mod commands;
mod dialog;
pub mod events;
mod fs;
mod http;
mod job;
mod logging;
mod paths;
mod process;
mod store;
mod system;
mod util;
mod webview2;
mod window;
mod lsp;
mod lsp_frame;
mod lsp_install;
mod update;
mod pty;
mod search;
mod search_core;

use std::sync::Arc;

pub fn run() {
    let paths = match paths::resolve() {
        Ok(p) => Arc::new(p),
        Err(e) => {
            webview2::fatal_box("Kekenik Code - cannot start", &format!("No writable data directory is available.\n\n{e}"));
            std::process::exit(1);
        }
    };
    logging::init(&paths.logs_dir);
    log::info!(
        "starting Kekenik Code {} (data dir {}, portable: {})",
        env!("CARGO_PKG_VERSION"),
        paths.data_dir.display(),
        paths.portable
    );
    if let Err(e) = job::init() {
        log::warn!("job object unavailable: {e} (child processes will not be killed automatically on exit)");
    }
    webview2::prepare(&paths.data_dir);

    let flags = window::read_flags(&paths.settings_dir);
    let cwd = std::env::current_dir().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let startup_paths = window::paths_from_args(&args, &cwd);

    let setup_paths = paths.clone();
    let built = tauri::Builder::default()
        // Must be the first plugin: a second launch forwards its arguments here and exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let args: Vec<String> = argv.into_iter().skip(1).collect();
            window::dispatch_open_paths(app, window::paths_from_args(&args, &cwd));
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(commands::handler())
        .on_window_event(window::on_window_event)
        .setup(move |app| {
            let state = commands::init_state(app, setup_paths.clone(), flags, startup_paths);
            window::create_main_window(app, &setup_paths, state)?;
            Ok(())
        })
        .build(tauri::generate_context!());

    match built {
        Ok(app) => app.run(|handle, event| {
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                // Native services first (silence events, cancel work), then the generic process sweep;
                // the kill-on-close Job Object remains the backstop for anything that survives.
                if let Some(r) = handle.try_state::<Arc<search::SearchRegistry>>() {
                    r.cancel_all();
                }
                if let Some(r) = handle.try_state::<Arc<lsp_install::Provisioner>>() {
                    r.cancel_all();
                }
                if let Some(r) = handle.try_state::<Arc<pty::PtyRegistry>>() {
                    r.shutdown_blocking();
                }
                if let Some(r) = handle.try_state::<Arc<lsp::LspRegistry>>() {
                    r.shutdown_blocking();
                }
                if let Some(reg) = handle.try_state::<Arc<process::ProcessRegistry>>() {
                    reg.kill_all_blocking();
                }
                log::info!("exit");
            }
        }),
        Err(e) => {
            log::error!("tauri build failed: {e}");
            webview2::fatal_box("Kekenik Code - cannot start", &format!("The application could not be started.\n\n{e}\n\nSee data\\logs\\kekenik.log"));
            std::process::exit(1);
        }
    }
}
