/* ═══════════════════════════════════════════════════════════════════════
   EVA — PWA RUNTIME, STANDALONE DETECTION & CLEAN MOBILE INSTALL PROMPT
   ═══════════════════════════════════════════════════════════════════════ */
(function(w) {
  'use strict';

  var DISMISS_KEY = 'eva_pwa_prompt_dismissed_at';
  var _deferredPrompt = null;

  function isElectronEnv() {
    return typeof w.eva !== 'undefined' && !!(w.eva && w.eva.isElectron);
  }

  function isStandalonePwa() {
    if (isElectronEnv()) return false;
    try {
      if (w.matchMedia && (w.matchMedia('(display-mode: standalone)').matches || w.matchMedia('(display-mode: fullscreen)').matches)) {
        return true;
      }
      if (w.navigator && w.navigator.standalone === true) return true;
      if (document.referrer && document.referrer.indexOf('android-app://') === 0) return true;
      if (w.location && w.location.search && w.location.search.indexOf('source=pwa') !== -1) return true;
    } catch(_) {}
    return false;
  }

  function isMobileDevice() {
    var ua = (w.navigator && w.navigator.userAgent) || '';
    return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || w.innerWidth <= 820;
  }

  function isIosSafari() {
    var ua = (w.navigator && w.navigator.userAgent) || '';
    return /iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS/i.test(ua);
  }

  function applyPwaEnvironment() {
    if (isElectronEnv()) return;
    var pwa = isStandalonePwa();
    if (pwa) {
      document.documentElement.classList.add('eva-pwa');
      var pill = document.getElementById('sbPlatformPill');
      if (pill) pill.textContent = 'PWA';
      var b = document.getElementById('evaPwaInstallBar');
      if (b) b.remove();
    } else {
      document.documentElement.classList.remove('eva-pwa');
    }
    w._isEvaPwa = pwa;
  }

  function registerServiceWorker() {
    if (isElectronEnv()) return;
    if (w.location && w.location.protocol === 'file:') return;
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js').catch(function() {});
    }
  }

  function showInstallBanner(iosMode) {
    if (isElectronEnv() || isStandalonePwa() || !isMobileDevice()) return;
    try {
      var ts = parseInt(localStorage.getItem(DISMISS_KEY) || '0', 10);
      if (ts && (Date.now() - ts) < 7 * 24 * 3600 * 1000) return;
    } catch(_) {}
    if (document.getElementById('evaPwaInstallBar')) return;

    var bar = document.createElement('div');
    bar.id = 'evaPwaInstallBar';
    bar.className = 'eva-pwa-banner';
    bar.innerHTML =
      '<div class="eva-pwa-icon"><img src="/assets/images/eva-icon.png" alt="EVA"></div>' +
      '<div class="eva-pwa-copy">' +
        '<div class="eva-pwa-title">Installer l\'application E.V.A</div>' +
        '<div class="eva-pwa-sub">' + (iosMode ? 'Touchez Partager puis « Sur l\'écran d\'accueil »' : 'Accès plein écran, rapide & optimisé mobile') + '</div>' +
      '</div>' +
      (iosMode ? '' : '<button type="button" class="eva-pwa-cta" id="evaPwaInstallBtn">Installer</button>') +
      '<button type="button" class="eva-pwa-close" id="evaPwaCloseBtn" aria-label="Plus tard">✕</button>';

    document.body.appendChild(bar);
    var closeBtn = document.getElementById('evaPwaCloseBtn');
    if (closeBtn) {
      closeBtn.onclick = function() {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch(_) {}
        bar.remove();
      };
    }
    var instBtn = document.getElementById('evaPwaInstallBtn');
    if (instBtn) {
      instBtn.onclick = async function() {
        if (!_deferredPrompt) return;
        _deferredPrompt.prompt();
        try { await _deferredPrompt.userChoice; } catch(_) {}
        _deferredPrompt = null;
        bar.remove();
      };
    }
  }

  applyPwaEnvironment();
  registerServiceWorker();

  if (w.matchMedia) {
    try {
      var mq = w.matchMedia('(display-mode: standalone)');
      if (mq && mq.addEventListener) mq.addEventListener('change', applyPwaEnvironment);
    } catch(_) {}
  }

  w.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    _deferredPrompt = e;
    if (isMobileDevice() && !isStandalonePwa()) {
      setTimeout(function() { showInstallBanner(false); }, 1800);
    }
  });

  w.addEventListener('appinstalled', function() {
    _deferredPrompt = null;
    applyPwaEnvironment();
    if (w.toast) w.toast('E.V.A installée en mode application ✓', 'success');
  });

  document.addEventListener('DOMContentLoaded', function() {
    applyPwaEnvironment();
    if (!isElectronEnv() && !isStandalonePwa() && isIosSafari()) {
      setTimeout(function() { showInstallBanner(true); }, 2500);
    }
  });

  w.EVAPwa = {
    isPwa: isStandalonePwa,
    promptInstall: async function() {
      if (_deferredPrompt) {
        _deferredPrompt.prompt();
        await _deferredPrompt.userChoice;
        _deferredPrompt = null;
        return true;
      }
      return false;
    }
  };
})(window);
