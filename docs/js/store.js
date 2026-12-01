// Everything the user does is kept in the browser (localStorage) on this device.
const KEY = "yds-vocab-v1";

export const RANGES = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 0]; // 0 = all words

const DEFAULTS = () => ({
  cards: {},     // word -> {known: true, at, s: 1..3} | {passed: n, last}   (not listed = never seen)
  meanings: {},  // word -> edited meaning groups [[main...], [other...]]
  // rank: "freq" = most frequent (in the most exams), "count" = most occurrences in total
  // rank = study card order, listSort = Words list order (both set in Settings); types [] = all word types
  settings: { range: 100, rank: "freq", listSort: "freq", types: [], shuffle: false, theme: "system" },
  dataVersion: null,
});

// Older versions had spaced-repetition cards and other log fields: keep only "known".
function migrate(s) {
  for (const [w, c] of Object.entries(s.cards || {})) {
    // Keep known words and words passed in Study (passed = how many times "Pass" was pressed)
    // s = strength 1..3 ("I know it" count in Study); older known words start at 1
    if (c && c.known) s.cards[w] = { known: true, at: c.at ?? c.last ?? null, s: Math.min(3, Math.max(1, c.s || 1)) };
    else if (c && c.passed > 0) s.cards[w] = { passed: c.passed, last: c.last ?? null };
    else delete s.cards[w];
  }
  delete s.log; // daily statistics are no longer used
  if (s.settings) {
    delete s.settings.newPerDay;
    delete s.settings.showExample;
    delete s.settings.progressRange;
    if ("type" in s.settings) {           // older single type choice
      if (s.settings.type && !(s.settings.types || []).length) s.settings.types = [s.settings.type];
      delete s.settings.type;
    }
    if (!Array.isArray(s.settings.types)) s.settings.types = [];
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
