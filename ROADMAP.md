# Valxo — Verbindliche Entwicklungs-Roadmap

Dieser Plan gliedert alle geplanten Upgrades für **Valxo** in 4 logisch aufeinander aufbauende, einzeln test- und auslieferbare Pakete.

---

## Verbindliche Leitplanken (gelten für alle 4 Pakete)

1. **Striktes Zero-Knowledge**: Master-Passwort, DEK/KEK, Klartext-Einträge, Tags, TOTP-Secrets, Sprachnotizen, PDFs und Google-Drive-Tokens verlassen das Gerät niemals unverschlüsselt und landen niemals im Klartext in `localStorage`, `sessionStorage`, Firestore oder Google Drive.
2. **100 % Abwärtskompatibilität**:
   - Bestehende Vaults (`v: 1`, PBKDF2-SHA256 200.000 Iterationen, AES-256-GCM) sowie alle Dateiformate (**VLX2**, **Legacy VLX1**, **CHUNK1**) bleiben uneingeschränkt lesbar.
   - Alle neuen Felder an `entry`, `field`, `channel` und `settings` sind **optional** mit sicheren Defaults.
3. **Kein Build-Zwang**: Reine native ES-Module (`.js` mit expliziten Endungen), Tailwind via CDN – direkt lauffähig auf GitHub Pages (`https://marlii77.github.io/Valxo/`).
4. **Desktop + iPhone Safari (PWA)**: Jedes Feature wird auf Desktop (`1440×900`) und iPhone (`390×844`, `100dvh`, Safe-Area-Insets, Touch-Gesten, Safari-APIs) ohne Konsolenfehler und ohne horizontalen Überlauf verifiziert.

---

## Paket 1: Alltag, Ordnung & Design ✅

**Ziel:** Schnelleres Erfassen, bessere Strukturierung im Alltag und personalisierbarer Look – ohne Krypto- oder Backend-Migration.

### Features
- [x] **1.1 Schnell-Vorlagen (Templates) beim Erstellen**
  - Auswahlleiste im Entry-Modal: *Ausweis*, *Bankverbindung*, *Vertrag*, *Auto*, *Gaming-Account* (+ *Leer*).
  - Befüllt passende Datenfelder (inkl. `secret`-Flag), vorgeschlagenen Ziel-Channel und optionales Ablaufdatum.
- [x] **1.2 Freie farbige Tags + Filter**
  - Optionale `entry.tags: [{ name, color }]` (z. B. `#steuer`, `#2026`, `#wichtig`) zusätzlich zu den Channels.
  - Tag-Editor mit Autovervollständigung vorhandener Tags, farbige Pills auf Karten/Chat-Nachrichten und Tag-Filterleiste neben der Suche.
- [x] **1.3 Ablaufdaten-Tracker mit Warn-Badge**
  - Optionales `entry.expiresAt` (`"YYYY-MM-DD"`) + konfigurierbares Warnfenster (`30` / `60` / `90` Tage) für Ausweise, TÜV, Verträge und Garantien.
  - Farbige Status-Badges (Amber bei ≤ 30–90 Tagen, Rose bei abgelaufen), Zähler/Schnellfilter in der Übersicht und Sortieroption *Nächster Ablauf*.
- [x] **1.4 Papierkorb (Soft-Delete)**
  - Löschen verschiebt Einträge zuerst per `entry.deletedAt` (Timestamp) in den verschlüsselten Papierkorb statt Drive/Firestore-Dateien sofort zu vernichten.
  - Eigene Papierkorb-Ansicht (Sidebar/Drawer) mit *Wiederherstellen*, *Endgültig löschen* (inkl. Drive-/Chunk-Bereinigung) und *Papierkorb leeren* (optional automatischer Hinweis ab 30 Tagen).
- [x] **1.5 Sortierung & globale Schnellsuche (`Strg+K` / `Cmd+K`)**
  - Sortier-Auswahl für Karten/Galerie: *Neueste*, *A–Z*, *Größe (Anhänge)*, *Ablaufdatum*.
  - Command-Palette-Modal über `Strg+K` / `Cmd+K` (und Such-Button): findet blitzschnell Einträge, Channels, Tags und Anhänge quer über alle Channels mit Tastatur-Navigation (`↑`/`↓`/`Enter`).
- [x] **1.6 Checklisten (`[ ]` / `[x]`) & klickbare Links/Telefonnummern**
  - Interaktive Markdown-Checkboxen (`- [ ]` / `- [x]`) in Chat-Nachrichten & Notizen – per Klick direkt abhakbar und sofort verschlüsselt gespeichert.
  - Sicheres Auto-Linking (nach `escapeHtml`) für `https://`/`http://` (`rel="noopener noreferrer"`), `mailto:` und `tel:` – unter Erhalt der bestehenden `||Spoiler||`-Syntax.
- [x] **1.7 Globales Drag-and-Drop auf das gesamte Fenster**
  - Ganzseitiges Drop-Overlay beim Hineinziehen von Dateien ins Browserfenster.
  - Im Chat-Modus landen gedroppte Dateien direkt im Chat-Composer; im Karten-/Galerie-Modus öffnet sich automatisch das Entry-Modal mit vorausgefüllten Anhängen.
- [x] **1.8 Design-Themes in den Einstellungen**
  - 4 abgestimmte Dark-Carbon-Akzentwelten über CSS-Custom-Properties (`data-theme` auf `<html>`, gespeichert in `state.settings.theme`):
    - **Emerald Mint** *(Standard – `#c9f8e6` / `#73e8c4`)*
    - **Ice Cyan** *(`#cffafe` / `#38bdf8`)*
    - **Amber Gold** *(`#fef3c7` / `#f59e0b`)*
    - **Pure Monochrome** *(`#f4f4f5` / `#a1a1aa`)*

### Betroffene Module & Dateien
- `css/styles.css` (Theme-Tokens, Tag-Badges, Drop-Overlay, Command-Palette, Checklisten)
- `js/config.js` (Templates, Tag-Farben, Theme-Definitionen)
- `js/state.js` (Sortier-/Filter-/Papierkorb-State, Checklisten- & Link-Formatter)
- `js/ui/channels.js`, `js/ui/cards.js`, `js/ui/chat.js`, `js/ui/modals.js`, `js/main.js`

### Abnahme (Definition of Done)
- Bestehende Einträge ohne `tags`, `expiresAt`, `deletedAt` laden fehlerfrei.
- Alle 8 Funktionen auf Desktop + iPhone Safari geprüft, 0 Konsolenfehler, Firestore-Dokument bleibt im 1-MB-Limit.

---

## Paket 2: Sicherheit Pro ✅

**Ziel:** Professionelle Passwortmanager- & Datenschutz-Funktionen bei voller Rückwärtskompatibilität für bestehende Tresore und GB-Dateien.

### Features
- [x] **2.1 Master-Passwort-Wechsel per DEK-Wrapping (`v: 2` Envelope)**
  - Trennung in **KEK** (Key Encryption Key aus Master-Passwort via PBKDF2-SHA256, 200.000 Iterationen) und **DEK** (256-Bit Data Encryption Key für Tresor & alle Anhänge).
  - **Nahtloses Upgrade ohne Re-Upload großer Drive-Dateien**: Beim ersten Passwort-Wechsel eines `v: 1`-Tresors wird der bisherige Schlüssel einmalig als DEK in das `v: 2`-Envelope übernommen (`{ v: 2, iterations: 200000, salt, kekIv, wrappedDek, iv, ciphertext, updatedAt }`), gewrappt mit dem neuen KEK.
  - Neue Tresore starten direkt im `v: 2`-Format; `decryptWithPassword()` liest weiterhin transparent `v: 1` und `v: 2`.
- [x] **2.2 Stealth- / Schulterblick-Modus**
  - Sofort-Blur (`body.stealth-blur`) für Titel, Werte, Chat-Inhalte und Vorschaubilder über Topbar-Button und Shortcut (`Strg+Shift+B` / `Cmd+Shift+B`).
  - Tap-/Hover-to-Peek für einzelne Felder + optionales Auto-Blur bei Fensterwechsel (`blur` / `visibilitychange`) in den Einstellungen.
- [x] **2.3 Auto-Clipboard-Wipe (30 Sek. inkl. Countdown)**
  - Nach dem Kopieren sensibler Felder läuft ein sichtbarer 30-Sekunden-Countdown (im Toast/Topbar-Pill).
  - Überschreibt die Zwischenablage nach Ablauf automatisch (mit Hinweis-Fallback, falls Safari/Browser Fokus für Clipboard-Write verlangt).
- [x] **2.4 2FA-Authenticator (TOTP) pro Eintrag**
  - Neues Modul `js/totp.js`: Base32-Decoder, `otpauth://`-URI-Parser und RFC-6238-Generator über Web Crypto `HMAC-SHA1`/`SHA-256` (komplett offline).
  - Feldtyp `type: "totp"` in `entry.fields[]` (abwärtskompatibel als Geheimfeld in alten Clients) mit Live-6-Stellen-Code, 30-Sek.-Fortschrittsring und 1-Klick-Kopie. Timer wird beim Sperren sauber gestoppt.
- [x] **2.5 Erweiterter Passwort-/PIN-Generator & Offline-Sicherheits-Check**
  - Generator-Popover direkt an jedem Geheimfeld (Länge, Groß-/Kleinbuchstaben, Zahlen, Sonderzeichen, reiner PIN-Modus, Passphrase-Modus, Entropie-Anzeige).
  - Lokaler Sicherheits-Check im Einstellungs-/Sicherheits-Tab: erkennt schwache Passwörter, zu kurze PINs und mehrfach verwendete Passwörter über alle Einträge – 100 % offline im RAM.
- [x] **2.6 Eintrags-Verlauf / Versionierung (letzte 5 Stände)**
  - Vor jedem Bearbeiten wird ein kompakter Diff/Snapshot der letzten maximal 5 Stände in `entry.history[]` (ohne doppelte Thumbnails/Binärdaten, größenbegrenzt wegen 1-MB-Firestore-Limit) verschlüsselt mitgespeichert.
  - Verlaufs-Ansicht im Entry-Modal zum Vergleichen und 1-Klick-Wiederherstellen älterer Werte.
- [x] **2.7 Optionales Biometrie-Entsperren (WebAuthn-PRF)**
  - Neues Modul `js/webauthn.js`: Face ID / Touch ID / Windows Hello über WebAuthn `prf`-Extension (erfordert `v: 2`-DEK-Envelope, da der PRF-Output einen zusätzlichen lokalen Wrapper für den DEK bildet).
  - Master-Passwort bleibt jederzeit vollständiger primärer Fallback; klare Feature-Detection auf Geräten/Browsern ohne PRF-Unterstützung.
- [x] **2.8 Druckbares Notfall- & Recovery-Kit**
  - Generiert eine reine Client-seitige Druckansicht (`@media print`) / PDF-Karte mit Konto-E-Mail, Valxo-URL, Erstellungsdatum, leeren Feldern zum handschriftlichen Eintragen des Master-Passworts und optionalem Offline-Backup-Hinweis – niemals automatische Speicherung des Klartext-Passworts.

### Betroffene Module & Dateien
- Neue Module: `js/totp.js`, `js/webauthn.js`
- Anpassungen: `js/crypto.js` (`v: 2` DEK-Wrapping), `js/firebase.js`, `js/state.js`, `js/ui/modals.js`, `js/ui/cards.js`, `js/ui/chat.js`, `js/main.js`, `css/styles.css`

### Abnahme (Definition of Done)
- Verifizierter Migrations-Test: bestehender `v: 1`-Tresor + VLX2-Datei → Passwort ändern → entsperren mit neuem Passwort → alte VLX2- & CHUNK1-Dateien öffnen fehlerfrei.
- TOTP-Test gegen RFC-6238-Testvektoren; `clearVaultMemory()` stoppt TOTP-, Clipboard- und Auto-Lock-Timer sauber.

---

## Paket 3: Medien & 5-TB-Power ✅

**Ziel:** Google Drive (5 TB / 100 GB pro Datei) und mobile Kamera-/Medien-Workflows voll ausschöpfen – alles clientseitig verschlüsselt.

### Features
- [x] **3.1 Galerie- & Zoom-Modus im Viewer**
  - Blättern durch alle Anhänge des aktuellen Eintrags/Channels per Pfeiltasten (`←`/`→`), On-Screen-Buttons und Touch-Swipe auf iPhone/iPad.
  - Pinch-to-Zoom / Doppel-Tap-Zoom und Zoom-Buttons (`+`/`-`/`Reset`) für Bilder im File-Viewer.
- [x] **3.2 Globale Medien-Galerie mit Typ-Filter**
  - Kanalübergreifende Medien-Ansicht (auch in „Übersicht (Alle)“) mit Filter-Pills: *Alle*, *Fotos*, *Videos*, *PDFs*, *Audio/Sonstiges*.
  - Zeigt Dateigröße, Speicherort (Drive/Firebase) und Quell-Channel; Klick öffnet direkt den Viewer mit Galerie-Navigation.
- [x] **3.3 Optionale Foto-Komprimierung & Kamera-Scan beim Upload**
  - Direkter Kamera-Button im Entry-Modal & Chat-Composer (`accept="image/*" capture="environment"` für nativen iOS/Android-Scanner).
  - Optionale clientseitige Komprimierungs-Stufen (*Original*, *Optimiert ~400 KB*, *Dokument S/W-Kontrast*) per Canvas-Resize & JPEG/WebP-Re-Encoding vor der Verschlüsselung.
- [x] **3.4 Mehrere Fotos → 1 PDF lokal im Browser erstellen**
  - Neues leichtgewichtiges Modul `js/pdf.js` (ohne schwere Frameworks – direktes Einbetten von JPEG-Seiten in ein standardkonformes PDF 1.4 lokal im Browser).
  - Mehrere ausgewählte oder abfotografierte Seiten umsortieren, drehen, als eine PDF-Datei bündeln und verschlüsselt nach Drive (VLX2) oder Firestore (CHUNK1) hochladen.
- [x] **3.5 Verschlüsselte Audio-Sprachnotizen**
  - Aufnahme-Button im Chat-Composer & Entry-Modal über `MediaRecorder` mit automatischer Safari/Chrome-MIME-Wahl (`audio/mp4` auf iOS Safari, `audio/webm;codecs=opus` auf Desktop).
  - Live-Aufnahmedauer, Vorschau-Wiedergabe, Abbrechen und verschlüsselter Upload als Audio-Anhang mit Inline-Player.
- [x] **3.6 QR-Code-Button für Felder**
  - Neues leichtgewichtiges Modul `js/qr.js` (reines clientseitiges SVG/Canvas-QR-Rendering, keinerlei externe QR-API!).
  - 1-Klick-QR-Overlay für Links, beliebige Feldwerte, WLAN-Zugangsdaten (`WIFI:T:WPA;S:...;P:...;;`) und SEPA/IBAN-GiroCode (`BCD\n002...`).
- [x] **3.7 Speicher-Analyse & Drive-Manager**
  - Übersichts-Panel in den Einstellungen: Tresor-Dokumentgröße (Anteil am 1-MB-Firestore-Limit inkl. Inline-Thumbnail-Budget), Firebase-Chunk-Nutzung vs. Google-Drive-Belegung und Liste der größten Dateien.
  - **Verwaiste Drive-Dateien finden**: Vergleicht Dateien im Drive-Ordner `Valxo/*` (per `drive.file` Scope) gegen alle bekannten `driveFileId`s im entschlüsselten Tresor und erlaubt gezieltes Aufräumen nach Bestätigung.

### Betroffene Module & Dateien
- Neue Module: `js/pdf.js`, `js/qr.js`, `js/media.js` (Komprimierung, Kamera-Scan, Sprachaufnahme)
- Anpassungen: `js/drive.js` (Ordner-/Datei-Inventar für Drive-Manager), `js/ui/viewer.js`, `js/ui/cards.js`, `js/ui/chat.js`, `js/ui/modals.js`, `css/styles.css`

### Abnahme (Definition of Done)
- Alle Medien-Erzeugungen (Komprimierung, Multi-Foto-PDF, Audio-Aufnahme, QR-Code) arbeiten 100 % offline/clientseitig ohne Drittanbieter-Uploads.
- Verwaiste-Dateien-Löschung erfolgt niemals automatisch, sondern erst nach expliziter Vorschau & Bestätigung.
- iPhone Safari Test für Kamera-Scan, Touch-Swipe/Zoom und `audio/mp4`-Sprachnotiz bestanden.

---

## Paket 4: Architektur-Skalierung (Firestore) ✅

**Ziel:** Aufhebung des harten 1-MB-Limits für das gesamte Tresor-Dokument durch saubere Aufteilung pro Channel – bei 100 % sicherer, unterbrechungsfester Migration bestehender Tresore.

### Ziel-Architektur (Firestore)
- **Root-Manifest** (`vaults/{uid}/data/main`):
  - Speichert das verschlüsselte Tresor-Envelope (`schemaVersion: 2`, `channels[]`, `settings`, DEK-Wrapper `v: 2`, Channel-Index/Revisionen) – bleibt dauerhaft sehr klein (< 50 KB).
- **Verschlüsselte Channel-Dokumente** (`vaults/{uid}/channels/{channelId}`):
  - Jeder Channel erhält ein eigenes AES-256-GCM-verschlüsseltes Dokument (bis ~950 KB pro Channel statt 950 KB für den gesamten Tresor!).
  - Jeder Eintrag liegt verschlüsselt im Dokument seines Channels; `chunks/{attId}_{i}` und Google Drive (`Valxo / <Channel>`) bleiben unverändert.

### Migrations- & Sicherheitskonzept
- [x] **4.1 Dual-Read-Fähigkeit**: App erkennt automatisch `schemaVersion: 1` (Einzeldokument) und `schemaVersion: 2` (Pro-Channel-Dokumente) beim Entsperren.
- [x] **4.2 Sichere, idempotente Auto-Migration**:
  1. Vor Start der Migration optionalen automatischen lokalen Backup-Export anbieten/sichern.
  2. Alle verschlüsselten Channel-Dokumente (`vaults/{uid}/channels/{channelId}`) zuerst schreiben und per Rücklese-Check verifizieren.
  3. Erst nach 100 % erfolgreichem Schreiben aller Channels das Manifest `vaults/{uid}/data/main` auf `schemaVersion: 2` umschalten (bei Abbruch bleibt der alte `schemaVersion: 1`-Stand vollständig intakt!).
- [x] **4.3 Selektiver Realtime-Sync & Offline-Cache pro Channel**:
  - Nur geänderte Channels werden bei Edits neu verschlüsselt und geschrieben (deutlich schneller & weniger Firestore-Writes).
  - Offline-Cache (`localStorage` / optional verschlüsselte IndexedDB für > 5 MB Offline-Tresore) und Pending-Sync-Queue pro Channel.
- [x] **4.4 Backup Export/Import v2 (Abwärtskompatibel)**:
  - Export bündelt Manifest + alle verschlüsselten Channel-Blobs in eine einzige verschlüsselte `.json`-Datei.
  - Import unterstützt weiterhin alte `v: 1`-Einzeldokument-Backups nahtlos.
- [x] **4.5 Firestore Security Rules Update**:
  - Dokumentierte Regel-Erweiterung für `match /vaults/{uid}/channels/{channelId}` (`request.auth != null && request.auth.uid == uid`), vor Aktivierung der Migration zu prüfen.

### Betroffene Module & Dateien
- `js/firebase.js` (Channel-Collection-Sync, Migrations-Engine, Per-Channel Write-Queue)
- `js/crypto.js` (AAD-Bindung optional an `channelId` gegen Cross-Channel-Substitution)
- `js/ui/modals.js` (Multi-Channel-Backup Export/Import, Migrations-Dialog)
- `js/main.js`, `AGENTS.md`

### Abnahme (Definition of Done)
- Simulierter Abbruch mitten in der Migration führt zu null Datenverlust.
- Alter `v: 1`-Backup-Import funktioniert fehlerfrei und triggert bei Bedarf saubere Migration.
- Firestore Security Rules für `vaults/{uid}/channels/{channelId}` dokumentiert und vor Rollout verifiziert.

---

## Empfohlene Umsetzungsreihenfolge

1. **Paket 1** *(Alltag, Ordnung & Design)* — sofortiger Nutzen im Alltag, geringe Komplexität.
2. **Paket 2** *(Sicherheit Pro)* — legt mit dem `v: 2` DEK-Wrapping das Fundament für Biometrie & spätere Skalierung.
3. **Paket 3** *(Medien & 5-TB-Power)* — schöpft Google Drive & iPhone-PWA voll aus.
4. **Paket 4** *(Architektur-Skalierung)* — skaliert Firestore auf tausende Einträge & Inline-Thumbnails pro Channel.
