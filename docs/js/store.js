// Everything the user does is kept in the browser (localStorage) on this device.
const KEY = "yds-vocab-v1";

export const RANGES = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 0]; // 0 = all words

const DEFAULTS = () => ({
  cards: {},     // word -> {known: true, at: day}   (words not listed are "unknown")
  meanings: {},  // word -> edited meaning groups [[main...], [other...]]
  // rank: "freq" = most frequent (in the most exams), "count" = most occurrences in total
  // rank = study card order, listSort = Words list order (both set in Settings); type "" = all word types
  settings: { range: 100, rank: "freq", listSort: "freq", type: "", shuffle: false, theme: "system" },
  dataVersion: null,
});

// Older versions had spaced-repetition cards and other log fields: keep only "known".
function migrate(s) {
  for (const [w, c] of Object.entries(s.cards || {})) {
    if (!c || !c.known) delete s.cards[w];
    else s.cards[w] = { known: true, at: c.at ?? c.last ?? null };
  }
  delete s.log; // daily statistics are no longer used
  if (s.settings) {
    delete s.settings.newPerDay;
    delete s.settings.showExample;
    delete s.settings.progressRange;
    if ("order" in s.settings) {          // older "card order" setting
      if (s.settings.order === "shuffle") s.settings.shuffle = true;
      else s.settings.rank = s.settings.order === "count" ? "count" : "freq";
      delete s.settings.order;
    }
  }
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
