#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOBILE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(MOBILE_ROOT, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'package.json'), 'utf8'));

function versionToCode(ver) {
  const parts = String(ver || '1.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const major = Math.max(0, Math.min(99, parts[0] || 1));
  const minor = Math.max(0, Math.min(99, parts[1] || 0));
  const patch = Math.max(0, Math.min(99, parts[2] || 0));
  return major * 10000 + minor * 100 + patch;
}

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.REQUEST_INSTALL_PACKAGES'
];

// 1. Patch AndroidManifest.xml with required permissions + eva-mobile:// deep-link
const manifestPath = path.join(MOBILE_ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  for (const perm of REQUIRED_PERMISSIONS) {
    if (!manifest.includes(perm)) {
      manifest = manifest.replace(
        '<application',
        `    <uses-permission android:name="${perm}" />\n\n    <application`
      );
    }
  }
  if (!manifest.includes('android:scheme="eva-mobile"')) {
    const deepLinkFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="eva-mobile" />
            </intent-filter>`;
    manifest = manifest.replace('</activity>', `${deepLinkFilter}\n        </activity>`);
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[eva-mobile] AndroidManifest.xml permissions & eva-mobile:// deep-link configured');
} else {
  console.log('[eva-mobile] AndroidManifest.xml not present yet (run cap add android first)');
}

// 2. Copy real E.V.A icon into mipmap densities + notification smallIcon + dark adaptive background
const resRoot = path.join(MOBILE_ROOT, 'android', 'app', 'src', 'main', 'res');
const evaIconSrc = path.join(REPO_ROOT, 'EVA_V4_fixed_v4', 'assets', 'images', 'eva-icon.png');
if (fs.existsSync(resRoot) && fs.existsSync(evaIconSrc)) {
  const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const d of densities) {
    const dir = path.join(resRoot, d);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(evaIconSrc, path.join(dir, name));
    }
  }
  const drawableDir = path.join(resRoot, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.copyFileSync(evaIconSrc, path.join(drawableDir, 'ic_stat_eva.png'));

  const valuesDir = path.join(resRoot, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#111113</color>\n</resources>\n`,
    'utf8'
  );
  console.log('[eva-mobile] Real E.V.A launcher icon, dark background & ic_stat_eva copied');
}

// 3. Sync versionName & versionCode in android/app/build.gradle
const gradlePath = path.join(MOBILE_ROOT, 'android', 'app', 'build.gradle');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  const rawVer = process.env.EVA_APK_VERSION || PKG.version || '1.0.0';
  const vName = String(rawVer).replace(/^v/i, '');
  const vCode = versionToCode(vName);
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${vCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${vName}"`);
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(`[eva-mobile] build.gradle synced to versionName="${vName}", versionCode=${vCode}`);
}

// 4. Extend BridgeWebChromeClient so both file pickers and mic/camera grants work seamlessly
const mainActivityPath = path.join(
  MOBILE_ROOT,
  'android',
  'app',
  'src',
  'main',
  'java',
  'fr',
  'astraltechnologie',
  'eva',
  'MainActivity.java'
);
if (fs.existsSync(mainActivityPath)) {
  const javaCode = `package fr.astraltechnologie.eva;

import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            wv.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                }
            });
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, javaCode, 'utf8');
  console.log('[eva-mobile] MainActivity.java BridgeWebChromeClient mic/camera grant configured');
}
