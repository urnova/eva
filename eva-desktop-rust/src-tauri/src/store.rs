use serde_json::{Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct AppStore {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
}

pub fn eva_data_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("EVA Assistant");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".config").join("eva-assistant");
    }
    PathBuf::from(".").join(".eva-assistant")
}

impl AppStore {
    pub fn load() -> Self {
        let dir = eva_data_dir();
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("eva-rust-store.json");
        let legacy_path = dir.join("config.json");

        let mut map = Map::new();
        if path.exists() {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(Value::Object(obj)) = serde_json::from_str(&raw) {
                    map = obj;
                }
            }
        } else if legacy_path.exists() {
            // Automatic non-destructive migration from Electron config.json
            if let Ok(raw) = fs::read_to_string(&legacy_path) {
                if let Ok(Value::Object(obj)) = serde_json::from_str(&raw) {
                    map = obj;
                    if let Ok(json) = serde_json::to_string_pretty(&map) {
                        let _ = fs::write(&path, json);
                    }
                }
            }
        }

        map.entry("minimizeToTray".to_string())
            .or_insert(Value::Bool(true));

        Self {
            path,
            data: Mutex::new(map),
        }
    }

    pub fn get(&self, key: &str) -> Option<Value> {
        self.data.lock().ok()?.get(key).cloned()
    }

    pub fn get_bool(&self, key: &str, default: bool) -> bool {
        self.get(key).and_then(|v| v.as_bool()).unwrap_or(default)
    }

    pub fn get_all(&self) -> Value {
        match self.data.lock() {
            Ok(guard) => Value::Object(guard.clone()),
            Err(_) => Value::Object(Map::new()),
        }
    }

    pub fn set(&self, key: String, value: Value) -> Result<(), String> {
        let mut guard = self.data.lock().map_err(|_| "STORE_LOCK_FAILED".to_string())?;
        guard.insert(key, value);
        self.persist(&guard)
    }

    pub fn delete(&self, key: &str) -> Result<(), String> {
        let mut guard = self.data.lock().map_err(|_| "STORE_LOCK_FAILED".to_string())?;
        guard.remove(key);
        self.persist(&guard)
    }

    fn persist(&self, map: &Map<String, Value>) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(map).map_err(|e| e.to_string())?;
        fs::write(&self.path, json).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_roundtrip_and_delete() {
        let tmp = std::env::temp_dir().join(format!("eva-rust-store-test-{}.json", uuid::Uuid::new_v4()));
        let store = AppStore {
            path: tmp.clone(),
            data: Mutex::new(Map::new()),
        };
        store.set("cwEnabled".to_string(), Value::Bool(true)).unwrap();
        assert_eq!(store.get_bool("cwEnabled", false), true);
        store.delete("cwEnabled").unwrap();
        assert_eq!(store.get("cwEnabled"), None);
        let _ = fs::remove_file(tmp);
    }
}

