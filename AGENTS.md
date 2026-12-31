# AGENTS.md — Valxo Projekt-Dokumentation

Valxo ist eine **Zero-Knowledge PWA** (gehostet über GitHub Pages unter `https://marlii77.github.io/Valxo/`) mit Firebase Auth/Firestore-Sync (Schema v1 Einzeldokument & Schema v2 Pro-Channel-Skalierung), Google-Drive-Dateispeicher (bis 100 GB pro Datei im VLX2-Blockformat) und einer Discord-artigen Channel-Oberfläche mit 3 Ansichten (**Chat | Karten | Galerie**).

---

## 1. Architektur & Dateistruktur (Kein Build-Zwang!)

Das Projekt verwendet **reine native ES-Module** und Tailwind via CDN, damit GitHub Pages ohne Bundler/Build-Schritt direkt aus `main` funktioniert. Relative Importe müssen immer vollständige `.js`-Endungen nutzen (`./crypto.js`).

```text
Valxo/
├── index.html                 # HTML-Shell, PWA-Meta-Tags, Modals & Entrypoint (./js/main.js)
├── manifest.json              # Web App Manifest (standalone Vollbild für iOS/Android)
├── firestore.rules            # Referenz-Security-Rules für data/, channels/ und chunks/
├── ROADMAP.md                 # Abgeschlossene 4-Pakete-Roadmap
├── css/styles.css             # Dark-Carbon & 8 Themes (Blue/Mono/Mint/Amber/Purple/Red/Brown/RGB), Stealth, Print-Kit
├── icons/                     # SVG + 180/192/512/maskable PNG PWA-Icons
└── js/
    ├── config.js              # Firebase/Drive-Konfig, Krypto-/Block-Konstanten, Templates, 8 Themes, 16 Icons
    ├── ambient.js             # Login-/Lock-Konstellations-Canvas (0 % GPU-Last nach Login)
    ├── crypto.js              # Web Crypto (PBKDF2, AES-256-GCM, v1/v2 DEK, Channel-AAD, VLX2, VLX1, CHUNK1)
    ├── totp.js                # Offline 2FA-TOTP (Base32, otpauth://, RFC 6238 HMAC-SHA1/256/512)
    ├── security.js            # Passwort-/PIN-/Passphrase-Generator, Entropie & Offline-Sicherheits-Check
    ├── webauthn.js            # Optionales Biometrie-Entsperren (Face ID / Windows Hello per WebAuthn-PRF)
    ├── qr.js                  # Offline QR-Model-2-Encoder (ISO 18004, SVG/PNG, WLAN, SEPA GiroCode)
    ├── pdf.js                 # Offline Multi-Foto -> PDF 1.4 Generator (/DCTDecode JPEG)
    ├── media.js               # Foto-Komprimierung, Dokument S/W-Kontrast & MediaRecorder Sprachnotizen
    ├── state.js               # Zentraler App-State, Storage-Wrapper, Tags, Ablaufdaten, Checklisten, Thumbs
    ├── firebase.js            # Firebase Auth/Firestore, Schema v1+v2 Dual-Read, Migration, IndexedDB-Cache, CHUNK1
    ├── drive.js               # Google Drive OAuth 2.0 (GSI), Ordner-Cache, VLX2 Upload/Range-Download, Inventar
    ├── ui/
    │   ├── modals.js          # Toasts, Auto-Clipboard-Wipe, Entry-/Settings-/QR-/PDF-/Voice-/Storage-/Migration-Modals
    │   ├── viewer.js          # File-Viewer (VLX2-Streaming, Galerie-Swipe, Image-Zoom, VLX1, CHUNK1)
    │   ├── previews.js        # Lazy clientseitige Datei-Vorschau-Hydration (Bilder, Videos, PDFs, Audio-Waveform, Text)
    │   ├── channels.js        # Sidebar, Mobile-Drawer, Quick-Pills, Papierkorb, Channel-Modal, View-Switcher
    │   ├── chat.js            # Chat-Stream, Pin-Filter, Composer (Kamera/PDF/Voice/Passwort), Drag&Drop
    │   └── cards.js           # Karten-Grid, visuelle Datei-Vorschau-Kacheln, globale Medien-Galerie, TOTP, Inline-Audio, QR
    └── main.js                # Boot-Watchdog, Auth/Biometrie-Unlock, Auto-Lock, Stealth-Blur & Global Drag&Drop
```

### Strikter Abhängigkeits-DAG (keine zirkulären Imports!)
- `config.js`, `ambient.js`, `totp.js`, `qr.js`, `pdf.js`, `media.js` → *(keine)*
- `crypto.js`, `state.js` → `config.js`
- `security.js` → *(Web Crypto)*
- `webauthn.js` → `crypto.js`, `state.js`
- `firebase.js`, `drive.js` → `config.js`, `crypto.js`, `state.js` (UI-Rückmeldungen nur über `configure*Callbacks`)
- `ui/modals.js` → Kernmodule + `totp.js`, `security.js`, `webauthn.js`, `qr.js`, `pdf.js`, `media.js`
- `ui/viewer.js`, `ui/channels.js`, `ui/chat.js` → Kernmodule + `ui/modals.js` (`chat.js` + `media.js`, `viewer.js` + `media.js`)
- `ui/previews.js` → Kernmodule + `media.js`, `ui/viewer.js`
- `ui/cards.js` → Kernmodule + `totp.js`, `ui/modals.js`, `ui/viewer.js`, `ui/previews.js`, `ui/channels.js`, `ui/chat.js`
- `main.js` → verdrahtet alle Module beim Start

---

## 2. Unveränderliche Sicherheits- & Kompatibilitäts-Invarianten

**Nichts davon darf jemals gebrochen werden:**

1. **Zero-Knowledge & RAM-Hygiene**
   - Master-Passwort, abgeleiteter `CryptoKey` / DEK, Klartext-Einträge, TOTP-Secrets, Sprachnotizen und Google-Drive-Access-Token liegen **ausschließlich im RAM** (`state`). Niemals Klartext in `localStorage`, `sessionStorage`, IndexedDB, Firestore oder Drive ablegen.
   - `clearVaultMemory()` in `js/main.js` leert beim Sperren/Abmelden alle sensiblen State-Felder, laufende `AbortController`, TOTP-/Clipboard-Timer, Mikrofon-Streams, Object-URLs (Viewer, Inline-Audio, PDF-Builder) und DOM-Container.
   - Auto-Lock basiert auf Echtzeit-Zeitstempeln (`Date.now() - state.lastActivityAt`, iOS-Standby-sicher) und pausiert während aktiver Transfers (`state.activeTransfers > 0`).
2. **Firestore-Pfade, Limits & Security Rules (`spark-plan-eb503`)**
   - Haupt-Tresor / Root-Manifest: `vaults/{uid}/data/main` — Sicherheitslimit `MAX_FIRESTORE_DOC_BYTES = 950_000` Bytes (< 1 MB).
   - Pro-Channel-Dokumente (Schema v2): `vaults/{uid}/channels/{channelId}` — je 950 KB pro Channel, verschlüsselt mit AES-256-GCM + AAD `VLX-CH-V2:<channelId>`.
   - Datei-Chunks (≤ 10 MB): `vaults/{uid}/chunks/{attId}_{i}` (480 KiB Klartext pro Chunk, Format `CHUNK1`). Beim Lesen weiterhin `d.data || d.ciphertext` unterstützen.
   - Offline-Cache-Keys: `valxo_cache_${uid}`, `valxo_pending_${uid}`, `valxo_ch_cache_${uid}_${chId}`, `valxo_ch_pending_${uid}` sowie IndexedDB `valxo_offline_v2` (speichern ausschließlich verschlüsselte Ciphertext-Blobs).
   - Security Rules siehe [firestore.rules](file:///c:/Users/Mathe/OneDrive/Desktop/Valxo/firestore.rules) (`request.auth != null && request.auth.uid == uid` für `data/`, `channels/` und `chunks/`).
3. **Krypto-Formate (100 % abwärtskompatibel)**
   - **Vault-Blob `v: 1` (Legacy)**: `{ v: 1, iterations: 200000, salt, iv, ciphertext, updatedAt }`. PBKDF2-SHA256, 200.000 Iterationen.
   - **Vault-Blob `v: 2` (DEK Envelope)**: `{ v: 2, iterations: 200000, salt, kekIv, wrappedDek, iv, ciphertext, updatedAt }` mit DEK-Wrap-AAD `VLX-DEK-V2`. `decryptWithPassword()` liest transparent `v: 1` & `v: 2`.
   - **Schema v1 vs. Schema v2**: `hydrateUnlockedVault()` erkennt automatisch `schemaVersion: 1` (alle Einträge in `data/main`) und `schemaVersion: 2` (Root-Manifest in `data/main`, Einträge pro Channel in `channels/{channelId}`). Migration erfolgt atomar per *Write → 100 % Read-Back Verify → Manifest Switch*.
   - **VLX2 (Google Drive, bis 100 GB)**: 36-Byte Big-Endian Header (`VLX2` + 8 MiB `chunkSize` + `chunkCount` + 64-bit `plainSize` + 16B `fileTag`), Blöcke `12B IV + AES-256-GCM(plain, iv, 25B AAD)`, 256-KiB-Ausrichtung (`DRIVE_ALIGN_UNIT`) + HTTP-308-Resume.
   - **Legacy VLX1 (Drive Read-Fallback)**: Optionales 4B-Präfix `VLX1` + 12B IV + AES-GCM-Ciphertext (`decryptVlx1Bytes`).
4. **Google Drive Scope & Ordner**
   - Minimaler Scope `https://www.googleapis.com/auth/drive.file`, Ordnerstruktur `Valxo / <Channel>`.

---

## 3. Design- & PWA-Richtlinien

- **Farben**: Dark Carbon (`#070709`), 8 umschaltbare Themes über `data-theme` auf `<html>` (`cyan` Standard Electric Blue, `mono`, `mint`, `amber`, `purple`, `red`, `brown`, `rgb` Rainbow Spectrum).
- **Typografie**: `Inter` (UI) + `JetBrains Mono` (Codes, Passwörter, Größen, Timer).
- **Mobile / iOS PWA**: Immer `100dvh`, `.pt-safe` / `.pb-safe` (`env(safe-area-inset-*)`), `.modal-sheet` und **keine RegExp-Lookbehinds** (`(?<`) für ältere iOS-Safari-Versionen. Keine nativen `alert()` / `confirm()` — immer `showToast()` und `openConfirmModal()`.
- **XSS-Schutz**: Alle Nutzerdaten in Template-Strings zwingend über `escapeHtml()` (oder `formatChatTextWithSpoilers()`) escapen.

---

## 4. Lokale Entwicklung & Prüf-Checkliste

1. **Lokalen Server starten** (Web Crypto API benötigt `https://`, `localhost` oder `127.0.0.1`):
   ```bash
   python -m http.server 8000 --bind 127.0.0.1
   ```
2. **Öffnen**: `http://127.0.0.1:8000/`
3. **Vor jedem Push auf `main` prüfen**:
   - 0 Konsolenfehler & 0 fehlgeschlagene Netzwerk-Requests (`200 OK` für `manifest.json`, `css/styles.css`, `icons/*`, `js/**/*.js`).
   - Desktop-Viewport (`1440×900`) und iPhone-Viewport (`390×844`) ohne horizontalen Überlauf testen.
   - Keine Änderungen an `PBKDF2_ITERATIONS`, VLX2-Header/AAD, VLX1-Fallback, CHUNK1 oder DEK-Wrap-AAD ohne explizite Migrations-Tests.
