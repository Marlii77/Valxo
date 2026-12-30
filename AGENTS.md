# AGENTS.md — Valxo Projekt-Dokumentation

Valxo ist eine **Zero-Knowledge PWA** (gehostet über GitHub Pages unter `https://marlii77.github.io/Valxo/`) mit Firebase Auth/Firestore-Sync, Google-Drive-Dateispeicher (bis 100 GB pro Datei im VLX2-Blockformat) und einer Discord-artigen Channel-Oberfläche mit 3 Ansichten (**Chat | Karten | Galerie**).

---

## 1. Architektur & Dateistruktur (Kein Build-Zwang!)

Das Projekt verwendet **reine native ES-Module** und Tailwind via CDN, damit GitHub Pages ohne Bundler/Build-Schritt direkt aus `main` funktioniert. Relative Importe müssen immer vollständige `.js`-Endungen nutzen (`./crypto.js`).

```text
Valxo/
├── index.html                 # HTML-Shell, PWA-Meta-Tags, Modals & Entrypoint (./js/main.js)
├── manifest.json              # Web App Manifest (standalone Vollbild für iOS/Android)
├── css/styles.css             # Dark-Carbon & Mint Design-Tokens, Glassmorphism, Animationen
├── icons/
│   ├── icon.svg               # Vektor-Logo (Hexagon-Stern)
│   ├── apple-touch-icon.png   # 180×180 vollflächiges PNG für iOS Homescreen
│   ├── icon-192.png           # 192×192 PWA-Icon
│   ├── icon-512.png           # 512×512 PWA-Icon
│   └── icon-maskable-512.png  # 512×512 Maskable-Icon (80%-Safe-Zone)
└── js/
    ├── config.js              # Firebase/Drive-Konfig, Krypto-/Block-Konstanten, DEFAULT_CHANNELS, ICONS
    ├── crypto.js              # Web Crypto API (PBKDF2, AES-256-GCM, VLX2, Legacy VLX1, CHUNK1)
    ├── state.js               # Zentraler App-State, localStorage-Safe-Wrapper, Format-/Thumb-Utils
    ├── firebase.js            # Firebase App/Auth/Firestore, Write-Queue, CHUNK1, Realtime-Sync
    ├── drive.js               # Google Drive OAuth 2.0 (GSI), Ordner-Cache, VLX2 Upload & Range-Download
    ├── ui/
    │   ├── modals.js          # Toasts, Clipboard, Confirm-, Entry- & Settings-/Backup-Modal
    │   ├── viewer.js          # File-Viewer (VLX2-Streaming, showSaveFilePicker >250 MB, VLX1, CHUNK1)
    │   ├── channels.js        # Sidebar, Mobile-Drawer, Quick-Pills, Channel-Modal, View-Switcher
    │   ├── chat.js            # Chat-Stream, Pin-Filter, Sticky-Composer, Passwort-Schnellkarte, Drag&Drop
    │   └── cards.js           # Karten-Grid, Galerie-Grid, gemeinsame Eintrags-Aktionen & renderEntries()
    └── main.js                # Boot-Watchdog, Auth/Unlock-Flow, Auto-Lock-Timer & Modul-Verdrahtung
```

### Strikter Abhängigkeits-DAG (keine zirkulären Imports!)
- `config.js` → *(keine)*
- `crypto.js`, `state.js` → `config.js`
- `firebase.js`, `drive.js` → `config.js`, `crypto.js`, `state.js` (UI-Rückmeldungen nur über `configure*Callbacks`)
- `ui/modals.js` → Kernmodule (erhält `renderEntries`, `lockVault` etc. über `initModals`)
- `ui/viewer.js`, `ui/channels.js`, `ui/chat.js` → Kernmodule + `ui/modals.js`
- `ui/cards.js` → Kernmodule + `ui/modals.js`, `ui/viewer.js`, `ui/channels.js`, `ui/chat.js`
- `main.js` → verdrahtet alle Module beim Start

---

## 2. Unveränderliche Sicherheits- & Kompatibilitäts-Invarianten

**Nichts davon darf jemals gebrochen werden:**

1. **Zero-Knowledge & RAM-Hygiene**
   - Master-Passwort, abgeleiteter `CryptoKey`, Klartext-Einträge und Google-Drive-Access-Token liegen **ausschließlich im RAM** (`state`). Niemals in `localStorage`, `sessionStorage` oder Firestore im Klartext ablegen.
   - `clearVaultMemory()` in `js/main.js` muss beim Sperren/Abmelden alle sensiblen State-Felder, laufende `AbortController`, Object-URLs und DOM-Container leeren.
   - Auto-Lock basiert auf Echtzeit-Zeitstempeln (`Date.now() - state.lastActivityAt`, iOS-Standby-sicher) und pausiert während aktiver Transfers (`state.activeTransfers > 0`).
2. **Firestore-Pfade & Limits (`spark-plan-eb503`)**
   - Haupt-Tresor: `vaults/{uid}/data/main` — Sicherheitslimit `MAX_FIRESTORE_DOC_BYTES = 950_000` Bytes (< 1 MB).
   - Datei-Chunks (≤ 10 MB): `vaults/{uid}/chunks/{attId}_{i}` (480 KiB Klartext pro Chunk, Format `CHUNK1`). Beim Lesen weiterhin `d.data || d.ciphertext` unterstützen.
   - Offline-Cache-Keys: `valxo_cache_${uid}` und `valxo_pending_${uid}` (speichern ausschließlich den verschlüsselten Blob).
   - Inline-Mini-Vorschaubilder (`att.thumb`): Maximalbudget `MAX_TOTAL_INLINE_THUMB_BYTES = 420_000` Bytes gesamt im Tresor-Dokument.
3. **Krypto-Formate (100 % abwärtskompatibel)**
   - **Vault-Blob (`v: 1`)**: `{ v: 1, iterations: 200000, salt (16B b64), iv (12B b64), ciphertext (AES-256-GCM b64), updatedAt }`. PBKDF2-SHA256, 200.000 Iterationen.
   - **Entschlüsseltes Payload**: `{ entries: [...], channels: [...], settings: { autoLockMinutes } }`. Alte Vaults ohne `channels` (oder als reines Array) werden in `applyDecryptedPayload()` automatisch auf `DEFAULT_CHANNELS` gemappt.
   - **Entries**: Neue Felder immer **optional** mit sinnvollen Defaults ergänzen, bestehende Keys (`id`, `kind`, `channelId`, `category`, `title`, `fields`, `attachments`, `note`, `pinned`, `createdAt`, `updatedAt`) beibehalten.
   - **VLX2 (Google Drive, bis 100 GB)**:
     - 36-Byte Big-Endian Header: Magic `VLX2` (4B) + `chunkSize` 8 MiB (4B) + `chunkCount` (4B) + `plainSize` 64-bit (`hi`/`lo`, 8B) + `fileTag` (16B).
     - Blöcke: `12B IV` + `AES-256-GCM(plain, iv, AAD)` (28B Overhead).
     - AAD (25B): `VLX2` (4B) + Big-Endian `chunkIndex` (4B) + `isLast ? 1 : 0` (1B) + `fileTag` (16B).
     - Resumable Upload in `drive.js` muss 256-KiB-Ausrichtung (`DRIVE_ALIGN_UNIT`) und HTTP `308`-Resume einhalten.
   - **Legacy VLX1 (Drive Read-Fallback)**: Optionales 4B-Präfix `VLX1` + 12B IV + AES-GCM-Ciphertext (`decryptVlx1Bytes`).
4. **Google Drive Scope & Ordner**
   - Minimaler Scope `https://www.googleapis.com/auth/drive.file`, Ordnerstruktur `Valxo / <Channel>` über `getDriveFolderForChannel()`.

---

## 3. Design- & PWA-Richtlinien

- **Farben**: Dark Carbon (`#090b0d` Hintergrund, `#0d1013` Sidebar, `#121519` Karten), Mint-Akzente (`#c9f8e6` primärer CTA, `#73e8c4` Glow/Progress), Cyan/Teal (`.btn-open`).
- **Typografie**: `Inter` (UI) + `JetBrains Mono` (Codes, Passwörter, Größen, Timer).
- **Mobile / iOS PWA**: Immer `100dvh`, `.pt-safe` / `.pb-safe` (`env(safe-area-inset-*)`) und `.modal-sheet` nutzen, damit iOS-Notch und Home-Indicator niemals Buttons verdecken. Keine nativen `alert()` / `confirm()` — immer `showToast()` und `openConfirmModal()` verwenden.
- **XSS-Schutz**: Alle Nutzerdaten in Template-Strings zwingend über `escapeHtml()` (oder `formatChatTextWithSpoilers()`) escapen.

---

## 4. Leitfaden für geplante Features

### 1. 2FA-TOTP (Authenticator-Codes im Tresor)
- **Datenmodell**: Optionales Feld-Attribut `type: "totp"` (oder `totp: { secret, digits: 6, period: 30, algorithm: "SHA-1" }`) innerhalb von `entry.fields[]` — alte Clients zeigen es dann einfach als normales Geheimfeld an.
- **Umsetzung**: Neues Modul `js/totp.js` (Base32-Decoder + `crypto.subtle` HMAC-SHA1/SHA256 nach RFC 6238, `otpauth://`-URI-Parser). Rendering als Live-6-Stellen-Code + 30s-Fortschrittsring + 1-Klick-Kopie in `js/ui/cards.js` / `js/ui/modals.js`. Timer in `main.js` beim Sperren sauber stoppen.

### 2. Master-Passwort-Wechsel per DEK (Envelope Encryption)
- **Wichtig für Drive/Firestore-Dateien**: Bestehende Dateien in VLX2/VLX1/CHUNK1 wurden direkt mit dem bisherigen `masterKey` verschlüsselt!
- **Abwärtskompatibles Upgrade (`v: 2`)**:
  - Beim Wechsel oder Upgrade wird der bisherige `masterKey` (falls `extractable: true` für das einmalige Re-Wrap neu abgeleitet) bzw. ein neuer 256-bit **DEK** als Daten-Schlüssel genutzt.
  - **Sicherer Weg ohne Re-Upload von GB-Dateien**: Den alten PBKDF2-Key beim einmaligen Upgrade als **Legacy-DEK** in das `v: 2`-Envelope übernehmen (d. h. DEK = Raw-Bytes des bisherigen Keys, gewrappt mit neuem KEK via `AES-KW` oder `AES-GCM` + neuem `salt` + `iterations: 200000`). Ergebnis: Master-Passwort-Wechsel dauert < 1 Sekunde und **alle** 100-GB-VLX2-Dateien bleiben ohne Neuverschlüsselung lesbar!
  - Blob-Format `v: 2`: `{ v: 2, iterations: 200000, salt, kekIv, wrappedDek, iv, ciphertext, updatedAt }`. `decryptWithPassword()` unterstützt `v === 1` (direkt) und `v === 2` (KEK → unwrap DEK → decrypt).

### 3. Stealth-Blur (Schulterblick-Schutz)
- **Umsetzung**: Boolean `state.stealthBlur` + `settings.stealthAutoBlur` (optional in `state.settings`).
- CSS-Klasse `body.stealth-blur` in `css/styles.css` verpixelt `.field-val`, `.chat-msg-card`, `.thumb-frame img` und Galerie-Thumbnails (`filter: blur(8px)`), mit Hover/Tap-to-Peek oder Toggle-Button in der Topbar + Tastenkürzel (z. B. `Ctrl/Cmd + Shift + B`) sowie optionalem Auto-Blur bei `window` `blur` / `visibilitychange`.

### 4. Ablaufdaten (Ausweise, Verträge, Lizenzen)
- **Datenmodell**: Optionales `expiresAt` (ISO-Datum `"YYYY-MM-DD"` oder Timestamp) direkt am `entry`-Objekt (kompatibel zu bestehenden Einträgen).
- **UI**: Optionales Datumsfeld im `entry-modal`, farbige Badge auf Karten/Chat-Nachrichten (z. B. Amber ≤ 30 Tage, Rose abgelaufen) und optionaler Schnellfilter / Zähler in den Overview-Karten.

### 5. Kamera-Scan (Dokumente direkt abfotografieren & verschlüsseln)
- **Umsetzung**: Direkt im Entry-Modal & Chat-Composer ein Kamera-Button mit `<input type="file" accept="image/*" capture="environment">` (funktioniert nativ auf iOS/Android ohne zusätzliche Permissions) oder optionaler `getUserMedia`-Overlay-Vorschau mit Canvas-Kompression/Kontrast-Optimierung. Das erzeugte JPEG/WebP-`File` fließt direkt in `addFilesToDraft()` / `addFilesToChatDraft()` und wird wie gewohnt lokal verschlüsselt (Drive VLX2 oder Firestore CHUNK1).

---

## 5. Lokale Entwicklung & Prüf-Checkliste

1. **Lokalen Server starten** (Web Crypto API benötigt `https://`, `localhost` oder `127.0.0.1`):
   ```bash
   python -m http.server 8000 --bind 127.0.0.1
   ```
2. **Öffnen**: `http://127.0.0.1:8000/`
3. **Vor jedem Push auf `main` prüfen**:
   - 0 Konsolenfehler & 0 fehlgeschlagene Netzwerk-Requests (`200 OK` für `manifest.json`, `css/styles.css`, `icons/*`, `js/**/*.js`).
   - Desktop-Viewport (`1440×900`) und iPhone-Viewport (`390×844`) ohne horizontalen Überlauf testen.
   - Keine Änderungen an `PBKDF2_ITERATIONS`, VLX2-Header/AAD, VLX1-Fallback oder CHUNK1 ohne explizite Migrations-Tests.
