//! Portable data directory resolution and frontend <-> native path conversion.
//!
//! Frontend paths are absolute, forward-slash, upper-case drive letter (`C:/Users/me/proj`).
//! Native conversion happens ONLY here (`to_native` / `to_frontend`).

use std::fs;
use std::path::{Path, PathBuf};

const SUBDIRS: [&str; 5] = ["settings", "webview", "tools", "logs", "cache"];

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub exe_dir: PathBuf,
    /// `<exe dir>/data` when writable (portable), otherwise `%APPDATA%/KekenikCode`.
    pub data_dir: PathBuf,
    pub portable: bool,
    pub settings_dir: PathBuf,
    pub webview_dir: PathBuf,
    pub tools_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub cache_dir: PathBuf,
}

impl AppPaths {
    fn from_dirs(exe_dir: PathBuf, data_dir: PathBuf, portable: bool) -> Self {
        AppPaths {
            settings_dir: data_dir.join("settings"),
            webview_dir: data_dir.join("webview"),
            tools_dir: data_dir.join("tools"),
            logs_dir: data_dir.join("logs"),
            cache_dir: data_dir.join("cache"),
            exe_dir,
            data_dir,
            portable,
        }
    }
}

/// Creates `dir` plus the standard sub-directories and proves they are writable.
fn prepare_data_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("create {}: {e}", dir.display()))?;
    for s in SUBDIRS {
        let p = dir.join(s);
        fs::create_dir_all(&p).map_err(|e| format!("create {}: {e}", p.display()))?;
    }
    let probe = dir.join(format!(".write-test-{}", std::process::id()));
    fs::write(&probe, b"ok").map_err(|e| format!("write {}: {e}", probe.display()))?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

fn appdata_fallback() -> Option<PathBuf> {
    if cfg!(windows) {
        std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("KekenikCode"))
    } else if let Some(x) = std::env::var_os("XDG_DATA_HOME") {
        Some(PathBuf::from(x).join("KekenikCode"))
    } else {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share/KekenikCode"))
    }
}

/// Resolution order: `KEKENIK_DATA_DIR` (dev/testing) -> `<exe dir>/data` -> `%APPDATA%/KekenikCode`.
pub fn resolve() -> Result<AppPaths, String> {
    let exe = std::env::current_exe().map_err(|e| format!("current_exe: {e}"))?;
    let exe_dir = exe.parent().map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));

    if let Some(custom) = std::env::var_os("KEKENIK_DATA_DIR") {
        let dir = PathBuf::from(custom);
        prepare_data_dir(&dir).map_err(|e| format!("KEKENIK_DATA_DIR is not usable: {e}"))?;
        return Ok(AppPaths::from_dirs(exe_dir, dir, false));
    }

    let portable_dir = exe_dir.join("data");
    match prepare_data_dir(&portable_dir) {
        Ok(()) => Ok(AppPaths::from_dirs(exe_dir, portable_dir, true)),
        Err(portable_err) => {
            let fallback = appdata_fallback().ok_or_else(|| {
                format!("portable data dir unusable ({portable_err}) and no %APPDATA% is available")
            })?;
            prepare_data_dir(&fallback).map_err(|e| {
                format!("portable data dir unusable ({portable_err}); fallback {} also failed: {e}", fallback.display())
            })?;
            Ok(AppPaths::from_dirs(exe_dir, fallback, false))
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Path conversion
// ---------------------------------------------------------------------------------------------

/// Frontend path -> native path. On Windows: backslashes, `C:` -> `C:\`, and the `\\?\` prefix for
/// paths that exceed MAX_PATH (long-path support without a manifest/registry opt-in).
pub fn to_native(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("EINVAL: empty path".to_string());
    }
    if !cfg!(windows) {
        return Ok(PathBuf::from(path));
    }
    let mut p = path.replace('/', "\\");
    if p.len() == 2 && p.as_bytes()[1] == b':' {
        p.push('\\');
    }
    if p.starts_with("\\\\?\\") {
        return Ok(PathBuf::from(p));
    }
    // 240 leaves head-room for file names appended by callers (MAX_PATH is 260).
    if p.len() >= 240 {
        if let Some(unc) = p.strip_prefix("\\\\") {
            return Ok(PathBuf::from(format!("\\\\?\\UNC\\{unc}")));
        }
        let b = p.as_bytes();
        if b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\' {
            return Ok(PathBuf::from(format!("\\\\?\\{p}")));
        }
    }
    Ok(PathBuf::from(p))
}

/// Native path -> frontend path (forward slashes, no `\\?\`, upper-case drive letter).
pub fn to_frontend(path: &Path) -> String {
    let raw = path.to_string_lossy();
    if !cfg!(windows) {
        return raw.into_owned();
    }
    let mut s = raw.replace('\\', "/");
    if let Some(rest) = s.strip_prefix("//?/UNC/") {
        s = format!("//{rest}");
    } else if let Some(rest) = s.strip_prefix("//?/") {
        s = rest.to_string();
    }
    let b = s.as_bytes();
    if b.len() >= 2 && b[1] == b':' && b[0].is_ascii_lowercase() {
        let upper = (b[0] as char).to_ascii_uppercase();
        s.replace_range(0..1, &upper.to_string());
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frontend_roundtrip_is_stable_on_posix() {
        if !cfg!(windows) {
            assert_eq!(to_frontend(&to_native("/home/a/b").unwrap()), "/home/a/b");
        }
    }

    #[test]
    fn empty_path_is_rejected() {
        assert!(to_native("  ").is_err());
    }
}
