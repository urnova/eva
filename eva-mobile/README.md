# E.V.A Mobile (Android APK — Capacitor)

Application Android légère qui encapsule directement l'interface mobile en ligne **`https://eva.astraltechnologie.fr/chat`** avec :
- Notifications push natives (**FCM** / `LocalNotifications`) même application fermée.
- Accès natif **micro & caméra** (dictée vocale & Gemini Live).
- Vérification automatique des mises à jour **APK** via GitHub Releases (`urnova/eva/releases/latest`).

## Compiler l'APK (recommandé : GitHub Actions)
Aucun SDK Android lourd n'est requis sur le PC :
1. Sur GitHub → onglet **Actions** → **Build Android APK (E.V.A Mobile)** → **Run workflow** (ou pousser un tag `v*`).
2. L'APK `E.V.A-Android-v<version>.apk` est généré en artefact CI et attaché automatiquement à la GitHub Release.

## Secrets GitHub optionnels (signature release & FCM)
- `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_PASS` : signature release persistante (sans ces secrets, le workflow génère un APK debug installable).
- `GOOGLE_SERVICES_JSON_BASE64` : fichier `google-services.json` Firebase pour activer les notifications push FCM lorsque l'app est complètement fermée.

