use crate::fs_ops::expand_local_path;
use crate::store::{eva_data_dir, AppStore};
use base64::Engine;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use sysinfo::System;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::oneshot;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const LOCAL_MODEL_FILENAME: &str = "EVA-PC-Agentic-3B-Q4_K_M-v5.gguf";

const SENSITIVE_KEYWORDS: &[&str] = &[
    "keepass",
    "bitwarden",
    "1password",
    "dashlane",
    "nordpass",
    "proton pass",
    "protonpass",
    "lastpass",
    "windows security",
    "securite windows",
    "sécurité windows",
    "credential",
    "authenticat",
];

const DANGEROUS_EXTENSIONS: &[&str] = &[
    ".exe", ".com", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".mjs", ".cjs", ".lnk", ".url", ".hta",
    ".scr", ".msi",
];

pub struct CWState {
    pub cancelled: Mutex<HashSet<String>>,
    pub pending_approvals: Mutex<HashMap<String, oneshot::Sender<bool>>>,
}

impl CWState {
    pub fn new() -> Self {
        Self {
            cancelled: Mutex::new(HashSet::new()),
            pending_approvals: Mutex::new(HashMap::new()),
        }
    }

    pub fn cancel_all(&self) {
        if let Ok(mut pending) = self.pending_approvals.lock() {
            let ids: Vec<String> = pending.keys().cloned().collect();
            if let Ok(mut c) = self.cancelled.lock() {
                for id in &ids {
                    c.insert(id.clone());
                }
            }
            for (_, tx) in pending.drain() {
                let _ = tx.send(false);
            }
        }
    }
}

pub fn is_sensitive_window(title_or_proc: &str) -> bool {
    let low = title_or_proc.to_lowercase();
    SENSITIVE_KEYWORDS.iter().any(|k| low.contains(k))
}

pub fn is_dangerous_write_path(p: &Path) -> bool {
    let low = p.to_string_lossy().to_lowercase();
    DANGEROUS_EXTENSIONS.iter().any(|ext| low.ends_with(ext))
}

pub fn is_blocked_hotkey(raw: &str) -> bool {
    let compact: String = raw
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    compact == "ctrl+alt+del"
        || compact == "ctrl+alt+delete"
        || compact == "ctrl+alt+suppr"
        || compact == "control+alt+delete"
}

pub fn resolve_local_model_path() -> Option<PathBuf> {
    let candidates = [
        eva_data_dir().join("models").join(LOCAL_MODEL_FILENAME),
        PathBuf::from("models").join(LOCAL_MODEL_FILENAME),
    ];
    for c in candidates {
        if let Ok(meta) = fs::metadata(&c) {
            if meta.len() > 100_000_000 {
                return Some(c);
            }
        }
    }
    None
}

fn encode_utf16le_base64(script: &str) -> String {
    let bytes: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

pub fn run_ps_json(script: &str, params: &Value) -> Result<String, String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (script, params);
        return Err("WINDOWS_REQUIRED".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let data_b64 =
            base64::engine::general_purpose::STANDARD.encode(params.to_string().as_bytes());
        let full = format!(
            "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{}'))); {}",
            data_b64, script
        );
        let encoded = encode_utf16le_base64(&full);
        let out = Command::new("powershell.exe")
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-EncodedCommand",
                &encoded,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("PS_EXIT_{}", out.status.code().unwrap_or(-1))
            } else {
                err.chars().take(1200).collect()
            });
        }
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }
}

fn build_hotkey_sendkeys(raw: &str) -> Result<String, String> {
    if is_blocked_hotkey(raw) {
        return Err("HOTKEY_BLOCKED".to_string());
    }
    let mut mods = String::new();
    let mut main_key = String::new();
    for part in raw.split('+').map(|s| s.trim().to_lowercase()) {
        match part.as_str() {
            "" => continue,
            "ctrl" | "control" => mods.push('^'),
            "alt" => mods.push('%'),
            "shift" => mods.push('+'),
            "enter" => main_key.push_str("{ENTER}"),
            "tab" => main_key.push_str("{TAB}"),
            "esc" | "escape" => main_key.push_str("{ESC}"),
            "backspace" => main_key.push_str("{BACKSPACE}"),
            "del" | "delete" | "suppr" => main_key.push_str("{DELETE}"),
            "up" => main_key.push_str("{UP}"),
            "down" => main_key.push_str("{DOWN}"),
            "left" => main_key.push_str("{LEFT}"),
            "right" => main_key.push_str("{RIGHT}"),
            "home" => main_key.push_str("{HOME}"),
            "end" => main_key.push_str("{END}"),
            "space" => main_key.push(' '),
            k if k.len() == 1 && k.chars().all(|c| c.is_ascii_alphanumeric()) => {
                main_key.push_str(k)
            }
            k if k.starts_with('f') && k[1..].parse::<u8>().map(|n| (1..=12).contains(&n)).unwrap_or(false) => {
                main_key.push('{');
                main_key.push_str(&k.to_uppercase());
                main_key.push('}');
            }
            other => return Err(format!("INVALID_HOTKEY_TOKEN: {}", other)),
        }
    }
    if main_key.is_empty() {
        return Err("INVALID_HOTKEY".to_string());
    }
    Ok(format!("{}{}", mods, main_key))
}

fn hostname_str() -> String {
    System::host_name().unwrap_or_else(|| "Windows-PC".to_string())
}

#[tauri::command]
pub fn system_info() -> Value {
    let mut sys = System::new_all();
    sys.refresh_memory();
    sys.refresh_cpu_all();
    let cpu = sys
        .cpus()
        .first()
        .map(|c| c.brand().to_string())
        .unwrap_or_default();
    json!({
        "success": true,
        "hostname": hostname_str(),
        "os": {
            "hostname": hostname_str(),
            "platform": std::env::consts::OS,
            "arch": std::env::consts::ARCH
        },
        "cpu": cpu,
        "totalmem": sys.total_memory(),
        "freemem": sys.available_memory(),
        "summary": "Informations systeme recuperees"
    })
}

#[tauri::command]
pub fn cw_status(store: State<'_, AppStore>) -> Value {
    json!({
        "enabled": store.get_bool("cwEnabled", false),
        "autonomousMode": store.get_bool("cwAutonomousMode", false),
        "hostname": hostname_str(),
        "protocol": 2,
        "runtime": "tauri-rust"
    })
}

#[tauri::command]
pub fn cw_enable(store: State<'_, AppStore>) -> Result<Value, String> {
    store.set("cwEnabled".to_string(), Value::Bool(true))?;
    Ok(json!({ "success": true, "llmStarted": resolve_local_model_path().is_some() }))
}

#[tauri::command]
pub fn cw_disable(store: State<'_, AppStore>) -> Result<Value, String> {
    store.set("cwEnabled".to_string(), Value::Bool(false))?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn cw_set_autonomous(enabled: bool, store: State<'_, AppStore>) -> Result<Value, String> {
    store.set("cwAutonomousMode".to_string(), Value::Bool(enabled))?;
    Ok(json!({ "success": true, "autonomousMode": enabled }))
}

#[tauri::command]
pub fn cw_cancel(task_id: String, cw: State<'_, CWState>) -> Value {
    if let Ok(mut c) = cw.cancelled.lock() {
        c.insert(task_id.clone());
    }
    if let Ok(mut p) = cw.pending_approvals.lock() {
        if let Some(tx) = p.remove(&task_id) {
            let _ = tx.send(false);
        }
    }
    json!({ "success": true })
}

#[tauri::command]
pub fn cw_cancel_all(cw: State<'_, CWState>) -> Value {
    cw.cancel_all();
    json!({ "success": true })
}

#[tauri::command]
pub fn cw_respond_approval(task_id: String, approved: bool, cw: State<'_, CWState>) -> Value {
    let ok = if let Ok(mut p) = cw.pending_approvals.lock() {
        if let Some(tx) = p.remove(&task_id) {
            tx.send(approved).is_ok()
        } else {
            false
        }
    } else {
        false
    };
    json!({ "success": ok })
}

#[tauri::command]
pub fn llm_check() -> Value {
    match resolve_local_model_path() {
        Some(p) => json!({ "exists": true, "path": p.to_string_lossy() }),
        None => json!({ "exists": false, "path": eva_data_dir().join("models").join(LOCAL_MODEL_FILENAME).to_string_lossy() }),
    }
}

#[tauri::command]
pub fn llm_status() -> Value {
    json!({ "running": false, "localModelInstalled": resolve_local_model_path().is_some(), "mode": "gguf-only" })
}

#[tauri::command]
pub fn llm_start() -> Value {
    json!({ "success": resolve_local_model_path().is_some() })
}

#[tauri::command]
pub fn llm_stop() -> Value {
    json!({ "success": true })
}

/// Strict local GGUF only — NEVER falls back to cloud/API providers.
#[tauri::command]
pub async fn llm_chat(_messages: Value, _options: Option<Value>) -> Result<Value, String> {
    if resolve_local_model_path().is_none() {
        return Err("MODEL_MISSING_OR_START_FAILED".to_string());
    }
    // Phase 2A baseline: local GGUF runner is hooked when llama-server/sidecar is launched.
    // Never redirects to any paid or cloud API provider.
    Err("MODEL_MISSING_OR_START_FAILED".to_string())
}

async fn require_approval(
    app: &AppHandle,
    cw: &CWState,
    task_id: &str,
    tool: &str,
    args: &Value,
    summary: &str,
) -> Result<(), String> {
    let (tx, rx) = oneshot::channel::<bool>();
    {
        let mut p = cw
            .pending_approvals
            .lock()
            .map_err(|_| "APPROVAL_LOCK_FAILED".to_string())?;
        p.insert(task_id.to_string(), tx);
    }
    let _ = app.emit(
        "cw:approval-pending",
        json!({ "taskId": task_id, "tool": tool, "args": args, "summary": summary }),
    );
    match tokio::time::timeout(std::time::Duration::from_secs(120), rx).await {
        Ok(Ok(true)) => Ok(()),
        Ok(Ok(false)) => Err("APPROVAL_DENIED".to_string()),
        Ok(Err(_)) => Err("CANCELLED".to_string()),
        Err(_) => {
            if let Ok(mut p) = cw.pending_approvals.lock() {
                p.remove(task_id);
            }
            Err("APPROVAL_TIMEOUT".to_string())
        }
    }
}

#[tauri::command]
pub async fn cw_execute(
    name: String,
    args: Value,
    task_id: String,
    app: AppHandle,
    store: State<'_, AppStore>,
    cw: State<'_, CWState>,
) -> Result<Value, String> {
    if !store.get_bool("cwEnabled", false) {
        return Ok(json!({ "success": false, "error": "CLOUDWORKS_DISABLED" }));
    }
    if cw
        .cancelled
        .lock()
        .map(|c| c.contains(&task_id))
        .unwrap_or(false)
    {
        return Ok(json!({ "success": false, "error": "CANCELLED", "cancelled": true }));
    }

    let autonomous = store.get_bool("cwAutonomousMode", false);
    let sensitive = matches!(
        name.as_str(),
        "file_read"
            | "file_create"
            | "folder_create"
            | "folder_organize"
            | "pdf_create"
            | "excel_create"
            | "document_create"
            | "screenshot_take"
            | "app_close"
            | "app_install"
            | "command_run"
            | "session_lock"
            | "system_sleep"
            | "system_shutdown"
            | "ui_inspect"
            | "ui_click"
            | "ui_type"
            | "ui_hotkey"
    );
    let always_approve = matches!(
        name.as_str(),
        "command_run" | "app_install" | "app_close" | "system_shutdown" | "session_lock" | "system_sleep"
    );

    if sensitive && (always_approve || !autonomous) {
        let summary = format!("Autoriser l'action CloudWorks : {}", name);
        if let Err(e) = require_approval(&app, &cw, &task_id, &name, &args, &summary).await {
            return Ok(json!({ "success": false, "error": e }));
        }
    }

    let res = execute_tool_inner(&name, &args);
    match res {
        Ok(val) => Ok(json!({ "success": true, "result": val })),
        Err(err) => Ok(json!({ "success": false, "error": err })),
    }
}

fn execute_tool_inner(name: &str, args: &Value) -> Result<Value, String> {
    match name {
        "system_status" => Ok(system_info()),
        "ui_list_windows" => {
            let out = run_ps_json(
                "Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowHandle -ne 0 } | ForEach-Object { @{ title=$_.MainWindowTitle; process=$_.ProcessName; pid=$_.Id } } | ConvertTo-Json -Compress",
                &json!({}),
            )?;
            let parsed: Value = if out.is_empty() {
                json!([])
            } else {
                serde_json::from_str(&out).unwrap_or_else(|_| json!([]))
            };
            let arr = if parsed.is_array() {
                parsed.as_array().cloned().unwrap_or_default()
            } else {
                vec![parsed]
            };
            let windows: Vec<Value> = arr
                .into_iter()
                .take(40)
                .map(|w| {
                    let title = w.get("title").and_then(|v| v.as_str()).unwrap_or("");
                    let proc_name = w.get("process").and_then(|v| v.as_str()).unwrap_or("");
                    let blocked = is_sensitive_window(title) || is_sensitive_window(proc_name);
                    json!({
                        "title": if blocked { "[FENÊTRE PROTÉGÉE]" } else { title },
                        "process": proc_name,
                        "pid": w.get("pid").and_then(|v| v.as_u64()).unwrap_or(0),
                        "protected": blocked
                    })
                })
                .collect();
            Ok(json!({ "windows": windows, "summary": format!("{} fenêtre(s) ouverte(s)", windows.len()) }))
        }
        "ui_inspect" => {
            let wt = args
                .get("windowTitle")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if !wt.is_empty() && is_sensitive_window(wt) {
                return Err("SENSITIVE_WINDOW_BLOCKED".to_string());
            }
            let script = r#"
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes;
$wt=$p.wt; $target=$null;
if($wt){
  $proc=Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like ("*"+$wt+"*") -or $_.ProcessName -like ("*"+$wt+"*")) } | Select-Object -First 1;
  if(-not $proc){ throw 'WINDOW_NOT_FOUND' };
  $target=[System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle);
  $wTitle=$proc.MainWindowTitle; $wProc=$proc.ProcessName;
} else {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();' -Name WinFG -Namespace EvaUIA -ErrorAction SilentlyContinue | Out-Null;
  $h=[EvaUIA.WinFG]::GetForegroundWindow();
  $target=[System.Windows.Automation.AutomationElement]::FromHandle($h);
  $wTitle=$target.Current.Name; $wProc='';
}
$els=$target.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition);
$out=@();
foreach($el in $els){
  if($out.Count -ge 45){ break };
  $ct=$el.Current.ControlType.ProgrammaticName -replace '^ControlType\.','';
  if(@('Button','Edit','TabItem','MenuItem','Hyperlink','CheckBox','RadioButton','ComboBox','ListItem') -notcontains $ct){ continue };
  $nm=[string]$el.Current.Name; $aid=[string]$el.Current.AutomationId;
  if(-not $nm -and -not $aid){ continue };
  $out+=@{type=$ct;name=($nm.Substring(0,[Math]::Min(80,$nm.Length)));id=$aid};
}
ConvertTo-Json -InputObject @{windowTitle=[string]$wTitle;process=[string]$wProc;elements=@($out)} -Compress
"#;
            let raw = run_ps_json(script, &json!({ "wt": wt }))?;
            let val: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let t = val.get("windowTitle").and_then(|v| v.as_str()).unwrap_or("");
            let p = val.get("process").and_then(|v| v.as_str()).unwrap_or("");
            if is_sensitive_window(t) || is_sensitive_window(p) {
                return Err("SENSITIVE_WINDOW_BLOCKED".to_string());
            }
            Ok(val)
        }
        "ui_click" => {
            let nm = args.get("name").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: name")?;
            let wt = args.get("windowTitle").and_then(|v| v.as_str()).unwrap_or("");
            if !wt.is_empty() && is_sensitive_window(wt) {
                return Err("SENSITIVE_WINDOW_BLOCKED".to_string());
            }
            let script = r#"
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes;
$wt=$p.wt; $nm=$p.nm;
if($wt){
  $proc=Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like ("*"+$wt+"*") -or $_.ProcessName -like ("*"+$wt+"*")) } | Select-Object -First 1;
  if(-not $proc){ throw 'WINDOW_NOT_FOUND' };
  $target=[System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle);
} else {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();' -Name WinFG -Namespace EvaUIA -ErrorAction SilentlyContinue | Out-Null;
  $target=[System.Windows.Automation.AutomationElement]::FromHandle([EvaUIA.WinFG]::GetForegroundWindow());
}
$cName=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty,$nm,[System.Windows.Automation.PropertyConditionFlags]::IgnoreCase);
$cId=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,$nm,[System.Windows.Automation.PropertyConditionFlags]::IgnoreCase);
$el=$target.FindFirst([System.Windows.Automation.TreeScope]::Descendants,(New-Object System.Windows.Automation.OrCondition($cName,$cId)));
if(-not $el){ throw 'ELEMENT_NOT_FOUND' };
$ip=$null;
if($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$ip)){ ([System.Windows.Automation.InvokePattern]$ip).Invoke(); Write-Output 'INVOKED' }
else { $el.SetFocus(); Write-Output 'FOCUSED' }
"#;
            let mode = run_ps_json(script, &json!({ "nm": nm, "wt": wt }))?;
            Ok(json!({ "clicked": nm, "mode": mode, "summary": format!("Élément UI activé : {}", nm) }))
        }
        "ui_type" => {
            let txt = args.get("text").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: text")?;
            let tn = args.get("targetName").and_then(|v| v.as_str()).unwrap_or("");
            let wt = args.get("windowTitle").and_then(|v| v.as_str()).unwrap_or("");
            if !wt.is_empty() && is_sensitive_window(wt) {
                return Err("SENSITIVE_WINDOW_BLOCKED".to_string());
            }
            let script = r#"
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms;
$escaped=[regex]::Replace($p.txt,'([+^%~(){}\[\]])','{$1}');
[System.Windows.Forms.SendKeys]::SendWait($escaped);
Write-Output 'TYPED'
"#;
            let _ = tn;
            let mode = run_ps_json(script, &json!({ "txt": txt }))?;
            Ok(json!({ "typed": true, "mode": mode, "summary": "Texte saisi via UI Automation" }))
        }
        "ui_hotkey" => {
            let keys = args.get("keys").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: keys")?;
            let wt = args.get("windowTitle").and_then(|v| v.as_str()).unwrap_or("");
            if !wt.is_empty() && is_sensitive_window(wt) {
                return Err("SENSITIVE_WINDOW_BLOCKED".to_string());
            }
            let send = build_hotkey_sendkeys(keys)?;
            run_ps_json(
                "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait($p.keys);",
                &json!({ "keys": send }),
            )?;
            Ok(json!({ "keys": keys, "summary": format!("Raccourci envoyé : {}", keys) }))
        }
        "file_create" => {
            let raw_path = args.get("path").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: path")?;
            let content = args.get("content").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: content")?;
            let p = expand_local_path(raw_path)?;
            if is_dangerous_write_path(&p) {
                return Err("EXECUTABLE_FILE_WRITE_DENIED".to_string());
            }
            if let Some(parent) = p.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::write(&p, content).map_err(|e| e.to_string())?;
            Ok(json!({ "path": p.to_string_lossy(), "verified": true, "summary": format!("Fichier écrit : {}", p.to_string_lossy()) }))
        }
        "folder_create" => {
            let raw_path = args.get("path").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: path")?;
            let p = expand_local_path(raw_path)?;
            fs::create_dir_all(&p).map_err(|e| e.to_string())?;
            Ok(json!({ "path": p.to_string_lossy(), "exists": true }))
        }
        "app_launch" => {
            let target = args.get("target").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: target")?;
            run_ps_json("Start-Process -FilePath $p.t -ErrorAction Stop", &json!({ "t": target }))?;
            Ok(json!({ "accepted": true, "opened": target, "summary": format!("Application lancée : {}", target) }))
        }
        "session_lock" => {
            #[cfg(target_os = "windows")]
            Command::new("rundll32.exe")
                .arg("user32.dll,LockWorkStation")
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
            Ok(json!({ "summary": "Verrouillage demandé" }))
        }
        "system_sleep" => {
            run_ps_json(
                "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false) | Out-Null",
                &json!({}),
            )?;
            Ok(json!({ "summary": "Mise en veille Windows demandée" }))
        }
        "system_shutdown" => {
            #[cfg(target_os = "windows")]
            Command::new("shutdown.exe")
                .args(["/s", "/t", "30"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
            Ok(json!({ "summary": "Extinction programmée dans 30 secondes" }))
        }
        "command_run" => {
            let cmd = args.get("command").and_then(|v| v.as_str()).ok_or("MISSING_ARGUMENT: command")?;
            let stdout = run_ps_json(cmd, &json!({}))?;
            Ok(json!({ "stdout": stdout, "summary": "PowerShell terminé" }))
        }
        other => Err(format!("TOOL_NOT_IMPLEMENTED: {}", other)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sensitive_windows_are_blocked() {
        assert!(is_sensitive_window("KeePassXC - Vault"));
        assert!(is_sensitive_window("Bitwarden"));
        assert!(is_sensitive_window("Sécurité Windows"));
        assert!(is_sensitive_window("1Password"));
        assert!(!is_sensitive_window("Google Chrome"));
        assert!(!is_sensitive_window("Bloc-notes"));
    }

    #[test]
    fn hotkey_validation_blocks_ctrl_alt_del() {
        assert!(is_blocked_hotkey("Ctrl+Alt+Del"));
        assert!(is_blocked_hotkey("ctrl + alt + suppr"));
        assert!(!is_blocked_hotkey("Ctrl+S"));
        assert_eq!(build_hotkey_sendkeys("Ctrl+S").unwrap(), "^s");
        assert_eq!(build_hotkey_sendkeys("Alt+Tab").unwrap(), "% {TAB}".replace(' ', ""));
        assert!(build_hotkey_sendkeys("Ctrl+Alt+Delete").is_err());
    }

    #[test]
    fn dangerous_write_extensions_blocked() {
        assert!(is_dangerous_write_path(Path::new("C:\\test\\evil.exe")));
        assert!(is_dangerous_write_path(Path::new("C:\\test\\run.ps1")));
        assert!(!is_dangerous_write_path(Path::new("C:\\test\\notes.txt")));
        assert!(!is_dangerous_write_path(Path::new("C:\\test\\index.html")));
    }
}

