use tauri::{WebviewUrl, WebviewWindowBuilder};

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let mut win = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("یادگیری OpenGL با C# — همراه فارسی LearnOpenGL")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 600.0)
                .center();
            // True portability: keep WebView2 profile/cache next to the EXE
            // instead of %LOCALAPPDATA%, so deleting the folder removes everything.
            if let Ok(exe) = std::env::current_exe() {
                if let Some(dir) = exe.parent() {
                    win = win.data_directory(dir.join("data"));
                }
            }
            win.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running application");
}
