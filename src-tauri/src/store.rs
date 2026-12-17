//! JSON-backed persistent key-value store (contract: `KeyValueStore`).
//!
//! One file per key in `data/settings/`, atomic writes (temp + rename), in-memory cache.
//! Key -> file name is injective and safe on case-insensitive Windows file systems:
//! `[a-z0-9_-.]` kept, upper-case `X` -> `^x`, everything else (and `^`) -> `%XX`.

use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::Value;
use tauri::State;

use crate::util::blocking;

pub const MAX_VALUE_BYTES: usize = 8 * 1024 * 1024; // "approximately 5 MB" values + head-room
const MAX_KEY_LEN: usize = 512;

const RESERVED: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9", "lpt1", "lpt2",
    "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

fn fnv1a(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

pub fn file_name_for(key: &str) -> Result<String, String> {
    if key.is_empty() || key.len() > MAX_KEY_LEN {
        return Err(format!("store: invalid key (1-{MAX_KEY_LEN} bytes required): {key:?}"));
    }
    let mut out = String::with_capacity(key.len() + 8);
    for (i, b) in key.bytes().enumerate() {
        match b {
            b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' => out.push(b as char),
            b'.' if i != 0 && i != key.len() - 1 => out.push('.'),
            b'A'..=b'Z' => {
                out.push('^');
                out.push(b.to_ascii_lowercase() as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    if out.len() > 150 {
        out.truncate(100);
        out.push_str(&format!("~{:016x}", fnv1a(key)));
    }
    let first = out.split('.').next().unwrap_or("");
    if RESERVED.contains(&first) {
        out.insert(0, '_');
    }
    out.push_str(".json");
    Ok(out)
}

pub struct KeyValueStore {
    dir: PathBuf,
    cache: Mutex<HashMap<String, Value>>,
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension(format!("json.tmp{}", std::process::id()));
    let result = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

impl KeyValueStore {
    pub fn new(dir: PathBuf) -> Self {
        KeyValueStore { dir, cache: Mutex::new(HashMap::new()) }
    }

    fn path_for(&self, key: &str) -> Result<PathBuf, String> {
        Ok(self.dir.join(file_name_for(key)?))
    }

    pub fn get(&self, key: &str) -> Result<Option<Value>, String> {
        let path = self.path_for(key)?;
        let mut cache = self.cache.lock().map_err(|_| "store_get: cache poisoned".to_string())?;
        if let Some(v) = cache.get(key) {
            return Ok(Some(v.clone()));
        }
        let text = match fs::read_to_string(&path) {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(format!("store_get {key}: cannot read {}: {e}", path.display())),
        };
        match serde_json::from_str::<Value>(&text) {
            Ok(v) => {
                cache.insert(key.to_string(), v.clone());
                Ok(Some(v))
            }
            Err(e) => {
                // Keep the broken file for inspection instead of silently destroying user data.
                let backup = path.with_extension(format!("json.corrupt-{}", crate::util::new_id("c")));
                log::warn!("store: invalid JSON in {} ({e}); moved to {}", path.display(), backup.display());
                let _ = fs::rename(&path, &backup);
                Ok(None)
            }
        }
    }

    pub fn set(&self, key: &str, value: Value) -> Result<(), String> {
        let path = self.path_for(key)?;
        let text = serde_json::to_string(&value).map_err(|e| format!("store_set {key}: cannot serialise value: {e}"))?;
        if text.len() > MAX_VALUE_BYTES {
            return Err(format!("store_set {key}: value is {} bytes, limit is {MAX_VALUE_BYTES}", text.len()));
        }
        let mut cache = self.cache.lock().map_err(|_| "store_set: cache poisoned".to_string())?;
        write_atomic(&path, text.as_bytes()).map_err(|e| format!("store_set {key}: cannot write {}: {e}", path.display()))?;
        cache.insert(key.to_string(), value);
        Ok(())
    }

    pub fn delete(&self, key: &str) -> Result<(), String> {
        let path = self.path_for(key)?;
        let mut cache = self.cache.lock().map_err(|_| "store_delete: cache poisoned".to_string())?;
        cache.remove(key);
        match fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("store_delete {key}: cannot delete {}: {e}", path.display())),
        }
    }

    /// Reads a key without touching the cache (used before the app state exists).
    pub fn peek(dir: &Path, key: &str) -> Option<Value> {
        let text = fs::read_to_string(dir.join(file_name_for(key).ok()?)).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn dispose(&self) {
        if let Ok(mut c) = self.cache.lock() {
            c.clear();
        }
    }
}

#[tauri::command]
pub async fn store_get(store: State<'_, Arc<KeyValueStore>>, key: String) -> Result<Option<Value>, String> {
    let s = store.inner().clone();
    blocking(move || s.get(&key)).await
}

#[tauri::command]
pub async fn store_set(store: State<'_, Arc<KeyValueStore>>, key: String, value: Value) -> Result<(), String> {
    let s = store.inner().clone();
    blocking(move || s.set(&key, value)).await
}

#[tauri::command]
pub async fn store_delete(store: State<'_, Arc<KeyValueStore>>, key: String) -> Result<(), String> {
    let s = store.inner().clone();
    blocking(move || s.delete(&key)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_are_injective_and_safe() {
        assert_eq!(file_name_for("settings").unwrap(), "settings.json");
        assert_ne!(file_name_for("Settings").unwrap(), file_name_for("settings").unwrap());
        assert_eq!(file_name_for("settings.ws:C:/x").unwrap(), "settings.ws%3A^c%3A%2Fx.json");
        assert_eq!(file_name_for("con").unwrap(), "_con.json");
        assert!(file_name_for("").is_err());
    }
}
