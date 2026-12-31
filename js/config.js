// =========================================================================
// VALXO KONFIGURATION (Firebase, Google Drive OAuth 2.0, Krypto & Defaults)
// =========================================================================

export const firebaseConfig = {
  apiKey: "AIzaSyC-FJKCIfzjHKKY-e1jUXRnTme6dIqoOu8",
  authDomain: "spark-plan-eb503.firebaseapp.com",
  projectId: "spark-plan-eb503",
  storageBucket: "spark-plan-eb503.firebasestorage.app",
  messagingSenderId: "1096795403087",
  appId: "1:1096795403087:web:22b85e1a4562e91eb5cb3a"
};

export const GOOGLE_DRIVE_CLIENT_ID = "1096795403087-aljb32ajlohm1pur1il162frpie3v6dm.apps.googleusercontent.com";
export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE_DRIVE_ROOT_FOLDER = "Valxo";

// Speicher-, Krypto- und Blockgrößen (NICHT ändern – Abwärtskompatibilität!)
export const PBKDF2_ITERATIONS = 200000;
export const MAX_FIRESTORE_DOC_BYTES = 950000;             // Sicherheitsabstand zu 1 MB Firestore-Limit
export const MAX_FIREBASE_FILE_SIZE = 10 * 1024 * 1024;    // 10 MB pro Datei in Firestore-Chunks
export const FIRESTORE_CHUNK_SIZE = 480 * 1024;            // 480 KiB Klartext pro Firestore-Chunk (Base64 < 650 KB)
export const MAX_DRIVE_FILE_SIZE = 100 * 1024 * 1024 * 1024; // 100 GB pro Datei auf Google Drive
export const DRIVE_CHUNK_SIZE = 8 * 1024 * 1024;           // 8 MiB Klartext pro VLX2-Block
export const DRIVE_ALIGN_UNIT = 256 * 1024;                // Google Drive Resumable Upload verlangt 256-KiB-Vielfache
export const VLX2_HEADER_SIZE = 36;                        // 4B Magic + 4B ChunkSize + 4B ChunkCount + 8B Size + 16B FileTag
export const VLX2_BLOCK_OVERHEAD = 28;                     // 12B IV + 16B GCM Auth-Tag
export const LARGE_FILE_STREAM_THRESHOLD = 250 * 1024 * 1024; // Ab 250 MB Direkt-Streaming auf Festplatte empfehlen
export const MAX_ATTACHMENTS_PER_ENTRY = 20;
export const MAX_TOTAL_INLINE_THUMB_BYTES = 420000;        // Budget für verschlüsselte Mini-Vorschaubilder im Firestore-Dokument

// Standard-Channels (Discord-ähnliche Struktur + automatische Migration bestehender Kategorien)
export const DEFAULT_CHANNELS = [
  { id: "ch-allgemein", name: "allgemein", group: "Schnell-Chat", defaultView: "chat", legacyCategory: "Sonstiges" },
  { id: "ch-passwoerter", name: "passwörter", group: "Schnell-Chat", defaultView: "chat", legacyCategory: null },
  { id: "ch-identitaet", name: "identität", group: "Tresor", defaultView: "cards", legacyCategory: "Identität" },
  { id: "ch-finanzen", name: "finanzen", group: "Tresor", defaultView: "cards", legacyCategory: "Finanzen" },
  { id: "ch-dokumente", name: "dokumente", group: "Tresor", defaultView: "cards", legacyCategory: "Dokumente" },
  { id: "ch-auto", name: "auto-technik", group: "Tresor", defaultView: "cards", legacyCategory: "Auto/Technik" },
  { id: "ch-vertraege", name: "verträge", group: "Tresor", defaultView: "cards", legacyCategory: "Verträge" },
  { id: "ch-medien", name: "medien", group: "Medien", defaultView: "gallery", legacyCategory: null }
];

// =========================================================================
// DESIGN-THEMES (Paket 1.8 + Erweiterte Farbpalette & RGB Spectrum)
// =========================================================================
export const THEMES = [
  { id: "cyan", name: "Electric Blue", desc: "Valxo Standard", primary: "#93c5fd", strong: "#0d6dff" },
  { id: "mono", name: "Pure Monochrome", desc: "Minimalistisch", primary: "#f4f4f5", strong: "#a1a1aa" },
  { id: "mint", name: "Emerald Mint", desc: "Frisch & leuchtend", primary: "#c9f8e6", strong: "#14b882" },
  { id: "amber", name: "Amber Gold", desc: "Warm & edel", primary: "#fef3c7", strong: "#f59e0b" },
  { id: "purple", name: "Neon Lila", desc: "Violett & intensiv", primary: "#e9d5ff", strong: "#9333ea" },
  { id: "red", name: "Crimson Rot", desc: "Sattes Rubinrot", primary: "#fecaca", strong: "#dc2626" },
  { id: "brown", name: "Warm Braun", desc: "Espresso & Bronze", primary: "#e7cdb4", strong: "#854d27" },
  {
    id: "rgb",
    name: "RGB Spectrum",
    desc: "Rainbow Farbwechsel",
    primary: "#ff3b5c",
    strong: "#0ea5ff",
    swatchGradient: "linear-gradient(135deg, #ff3b5c 0%, #ffb800 25%, #22e58b 50%, #0ea5ff 75%, #a855f7 100%)"
  }
];

// =========================================================================
// FARBIGE TAG-PALETTE (Paket 1.2)
// =========================================================================
export const TAG_COLORS = {
  emerald: {
    label: "Mint",
    dot: "bg-emerald-300",
    pill: "bg-emerald-400/15 text-emerald-200 border-emerald-400/25 hover:bg-emerald-400/20",
    active: "bg-emerald-300 text-[#08110e] border-emerald-300 font-semibold"
  },
  cyan: {
    label: "Cyan",
    dot: "bg-sky-300",
    pill: "bg-sky-400/15 text-sky-200 border-sky-400/25 hover:bg-sky-400/20",
    active: "bg-sky-300 text-[#06131c] border-sky-300 font-semibold"
  },
  amber: {
    label: "Amber",
    dot: "bg-amber-300",
    pill: "bg-amber-400/15 text-amber-200 border-amber-400/25 hover:bg-amber-400/20",
    active: "bg-amber-300 text-[#1a1204] border-amber-300 font-semibold"
  },
  rose: {
    label: "Rose",
    dot: "bg-rose-400",
    pill: "bg-rose-500/15 text-rose-200 border-rose-400/25 hover:bg-rose-500/20",
    active: "bg-rose-400 text-[#1f060c] border-rose-400 font-semibold"
  },
  violet: {
    label: "Violett",
    dot: "bg-violet-300",
    pill: "bg-violet-400/15 text-violet-200 border-violet-400/25 hover:bg-violet-400/20",
    active: "bg-violet-300 text-[#140a24] border-violet-300 font-semibold"
  },
  zinc: {
    label: "Neutral",
    dot: "bg-zinc-300",
    pill: "bg-white/[0.06] text-zinc-200 border-white/[0.12] hover:bg-white/[0.12]",
    active: "bg-zinc-200 text-[#090b0d] border-zinc-200 font-semibold"
  }
};

export const TAG_COLOR_KEYS = Object.keys(TAG_COLORS);

// =========================================================================
// SCHNELL-VORLAGEN / TEMPLATES (Paket 1.1)
// =========================================================================
export const ENTRY_TEMPLATES = [
  {
    id: "text",
    label: "Text",
    suggestedIcon: "note",
    titlePlaceholder: "z. B. Schnelle Notiz oder Liste",
    suggestedChannelId: null,
    suggestedTag: null,
    hasExpiryHint: false,
    sections: ["text"],
    fields: []
  },
  {
    id: "passwort",
    label: "Passwort",
    suggestedIcon: "key",
    titlePlaceholder: "z. B. Google, Discord, Amazon",
    suggestedChannelId: "ch-passwoerter",
    suggestedTag: null,
    hasExpiryHint: false,
    sections: ["fields"],
    fields: [
      { label: "Benutzername / E-Mail", value: "", secret: false },
      { label: "Passwort", value: "", secret: true },
      { label: "Website / App", value: "", secret: false }
    ]
  },
  {
    id: "ausweis",
    label: "Ausweis",
    suggestedIcon: "id",
    titlePlaceholder: "z. B. Personalausweis",
    suggestedChannelId: "ch-identitaet",
    suggestedTag: { name: "ausweis", color: "cyan" },
    hasExpiryHint: true,
    sections: ["fields"],
    fields: [
      { label: "Ausweisnummer", value: "", secret: false },
      { label: "Ausstellungsbehörde", value: "", secret: false },
      { label: "Ausgestellt am", value: "", secret: false },
      { label: "PIN / PUK", value: "", secret: true }
    ]
  },
  {
    id: "bank",
    label: "Bank",
    suggestedIcon: "bank",
    titlePlaceholder: "z. B. Girokonto Hauptbank",
    suggestedChannelId: "ch-finanzen",
    suggestedTag: { name: "finanzen", color: "emerald" },
    hasExpiryHint: true,
    sections: ["fields"],
    fields: [
      { label: "IBAN", value: "", secret: false },
      { label: "BIC", value: "", secret: false },
      { label: "Bank / Institut", value: "", secret: false },
      { label: "Kartennummer", value: "", secret: false },
      { label: "Online-Banking PIN", value: "", secret: true }
    ]
  },
  {
    id: "vertrag",
    label: "Vertrag",
    suggestedIcon: "contract",
    titlePlaceholder: "z. B. Stromvertrag / Handyvertrag",
    suggestedChannelId: "ch-vertraege",
    suggestedTag: { name: "vertrag", color: "amber" },
    hasExpiryHint: true,
    sections: ["fields"],
    fields: [
      { label: "Anbieter", value: "", secret: false },
      { label: "Vertragsnummer", value: "", secret: false },
      { label: "Kündigungsfrist", value: "", secret: false },
      { label: "Monatliche Kosten", value: "", secret: false },
      { label: "Kunden-PIN", value: "", secret: true }
    ]
  },
  {
    id: "auto",
    label: "Auto",
    suggestedIcon: "car",
    titlePlaceholder: "z. B. VW Golf / KFZ-Daten",
    suggestedChannelId: "ch-auto",
    suggestedTag: { name: "auto", color: "violet" },
    hasExpiryHint: true,
    sections: ["fields"],
    fields: [
      { label: "Kennzeichen", value: "", secret: false },
      { label: "FIN / Fahrgestellnr.", value: "", secret: false },
      { label: "Versicherung & Policennr.", value: "", secret: false },
      { label: "Nächster TÜV / HU", value: "", secret: false },
      { label: "Werkstatt / Kontakt", value: "", secret: false }
    ]
  },
  {
    id: "gaming",
    label: "Gaming",
    suggestedIcon: "gamepad",
    titlePlaceholder: "z. B. Steam / Roblox / PSN",
    suggestedChannelId: "ch-passwoerter",
    suggestedTag: { name: "gaming", color: "rose" },
    hasExpiryHint: false,
    sections: ["fields"],
    fields: [
      { label: "Plattform / Spiel", value: "", secret: false },
      { label: "Benutzername", value: "", secret: false },
      { label: "E-Mail", value: "", secret: false },
      { label: "Passwort", value: "", secret: true },
      { label: "Backup- / Recovery-Code", value: "", secret: true }
    ]
  }
];

// =========================================================================
// WÄHLBARE KACHEL-ICONS (Bold Chunky Solid-Silhouette Stil wie Referenzset)
// Alle Icons nutzen fill="currentColor" + evenodd Cutouts für einheitlichen Look
// =========================================================================
export const ENTRY_ICONS = [
  {
    id: "note",
    label: "Text / Notiz",
    // Exakt wie Bild 1 & Bild 2 (unten rechts): leicht gekipptes Dokument mit 2 Balken-Cutouts + klobiger Stift
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M3.2 4.2L15.1 2.7C16.2 2.55 17.2 3.35 17.35 4.45L18.45 12.1L12.6 18.1L12.4 20.4L7.25 21.05C6.15 21.2 5.15 20.4 5 19.3L3.2 4.2ZM6.6 7.55L13.5 6.65L13.75 8.75L6.85 9.65L6.6 7.55ZM7.2 11.75L11.55 11.2L11.8 13.3L7.45 13.85L7.2 11.75Z"/><path d="M19.55 11.55L22.35 14.35L17.45 19.25L14.65 16.45L19.55 11.55Z"/><path d="M13.9 17.2L16.7 20L13.25 21.35L13.9 17.2Z"/>`
  },
  {
    id: "key",
    label: "Passwort / Schlüssel",
    // Chunky gekippter Schlüssel im selben Stil
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M8.8 11.4C6.1 11.9 3.6 13.7 3.1 16.4C2.5 19.5 4.7 22.1 7.8 22.3C10.9 22.5 13.4 20.1 13.6 17.1L14.9 15.8L16.6 17.3L18.7 15.1L17.1 13.6L18.5 12.2L20.4 13.8L22.4 11.7L18.9 8.4L21.5 5.8L18.8 3.2L11.1 10.9C10.4 11.1 9.6 11.25 8.8 11.4ZM7.8 18.6C6.75 18.6 5.95 17.75 6.05 16.7C6.15 15.7 7 14.95 8 15C9 15.05 9.8 15.9 9.7 16.9C9.6 17.9 8.8 18.6 7.8 18.6Z"/>`
  },
  {
    id: "lock",
    label: "Tresor / Schloss",
    // Chunky gekipptes Vorhängeschloss mit dickem Bügel & Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M7.2 10.4L6.7 8.1C6.1 5.1 8.1 2.4 11.1 2C14.1 1.6 16.7 3.6 17.2 6.6L17.6 8.9L19.1 8.7C20.2 8.55 21.15 9.35 21.3 10.45L22.3 18.2C22.45 19.3 21.65 20.3 20.55 20.45L6.5 22.25C5.4 22.4 4.4 21.6 4.25 20.5L3.25 12.75C3.1 11.65 3.9 10.7 5 10.55L7.2 10.4ZM9.7 9.9L14.8 9.25L14.4 6.95C14.15 5.5 12.85 4.55 11.45 4.75C10.05 4.95 9.15 6.2 9.4 7.65L9.7 9.9ZM12.4 13.6C11.35 13.75 10.65 14.7 10.8 15.75C10.9 16.4 11.3 16.9 11.85 17.15L12.1 19.1L14.1 18.85L13.85 16.9C14.3 16.5 14.55 15.9 14.45 15.25C14.3 14.2 13.4 13.45 12.4 13.6Z"/>`
  },
  {
    id: "shield",
    label: "Sicherheit / 2FA",
    // Chunky gekippter Schild mit fettem Haken-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M11.1 2.2L20 4.5C20.8 4.7 21.35 5.45 21.3 6.3L20.9 12.3C20.6 17.1 17.4 20.7 12.4 22.3C7.2 21.4 3.5 18.2 3.1 13.3L2.6 7.3C2.55 6.45 3.05 5.65 3.85 5.35L11.1 2.2ZM16.65 9.45L14.8 7.85L10.75 12.55L8.65 10.75L7.05 12.6L11 16L16.65 9.45Z"/>`
  },
  {
    id: "id",
    label: "Ausweis / Identität",
    // Chunky gekippte Ausweiskarte mit Kopf/Schulter + Linien-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M2.2 6.2L19.6 4.1C20.7 3.95 21.7 4.75 21.85 5.85L22.9 14.9C23.05 16 22.25 17 21.15 17.15L3.75 19.25C2.65 19.4 1.65 18.6 1.5 17.5L0.45 8.45C0.3 7.35 1.1 6.35 2.2 6.2ZM7.7 8.4C6.55 8.55 5.75 9.6 5.9 10.75C6.05 11.9 7.1 12.7 8.25 12.55C9.4 12.4 10.2 11.35 10.05 10.2C9.9 9.05 8.85 8.25 7.7 8.4ZM5.4 16.55L11.4 15.8C11.1 13.95 9.65 13 7.95 13.2C6.25 13.4 5.15 14.7 5.4 16.55ZM13.2 8.75L19.2 8L19.45 10.05L13.45 10.8L13.2 8.75ZM13.65 12.35L18.4 11.75L18.65 13.8L13.9 14.4L13.65 12.35Z"/>`
  },
  {
    id: "bank",
    label: "Bank / Karte",
    // Chunky gekippte Kreditkarte mit Magnetstreifen & Chip-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M2.2 6.4L19.5 4.2C20.65 4.05 21.7 4.85 21.85 6L22.95 14.75C23.1 15.9 22.3 16.95 21.15 17.1L3.85 19.3C2.7 19.45 1.65 18.65 1.5 17.5L0.4 8.75C0.25 7.6 1.05 6.55 2.2 6.4ZM2.7 9.8L20.1 7.6L20.4 10.1L3 12.3L2.7 9.8ZM5.5 14.45L9.4 13.95L9.7 16.25L5.8 16.75L5.5 14.45Z"/>`
  },
  {
    id: "contract",
    label: "Vertrag / Dokument",
    // Chunky gekipptes Dokument mit fettem Checkmark-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M4.2 3.8L15.8 2.4C16.95 2.25 18 3.05 18.15 4.2L20.1 19.45C20.25 20.6 19.45 21.65 18.3 21.8L6.7 23.2C5.55 23.35 4.5 22.55 4.35 21.4L2.4 6.15C2.25 5 3.05 3.95 4.2 3.8ZM6.5 7.4L14.5 6.4L14.75 8.4L6.75 9.4L6.5 7.4ZM15.5 12.3L13.75 10.85L10.45 14.85L8.65 13.35L7.2 15.1L10.75 18.05L15.5 12.3Z"/>`
  },
  {
    id: "car",
    label: "Auto / Fahrzeug",
    // Chunky solid Auto-Silhouette im selben Stil
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M5.6 9.8L7.9 5.3C8.4 4.3 9.4 3.7 10.5 3.7H15.6C16.8 3.7 17.85 4.45 18.3 5.55L20 9.8H21.2C22.2 9.8 23 10.6 23 11.6V16.8C23 17.8 22.2 18.6 21.2 18.6H19.6C19.3 20.1 18 21.2 16.4 21.2C14.8 21.2 13.5 20.1 13.2 18.6H9.8C9.5 20.1 8.2 21.2 6.6 21.2C5 21.2 3.7 20.1 3.4 18.6H2.8C1.8 18.6 1 17.8 1 16.8V12.2C1 10.9 2.05 9.8 3.35 9.8H5.6ZM9.5 6.2L8.1 9.6H17.4L16.1 6.2H9.5ZM6.6 19.1C7.45 19.1 8.1 18.45 8.1 17.6C8.1 16.75 7.45 16.1 6.6 16.1C5.75 16.1 5.1 16.75 5.1 17.6C5.1 18.45 5.75 19.1 6.6 19.1ZM16.4 19.1C17.25 19.1 17.9 18.45 17.9 17.6C17.9 16.75 17.25 16.1 16.4 16.1C15.55 16.1 14.9 16.75 14.9 17.6C14.9 18.45 15.55 19.1 16.4 19.1Z"/>`
  },
  {
    id: "gamepad",
    label: "Gaming / Account",
    // Chunky solid Controller-Silhouette mit D-Pad & Buttons Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M6.4 5.8L18.4 4.8C21.2 4.55 23.4 6.95 23.3 9.75L23 15.6C22.9 18.2 20.2 19.9 17.8 18.7L15.4 17.4L10.2 17.85L7.9 19.55C5.6 21.15 2.5 19.8 2.15 17L1.5 11.4C1.2 8.5 3.5 6.05 6.4 5.8ZM6.2 9.4V11.3H4.3V13.3H6.2V15.2H8.2V13.3H10.1V11.3H8.2V9.4H6.2ZM15.5 11.2C16.2 11.2 16.8 10.6 16.8 9.9C16.8 9.2 16.2 8.6 15.5 8.6C14.8 8.6 14.2 9.2 14.2 9.9C14.2 10.6 14.8 11.2 15.5 11.2ZM18.4 13.7C19.1 13.7 19.7 13.1 19.7 12.4C19.7 11.7 19.1 11.1 18.4 11.1C17.7 11.1 17.1 11.7 17.1 12.4C17.1 13.1 17.7 13.7 18.4 13.7Z"/>`
  },
  {
    id: "globe",
    label: "Link / Website",
    // Direkt aus Bild 2 (unten links): Chunky gekipptes Ketten-Link-Icon!
    paths: `<path d="M9.6 4.2L13.7 8.3L11.6 10.4L7.5 6.3L5.4 8.4L9.5 12.5L7.4 14.6L2.4 9.6C1.6 8.8 1.6 7.5 2.4 6.7L6.7 2.4C7.5 1.6 8.8 1.6 9.6 2.4V4.2Z"/><path d="M14.4 19.8L10.3 15.7L12.4 13.6L16.5 17.7L18.6 15.6L14.5 11.5L16.6 9.4L21.6 14.4C22.4 15.2 22.4 16.5 21.6 17.3L17.3 21.6C16.5 22.4 15.2 22.4 14.4 21.6V19.8Z"/><path d="M8.7 13.2L13.2 8.7L15.3 10.8L10.8 15.3L8.7 13.2Z"/>`
  },
  {
    id: "mail",
    label: "E-Mail / Konto",
    // Chunky gekippter Briefumschlag mit kräftigem V-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M2.4 6.1L19.7 4.2C20.85 4.08 21.85 4.92 21.98 6.08L23 15.35C23.12 16.5 22.28 17.5 21.12 17.62L3.82 19.52C2.68 19.65 1.68 18.8 1.55 17.65L0.52 8.38C0.4 7.22 1.25 6.22 2.4 6.1ZM3.4 8.35L11.8 13.55L19.3 6.6L17.7 6.78L11.6 11.05L4.95 8.18L3.4 8.35Z"/>`
  },
  {
    id: "wifi",
    label: "WLAN / Netzwerk",
    // Chunky dicke WLAN-Bögen + großer Punkt
    paths: `<path d="M1.4 9.5C7.1 4.2 16.9 4.2 22.6 9.5L20.1 12.1C15.8 8.1 8.2 8.1 3.9 12.1L1.4 9.5Z"/><path d="M5.5 13.8C9.1 10.5 14.9 10.5 18.5 13.8L16 16.4C13.8 14.4 10.2 14.4 8 16.4L5.5 13.8Z"/><circle cx="12" cy="19.3" r="2.5"/>`
  },
  {
    id: "folder",
    label: "Ordner / Dateien",
    // Chunky gekippter Ordner mit Balken-Cutout
    paths: `<path fill-rule="evenodd" clip-rule="evenodd" d="M2.2 5.4L8.7 4.7C9.45 4.62 10.18 4.98 10.58 5.62L11.6 7.15L19.8 6.25C20.95 6.12 22 6.95 22.12 8.1L23.1 17.1C23.22 18.25 22.4 19.3 21.25 19.42L4.25 21.28C3.1 21.4 2.05 20.58 1.92 19.42L0.85 7.42C0.72 6.32 1.45 5.48 2.2 5.4ZM6.4 13.2L17.4 12L17.65 14.2L6.65 15.4L6.4 13.2Z"/>`
  },
  {
    id: "media",
    label: "Medien / Fotos",
    // Direkt aus Bild 2 (Zeile 3, Spalte 3): Bold Berge + fette Sonne!
    paths: `<circle cx="9.2" cy="7.4" r="3.1"/><path d="M1.8 19.4L8.4 11.4L12.1 15.4L15.6 9.8L22.4 19.4H1.8Z"/>`
  },
  {
    id: "bolt",
    label: "Erinnerung / Wichtig",
    // Direkt aus Bild 2 (Zeile 4, Spalte 3): Chunky gekippte Glocke!
    paths: `<path d="M13.6 2.8C13.9 1.85 15.3 2.25 15 3.2C18.3 4.55 19.8 8.05 18.7 11.6L17.9 14.3L19.4 16.5C19.8 17.1 19.2 17.9 18.5 17.7L4.7 13.5C4 13.3 3.9 12.35 4.55 12L6.9 10.9L7.7 8.2C8.8 4.65 11.6 2.85 13.6 2.8Z"/><path d="M8.6 16.2L13.5 17.7C12.9 19.4 11.2 20.3 9.7 19.8C8.3 19.35 7.9 17.8 8.6 16.2Z"/>`
  },
  {
    id: "star",
    label: "Highlight / Sparkle",
    // Direkt aus Bild 2 (Zeile 2, Spalte 4) & Bild 4 (Drive-Karte!): Doppel-4-Zack-Stern!
    paths: `<path d="M10.4 4.2C11.1 9.1 13.1 11.1 18 11.8C13.1 12.5 11.1 14.5 10.4 19.4C9.7 14.5 7.7 12.5 2.8 11.8C7.7 11.1 9.7 9.1 10.4 4.2Z"/><path d="M18.6 1.8C18.95 4.1 19.9 5.05 22.2 5.4C19.9 5.75 18.95 6.7 18.6 9C18.25 6.7 17.3 5.75 15 5.4C17.3 5.05 18.25 4.1 18.6 1.8Z"/>`
  }
];

// =========================================================================
// SVG ICONS (Solid Rounded Geometric Style)
// =========================================================================
export const ICONS = {
  "Alle": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5.5" r="2.7"/><circle cx="18.5" cy="12" r="2.7"/><circle cx="12" cy="18.5" r="2.7"/><circle cx="5.5" cy="12" r="2.7"/></svg>`,
  "Identität": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4"/><path d="M4.5 18.6c0-3.2 3.3-5.1 7.5-5.1s7.5 1.9 7.5 5.1c0 1.3-1 2.4-2.4 2.4H6.9c-1.4 0-2.4-1.1-2.4-2.4Z"/></svg>`,
  "Finanzen": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M3 7.5A3.5 3.5 0 0 1 6.5 4h11A3.5 3.5 0 0 1 21 7.5v9a3.5 3.5 0 0 1-3.5 3.5h-11A3.5 3.5 0 0 1 3 16.5v-9ZM6.5 8.5a1 1 0 1 0 0 2h11a1 1 0 1 0 0-2h-11Zm0 5.2a1 1 0 1 0 0 2h4.2a1 1 0 1 0 0-2H6.5Z"/></svg>`,
  "Dokumente": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M3 7.5A3.5 3.5 0 0 1 6.5 4h2.9a2.5 2.5 0 0 1 1.77.73l1.1 1.1c.28.28.66.44 1.06.44H17.5A3.5 3.5 0 0 1 21 9.77V16.5A3.5 3.5 0 0 1 17.5 20h-11A3.5 3.5 0 0 1 3 16.5v-9Zm6.2 5.1a1.1 1.1 0 1 0 0 2.2h5.6a1.1 1.1 0 1 0 0-2.2H9.2Z"/></svg>`,
  "Auto/Technik": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M10.6 2.5a2.8 2.8 0 0 1 2.8 0l6 3.5a2.8 2.8 0 0 1 1.4 2.4v7.2a2.8 2.8 0 0 1-1.4 2.4l-6 3.5a2.8 2.8 0 0 1-2.8 0l-6-3.5a2.8 2.8 0 0 1-1.4-2.4V8.4A2.8 2.8 0 0 1 4.6 6l6-3.5Zm-.85 7.05a1 1 0 0 0-1.4 0l-1.9 1.9a1 1 0 0 0 0 1.4l1.9 1.9a1 1 0 1 0 1.4-1.4l-1.2-1.2 1.2-1.2a1 1 0 0 0 0-1.4Zm4.5 0a1 1 0 0 1 1.4 0l1.9 1.9a1 1 0 0 1 0 1.4l-1.9 1.9a1 1 0 1 1-1.4-1.4l1.2-1.2-1.2-1.2a1 1 0 0 1 0-1.4Z"/></svg>`,
  "Verträge": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-13A2.5 2.5 0 0 0 17.5 3h-11Zm2.3 6.2a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Zm0 4.4a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Z"/></svg>`,
  "Sonstiges": `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M7.5 3A4.5 4.5 0 0 0 3 7.5v9A4.5 4.5 0 0 0 7.5 21h9a4.5 4.5 0 0 0 4.5-4.5v-9A4.5 4.5 0 0 0 16.5 3h-9Zm4.5 4.3 1.35 2.75 3.03.44-2.19 2.13.52 3.01L12 14.2l-2.71 1.43.52-3.01-2.19-2.13 3.03-.44L12 7.3Z"/></svg>`,
  eye: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5C6.5 5 2.3 9.2 1.4 11.3a1.8 1.8 0 0 0 0 1.4C2.3 14.8 6.5 19 12 19s9.7-4.2 10.6-6.3a1.8 1.8 0 0 0 0-1.4C21.7 9.2 17.5 5 12 5Zm0 10.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>`,
  eyeOff: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path><line x1="2" y1="2" x2="22" y2="22"></line></svg>`,
  copy: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 3A2.5 2.5 0 0 0 6 5.5V7h7.5A3.5 3.5 0 0 1 17 10.5V17h1.5a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 18.5 3h-10Z"/><rect x="3" y="8.5" width="12.5" height="12.5" rx="2.5"/></svg>`,
  edit: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M16.9 3.6a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3l-9.9 9.9a2.5 2.5 0 0 1-1.15.65l-3.4.85a1 1 0 0 1-1.22-1.22l.85-3.4c.1-.43.33-.83.65-1.15L16.9 3.6Z"/><rect x="13" y="19" width="7.5" height="2" rx="1"/></svg>`,
  trash: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M9.2 3A2.2 2.2 0 0 0 7 5.2V6H4.5a1.1 1.1 0 1 0 0 2.2h15a1.1 1.1 0 1 0 0-2.2H17v-.8A2.2 2.2 0 0 0 14.8 3H9.2Zm-3.3 7.2h12.2l-.7 8.4A2.6 2.6 0 0 1 14.8 21H9.2a2.6 2.6 0 0 1-2.6-2.4l-.7-8.4Zm4.6 2.6a.95.95 0 0 0-1.9 0v4.4a.95.95 0 1 0 1.9 0v-4.4Zm4.9 0a.95.95 0 0 0-1.9 0v4.4a.95.95 0 1 0 1.9 0v-4.4Z"/></svg>`,
  restore: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>`,
  calendar: `<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`,
  fileImage: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3.5A3.5 3.5 0 0 0 3 7v10a3.5 3.5 0 0 0 3.5 3.5h11A3.5 3.5 0 0 0 21 17V7a3.5 3.5 0 0 0-3.5-3.5h-11ZM8.5 7.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Zm-2 9.2h11l-3.4-4.6a1.1 1.1 0 0 0-1.75-.05L10.3 15l-1.2-1.4a1.1 1.1 0 0 0-1.7.05L6.5 17Z"/></svg>`,
  fileVideo: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 4A3.5 3.5 0 0 0 3 7.5v9A3.5 3.5 0 0 0 6.5 20h11a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 17.5 4h-11Zm3.6 5.2a1 1 0 0 1 1.5-.86l4.6 2.8a1 1 0 0 1 0 1.72l-4.6 2.8a1 1 0 0 1-1.5-.86V9.2Z"/></svg>`,
  fileAudio: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`,
  filePdf: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-13A2.5 2.5 0 0 0 17.5 3h-11Zm2.3 6.2a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Zm0 4.4a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Z"/></svg>`,
  fileGeneric: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M3 7.5A3.5 3.5 0 0 1 6.5 4h2.9a2.5 2.5 0 0 1 1.77.73l1.1 1.1c.28.28.66.44 1.06.44H17.5A3.5 3.5 0 0 1 21 9.77V16.5A3.5 3.5 0 0 1 17.5 20h-11A3.5 3.5 0 0 1 3 16.5v-9Zm6.2 5.1a1.1 1.1 0 1 0 0 2.2h5.6a1.1 1.1 0 1 0 0-2.2H9.2Z"/></svg>`,
  qr: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><path d="M14 14h3v3h-3z"></path><path d="M20 14v.01"></path><path d="M14 20h3"></path><path d="M20 17v3"></path></svg>`,
  camera: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>`,
  mic: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`,
  rotateCw: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
  arrowUp: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>`,
  arrowDown: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
  drive: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 19.5H7.2a5.2 5.2 0 0 1-.4-10.38A6.5 6.5 0 0 1 19.3 10.6a4.5 4.5 0 0 1-.8 8.9Z"/></svg>`,
  download: `<svg class="w-3.5 h-3.5 shrink-0 anim-dl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><g class="anim-dl-arrow"><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></g></svg>`,
  check: `<svg class="w-4 h-4 shrink-0 text-emerald-300 animate-pop" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  checkTiny: `<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  playTiny: `<svg class="w-3 h-3 text-white drop-shadow" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 5.4a1.2 1.2 0 0 1 1.82-1.03l10.2 6.6a1.2 1.2 0 0 1 0 2.06l-10.2 6.6A1.2 1.2 0 0 1 7.5 18.6V5.4Z"/></svg>`,
  chevronDown: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
  hash: `<svg class="w-3.5 h-3.5 shrink-0 opacity-75" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line><line x1="10" y1="3" x2="8" y2="21"></line><line x1="16" y1="3" x2="14" y2="21"></line></svg>`,
  pin: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3a1 1 0 0 1 .7.3l4 4a1 1 0 0 1-.2 1.56l-3.2 1.92-.98 3.92a1 1 0 0 1-1.68.47L12 12.53l-4.8 4.8a1 1 0 0 1-1.42-1.42l4.8-4.8-2.64-2.64a1 1 0 0 1 .47-1.68l3.92-.98 1.92-3.2A1 1 0 0 1 16 3z"/></svg>`,
  galleryIcon: `<svg class="w-3.5 h-3.5 shrink-0 opacity-80" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3.5A3.5 3.5 0 0 0 3 7v10a3.5 3.5 0 0 0 3.5 3.5h11A3.5 3.5 0 0 0 21 17V7a3.5 3.5 0 0 0-3.5-3.5h-11ZM8.5 7.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Zm-2 9.2h11l-3.4-4.6a1.1 1.1 0 0 0-1.75-.05L10.3 15l-1.2-1.4a1.1 1.1 0 0 0-1.7.05L6.5 17Z"/></svg>`,
  sparkles: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.1 5.9L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-2.1L12 2zm7 13l1.05 2.95L23 19l-2.95 1.05L19 23l-1.05-2.95L15 19l2.95-1.05L19 15z"/></svg>`,
  shield: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M11.35 2.17a1.5 1.5 0 0 1 1.3 0l7 3.3A1.5 1.5 0 0 1 20.5 6.8V12c0 5.02-3.4 8.58-7.95 9.88a1.9 1.9 0 0 1-1.1 0C6.9 20.58 3.5 17.02 3.5 12V6.8a1.5 1.5 0 0 1 .85-1.33l7-3.3Zm3.9 7.58a.95.95 0 0 0-1.34-1.34l-3.06 3.06-1.26-1.26a.95.95 0 1 0-1.34 1.34l1.93 1.93a.95.95 0 0 0 1.34 0l3.73-3.73Z"/></svg>`,
  totp: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>`,
  filter: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>`,
  key: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.2"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3L22 7l-3-3"/></svg>`,
  noteText: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
  userSmall: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`,
  mailSmall: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>`,
  globeSmall: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18z"/></svg>`,
  cardSmall: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2"/><line x1="2.5" y1="10" x2="21.5" y2="10"/></svg>`,
  fileText: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>`
};
