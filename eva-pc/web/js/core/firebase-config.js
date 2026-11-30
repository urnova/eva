/* ═══════════════════════════════════════════════════════════
   EVA V4 - FIREBASE CONFIG
   Configuration et initialisation Firebase
   ═══════════════════════════════════════════════════════════ */

// Configuration Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDrXk8X9Ow7CcOc0Sr-yv3mXvzatNxpj3o",
  authDomain: "eva-assistant-a4fdf.firebaseapp.com",
  projectId: "eva-assistant-a4fdf",
  storageBucket: "eva-assistant-a4fdf.firebasestorage.app",
  messagingSenderId: "594189556810",
  appId: "1:594189556810:web:0d72c2110245af92099ab3"
};

// Initialiser Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// Variables globales (accessibles partout sans imports)
window.auth = firebase.auth();
window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(e => console.warn(e));
window.db = firebase.firestore();
window.timestamp = firebase.firestore.FieldValue.serverTimestamp;
window.increment = firebase.firestore.FieldValue.increment;

// Environnement de test local uniquement (?emulator=1 ou __EVA_USE_EMULATOR__)
if (typeof window !== 'undefined') {
  var _search = (window.location && window.location.search) || '';
  if (window.__EVA_USE_EMULATOR__ === true || /(?:^|[?&])emulator=1(?:&|$)/.test(_search)) {
    try { window.auth.useEmulator('http://127.0.0.1:9199'); } catch(_) {}
    try { window.db.useEmulator('http://127.0.0.1', 8180); } catch(_) {}
  }
  var _apiBaseMatch = /[?&]apiBase=([^&]+)/.exec(_search);
  if (_apiBaseMatch) {
    try { window.__EVA_GWS_API_BASE__ = decodeURIComponent(_apiBaseMatch[1]); } catch(_) {}
  }
}

// Configuration Firestore (merge:true évite le warning "overriding host")
// Configuration Firestore
let firestoreSettings = {
  cacheSizeBytes: firebase.firestore.CACHE_SIZE_UNLIMITED
};
if (window.eva) {
  firestoreSettings.experimentalForceLongPolling = true; // Fix WebSocket hangs in Electron
}
window.db.settings(firestoreSettings);

// Activer la persistance offline (multi-onglets uniquement sur Web)
if (!window.eva) {
  var isMainApp = window.location.pathname.includes('chat.html') || window.location.pathname.includes('index.html') || window.location.pathname === '/';
  if (isMainApp) {
    window.db.enablePersistence({ synchronizeTabs: true }).catch((err) => console.warn(err));
  }
} else {
  // Sur PC, on desactive totalement la persistance pour eviter les blocages et les deadlocks locaux liees a Chromium
  console.log('[EVA] PC App: Firestore persistence disabled to prevent IndexedDB lock hangs.');
}

console.log('✅ Firebase initialized');
