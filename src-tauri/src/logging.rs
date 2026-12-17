//! Tiny rotating file logger (max 5 files x 2 MB). Level from `RUST_LOG` (e.g. `debug`,
//! `kekenik_code_lib=debug`); default `info`. Third-party crates are limited to `warn`.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use log::{LevelFilter, Log, Metadata, Record};

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const MAX_FILES: usize = 5; // kekenik.log + kekenik.1.log .. kekenik.4.log

struct Inner {
    dir: PathBuf,
    file: Option<File>,
    size: u64,
}

struct FileLogger {
    level: LevelFilter,
    inner: Mutex<Inner>,
}

fn log_path(dir: &Path, n: usize) -> PathBuf {
    if n == 0 {
        dir.join("kekenik.log")
    } else {
        dir.join(format!("kekenik.{n}.log"))
    }
}

fn rotate(dir: &Path) {
    let _ = fs::remove_file(log_path(dir, MAX_FILES - 1));
    for n in (0..MAX_FILES - 1).rev() {
        let from = log_path(dir, n);
        if from.exists() {
            let _ = fs::rename(&from, log_path(dir, n + 1));
        }
    }
}

fn open_current(dir: &Path) -> (Option<File>, u64) {
    let p = log_path(dir, 0);
    let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
    (OpenOptions::new().create(true).append(true).open(p).ok(), size)
}

fn parse_level() -> LevelFilter {
    let Ok(spec) = std::env::var("RUST_LOG") else { return LevelFilter::Info };
    let mut level = None;
    for part in spec.split(',') {
        let (target, lvl) = match part.split_once('=') {
            Some((t, l)) => (t.trim(), l.trim()),
            None => ("", part.trim()),
        };
        if target.is_empty() || target.starts_with("kekenik") {
            if let Ok(l) = lvl.parse::<LevelFilter>() {
                level = Some(l);
            }
        }
    }
    level.unwrap_or(LevelFilter::Info)
}

impl Log for FileLogger {
    fn enabled(&self, m: &Metadata) -> bool {
        if m.target().starts_with("kekenik") {
            m.level() <= self.level
        } else {
            m.level() <= LevelFilter::Warn
        }
    }

    fn log(&self, r: &Record) {
        if !self.enabled(r.metadata()) {
            return;
        }
        let line = format!("{} {:<5} {} {}\n", crate::util::utc_timestamp(), r.level(), r.target(), r.args());
        let Ok(mut g) = self.inner.lock() else { return };
        if g.size + line.len() as u64 > MAX_BYTES {
            g.file = None;
            rotate(&g.dir);
            let (f, s) = open_current(&g.dir);
            g.file = f;
            g.size = s;
        }
        if let Some(f) = g.file.as_mut() {
            if f.write_all(line.as_bytes()).is_ok() {
                g.size += line.len() as u64;
            }
        }
    }

    fn flush(&self) {}
}

/// Installs the global logger and a panic hook (release builds use `panic = "abort"`).
pub fn init(logs_dir: &Path) {
    let _ = fs::create_dir_all(logs_dir);
    if fs::metadata(log_path(logs_dir, 0)).map(|m| m.len() >= MAX_BYTES).unwrap_or(false) {
        rotate(logs_dir);
    }
    let (file, size) = open_current(logs_dir);
    let level = parse_level();
    let logger = FileLogger { level, inner: Mutex::new(Inner { dir: logs_dir.to_path_buf(), file, size }) };
    if log::set_boxed_logger(Box::new(logger)).is_ok() {
        log::set_max_level(LevelFilter::Info.max(level));
    }
    std::panic::set_hook(Box::new(|info| {
        log::error!(target: "kekenik_code_lib::panic", "panic: {info}");
    }));
}
