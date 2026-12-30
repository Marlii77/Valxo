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
// DESIGN-THEMES (Paket 1.8)
// =========================================================================
export const THEMES = [
  { id: "mono", name: "Pure Monochrome", desc: "Valxo Standard", primary: "#f4f4f5", strong: "#a1a1aa" },
  { id: "cyan", name: "Ice Cyan", desc: "Kühl & elektrisch", primary: "#93c5fd", strong: "#1d7bff" },
  { id: "mint", name: "Emerald Mint", desc: "Frisch & leuchtend", primary: "#c9f8e6", strong: "#14b882" },
  { id: "amber", name: "Amber Gold", desc: "Warm & edel", primary: "#fef3c7", strong: "#f59e0b" }
];

// =========================================================================
// FARBIGE TAG-PALETTE (Paket 1.2)
// =========================================================================
export const TAG_COLORS = {
  emerald: {
    label: "Mint",
    dot: "bg-emerald-300",
    pill: "bg-emerald-400/12 text-emerald-200 border-emerald-400/25 hover:bg-emerald-400/20",
    active: "bg-emerald-300 text-[#08110e] border-emerald-300 font-semibold"
  },
  cyan: {
    label: "Cyan",
    dot: "bg-sky-300",
    pill: "bg-sky-400/12 text-sky-200 border-sky-400/25 hover:bg-sky-400/20",
    active: "bg-sky-300 text-[#06131c] border-sky-300 font-semibold"
  },
  amber: {
    label: "Amber",
    dot: "bg-amber-300",
    pill: "bg-amber-400/12 text-amber-200 border-amber-400/25 hover:bg-amber-400/20",
    active: "bg-amber-300 text-[#1a1204] border-amber-300 font-semibold"
  },
  rose: {
    label: "Rose",
    dot: "bg-rose-400",
    pill: "bg-rose-500/12 text-rose-200 border-rose-400/25 hover:bg-rose-500/20",
    active: "bg-rose-400 text-[#1f060c] border-rose-400 font-semibold"
  },
  violet: {
    label: "Violett",
    dot: "bg-violet-300",
    pill: "bg-violet-400/12 text-violet-200 border-violet-400/25 hover:bg-violet-400/20",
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
  key: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M15.2 3.5a5.3 5.3 0 0 0-4.96 7.15l-6.3 6.3a1.5 1.5 0 0 0-.44 1.06v1.74A1.25 1.25 0 0 0 4.75 21h1.74c.4 0 .78-.16 1.06-.44l1.1-1.1v-1.71h1.71l1.1-1.1h1.71l1.02-1.02A5.3 5.3 0 1 0 15.2 3.5Zm1.3 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z"/></svg>`
};
