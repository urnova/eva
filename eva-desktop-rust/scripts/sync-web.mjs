#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUST_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(RUST_ROOT, '..');
const SRC_WEB = path.join(REPO_ROOT, 'eva-pc', 'web');
const DST_WEB = path.join(RUST_ROOT, 'web-dist');
const BRIDGE_SRC = path.join(RUST_ROOT, 'bridge', 'tauri-bridge.js');
const ICONS_SRC = path.join(REPO_ROOT, 'eva-pc', 'public');
const ICONS_DST = path.join(RUST_ROOT, 'src-tauri', 'icons');
const SCRIPTS_SRC = path.join(REPO_ROOT, 'eva-pc', 'scripts');
const SCRIPTS_DST = path.join(DST_WEB, 'scripts');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '__pycache__' || entry.name === 'patches') continue;
    if (entry.name.endsWith('.pyc') || entry.name.endsWith('.pyo')) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function injectBridge(htmlPath) {
  if (!fs.existsSync(htmlPath)) return;
  let html = fs.readFileSync(htmlPath, 'utf8');
  if (html.includes('/js/tauri-bridge.js')) return;
  const tag = '<script src="/js/tauri-bridge.js"></script>\n';
  if (html.includes('<script src="/js/pc-bridge.js"></script>')) {
    html = html.replace(
      '<script src="/js/pc-bridge.js"></script>',
      tag + '<script src="/js/pc-bridge.js"></script>'
    );
  } else if (html.includes('</head>')) {
    html = html.replace('</head>', tag + '</head>');
  }
  fs.writeFileSync(htmlPath, html, 'utf8');
}

// 1. Rebuild clean web-dist from eva-pc/web (never mutates eva-pc/web)
if (fs.existsSync(DST_WEB)) {
  fs.rmSync(DST_WEB, { recursive: true, force: true });
}
copyDir(SRC_WEB, DST_WEB);

// 2. Copy Python Whisper script so Rust backend can locate it cleanly
if (fs.existsSync(path.join(SCRIPTS_SRC, 'eva_whisper_service.py'))) {
  fs.mkdirSync(SCRIPTS_DST, { recursive: true });
  fs.copyFileSync(
    path.join(SCRIPTS_SRC, 'eva_whisper_service.py'),
    path.join(SCRIPTS_DST, 'eva_whisper_service.py')
  );
}

// 3. Copy & inject tauri-bridge.js before pc-bridge.js
const bridgeDst = path.join(DST_WEB, 'js', 'tauri-bridge.js');
fs.mkdirSync(path.dirname(bridgeDst), { recursive: true });
fs.copyFileSync(BRIDGE_SRC, bridgeDst);
injectBridge(path.join(DST_WEB, 'chat.html'));
injectBridge(path.join(DST_WEB, 'app-login.html'));

// 4. Sync Tauri icons from eva-pc/public
fs.mkdirSync(ICONS_DST, { recursive: true });
const pngSrc = path.join(ICONS_SRC, 'eva-icon.png');
const icoSrc = path.join(ICONS_SRC, 'installer-icon.ico');
if (fs.existsSync(pngSrc)) {
  fs.copyFileSync(pngSrc, path.join(ICONS_DST, 'icon.png'));
  fs.copyFileSync(pngSrc, path.join(ICONS_DST, '32x32.png'));
  fs.copyFileSync(pngSrc, path.join(ICONS_DST, '128x128.png'));
  fs.copyFileSync(pngSrc, path.join(ICONS_DST, '128x128@2x.png'));
}
if (fs.existsSync(icoSrc)) {
  fs.copyFileSync(icoSrc, path.join(ICONS_DST, 'icon.ico'));
}

console.log('[eva-desktop-rust] Synced eva-pc/web -> web-dist & injected tauri-bridge.js');

