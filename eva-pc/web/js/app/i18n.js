/* ═══════════════════════════════════════════════════════════════════════
   E.V.A — INTERFACE INTERNATIONALIZATION (FR / EN)
   Par défaut : Français ('fr'). Option 'auto' suit la langue du navigateur.
   Traduit dynamiquement toute l'interface (Web, Mobile, Desktop PC) sans
   modifier la langue de réponse IA choisie séparément (profile.lang).
   ═══════════════════════════════════════════════════════════════════════ */
(function (w) {
  'use strict';

  var STORAGE_KEY = 'eva_ui_lang';
  var _pref = 'fr';
  try {
    var saved = w.localStorage ? w.localStorage.getItem(STORAGE_KEY) : null;
    if (saved === 'fr' || saved === 'en' || saved === 'auto') _pref = saved;
  } catch (_) {}

  var DICT = {
    fr: {
      // Sidebar
      'nav.section': 'Navigation',
      'nav.chat': 'Chat',
      'nav.notes': 'Notes',
      'nav.calendar': 'Agenda',
      'nav.mail': 'Mails',
      'nav.drive': 'Drive',
      'nav.cloudworks': 'Cloud Works',
      'nav.admin': '⬥ Admin',
      'nav.reports': 'Rapports',
      'nav.visionRepair': 'Vision Réparation',
      'nav.visionAssist': 'Vision Assistance',
      'nav.conversations': 'Conversations',
      'nav.new': 'Nouveau',
      'nav.tabChats': 'Chats',
      'nav.tabVocal': 'Vocal',
      'nav.searchPlaceholder': 'Rechercher...',
      'nav.emptyConvs': 'Aucune conversation',
      'nav.settings': 'Paramètres',
      'nav.report': 'Signaler un problème',
      'nav.about': "À propos d'EVA",
      'nav.signOut': 'Déconnexion',
      'nav.signOutConfirm': 'Se déconnecter de E.V.A ?',

      // Header & Composer
      'hdr.newConv': 'Nouvelle conversation',
      'hdr.online': 'EN LIGNE',
      'composer.placeholder': 'Message à Eva...',
      'composer.disclaimer': 'E.V.A peut faire des erreurs · Vérifiez les informations importantes',
      'composer.live': 'Live',
      'composer.tone.normal': 'Normal',
      'composer.tone.professional': 'Professionnel',
      'composer.tone.friendly': 'Amical',
      'composer.tone.code': 'Code',
      'composer.tone.creative': 'Créatif',
      'composer.tone.trading': 'Trading',
      'composer.tools.deepSearch': 'Recherche approfondie',
      'composer.tools.tts': 'Voix (TTS)',
      'composer.tools.wake': 'Hey EVA (micro continu)',
      'composer.tools.geo': 'Ma position (Météo)',
      'composer.tools.voiceSettings': 'Paramètres voix & audio',
      'composer.tools.connectors': 'Connecteurs & MCP',

      // Settings nav
      'settings.title': 'PARAMÈTRES',
      'settings.profile': 'Profil',
      'settings.appearance': 'Apparence',
      'settings.ai': 'IA',
      'settings.usage': 'Utilisation',
      'settings.connectors': 'Connecteurs',
      'settings.voice': 'Voix',
      'settings.account': 'Compte & Sessions',
      'settings.brain': 'Cerveau',
      'settings.notifications': 'Notifications',
      'settings.dev': 'Accès & Clés Astral',
      'settings.experimental': 'Expérimental',

      // Views
      'view.notes.title': 'NOTES',
      'view.notes.sub': 'Vos notes personnelles synchronisées',
      'view.notes.new': '+ Note',
      'view.calendar.title': 'AGENDA',
      'view.calendar.sub': 'Agenda E.V.A natif & synchronisation Google Agenda',
      'view.calendar.today': "Aujourd'hui",
      'view.calendar.newEvent': '+ Événement',
      'view.calendar.allEvents': 'TOUS LES ÉVÉNEMENTS',
      'view.mail.title': 'MAILS',
      'view.mail.sub': 'Gmail & Astral Mail (@astraltechnologie.fr) — templates officiels & confirmation humaine',
      'view.mail.sync': '↻ Synchroniser',
      'view.mail.new': '+ Nouveau mail',
      'view.drive.title': 'DRIVE',
      'view.drive.sub': 'Fichiers & documents Google Drive connectés à E.V.A',
      'view.reports.title': 'RAPPORTS',
      'view.reports.sub': 'Signalements, bugs et suggestions utilisateurs',
      'view.reports.refresh': '↻ Actualiser',
      'view.cw.sub': 'Pilotez vos postes Windows synchronisés en temps réel',

      // Profile & Locations
      'profile.uiLang': "Langue de l'interface",
      'profile.respLang': "Langue de réponse d'E.V.A",
      'profile.homeCity': 'Ville domicile',
      'profile.workCity': 'Ville travail / boulot',
      'profile.addLocation': '+ Ajouter un lieu',
      'profile.autoLoc': 'Position automatique',
      'profile.locHint': "Si la position et les lieux sont vides, E.V.A vous demandera la ville. Sinon, elle affiche la météo de chaque lieu enregistré.",

      // Weather
      'wx.place.current': 'Position actuelle',
      'wx.place.home': 'Domicile',
      'wx.place.work': 'Travail',
      'wx.feelsLike': 'Ressenti',
      'wx.wind': 'Vent',
      'wx.humidity': 'Humidité',

      // Brain
      'brain.title': 'Cerveau & Mémoire Évolutive',
      'brain.sub': 'Votre mémoire personnelle : E.V.A y retient vos proches, goûts et projets importants. Touchez un nœud pour voir ou modifier.',
      'brain.addMemory': '+ Ajouter un souvenir',
      'brain.search': 'Rechercher un souvenir...',
      'brain.all': 'Tous',
      'brain.people': 'Proches',
      'brain.projects': 'Projets',
      'brain.places': 'Lieux',
      'brain.tastes': 'Goûts',
      'brain.other': 'Autres',
      'brain.you': 'Vous',

      // Calendar days
      'cal.days': ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM']
    },
    en: {
      // Sidebar
      'nav.section': 'Navigation',
      'nav.chat': 'Chat',
      'nav.notes': 'Notes',
      'nav.calendar': 'Calendar',
      'nav.mail': 'Mail',
      'nav.drive': 'Drive',
      'nav.cloudworks': 'Cloud Works',
      'nav.admin': '⬥ Admin',
      'nav.reports': 'Reports',
      'nav.visionRepair': 'Vision Repair',
      'nav.visionAssist': 'Vision Assist',
      'nav.conversations': 'Conversations',
      'nav.new': 'New',
      'nav.tabChats': 'Chats',
      'nav.tabVocal': 'Voice',
      'nav.searchPlaceholder': 'Search...',
      'nav.emptyConvs': 'No conversations yet',
      'nav.settings': 'Settings',
      'nav.report': 'Report a problem',
      'nav.about': 'About E.V.A',
      'nav.signOut': 'Sign out',
      'nav.signOutConfirm': 'Sign out of E.V.A?',

      // Header & Composer
      'hdr.newConv': 'New conversation',
      'hdr.online': 'ONLINE',
      'composer.placeholder': 'Message E.V.A...',
      'composer.disclaimer': 'E.V.A can make mistakes · Check important information',
      'composer.live': 'Live',
      'composer.tone.normal': 'Normal',
      'composer.tone.professional': 'Professional',
      'composer.tone.friendly': 'Friendly',
      'composer.tone.code': 'Code',
      'composer.tone.creative': 'Creative',
      'composer.tone.trading': 'Trading',
      'composer.tools.deepSearch': 'Deep search',
      'composer.tools.tts': 'Voice (TTS)',
      'composer.tools.wake': 'Hey EVA (continuous mic)',
      'composer.tools.geo': 'My location (Weather)',
      'composer.tools.voiceSettings': 'Voice & audio settings',
      'composer.tools.connectors': 'Connectors & MCP',

      // Settings nav
      'settings.title': 'SETTINGS',
      'settings.profile': 'Profile',
      'settings.appearance': 'Appearance',
      'settings.ai': 'AI',
      'settings.usage': 'Usage',
      'settings.connectors': 'Connectors',
      'settings.voice': 'Voice',
      'settings.account': 'Account & Sessions',
      'settings.brain': 'Brain',
      'settings.notifications': 'Notifications',
      'settings.dev': 'Astral Access & Keys',
      'settings.experimental': 'Experimental',

      // Views
      'view.notes.title': 'NOTES',
      'view.notes.sub': 'Your synced personal notes',
      'view.notes.new': '+ Note',
      'view.calendar.title': 'CALENDAR',
      'view.calendar.sub': 'Native E.V.A calendar & Google Calendar sync',
      'view.calendar.today': 'Today',
      'view.calendar.newEvent': '+ Event',
      'view.calendar.allEvents': 'ALL EVENTS',
      'view.mail.title': 'MAIL',
      'view.mail.sub': 'Gmail & Astral Mail (@astraltechnologie.fr) — official templates & human confirmation',
      'view.mail.sync': '↻ Sync',
      'view.mail.new': '+ New email',
      'view.drive.title': 'DRIVE',
      'view.drive.sub': 'Google Drive files & documents connected to E.V.A',
      'view.reports.title': 'REPORTS',
      'view.reports.sub': 'User bug reports and suggestions',
      'view.reports.refresh': '↻ Refresh',
      'view.cw.sub': 'Control your synced Windows PCs in real time',

      // Profile & Locations
      'profile.uiLang': 'Interface language',
      'profile.respLang': 'E.V.A reply language',
      'profile.homeCity': 'Home city',
      'profile.workCity': 'Work city',
      'profile.addLocation': '+ Add a place',
      'profile.autoLoc': 'Automatic location',
      'profile.locHint': 'If location and saved places are empty, E.V.A asks for the city. Otherwise, she shows weather cards for every saved place.',

      // Weather
      'wx.place.current': 'Current location',
      'wx.place.home': 'Home',
      'wx.place.work': 'Work',
      'wx.feelsLike': 'Feels like',
      'wx.wind': 'Wind',
      'wx.humidity': 'Humidity',

      // Brain
      'brain.title': 'Brain & Evolutionary Memory',
      'brain.sub': 'Your personal memory graph: E.V.A remembers your loved ones, tastes and key projects. Tap a node to view or edit.',
      'brain.addMemory': '+ Add memory',
      'brain.search': 'Search memories...',
      'brain.all': 'All',
      'brain.people': 'People',
      'brain.projects': 'Projects',
      'brain.places': 'Places',
      'brain.tastes': 'Tastes',
      'brain.other': 'Other',
      'brain.you': 'You',

      // Calendar days
      'cal.days': ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
    }
  };

  function _detectBrowserLang() {
    var nl = '';
    try { nl = (w.navigator && (w.navigator.language || w.navigator.userLanguage)) || ''; } catch (_) {}
    return /^en\b/i.test(nl) ? 'en' : 'fr';
  }

  function getPref() {
    return _pref;
  }

  function getLang() {
    if (_pref === 'auto') return _detectBrowserLang();
    return _pref === 'en' ? 'en' : 'fr';
  }

  function t(key, fallback) {
    var lang = getLang();
    if (DICT[lang] && DICT[lang][key] !== undefined) return DICT[lang][key];
    if (DICT.fr[key] !== undefined) return DICT.fr[key];
    return fallback !== undefined ? fallback : key;
  }

  function _setText(el, val) {
    if (!el || val === undefined || val === null) return;
    el.textContent = val;
  }

  function _setNavItemLabel(sel, text) {
    var el = w.document && w.document.querySelector(sel);
    if (!el) return;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) {
        n.nodeValue = '\n        ' + text + '\n      ';
        return;
      }
    }
  }

  function applyToDom() {
    var doc = w.document;
    if (!doc) return;
    var lang = getLang();
    if (doc.documentElement) doc.documentElement.setAttribute('lang', lang);

    // Attributs explicites data-i18n*
    if (typeof doc.querySelectorAll === 'function') {
      doc.querySelectorAll('[data-i18n]').forEach(function (el) {
        var k = el.getAttribute('data-i18n');
        if (k) el.textContent = t(k, el.textContent);
      });
      doc.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
        var k = el.getAttribute('data-i18n-placeholder');
        if (k) el.setAttribute('placeholder', t(k, el.getAttribute('placeholder') || ''));
      });
      doc.querySelectorAll('[data-i18n-title]').forEach(function (el) {
        var k = el.getAttribute('data-i18n-title');
        if (k) el.setAttribute('title', t(k, el.getAttribute('title') || ''));
      });
    }

    // Mapping automatique des éléments principaux de chat.html (Web & PC)
    if (doc.getElementById('sidebar')) {
      var navLabels = doc.querySelectorAll('.sb-nav-label');
      if (navLabels[0]) _setText(navLabels[0], t('nav.section'));
      var goldLbl = doc.querySelector('.sb-nav-label.gold-label');
      if (goldLbl) _setText(goldLbl, t('nav.admin'));

      _setNavItemLabel('.nav-item[data-view="chat"]', t('nav.chat'));
      _setNavItemLabel('.nav-item[data-view="notes"]', t('nav.notes'));
      _setNavItemLabel('.nav-item[data-view="calendar"]', t('nav.calendar'));
      _setNavItemLabel('.nav-item[data-view="mail"]', t('nav.mail'));
      _setNavItemLabel('.nav-item[data-view="drive"]', t('nav.drive'));
      _setNavItemLabel('.nav-item[data-view="cloudworks"]', t('nav.cloudworks'));
      _setNavItemLabel('.nav-item[data-view="reports"]', t('nav.reports'));
      _setNavItemLabel('.nav-item[data-view="visionRepair"]', t('nav.visionRepair'));
      _setNavItemLabel('.nav-item[data-view="visionAssist"]', t('nav.visionAssist'));

      var convLbl = doc.querySelector('.conv-label');
      if (convLbl) _setText(convLbl, t('nav.conversations'));
      var newBtnSpan = doc.querySelector('#newConvBtn span');
      if (newBtnSpan) _setText(newBtnSpan, t('nav.new'));
      var tabChat = doc.getElementById('convTabChat');
      if (tabChat && tabChat.childNodes[0] && tabChat.childNodes[0].nodeType === 3) {
        tabChat.childNodes[0].nodeValue = t('nav.tabChats') + ' ';
      }
      var tabVoice = doc.getElementById('convTabVoice');
      if (tabVoice && tabVoice.childNodes[0] && tabVoice.childNodes[0].nodeType === 3) {
        tabVoice.childNodes[0].nodeValue = t('nav.tabVocal') + ' ';
      }
      var sInp = doc.getElementById('searchInput');
      if (sInp && sInp.setAttribute) sInp.setAttribute('placeholder', t('nav.searchPlaceholder'));
      var cEmpty = doc.querySelector('.conv-empty');
      if (cEmpty) _setText(cEmpty, t('nav.emptyConvs'));

      _setNavItemLabel('#settingsMenuBtn', t('nav.settings'));
      _setNavItemLabel('.user-menu button[onclick*="openReportModal"]', t('nav.report'));
      _setNavItemLabel('.user-menu button[onclick*="openAboutModal"]', t('nav.about'));
      _setNavItemLabel('#signOutBtn', t('nav.signOut'));

      var hdrTitle = doc.getElementById('convTitleHeader');
      if (hdrTitle && (!w.S || !w.S.convId)) _setText(hdrTitle, t('hdr.newConv'));
      var hdrTxt = doc.getElementById('evaHdrText');
      if (hdrTxt && (hdrTxt.textContent === 'EN LIGNE' || hdrTxt.textContent === 'ONLINE')) _setText(hdrTxt, t('hdr.online'));

      var mInp = doc.getElementById('msgInput');
      if (mInp && mInp.setAttribute) mInp.setAttribute('placeholder', t('composer.placeholder'));
      var disc = doc.querySelector('.input-disclaimer');
      if (disc) _setText(disc, t('composer.disclaimer'));
      var liveSp = doc.querySelector('#liveModeBtn span');
      if (liveSp) _setText(liveSp, t('composer.live'));

      // Tons
      doc.querySelectorAll('#toneDropdown .tone-option').forEach(function (opt) {
        var tk = opt.getAttribute && opt.getAttribute('data-tone');
        if (!tk) return;
        var lbl = t('composer.tone.' + tk);
        if (opt.dataset) opt.dataset.label = lbl;
        var sp = opt.querySelector('.tone-opt-label');
        if (sp) _setText(sp, lbl);
        if (w.S && w.S.tone === tk) {
          var activeLbl = doc.getElementById('toneSelectLabel');
          if (activeLbl) _setText(activeLbl, lbl);
        }
      });

      // Menu Outils composer
      var dsLbl = doc.querySelector('#deepSearchBtn .tone-opt-label');
      if (dsLbl) _setText(dsLbl, t('composer.tools.deepSearch'));
      var ttsLbl = doc.querySelector('#toolTtsBtn .tone-opt-label');
      if (ttsLbl) _setText(ttsLbl, t('composer.tools.tts'));
      var wakeLbl = doc.querySelector('#toolWakeBtn .tone-opt-label');
      if (wakeLbl) _setText(wakeLbl, t('composer.tools.wake'));
      var geoLbl = doc.querySelector('#toolGeoBtn .tone-opt-label');
      if (geoLbl) _setText(geoLbl, t('composer.tools.geo'));

      // Paramètres modal
      var mTitle = doc.querySelector('#settingsModal .modal-title');
      if (mTitle) _setText(mTitle, t('settings.title'));
      var secMap = {
        profile: 'settings.profile', appearance: 'settings.appearance', ai: 'settings.ai',
        usage: 'settings.usage', connectors: 'settings.connectors', voice: 'settings.voice',
        account: 'settings.account', brain: 'settings.brain', notifications: 'settings.notifications',
        dev: 'settings.dev', experimental: 'settings.experimental'
      };
      doc.querySelectorAll('.settings-nav[data-section]').forEach(function (btn) {
        var sk = btn.getAttribute('data-section');
        if (sk && secMap[sk]) _setNavItemLabel('.settings-nav[data-section="' + sk + '"]', t(secMap[sk]));
      });

      // Vues dédiées
      var setViewHdr = function (viewId, titleKey, subKey) {
        var vt = doc.querySelector('#' + viewId + ' .view-title');
        var vs = doc.querySelector('#' + viewId + ' .view-sub');
        if (vt && titleKey) _setText(vt, t(titleKey));
        if (vs && subKey) _setText(vs, t(subKey));
      };
      setViewHdr('viewNotes', 'view.notes.title', 'view.notes.sub');
      setViewHdr('viewCalendar', 'view.calendar.title', 'view.calendar.sub');
      setViewHdr('viewMail', 'view.mail.title', 'view.mail.sub');
      setViewHdr('viewDrive', 'view.drive.title', 'view.drive.sub');
      setViewHdr('viewReports', 'view.reports.title', 'view.reports.sub');
      var cwSub = doc.querySelector('#viewCloudworks .cw-page-sub');
      if (cwSub) _setText(cwSub, t('view.cw.sub'));

      var newNoteBtn = doc.getElementById('newNoteBtn');
      if (newNoteBtn) _setText(newNoteBtn, t('view.notes.new'));
      var newEventBtn = doc.getElementById('newEventBtn');
      if (newEventBtn) _setText(newEventBtn, t('view.calendar.newEvent'));
      var calToday = doc.querySelector('#viewCalendar .cal-today-btn');
      if (calToday) _setText(calToday, t('view.calendar.today'));
      var mailSync = doc.getElementById('mailRefreshBtn');
      if (mailSync) _setText(mailSync, t('view.mail.sync'));
      var mailNew = doc.getElementById('mailComposeBtn');
      if (mailNew) _setText(mailNew, t('view.mail.new'));
      var driveSync = doc.getElementById('driveRefreshBtn');
      if (driveSync) _setText(driveSync, t('view.mail.sync'));
      var dayLbls = doc.querySelectorAll('#viewCalendar .cal-day-label');
      var days = t('cal.days');
      if (Array.isArray(days) && dayLbls.length === 7) {
        for (var di = 0; di < 7; di++) _setText(dayLbls[di], days[di]);
      }
      var evListTitle = doc.getElementById('eventsListTitle');
      if (evListTitle && (!w._calSelectedDate)) _setText(evListTitle, t('view.calendar.allEvents'));
    }

    if (typeof w.renderDynamicWelcome === 'function' && w.S && w.S.profile) {
      try { w.renderDynamicWelcome(w.S.profile); } catch (_) {}
    }
    if (typeof w.renderCalendar === 'function' && doc.getElementById('calDays')) {
      try { w.renderCalendar(); } catch (_) {}
    }
    if (typeof w.updateReasoningBarUI === 'function') {
      try { w.updateReasoningBarUI(); } catch (_) {}
    }
    var sm = doc.getElementById('settingsModal');
    if (sm && sm.classList && sm.classList.contains('open') && typeof w.renderSettings === 'function') {
      var actNav = doc.querySelector('.settings-nav.active');
      var actSec = actNav && actNav.getAttribute && actNav.getAttribute('data-section');
      if (actSec && !w._i18nSuppressSettingsRerender) {
        w._i18nSuppressSettingsRerender = true;
        try { w.renderSettings(actSec); } catch (_) {}
        w._i18nSuppressSettingsRerender = false;
      }
    }
  }

  function setLang(pref, opts) {
    opts = opts || {};
    var next = (pref === 'en' || pref === 'auto') ? pref : 'fr';
    _pref = next;
    try { if (w.localStorage) w.localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
    if (w.S) {
      if (!w.S.config) w.S.config = {};
      w.S.config.uiLang = next;
      if (w.S.profile) w.S.profile.uiLang = next;
    }
    if (!opts.skipApply) applyToDom();
    if (opts.persist && w.S && w.S.user && typeof w.db !== 'undefined') {
      try {
        w.db.collection('users').doc(w.S.user.uid).set(
          { uiLang: next, preferences: { uiLang: next } },
          { merge: true }
        ).catch(function () {});
      } catch (_) {}
    }
    if (!opts.silent && typeof w.dispatchEvent === 'function' && typeof w.CustomEvent === 'function') {
      try { w.dispatchEvent(new w.CustomEvent('eva:uiLangChanged', { detail: { pref: next, lang: getLang() } })); } catch (_) {}
    }
    return getLang();
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    getPref: getPref,
    getLang: getLang,
    t: t,
    setLang: setLang,
    applyToDom: applyToDom,
    DICT: DICT
  };

  w.EVAI18n = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (w.document && w.document.addEventListener) {
    if (w.document.readyState === 'loading') {
      w.document.addEventListener('DOMContentLoaded', function () { applyToDom(); });
    } else {
      applyToDom();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
