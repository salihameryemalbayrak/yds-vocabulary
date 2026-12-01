import * as Days from "./days.js";
import * as Store from "./store.js";

const APP_VERSION = "v22";

// Show any error on screen (instead of a blank page) so it can be reported.
function showError(msg) {
  const box = document.getElementById("errbox") || Object.assign(document.createElement("div"), { id: "errbox", className: "errbox" });
  box.innerHTML = `<b>Something went wrong</b><br>${String(msg).replace(/[<>&]/g, "")}<br><small>App ${APP_VERSION} · ${location.hash || "#/"} · ${navigator.userAgent}</small>`;
  document.body.prepend(box);
}
window.addEventListener("error", (e) => showError(`${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})`));
window.addEventListener("unhandledrejection", (e) => showError(e.reason && e.reason.stack ? e.reason.stack : e.reason));

// ---------- State ----------
let DATA = null;          // {version, exams, words}
let BY_WORD = new Map();  // word -> entry
let ORDERS = {};          // ranking key -> word list in that order (built once at start)
let state = Store.load();
const $view = document.getElementById("view");

const iso = () => Days.dayToISO(Days.today());
const save = () => Store.save(state);

// Theme: "system" follows the phone; "light" / "dark" force one.
function applyTheme() {
  const t = state.settings.theme;
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#0d1117" : "#1f6feb");
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);

// ---------- Helpers ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const POS = { noun: "noun", verb: "verb", adj: "adjective", adv: "adverb", conj: "conjunction", prep: "preposition", phrase: "phrase" };

const isKnown = (w) => !!(state.cards[w] && state.cards[w].known);
const passCount = (w) => (state.cards[w] && !state.cards[w].known && state.cards[w].passed) || 0;
// Strength of a known word: 1..3 = how many times "I know it" was said (0 = not known). 3 = mastered.
const MASTERED = 3;
const strength = (w) => (isKnown(w) ? Math.min(MASTERED, state.cards[w].s || 1) : 0);
const dots = (n) => `<span class="dots" title="Strength ${n} of ${MASTERED}">${"●".repeat(n)}<span class="off">${"●".repeat(MASTERED - n)}</span></span>`;
const statusOf = (w) => (isKnown(w) ? "known" : "unknown");
const STATUS_LABEL = { known: "Known", unknown: "Unknown" };
function meaningsOf(entry) { return state.meanings[entry.w] || entry.m; }
function isEdited(w) { return Object.prototype.hasOwnProperty.call(state.meanings, w); }
function mainMeaning(entry, n = 3) {
  const m = meaningsOf(entry);
  return m.length && m[0].length ? m[0].slice(0, n).join(", ") : "—";
}
function examLabel(i) { return DATA.exams[i] ? DATA.exams[i].label : "?"; }
function rangeLabel(n) { return n ? `Top ${n}` : `All ${typedWords().length}`; }
// Two ways to rank words, used everywhere with the same names:
//   "freq"  = Most frequent   (appears in the most exams; DATA.words is already in this order)
//   "count" = Most occurrences (appears the most times in total)
// Each ranking also exists reversed (least frequent / fewest occurrences / Z–A).
const RANK_LABEL = {
  freq: "Most frequent", "freq-rev": "Least frequent",
  count: "Most occurrences", "count-rev": "Fewest occurrences",
  az: "A–Z", za: "Z–A",
};
function buildOrders() {
  const freq = DATA.words; // already: most exams first, then most occurrences
  const count = [...freq].sort((a, b) => b.c - a.c || a.r - b.r);
  const az = [...freq].sort((a, b) => a.w.localeCompare(b.w));
  ORDERS = { freq, "freq-rev": [...freq].reverse(), count, "count-rev": [...count].reverse(), az, za: [...az].reverse() };
}
function ranked(rank = state.settings.rank) { return ORDERS[rank] || ORDERS.freq; }
// Study works on one word type at a time if one is chosen (e.g. only verbs); ranges count within that type.
function typedWords() { const ts = state.settings.types; const ws = ranked(); return ts.length ? ws.filter((e) => ts.includes(e.p)) : ws; }
function typesLabel(ts) { return !ts.length ? "All types" : ts.length === 1 ? POS[ts[0]] : `${ts.length} types`; }
function rangeWords(n) { const ws = typedWords(); return n ? ws.slice(0, n) : ws; }
// Ranges that make sense for the current type: only "Top N" smaller than the number of words, then "All".
function availableRanges() { const total = typedWords().length; return Store.RANGES.filter((n) => n === 0 || n < total); }
// The saved range is kept (e.g. Top 3000 for all types); if it is too big for the chosen type, "All" is used.
function effectiveRange() { const r = state.settings.range; return availableRanges().includes(r) ? r : 0; }
function refText(r) { return Array.isArray(r) ? `Q${r[0]}–${r[1]} (passage)` : `Q${r}`; }
function highlight(text, entry) {
  const forms = [...new Set([entry.w, ...(entry.f || [])])].sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${forms.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  return esc(text).replace(re, "<mark>$1</mark>");
}

function toast(msg, action, ms = 5000) {
  const el = document.getElementById("toast");
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ""}`;
  el.hidden = false;
  clearTimeout(toast.t);
  if (action) el.querySelector("button").onclick = () => { el.hidden = true; action.run(); };
  toast.t = setTimeout(() => (el.hidden = true), ms);
}

function confirmBox(message, okLabel, onOk, danger = true) {
  const m = document.getElementById("modal");
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true"><p>${esc(message)}</p>
    <div class="row"><button class="btn" data-x="cancel">Cancel</button>
    <button class="btn ${danger ? "danger" : "primary"}" data-x="ok">${esc(okLabel)}</button></div></div>`;
  m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ""; };
  m.onclick = (e) => {
    const x = e.target.dataset.x;
    if (e.target === m || x === "cancel") close();
    if (x === "ok") { close(); onOk(); }
  };
}

// Long press (press and hold) on an element. Cancels if the finger moves or lifts early.
function onLongPress(el, fn, ms = 550) {
  let timer = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; el.classList.remove("holding"); };
  el.addEventListener("pointerdown", (e) => {
    sx = e.clientX; sy = e.clientY;
    el.classList.add("holding");
    timer = setTimeout(() => { cancel(); navigator.vibrate?.(25); fn(); }, ms);
  });
  el.addEventListener("pointermove", (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((t) => el.addEventListener(t, cancel));
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

// Mark a word known/unknown. Returns an undo function.
function setKnown(w, known) {
  const prev = state.cards[w];
  if (known) state.cards[w] = { known: true, at: prev?.known ? prev.at : iso(), s: Math.max(1, strength(w)) };
  else delete state.cards[w];
  save();
  return () => {
    if (prev) state.cards[w] = prev; else delete state.cards[w];
    save();
  };
}

// ---------- Router ----------
const routes = { words: renderWords, word: renderWord, study: renderStudy, settings: renderSettings };
function route() {
  const [, name = "words", arg] = location.hash.split("/");
  const fn = routes[name] || renderWords;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === (name === "word" ? "words" : name)));
  try { fn(arg ? decodeURIComponent(arg) : undefined); }
  catch (err) { showError(err && err.stack ? err.stack : err); }
  if (name !== "words") window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// Exam picker: "All exams" + one checkbox per exam; several can be selected.
// Multi-select pop-up: "All …" on top + one checkbox per item. Nothing selected = all.
// items: [[value, label]]; selected: array of values; onDone(newSelection)
function pickMany(title, allLabel, items, selected, onDone) {
  const m = document.getElementById("modal");
  let sel = new Set(selected);
  const draw = () => {
    m.innerHTML = `<div class="box picker" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <label class="pick all"><input type="checkbox" data-i="all" ${sel.size ? "" : "checked"}> <b>${esc(allLabel)}</b></label>
      <div class="picklist">${items.map(([v, label], i) => `<label class="pick"><input type="checkbox" data-i="${i}" ${sel.has(v) ? "checked" : ""}> ${esc(label)}</label>`).join("")}</div>
      <div class="row"><span class="muted small grow">${sel.size ? `${sel.size} selected` : esc(allLabel)}</span>
        <button class="btn primary" data-x="done">Done</button></div></div>`;
  };
  draw();
  m.hidden = false;
  m.onchange = (e) => {
    const i = e.target.dataset.i;
    if (i === "all") sel = new Set();
    else { const v = items[+i][0]; if (e.target.checked) sel.add(v); else sel.delete(v); }
    if (sel.size === items.length) sel = new Set(); // everything = all
    draw();
  };
  m.onclick = (e) => {
    if (e.target === m || e.target.dataset.x === "done") {
      m.hidden = true; m.innerHTML = ""; m.onchange = null;
      const order = items.map(([v]) => v);
      onDone([...sel].sort((x, y) => order.indexOf(x) - order.indexOf(y)));
    }
  };
}
const POS_ITEMS = () => Object.entries(POS);
const EXAM_ITEMS = () => DATA.exams.map((x, i) => [i, x.label]);

// ---------- Words list ----------
// exams: selected exam indexes; empty = all exams. A word matches if it appears in ANY selected exam.
const listUI = { q: "", status: "all", types: [], exams: [], shown: 60, scroll: 0 };
function examsLabel() {
  const n = listUI.exams.length;
  if (!n) return "All exams";
  if (n === 1) return examLabel(listUI.exams[0]);
  return `${n} exams`;
}

function filteredWords() {
  const q = listUI.q.trim().toLowerCase();
  return ranked(state.settings.listSort).filter((e) => {
    if (listUI.status !== "all" && statusOf(e.w) !== listUI.status) return false;
    if (listUI.types.length && !listUI.types.includes(e.p)) return false;
    if (listUI.exams.length && !e.e.some((i) => listUI.exams.includes(i))) return false;
    if (q) {
      if (e.w.startsWith(q)) return true;
      return meaningsOf(e).some((g) => g.some((t) => t.toLowerCase().includes(q)));
    }
    return true;
  });
}

function renderWords() {
  const known = DATA.words.filter((e) => isKnown(e.w)).length;
  const counts = { all: DATA.words.length, unknown: DATA.words.length - known, known };
  $view.innerHTML = `
    <h1>Words</h1>
    <input type="search" id="q" placeholder="Search a word or a Turkish meaning" value="${esc(listUI.q)}" autocomplete="off" autocapitalize="off">
    <div class="seg" id="seg">${["all", "unknown", "known"].map((s) =>
      `<button data-s="${s}" class="${listUI.status === s ? "on" : ""}">${s === "all" ? "All" : STATUS_LABEL[s]} ${counts[s]}</button>`).join("")}</div>
    <div class="controls two">
      <div class="field"><span>Type</span>
        <button class="ctl" id="types" type="button" aria-haspopup="dialog">${esc(typesLabel(listUI.types))}</button></div>
      <div class="field"><span>Exams</span>
        <button class="ctl" id="exams" type="button" aria-haspopup="dialog">${esc(examsLabel())}</button></div>
    </div>
    <p class="muted small" id="cnt"></p>
    <ul class="list" id="list"></ul>
    <div class="more" id="more"></div>`;
  const draw = () => {
    const ws = filteredWords();
    document.getElementById("cnt").textContent = `${ws.length} words`;
    document.getElementById("list").innerHTML = ws.slice(0, listUI.shown).map((e) => {
      const k = isKnown(e.w);
      return `<li><span class="rank">${e.r}</span>
        <a class="w" href="#/word/${encodeURIComponent(e.w)}"><b>${esc(e.w)}</b> ${k ? dots(strength(e.w)) : `<span class="dot s-unknown" title="Unknown"></span>`}
          <div class="m">${esc(mainMeaning(e))}</div>
          <div class="muted small">${POS[e.p] || e.p} · ${e.e.length} exam${e.e.length === 1 ? "" : "s"}</div></a>
        <button class="knowbtn ${k ? "on" : ""}" data-w="${esc(e.w)}">${k ? "✓ Known" : "I know it"}</button></li>`;
    }).join("");
    document.getElementById("more").textContent = ws.length > listUI.shown ? "Scroll for more…" : ws.length ? "End of list" : "No words found";
  };
  draw();
  window.scrollTo(0, listUI.scroll);

  document.getElementById("q").addEventListener("input", (e) => { listUI.q = e.target.value; listUI.shown = 60; draw(); });
  document.getElementById("seg").onclick = (e) => {
    const s = e.target.dataset.s; if (!s) return;
    listUI.status = s; listUI.shown = 60; renderWords();
  };
  document.getElementById("exams").onclick = () => pickMany("Choose exams", "All exams", EXAM_ITEMS(), listUI.exams,
    (sel) => { listUI.exams = sel; listUI.shown = 60; renderWords(); });
  document.getElementById("types").onclick = () => pickMany("Choose word types", "All types", POS_ITEMS(), listUI.types,
    (sel) => { listUI.types = sel; listUI.shown = 60; renderWords(); });
  document.getElementById("list").onclick = (e) => {
    const b = e.target.closest(".knowbtn");
    if (b) {
      const w = b.dataset.w, was = isKnown(w);
      const undo = setKnown(w, !was);
      draw();
      toast(was ? `"${w}" moved back to Unknown` : `"${w}" marked as known`, { label: "Undo", run: () => { undo(); draw(); } });
      return;
    }
    if (e.target.closest("a.w")) listUI.scroll = window.scrollY;
  };
  const more = document.getElementById("more");
  new IntersectionObserver((ents) => {
    if (ents[0].isIntersecting && filteredWords().length > listUI.shown) { listUI.shown += 60; draw(); }
  }).observe(more);
}

// ---------- Word detail ----------
function renderWord(w) {
  const e = BY_WORD.get(w);
  if (!e) { $view.innerHTML = `<p>Word not found. <a href="#/words">Back to list</a></p>`; return; }
  const k = isKnown(w);
  const m = meaningsOf(e);
  const chips = (group, cls, gi) => group.map((t, ti) => `<span class="meaning ${cls}" data-g="${gi}" data-t="${ti}">${esc(t)}</span>`).join("");
  const examples = e.x.length ? e.x.map((x) => `<div class="example">${highlight(x.t, e)}</div>`).join("")
    : `<p class="muted">No example sentence.</p>`;
  $view.innerHTML = `
    <a href="#/words" class="backbtn" aria-label="Back to words"><span>←</span> Words</a>
    <div class="word-title">${esc(e.w)}</div>
    <div class="row muted small"><span>${POS[e.p] || e.p}</span>·<span>#${e.r} by frequency</span>
      <span class="pill"><span class="dot s-${statusOf(w)}"></span>${STATUS_LABEL[statusOf(w)]}${k ? " " + dots(strength(w)) : ""}</span></div>

    <div class="card">
      <div class="row"><b class="grow">Meaning</b>${isEdited(w) ? `<span class="pill">edited</span>` : ""}</div>
      ${m.length && m[0].length ? `<div class="meanings">${chips(m[0], "", 0)}</div>` : `<p class="muted">No meaning yet.</p>`}
      ${m[1] && m[1].length ? `<div class="meanings">${chips(m[1], "other", 1)}</div>` : ""}
      <div class="row" style="margin-top:6px">
        <button class="addbtn" id="addm">+ Add meaning</button>
        ${isEdited(w) ? `<button class="linkbtn" id="reset">Reset to dictionary meanings</button>` : ""}
      </div>
    </div>

    <button class="btn ${k ? "unknownbtn" : "knownbtn"}" id="known">${k ? "Mark as unknown" : "I know this word"}</button>

    <h2>Examples</h2>
    ${examples}

    ${examsBlock(e)}`;
  bindExamsToggles($view);

  // Delete a meaning: press and hold -> confirm -> undo toast
  $view.querySelectorAll(".meaning").forEach((el) => onLongPress(el, () => {
    const gi = +el.dataset.g, ti = +el.dataset.t;
    const cur = meaningsOf(e), text = cur[gi][ti];
    confirmBox(`Delete the meaning "${text}"?`, "Delete", () => {
      const before = state.meanings[w];
      const next = cur.map((g, i) => (i === gi ? g.filter((_, j) => j !== ti) : [...g]));
      if (next[0].length === 0 && next[1] && next[1].length) next[0] = next[1].splice(0, 1);
      state.meanings[w] = next.filter((g, i) => g.length || i === 0);
      save(); renderWord(w);
      toast(`Deleted "${text}"`, { label: "Undo", run: () => {
        if (before === undefined) delete state.meanings[w]; else state.meanings[w] = before;
        save(); renderWord(w);
      } });
    });
  }));
  // Add a meaning: small button -> pop-up with a text field -> shows up in the meanings when closed
  document.getElementById("addm").onclick = () => {
    const m = document.getElementById("modal");
    m.innerHTML = `<form class="box" id="addf" role="dialog" aria-modal="true" aria-label="Add a meaning">
      <p><b>Add a meaning</b> for <b>${esc(e.w)}</b></p>
      <input type="text" id="addv" placeholder="Turkish meaning" autocomplete="off" autocapitalize="off" enterkeyhint="done">
      <div class="row" style="margin-top:14px"><button type="button" class="btn" data-x="cancel">Cancel</button>
        <button type="submit" class="btn primary">Add</button></div></form>`;
    m.hidden = false;
    const close = () => { m.hidden = true; m.innerHTML = ""; };
    const input = document.getElementById("addv");
    input.focus();
    m.onclick = (ev) => { if (ev.target === m || ev.target.dataset.x === "cancel") close(); };
    document.getElementById("addf").onsubmit = (ev) => {
      ev.preventDefault();
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      const cur = meaningsOf(e).map((g) => [...g]);
      if (!cur.length) cur.push([]);
      if (!cur[0].includes(v)) cur[0].push(v);
      state.meanings[w] = cur; save(); close(); renderWord(w);
      toast(`Added "${v}"`);
    };
  };
  document.getElementById("reset")?.addEventListener("click", () => {
    confirmBox("Discard your edits and use the dictionary meanings again?", "Reset", () => {
      const before = state.meanings[w];
      delete state.meanings[w]; save(); renderWord(w);
      toast("Meanings reset", { label: "Undo", run: () => { state.meanings[w] = before; save(); renderWord(w); } });
    });
  });
  document.getElementById("known").onclick = () => {
    const undo = setKnown(w, !k); renderWord(w);
    toast(k ? "Moved back to Unknown" : "Marked as known — it won't appear in your cards", {
      label: "Undo", run: () => { undo(); renderWord(w); },
    });
  };
}

// ---------- Study ----------
// Cards = unknown words in the chosen range, in the chosen ranking (or shuffled).
// "I know it" -> Known (never shown again). "Pass" -> goes to the end of the queue.
let session = null;

// New (never seen) words first, passed words at the end. Shuffle works inside each group.
// Study is a loop over every word in the range that is not mastered yet.
// Start order: New -> Passed -> Known (weakest first); shuffle mixes inside each group.
function buildQueue(range) {
  const ws = rangeWords(range).map((e) => e.w).filter((w) => strength(w) < MASTERED);
  const mix = (a) => { if (state.settings.shuffle) for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = ws.filter((w) => !isKnown(w) && !passCount(w)), passed = ws.filter((w) => passCount(w));
  const known = [1, 2].flatMap((n) => mix(ws.filter((w) => strength(w) === n)));
  return [...mix(fresh), ...mix(passed), ...known];
}

function renderStudy() {
  const range = effectiveRange();
  const key = `${range}|${state.settings.rank}|${state.settings.types.join(",")}|${state.settings.shuffle}`;
  if (!session || session.key !== key) {
    session = { key, range, queue: buildQueue(range), seen: 0, open: false };
  }
  session.queue = session.queue.filter((w) => strength(w) < MASTERED); // mastered elsewhere meanwhile
  drawStudy();
}

function rangeSelect(id, value, withUnknown) {
  return `<select id="${id}" class="ctl">${availableRanges().map((n) => {
    const extra = withUnknown ? ` — ${rangeWords(n).filter((e) => !isKnown(e.w)).length} unknown` : "";
    return `<option value="${n}" ${n === value ? "selected" : ""}>${rangeLabel(n)}${extra}</option>`;
  }).join("")}</select>`;
}

// "In the exams" table, hidden until the user taps "Show in the exams"
function examsBlock(e) {
  const refs = (e.a || []).map(([ei, rs]) => `<tr><th>${esc(examLabel(ei))}</th><td>${rs.map(refText).join(", ")}</td></tr>`).join("");
  return `<div class="examsblock">
    <button class="togglebtn" type="button" data-exams aria-expanded="false">Show in the exams</button>
    <div class="examsbody" hidden>
      <p class="muted small">Appears in ${e.e.length} exam${e.e.length === 1 ? "" : "s"}, ${e.c} time${e.c === 1 ? "" : "s"}${e.o ? ` (${e.o} times as an answer option)` : ""}.</p>
      <table class="refs">${refs}</table>
    </div></div>`;
}
function bindExamsToggles(root) {
  root.querySelectorAll("[data-exams]").forEach((b) => (b.onclick = () => {
    const body = b.nextElementSibling, open = body.hidden;
    body.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    b.textContent = open ? "Hide in the exams" : "Show in the exams";
  }));
}

function wordDetails(e) {
  const m = meaningsOf(e);
  const examples = e.x.length ? e.x.map((x) => `<div class="example">${highlight(x.t, e)}</div>`).join("") : "";
  return `<div class="meanings">${(m[0] || []).map((t) => `<span class="meaning">${esc(t)}</span>`).join("") || `<span class="muted">No meaning yet</span>`}</div>
    ${m[1]?.length ? `<div class="meanings">${m[1].map((t) => `<span class="meaning other">${esc(t)}</span>`).join("")}</div>` : ""}
    ${examples}
    ${examsBlock(e)}`;
}

function drawStudy() {
  const q = session.queue;
  const all = rangeWords(session.range), total = all.length;
  const knownInRange = all.filter((e) => isKnown(e.w)).length;
  const pct = total ? 100 * knownInRange / total : 0;
  const passedInRange = all.filter((e) => passCount(e.w) > 0).length;
  const masteredInRange = all.filter((e) => strength(e.w) === MASTERED).length;
  const head = `<h1>Study</h1>
    <div class="controls two">
      <div class="field"><span>Type</span>
        <button class="ctl" id="type" type="button" aria-haspopup="dialog">${esc(typesLabel(state.settings.types))}</button></div>
      <label class="field"><span>Range</span>${rangeSelect("range", effectiveRange(), false)}</label>
    </div>
    <div class="progress">
      <div class="row"><b class="pct">${pct.toFixed(1)}%</b>
        <span class="grow"></span>
        <span><span class="dot s-known"></span> Known <b>${knownInRange}</b></span>
        <span><span class="dot s-unknown"></span> Unknown <b>${total - knownInRange}</b></span></div>
      <div class="stack"><span class="s-known" style="width:${pct.toFixed(2)}%"></span></div>
      <div class="muted small unkbreak">${passedInRange} passed · ${total - knownInRange - passedInRange} new · ${masteredInRange} mastered</div>
    </div>`;

  if (!q.length) {
    const next = availableRanges().find((n) => (n === 0 || n > session.range) && rangeWords(n).some((e) => strength(e.w) < MASTERED));
    $view.innerHTML = `${head}<div class="card" style="text-align:center">
      <p style="font-size:2rem;margin:8px">🎉</p><p><b>Every word in ${rangeLabel(session.range).toLowerCase()} is mastered ${dots(MASTERED)}</b></p>
      ${next !== undefined && session.range !== 0 ? `<button class="btn primary" id="nextr">Continue with ${rangeLabel(next).toLowerCase()}</button>` : ""}</div>`;
    bindStudyControls();
    document.getElementById("nextr")?.addEventListener("click", () => { state.settings.range = next; save(); renderStudy(); });
    return;
  }
  const w = q[0], e = BY_WORD.get(w);
  $view.innerHTML = `${head}
    <div class="card flash">
      <div>${isKnown(w) ? `<span class="tag tag-known">Known ${dots(strength(w))}</span>`
        : passCount(w) ? `<span class="tag tag-passed">Passed ${passCount(w)}×</span>` : `<span class="tag tag-new">New</span>`}</div>
      <div class="muted small">${e.c} time${e.c === 1 ? "" : "s"} in ${e.e.length} exam${e.e.length === 1 ? "" : "s"}</div>
      <div class="word-title">${esc(e.w)}</div>
      <div class="muted">${POS[e.p] || e.p}</div>
      <div><button class="meaningbtn" id="toggle" aria-expanded="${session.open}">${session.open ? "Hide meaning" : "Show meaning"}</button></div>
      ${session.open ? `<div class="back">${wordDetails(e)}</div>` : ""}
    </div>
    <div class="answer">
      <button class="a-no" id="no">Pass</button>
      <button class="a-yes" id="yes">I know it</button>
    </div>`;
  bindStudyControls();
  bindExamsToggles($view);
  document.getElementById("toggle").onclick = () => { session.open = !session.open; drawStudy(); };
  const answered = (prev, prevQueue, msg) => {
    session.seen++; session.open = false; save(); drawStudy(); window.scrollTo(0, 0);
    toast(msg, { label: "Undo", run: () => {
      if (prev) state.cards[w] = prev; else delete state.cards[w];
      session.queue = prevQueue; save(); drawStudy();
    } });
  };
  document.getElementById("no").onclick = () => {
    const prev = state.cards[w], prevQueue = [...q];
    // Pass: not known (any strength is lost), remembered as "Passed n×", goes to the end of the loop
    state.cards[w] = { passed: passCount(w) + 1, last: iso() };
    q.shift(); q.push(w);
    answered(prev, prevQueue, `"${w}" passed`);
  };
  document.getElementById("yes").onclick = () => {
    const prev = state.cards[w], prevQueue = [...q];
    const s2 = Math.min(MASTERED, strength(w) + 1);
    state.cards[w] = { known: true, at: prev?.known ? prev.at : iso(), s: s2 };
    q.shift();
    if (s2 < MASTERED) q.push(w); // comes round again in the loop until mastered
    answered(prev, prevQueue, s2 === MASTERED ? `"${w}" mastered` : `"${w}" known ${"●".repeat(s2)}${"○".repeat(MASTERED - s2)}`);
  };
}


function bindStudyControls() {
  document.getElementById("type").onclick = () => pickMany("Choose word types", "All types", POS_ITEMS(), state.settings.types,
    (sel) => { state.settings.types = sel; save(); renderStudy(); });
  document.getElementById("range").onchange = (ev) => { state.settings.range = +ev.target.value; save(); renderStudy(); };
}

// ---------- Settings ----------
function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function renderSettings() {
  const edits = Object.keys(state.meanings).length;
  $view.innerHTML = `
    <h1>Settings</h1>
    <h2>Order</h2>
    <div class="card">
      <div class="controls two" style="margin-top:0">
        <label class="field wide"><span>Words list</span>
          <select id="listsort" class="ctl">${Object.entries(RANK_LABEL).map(([k, v]) => `<option value="${k}" ${k === state.settings.listSort ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="field wide"><span>Study cards</span>
          <select id="rank" class="ctl">${Object.entries(RANK_LABEL).map(([k, v]) => `<option value="${k}" ${k === state.settings.rank ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      </div>
      <div class="row" style="margin-top:12px"><label class="grow" for="shuf">Shuffle study cards</label>
        <input type="checkbox" id="shuf" ${state.settings.shuffle ? "checked" : ""}></div>
      <p class="muted small">Most frequent = appears in the most exams. Most occurrences = appears the most times in total. "Least frequent", "Fewest occurrences" and "Z–A" are the same lists reversed.</p>
    </div>
    <h2>Appearance</h2>
    <div class="card">
      <div class="row"><span class="grow">Theme</span>
        <div class="seg" id="theme" style="margin:0">${["system", "light", "dark"].map((t) =>
          `<button data-t="${t}" class="${state.settings.theme === t ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div></div>
    </div>
    <h2>Your meaning edits</h2>
    <div class="card">
      <p class="small">You have edited <b>${edits}</b> word${edits === 1 ? "" : "s"}. Edits are saved on this device. Export them to make them permanent in the word list.</p>
      <button class="btn" id="expm" ${edits ? "" : "disabled"}>Export meaning edits</button>
    </div>
    <h2>Backup</h2>
    <div class="card">
      <p class="small">Your progress lives in this browser. Use a backup to move it to another device.</p>
      <div class="row"><button class="btn" id="exp">Export backup</button>
        <label class="btn">Import backup<input type="file" id="imp" accept="application/json" hidden></label></div>
    </div>
    <h2>Danger zone</h2>
    <div class="card"><button class="btn danger" id="reset">Reset all progress…</button></div>
    <p class="muted small">App ${APP_VERSION} · word list ${esc(DATA.version)} · built ${esc(DATA.generated)} · ${DATA.words.length} words from ${DATA.exams.length} exams</p>`;

  document.getElementById("theme").onclick = (e) => {
    const t = e.target.dataset.t; if (!t) return;
    state.settings.theme = t; save(); applyTheme(); renderSettings();
  };
  document.getElementById("shuf").onchange = (e) => { state.settings.shuffle = e.target.checked; save(); session = null; toast("Saved"); };
  document.getElementById("listsort").onchange = (e) => { state.settings.listSort = e.target.value; listUI.shown = 60; listUI.scroll = 0; save(); toast("Saved"); };
  document.getElementById("rank").onchange = (e) => { state.settings.rank = e.target.value; save(); toast("Saved"); };
  document.getElementById("expm").onclick = () => {
    const meanings = {};
    for (const [w, groups] of Object.entries(state.meanings)) meanings[w] = groups.filter((g) => g.length).map((g) => g.join(", ")).join(" | ");
    download(`yds-meaning-edits-${iso()}.json`, { meanings });
  };
  document.getElementById("exp").onclick = () => download(`yds-backup-${iso()}.json`, state);
  document.getElementById("imp").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const obj = Store.fromBackup(JSON.parse(await f.text()));
      if (!obj) throw new Error("bad");
      confirmBox("Replace your current progress with this backup?", "Import", () => {
        state = obj; save(); session = null; toast("Backup imported"); renderSettings();
      });
    } catch { toast("This file is not a valid backup."); }
  };
  document.getElementById("reset").onclick = () => confirmBox(
    "This erases all your progress and meaning edits on this device. Export a backup first if you might need it.",
    "Erase everything", () => { Store.reset(); state = Store.load(); state.dataVersion = DATA.version; save(); session = null; toast("Progress reset"); renderSettings(); });
}

// ---------- Start ----------
async function start() {
  try {
    const res = await fetch("data/words.json", { cache: "no-cache" });
    DATA = await res.json();
  } catch {
    $view.innerHTML = `<p class="loading">Could not load the word list. Check your connection and reload.</p>`;
    return;
  }
  BY_WORD = new Map(DATA.words.map((e) => [e.w, e]));
  buildOrders();
  if (!ORDERS[state.settings.rank]) state.settings.rank = "freq";
  if (!ORDERS[state.settings.listSort]) state.settings.listSort = "freq";
  if (!Store.RANGES.includes(state.settings.range)) state.settings.range = 100;
  if (state.dataVersion && state.dataVersion !== DATA.version) toast("The word list has been updated.");
  state.dataVersion = DATA.version; save();
  route();
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
start();
