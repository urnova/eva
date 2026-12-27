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

// 2. Copy properly padded adaptive/legacy launcher icons + monochrome notification icon
const resRoot = path.join(MOBILE_ROOT, 'android', 'app', 'src', 'main', 'res');
const resourcesDir = path.join(MOBILE_ROOT, 'resources');
const fgSrc = path.join(resourcesDir, 'icon-foreground.png');
const legacySrc = path.join(resourcesDir, 'icon-legacy.png');
const statSrc = path.join(resourcesDir, 'ic-stat-eva.png');
if (fs.existsSync(resRoot) && fs.existsSync(fgSrc) && fs.existsSync(legacySrc) && fs.existsSync(statSrc)) {
  const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const d of densities) {
    const dir = path.join(resRoot, d);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(legacySrc, path.join(dir, 'ic_launcher.png'));
    fs.copyFileSync(legacySrc, path.join(dir, 'ic_launcher_round.png'));
    fs.copyFileSync(fgSrc, path.join(dir, 'ic_launcher_foreground.png'));
    const bgPng = path.join(dir, 'ic_launcher_background.png');
    if (fs.existsSync(bgPng)) fs.unlinkSync(bgPng);
  }
  const anyDpiDir = path.join(resRoot, 'mipmap-anydpi-v26');
  fs.mkdirSync(anyDpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  const drawableDir = path.join(resRoot, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.copyFileSync(statSrc, path.join(drawableDir, 'ic_stat_eva.png'));

  const valuesDir = path.join(resRoot, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#111113</color>\n</resources>\n`,
    'utf8'
  );
  console.log('[eva-mobile] Centered adaptive/legacy E.V.A icons, dark background & monochrome ic_stat_eva configured');
}

// 3. Ensure file_paths.xml exposes external-cache-path for in-app APK updates
const filePathsXml = path.join(resRoot, 'xml', 'file_paths.xml');
if (fs.existsSync(filePathsXml)) {
  let xml = fs.readFileSync(filePathsXml, 'utf8');
  if (!xml.includes('external-cache-path')) {
    xml = xml.replace(
      '</paths>',
      '    <external-cache-path name="eva_external_cache" path="." />\n</paths>'
    );
    fs.writeFileSync(filePathsXml, xml, 'utf8');
    console.log('[eva-mobile] file_paths.xml updated with external-cache-path');
  }
}

// 4. Sync versionName & versionCode in android/app/build.gradle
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

// 5. Generate EvaUpdaterPlugin.java (in-app APK downloader + Android installer intent) & clean MainActivity.java
const javaPkgDir = path.join(
  MOBILE_ROOT,
  'android',
  'app',
  'src',
  'main',
  'java',
  'fr',
  'astraltechnologie',
  'eva'
);
if (fs.existsSync(javaPkgDir)) {
  const updaterJava = `package fr.astraltechnologie.eva;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "EvaUpdater")
public class EvaUpdaterPlugin extends Plugin {
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    private boolean isAllowedUrl(String url) {
        if (url == null) return false;
        String u = url.trim();
        return u.startsWith("https://github.com/urnova/eva/")
            || u.startsWith("https://objects.githubusercontent.com/")
            || u.startsWith("https://release-assets.githubusercontent.com/");
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (!isAllowedUrl(rawUrl)) {
            call.reject("URL de mise a jour non autorisee");
            return;
        }
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            JSObject out = new JSObject();
            out.put("needsPermission", true);
            call.resolve(out);
            return;
        }

        EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = rawUrl;
                int redirects = 0;
                while (redirects < 10) {
                    if (!isAllowedUrl(currentUrl)) {
                        throw new SecurityException("Redirection non autorisee");
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "EVA-Android-Updater/1.0");
                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) {
                            throw new IllegalStateException("Redirection sans location");
                        }
                        currentUrl = new URL(new URL(currentUrl), loc).toString();
                        redirects++;
                        continue;
                    }
                    if (code != 200) {
                        throw new IllegalStateException("HTTP " + code);
                    }
                    break;
                }

                long total = conn.getContentLengthLong();
                File cacheDir = ctx.getExternalCacheDir();
                if (cacheDir == null) cacheDir = ctx.getCacheDir();
                File outFile = new File(cacheDir, "eva-update.apk");
                if (outFile.exists()) outFile.delete();

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream fos = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    long downloaded = 0;
                    int n;
                    int lastPct = -1;
                    while ((n = in.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        downloaded += n;
                        int pct = total > 0 ? (int) Math.min(100, (downloaded * 100L) / total) : -1;
                        if (pct != lastPct && (pct == 100 || pct < 0 || pct % 2 == 0)) {
                            lastPct = pct;
                            JSObject ev = new JSObject();
                            ev.put("progress", pct);
                            ev.put("downloadedBytes", downloaded);
                            ev.put("totalBytes", total);
                            notifyListeners("downloadProgress", ev);
                        }
                    }
                    fos.flush();
                }

                Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("started", true);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Echec mise a jour APK: " + ex.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'EvaUpdaterPlugin.java'), updaterJava, 'utf8');

  const mainJava = `package fr.astraltechnologie.eva;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EvaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
  fs.writeFileSync(path.join(javaPkgDir, 'MainActivity.java'), mainJava, 'utf8');
  console.log('[eva-mobile] EvaUpdaterPlugin.java & clean MainActivity.java configured');
}
