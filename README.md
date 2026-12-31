<div align="center">

<img src="./icons/icon.svg" width="88" height="88" alt="Valxo Hexagon-Star Logo" />

# VALXO

### **Zero-Knowledge Encrypted Vault PWA · 100 GB VLX2 Cloud Storage · Discord-Style Channels**

<p>
  <a href="https://marlii77.github.io/Valxo/">
    <img src="https://img.shields.io/badge/LIVE_APP-marlii77.github.io%2FValxo-0d6dff?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live App" />
  </a>
  <img src="https://img.shields.io/badge/Crypto-AES--256--GCM_%2B_PBKDF2-10b981?style=for-the-badge&logo=letsencrypt&logoColor=white" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/Drive_VLX2-Bis_100_GB_%2F_Datei-f59e0b?style=for-the-badge&logo=googledrive&logoColor=white" alt="Google Drive VLX2" />
  <img src="https://img.shields.io/badge/Stack-Pure_ES_Modules_(0_Build)-a855f7?style=for-the-badge&logo=javascript&logoColor=white" alt="Pure ES Modules" />
  <img src="https://img.shields.io/badge/PWA-iOS_%26_Desktop_Ready-ef4444?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Ready" />
</p>

<p>
  <a href="#-features-im-überblick"><strong>✨ Features</strong></a> ·
  <a href="#-sicherheit--kryptografie"><strong>🔐 Sicherheit</strong></a> ·
  <a href="#-8-design-themes--rgb-spectrum"><strong>🎨 Themes &amp; RGB</strong></a> ·
  <a href="#-architektur"><strong>🧱 Architektur</strong></a> ·
  <a href="#-tastenkürzel"><strong>⌨️ Shortcuts</strong></a> ·
  <a href="#-lokaler-schnellstart"><strong>⚡ Schnellstart</strong></a>
</p>

</div>

---

> [!IMPORTANT]
> **100 % Zero-Knowledge by Design:** Master-Passwort, abgeleitete Schlüssel (DEK), Klartext-Einträge, 2FA-TOTP-Secrets, Sprachnotizen und Google-Drive-Tokens existieren **ausschließlich im flüchtigen RAM** deines Browsers. Weder Firebase noch Google Drive sehen jemals unverschlüsselte Daten – beim Sperren oder Abmelden wird der komplette Arbeitsspeicher sofort geleert.

> [!TIP]
> **Direkt loslegen ohne Installation:** Öffne [**Valxo Live**](https://marlii77.github.io/Valxo/) im Browser oder füge die Seite auf iOS/Android über *„Zum Home-Bildschirm“* als echte Vollbild-PWA hinzu.

---

## ✨ Features im Überblick

Valxo kombiniert die Übersicht eines **Passwort- & Dokumenten-Tresors**, die Geschwindigkeit eines **Discord-artigen Channel-Chats** und die Kapazität eines **100-GB-Ende-zu-Ende-verschlüsselten Cloud-Speichers** – komplett ohne Build-Step oder Backend-Server.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🗂️ Alltag, Ordnung &amp; Workspace</h3>
      <ul>
        <li><strong>Discord-Style Channels</strong> mit 3 umschaltbaren Ansichten: <strong>Chat | Karten | Galerie</strong></li>
        <li><strong>Lückenloses Masonry-Grid</strong> mit cleanen Übersichtskarten &amp; <em>„Inhalt öffnen“</em>-Detail-Modal</li>
        <li><strong>7 Schnell-Vorlagen:</strong> Text, Passwort, Ausweis, Bank, Vertrag, Auto &amp; Gaming</li>
        <li><strong>16 Chunky-Kachel-Icons</strong> mit intelligenter Auto-Erkennung &amp; Icon-Picker</li>
        <li><strong>Farbige <code>#Tags</code></strong>, Ablaufdaten-Tracker (30–90 Tage Warn-Badge) &amp; Filterleiste</li>
        <li><strong>Papierkorb (Soft-Delete)</strong> mit Wiederherstellen &amp; endgültigem Löschen</li>
        <li><strong>Checklisten</strong> (<code>[ ]</code> / <code>[x]</code>), <strong>Spoiler</strong> (<code>||geheim||</code>), klickbare Links &amp; Telefonnummern</li>
        <li><strong>Globale Schnellsuche</strong> (<code>Strg+K</code>) &amp; <strong>Globales Drag &amp; Drop</strong> aufs gesamte Fenster</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🔐 Sicherheit Pro</h3>
      <ul>
        <li><strong>DEK-Envelope (<code>v2</code>):</strong> Master-Passwort jederzeit änderbar – ohne große Drive-Dateien neu zu verschlüsseln</li>
        <li><strong>Offline 2FA-Authenticator (TOTP):</strong> RFC 6238 (SHA-1/256/512), <code>otpauth://</code>-Import, 30s-Countdown &amp; 1-Klick-Copy</li>
        <li><strong>Passwort-, PIN- &amp; Passphrase-Generator</strong> inkl. Entropie-Anzeige &amp; Offline-Sicherheits-Audit</li>
        <li><strong>Stealth- / Schulterblick-Modus</strong> (<code>Strg+Shift+B</code>): Sofort-Blur für Titel, Felder &amp; Vorschauen</li>
        <li><strong>Auto-Clipboard-Wipe:</strong> Leert kopierte Geheimnisse automatisch nach 30 Sek. inkl. Countdown</li>
        <li><strong>Biometrie-Entsperren:</strong> Face ID / Windows Hello über <strong>WebAuthn-PRF</strong> (Master-Passwort bleibt Fallback)</li>
        <li><strong>Eintrags-Verlauf:</strong> Letzte 5 Versionen pro Eintrag lokal verschlüsselt wiederherstellbar</li>
        <li><strong>Druckbares Notfall- &amp; Recovery-Kit</strong> direkt aus dem Browser</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎬 Medien &amp; 100-GB-Power</h3>
      <ul>
        <li><strong>Google Drive <code>VLX2</code>-Streaming:</strong> Dateien bis <strong>100 GB</strong> in 8-MiB-Blöcken mit HTTP-308-Resume &amp; minimalem <code>drive.file</code>-Scope</li>
        <li><strong>Visuelle Datei-Vorschauen:</strong> Clientseitig entschlüsselte Previews für Fotos, Videos, PDFs, Audio-Waveforms &amp; Text</li>
        <li><strong>Galerie-Viewer:</strong> Swipe &amp; Pfeiltasten, stufenloser Bild-Zoom &amp; Direct-Download</li>
        <li><strong>Kamera-Scan &amp; Foto-Komprimierung:</strong> Optimiert Handyfotos lokal (z. B. 8 MB → ~400 KB) oder als S/W-Dokument</li>
        <li><strong>Offline Multi-Foto → PDF:</strong> Mehrere Fotos direkt im Browser zu einem verschlüsselten PDF 1.4 bündeln</li>
        <li><strong>Verschlüsselte Sprachnotizen:</strong> Mikrofon-Aufnahme direkt im Chat oder Eintrag</li>
        <li><strong>Offline QR-Codes:</strong> WLAN-Zugang, SEPA-GiroCode (IBAN) &amp; Links ohne externe API</li>
        <li><strong>Speicher-Analyse &amp; Drive-Inventar:</strong> Belegung prüfen, größte Dateien &amp; verwaiste Drive-Dateien finden</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>⚡ Skalierung &amp; Performance</h3>
      <ul>
        <li><strong>Multi-Channel Architektur (Schema v2):</strong> Eigene verschlüsselte Firestore-Dokumente pro Channel (je 1 MB Limit) mit AAD-Bindung <code>VLX-CH-V2:&lt;channelId&gt;</code></li>
        <li><strong>Atomare Live-Migration:</strong> <em>Write → 100 % Read-Back Verify → Manifest-Switch</em> mit voller Rückwärtskompatibilität zu Schema v1</li>
        <li><strong>Verschlüsselter Offline-Cache:</strong> IndexedDB + LocalStorage speichern ausschließlich Ciphertext-Blobs</li>
        <li><strong>Zero-Build Native ES Modules:</strong> 19 saubere Module mit striktem azyklischem Abhängigkeits-DAG – direkt hostbar auf GitHub Pages</li>
        <li><strong>GPU-optimierte Obsidian-UI:</strong> Statisches GPU-gecachtes Grid, isolierte Modal-Layer, 0 Leerlauf-Animationen im Tresor</li>
        <li><strong>Hanging Security Badge:</strong> Interaktiver Ausweis-Login &amp; Entsperr-Screen mit Konstellations-Canvas</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🎨 8 Design-Themes & RGB Spectrum

Wechsle das komplette Erscheinungsbild (Titel-Gradients, Inner-Glow-Buttons, aktive Sidebar-Pills, Architektur-Grid & Login-Lanyard) direkt in den Einstellungen – inklusive dynamischem **RGB Spectrum**:

| Theme | ID | Charakter | Farbakzent |
| :--- | :---: | :--- | :---: |
| **Electric Blue** *(Standard)* | `cyan` | Valxo Signature · Luminous Cobalt | ![#0d6dff](https://img.shields.io/badge/-%230d6dff-0d6dff?style=flat-square) ![#93c5fd](https://img.shields.io/badge/-%2393c5fd-93c5fd?style=flat-square) |
| **Pure Monochrome** | `mono` | Minimalistisches Obsidian & Silber | ![#2c313b](https://img.shields.io/badge/-%232c313b-2c313b?style=flat-square) ![#f4f4f5](https://img.shields.io/badge/-%23f4f4f5-f4f4f5?style=flat-square) |
| **Emerald Mint** | `mint` | Klassischer Valxo-Mint-Glow | ![#0b8f64](https://img.shields.io/badge/-%230b8f64-0b8f64?style=flat-square) ![#c9f8e6](https://img.shields.io/badge/-%23c9f8e6-c9f8e6?style=flat-square) |
| **Amber Gold** | `amber` | Warmes Gold & Bernstein | ![#c26a08](https://img.shields.io/badge/-%23c26a08-c26a08?style=flat-square) ![#fbbf24](https://img.shields.io/badge/-%23fbbf24-fbbf24?style=flat-square) |
| **Neon Lila** | `purple` | Intensives Royal-Violett | ![#7c3aed](https://img.shields.io/badge/-%237c3aed-7c3aed?style=flat-square) ![#c084fc](https://img.shields.io/badge/-%23c084fc-c084fc?style=flat-square) |
| **Crimson Rot** | `red` | Sattes Rubin- & Laserrot | ![#c81e2b](https://img.shields.io/badge/-%23c81e2b-c81e2b?style=flat-square) ![#f87171](https://img.shields.io/badge/-%23f87171-f87171?style=flat-square) |
| **Warm Braun** | `brown` | Edles Espresso & Kupfer-Bronze | ![#6e4123](https://img.shields.io/badge/-%236e4123-6e4123?style=flat-square) ![#c89668](https://img.shields.io/badge/-%23c89668-c89668?style=flat-square) |
| **🌈 RGB Spectrum** | `rgb` | Flüssiger 12-Sek.-Rainbow-Farbwechsel (12 Hz, lagfrei) | ![RGB](https://img.shields.io/badge/Rainbow-Live_Spectrum-ff3b5c?style=flat-square) |

---

## 🧱 Architektur

```mermaid
flowchart LR
    subgraph Client["Browser RAM (Zero-Knowledge · Web Crypto API)"]
        UI["UI Layer (Chat · Karten · Galerie · Modals)"]
        CRYPTO["Krypto-Engine (PBKDF2 · AES-256-GCM · DEK v2)"]
        MEDIA["Offline-Tools (TOTP · QR · PDF 1.4 · Audio · Previews)"]
        VLX["VLX2 Block-Streamer (8 MiB Blöcke · 25B AAD)"]
        UI --> CRYPTO
        UI --> MEDIA
        UI --> VLX
    end

    subgraph Cloud["Cloud-Speicher (Nur Ciphertext!)"]
        FB["Firebase Auth & Firestore\nvaults/{uid}/data/main\nvaults/{uid}/channels/{chId}\nvaults/{uid}/chunks/{attId}_{i}"]
        GD["Google Drive (drive.file)\nValxo / <Channel> / *.vlx2\nbis 100 GB pro Datei"]
        IDB["IndexedDB & LocalStorage\nVerschlüsselter Offline-Cache"]
    end

    CRYPTO -->|"Schema v1/v2 + CHUNK1"| FB
    CRYPTO -->|"Ciphertext-Blobs"| IDB
    VLX -->|"HTTP-308 Resumable + Range"| GD
```

---

## 🔐 Sicherheit & Kryptografie

<details>
<summary><strong>Krypto-Formate, VLX2-Spezifikation &amp; RAM-Hygiene anzeigen</strong></summary>

### 1. Tresor-Verschlüsselung (`v1` & `v2` DEK Envelope)
- **Schlüsselableitung:** `PBKDF2-HMAC-SHA256` mit **200.000 Iterationen** und zufälligem 16-Byte Salt (`KEK`).
- **v2 DEK Envelope (Standard):** Ein zufälliger 256-Bit Data Encryption Key (`DEK`) verschlüsselt alle Daten per `AES-256-GCM` (12-Byte zufällige IV). Der `DEK` wird mit dem `KEK` und AAD `VLX-DEK-V2` gewrappt – dadurch lässt sich das Master-Passwort in Millisekunden ändern, ohne Dateien auf Drive neu hochzuladen.
- **Schema v2 Pro-Channel:** Jeder Channel liegt als eigenes verschlüsseltes Dokument unter `vaults/{uid}/channels/{channelId}` mit kryptografischer AAD-Bindung `VLX-CH-V2:<channelId>` (verhindert Cross-Channel-Substitution).
- **100 % Abwärtskompatibel:** Bestehende `v1`-Tresore, `VLX1`-Dateien und `CHUNK1`-Anhänge werden transparent entschlüsselt.

### 2. Google Drive `VLX2`-Blockformat (bis 100 GB / Datei)
| Offset | Größe | Feld | Beschreibung |
| :---: | :---: | :--- | :--- |
| `0` | 4 B | `magic` | ASCII `VLX2` |
| `4` | 4 B | `chunkSize` | Klartext-Blockgröße (`8 MiB`, Big-Endian) |
| `8` | 4 B | `chunkCount` | Anzahl verschlüsselter Blöcke |
| `12` | 8 B | `plainSize` | 64-Bit Original-Dateigröße |
| `20` | 16 B | `fileTag` | Zufällige Datei-ID (in jeder Block-AAD gebunden) |
| `36+` | variabel | `blocks[]` | Je Block: `12 B IV + AES-256-GCM(plain, iv, 25 B AAD)` |

### 3. RAM-Hygiene & Schutzmechanismen
- `clearVaultMemory()` löscht beim Sperren/Abmelden alle Schlüssel, Einträge, Preview-Caches, laufende `AbortController`, TOTP-/Clipboard-Timer, Mikrofon-Streams und `blob:`-URLs.
- Echtzeit-Auto-Lock (`Date.now() - lastActivityAt`, iOS-Standby-sicher) pausiert automatisch während laufender Datei-Transfers.
- Strenge Firestore Security Rules ([`firestore.rules`](./firestore.rules)): Jeder Nutzer hat ausschließlich Lese-/Schreibzugriff auf seinen eigenen `vaults/{uid}`-Baum.

</details>

---

## ⌨️ Tastenkürzel

<details>
<summary><strong>Alle Power-User Shortcuts anzeigen</strong></summary>

| Tastenkombination | Aktion |
| :---: | :--- |
| `Strg` + `K` / `⌘` + `K` | Globale Schnellsuche / Command-Palette (Channels, Tags & Einträge) |
| `Strg` + `Shift` + `B` | Stealth- / Schulterblick-Modus sofort umschalten |
| `Esc` | Aktives Modal, Viewer oder Menü schließen |
| `←` / `→` *(im Viewer)* | Durch alle Anhänge eines Eintrags oder der Galerie blättern |
| `Mausrad` / `Pinch` *(im Viewer)* | Stufenloser Bild-Zoom & Drag-Pan |

</details>

---

## 📁 Projektstruktur

<details>
<summary><strong>Dateistruktur (19 native ES-Module, 0 Bundler) anzeigen</strong></summary>

```text
Valxo/
├── index.html                 # PWA-Shell, Modals, Hanging-Badge-Login & Entrypoint
├── manifest.json              # Web App Manifest (iOS/Android Standalone Vollbild)
├── firestore.rules            # Firestore Security Rules (data/, channels/, chunks/)
├── ROADMAP.md                 # Abgeschlossene 4-Pakete-Roadmap
├── AGENTS.md                  # Technische Architektur- & Sicherheits-Dokumentation
├── css/
│   └── styles.css             # Luminous Obsidian UI, 8 Themes, Masonry, Stealth, Print-Kit
├── icons/                     # SVG + 180/192/512/maskable PNG PWA-Icons
└── js/
    ├── config.js              # Firebase/Drive-Konfig, Krypto-Konstanten, Templates, 8 Themes, Icons
    ├── crypto.js              # Web Crypto (PBKDF2, AES-256-GCM, DEK v2, Channel-AAD, VLX2/VLX1/CHUNK1)
    ├── state.js               # Zentraler RAM-State, RGB-Spectrum-Engine, Tags, Checklisten, Thumbs
    ├── ambient.js             # Login/Lock Konstellations-Canvas (0 % Last nach Login)
    ├── firebase.js            # Firebase Auth/Firestore, Schema v1+v2 Dual-Read, Migration, IndexedDB
    ├── drive.js               # Google Drive OAuth 2.0, Ordner-Cache, VLX2 Upload/Download, Inventar
    ├── totp.js                # Offline 2FA-TOTP (RFC 6238, Base32, otpauth://)
    ├── security.js            # Passwort-/PIN-/Passphrase-Generator, Entropie & Audit
    ├── webauthn.js            # Biometrie-Entsperren (Face ID / Windows Hello via WebAuthn-PRF)
    ├── qr.js                  # Offline QR-Model-2-Encoder (SVG/PNG, WLAN, SEPA GiroCode)
    ├── pdf.js                 # Offline Multi-Foto → PDF 1.4 Generator
    ├── media.js               # Foto-Komprimierung, Dokument-S/W-Scan & Sprachnotizen
    ├── ui/
    │   ├── channels.js        # Sidebar, Mobile-Drawer, Papierkorb, Channel-Modal, View-Switcher
    │   ├── chat.js            # Chat-Stream, Pin-Filter, Composer & Drag&Drop
    │   ├── cards.js           # Masonry-Karten, Detail-Modal, Medien-Galerie, TOTP, Inline-Audio
    │   ├── previews.js        # Lazy clientseitige Datei-Vorschau-Hydration (RAM-only)
    │   ├── viewer.js          # VLX2-Streaming-Viewer, Galerie-Swipe & Zoom
    │   └── modals.js          # Alle Modals (Entry, Settings, QR, PDF, Voice, Storage, Migration)
    └── main.js                # Boot-Watchdog, Auth/Biometrie-Unlock, Auto-Lock & RAM-Wipe
```

</details>

---

## ⚡ Lokaler Schnellstart

Da die Web Crypto API einen sicheren Kontext (`https://`, `localhost` oder `127.0.0.1`) erfordert, starte einfach einen beliebigen statischen HTTP-Server – **kein `npm install`, kein Build-Schritt**:

```bash
# 1. Repository klonen
git clone https://github.com/Marlii77/Valxo.git
cd Valxo

# 2. Lokalen Dev-Server starten (Python 3)
python -m http.server 8000 --bind 127.0.0.1
```

Öffne anschließend **`http://127.0.0.1:8000/`** im Browser.

> [!NOTE]
> **Self-Hosting:** Wenn du Valxo mit deinem eigenen Firebase-Projekt und Google-Drive-OAuth-Client betreiben möchtest, trage deine Projekt-IDs in [`js/config.js`](./js/config.js) ein und übernehme die Sicherheitsregeln aus [`firestore.rules`](./firestore.rules) in deine Firestore Console.

---

<div align="center">

**Gebaut mit reinem HTML, CSS & nativen ES-Modulen — Zero Dependencies, Zero Knowledge.**

[🚀 Valxo jetzt öffnen](https://marlii77.github.io/Valxo/)

</div>
