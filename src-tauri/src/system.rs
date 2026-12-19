//! System information, memory, environment, external opening and Explorer reveal.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

use serde::Serialize;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::paths::{to_frontend, to_native, AppPaths};
use crate::process::ProcessRegistry;
use crate::util::blocking;

pub struct SystemMonitor {
    sys: Mutex<Option<System>>,
}

impl SystemMonitor {
    pub fn new() -> Self {
        SystemMonitor { sys: Mutex::new(System::new().map_err(|e| log::warn!("sysinfo unavailable: {e}")).ok()) }
    }
}

impl Default for SystemMonitor {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    os: &'static str,
    arch: &'static str,
    app_data_dir: String,
    exe_dir: String,
    portable: bool,
    home_dir: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryInfo {
    app_bytes: u64,
    child_bytes: HashMap<String, u64>,
    total_bytes: u64,
    free_bytes: u64,
}

#[tauri::command]
pub fn system_info(app: AppHandle, paths: State<'_, Arc<AppPaths>>) -> Result<SystemInfo, String> {
    let home = app
        .path()
        .home_dir()
        .ok()
        .or_else(|| std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from))
        .map(|p| to_frontend(&p))
        .unwrap_or_default();
    Ok(SystemInfo {
        os: if cfg!(windows) {
            "windows"
        } else if cfg!(target_os = "macos") {
            "macos"
        } else {
            "linux"
        },
        arch: std::env::consts::ARCH,
        app_data_dir: to_frontend(&paths.data_dir),
        exe_dir: to_frontend(&paths.exe_dir),
        portable: paths.portable,
        home_dir: home,
    })
}

/// Sum of RSS/working set for `root` and all its descendants.
fn tree_bytes(root: u32, kids: &HashMap<u32, Vec<u32>>, mem: &HashMap<u32, u64>) -> (u64, HashSet<u32>) {
    let mut seen = HashSet::new();
    let mut stack = vec![root];
    let mut total = 0u64;
    while let Some(p) = stack.pop() {
        if !seen.insert(p) {
            continue;
        }
        total += mem.get(&p).copied().unwrap_or(0);
        if let Some(c) = kids.get(&p) {
            stack.extend(c.iter().copied());
        }
    }
    (total, seen)
}

fn measure(monitor: &SystemMonitor, child_pids: Vec<u32>) -> Result<MemoryInfo, String> {
    let mut guard = monitor.sys.lock().map_err(|_| "system_memory: monitor poisoned".to_string())?;
    let sys = guard.as_mut().ok_or_else(|| "system_memory: system information is not available on this machine".to_string())?;
    sys.refresh_memory();
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_memory());

    let mut mem: HashMap<u32, u64> = HashMap::new();
    let mut kids: HashMap<u32, Vec<u32>> = HashMap::new();
    for (pid, p) in sys.processes() {
        let pid = pid.as_u32();
        mem.insert(pid, p.memory());
        if let Some(parent) = p.parent() {
            kids.entry(parent.as_u32()).or_default().push(pid);
        }
    }

    let me = std::process::id();
    let mut child_bytes = HashMap::new();
    let mut claimed: HashSet<u32> = HashSet::new();
    for pid in child_pids {
        if pid == me || !mem.contains_key(&pid) {
            continue;
        }
        let (bytes, tree) = tree_bytes(pid, &kids, &mem);
        child_bytes.insert(pid.to_string(), bytes);
        claimed.extend(tree);
    }
    // App = our own process + everything below it that is not a registered child (WebView2 processes).
    let (_, mut own_tree) = tree_bytes(me, &kids, &mem);
    own_tree.retain(|p| !claimed.contains(p));
    let app_bytes: u64 = own_tree.iter().map(|p| mem.get(p).copied().unwrap_or(0)).sum();

    let _ = Pid::from_u32(me); // keep the import honest across sysinfo versions
    Ok(MemoryInfo { app_bytes, child_bytes, total_bytes: sys.total_memory(), free_bytes: sys.available_memory() })
}

#[tauri::command]
pub async fn system_memory(monitor: State<'_, Arc<SystemMonitor>>, registry: State<'_, Arc<ProcessRegistry>>) -> Result<MemoryInfo, String> {
    let monitor = monitor.inner().clone();
    let pids = registry.pids();
    blocking(move || measure(&monitor, pids)).await
}

#[tauri::command]
pub fn system_env() -> Result<HashMap<String, String>, String> {
    Ok(std::env::vars_os().map(|(k, v)| (k.to_string_lossy().into_owned(), v.to_string_lossy().into_owned())).collect())
}

fn file_url_to_path(url: &str) -> Option<String> {
    // file:///C:/a%20b/c.txt -> C:/a b/c.txt ; file:///home/x -> /home/x ; file://host/share/x -> //host/share/x
    let rest = url.get(5..)?;
    let (host_and_path, is_unc) = match rest.strip_prefix("//") {
        Some(r) if r.starts_with('/') => (r.to_string(), false),
        Some(r) => (format!("//{r}"), true),
        None => (rest.to_string(), false),
    };
    let mut bytes = Vec::with_capacity(host_and_path.len());
    let b = host_and_path.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&host_and_path[i + 1..i + 3], 16) {
                bytes.push(v);
                i += 3;
                continue;
            }
        }
        bytes.push(b[i]);
        i += 1;
    }
    let decoded = String::from_utf8_lossy(&bytes).into_owned();
    if is_unc {
        return Some(decoded);
    }
    let d = decoded.as_bytes();
    if d.len() >= 3 && d[0] == b'/' && d[2] == b':' && d[1].is_ascii_alphabetic() {
        return Some(decoded[1..].to_string());
    }
    Some(decoded)
}

/// Opens http(s)/mailto URLs in the default browser and `file:` URLs with the shell association.
/// Every other scheme (javascript:, ms-msdt:, custom protocol handlers ...) is rejected.
#[tauri::command]
pub async fn system_open_external(app: AppHandle, url: String) -> Result<(), String> {
    let lower = url.trim().to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:") {
        return app.opener().open_url(url.trim(), None::<&str>).map_err(|e| format!("system_open_external {url}: {e}"));
    }
    if lower.starts_with("file:") {
        let path = file_url_to_path(url.trim()).ok_or_else(|| format!("EINVAL: system_open_external {url}: malformed file URL"))?;
        let native = to_native(&path)?;
        if !native.exists() {
            return Err(format!("ENOENT: system_open_external {path}: path does not exist"));
        }
        return app.opener().open_path(native.to_string_lossy().into_owned(), None::<&str>).map_err(|e| format!("system_open_external {path}: {e}"));
    }
    Err(format!("EINVAL: system_open_external {url}: only http, https, mailto and file URLs may be opened"))
}

/// Files are selected in Explorer (`explorer.exe /select,"path"`), folders are opened.
#[tauri::command]
pub async fn system_reveal_in_explorer(path: String) -> Result<(), String> {
    blocking(move || {
        let native = to_native(&path)?;
        if !native.exists() {
            return Err(format!("ENOENT: system_reveal_in_explorer {path}: path does not exist"));
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let p = native.to_string_lossy().into_owned();
            let mut c = std::process::Command::new("explorer.exe");
            // raw_arg: Explorer wants /select,"C:\a b\c" with the quotes around the path only.
            if native.is_dir() {
                c.raw_arg(format!("\"{p}\""));
            } else {
                c.raw_arg(format!("/select,\"{p}\""));
            }
            c.spawn().map(|_| ()).map_err(|e| format!("system_reveal_in_explorer {path}: {e}"))
        }
        #[cfg(not(windows))]
        {
            let dir = if native.is_dir() { native.clone() } else { native.parent().map(|p| p.to_path_buf()).unwrap_or(native.clone()) };
            std::process::Command::new("xdg-open").arg(dir).spawn().map(|_| ()).map_err(|e| format!("system_reveal_in_explorer {path}: {e}"))
        }
    })
    .await
}

// ---------------------------------------------------------------------------------------------------------------------
// Live Performance Monitor (agent 29): per-process CPU / memory of a process tree.
// A dedicated `System` is kept so that the CPU deltas between two samples are independent of `system_memory`.
// The first sample after start returns cpu = 0 for every process (sysinfo needs two refreshes).
// ---------------------------------------------------------------------------------------------------------------------

static STATS_SYS: OnceLock<Mutex<Option<System>>> = OnceLock::new();

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcStat {
    pid: u32,
    parent: Option<u32>,
    name: String,
    /// Percent of ONE core (can exceed 100 for multi-threaded processes).
    cpu: f32,
    working_set: u64,
    /// Commit charge / private bytes on Windows (sysinfo `virtual_memory`).
    private_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcStats {
    cpu_count: usize,
    procs: Vec<ProcStat>,
}

fn collect_stats(roots: Vec<u32>) -> Result<ProcStats, String> {
    let cell = STATS_SYS.get_or_init(|| Mutex::new(System::new().map_err(|e| log::warn!("sysinfo unavailable: {e}")).ok()));
    let mut guard = cell.lock().map_err(|_| "system_process_stats: monitor poisoned".to_string())?;
    let sys = guard.as_mut().ok_or_else(|| "system_process_stats: system information is not available on this machine".to_string())?;
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_memory().with_cpu());

    let mut kids: HashMap<u32, Vec<u32>> = HashMap::new();
    for (pid, p) in sys.processes() {
        if let Some(parent) = p.parent() {
            kids.entry(parent.as_u32()).or_default().push(pid.as_u32());
        }
    }
    let mut seen: HashSet<u32> = HashSet::new();
    let mut stack: Vec<u32> = roots;
    let mut procs: Vec<ProcStat> = Vec::new();
    while let Some(pid) = stack.pop() {
        if procs.len() >= 256 || !seen.insert(pid) {
            continue;
        }
        let Some(p) = sys.process(Pid::from_u32(pid)) else { continue };
        procs.push(ProcStat {
            pid,
            parent: p.parent().map(|x| x.as_u32()),
            name: p.name().to_string_lossy().into_owned(),
            cpu: p.cpu_usage(),
            working_set: p.memory(),
            private_bytes: p.virtual_memory(),
        });
        if let Some(c) = kids.get(&pid) {
            stack.extend(c.iter().copied());
        }
    }
    let cpu_count = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    Ok(ProcStats { cpu_count, procs })
}

#[tauri::command]
pub async fn system_process_stats(pids: Vec<u32>) -> Result<ProcStats, String> {
    blocking(move || collect_stats(pids)).await
}
