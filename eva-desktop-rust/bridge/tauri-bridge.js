/**
 * tauri-bridge.js — Compatible drop-in implementation of `window.eva` for Tauri v2 (Rust).
 * Loaded strictly inside eva-desktop-rust/web-dist BEFORE pc-bridge.js.
 * Reuses 100% of eva-pc/web/ UI, CloudWorks, Voice, and Jarvis logic without modification.
 */
(function (w) {
  'use strict';
  if (w.eva) return;
  var tauri = w.__TAURI__;
  if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function') return;

  var invoke = function (cmd, args) {
    return tauri.core.invoke(cmd, args || {});
  };
  var listen = function (event, cb) {
    if (!tauri.event || typeof tauri.event.listen !== 'function') {
      return Promise.resolve(function () {});
    }
    var unlisten = null;
    var active = true;
    tauri.event.listen(event, function (ev) {
      if (active && typeof cb === 'function') cb(ev && ev.payload);
    }).then(function (fn) {
      if (active) unlisten = fn;
      else if (typeof fn === 'function') fn();
    }).catch(function () {});
    return function () {
      active = false;
      if (typeof unlisten === 'function') {
        try { unlisten(); } catch (_) {}
      }
    };
  };

  w.eva = {
    isTauri: true,
    runtime: 'tauri-rust',

    updater: {
      startDownload: function () { return invoke('updater_open_latest'); },
      quitAndInstall: function () { return invoke('updater_open_latest'); },
      check: function () { return invoke('updater_check'); },
      onUpdateAvailable: function (cb) { return listen('updater:available', cb); },
      onUpdateProgress: function (cb) { return listen('updater:progress', cb); },
      onUpdateDownloaded: function (cb) { return listen('updater:downloaded', cb); },
      onUpdateError: function (cb) { return listen('updater:error', cb); }
    },

    onAppQuit: function (cb) { return listen('app:quit-request', cb); },

    window: {
      minimize: function () { return invoke('window_minimize'); },
      maximize: function () { return invoke('window_maximize'); },
      close: function () { return invoke('window_close'); },
      isMaximized: function () { return invoke('window_is_maximized'); },
      isVisible: function () { return invoke('window_is_visible'); },
      isFocused: function () { return invoke('window_is_focused'); },
      show: function () { return invoke('window_show'); },
      restore: function () { return invoke('window_show'); },
      focus: function () { return invoke('window_focus'); },
      onVisibility: function (cb) { return listen('window:visibility', cb); }
    },

    store: {
      get: function (key) { return invoke('store_get', { key: String(key) }); },
      set: function (key, value) { return invoke('store_set', { key: String(key), value: value }); },
      delete: function (key) { return invoke('store_delete', { key: String(key) }); },
      getAll: function () { return invoke('store_get_all'); }
    },

    fs: {
      list: function (dirPath) { return invoke('fs_list', { path: String(dirPath || '') }); },
      read: function (filePath) { return invoke('fs_read', { path: String(filePath || '') }); },
      write: function (filePath, content) { return invoke('fs_write', { path: String(filePath || ''), content: String(content || '') }); },
      delete: function (filePath) { return invoke('fs_delete', { path: String(filePath || '') }); },
      rename: function (oldPath, newPath) { return invoke('fs_rename', { oldPath: String(oldPath || ''), newPath: String(newPath || '') }); },
      mkdir: function (dirPath) { return invoke('fs_mkdir', { path: String(dirPath || '') }); },
      openDialog: function () { return Promise.resolve({ canceled: true, filePaths: [] }); },
      saveDialog: function () { return Promise.resolve({ canceled: true }); },
      openPath: function (filePath) { return invoke('fs_open_path', { path: String(filePath || '') }); },
      showInExplorer: function (filePath) { return invoke('fs_show_in_explorer', { path: String(filePath || '') }); },
      createPdf: function (filePath, content) { return invoke('cw_execute', { name: 'pdf_create', args: { path: String(filePath || ''), title: 'E.V.A', content: String(content || '') }, taskId: 'local-pdf' }); },
      writeBinary: function (filePath, base64Data) { return invoke('fs_write_binary', { path: String(filePath || ''), base64Data: String(base64Data || '') }); },
      drives: function () { return invoke('fs_drives'); },
      homedir: function () { return invoke('fs_homedir'); }
    },

    system: {
      info: function () { return invoke('system_info'); },
      stats: function () { return invoke('system_info'); },
      llmChat: function (messages, options) { return invoke('llm_chat', { messages: messages || [], options: options || {} }); },
      llmStart: function () { return invoke('llm_start'); },
      llmStop: function () { return invoke('llm_stop'); },
      llmStatus: function () { return invoke('llm_status'); },
      llmCheck: function () { return invoke('llm_check'); },
      llmDownload: function () { return Promise.reject(new Error('LOCAL_MODEL_DOWNLOAD_VIA_DESKTOP_SETTINGS')); },
      llmCancelDownload: function () { return Promise.resolve({ success: true }); },
      llmResetSession: function () { return Promise.resolve({ success: true }); },
      llmAbort: function () { return invoke('cw_cancel_all'); },
      cpuLoad: function () { return invoke('system_info'); },
      screenshot: function () { return invoke('cw_execute', { name: 'screenshot_take', args: {}, taskId: 'local-shot-' + Date.now() }); },
      exec: function (cmd) { return invoke('cw_execute', { name: 'command_run', args: { command: String(cmd || '') }, taskId: 'local-exec-' + Date.now() }); },
      sleep: function () { return invoke('cw_execute', { name: 'system_sleep', args: {}, taskId: 'local-sleep-' + Date.now() }); },
      shutdown: function () { return invoke('cw_execute', { name: 'system_shutdown', args: {}, taskId: 'local-shut-' + Date.now() }); },
      restart: function () { return Promise.resolve({ success: false, error: 'NOT_IMPLEMENTED' }); },
      lock: function () { return invoke('cw_execute', { name: 'session_lock', args: {}, taskId: 'local-lock-' + Date.now() }); },
      processes: function () { return invoke('cw_execute', { name: 'ui_list_windows', args: {}, taskId: 'local-proc-' + Date.now() }); },
      killProcess: function () { return Promise.resolve({ success: false, error: 'USE_APP_CLOSE' }); }
    },

    cloudworks: {
      status: function () { return invoke('cw_status'); },
      executeTool: function (name, args, context) {
        return invoke('cw_execute', {
          name: String(name || ''),
          args: args || {},
          taskId: (context && context.taskId) ? String(context.taskId) : ('task-' + Date.now())
        });
      },
      cancel: function (taskId) { return invoke('cw_cancel', { taskId: String(taskId || '') }); },
      enable: function () { return invoke('cw_enable'); },
      disable: function () { return invoke('cw_disable'); },
      setAutonomous: function (enabled) { return invoke('cw_set_autonomous', { enabled: !!enabled }); },
      respondApproval: function (taskId, approved) { return invoke('cw_respond_approval', { taskId: String(taskId || ''), approved: !!approved }); },
      onApprovalPending: function (cb) { return listen('cw:approval-pending', cb); },
      onEmergencyStop: function (cb) { return listen('cw:emergency-stop', cb); }
    },

    stt: {
      start: function () { return invoke('stt_start'); },
      stop: function () { return invoke('stt_stop'); },
      reset: function () { return invoke('stt_reset'); },
      onReady: function (cb) { return listen('stt:ready', cb); },
      onResult: function (cb) { return listen('stt:result', cb); },
      onStopped: function (cb) { return listen('stt:stopped', cb); },
      offAll: function () {}
    },

    tts: {
      speak: function (text) { return invoke('tts_speak', { text: String(text || '') }); },
      stop: function () { return invoke('tts_stop'); },
      edgeSpeak: function () { return Promise.resolve({ success: false, error: 'USE_API_OR_SAPI_FALLBACK' }); },
      setMicPaused: function (paused) { return invoke('tts_mic_paused', { paused: !!paused }); },
      onForceStop: function (cb) { return listen('tts:force-stop', cb); }
    },

    jarvis: {
      setState: function (state, text) { return invoke('overlay_show', { state: String(state || 'idle'), text: String(text || '') }); },
      onVoiceCommand: function (cb) { return listen('jarvis:voiceCommand', cb); }
    },

    overlay: {
      show: function (state, text) { return invoke('overlay_show', { state: String(state || 'idle'), text: String(text || '') }); },
      hide: function () { return invoke('overlay_hide'); },
      setState: function (state, text) { return invoke('overlay_show', { state: String(state || 'idle'), text: String(text || '') }); },
      sendAction: function (action, data) { return invoke('overlay_action', { action: String(action || ''), data: String(data || '') }); },
      onSetState: function (cb) { return listen('overlay:setState', function (p) { if (cb) cb(p && p.state, p && p.text, p && p.data); }); },
      onAction: function (cb) { return listen('overlay:action', function (p) { if (cb) cb(p && p.action, p && p.data); }); }
    },

    autoLaunch: {
      get: function () { return invoke('autolaunch_get'); },
      set: function (enabled) { return invoke('autolaunch_set', { enabled: !!enabled }); }
    },

    app: {
      notify: function (title, body) { return invoke('app_notify', { title: String(title || 'E.V.A'), body: String(body || '') }); },
      version: function () { return invoke('app_version'); },
      platform: function () { return invoke('app_platform'); },
      name: function () { return Promise.resolve('EVA Assistant'); },
      path: function () { return invoke('app_path'); },
      quit: function () { return invoke('app_quit'); }
    },

    onNavigate: function (cb) { return listen('navigate', cb); },
    onNewChat: function (cb) { return listen('new-chat', cb); },
    onWakeWordCommand: function (cb) { return listen('wakeword:command', cb); },
    onAuthCallback: function (cb) { return listen('auth:callback', cb); },
    onPuterCallback: function (cb) { return listen('puter:callback', cb); },
    onSplashStatus: function (cb) { return listen('splash:status', cb); },
    onSplashDone: function (cb) { return listen('splash:done', cb); },
    isWindowVisible: function () { return invoke('window_is_visible'); },
    onWindowVisibility: function (cb) { return listen('window:visibility', cb); },
    openExternal: function (url) { return invoke('shell_open_external', { url: String(url || '') }); },
    exchangeToken: function (refreshToken, apiKey) { return invoke('auth_exchange_token', { refreshToken: String(refreshToken || ''), apiKey: String(apiKey || '') }); },
    openAuthWindow: function (url) { return invoke('shell_open_external', { url: String(url || '') }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);

