; E.V.A Desktop Rust (Tauri v2) — Migration en place depuis Electron
; Ferme proprement l'ancienne instance Electron et la désinstalle silencieusement
; SANS JAMAIS effacer %APPDATA%\EVA Assistant (modèle GGUF, config.json et sessions préservés).

!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /IM "EVA Assistant.exe" /T'
  nsExec::Exec 'taskkill /F /IM "eva-assistant-pc.exe" /T'
  Sleep 400

  ; Détecter un éventuel ancien installateur Electron per-user
  IfFileExists "$LOCALAPPDATA\Programs\eva-assistant-pc\Uninstall EVA Assistant.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\Programs\eva-assistant-pc\Uninstall EVA Assistant.exe" /S'
  IfFileExists "$LOCALAPPDATA\Programs\EVA Assistant\Uninstall EVA Assistant.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\Programs\EVA Assistant\Uninstall EVA Assistant.exe" /S'
  Sleep 300
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Enregistrement du protocole deep-link eva-desktop:// pour la connexion SSO
  WriteRegStr HKCU "Software\Classes\eva-desktop" "" "URL:E.V.A Desktop Protocol"
  WriteRegStr HKCU "Software\Classes\eva-desktop" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\eva-desktop\shell\open\command" "" '"$INSTDIR\EVA Assistant.exe" "%1"'
!macroend

