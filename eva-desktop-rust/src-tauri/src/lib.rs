mod cw_runtime;
mod fs_ops;
mod store;
mod voice;

use cw_runtime::CWState;
use serde_json::{json, Value};
use store::AppStore;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_shell::ShellExt;
use voice::VoiceState;

#[tauri::command]
fn window_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn window_maximize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_maximized().unwrap_or(false) {
            let _ = w.unmaximize();
        } else {
            let _ = w.maximize();
        }
    }
}

#[tauri::command]
fn window_close(app: AppHandle, store: State<'_, AppStore>) {
    if let Some(w) = app.get_webview_window("main") {
        if store.get_bool("minimizeToTray", true) {
            let _ = w.hide();
            let _ = app.emit("window:visibility", false);
        } else {
            let _ = w.close();
        }
    }
}

#[tauri::command]
fn window_is_maximized(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false)
}

#[tauri::command]
fn window_is_visible(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[tauri::command]
fn window_is_focused(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_focused().ok())
        .unwrap_or(false)
}

#[tauri::command]
fn window_show(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = app.emit("window:visibility", true);
    }
}

#[tauri::command]
fn window_focus(app: AppHandle) {
    window_show(app);
}

#[tauri::command]
fn store_get(key: String, store: State<'_, AppStore>) -> Option<Value> {
    store.get(&key)
}

#[tauri::command]
fn store_set(key: String, value: Value, store: State<'_, AppStore>) -> Result<(), String> {
    store.set(key, value)
}

#[tauri::command]
fn store_delete(key: String, store: State<'_, AppStore>) -> Result<(), String> {
    store.delete(&key)
}

#[tauri::command]
fn store_get_all(store: State<'_, AppStore>) -> Value {
    store.get_all()
}

#[tauri::command]
fn autolaunch_get(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn autolaunch_set(enabled: bool, app: AppHandle) -> Result<bool, String> {
    let al = app.autolaunch();
    if enabled {
        al.enable().map_err(|e| e.to_string())?;
    } else {
        al.disable().map_err(|e| e.to_string())?;
    }
    Ok(enabled)
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
fn app_platform() -> String {
    std::env::consts::OS.to_string()
}

#[tauri::command]
fn app_path() -> String {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

#[tauri::command]
fn app_notify(title: String, body: String, app: AppHandle) {
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
fn app_quit(app: AppHandle, voice: State<'_, VoiceState>) {
    voice.kill_tts();
    voice.stop_stt();
    app.exit(0);
}

#[tauri::command]
fn shell_open_external(url: String, app: AppHandle) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") && !url.starts_with("mailto:") {
        return Err("URL_NOT_ALLOWED".to_string());
    }
    #[allow(deprecated)]
    app.shell().open(url, None).map_err(|e| e.to_string())
}

#[tauri::command]
fn overlay_show(state: String, text: String, app: AppHandle) {
    let _ = app.emit("overlay:setState", json!({ "state": state, "text": text }));
}

#[tauri::command]
fn overlay_hide(app: AppHandle) {
    let _ = app.emit("overlay:setState", json!({ "state": "hidden", "text": "" }));
}

#[tauri::command]
fn overlay_action(action: String, data: String, app: AppHandle) {
    let _ = app.emit("overlay:action", json!({ "action": action, "data": data }));
}

#[tauri::command]
async fn auth_exchange_token(refresh_token: String, api_key: String) -> Result<Value, String> {
    let client = reqwest::Client::new();
    let url = format!("https://securetoken.googleapis.com/v1/token?key={}", api_key);
    let resp = client
        .post(&url)
        .form(&[("grant_type", "refresh_token"), ("refresh_token", &refresh_token)])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    resp.json::<Value>().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn updater_check() -> Result<Value, String> {
    let client = reqwest::Client::builder()
        .user_agent("EVA-Desktop-Rust")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get("https://api.github.com/repos/urnova/eva/releases/latest")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let tag = val.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
    let current = env!("CARGO_PKG_VERSION");
    Ok(json!({
        "currentVersion": current,
        "latestTag": tag,
        "updateAvailable": !tag.is_empty() && tag.trim_start_matches('v') != current
    }))
}

#[tauri::command]
fn updater_open_latest(app: AppHandle) -> Result<(), String> {
    #[allow(deprecated)]
    app.shell()
        .open("https://github.com/urnova/eva/releases/latest", None)
        .map_err(|e| e.to_string())
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false);
        let focused = w.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = w.hide();
            let _ = app.emit("window:visibility", false);
        } else {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
            let _ = app.emit("window:visibility", true);
        }
    }
}

fn handle_deep_link(app: &AppHandle, args: &[String]) {
    for arg in args {
        if let Some(stripped) = arg.strip_prefix("eva-desktop://") {
            let _ = app.emit("auth:callback", json!({ "raw": stripped }));
            window_show(app.clone());
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let store = AppStore::load();
    let cw_state = CWState::new();
    let voice_state = VoiceState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            handle_deep_link(app, &argv);
            window_show(app.clone());
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let sc = shortcut.to_string().to_lowercase();
                    if sc.contains("escape") {
                        // Emergency kill-switch: Ctrl+Alt+Escape
                        let cw = app.state::<CWState>();
                        cw.cancel_all();
                        let voice = app.state::<VoiceState>();
                        voice.kill_tts();
                        let _ = app.emit("cw:emergency-stop", json!({}));
                        let _ = app.emit("tts:force-stop", json!({}));
                        let _ = app.emit("overlay:setState", json!({ "state": "hidden", "text": "" }));
                    } else {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .manage(store)
        .manage(cw_state)
        .manage(voice_state)
        .setup(|app| {
            // Register global shortcuts (Ctrl+E, Alt+E, and emergency Ctrl+Alt+Escape)
            let gs = app.global_shortcut();
            let _ = gs.register("CommandOrControl+E");
            let _ = gs.register("Alt+E");
            let _ = gs.register("CommandOrControl+Alt+Escape");

            // Build native system tray
            let show_item = MenuItem::with_id(app, "show", "Ouvrir E.V.A", true, None::<&str>)?;
            let new_chat = MenuItem::with_id(app, "new_chat", "Nouvelle conversation", true, None::<&str>)?;
            let notes = MenuItem::with_id(app, "notes", "Notes", true, None::<&str>)?;
            let cloudworks = MenuItem::with_id(app, "cloudworks", "CloudWorks", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &new_chat, &notes, &cloudworks, &sep, &quit])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("E.V.A Desktop (Rust)")
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "show" => window_show(app.clone()),
                    "new_chat" => {
                        window_show(app.clone());
                        let _ = app.emit("new-chat", json!({}));
                    }
                    "notes" => {
                        window_show(app.clone());
                        let _ = app.emit("navigate", "notes");
                    }
                    "cloudworks" => {
                        window_show(app.clone());
                        let _ = app.emit("navigate", "cloudworks");
                    }
                    "quit" => {
                        let voice = app.state::<VoiceState>();
                        voice.kill_tts();
                        voice.stop_stt();
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        window_show(tray.app_handle().clone());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let minimize = window
                    .app_handle()
                    .state::<AppStore>()
                    .get_bool("minimizeToTray", true);
                if minimize {
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = window.app_handle().emit("window:visibility", false);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            window_minimize,
            window_maximize,
            window_close,
            window_is_maximized,
            window_is_visible,
            window_is_focused,
            window_show,
            window_focus,
            store_get,
            store_set,
            store_delete,
            store_get_all,
            autolaunch_get,
            autolaunch_set,
            app_version,
            app_platform,
            app_path,
            app_notify,
            app_quit,
            shell_open_external,
            overlay_show,
            overlay_hide,
            overlay_action,
            auth_exchange_token,
            updater_check,
            updater_open_latest,
            fs_ops::fs_homedir,
            fs_ops::fs_drives,
            fs_ops::fs_list,
            fs_ops::fs_read,
            fs_ops::fs_write,
            fs_ops::fs_write_binary,
            fs_ops::fs_delete,
            fs_ops::fs_rename,
            fs_ops::fs_mkdir,
            fs_ops::fs_open_path,
            fs_ops::fs_show_in_explorer,
            cw_runtime::system_info,
            cw_runtime::cw_status,
            cw_runtime::cw_enable,
            cw_runtime::cw_disable,
            cw_runtime::cw_set_autonomous,
            cw_runtime::cw_cancel,
            cw_runtime::cw_cancel_all,
            cw_runtime::cw_respond_approval,
            cw_runtime::cw_execute,
            cw_runtime::llm_check,
            cw_runtime::llm_status,
            cw_runtime::llm_start,
            cw_runtime::llm_stop,
            cw_runtime::llm_chat,
            voice::tts_speak,
            voice::tts_stop,
            voice::tts_mic_paused,
            voice::stt_start,
            voice::stt_stop,
            voice::stt_reset
        ])
        .run(tauri::generate_context!())
        .expect("error while running E.V.A Desktop (Rust)");
}

