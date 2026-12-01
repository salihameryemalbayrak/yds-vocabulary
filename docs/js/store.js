// Everything the user does is kept in the browser (localStorage) on this device.
const KEY = "yds-vocab-v1";

export const RANGES = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 0]; // 0 = all words

const DEFAULTS = () => ({
  cards: {},     // word -> {known: true, at: day}   (words not listed are "unknown")
  meanings: {},  // word -> edited meaning groups [[main...], [other...]]
  log: {},       // "YYYY-MM-DD" -> {studied, known}
  settings: { range: 100, order: "freq", showExample: true },
  dataVersion: null,
});

// Older versions had spaced-repetition cards and other log fields: keep only "known".
function migrate(s) {
  for (const [w, c] of Object.entries(s.cards || {})) {
    if (!c || !c.known) delete s.cards[w];
    else s.cards[w] = { known: true, at: c.at ?? c.last ?? null };
  }
  for (const [d, l] of Object.entries(s.log || {})) {
    s.log[d] = { studied: l.studied ?? l.reviews ?? 0, known: l.known ?? 0 };
  }
  delete s.settings?.newPerDay;
  return s;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    const s = JSON.parse(raw);
    const d = DEFAULTS();
    return migrate({ ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } });
  } catch {
    return DEFAULTS();
  }
}

export function save(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function fromBackup(obj) {
  if (!obj || typeof obj !== "object" || typeof obj.cards !== "object") return null;
  const d = DEFAULTS();
  return migrate({ ...d, ...obj, settings: { ...d.settings, ...(obj.settings || {}) } });
}

export function reset() {
  localStorage.removeItem(KEY);
}
