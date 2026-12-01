// Spaced repetition (aralıklı tekrar).
// A card moves along fixed steps (days): Good -> next step, Easy -> skip one step,
// Hard -> roughly the same interval again, Again -> back to the start (seen again this session).
export const STEPS = [1, 3, 7, 21, 50, 120, 300];
export const LEARNED_DAYS = 21; // interval >= 21 days counts as "Learned"

// Day number in local time. `offset` lets you test future days (?day=+3 in the URL).
export function today(offset = 0) {
  const d = new Date();
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5) + offset;
}

export function dayToISO(day) {
  return new Date(day * 864e5).toISOString().slice(0, 10);
}

export function status(card) {
  if (!card) return "new";
  if (card.known) return "known";
  if (card.ivl >= LEARNED_DAYS) return "learned";
  return "learning";
}

function stepIvl(step, prevIvl) {
  if (step < STEPS.length) return STEPS[step];
  return Math.round(Math.max(prevIvl, STEPS[STEPS.length - 1]) * 2);
}

// Returns a new card object. grade: "again" | "hard" | "good" | "easy"
export function answer(card, grade, day) {
  const c = { step: -1, ivl: 0, due: day, reps: 0, lapses: 0, ...(card || {}) };
  delete c.known;
  c.reps += 1;
  c.last = day;
  if (grade === "again") {
    c.step = -1;
    c.ivl = 0;
    c.lapses += 1;
  } else if (grade === "hard") {
    c.step = Math.max(c.step, 0);
    c.ivl = c.ivl > 0 ? Math.max(1, Math.round(c.ivl * 1.2)) : 1;
  } else if (grade === "good") {
    c.step = c.step + 1;
    c.ivl = stepIvl(c.step, c.ivl);
  } else if (grade === "easy") {
    c.step = c.step + 2;
    c.ivl = stepIvl(c.step, c.ivl);
  }
  c.due = day + c.ivl;
  return c;
}

// Preview of the next interval for each button, e.g. {again: 0, hard: 1, good: 3, easy: 7}
export function preview(card, day) {
  const out = {};
  for (const g of ["again", "hard", "good", "easy"]) out[g] = answer(card, g, day).ivl;
  return out;
}

export function formatIvl(days) {
  if (days <= 0) return "now";
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.round(days / 7)}w`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
