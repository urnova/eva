use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn user_home() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(p) = std::env::var("USERPROFILE") {
            return PathBuf::from(p);
        }
    }
    if let Ok(p) = std::env::var("HOME") {
        return PathBuf::from(p);
    }
    PathBuf::from(".")
}

pub fn expand_local_path(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim().trim_matches('"').trim_matches('\'');
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("INVALID_PATH".to_string());
    }
    let home = user_home();
    let home_str = home.to_string_lossy();
    let desk_str = resolve_desktop_dir().to_string_lossy().to_string();

    let mut s = trimmed.to_string();
    for tok in ["$env:DESKTOP", "%DESKTOP%"] {
        s = s.replace(tok, &desk_str);
    }
    for tok in ["$env:USERPROFILE", "%USERPROFILE%", "$env:HOME", "$HOME", "%HOMEPATH%"] {
        s = s.replace(tok, &home_str);
    }
    if s.starts_with("~/") || s.starts_with("~\\") || s == "~" {
        s = format!("{}{}", home_str, &s[1..]);
    }
    Ok(PathBuf::from(s))
}

pub fn resolve_desktop_dir() -> PathBuf {
    let home = user_home();
    for cand in [
        home.join("Desktop"),
        home.join("Bureau"),
        home.join("OneDrive").join("Desktop"),
        home.join("OneDrive").join("Bureau"),
    ] {
        if cand.is_dir() {
            return cand;
        }
    }
    home.join("Desktop")
}

#[tauri::command]
pub fn fs_homedir() -> String {
    user_home().to_string_lossy().to_string()
}

#[tauri::command]
pub fn fs_drives() -> Vec<String> {
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    {
        for b in b'A'..=b'Z' {
            let root = format!("{}:\\", b as char);
            if PathBuf::from(&root).exists() {
                out.push(root);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        out.push("/".to_string());
    }
    out
}

#[tauri::command]
pub fn fs_list(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    let mut items = Vec::new();
    let rd = fs::read_dir(&p).map_err(|e| e.to_string())?;
    for entry in rd.flatten().take(500) {
        let meta = entry.metadata().ok();
        items.push(json!({
            "name": entry.file_name().to_string_lossy(),
            "path": entry.path().to_string_lossy(),
            "isDir": meta.as_ref().map(|m| m.is_dir()).unwrap_or(false),
            "size": meta.as_ref().map(|m| m.len()).unwrap_or(0)
        }));
    }
    Ok(json!({ "success": true, "items": items }))
}

#[tauri::command]
pub fn fs_read(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > 2_000_000 {
        return Err("FILE_TOO_LARGE".to_string());
    }
    let content = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    Ok(json!({ "success": true, "content": content }))
}

#[tauri::command]
pub fn fs_write(path: String, content: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&p, content).map_err(|e| e.to_string())?;
    Ok(json!({ "success": true, "path": p.to_string_lossy() }))
}

#[tauri::command]
pub fn fs_write_binary(path: String, base64_data: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.trim())
        .map_err(|e| e.to_string())?;
    fs::write(&p, bytes).map_err(|e| e.to_string())?;
    Ok(json!({ "success": true, "path": p.to_string_lossy() }))
}

#[tauri::command]
pub fn fs_delete(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    if p.is_dir() {
        fs::remove_dir_all(&p).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&p).map_err(|e| e.to_string())?;
    }
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn fs_rename(old_path: String, new_path: String) -> Result<Value, String> {
    let src = expand_local_path(&old_path)?;
    let dst = expand_local_path(&new_path)?;
    fs::rename(src, dst).map_err(|e| e.to_string())?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn fs_mkdir(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(json!({ "success": true, "path": p.to_string_lossy() }))
}

#[tauri::command]
pub fn fs_open_path(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(&p)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn fs_show_in_explorer(path: String) -> Result<Value, String> {
    let p = expand_local_path(&path)?;
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(format!("/select,{}", p.to_string_lossy()))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(json!({ "success": true }))
}

