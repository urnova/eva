#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOBILE_ROOT = path.resolve(__dirname, '..');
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

// 1. Patch AndroidManifest.xml with required permissions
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
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[eva-mobile] AndroidManifest.xml permissions configured');
} else {
  console.log('[eva-mobile] AndroidManifest.xml not present yet (run cap add android first)');
}

// 2. Sync versionName & versionCode in android/app/build.gradle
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

// 3. Extend BridgeWebChromeClient so both file pickers and mic/camera grants work seamlessly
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
