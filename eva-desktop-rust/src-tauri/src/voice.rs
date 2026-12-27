use serde_json::json;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct VoiceState {
    pub stt_child: Arc<Mutex<Option<Child>>>,
    pub tts_child: Arc<Mutex<Option<Child>>>,
    pub stt_ready: Arc<Mutex<bool>>,
}

impl VoiceState {
    pub fn new() -> Self {
        Self {
            stt_child: Arc::new(Mutex::new(None)),
            tts_child: Arc::new(Mutex::new(None)),
            stt_ready: Arc::new(Mutex::new(false)),
        }
    }

    pub fn kill_tts(&self) {
        if let Ok(mut guard) = self.tts_child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
            }
        }
    }

    pub fn stop_stt(&self) {
        if let Ok(mut r) = self.stt_ready.lock() {
            *r = false;
        }
        if let Ok(mut guard) = self.stt_child.lock() {
            if let Some(mut child) = guard.take() {
                if let Some(mut stdin) = child.stdin.take() {
                    let _ = stdin.write_all(b"{\"command\":\"stop\"}\n");
                    let _ = stdin.flush();
                }
                let _ = child.kill();
            }
        }
    }

    pub fn send_stt_cmd(&self, cmd: &str) {
        if let Ok(mut guard) = self.stt_child.lock() {
            if let Some(child) = guard.as_mut() {
                if let Some(stdin) = child.stdin.as_mut() {
                    let line = format!("{{\"command\":\"{}\"}}\n", cmd);
                    let _ = stdin.write_all(line.as_bytes());
                    let _ = stdin.flush();
                }
            }
        }
    }
}

fn find_whisper_script() -> Option<std::path::PathBuf> {
    let candidates = [
        std::path::PathBuf::from("scripts/eva_whisper_service.py"),
        std::path::PathBuf::from("../eva-pc/scripts/eva_whisper_service.py"),
        std::path::PathBuf::from("web-dist/scripts/eva_whisper_service.py"),
    ];
    candidates.into_iter().find(|p| p.exists())
}

#[tauri::command]
pub fn tts_speak(text: String, voice: State<'_, VoiceState>) -> Result<serde_json::Value, String> {
    voice.kill_tts();
    let clean = text.trim();
    if clean.is_empty() {
        return Ok(json!({ "success": true }));
    }
    voice.send_stt_cmd("pause");

    #[cfg(target_os = "windows")]
    {
        let b64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, clean.as_bytes());
        let ps = format!(
            "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $t=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{}')); $s.Speak($t)",
            b64
        );
        let child = Command::new("powershell.exe")
            .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Ok(mut guard) = voice.tts_child.lock() {
            *guard = Some(child);
        }
    }

    voice.send_stt_cmd("resume");
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn tts_stop(voice: State<'_, VoiceState>) -> serde_json::Value {
    voice.kill_tts();
    voice.send_stt_cmd("resume");
    json!({ "success": true })
}

#[tauri::command]
pub fn tts_mic_paused(paused: bool, voice: State<'_, VoiceState>) -> serde_json::Value {
    voice.send_stt_cmd(if paused { "pause" } else { "resume" });
    json!({ "success": true })
}

#[tauri::command]
pub fn stt_reset(voice: State<'_, VoiceState>) -> serde_json::Value {
    voice.send_stt_cmd("reset");
    json!({ "success": true })
}

#[tauri::command]
pub fn stt_stop(voice: State<'_, VoiceState>) -> serde_json::Value {
    voice.stop_stt();
    json!({ "success": true })
}

#[tauri::command]
pub fn stt_start(app: AppHandle, voice: State<'_, VoiceState>) -> serde_json::Value {
    if voice.stt_ready.lock().map(|r| *r).unwrap_or(false) {
        return json!({ "success": true, "alreadyRunning": true, "engine": "whisper-gpu" });
    }
    let Some(script) = find_whisper_script() else {
        return json!({ "success": false, "error": "WHISPER_SCRIPT_NOT_FOUND" });
    };

    let mut cmd = Command::new("python");
    cmd.arg("-u")
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PYTHONIOENCODING", "utf-8");
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return json!({ "success": false, "error": e.to_string() }),
    };

    let stdout = child.stdout.take();
    if let Ok(mut guard) = voice.stt_child.lock() {
        *guard = Some(child);
    }

    if let Some(out) = stdout {
        let ready_ref = voice.stt_ready.clone();
        let app_clone = app.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(out);
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let Ok(ev) = serde_json::from_str::<serde_json::Value>(trimmed) else {
                    continue;
                };
                match ev.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                    "ready" => {
                        if let Ok(mut r) = ready_ref.lock() {
                            *r = true;
                        }
                        let _ = app_clone.emit(
                            "stt:ready",
                            json!({
                                "engine": "whisper-gpu",
                                "model": ev.get("model"),
                                "device": ev.get("device")
                            }),
                        );
                    }
                    "interim" => {
                        let _ = app_clone.emit(
                            "stt:result",
                            json!({ "text": ev.get("text"), "isFinal": false }),
                        );
                    }
                    "final" => {
                        let _ = app_clone.emit(
                            "stt:result",
                            json!({ "text": ev.get("text"), "isFinal": true }),
                        );
                    }
                    "wakeword" => {
                        let phrase = ev
                            .get("phrase")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        let command = ev
                            .get("command")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        let probe = if !command.is_empty() {
                            command.to_lowercase()
                        } else {
                            phrase.to_lowercase()
                        };
                        let is_interrupt = ["stop", "annule", "arrête", "arrete", "chut", "tais-toi", "tais toi"]
                            .iter()
                            .any(|k| probe.contains(k));
                        if is_interrupt {
                            let _ = app_clone.emit("tts:force-stop", json!({}));
                            continue;
                        }
                        let is_visible = app_clone
                            .get_webview_window("main")
                            .and_then(|w| w.is_visible().ok())
                            .unwrap_or(false);
                        if is_visible {
                            let _ = app_clone.emit(
                                "stt:result",
                                json!({ "text": if !phrase.is_empty() { phrase } else { command }, "isFinal": true }),
                            );
                        } else {
                            let _ = app_clone.emit(
                                "jarvis:voiceCommand",
                                json!({ "phrase": phrase, "command": command }),
                            );
                        }
                    }
                    _ => {}
                }
            }
            if let Ok(mut r) = ready_ref.lock() {
                *r = false;
            }
            let _ = app_clone.emit("stt:stopped", json!({}));
        });
    }

    json!({ "success": true, "engine": "whisper-gpu" })
}

