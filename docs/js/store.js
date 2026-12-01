// Everything the user does is kept in the browser (localStorage) on this device.
const KEY = "yds-vocab-v1";

const DEFAULTS = () => ({
  cards: {},     // word -> {step, ivl, due, reps, lapses, last} or {known: true}
  meanings: {},  // word -> edited meaning groups [[main...], [other...]]
  log: {},       // "YYYY-MM-DD" -> {reviews, new}
  settings: { newPerDay: 20, showExample: true },
  dataVersion: null,
});

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    const s = JSON.parse(raw);
    const d = DEFAULTS();
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  } catch {
    return DEFAULTS();
  }
}

export function save(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function validBackup(obj) {
  return obj && typeof obj === "object" && typeof obj.cards === "object" && typeof obj.settings === "object";
}

export function reset() {
  localStorage.removeItem(KEY);
}
