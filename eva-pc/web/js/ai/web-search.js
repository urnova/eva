/* ═══════════════════════════════════════════════════════════
   EVA V4 — WEB-SEARCH.JS
   Recherche web intelligente (météo, actualité, date/heure)
   ═══════════════════════════════════════════════════════════ */

(function() {

/* ── Patterns déclenchant une recherche ──────────────────── */
var SEARCH_TRIGGERS = [
  /\b(météo|meteo|temps|weather|température|température|pluie|neige|soleil|nuage|vent|orage|brouillard|chaud|froid|degré|°)\b/i,
  /\b(actualités?|actus?|news|nouvelles?\s+du\s+jour|dernières?\s+infos?|dernières?\s+nouvelles?|en\s+direct)\b/i,
  /\b(qui est|c'est qui|c'est quoi|qu'est-ce que|qu est ce que|what is|who is|dis.?moi qui|dis.?moi quoi)\b/i,
  /\b(prix|tarifs?|coûts?|cours|taux|bitcoin|crypto|bourse|actions?|marché|euro|dollar|action google|action apple|action tesla|wall street|nasdaq|cac 40|dow jones)\b/i,
  /\b(résultats?|scores?|matchs?|classement|champions?|ligue|liga|coupe|victoire)\b/i,
  /\b(définitions?|définir|signification|que veut dire|qu'est-ce que signifie)\b/i,
  /\b(heure|time|horaire|fuseau)\b.{0,20}\b(à|au|en|de)\b/i,
  /\b(sorties?|programme|films?|séances?|spectacles?|concerts?)\b/i,
  /\b(recettes?\s+de|ingrédients?\s+pour)\b/i,
  /cherche|recherche|trouve|google|internet|en ligne|sur le web/i,
  /\b(mets.{0,15}(jour|à jour)|mise.{0,10}jour|update|dernières? infos?|dernières? nouvelles?)\b/i,
  /\b(situation actuelle|état actuel|point sur|bilan|résumé des|qu'en est.il de)\b/i
];

var WEATHER_TRIGGERS = [
  /\b(météo|meteo|weather|température|temp)\b/i,
  /\b(pluie|neige|soleil|nuage|vent|orage|brouillard)\b/i,
  /\bquel.{0,10}(temps|météo|meteo)\b/i,
  /\b(va.t.il|fait.il|fait il).{0,20}(pluie|beau|chaud|froid|nuage)/i,
  /\bprévi(sion|s)\b/i
];

var DATE_TRIGGERS = [
  /\b(quelle heure|il est quelle heure|heure il est|what time)\b/i,
  /\b(quelle date|on est quel jour|quel jour sommes|quel jour on est)\b/i,
  /\baujourd'hui c'est quoi\b/i,
  /\bon est le combien\b/i
];

/* ── Extraction de ville (sans /i sur les majuscules pour ne pas confondre "est" et "Estonie") ── */
var CITY_PATTERNS = [
  /(?:à|a|sur|pour|chez)\s+(?:la\s+ville\s+de\s+)?([A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüçœ'\-]+(?:\s+[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇa-zàâäéèêëîïôöùûüçœ'\-]+){0,2})/,
  /\b[Mm][eé]t[eé]o\s+(?:à|a|de|du|d'|pour|sur|en|chez)\s+([A-Za-zÀ-ÖØ-öø-ÿ'\-]{2,30}(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ'\-]{2,20})?)/i,
  /\b[Mm][eé]t[eé]o\s+([A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüçœ'\-]{2,30}(?:\s+[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüçœ'\-]{2,20})?)/,
  /\b(?:[Mm][eé]t[eé]o|temps|weather|temp[eé]rature)\b.*\b(?:à|a|en|sur|pour|de|du|d')\s+([A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüçœ\-]{2,})\b/,
  /(?:^|\s)([A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüçœ\-]{2,})\s+(?:[Mm][eé]t[eé]o|[Ww]eather)\b/
];

var CITY_STOPWORDS = new Set([
  'la','le','les','un','une','des','ce','cette','ces','mon','ma','mes','son','sa','ses','du','au','aux','de','en','dans','sur','sous','pour','par','avec','sans','vers','chez',
  'est','sont','etait','était','sera','etre','être','fait','faire','fais','dit','dis','va','vas','aller','niveau','moment','etat','état','point',
  'donne','donne-moi','donnes','donner','affiche','affiche-moi','montre','montre-moi','dis-moi','peux','peux-tu','pourrais','pouvez','trouve','trouve-moi','cherche','regarde','verifie','vérifie','fais-moi','mets','mets-moi','envoie','envoie-moi','indique','indique-moi','veux','voudrais','aimerais','avoir','savoir','connaitre','connaître','donnez','donnez-moi','donne-nous',
  'actuel','actuelle','local','locale','maintenant','direct','reel','réel','stp','svp','merci','hey','hello','hi','coucou','bonsoir','yo','ok','okay',
  'meteo','météo','temps','weather','temperature','température','quel','quelle','quels','quelles','comment','pourquoi','quand','ou','où','ici','la-bas','là-bas','dehors','moi','nous','toi','vous',
  'aujourd','aujourdhui','aujourd\'hui','demain','hier','matin','soir','midi','nuit','semaine','weekend','week-end','jour','mois','annee','année',
  'bien','mal','beau','chaud','froid','pluie','neige','vent','soleil','orage','nuage','bruine','france','bonjour','salut','eva','éva'
]);

function _cleanCandidateCity(raw) {
  if (!raw) return null;
  var cleaned = String(raw).trim().replace(/^['"\s,.;:!?]+|['"\s,.;:!?]+$/g, '');
  if (!cleaned || cleaned.length < 2) return null;
  if (/(?:-(?:moi|nous|toi|vous|lui|leur|en|y))$/i.test(cleaned)) return null;
  var tokens = cleaned.split(/\s+/).filter(Boolean);
  while (tokens.length > 0 && CITY_STOPWORDS.has(tokens[0].toLowerCase())) tokens.shift();
  while (tokens.length > 0 && CITY_STOPWORDS.has(tokens[tokens.length - 1].toLowerCase())) tokens.pop();
  if (!tokens.length) return null;
  var res = tokens.join(' ');
  if (res.length < 2 || CITY_STOPWORDS.has(res.toLowerCase())) return null;
  return res;
}

var WMO_CODES = {
  0:'Ciel dégagé', 1:'Principalement dégagé', 2:'Partiellement nuageux', 3:'Couvert',
  45:'Brouillard', 48:'Brouillard givrant',
  51:'Bruine légère', 53:'Bruine modérée', 55:'Bruine dense',
  61:'Pluie légère', 63:'Pluie modérée', 65:'Pluie forte',
  71:'Neige légère', 73:'Neige modérée', 75:'Neige forte',
  80:'Averses légères', 81:'Averses modérées', 82:'Averses fortes',
  95:'Orage', 96:'Orage avec grêle', 99:'Orage avec forte grêle'
};

/* ── Déclencheurs supplémentaires pour les modèles locaux ───
   LM Studio / Ollama / Qwen / EVA n'ont pas accès à internet.
   Ciblés sur les vraies questions factuelles / d'actualité uniquement
   (jamais sur "?" ou les tournures conversationnelles / code).
──────────────────────────────────────────────────────────── */
var LOCAL_EXTRA_TRIGGERS = [
  /\b(qui est|c'est qui|c'est quoi|qu['’]est-ce que c'est|what is|who is)\b/i,
  /\b(dernière\s+version|sortie?\s+de|date\s+de\s+sortie|annoncé\s+par|publié\s+en)(?=\s|$|[?!.,;:])/i,
  /\b(qui\s+a\s+(?:inventé|créé|fondé|développé|découvert|écrit|réalisé))(?=\s|$|[?!.,;:])/i,
  /\b(capitale\s+de|président\s+de|premier\s+ministre|population\s+de|superficie\s+de|monnaie\s+de)(?=\s|$|[?!.,;:])/i
];

function _isNonSearchPrompt(msg) {
  var s = String(msg || '').trim();
  if (s.length < 5) return true;
  if (/^(salut|bonjour|bonsoir|coucou|hey|hello|yo|merci|ok|d'accord|super|parfait|ça va|comment ça va|comment tu vas)[!?.…\s]*$/i.test(s)) return true;
  var explicitWeb = /\b(cherche\s+sur\s+internet|sur\s+le\s+web|documentation\s+r[eé]cente|derni[eè]re\s+version)\b/i.test(s);
  if (!explicitWeb && (/```/.test(s) || /(?:^|\s)(?:function\s+\w+|const\s+\w+\s*=|import\s+\w+|SELECT\s+\*|Traceback|SyntaxError|console\.log\()/i.test(s))) {
    return true;
  }
  return false;
}

/* ── Helpers ─────────────────────────────────────────────── */
function needsSearch(msg) {
  if (_isNonSearchPrompt(msg)) return false;
  return SEARCH_TRIGGERS.some(function(r) { return r.test(msg); });
}

/* ── Variante factuelle ciblée pour les modèles locaux ──── */
function needsSearchLocal(msg) {
  if (_isNonSearchPrompt(msg)) return false;
  if (needsSearch(msg)) return true;
  if (!msg || msg.trim().length < 10) return false;
  return LOCAL_EXTRA_TRIGGERS.some(function(r) { return r.test(msg); });
}

function needsWeather(msg) {
  return WEATHER_TRIGGERS.some(function(r) { return r.test(msg); });
}

function needsDateOnly(msg) {
  return DATE_TRIGGERS.some(function(r) { return r.test(msg); }) &&
    !needsWeather(msg);
}

function extractCity(msg) {
  var stated = String(msg || '').match(/\b(?:je suis|j['’]habite|ma ville est|ici c['’]est|j suis)\s+(?:à|a|en)?\s*([A-Za-zÀ-ÖØ-öø-ÿ'\-]{2,30})/i);
  if (stated && stated[1]) {
    var stCity = _cleanCandidateCity(stated[1]);
    if (stCity) {
      setManualCity(stCity);
      return stCity;
    }
  }
  for (var i = 0; i < CITY_PATTERNS.length; i++) {
    var m = msg.match(CITY_PATTERNS[i]);
    if (m && m[1]) {
      var cand = _cleanCandidateCity(m[1]);
      if (cand) return cand;
    }
  }
  return null;
}

function _isGeoEnabled() {
  try {
    return !!(window.S && window.S.config && window.S.config.geolocationEnabled);
  } catch(_) { return false; }
}

function _getCachedGeo() {
  if (!_isGeoEnabled()) return null;
  var mCity = '';
  try { mCity = String((window.S && window.S.config && window.S.config.manualCity) || '').trim(); } catch(_) {}
  if (_geoCache && (Date.now() - _geoCacheAt < 1800000)) {
    if (!mCity || String(_geoCache.city || '').toLowerCase() === mCity.toLowerCase()) return _geoCache;
  }
  try {
    if (window.S && window.S.userLocation && window.S.userLocation.city && (Date.now() - (window.S.userLocation.ts || 0) < 1800000)) {
      if (!mCity || String(window.S.userLocation.city || '').toLowerCase() === mCity.toLowerCase()) {
        _geoCache = window.S.userLocation;
        _geoCacheAt = _geoCache.ts;
        return _geoCache;
      }
    }
  } catch(_) {}
  try {
    var raw = (typeof localStorage !== 'undefined' ? localStorage.getItem('eva_user_location') : null) ||
              (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('eva_ip_geo') : null);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.ts && (Date.now() - parsed.ts < 1800000) && (parsed.city || Number.isFinite(parsed.lat))) {
        if (!mCity || String(parsed.city || '').toLowerCase() === mCity.toLowerCase()) {
          _geoCache = parsed; _geoCacheAt = parsed.ts;
          if (window.S) window.S.userLocation = parsed;
          return parsed;
        }
      }
    }
  } catch(_) {}
  return null;
}

function _storeGeo(mapped) {
  if (!mapped) return null;
  mapped.ts = Date.now();
  _geoCache = mapped;
  _geoCacheAt = mapped.ts;
  try { if (window.S) window.S.userLocation = mapped; } catch(_) {}
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('eva_ip_geo', JSON.stringify(mapped)); } catch(_) {}
  try { if (typeof localStorage !== 'undefined') localStorage.setItem('eva_user_location', JSON.stringify(mapped)); } catch(_) {}
  return mapped;
}

function _clearGeoCache() {
  _geoCache = null;
  _geoCacheAt = 0;
  try { if (window.S) window.S.userLocation = null; } catch(_) {}
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('eva_ip_geo'); } catch(_) {}
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem('eva_user_location'); } catch(_) {}
}

async function setManualCity(city) {
  var clean = _cleanCandidateCity(city) || String(city || '').trim();
  if (!clean) {
    try {
      if (window.S && window.S.config) { delete window.S.config.manualCity; }
      if (typeof saveCfg === 'function') saveCfg();
    } catch(_) {}
    _clearGeoCache();
    return null;
  }
  try {
    if (window.S) {
      if (!window.S.config) window.S.config = {};
      window.S.config.manualCity = clean;
      if (window.S.profile) window.S.profile.city = clean;
      if (typeof saveCfg === 'function') saveCfg();
      if (window.S.user && typeof db !== 'undefined') {
        db.collection('users').doc(window.S.user.uid).set({ city: clean, preferences: { manualCity: clean } }, { merge: true }).catch(function(){});
      }
    }
  } catch(_) {}
  var out = { city: clean, countryCode: 'FR', source: 'manual', approximate: false };
  try {
    var gr = await _fetchWithTimeout(
      'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(clean) + '&count=1&language=fr&format=json',
      3000
    );
    if (gr && gr.ok) {
      var gj = await gr.json();
      var hit = gj && gj.results && gj.results[0];
      if (hit) {
        out.city = hit.name || clean;
        out.countryCode = String(hit.country_code || 'FR').toUpperCase();
        out.lat = Number(hit.latitude);
        out.lon = Number(hit.longitude);
      }
    }
  } catch(_) {}
  return _storeGeo(out);
}

function _browserGeoPos(timeoutMs) {
  return new Promise(function(resolve) {
    if (typeof navigator === 'undefined' || !navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      resolve(null);
      return;
    }
    var done = false;
    var timer = setTimeout(function() { if (!done) { done = true; resolve(null); } }, timeoutMs || 5500);
    try {
      navigator.geolocation.getCurrentPosition(
        function(pos) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (pos && pos.coords) {
            resolve({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null
            });
          } else {
            resolve(null);
          }
        },
        function() {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: timeoutMs || 5500, maximumAge: 0 }
      );
    } catch(_) {
      if (!done) { done = true; clearTimeout(timer); resolve(null); }
    }
  });
}

function _isParisDefaultCentroid(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat - 48.8566) < 0.035 && Math.abs(lon - 2.3522) < 0.045;
}

var _geoCache = null;
var _geoCacheAt = 0;
var _geoInflight = null;
async function _detectUserLocation(forceRefresh) {
  if (!_isGeoEnabled()) return null;
  if (!forceRefresh) {
    var cached = _getCachedGeo();
    if (cached) return cached;
  }
  if (_geoInflight && !forceRefresh) return _geoInflight;

  _geoInflight = (async function() {
    /* 1. Priorité absolue à la ville corrigée / définie manuellement (indispensable quand le FAI route par Paris) */
    var mCity = '';
    try { mCity = String((window.S && window.S.config && window.S.config.manualCity) || '').trim(); } catch(_) {}
    if (mCity) {
      return await setManualCity(mCity);
    }

    var gps = null;
    try {
      gps = await _browserGeoPos(5000);
    } catch(_) {}

    var gpsReliable = !!(gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lon) &&
      (gps.accuracy === null || gps.accuracy <= 2500) &&
      !_isParisDefaultCentroid(gps.lat, gps.lon));

    if (gpsReliable) {
      var cityName = '';
      var countryCode = 'FR';
      try {
        var rev = await _fetchWithTimeout(
          'https://nominatim.openstreetmap.org/reverse?format=json&lat=' + encodeURIComponent(gps.lat) + '&lon=' + encodeURIComponent(gps.lon) + '&accept-language=fr',
          2800
        );
        if (rev && rev.ok) {
          var rJson = await rev.json();
          var addr = (rJson && rJson.address) || {};
          cityName = addr.city || addr.town || addr.village || addr.municipality || addr.county || '';
          countryCode = String(addr.country_code || 'FR').toUpperCase();
        }
      } catch(_) {}
      if (cityName && cityName !== 'Paris') {
        return _storeGeo({
          city: cityName,
          countryCode: countryCode,
          lat: gps.lat,
          lon: gps.lon,
          source: 'gps',
          approximate: false
        });
      }
    }

    /* 2. Géolocalisation réseau IP en parallèle (évite jusqu'à 7,5s de cascade sur réseau lent) */
    var endpoints = [
      { url: 'https://ipwho.is/', map: function(d){ return d && d.success !== false && d.city ? { city: d.city, countryCode: (d.country_code || '').toUpperCase(), lat: Number(d.latitude), lon: Number(d.longitude), source: 'ip', approximate: true } : null; } },
      { url: 'https://get.geojs.io/v1/ip/geo.json', map: function(d){ return d && d.city ? { city: d.city, countryCode: (d.country_code || d.country || '').toUpperCase(), lat: Number(d.latitude), lon: Number(d.longitude), source: 'ip', approximate: true } : null; } },
      { url: 'https://ipinfo.io/json', map: function(d){ var p = String(d && d.loc || '').split(','); return d && d.city ? { city: d.city, countryCode: (d.country || '').toUpperCase(), lat: Number(p[0]), lon: Number(p[1]), source: 'ip', approximate: true } : null; } }
    ];
    try {
      var ipWinner = await new Promise(function(resolve) {
        var settled = false;
        var pending = endpoints.length;
        endpoints.forEach(function(ep) {
          _fetchWithTimeout(ep.url, 1800)
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(json) {
              var mapped = json ? ep.map(json) : null;
              if (mapped && mapped.city && !settled) {
                settled = true;
                resolve(mapped);
              }
            })
            .catch(function() {})
            .finally(function() {
              pending--;
              if (pending === 0 && !settled) resolve(null);
            });
        });
      });
      if (ipWinner && ipWinner.city) {
        return _storeGeo(ipWinner);
      }
    } catch(_) {}

    if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lon)) {
      return _storeGeo({
        city: 'Paris',
        countryCode: 'FR',
        lat: gps.lat,
        lon: gps.lon,
        source: 'gps_coarse',
        approximate: true
      });
    }
    return null;
  })();

  try {
    return await _geoInflight;
  } finally {
    _geoInflight = null;
  }
}

async function resolveDefaultCityAndCountry() {
  var saved = null;
  try {
    saved = (window.S && window.S.profile && window.S.profile.city) || null;
  } catch(_) {}
  if (_isGeoEnabled()) {
    var geo = await _detectUserLocation();
    if (geo) {
      var hasCoords = Number.isFinite(geo.lat) && Number.isFinite(geo.lon);
      return {
        city: geo.city || saved || null,
        countryCode: geo.countryCode || 'FR',
        coords: hasCoords ? { lat: geo.lat, lon: geo.lon, name: geo.city || saved || 'Position actuelle', country: geo.countryCode || 'FR' } : null,
        geoEnabled: true
      };
    }
  }
  return {
    city: saved || null,
    countryCode: 'FR',
    coords: null,
    geoEnabled: _isGeoEnabled()
  };
}

function currentDateTimeStr() {
  var now = new Date();
  var date = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  var time = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return date + ' à ' + time;
}

/* ── Fetch avec timeout strict (5s) pour éviter tout blocage vocal ── */
async function _fetchWithTimeout(url, ms) {
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var tId = ctrl ? setTimeout(function() { ctrl.abort(); }, ms || 5000) : null;
  try {
    return await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
  } finally {
    if (tId) clearTimeout(tId);
  }
}

var _lastWeatherData = null;
var _lastWeatherList = [];

function getSavedLocations() {
  var cfg = (window.S && window.S.config) || {};
  var prof = (window.S && window.S.profile) || {};
  var raw = Array.isArray(cfg.savedLocations) ? cfg.savedLocations : [];
  var out = [];
  raw.forEach(function(item) {
    if (!item || !item.city) return;
    var city = String(item.city).trim();
    if (!city) return;
    out.push({
      id: String(item.id || ('loc_' + out.length)),
      label: String(item.label || (item.id === 'home' ? 'Domicile' : (item.id === 'work' ? 'Travail' : 'Lieu'))).trim().slice(0, 32),
      city: city.slice(0, 64)
    });
  });
  if (!out.length) {
    var legacy = String(cfg.manualCity || prof.city || '').trim();
    if (legacy) out.push({ id: 'home', label: 'Domicile', city: legacy });
  }
  return out;
}

async function setSavedLocations(list) {
  var clean = [];
  (Array.isArray(list) ? list : []).forEach(function(item, idx) {
    if (!item) return;
    var city = String(item.city || '').trim();
    if (!city) return;
    var id = String(item.id || ('loc_' + idx)).trim() || ('loc_' + idx);
    var label = String(item.label || (id === 'home' ? 'Domicile' : (id === 'work' ? 'Travail' : 'Lieu'))).trim().slice(0, 32);
    clean.push({ id: id, label: label, city: city.slice(0, 64) });
  });
  var homeItem = clean.find(function(x) { return x.id === 'home'; }) || null;
  var homeCity = homeItem ? homeItem.city : '';
  if (window.S) {
    if (!window.S.config) window.S.config = {};
    window.S.config.savedLocations = clean;
    if (homeCity) window.S.config.manualCity = homeCity;
    else delete window.S.config.manualCity;
    if (window.S.profile) {
      if (homeCity) window.S.profile.city = homeCity;
      else delete window.S.profile.city;
    }
    if (typeof saveCfg === 'function') saveCfg();
    if (window.S.user && typeof db !== 'undefined') {
      db.collection('users').doc(window.S.user.uid).set(
        {
          city: homeCity || null,
          preferences: { savedLocations: clean, manualCity: homeCity || '' }
        },
        { merge: true }
      ).catch(function() {});
    }
  }
  if (homeCity) {
    await setManualCity(homeCity);
  } else {
    _clearGeoCache();
  }
  return clean;
}

function _matchNamedSavedLocation(msg, saved) {
  var t = String(msg || '').toLowerCase();
  if (!saved || !saved.length) return null;
  if (/\b(domicile|chez\s+moi|maison|home)\b/i.test(t)) {
    var h = saved.find(function(x) { return x.id === 'home' || /domicile|maison|home/i.test(x.label); });
    if (h) return h;
  }
  if (/\b(travail|boulot|bureau|taf|work|office)\b/i.test(t)) {
    var w = saved.find(function(x) { return x.id === 'work' || /travail|boulot|bureau|work|office/i.test(x.label); });
    if (w) return w;
  }
  for (var i = 0; i < saved.length; i++) {
    var lbl = String(saved[i].label || '').toLowerCase().trim();
    if (lbl && lbl.length >= 3 && t.indexOf(lbl) !== -1) return saved[i];
  }
  return null;
}

function _weatherKind(code, isDay) {
  var c = Number(code);
  if (c === 95 || c === 96 || c === 99) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloudy';
  if (c === 1 || c === 2) return isDay === false ? 'night' : 'partly';
  if (c === 0) return isDay === false ? 'night' : 'sunny';
  return isDay === false ? 'night' : 'partly';
}

/* ── Météo via Open-Meteo (gratuit, sans clé) ─────────────── */
async function fetchWeatherStructured(city, preferredCountry, fallbackCoords) {
  try {
    var loc = null;
    if (city) {
      var geoRes = await _fetchWithTimeout(
        'https://geocoding-api.open-meteo.com/v1/search?name=' +
        encodeURIComponent(city) + '&count=5&language=fr&format=json',
        5000
      );
      if (geoRes.ok) {
        var geoData = await geoRes.json();
        if (geoData.results && geoData.results.length > 0) {
          var cc = (preferredCountry || 'FR').toUpperCase();
          loc = geoData.results.find(function(x) { return (x.country_code || '').toUpperCase() === cc; }) || geoData.results[0];
        }
      }
    }
    if (!loc && fallbackCoords) {
      loc = { name: fallbackCoords.name || city, admin1: fallbackCoords.country || '', country: fallbackCoords.country || '', latitude: fallbackCoords.lat, longitude: fallbackCoords.lon };
    }
    if (!loc) return null;

    var weatherRes = await _fetchWithTimeout(
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + loc.latitude +
      '&longitude=' + loc.longitude +
      '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,weather_code,apparent_temperature,is_day' +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code' +
      '&timezone=auto&forecast_days=4',
      5000
    );
    if (!weatherRes.ok) return null;
    var w = await weatherRes.json();
    var c = w.current;
    var d = w.daily;
    var isDay = c.is_day === undefined ? true : (Number(c.is_day) !== 0);
    var cond = WMO_CODES[c.weather_code] || 'Conditions inconnues';
    var forecast = [];
    if (d && d.time && d.time.length > 1) {
      for (var i = 1; i < Math.min(4, d.time.length); i++) {
        var dtObj = new Date(d.time[i]);
        forecast.push({
          dayLabel: dtObj.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''),
          fullDate: dtObj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
          min: Math.round(d.temperature_2m_min[i]),
          max: Math.round(d.temperature_2m_max[i]),
          weatherCode: d.weather_code[i],
          condition: WMO_CODES[d.weather_code[i]] || '—',
          kind: _weatherKind(d.weather_code[i], true),
          precip: Number(d.precipitation_sum[i] || 0)
        });
      }
    }
    var payload = {
      city: loc.name || city || 'Position',
      region: loc.admin1 || loc.country || '',
      country: loc.country || '',
      temp: Math.round(c.temperature_2m),
      feelsLike: Math.round(c.apparent_temperature),
      humidity: Math.round(c.relative_humidity_2m),
      wind: Math.round(c.wind_speed_10m),
      precipitation: Number(c.precipitation || 0),
      weatherCode: c.weather_code,
      condition: cond,
      kind: _weatherKind(c.weather_code, isDay),
      isDay: isDay,
      forecast: forecast,
      updatedAt: Date.now()
    };
    _lastWeatherData = payload;
    return payload;
  } catch (e) {
    console.warn('[EVA Search] Météo error:', e);
    return null;
  }
}

async function fetchWeather(city, preferredCountry, fallbackCoords) {
  var data = await fetchWeatherStructured(city, preferredCountry, fallbackCoords);
  if (!data) return null;
  var lines = [
    'DONNÉES MÉTÉO EN TEMPS RÉEL pour ' + data.city + (data.region ? ' (' + data.region + ')' : ''),
    'Date et heure : ' + currentDateTimeStr(),
    'Conditions actuelles : ' + data.condition,
    'Température : ' + data.temp + '°C (ressentie ' + data.feelsLike + '°C)',
    'Humidité : ' + data.humidity + '%',
    'Vent : ' + data.wind + ' km/h',
    data.precipitation > 0 ? 'Précipitations : ' + data.precipitation + ' mm' : ''
  ].filter(Boolean);
  if (data.forecast && data.forecast.length) {
    lines.push('Prévisions :');
    data.forecast.forEach(function(f) {
      var dl = '- ' + f.fullDate + ' : ' + f.condition + ', ' + f.min + '–' + f.max + '°C';
      if (f.precip > 0) dl += ', ' + f.precip + 'mm de pluie';
      lines.push(dl);
    });
  }
  return lines.join('\n');
}

/* ── Recherche DuckDuckGo + Wikipedia en parallèle (latence bornée sur réseau lent) ── */
async function fetchDDG(query) {
  try {
    var parts = [];
    var ddgReq = _fetchWithTimeout(
      'https://api.duckduckgo.com/?q=' + encodeURIComponent(query) +
      '&format=json&no_redirect=1&no_html=1&skip_disambig=1',
      3200
    ).then(function(r) { return r && r.ok ? r.json() : null; }).catch(function() { return null; });

    var wikiReq = _fetchWithTimeout(
      'https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(query) + '&utf8=1&format=json&origin=*&srlimit=3',
      3200
    ).then(function(r) { return r && r.ok ? r.json() : null; }).catch(function() { return null; });

    var parallelRes = await Promise.all([ddgReq, wikiReq]);
    var data = parallelRes[0];
    if (data) {
      if (data.Answer) parts.push('Réponse directe : ' + data.Answer);
      if (data.AbstractText) {
        parts.push(data.AbstractText + (data.AbstractSource ? ' (Source : ' + data.AbstractUrl + ')' : ''));
      }
      if (data.RelatedTopics && data.RelatedTopics.length > 0) {
        var topics = data.RelatedTopics.slice(0, 3)
          .filter(function(t) { return t.Text && t.FirstURL; })
          .map(function(t) { return '- ' + t.Text + ' (Source : ' + t.FirstURL + ')'; });
        if (topics.length > 0) parts.push('Informations complémentaires :\n' + topics.join('\n'));
      }
    }

    var wData = parallelRes[1];
    if (parts.length === 0 && wData) {
      var hits = wData && wData.query && wData.query.search;
      if (hits && hits.length > 0) {
        parts.push('Wikipedia FR :\n' + hits.map(function(h) {
          return '- ' + h.title + ' : ' + String(h.snippet || '').replace(/<[^>]+>/g, '');
        }).join('\n'));
      }
    }

    if (parts.length === 0) {
      var htmlUrl = 'https://api.allorigins.win/get?url=' + encodeURIComponent('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query));
      var res2 = await _fetchWithTimeout(htmlUrl, 3000).catch(function() { return null; });
      if (res2 && res2.ok) {
        var data2 = await res2.json();
        var html = data2.contents || '';
        var blockRegex = /<a class="result__url" href="([^"]+)"[^>]*>[\s\S]*?<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/g;
        var match;
        var results = [];
        while ((match = blockRegex.exec(html)) !== null && results.length < 4) {
          var url = match[1];
          var text = match[2].replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
          if (text.length > 20) {
            results.push('- ' + text + '\n  (Source: ' + url + ')');
          }
        }
        if (results.length > 0) {
          parts.push('Résultats Web :\n' + results.join('\n\n'));
        }
      }
    }

    return parts.length > 0 ? parts.join('\n\n') : null;
  } catch (e) {
    console.warn('[EVA Search] DDG error:', e);
    return null;
  }
}

function _formatWeatherLines(data) {
  var head = (data.placeLabel ? (data.placeLabel + ' — ') : '') + data.city + (data.region ? ' (' + data.region + ')' : '');
  var lines = [
    'DONNÉES MÉTÉO EN TEMPS RÉEL pour ' + head,
    'Date et heure : ' + currentDateTimeStr(),
    'Conditions actuelles : ' + data.condition,
    'Température : ' + data.temp + '°C (ressentie ' + data.feelsLike + '°C)',
    'Humidité : ' + data.humidity + '%',
    'Vent : ' + data.wind + ' km/h',
    data.precipitation > 0 ? 'Précipitations : ' + data.precipitation + ' mm' : ''
  ].filter(Boolean);
  if (data.forecast && data.forecast.length) {
    lines.push('Prévisions :');
    data.forecast.forEach(function(f) {
      var dl = '- ' + f.fullDate + ' : ' + f.condition + ', ' + f.min + '–' + f.max + '°C';
      if (f.precip > 0) dl += ', ' + f.precip + 'mm de pluie';
      lines.push(dl);
    });
  }
  return lines.join('\n');
}

/* ── Point d'entrée principal ────────────────────────────── */
async function search(userMessage) {
  _lastWeatherData = null;
  _lastWeatherList = [];
  var now = currentDateTimeStr();
  var context = '[ DONNÉES TEMPS RÉEL INJECTÉES PAR LE SYSTÈME ]\nDate et heure actuelles : ' + now + '\n';

  if (needsDateOnly(userMessage)) {
    return context;
  }

  if (needsWeather(userMessage)) {
    var savedLocs = getSavedLocations();
    var namedLoc = _matchNamedSavedLocation(userMessage, savedLocs);
    var explicitCity = namedLoc ? null : extractCity(userMessage);
    var defLoc = await resolveDefaultCityAndCountry();

    var targets = [];
    if (namedLoc) {
      targets.push({ label: namedLoc.label, city: namedLoc.city, countryCode: defLoc.countryCode, coords: null });
    } else if (explicitCity) {
      targets.push({ label: '', city: explicitCity, countryCode: defLoc.countryCode, coords: null });
    } else {
      var seen = {};
      var pushTarget = function(lbl, city, cc, coords) {
        var key = String(city || '').toLowerCase().trim();
        if (!key && !coords) return;
        if (key && seen[key]) return;
        if (key) seen[key] = true;
        if (targets.length < 4) {
          targets.push({ label: lbl, city: city, countryCode: cc, coords: coords || null });
        }
      };
      if (_isGeoEnabled() && (defLoc.city || defLoc.coords)) {
        var curLbl = (window.EVAI18n && window.EVAI18n.getLang && window.EVAI18n.getLang() === 'en') ? 'Current location' : 'Position actuelle';
        pushTarget(savedLocs.length ? curLbl : '', defLoc.city, defLoc.countryCode, defLoc.coords);
      }
      savedLocs.forEach(function(sl) {
        pushTarget(sl.label, sl.city, defLoc.countryCode || 'FR', null);
      });
    }

    if (!targets.length) {
      context += '\n(Position non activée, aucun lieu enregistré et aucune ville précisée : invite brièvement l\'utilisateur à préciser une ville, activer « Ma position » ou ajouter Ville domicile / Ville travail dans Paramètres → Profil.)';
      return context;
    }

    var fetchedList = await Promise.all(targets.map(async function(tg) {
      var wx = await fetchWeatherStructured(tg.city, tg.countryCode, tg.coords);
      // Si une ville extraite par erreur échoue au géocodage, retomber sur la position réelle
      if (!wx && explicitCity && (defLoc.city || defLoc.coords)) {
        wx = await fetchWeatherStructured(defLoc.city, defLoc.countryCode, defLoc.coords);
      }
      if (!wx) return null;
      if (tg.label) wx.placeLabel = tg.label;
      return wx;
    }));
    var validWx = fetchedList.filter(Boolean);
    if (validWx.length) {
      _lastWeatherList = validWx;
      _lastWeatherData = validWx[0];
      if (validWx.length === 1) {
        context += '\n' + _formatWeatherLines(validWx[0]);
      } else {
        context += '\n' + validWx.map(function(wx) {
          return '=== ' + (wx.placeLabel || wx.city) + ' ===\n' + _formatWeatherLines(wx);
        }).join('\n\n') + '\n\nCONSIGNE: Résume brièvement la météo de CHAQUE lieu (les cartes animées s\'affichent automatiquement).';
      }
      return context;
    }
    context += '\n(Impossible de récupérer la météo pour "' + (targets[0].city || 'votre position') + '")';
    return context;
  }

  var ddg = await fetchDDG(userMessage);
  if (ddg) {
    context += '\nRésultats de recherche web :\n' + ddg + '\n\nCONSIGNE IMPORTANTE : Ne cite pas les sources (URL) dans ta réponse à moins que l\'utilisateur ne le demande explicitement.';
  } else {
    context += '\n(Aucun résultat de recherche disponible pour cette requête)';
  }

  return context;
}

/* ── Expose ──────────────────────────────────────────────── */
async function deepSearch(query) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return '[ MODE HORS-LIGNE ] Recherche web ignorée (aucune connexion). Réponds avec tes connaissances locales.';
  }
  var cleanQ = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  var results = [];
  var tasks = [
    search(query),
    _fetchWithTimeout(
      'https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(cleanQ) + '&utf8=1&format=json&origin=*&srlimit=3',
      4500
    ).then(function(r) { return r.ok ? r.json() : null; }).then(async function(j) {
      var hits = j && j.query && j.query.search;
      if (!hits || !hits.length) return '';
      var topTitle = hits[0].title;
      var summaryTxt = '';
      try {
        var sRes = await _fetchWithTimeout('https://fr.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(topTitle), 3500);
        if (sRes.ok) {
          var sJson = await sRes.json();
          if (sJson && sJson.extract) summaryTxt = sJson.extract;
        }
      } catch(_) {}
      var listTxt = hits.map(function(h) {
        return '- ' + h.title + ' : ' + String(h.snippet || '').replace(/<[^>]+>/g, '');
      }).join('\n');
      return '[WIKIPEDIA FR — RECHERCHE APPROFONDIE]\n' + (summaryTxt ? ('Synthèse (' + topTitle + ') : ' + summaryTxt + '\n\n') : '') + listTxt;
    }).catch(function() { return ''; }),
    _fetchWithTimeout(
      'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(cleanQ) + '&utf8=1&format=json&origin=*&srlimit=2',
      4500
    ).then(function(r) { return r.ok ? r.json() : null; }).then(function(j) {
      var hits = j && j.query && j.query.search;
      if (!hits || !hits.length) return '';
      return '[WIKIPEDIA EN]\n' + hits.map(function(h) {
        return '- ' + h.title + ' : ' + String(h.snippet || '').replace(/<[^>]+>/g, '');
      }).join('\n');
    }).catch(function() { return ''; })
  ];
  var settled = await Promise.all(tasks);
  settled.forEach(function(part) { if (part && String(part).trim()) results.push(part); });
  return results.join('\n\n');
}

window.EVALocation = {
  isEnabled: _isGeoEnabled,
  getCached: _getCachedGeo,
  resolve:   _detectUserLocation,
  setManualCity: setManualCity,
  getSavedLocations: getSavedLocations,
  setSavedLocations: setSavedLocations,
  clear:     _clearGeoCache
};

window.EVAWebSearch = {
  needsSearch:      needsSearch,
  needsSearchLocal: needsSearchLocal,
  search:           search,
  deepSearch:       deepSearch,
  extractCity:      extractCity,
  fetchWeather:     fetchWeather,
  fetchWeatherStructured: fetchWeatherStructured,
  getLastWeather:     function() { return _lastWeatherList[0] || _lastWeatherData; },
  getLastWeatherList: function() { return _lastWeatherList.slice(); },
  clearLastWeather:   function() { _lastWeatherData = null; _lastWeatherList = []; },
  resolveDefaultCityAndCountry: resolveDefaultCityAndCountry
};

})();
