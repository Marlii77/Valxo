// =========================================================================
// PASSWORT-/PIN-/PASSPHRASE-GENERATOR & OFFLINE-SICHERHEITS-CHECK
// Läuft 100 % lokal im Arbeitsspeicher ohne externe APIs.
// =========================================================================

const PASSPHRASE_WORDS = [
  "anker", "atlas", "bergtal", "blitz", "brise", "chrom", "delta", "echo",
  "falke", "fjord", "funke", "gipfel", "granit", "hafen", "horizont", "insel",
  "jade", "komet", "kompass", "kristall", "krone", "kupfer", "lotos", "magnet",
  "marmor", "meteor", "nebel", "nordlicht", "oase", "obsidian", "orbit", "ozean",
  "palme", "pfad", "photon", "polar", "prisma", "quarz", "quelle", "regen",
  "riff", "rubin", "saphir", "saturn", "schild", "silber", "smaragd", "sonne",
  "stern", "strom", "sturm", "taiga", "titan", "tundra", "ufer", "vulkan",
  "welle", "wind", "wolke", "zenit", "zeder", "zirkel", "zyklus", "amber"
];

const COMMON_WEAK_PASSWORDS = new Set([
  "1234", "0000", "1111", "12345", "123456", "12345678", "123456789", "1234567890",
  "password", "passwort", "qwerty", "qwertz", "admin", "admin123", "welcome",
  "hallo123", "test123", "letmein", "iloveyou", "valxo", "geheim", "secret"
]);

function secureRandomInt(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  const maxValid = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < maxValid) return buf[0] % maxExclusive;
  }
}

export function generateCustomSecret(options = {}) {
  const mode = options.mode || "password";

  if (mode === "pin") {
    const len = Math.max(4, Math.min(16, Number(options.length) || 6));
    let out = "";
    for (let i = 0; i < len; i++) {
      out += String(secureRandomInt(10));
    }
    return out;
  }

  if (mode === "passphrase") {
    const wordsCount = Math.max(3, Math.min(7, Number(options.words) || 4));
    const sep = typeof options.separator === "string" ? options.separator : "-";
    const addNumber = options.includeNumber !== false;
    const picked = [];
    for (let i = 0; i < wordsCount; i++) {
      let w = PASSPHRASE_WORDS[secureRandomInt(PASSPHRASE_WORDS.length)];
      if (options.capitalize !== false) {
        w = w.charAt(0).toUpperCase() + w.slice(1);
      }
      picked.push(w);
    }
    if (addNumber) {
      picked.push(String(10 + secureRandomInt(90)));
    }
    return picked.join(sep);
  }

  // Standard-Passwort-Modus
  const len = Math.max(8, Math.min(64, Number(options.length) || 18));
  const excludeAmbiguous = Boolean(options.excludeAmbiguous);
  const pools = [];
  const filterAmb = (s) => excludeAmbiguous ? s.replace(/[O0Il1]/g, "") : s;

  if (options.upper !== false) pools.push(filterAmb("ABCDEFGHIJKLMNOPQRSTUVWXYZ"));
  if (options.lower !== false) pools.push(filterAmb("abcdefghijklmnopqrstuvwxyz"));
  if (options.digits !== false) pools.push(filterAmb("0123456789"));
  if (options.symbols !== false) pools.push("!@#$%&*?+-_=");

  if (pools.length === 0) {
    pools.push("abcdefghijkmnopqrstuvwxyz", "23456789");
  }

  const allChars = pools.join("");
  const chars = [];
  // Mindestens 1 Zeichen aus jeder aktivierten Zeichengruppe garantieren
  for (const pool of pools) {
    if (chars.length < len && pool.length > 0) {
      chars.push(pool[secureRandomInt(pool.length)]);
    }
  }
  while (chars.length < len) {
    chars.push(allChars[secureRandomInt(allChars.length)]);
  }
  // Fisher-Yates Shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function evaluateSecretStrength(value, isPinContext = false) {
  const s = String(value || "");
  if (!s) {
    return { bits: 0, score: 0, level: "empty", label: "Leer", barClass: "bg-zinc-600", textClass: "text-zinc-500" };
  }

  const lower = s.toLowerCase();
  const isPureDigits = /^\d+$/.test(s);
  const isTrivialSequence = /^(\d)\1+$/.test(s) || "01234567890123456789".includes(s) || "98765432109876543210".includes(s);

  let poolSize = 0;
  if (/[a-z]/.test(s)) poolSize += 26;
  if (/[A-Z]/.test(s)) poolSize += 26;
  if (/\d/.test(s)) poolSize += 10;
  if (/[^a-zA-Z0-9]/.test(s)) poolSize += 28;

  let bits = poolSize > 0 ? Math.round(s.length * Math.log2(poolSize)) : 0;
  if (COMMON_WEAK_PASSWORDS.has(lower) || isTrivialSequence) {
    bits = Math.min(bits, 14);
  }

  if (isPureDigits && (isPinContext || s.length <= 8)) {
    if (s.length < 4 || isTrivialSequence || COMMON_WEAK_PASSWORDS.has(lower)) {
      return { bits, score: 20, level: "weak", label: "Unsichere PIN", barClass: "bg-rose-500", textClass: "text-rose-300" };
    }
    if (s.length < 6) {
      return { bits, score: 52, level: "medium", label: "Kurze PIN", barClass: "bg-amber-400", textClass: "text-amber-300" };
    }
    return { bits, score: 80, level: "strong", label: "Gute PIN", barClass: "bg-emerald-400", textClass: "text-emerald-300" };
  }

  if (bits < 40 || s.length < 8) {
    return { bits, score: 22, level: "weak", label: "Schwach", barClass: "bg-rose-500", textClass: "text-rose-300" };
  }
  if (bits < 60 || s.length < 11) {
    return { bits, score: 55, level: "medium", label: "Mittel", barClass: "bg-amber-400", textClass: "text-amber-300" };
  }
  if (bits < 82) {
    return { bits, score: 80, level: "strong", label: "Stark", barClass: "bg-emerald-400", textClass: "text-emerald-300" };
  }
  return { bits, score: 100, level: "excellent", label: "Sehr stark", barClass: "bg-[#73e8c4]", textClass: "text-emerald-200" };
}

export function analyzeVaultSecurity(activeEntries = []) {
  const secretItems = [];
  const valueMap = new Map(); // secretValue -> [{ entry, fieldLabel }]
  const weakItems = [];

  for (const entry of activeEntries) {
    for (const field of entry.fields || []) {
      if (!field?.secret || field.type === "totp") continue;
      const val = String(field.value || "").trim();
      if (!val) continue;

      const label = field.label || "Geheimfeld";
      const isPinLabel = /\b(pin|puk|cvv|cvc|code)\b/i.test(label);
      const item = { entryId: entry.id, entryTitle: entry.title || "Beitrag", fieldLabel: label, isPinLabel, value: val };
      secretItems.push(item);

      // Wiederverwendung prüfen (mind. 4 Zeichen)
      if (val.length >= 4) {
        if (!valueMap.has(val)) valueMap.set(val, []);
        valueMap.get(val).push(item);
      }

      const evalRes = evaluateSecretStrength(val, isPinLabel);
      if (evalRes.level === "weak") {
        weakItems.push({
          entryId: entry.id,
          entryTitle: entry.title || "Beitrag",
          fieldLabel: label,
          reason: isPinLabel ? "Triviale oder zu kurze PIN" : `${evalRes.label} (${evalRes.bits} Bit · ${val.length} Zeichen)`
        });
      }
    }
  }

  const reusedGroups = [];
  let reusedCount = 0;
  valueMap.forEach((group) => {
    const uniqueEntryIds = new Set(group.map((g) => g.entryId));
    if (uniqueEntryIds.size >= 2) {
      reusedGroups.push(group.map((g) => ({
        entryId: g.entryId,
        entryTitle: g.entryTitle,
        fieldLabel: g.fieldLabel
      })));
      reusedCount += uniqueEntryIds.size;
    }
  });

  // Gesamtscore (0-100)
  let score = 100;
  if (secretItems.length > 0) {
    const weakPenalty = Math.min(55, Math.round((weakItems.length / secretItems.length) * 65));
    const reusePenalty = Math.min(45, Math.round((reusedCount / secretItems.length) * 55));
    score = Math.max(10, 100 - weakPenalty - reusePenalty);
  }

  return {
    totalSecrets: secretItems.length,
    score,
    weakItems,
    reusedGroups,
    reusedCount
  };
}
