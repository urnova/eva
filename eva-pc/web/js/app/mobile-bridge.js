/* ═══════════════════════════════════════════════════════════════════════
   E.V.A — CAPACITOR ANDROID MOBILE BRIDGE
   No-op strict sur navigateur Web et Desktop PC/Electron/Tauri.
   Sur l'APK Android Capacitor :
   - StatusBar sombre #111113
   - Permissions Push & LocalNotifications + stockage token Firestore
   - Vérification automatique des mises à jour APK sur GitHub Releases
   ═══════════════════════════════════════════════════════════════════════ */
(function (w) {
  'use strict';

  function isNativeAndroid() {
    try {
      return !!(
        w.Capacitor &&
        typeof w.Capacitor.isNativePlatform === 'function' &&
        w.Capacitor.isNativePlatform()
      );
    } catch (_) {
      return false;
    }
  }

  function compareSemver(a, b) {
    var pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    var pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    for (var i = 0; i < 3; i++) {
      var da = pa[i] || 0;
      var db = pb[i] || 0;
      if (da > db) return 1;
      if (da < db) return -1;
    }
    return 0;
  }

  function findApkAsset(release) {
    if (!release || release.draft) return null;
    var assets = Array.isArray(release.assets) ? release.assets : [];
    var apk = assets.find(function (a) { return a && /\.apk$/i.test(a.name || '') && a.browser_download_url; });
    if (!apk || !release.tag_name) return null;
    return { tag: release.tag_name, url: apk.browser_download_url, name: apk.name || '' };
  }

  function showUpdateBanner(tag, apkUrl) {
    if (!w.document || !w.document.body || w.document.getElementById('evaMobileUpdateBanner')) return;
    var bar = w.document.createElement('div');
    bar.id = 'evaMobileUpdateBanner';
    bar.setAttribute('role', 'status');
    bar.style.cssText =
      'position:fixed;left:12px;right:12px;bottom:14px;z-index:99999;' +
      'display:flex;align-items:center;justify-content:space-between;gap:10px;' +
      'padding:11px 14px;border-radius:14px;background:#18181c;' +
      'border:1px solid rgba(0,212,255,0.45);box-shadow:0 12px 32px rgba(0,0,0,0.55);' +
      'color:#f4f4f6;font-size:13px;font-family:system-ui,-apple-system,sans-serif;';
    var isEn = !!(w.EVAI18n && typeof w.EVAI18n.getLang === 'function' && w.EVAI18n.getLang() === 'en');
    var msg = isEn
      ? ('E.V.A Android update available (' + tag + ')')
      : ('Mise à jour E.V.A Android disponible (' + tag + ')');
    var btnLbl = isEn ? 'Download' : 'Télécharger';

    var textSpan = w.document.createElement('span');
    textSpan.textContent = msg;
    bar.appendChild(textSpan);

    var actions = w.document.createElement('div');
    actions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-shrink:0;';

    var dl = w.document.createElement('a');
    dl.href = apkUrl;
    dl.target = '_blank';
    dl.rel = 'noopener noreferrer';
    dl.textContent = btnLbl;
    dl.style.cssText =
      'padding:6px 12px;border-radius:9px;background:#00d4ff;color:#05131a;' +
      'font-weight:700;text-decoration:none;font-size:12px;';
    dl.onclick = function (ev) {
      var Browser = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.Browser;
      if (Browser && typeof Browser.open === 'function') {
        ev.preventDefault();
        Browser.open({ url: apkUrl }).catch(function () {});
      }
    };
    actions.appendChild(dl);

    var close = w.document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.style.cssText = 'background:none;border:none;color:#9ca3af;font-size:14px;cursor:pointer;padding:2px 4px;';
    close.onclick = function () { if (bar.parentNode) bar.parentNode.removeChild(bar); };
    actions.appendChild(close);

    bar.appendChild(actions);
    w.document.body.appendChild(bar);
  }

  async function saveFcmToken(token) {
    if (!token || !w.S || !w.S.user || !w.S.user.uid || !w.db) return;
    try {
      var ref = w.db.collection('users').doc(w.S.user.uid);
      var fv = w.firebase && w.firebase.firestore && w.firebase.firestore.FieldValue;
      if (fv && typeof fv.arrayUnion === 'function') {
        await ref.set({ fcmTokens: fv.arrayUnion(token) }, { merge: true });
      }
    } catch (_) {}
  }

  async function checkApkUpdate(currentVersion, force) {
    try {
      if (!force && w.sessionStorage && w.sessionStorage.getItem('eva_apk_update_checked')) return null;
      if (!force && w.sessionStorage) w.sessionStorage.setItem('eva_apk_update_checked', '1');

      var found = null;
      var resp = await w.fetch('https://api.github.com/repos/urnova/eva/releases/latest');
      if (resp && resp.ok) {
        found = findApkAsset(await resp.json());
      }
      if (!found) {
        var listResp = await w.fetch('https://api.github.com/repos/urnova/eva/releases?per_page=10');
        if (listResp && listResp.ok) {
          var list = await listResp.json();
          if (Array.isArray(list)) {
            for (var i = 0; i < list.length; i++) {
              var cand = findApkAsset(list[i]);
              if (cand) { found = cand; break; }
            }
          }
        }
      }
      if (!found) return null;
      if (compareSemver(found.tag, currentVersion) > 0) {
        showUpdateBanner(found.tag, found.url);
        return { updateAvailable: true, tag: found.tag, url: found.url };
      }
      return { updateAvailable: false, tag: found.tag };
    } catch (_) {
      return null;
    }
  }

  async function getCurrentAppVersion() {
    var plugins = (w.Capacitor && w.Capacitor.Plugins) || {};
    try {
      if (plugins.App && typeof plugins.App.getInfo === 'function') {
        var info = await plugins.App.getInfo();
        if (info && info.version) return info.version;
      }
    } catch (_) {}
    return '0.0.0';
  }

  async function checkNow() {
    var ver = await getCurrentAppVersion();
    return checkApkUpdate(ver, true);
  }

  async function initMobileBridge() {
    if (!isNativeAndroid()) return false;
    var plugins = (w.Capacitor && w.Capacitor.Plugins) || {};

    try {
      if (plugins.StatusBar && typeof plugins.StatusBar.setBackgroundColor === 'function') {
        await plugins.StatusBar.setBackgroundColor({ color: '#111113' });
      }
      if (plugins.StatusBar && typeof plugins.StatusBar.setStyle === 'function') {
        await plugins.StatusBar.setStyle({ style: 'DARK' });
      }
    } catch (_) {}

    try {
      if (plugins.LocalNotifications && typeof plugins.LocalNotifications.requestPermissions === 'function') {
        await plugins.LocalNotifications.requestPermissions();
      }
      if (plugins.PushNotifications && typeof plugins.PushNotifications.requestPermissions === 'function') {
        var perm = await plugins.PushNotifications.requestPermissions();
        if (perm && perm.receive === 'granted') {
          if (typeof plugins.PushNotifications.addListener === 'function') {
            plugins.PushNotifications.addListener('registration', function (ev) {
              if (ev && ev.value) saveFcmToken(ev.value);
            });
          }
          if (typeof plugins.PushNotifications.register === 'function') {
            await plugins.PushNotifications.register();
          }
        }
      }
    } catch (_) {}

    var curVer = await getCurrentAppVersion();
    await checkApkUpdate(curVer, false);
    return true;
  }

  w.evaMobileNotify = async function (title, body) {
    if (!isNativeAndroid()) return false;
    var LN = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.LocalNotifications;
    if (!LN || typeof LN.schedule !== 'function') return false;
    try {
      await LN.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2147483647),
          title: String(title || 'E.V.A'),
          body: String(body || ''),
          schedule: { at: new Date(Date.now() + 200) }
        }]
      });
      return true;
    } catch (_) {
      return false;
    }
  };

  w.EVAMobile = {
    isNativeAndroid: isNativeAndroid,
    compareSemver: compareSemver,
    checkApkUpdate: checkApkUpdate,
    checkNow: checkNow,
    showUpdateBanner: showUpdateBanner,
    init: initMobileBridge
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = w.EVAMobile;
  }

  if (isNativeAndroid() && w.document) {
    if (w.document.readyState === 'loading') {
      w.document.addEventListener('DOMContentLoaded', function () { initMobileBridge(); });
    } else {
      initMobileBridge();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
