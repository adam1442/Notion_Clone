//! WebView2 runtime handling (Windows).
//!
//! 1. A Fixed Version runtime in `data/webview2-runtime/` (folder containing `msedgewebview2.exe`,
//!    directly or one level down) wins: `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` is set before the
//!    webview is created.
//! 2. Otherwise the installed Evergreen runtime is detected through the EdgeUpdate registry keys.
//! 3. If neither exists, a native message box explains the dependency and offers to open the
//!    official download page; the app then exits (never silently).

use std::path::{Path, PathBuf};

pub const EVERGREEN_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

/// Folder that contains msedgewebview2.exe, if a Fixed Version runtime was dropped next to the app.
pub fn fixed_runtime_dir(data_dir: &Path) -> Option<PathBuf> {
    let root = data_dir.join("webview2-runtime");
    if root.join("msedgewebview2.exe").is_file() {
        return Some(root);
    }
    std::fs::read_dir(&root).ok()?.flatten().map(|e| e.path()).find(|p| p.join("msedgewebview2.exe").is_file())
}

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use std::ptr::null_mut;

    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONERROR, MB_OK, MB_SETFOREGROUND, MB_YESNO};

    const CLIENT: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

    pub fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn reg_version(root: HKEY, subkey: &str) -> Option<String> {
        let sub = wide(subkey);
        let name = wide("pv");
        let mut size: u32 = 0;
        unsafe {
            let rc = RegGetValueW(root, sub.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, null_mut(), null_mut(), &mut size);
            if rc != 0 || size < 2 {
                return None;
            }
            let mut buf: Vec<u16> = vec![0; (size as usize).div_ceil(2) + 1];
            let rc = RegGetValueW(root, sub.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, null_mut(), buf.as_mut_ptr() as *mut c_void, &mut size);
            if rc != 0 {
                return None;
            }
            let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            Some(String::from_utf16_lossy(&buf[..end]))
        }
    }

    pub fn evergreen_version() -> Option<String> {
        let candidates: [(HKEY, String); 3] = [
            (HKEY_LOCAL_MACHINE, format!("SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{CLIENT}")),
            (HKEY_LOCAL_MACHINE, format!("SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{CLIENT}")),
            (HKEY_CURRENT_USER, format!("Software\\Microsoft\\EdgeUpdate\\Clients\\{CLIENT}")),
        ];
        candidates
            .iter()
            .filter_map(|(root, key)| reg_version(*root, key))
            .find(|v| !v.is_empty() && v != "0.0.0.0")
    }

    pub fn message_box(title: &str, text: &str, offer_download: bool) -> bool {
        let (t, c) = (wide(text), wide(title));
        let flags = MB_ICONERROR | MB_SETFOREGROUND | if offer_download { MB_YESNO } else { MB_OK };
        unsafe { MessageBoxW(null_mut(), t.as_ptr(), c.as_ptr(), flags) == IDYES }
    }

    pub fn open_url(url: &str) {
        // `rundll32 url.dll,FileProtocolHandler` needs no extra Win32 features and handles any browser.
        let _ = std::process::Command::new("rundll32").arg("url.dll,FileProtocolHandler").arg(url).spawn();
    }
}

/// Shows a blocking native error box (also used for fatal start-up errors).
pub fn fatal_box(title: &str, text: &str) {
    #[cfg(windows)]
    {
        imp::message_box(title, text, false);
    }
    #[cfg(not(windows))]
    eprintln!("{title}: {text}");
}

/// Call before creating any webview. Exits the process (after telling the user) when WebView2 is missing.
pub fn prepare(data_dir: &Path) {
    if let Some(dir) = fixed_runtime_dir(data_dir) {
        log::info!("webview2: using Fixed Version runtime at {}", dir.display());
        std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &dir);
        return;
    }
    #[cfg(windows)]
    {
        match imp::evergreen_version() {
            Some(v) => log::info!("webview2: Evergreen runtime {v}"),
            None => {
                log::error!("webview2: no runtime found");
                let msg = format!(
                    "Kekenik Code needs the Microsoft Edge WebView2 Runtime, which was not found on this computer.\n\n\
                     Install the Evergreen runtime (free, ~2 MB bootstrapper):\n{EVERGREEN_URL}\n\n\
                     Alternatively unpack a Fixed Version runtime into:\n<app folder>\\data\\webview2-runtime\\\n\n\
                     Open the download page now?"
                );
                if imp::message_box("Kekenik Code - WebView2 Runtime missing", &msg, true) {
                    imp::open_url(EVERGREEN_URL);
                }
                std::process::exit(1);
            }
        }
    }
}
