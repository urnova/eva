/* Gestion unifiée de la barre de navigation publique et de l'état de connexion Firebase */
(function () {
  window.addEventListener('scroll', function () {
    var nav = document.getElementById('mainNav');
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 40);
  });

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildNavUser(user, photoURL) {
    var navUser = document.getElementById('navUser');
    if (!navUser) return;
    var displayName = escHtml(user.displayName || user.email || 'Utilisateur');
    var email = escHtml(user.email || '');
    var initial = escHtml((user.displayName || user.email || 'U')[0].toUpperCase());
    var avaContent = photoURL
      ? '<img src="' + escHtml(photoURL) + '" alt="Avatar" onerror="this.style.display=\'none\';this.parentElement.textContent=\'' + initial + '\'">'
      : initial;

    navUser.innerHTML =
      '<div class="nav-profile" id="navProfile">' +
        '<div class="nav-profile-card" id="navProfileCard">' +
          '<div class="nav-profile-ava">' + avaContent + '</div>' +
          '<div class="nav-profile-info">' +
            '<div class="nav-profile-name">' + displayName + '</div>' +
            '<div class="nav-profile-role">' + email + '</div>' +
          '</div>' +
          '<svg class="nav-profile-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>' +
        '</div>' +
        '<div class="nav-profile-menu" id="navProfileMenu">' +
          '<div class="nav-profile-head">' +
            '<div class="nav-profile-head-ava">' + avaContent + '</div>' +
            '<div class="nav-profile-head-info">' +
              '<div class="nav-profile-head-name">' + displayName + '</div>' +
              '<div class="nav-profile-head-email">' + email + '</div>' +
            '</div>' +
          '</div>' +
          '<a href="/chat" target="_top" class="nav-profile-item">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>' +
            'Ouvrir E.V.A' +
          '</a>' +
          '<a href="/chat/settings/profile" target="_top" class="nav-profile-item">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 1v6m0 6v6M5 5l4.24 4.24m5.52 5.52L19 19M1 12h6m6 0h6M5 19l4.24-4.24m5.52-5.52L19 5"/></svg>' +
            'Paramètres' +
          '</a>' +
          '<div class="nav-profile-sep"></div>' +
          '<button type="button" class="nav-profile-item danger" id="navSignOutBtn">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>' +
            'Déconnexion' +
          '</button>' +
        '</div>' +
      '</div>';

    var card = document.getElementById('navProfileCard');
    var menu = document.getElementById('navProfileMenu');
    var outBtn = document.getElementById('navSignOutBtn');
    if (card && menu) {
      card.addEventListener('click', function () {
        menu.classList.toggle('open');
        card.classList.toggle('open');
      });
    }
    if (outBtn) {
      outBtn.addEventListener('click', function () {
        if (window.auth && typeof window.auth.signOut === 'function') {
          window.auth.signOut().then(function () { window.location.reload(); });
        }
      });
    }
    if (!window._evaPubNavClickBound) {
      window._evaPubNavClickBound = true;
      document.addEventListener('click', function (e) {
        var prof = document.getElementById('navProfile');
        if (prof && !prof.contains(e.target)) {
          var m = document.getElementById('navProfileMenu');
          var c = document.getElementById('navProfileCard');
          if (m) m.classList.remove('open');
          if (c) c.classList.remove('open');
        }
      });
    }
  }

  function bindAuth() {
    if (typeof window.auth === 'undefined' || !window.auth || typeof window.auth.onAuthStateChanged !== 'function') {
      return;
    }
    window.auth.onAuthStateChanged(function (user) {
      var navUser = document.getElementById('navUser');
      if (!navUser) return;
      if (user) {
        buildNavUser(user, user.photoURL || null);
        if (window.db) {
          window.db.collection('users').doc(user.uid).get().then(function (doc) {
            if (doc.exists && doc.data().photoURL && doc.data().photoURL !== user.photoURL) {
              buildNavUser(user, doc.data().photoURL);
            }
          }).catch(function () {});
        }
        ['heroMainBtn', 'ctaMainBtn'].forEach(function (id) {
          var btn = document.getElementById(id);
          if (btn) {
            btn.href = '/chat';
            btn.target = '_top';
          }
        });
      } else {
        navUser.innerHTML =
          '<a href="/login" target="_top" class="pub-btn-ghost">Connexion</a>' +
          '<a href="/login" target="_top" class="pub-btn-cta">Essayer</a>';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindAuth);
  } else {
    bindAuth();
  }
})();
