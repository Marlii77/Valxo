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
  fileImage: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3.5A3.5 3.5 0 0 0 3 7v10a3.5 3.5 0 0 0 3.5 3.5h11A3.5 3.5 0 0 0 21 17V7a3.5 3.5 0 0 0-3.5-3.5h-11ZM8.5 7.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Zm-2 9.2h11l-3.4-4.6a1.1 1.1 0 0 0-1.75-.05L10.3 15l-1.2-1.4a1.1 1.1 0 0 0-1.7.05L6.5 17Z"/></svg>`,
  fileVideo: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 4A3.5 3.5 0 0 0 3 7.5v9A3.5 3.5 0 0 0 6.5 20h11a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 17.5 4h-11Zm3.6 5.2a1 1 0 0 1 1.5-.86l4.6 2.8a1 1 0 0 1 0 1.72l-4.6 2.8a1 1 0 0 1-1.5-.86V9.2Z"/></svg>`,
  filePdf: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-13A2.5 2.5 0 0 0 17.5 3h-11Zm2.3 6.2a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Zm0 4.4a1.1 1.1 0 1 0 0 2.2h6.4a1.1 1.1 0 1 0 0-2.2H8.8Z"/></svg>`,
  fileGeneric: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M3 7.5A3.5 3.5 0 0 1 6.5 4h2.9a2.5 2.5 0 0 1 1.77.73l1.1 1.1c.28.28.66.44 1.06.44H17.5A3.5 3.5 0 0 1 21 9.77V16.5A3.5 3.5 0 0 1 17.5 20h-11A3.5 3.5 0 0 1 3 16.5v-9Zm6.2 5.1a1.1 1.1 0 1 0 0 2.2h5.6a1.1 1.1 0 1 0 0-2.2H9.2Z"/></svg>`,
  drive: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 19.5H7.2a5.2 5.2 0 0 1-.4-10.38A6.5 6.5 0 0 1 19.3 10.6a4.5 4.5 0 0 1-.8 8.9Z"/></svg>`,
  download: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
  check: `<svg class="w-4 h-4 shrink-0 text-emerald-300 animate-pop" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  playTiny: `<svg class="w-3 h-3 text-white drop-shadow" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 5.4a1.2 1.2 0 0 1 1.82-1.03l10.2 6.6a1.2 1.2 0 0 1 0 2.06l-10.2 6.6A1.2 1.2 0 0 1 7.5 18.6V5.4Z"/></svg>`,
  hash: `<svg class="w-3.5 h-3.5 shrink-0 opacity-75" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line><line x1="10" y1="3" x2="8" y2="21"></line><line x1="16" y1="3" x2="14" y2="21"></line></svg>`,
  pin: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3a1 1 0 0 1 .7.3l4 4a1 1 0 0 1-.2 1.56l-3.2 1.92-.98 3.92a1 1 0 0 1-1.68.47L12 12.53l-4.8 4.8a1 1 0 0 1-1.42-1.42l4.8-4.8-2.64-2.64a1 1 0 0 1 .47-1.68l3.92-.98 1.92-3.2A1 1 0 0 1 16 3z"/></svg>`,
  galleryIcon: `<svg class="w-3.5 h-3.5 shrink-0 opacity-80" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 3.5A3.5 3.5 0 0 0 3 7v10a3.5 3.5 0 0 0 3.5 3.5h11A3.5 3.5 0 0 0 21 17V7a3.5 3.5 0 0 0-3.5-3.5h-11ZM8.5 7.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Zm-2 9.2h11l-3.4-4.6a1.1 1.1 0 0 0-1.75-.05L10.3 15l-1.2-1.4a1.1 1.1 0 0 0-1.7.05L6.5 17Z"/></svg>`
};
