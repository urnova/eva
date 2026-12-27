/* ═══════════════════════════════════════════════════════════════════════
   E.V.A — INTERFACE INTERNATIONALIZATION (FR / EN)
   Par défaut : Français ('fr'). Option 'auto' suit la langue du navigateur.
   Traduit dynamiquement TOUTE l'interface (Web, Mobile, Desktop PC) via
   dictionnaire explicite + moteur DOM réversible (WeakMap + MutationObserver)
   sans modifier la langue de réponse IA (profile.lang) ni le contenu des
   messages utilisateur/IA.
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

      // Reasoning pill & popover
      'reasoning.title': 'Raisonnement',
      'reasoning.effort': 'Effort',
      'reasoning.low': 'Faible',
      'reasoning.medium': 'Moyen',
      'reasoning.high': 'Élevé',
      'reasoning.default': 'Défaut',
      'reasoning.off': 'Off',
      'reasoning.auto': 'Auto',
      'reasoning.forcedOn': 'Activé par défaut (obligatoire)',
      'reasoning.unavailable': 'Désactivé (non disponible)',
      'reasoning.on': 'Activé',
      'reasoning.offFull': 'Désactivé',
      'reasoning.defaultMode': 'Mode par défaut',
      'reasoning.notAdjustable': 'non réglable',
      'reasoning.turnedOff': 'coupé',
      'reasoning.level': 'Niveau',
      'reasoning.defaultSuffix': '(défaut)',
      'reasoning.tooltipForced': 'Raisonnement obligatoire',
      'reasoning.tooltipUnavailable': 'Raisonnement non disponible sur ce modèle',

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

      // Reasoning pill & popover
      'reasoning.title': 'Reasoning',
      'reasoning.effort': 'Effort',
      'reasoning.low': 'Low',
      'reasoning.medium': 'Medium',
      'reasoning.high': 'High',
      'reasoning.default': 'Default',
      'reasoning.off': 'Off',
      'reasoning.auto': 'Auto',
      'reasoning.forcedOn': 'Enabled by default (required)',
      'reasoning.unavailable': 'Disabled (unavailable)',
      'reasoning.on': 'Enabled',
      'reasoning.offFull': 'Disabled',
      'reasoning.defaultMode': 'Default mode',
      'reasoning.notAdjustable': 'not adjustable',
      'reasoning.turnedOff': 'off',
      'reasoning.level': 'Level',
      'reasoning.defaultSuffix': '(default)',
      'reasoning.tooltipForced': 'Reasoning required',
      'reasoning.tooltipUnavailable': 'Reasoning unavailable for this model',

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

  /* ═══════════════════════════════════════════════════════════════════
     DICTIONNAIRE EXHAUSTIF FR → EN (DOM réversible, 100 % couverture UI)
     ═══════════════════════════════════════════════════════════════════ */
  var EXACT_FR_TO_EN = {
    // Commun / Actions
    'Chargement...': 'Loading...',
    'En ligne': 'Online',
    'Hors ligne': 'Offline',
    'EN LIGNE': 'ONLINE',
    'HORS LIGNE': 'OFFLINE',
    'Annuler': 'Cancel',
    'Fermer': 'Close',
    'Ouvrir': 'Open',
    'Enregistrer': 'Save',
    'Sauvegarder': 'Save',
    'Supprimer': 'Delete',
    'Modifier': 'Edit',
    'Copier': 'Copy',
    'Copié !': 'Copied!',
    'Écouter': 'Listen',
    'Réessayer': 'Retry',
    'Envoyer': 'Send',
    'Tester': 'Test',
    '✓ Tester': '✓ Test',
    'Utiliser': 'Use',
    'Retirer': 'Remove',
    'Actualiser': 'Refresh',
    '↻ Actualiser': '↻ Refresh',
    '↻ Synchroniser': '↻ Sync',
    'Synchroniser': 'Sync',
    'Ajouter': 'Add',
    'Activer': 'Enable',
    'Désactiver': 'Disable',
    'Activé': 'Enabled',
    'Désactivé': 'Disabled',
    'Actif': 'Active',
    'Arrêter': 'Stop',
    'Démarrer': 'Start',
    '▶ Démarrer': '▶ Start',
    'Quitter': 'Leave',
    'Interrompre': 'Interrupt',
    'Télécharger': 'Download',
    'Imprimer': 'Print',
    'Rechercher...': 'Search...',
    'Plus tard': 'Later',
    'Tout': 'All',
    'Tous': 'All',
    'Oui': 'Yes',
    'Non': 'No',
    'Configurer': 'Configure',
    'Paramètres': 'Settings',
    'PARAMÈTRES': 'SETTINGS',
    'Retour à l\'accueil': 'Back to home',
    'Ouvrir les paramètres': 'Open settings',
    'Ouvrir dans l\'application': 'Open in app',
    'Ouvrir dans le Chat': 'Open in Chat',
    'Menu': 'Menu',

    // Sidebar & Header
    'Nouvelle conversation': 'New conversation',
    'Nouveau': 'New',
    'Aucune conversation': 'No conversations yet',
    '👤 Utilisateur': '👤 User',
    'Utilisateur': 'User',
    'Signaler un problème': 'Report a problem',
    'À propos d\'EVA': 'About E.V.A',
    'Déconnexion': 'Sign out',
    'Couper la voix d\'EVA': 'Mute E.V.A voice',
    'Exporter la conversation': 'Export conversation',
    '📄 Exporter en TXT': '📄 Export as TXT',
    '🗂️ Exporter en JSON': '🗂️ Export as JSON',
    'Module expérimental': 'Experimental module',
    'Version 1.0 Stable': 'Version 1.0 Stable',
    'Vision Réparation': 'Vision Repair',
    'Vision Assistance': 'Vision Assist',
    'Rapports': 'Reports',
    'RAPPORTS': 'REPORTS',

    // Composer & Toolbar
    'Message à Eva...': 'Message E.V.A...',
    'Message vocal': 'Voice message',
    'Conversation vocale Live mains libres': 'Hands-free Live voice conversation',
    'Joindre une image ou un document (PDF, Word, Excel, PowerPoint, CSV, TXT)': 'Attach an image or document (PDF, Word, Excel, PowerPoint, CSV, TXT)',
    'Outils & modes (Recherche, Wake Word, Voix...)': 'Tools & modes (Search, Wake Word, Voice...)',
    'Mode raisonnement & effort': 'Reasoning mode & effort',
    'Recherche approfondie': 'Deep search',
    'Voix (TTS)': 'Voice (TTS)',
    'Hey EVA (micro continu)': 'Hey EVA (continuous mic)',
    'Ma position (Météo)': 'My location (Weather)',
    'Paramètres voix & audio': 'Voice & audio settings',
    'Connecteurs & MCP': 'Connectors & MCP',
    'Professionnel': 'Professional',
    'Amical': 'Friendly',
    'Créatif': 'Creative',
    'Élevé': 'High',
    'Moyen': 'Medium',
    'Faible': 'Low',
    'Défaut': 'Default',
    'Raisonnement': 'Reasoning',
    'Effort': 'Effort',
    'Activé par défaut (obligatoire)': 'Enabled by default (required)',
    'Désactivé (non disponible)': 'Disabled (unavailable)',
    'Désactivé (non disponible sur ce modèle)': 'Disabled (unavailable for this model)',
    'E.V.A peut faire des erreurs · Vérifiez les informations importantes': 'E.V.A can make mistakes · Check important information',
    'Déposer une image ou un document': 'Drop an image or document',
    'Bonjour !': 'Hello!',
    'Connexion perdue — vérifie ta connexion internet.': 'Connection lost — check your internet connection.',

    // Uncensored permanent notices
    '⚠ MODÈLE UNCENSORED — NON CENSURÉ': '⚠ UNCENSORED MODEL',
    'Astral Technologie n\'est pas responsable des réponses générées par ce modèle.': 'Astral Technologie is not responsible for responses generated by this model.',
    'Seuls les utilisateurs sont responsables du contenu qu\'ils génèrent.': 'Users alone are responsible for the content they generate.',
    'Nous ne faisons que mettre à disposition un outil local.': 'We only provide a local tool.',
    'MODÈLE UNCENSORED': 'UNCENSORED MODEL',
    '— Astral n\'est pas responsable des réponses générées · Seuls les utilisateurs sont responsables du contenu généré (outil local uniquement).': '— Astral is not responsible for generated responses · Users alone are responsible for generated content (local tool only).',

    // About Modal
    'E.V.A est votre assistante IA personnelle conçue par': 'E.V.A is your personal AI assistant designed by',
    'Elle réunit modèles cloud et locaux, raisonnement maîtrisé, voix naturelle, connecteurs et productivité dans une interface unifiée.': 'It combines cloud and local models, controlled reasoning, natural voice, connectors and productivity in a single unified interface.',
    'Intelligence & Raisonnement': 'Intelligence & Reasoning',
    'Multi-providers & Local': 'Multi-provider & Local',
    'EVA IA & Uncensored (Prochainement), Gemini, Claude, OpenAI, Pollinations, Puter, Qwen WebGPU, Ollama, LM Studio': 'EVA AI & Uncensored (Coming soon), Gemini, Claude, OpenAI, Pollinations, Puter, Qwen WebGPU, Ollama, LM Studio',
    'Raisonnement contrôlé': 'Controlled reasoning',
    'Activation & niveau d\'effort Faible / Moyen / Élevé directement dans la barre de chat': 'Toggle & Low / Medium / High effort right inside the chat bar',
    'Vision, Fichiers & Web': 'Vision, Files & Web',
    'Analyse d\'images et de documents PDF/Office + recherche temps réel et carte météo animée': 'Image and PDF/Office document analysis + real-time search & animated weather cards',
    'Mémoire évolutive': 'Evolutionary memory',
    'Cerveau neuronal personnel éditable et respectueux de votre profil': 'Editable personal neural graph tailored to your profile',
    'Écosystème & Productivité': 'Ecosystem & Productivity',
    'Prise de notes synchronisée': 'Synced note-taking',
    'Agenda natif & Google Agenda': 'Native & Google Calendar',
    'Mails & Drive': 'Mail & Drive',
    'Gmail, Astral Mail & pièces Drive': 'Gmail, Astral Mail & Drive attachments',
    'Fichiers': 'Files',
    'Génération PDF, Excel, PPTX, CSV, TXT': 'PDF, Excel, PPTX, CSV & TXT generation',
    'Voix & Live': 'Voice & Live',
    'TTS neuronal, STT, Hey EVA & Gemini Live': 'Neural TTS, STT, Hey EVA & Gemini Live',
    'Pilotage distant de vos PC Windows x64': 'Remote control of your Windows x64 PCs',
    'CloudWorks & E.V.A Desktop': 'CloudWorks & E.V.A Desktop',
    'Pilotez votre PC Windows (64 bits) depuis E.V.A': 'Control your Windows (64-bit) PC from E.V.A',
    'Installez E.V.A Desktop sur Windows x64 pour profiter du contrôle à distance via CloudWorks, du mode vocal arrière-plan et des modèles locaux.': 'Install E.V.A Desktop on Windows x64 for CloudWorks remote control, background voice mode and local models.',
    'Multi-appareils': 'Multi-device',
    'Télécharger E.V.A Desktop': 'Download E.V.A Desktop',
    'Téléchargements': 'Downloads',

    // Notes & Calendar Views
    'Vos notes personnelles synchronisées': 'Your synced personal notes',
    '+ Note': '+ Note',
    'NOUVELLE NOTE': 'NEW NOTE',
    'Titre': 'Title',
    'Titre de la note...': 'Note title...',
    'Contenu': 'Content',
    'Contenu de la note...': 'Note content...',
    'Tag': 'Tag',
    'ex: travail, idée...': 'e.g. work, idea...',
    'Couleur': 'Color',
    'Agenda E.V.A natif & synchronisation Google Agenda': 'Native E.V.A calendar & Google Calendar sync',
    'Google Agenda': 'Google Calendar',
    '+ Événement': '+ Event',
    'NOUVEL ÉVÉNEMENT': 'NEW EVENT',
    'Titre de l\'événement...': 'Event title...',
    'Heure': 'Time',
    'Détails...': 'Details...',
    'Catégorie': 'Category',
    'Travail': 'Work',
    'Personnel': 'Personal',
    'Santé': 'Health',
    'Autre': 'Other',
    'Mois précédent': 'Previous month',
    'Mois suivant': 'Next month',
    'Aujourd\'hui': 'Today',
    'TOUS LES ÉVÉNEMENTS': 'ALL EVENTS',
    'Aucun rappel — créez le premier !': 'No reminders yet — create the first one!',

    // Mail & Drive Views
    'Gmail & Astral Mail (@astraltechnologie.fr) — templates officiels & confirmation humaine': 'Gmail & Astral Mail (@astraltechnologie.fr) — official templates & human confirmation',
    '+ Nouveau mail': '+ New email',
    'Fichiers & documents Google Drive connectés à E.V.A': 'Google Drive files & documents connected to E.V.A',
    'Aucun message trouvé pour cette requête.': 'No messages found for this query.',
    'Aucun e-mail trouvé pour ce dossier.': 'No emails found in this folder.',
    'Aucun e-mail dans ce dossier Astral Mail.': 'No emails in this Astral Mail folder.',
    'Aucun contact Astral Mail trouvé.': 'No Astral Mail contacts found.',
    'Ajouter un contact Astral Hub': 'Add an Astral Hub contact',
    '+ Enregistrer sur Astral Hub': '+ Save on Astral Hub',
    'Sélectionnez un e-mail Astral Hub pour le lire ou répondre avec les templates officiels.': 'Select an Astral Hub email to read or reply using official templates.',
    'Résumer avec EVA': 'Summarize with E.V.A',
    'Répondre (Astral)': 'Reply (Astral)',
    '← Boîte de réception': '← Inbox',
    'Répondre': 'Reply',
    'Écrire un mail': 'Compose email',
    'Écrire': 'Compose',
    'Gmail est actuellement désactivé': 'Gmail is currently disabled',
    'Réactivez Gmail dans vos paramètres Connecteurs pour le réafficher.': 'Re-enable Gmail in Connectors settings to display it again.',
    'Réactiver Gmail (Natif)': 'Re-enable Gmail (Native)',
    'Connectez Google Workspace à E.V.A': 'Connect Google Workspace to E.V.A',
    'Connecter Google (Gmail, Agenda & Drive)': 'Connect Google (Gmail, Calendar & Drive)',
    'Google Drive est désactivé': 'Google Drive is disabled',
    'Activer Google Drive (Natif)': 'Enable Google Drive (Native)',
    'Connectez Google Drive à E.V.A': 'Connect Google Drive to E.V.A',
    'Connecter Google Workspace': 'Connect Google Workspace',
    'Demander à EVA': 'Ask E.V.A',
    'Aucun fichier trouvé sur Google Drive.': 'No files found on Google Drive.',
    'Google Drive · Lien inclus dans le message': 'Google Drive · Link included in message',

    // Mail / Confirm cards
    'Brouillon': 'Draft',
    'BROUILLON': 'DRAFT',
    'Envoyé': 'Sent',
    'ENVOYÉ': 'SENT',
    'Annulé': 'Cancelled',
    'ANNULÉ': 'CANCELLED',
    'Enregistré': 'Saved',
    'Objet': 'Subject',
    'Expéditeur :': 'From:',
    'Destinataire': 'To',
    'Destinataire :': 'To:',
    'Envoi annulé': 'Send cancelled',
    'E-mail envoyé': 'Email sent',

    // CloudWorks
    'Pilotez vos postes Windows synchronisés en temps réel': 'Control your synced Windows PCs in real time',
    '⚗ Expérimental': '⚗ Experimental',
    'Module expérimental — Paramètres → Expérimental': 'Experimental module — Settings → Experimental',
    'Appareils': 'Devices',
    'Exécution distante': 'Remote execution',
    'PC cible automatique': 'Auto target PC',
    'Ex : Crée un fichier notes.txt sur le Bureau ou prends une capture d\'écran...': 'e.g. Create a notes.txt file on Desktop or take a screenshot...',
    'Nettoyer hors ligne': 'Clean offline',
    'Exécuter sur le PC': 'Run on PC',
    'Agent Desktop': 'Desktop Agent',
    'Installez E.V.A Desktop et connectez le même compte : votre poste apparaît ici en temps réel pour exécuter scripts, captures et automatisations.': 'Install E.V.A Desktop and sign in to the same account: your PC appears here in real time for scripts, screenshots and automation.',
    '1. Installer E.V.A Desktop': '1. Install E.V.A Desktop',
    'Installateur': 'Installer',
    '2. Ouvrir votre session EVA': '2. Open your E.V.A session',
    'Sync auto': 'Auto sync',
    'Appareils connectés': 'Connected devices',
    'Aucun appareil connecté': 'No connected devices',
    'AUCUN APPAREIL CONNECTÉ': 'NO CONNECTED DEVICES',
    'Installez E.V.A Desktop sur votre PC pour commencer': 'Install E.V.A Desktop on your PC to get started',
    'Installez E.V.A Desktop sur votre PC pour qu\'il apparaisse ici automatiquement.': 'Install E.V.A Desktop on your PC so it appears here automatically.',
    'Journal d\'activité récente': 'Recent activity log',
    'Aucune commande récente': 'No recent commands',
    'Chargement des appareils...': 'Loading devices...',
    'CONNEXION INDISPONIBLE': 'CONNECTION UNAVAILABLE',
    'ERREUR FIREBASE': 'FIREBASE ERROR',
    'Aucun PC en ligne': 'No PC online',
    'Capture': 'Screenshot',
    'Infos': 'Sys info',
    'Explorateur': 'Explorer',
    'Verrouiller': 'Lock',
    'Veille': 'Sleep',
    'Éteindre': 'Shut down',
    'Terminé': 'Done',
    'Erreur': 'Error',
    'En cours': 'Running',
    'En attente du PC': 'Waiting for PC',
    'Prise en charge par le PC': 'Picked up by PC',
    'Planification des étapes sur le PC...': 'Planning steps on the PC...',
    'Autoriser': 'Approve',
    'Refuser': 'Deny',

    // Vision Repair & Vision Assist
    'MODULE NON DISPONIBLE': 'MODULE UNAVAILABLE',
    'Vision Assistance nécessite un grand écran. Reconnectez-vous sur un ordinateur ou une tablette pour y accéder.': 'Vision Assist requires a larger screen. Sign in on a computer or tablet to access it.',
    'VISION ASSISTANCE': 'VISION ASSIST',
    'Analyse visuelle IA — aide universelle & partage d\'écran': 'AI visual analysis — universal assistance & screen sharing',
    '+ Nouvelle session': '+ New session',
    '↺ Nouvelle session': '↺ New session',
    'MODULE DÉSACTIVÉ': 'MODULE DISABLED',
    '⚙ Paramètres IA': '⚙ AI Settings',
    'CAMÉRA LIVE': 'LIVE CAMERA',
    '📷 Caméra': '📷 Camera',
    '🖥 Écran': '🖥 Screen',
    'Aucune caméra active': 'No active camera',
    'Choisissez une caméra et cliquez ▶ Démarrer': 'Pick a camera and click ▶ Start',
    'Caméra par défaut': 'Default camera',
    'Partage d\'écran inactif': 'Screen sharing inactive',
    'Cliquez ▶ Partager pour commencer': 'Click ▶ Share to start',
    '▶ Partager l\'écran': '▶ Share screen',
    '🔧 CHAT — RÉPARATION INFORMATIQUE': '🔧 CHAT — PC REPAIR',
    '👁️ CHAT — ASSISTANCE UNIVERSELLE': '👁️ CHAT — UNIVERSAL ASSIST',
    'Décris le problème ou montre le matériel…': 'Describe the issue or show the hardware…',
    'Pose ta question ou décris ce que tu veux analyser…': 'Ask your question or describe what to analyze…',
    'SESSIONS SAUVEGARDÉES': 'SAVED SESSIONS',
    'Aucune session enregistrée': 'No saved sessions',

    // Report Modal & Reports View
    '🚩 SIGNALER': '🚩 REPORT',
    'Signalez un bug, une idée ou tout autre retour. Chaque rapport est précieux.': 'Report a bug, idea, or any feedback. Every report helps.',
    'Type de rapport': 'Report type',
    'Bug dans la conversation': 'Bug in conversation',
    'Bug général': 'General bug',
    'Suggestion / Feature': 'Suggestion / Feature',
    'Priorité': 'Priority',
    '🟢 Basse': '🟢 Low',
    '🟡 Normale': '🟡 Normal',
    '🔴 Haute': '🔴 High',
    '🟣 Critique': '🟣 Critical',
    'HAUTE': 'HIGH',
    'MOYENNE': 'MEDIUM',
    'BASSE': 'LOW',
    'Description *': 'Description *',
    'Décrivez le problème ou l\'idée en détail...': 'Describe the issue or idea in detail...',
    'Extrait de conversation': 'Conversation excerpt',
    '(auto-rempli, modifiable)': '(auto-filled, editable)',
    'Les derniers messages de la conversation...': 'Recent messages from the conversation...',
    'ENVOYER LE RAPPORT': 'SEND REPORT',
    'Signalements, bugs et suggestions utilisateurs': 'User bug reports and suggestions',
    '⏳ Chargement des rapports...': '⏳ Loading reports...',
    'Aucun rapport pour ce filtre.': 'No reports for this filter.',
    'Statut :': 'Status:',
    'Notes admin': 'Admin notes',
    '💾 Sauvegarder': '💾 Save',
    '✉ Répondre (Astral Mail)': '✉ Reply (Astral Mail)',
    '🗑 Supprimer': '🗑 Delete',

    // Qwen Download Modal
    'CHARGEMENT DU MODÈLE IA': 'LOADING AI MODEL',
    'Le modèle fonctionne entièrement sur votre appareil — aucune donnée n\'est envoyée sur internet.': 'The model runs completely on your device — no data is sent to the internet.',

    // Settings Panel — All 11 Tabs
    '✓ Certifié Astral': '✓ Astral Certified',
    '✓ Employé Astral': '✓ Astral Employee',
    'Rôle': 'Role',
    'Sauvegarder le profil': 'Save profile',
    'Apparence': 'Appearance',
    'Mode sombre': 'Dark mode',
    'E.V.A utilise un thème sombre optimisé pour réduire la fatigue visuelle.': 'E.V.A uses a dark theme optimized to reduce eye strain.',
    'Intelligence Artificielle': 'Artificial Intelligence',
    '⚡ Officiel Astral · Local': '⚡ Official Astral · Local',
    'Prochainement': 'Coming soon',
    'PROCHAINEMENT': 'COMING SOON',
    'Non censuré': 'Uncensored',
    'NON CENSURÉ': 'UNCENSORED',
    '⭐ Recommandés': '⭐ Recommended',
    'RECOMMANDÉ': 'RECOMMENDED',
    'SANS CLÉ': 'NO KEY',
    'Autres fournisseurs': 'Other providers',
    'Live Audio & Caméra': 'Live Audio & Camera',
    'Photos · Docs · Clé AI Studio': 'Photos · Docs · AI Studio Key',
    'Sans compte ni clé': 'No account or key required',
    'Gratuit · Texte & Docs': 'Free · Text & Docs',
    'GPT-4o · Quota limité': 'GPT-4o · Limited quota',
    'Compte Puter requis': 'Puter account required',
    'LocalAI Privé': 'Private LocalAI',
    'Texte & Documents': 'Text & Documents',
    'GPT-4o · Photos & Docs': 'GPT-4o · Photos & Docs',
    'Clé API requise': 'API key required',
    'Anthropic · Photos & Docs': 'Anthropic · Photos & Docs',
    'Local · Serveur perso': 'Local · Self-hosted server',
    'LM Studio requis': 'LM Studio required',
    'Local · 100% privé': 'Local · 100% private',
    'Modèles NON CENSURÉS (sans filtre)': 'UNCENSORED models (unfiltered)',
    'exécutés 100 % en local :': 'running 100% locally:',
    'Exclusion de responsabilité :': 'Disclaimer:',
    'Vérification du statut Puter...': 'Checking Puter status...',
    'Modèle': 'Model',
    'Le modèle peut aussi être changé directement dans la barre de chat.': 'The model can also be changed directly in the chat bar.',
    'Mode raisonnement': 'Reasoning mode',
    'Analyse la capacité du modèle sélectionné…': 'Checking selected model capability…',
    'Effort de raisonnement': 'Reasoning effort',
    'Par défaut : Élevé': 'Default: High',
    '🔑 Obtenir ma clé gratuite': '🔑 Get my free key',
    'Obtenir ma clé gratuite': 'Get my free key',
    'Obtenir une clé': 'Get a key',
    'Clé API Google Gemini': 'Google Gemini API Key',
    'Clé API OpenAI': 'OpenAI API Key',
    'Clé API Anthropic (Claude)': 'Anthropic (Claude) API Key',
    'Clé API Pollinations (Image HD / Musique / Vidéo)': 'Pollinations API Key (HD Image / Music / Video)',
    'Modèle Ollama': 'Ollama model',
    '🎨 Génération Image': '🎨 Image Generation',
    'Pollinations Flux / Sana (Gratuit sans clé)': 'Pollinations Flux / Sana (Free, no key)',
    'AI Horde / Stable Diffusion (Gratuit sans clé)': 'AI Horde / Stable Diffusion (Free, no key)',
    'Pollinations Z-Image Turbo (Clé Pollinations recommandée)': 'Pollinations Z-Image Turbo (Pollinations key recommended)',
    'Puter Image (Compte Puter connecté)': 'Puter Image (Connected Puter account)',
    'Google Gemini 3.1 / 2.5 Image & Imagen (Clé Gemini)': 'Google Gemini 3.1 / 2.5 Image & Imagen (Gemini key)',
    'OpenAI GPT-Image-1 / DALL-E 3 (Clé OpenAI)': 'OpenAI GPT-Image-1 / DALL-E 3 (OpenAI key)',
    '🎵 Génération Audio & Musique': '🎵 Audio & Music Generation',
    'Parole HD gratuite sans clé, ou génération musicale/SFX avec clé dédiée.': 'Free HD speech without a key, or music/SFX generation with a dedicated key.',
    'Modèle de génération audio': 'Audio generation model',
    'Parole HD E.V.A (100% Gratuit sans clé)': 'E.V.A HD Speech (100% Free, no key)',
    'Puter Speech (Compte Puter connecté)': 'Puter Speech (Connected Puter account)',
    'Musique ElevenLabs v2 (Clé Pollinations)': 'ElevenLabs v2 Music (Pollinations key)',
    'Musique Google Lyria 3 (Clé Pollinations)': 'Google Lyria 3 Music (Pollinations key)',
    'Pollinations OpenAI TTS-1 (Clé Pollinations)': 'Pollinations OpenAI TTS-1 (Pollinations key)',
    'Google Gemini 2.5 Audio (Clé Gemini)': 'Google Gemini 2.5 Audio (Gemini key)',
    'OpenAI TTS-1 HD (Clé OpenAI)': 'OpenAI TTS-1 HD (OpenAI key)',
    'ElevenLabs Sound Effects (Clé ElevenLabs)': 'ElevenLabs Sound Effects (ElevenLabs key)',
    '🎬 Génération Vidéo': '🎬 Video Generation',
    'Désactivée par défaut. Tous les générateurs vidéo actuels nécessitent un compte/clé API.': 'Disabled by default. All current video generators require an account/API key.',
    'Modèle de génération vidéo': 'Video generation model',
    'Seedance 2.0 (Clé Pollinations · enter.pollinations.ai)': 'Seedance 2.0 (Pollinations key · enter.pollinations.ai)',
    'Wan 2.7 Vidéo (Clé Pollinations)': 'Wan 2.7 Video (Pollinations key)',
    'Pruna Video (Clé Pollinations)': 'Pruna Video (Pollinations key)',
    'Grok Imagine Video (Clé Pollinations)': 'Grok Imagine Video (Pollinations key)',
    'Puter Wan 2.7 Vidéo (Compte Puter connecté)': 'Puter Wan 2.7 Video (Connected Puter account)',
    'Google Veo 3 / 2 (Clé Gemini facturée)': 'Google Veo 3 / 2 (Billed Gemini key)',
    'OpenAI Sora 2 (Clé OpenAI)': 'OpenAI Sora 2 (OpenAI key)',
    '🗣️ Voix & Audio': '🗣️ Voice & Audio',
    '🔊 Synthèse vocale': '🔊 Text-to-speech',
    'E.V.A vous répond à voix haute dans le chat et en Jarvis': 'E.V.A speaks back aloud in chat and Jarvis mode',
    'Écoute vocale hors-ligne (E.V.A Desktop Windows uniquement)': 'Offline wake-word listening (E.V.A Desktop Windows only)',
    '⏱️ Vitesse de parole': '⏱️ Speech rate',
    '✨ Voix Humaines HD (Gratuites)': '✨ HD Human Voices (Free)',
    'Voix Microsoft Denise / Éloïse': 'Microsoft Denise / Éloïse voices',
    'Humaine HD · PC & Web · Sans clé': 'HD Human · PC & Web · No key',
    'Voix Nova / Shimmer / Coral': 'Nova / Shimmer / Coral voices',
    'Cloud fluide · Sans clé': 'Smooth cloud · No key',
    '💎 Voix Studio & API': '💎 Studio & API Voices',

    // Profile & Locations
    'Langue de l\'interface': 'Interface language',
    'Langue de réponse d\'E.V.A': 'E.V.A reply language',
    'Ville domicile': 'Home city',
    'Ville travail / boulot': 'Work city',
    '+ Ajouter un lieu': '+ Add a place',
    'Position automatique': 'Automatic location',
    'Français': 'French',
    'Auto (navigateur)': 'Auto (browser)',

    // Connectors
    'Connecter Google': 'Connect Google',
    'Reconnecter': 'Reconnect',
    'Définir principal': 'Set primary',
    'Principal': 'Primary',
    'Comptes Google Workspace': 'Google Workspace accounts',
    'Comptes Google Workspace (Gmail, Agenda & Drive)': 'Google Workspace Accounts (Gmail, Calendar & Drive)',
    '+ Ajouter un compte': '+ Add account',
    '+ Compte secondaire': '+ Secondary account',
    'Connecter Google (Principal)': 'Connect Google (Primary)',
    '🔗 Connecter Google Workspace': '🔗 Connect Google Workspace',
    'Connecter en 1 clic': '1-click connect',
    'Non testé': 'Not tested',
    'Configuration MCP (JSON-RPC 2.0)': 'MCP Configuration (JSON-RPC 2.0)',
    'Tester MCP': 'Test MCP',
    'Configuration Codemod & Paramètres': 'Codemod Configuration & Settings',
    'Enregistrer Codemod': 'Save Codemod',
    'Connecteurs & Outils': 'Connectors & Tools',
    'Natif': 'Native',
    'Connecteurs personnalisés (MCP & Code Mode)': 'Custom connectors (MCP & Code Mode)',
    'Aucun connecteur personnalisé configuré.': 'No custom connectors configured.',
    '+ Créer': '+ Create',
    'Sauvegarder les clés': 'Save keys',
    'Développement & Équipe': 'Development & Team',
    'Vérifier la configuration': 'Check configuration',
    'Exécuter / Synchroniser': 'Run / Sync',
    'Exécuter': 'Run',

    // Account deletion OTP
    'SUPPRESSION DU COMPTE': 'DELETE ACCOUNT',
    'irréversible': 'irreversible',
    'Recevoir mon code par e-mail': 'Send my code by email',
    'Renvoyer le code': 'Resend code',
    'Confirmer et supprimer définitivement': 'Confirm and permanently delete',

    // Experimental
    'Fonctions Expérimentales': 'Experimental Features',
    'Fonctions expérimentales': 'Experimental features',
    'Accréditation Employé Astral R-TOTP active': 'Astral Employee R-TOTP accreditation active',
    '(gestion des appareils à distance).': '(remote device management).',
    'activées': 'enabled',
    'Fonctions disponibles': 'Available features',

    // Live mode
    'Parlez naturellement à E.V.A...': 'Speak naturally to E.V.A...',
    'Micro :': 'Mic:',
    'Caméra :': 'Camera:',
    'Micro actif': 'Mic on',
    'Micro coupé': 'Mic muted',
    'Micro indisponible': 'Mic unavailable',
    'Caméra': 'Camera',
    'Caméra arrière': 'Rear camera',
    'Caméra avant': 'Front camera',
    'Caméra ON': 'Camera ON',
    'Aucun micro détecté': 'No microphone detected',
    'Écrire à E.V.A en direct...': 'Write to E.V.A live...',
    'Initialisation audio...': 'Initializing audio...',
    'Microphone actif — parlez à E.V.A...': 'Microphone active — speak to E.V.A...',
    'À vous...': 'Your turn...',

    // Brain
    'Cerveau & Mémoire Évolutive': 'Brain & Evolutionary Memory',
    '+ Ajouter un souvenir': '+ Add memory',
    'Rechercher un souvenir...': 'Search memories...',
    'Proches': 'People',
    'Projets': 'Projects',
    'Lieux': 'Places',
    'Goûts': 'Tastes',
    'Autres': 'Other',
    'Vous': 'You'
  };

  var PATTERN_FR_TO_EN = [
    [/^Charger les messages précédents \((\d+)\)$/, 'Load previous messages ($1)'],
    [/^Réflexion\s*·\s*(Faible|Moyen|Élevé|Auto|(\d+)\s*étapes?)$/i, function (_, p1) {
      var map = { faible: 'Low', moyen: 'Medium', 'élevé': 'High', auto: 'Auto' };
      var k = String(p1).toLowerCase();
      if (map[k]) return 'Thinking · ' + map[k];
      return 'Thinking · ' + p1.replace(/étapes?/i, 'steps');
    }],
    [/^Étape\s+(\d+)\/(\d+)\s*:\s*(.*)$/, 'Step $1/$2: $3'],
    [/^Étape\s+(\d+)\/(\d+)\s+terminée\s*:\s*(.*)$/, 'Step $1/$2 done: $3'],
    [/^Étape\s+(\d+)\/(\d+)\s+en échec\s*\((.*)\)$/, 'Step $1/$2 failed ($3)'],
    [/^Raisonnement\s*:\s*Activé\s*·\s*(Faible|Moyen|Élevé|Auto)$/i, function (_, lvl) {
      var map = { faible: 'Low', moyen: 'Medium', 'élevé': 'High', auto: 'Auto' };
      return 'Reasoning: Enabled · ' + (map[lvl.toLowerCase()] || lvl);
    }],
    [/^Raisonnement\s*:\s*Désactivé$/, 'Reasoning: Disabled'],
    [/^Raisonnement obligatoire\s*·\s*Effort\s*:\s*(Faible|Moyen|Élevé)$/i, function (_, lvl) {
      var map = { faible: 'Low', moyen: 'Medium', 'élevé': 'High' };
      return 'Reasoning required · Effort: ' + (map[lvl.toLowerCase()] || lvl);
    }],
    [/^Niveau\s*:\s*(Faible|Moyen|Élevé)(\s*\(défaut\))?$/i, function (_, lvl, def) {
      var map = { faible: 'Low', moyen: 'Medium', 'élevé': 'High' };
      return 'Level: ' + (map[lvl.toLowerCase()] || lvl) + (def ? ' (default)' : '');
    }],
    [/^Mode par défaut\s*·\s*(non réglable|coupé)$/, function (_, r) {
      return 'Default mode · ' + (r === 'coupé' ? 'off' : 'not adjustable');
    }],
    [/^(\d+)\s*appareil\(s\) hors ligne nettoyé\(s\)$/, '$1 offline device(s) cleaned'],
    [/^E\.V\.A\s*·\s*V(\d+(?:\.\d+)*)\s*Stable$/, 'E.V.A · V$1 Stable'],
    [/^Saisissez le code à 6 chiffres envoyé à\s*(.*)$/, 'Enter the 6-digit code sent to $1'],
    [/^Votre quota\s+(.*)\s+est atteint/i, 'Your $1 quota has been reached'],
    [/^Ressenti\s+(.*)$/, 'Feels like $1'],
    [/^Vent\s+(.*)$/, 'Wind $1'],
    [/^Humidité\s+(.*)$/, 'Humidity $1'],
    [/^Erreur\s*:\s*(.*)$/, 'Error: $1']
  ];

  var _origText = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var _origAttrs = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var _TRANSLATE_ATTRS = ['placeholder', 'title', 'aria-label'];
  var _observer = null;
  var _applying = false;
  var _pendingNodes = [];
  var _flushScheduled = false;

  function _translateStrToEn(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    var trimmed = raw.trim();
    if (!trimmed) return raw;
    var mapped = EXACT_FR_TO_EN[trimmed];
    if (mapped === undefined) {
      for (var i = 0; i < PATTERN_FR_TO_EN.length; i++) {
        var pat = PATTERN_FR_TO_EN[i];
        if (pat[0].test(trimmed)) {
          mapped = trimmed.replace(pat[0], pat[1]);
          break;
        }
      }
    }
    if (mapped === undefined || mapped === trimmed) return raw;
    var lead = raw.slice(0, raw.indexOf(trimmed));
    var tail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
    return lead + mapped + tail;
  }

  function _hasClass(el, cls) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === 'function') return el.classList.contains(cls);
    var c = ' ' + String(el.className || '') + ' ';
    return c.indexOf(' ' + cls + ' ') !== -1;
  }

  function _shouldSkipElement(el) {
    if (!el) return false;
    var tag = String(el.tagName || el.nodeName || '').toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE') return true;
    if (
      _hasClass(el, 'conv-title') ||
      _hasClass(el, 'note-title') ||
      _hasClass(el, 'note-body') ||
      _hasClass(el, 'ev-title') ||
      _hasClass(el, 'mail-subject') ||
      _hasClass(el, 'mail-snippet') ||
      _hasClass(el, 'brain-node-detail')
    ) return true;
    return false;
  }

  function _isInsideProtectedBubble(node) {
    var cur = node && node.parentElement ? node.parentElement : null;
    var inAllowedCard = false;
    while (cur) {
      if (_shouldSkipElement(cur)) return true;
      if (
        _hasClass(cur, 'eva-weather-card') ||
        _hasClass(cur, 'eva-quota-card') ||
        _hasClass(cur, 'code-copy-btn') ||
        _hasClass(cur, 'cw-tracker-card') ||
        _hasClass(cur, 'eva-mail-card') ||
        _hasClass(cur, 'eva-confirm-card')
      ) {
        inAllowedCard = true;
      }
      if (_hasClass(cur, 'msg-bubble')) {
        return !inAllowedCard;
      }
      cur = cur.parentElement || null;
    }
    return false;
  }

  function _processElementAttrs(el, toEn) {
    if (!el || typeof el.getAttribute !== 'function' || typeof el.setAttribute !== 'function') return;
    var tag = String(el.tagName || el.nodeName || '').toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    var store = _origAttrs ? (_origAttrs.get(el) || {}) : null;
    var changed = false;
    for (var i = 0; i < _TRANSLATE_ATTRS.length; i++) {
      var attr = _TRANSLATE_ATTRS[i];
      var cur = el.getAttribute(attr);
      if (cur == null || cur === '') continue;
      if (toEn) {
        var tr = _translateStrToEn(cur);
        if (tr !== cur) {
          if (store && store[attr] === undefined) { store[attr] = cur; changed = true; }
          el.setAttribute(attr, tr);
        }
      } else if (store && store[attr] !== undefined) {
        el.setAttribute(attr, store[attr]);
        delete store[attr];
        changed = true;
      }
    }
    if (store && changed && _origAttrs) _origAttrs.set(el, store);
  }

  function _processTextNode(node, toEn) {
    if (!node || node.nodeType !== 3) return;
    var val = node.nodeValue;
    if (!val || !val.trim()) return;
    if (_isInsideProtectedBubble(node)) return;
    var parent = node.parentElement;
    var pTag = parent ? String(parent.tagName || parent.nodeName || '').toUpperCase() : '';
    if (pTag === 'TEXTAREA') return;

    if (toEn) {
      var tr = _translateStrToEn(val);
      if (tr !== val) {
        if (_origText) {
          // Always save latest French source string before replacing
          _origText.set(node, val);
        }
        node.nodeValue = tr;
      }
    } else if (_origText && _origText.has(node)) {
      var orig = _origText.get(node);
      if (orig !== undefined) node.nodeValue = orig;
      _origText.delete(node);
    }
  }

  function _walkSubtree(node, toEn, insideAllowedCard) {
    if (!node) return;
    if (node.nodeType === 3) {
      if (!insideAllowedCard && _isInsideProtectedBubble(node)) return;
      _processTextNode(node, toEn);
      return;
    }
    if (node.nodeType !== 1) return;
    if (_shouldSkipElement(node)) return;

    var isAllowed = insideAllowedCard ||
      _hasClass(node, 'eva-weather-card') ||
      _hasClass(node, 'eva-quota-card') ||
      _hasClass(node, 'code-copy-btn') ||
      _hasClass(node, 'cw-tracker-card') ||
      _hasClass(node, 'eva-mail-card') ||
      _hasClass(node, 'eva-confirm-card');

    if (_hasClass(node, 'msg-bubble') && !isAllowed) {
      // Only descend to inspect allowed card widgets inside a message bubble
      var bKids = node.childNodes || [];
      for (var bk = 0; bk < bKids.length; bk++) {
        var child = bKids[bk];
        if (child && child.nodeType === 1 && (
          _hasClass(child, 'eva-weather-card') ||
          _hasClass(child, 'eva-weather-grid') ||
          _hasClass(child, 'eva-quota-card') ||
          _hasClass(child, 'code-copy-btn') ||
          _hasClass(child, 'cw-tracker-card') ||
          _hasClass(child, 'eva-mail-card') ||
          _hasClass(child, 'eva-confirm-card')
        )) {
          _walkSubtree(child, toEn, true);
        }
      }
      return;
    }

    _processElementAttrs(node, toEn);
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      _walkSubtree(kids[i], toEn, isAllowed);
    }
  }

  function translateSubtree(root, langOverride) {
    var doc = w.document;
    var target = root || (doc && doc.body);
    if (!target) return;
    var toEn = (langOverride || getLang()) === 'en';
    var prev = _applying;
    _applying = true;
    try {
      _walkSubtree(target, toEn, false);
    } finally {
      _applying = prev;
    }
  }

  function _flushMutations() {
    _flushScheduled = false;
    if (_applying || getLang() !== 'en') { _pendingNodes = []; return; }
    var batch = _pendingNodes.splice(0, _pendingNodes.length);
    for (var i = 0; i < batch.length; i++) {
      try { translateSubtree(batch[i], 'en'); } catch (_) {}
    }
  }

  function _syncObserver() {
    if (typeof w.MutationObserver !== 'function' || !w.document || !w.document.body) return;
    if (getLang() === 'en') {
      if (!_observer) {
        _observer = new w.MutationObserver(function (mutations) {
          if (_applying || getLang() !== 'en') return;
          for (var i = 0; i < mutations.length; i++) {
            var m = mutations[i];
            if (m.type === 'childList') {
              for (var a = 0; a < m.addedNodes.length; a++) _pendingNodes.push(m.addedNodes[a]);
            } else if (m.type === 'characterData' && m.target) {
              _pendingNodes.push(m.target);
            }
          }
          if (_pendingNodes.length && !_flushScheduled) {
            _flushScheduled = true;
            if (typeof Promise === 'function') Promise.resolve().then(_flushMutations);
            else setTimeout(_flushMutations, 0);
          }
        });
      }
      try {
        _observer.disconnect();
        _observer.observe(w.document.body, { childList: true, subtree: true, characterData: true });
      } catch (_) {}
    } else if (_observer) {
      try { _observer.disconnect(); } catch (_) {}
      _pendingNodes = [];
    }
  }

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

    // Pause observer while applying explicit translations
    var prevApplying = _applying;
    _applying = true;
    try {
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

      // Mapping explicite des éléments principaux de chat.html (Web & PC)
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

      // Passe de traduction DOM réversible sur toute l'UI restante (ou restauration FR exacte)
      if (doc.body) {
        translateSubtree(doc.body, lang);
      }
    } finally {
      _applying = prevApplying;
    }
    _syncObserver();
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
    translateSubtree: translateSubtree,
    DICT: DICT,
    EXACT_FR_TO_EN: EXACT_FR_TO_EN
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
