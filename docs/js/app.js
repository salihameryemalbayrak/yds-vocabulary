import * as Days from "./days.js";
import * as Store from "./store.js";

const APP_VERSION = "v3";

// Show any error on screen (instead of a blank page) so it can be reported.
function showError(msg) {
  const box = document.getElementById("errbox") || Object.assign(document.createElement("div"), { id: "errbox", className: "errbox" });
  box.innerHTML = `<b>Something went wrong</b><br>${String(msg).replace(/[<>&]/g, "")}<br><small>App ${APP_VERSION} · ${location.hash || "#/"} · ${navigator.userAgent}</small>`;
  document.body.prepend(box);
}
window.addEventListener("error", (e) => showError(`${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})`));
window.addEventListener("unhandledrejection", (e) => showError(e.reason && e.reason.stack ? e.reason.stack : e.reason));

// ---------- State ----------
const params = new URLSearchParams(location.search);
const DAY_OFFSET = parseInt(params.get("day") || "0", 10) || 0; // testing: ?day=+3
let DATA = null;          // {version, exams, words}
let BY_WORD = new Map();  // word -> entry
let state = Store.load();
const $view = document.getElementById("view");

const day = () => Days.today(DAY_OFFSET);
const iso = () => Days.dayToISO(day());
const save = () => Store.save(state);

// ---------- Helpers ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const POS = { noun: "noun", verb: "verb", adj: "adjective", adv: "adverb" };

const isKnown = (w) => !!(state.cards[w] && state.cards[w].known);
const statusOf = (w) => (isKnown(w) ? "known" : "unknown");
const STATUS_LABEL = { known: "Known", unknown: "Unknown" };
function meaningsOf(entry) { return state.meanings[entry.w] || entry.m; }
function isEdited(w) { return Object.prototype.hasOwnProperty.call(state.meanings, w); }
function mainMeaning(entry, n = 3) {
  const m = meaningsOf(entry);
  return m.length && m[0].length ? m[0].slice(0, n).join(", ") : "—";
}
function examLabel(i) { return DATA.exams[i] ? DATA.exams[i].label : "?"; }
function rangeLabel(n) { return n ? `Top ${n}` : `All ${DATA.words.length}`; }
function rangeWords(n) { return n ? DATA.words.slice(0, n) : DATA.words; }
function refText(r) { return Array.isArray(r) ? `Q${r[0]}–${r[1]} (passage)` : `Q${r}`; }
function highlight(text, entry) {
  const forms = [...new Set([entry.w, ...(entry.f || [])])].sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${forms.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  return esc(text).replace(re, "<mark>$1</mark>");
}
function logToday(kind, n = 1) {
  const k = iso();
  state.log[k] = state.log[k] || { studied: 0, known: 0 };
  state.log[k][kind] = Math.max(0, (state.log[k][kind] || 0) + n);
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
  if (known) { state.cards[w] = { known: true, at: day() }; logToday("known"); }
  else delete state.cards[w];
  save();
  return () => {
    if (prev) state.cards[w] = prev; else delete state.cards[w];
    if (known) logToday("known", -1);
    save();
  };
}

// ---------- Router ----------
const routes = { words: renderWords, word: renderWord, study: renderStudy, progress: renderProgress, settings: renderSettings };
function route() {
  const [, name = "words", arg] = location.hash.split("/");
  const fn = routes[name] || renderWords;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === (name === "word" ? "words" : name)));
  try { fn(arg ? decodeURIComponent(arg) : undefined); }
  catch (err) { showError(err && err.stack ? err.stack : err); }
  if (name !== "words") window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- Words list ----------
const listUI = { q: "", status: "all", sort: "freq", pos: "", exam: "", shown: 60, scroll: 0 };

function filteredWords() {
  const q = listUI.q.trim().toLowerCase();
  let ws = DATA.words.filter((e) => {
    if (listUI.status !== "all" && statusOf(e.w) !== listUI.status) return false;
    if (listUI.pos && e.p !== listUI.pos) return false;
    if (listUI.exam !== "" && !e.e.includes(+listUI.exam)) return false;
    if (q) {
      if (e.w.startsWith(q)) return true;
      return meaningsOf(e).some((g) => g.some((t) => t.toLowerCase().includes(q)));
    }
    return true;
  });
  if (listUI.sort === "az") ws = [...ws].sort((a, b) => a.w.localeCompare(b.w));
  else if (listUI.sort === "count") ws = [...ws].sort((a, b) => b.c - a.c);
  return ws;
}

function renderWords() {
  const known = DATA.words.filter((e) => isKnown(e.w)).length;
  const counts = { all: DATA.words.length, unknown: DATA.words.length - known, known };
  const examOpts = DATA.exams.map((x, i) => `<option value="${i}" ${String(i) === listUI.exam ? "selected" : ""}>${esc(x.label)}</option>`).join("");
  $view.innerHTML = `
    <h1>Words</h1>
    <input type="search" id="q" placeholder="Search a word or a Turkish meaning" value="${esc(listUI.q)}" autocomplete="off" autocapitalize="off">
    <div class="seg" id="seg">${["all", "unknown", "known"].map((s) =>
      `<button data-s="${s}" class="${listUI.status === s ? "on" : ""}">${s === "all" ? "All" : STATUS_LABEL[s]} ${counts[s]}</button>`).join("")}</div>
    <div class="row">
      <select id="sort" aria-label="Sort">
        <option value="freq">In most exams</option><option value="count">Most occurrences</option><option value="az">A–Z</option>
      </select>
      <select id="pos" aria-label="Part of speech"><option value="">All types</option>
        ${Object.entries(POS).map(([k, v]) => `<option value="${k}" ${listUI.pos === k ? "selected" : ""}>${v}</option>`).join("")}</select>
      <select id="exam" aria-label="Exam"><option value="">All exams</option>${examOpts}</select>
    </div>
    <p class="muted small" id="cnt"></p>
    <ul class="list" id="list"></ul>
    <div class="more" id="more"></div>`;
  document.getElementById("sort").value = listUI.sort;
  const draw = () => {
    const ws = filteredWords();
    document.getElementById("cnt").textContent = `${ws.length} words`;
    document.getElementById("list").innerHTML = ws.slice(0, listUI.shown).map((e) => {
      const k = isKnown(e.w);
      return `<li><span class="rank">${e.r}</span>
        <a class="w" href="#/word/${encodeURIComponent(e.w)}"><b>${esc(e.w)}</b> <span class="dot s-${statusOf(e.w)}" title="${STATUS_LABEL[statusOf(e.w)]}"></span>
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
  for (const id of ["sort", "pos", "exam"]) {
    document.getElementById(id).onchange = (e) => { listUI[id] = e.target.value; listUI.shown = 60; draw(); };
  }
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
  const refs = (e.a || []).map(([ei, rs]) => `<tr><th>${esc(examLabel(ei))}</th><td>${rs.map(refText).join(", ")}</td></tr>`).join("");
  $view.innerHTML = `
    <a href="#/words" class="small">‹ Words</a>
    <div class="word-title">${esc(e.w)}</div>
    <div class="row muted small"><span>${POS[e.p] || e.p}</span>·<span>#${e.r} by frequency</span>
      <span class="pill"><span class="dot s-${statusOf(w)}"></span>${STATUS_LABEL[statusOf(w)]}</span></div>

    <div class="card">
      <div class="row"><b class="grow">Meaning</b>${isEdited(w) ? `<span class="pill">edited</span>` : ""}</div>
      ${m.length && m[0].length ? `<div class="meanings">${chips(m[0], "", 0)}</div>` : `<p class="muted">No meaning yet — add one below.</p>`}
      ${m[1] && m[1].length ? `<div class="meanings">${chips(m[1], "other", 1)}</div>` : ""}
      <form class="addrow" id="addf"><input type="text" id="addm" placeholder="Add a meaning (Turkish)" autocomplete="off">
        <button class="btn primary" type="submit">Add</button></form>
      ${isEdited(w) ? `<button class="linkbtn" id="reset">Reset to dictionary meanings</button>` : ""}
    </div>

    <button class="btn ${k ? "" : "primary"}" id="known">${k ? "✓ Known — mark as unknown" : "I know this word"}</button>

    <h2>Examples</h2>
    ${examples}

    <h2>In the exams</h2>
    <p class="muted small">Appears in ${e.e.length} exam${e.e.length === 1 ? "" : "s"}, ${e.c} time${e.c === 1 ? "" : "s"}${e.o ? ` (${e.o} times as an answer option)` : ""}.</p>
    <table class="refs">${refs}</table>`;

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
  document.getElementById("addf").onsubmit = (ev) => {
    ev.preventDefault();
    const v = document.getElementById("addm").value.trim();
    if (!v) return;
    const cur = meaningsOf(e).map((g) => [...g]);
    if (!cur.length) cur.push([]);
    if (!cur[0].includes(v)) cur[0].push(v);
    state.meanings[w] = cur; save(); renderWord(w);
    toast(`Added "${v}"`);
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
// Cards = unknown words in the chosen range (top N by frequency).
// "I know it" -> Known (never shown again). "I don't know it" -> comes back a few cards later.
let session = null;

function buildQueue(range) {
  const ws = rangeWords(range).filter((e) => !isKnown(e.w)).map((e) => e.w);
  if (state.settings.order === "shuffle") {
    for (let i = ws.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ws[i], ws[j]] = [ws[j], ws[i]]; }
  }
  return ws;
}

function renderStudy() {
  const range = state.settings.range;
  if (!session || session.range !== range || session.order !== state.settings.order) {
    session = { range, order: state.settings.order, queue: buildQueue(range), seen: 0, knownNow: 0, revealed: false };
  }
  session.queue = session.queue.filter((w) => !isKnown(w)); // marked known elsewhere meanwhile
  drawStudy();
}

function rangePicker() {
  return `<select id="range" aria-label="Words to study">${Store.RANGES.map((n) => {
    const ws = rangeWords(n), unk = ws.filter((e) => !isKnown(e.w)).length;
    return `<option value="${n}" ${n === state.settings.range ? "selected" : ""}>${rangeLabel(n)} — ${unk} unknown</option>`;
  }).join("")}</select>`;
}

function drawStudy() {
  const q = session.queue;
  const total = rangeWords(session.range).length;
  const knownInRange = total - rangeWords(session.range).filter((e) => !isKnown(e.w)).length;
  const head = `<h1>Study</h1>
    <div class="row">${rangePicker()}</div>
    <div class="progressline"><span style="width:${(100 * knownInRange / total).toFixed(1)}%"></span></div>
    <div class="studybar"><span>${knownInRange} of ${total} known</span><span>${q.length} left · ${session.seen} seen</span></div>`;

  if (!q.length) {
    const next = Store.RANGES.find((n) => (n === 0 || n > session.range) && rangeWords(n).some((e) => !isKnown(e.w)));
    $view.innerHTML = `${head}<div class="card" style="text-align:center">
      <p style="font-size:2rem;margin:8px">🎉</p><p><b>You know every word in ${rangeLabel(session.range).toLowerCase()}!</b></p>
      ${next !== undefined && session.range !== 0 ? `<button class="btn primary" id="nextr">Continue with ${rangeLabel(next).toLowerCase()}</button>` : ""}</div>`;
    bindRange();
    document.getElementById("nextr")?.addEventListener("click", () => { state.settings.range = next; save(); renderStudy(); });
    return;
  }
  const w = q[0], e = BY_WORD.get(w);
  const ex = e.x[0];
  const m = meaningsOf(e);
  $view.innerHTML = `${head}
    <div class="card flash">
      <div class="muted small">#${e.r} by frequency</div>
      <div class="word-title">${esc(e.w)}</div>
      <div class="muted">${POS[e.p] || e.p}</div>
      ${state.settings.showExample && ex ? `<div class="front-ex">${highlight(ex.t, e)}</div>` : ""}
      ${session.revealed ? `<div class="back">
          <div class="meanings">${(m[0] || []).map((t) => `<span class="meaning">${esc(t)}</span>`).join("") || `<span class="muted">No meaning yet</span>`}</div>
          ${m[1]?.length ? `<div class="muted small">Also: ${esc(m[1].join(", "))}</div>` : ""}
          <a class="small" href="#/word/${encodeURIComponent(w)}">Word details</a></div>`
        : `<div><button class="linkbtn" id="show">Show meaning</button></div>`}
    </div>
    <div class="answer">
      <button class="a-no" id="no">I don't know it</button>
      <button class="a-yes" id="yes">I know it</button>
    </div>`;
  bindRange();
  document.getElementById("show")?.addEventListener("click", () => { session.revealed = true; drawStudy(); });
  document.getElementById("no").onclick = () => {
    q.shift(); q.splice(Math.min(5, q.length), 0, w); // comes back a few cards later
    session.seen++; session.revealed = false; logToday("studied"); save(); drawStudy();
  };
  document.getElementById("yes").onclick = () => {
    q.shift(); const undo = setKnown(w, true);
    session.seen++; session.revealed = false; logToday("studied"); save(); drawStudy();
    toast(`"${w}" marked as known`, { label: "Undo", run: () => { undo(); q.unshift(w); drawStudy(); } });
  };
}

function bindRange() {
  document.getElementById("range").onchange = (ev) => { state.settings.range = +ev.target.value; save(); renderStudy(); };
}

// ---------- Progress ----------
function renderProgress() {
  const n = DATA.words.length;
  const known = DATA.words.filter((e) => isKnown(e.w)).length;
  let streak = 0;
  for (let d = day(); ; d--) {
    const l = state.log[Days.dayToISO(d)];
    if (l && (l.studied > 0 || l.known > 0)) streak++;
    else if (d === day()) continue;
    else break;
  }
  const t = state.log[iso()] || { studied: 0, known: 0 };
  const days = Array.from({ length: 30 }, (_, i) => day() - 29 + i);
  const vals = days.map((d) => (state.log[Days.dayToISO(d)] || {}).known || 0);
  const max = Math.max(5, ...vals);
  const bw = 100 / 30;
  const bars = vals.map((v, i) => `<rect x="${(i * bw + bw * 0.15).toFixed(2)}" y="${(100 - (v / max) * 92).toFixed(2)}" width="${(bw * 0.7).toFixed(2)}" height="${((v / max) * 92).toFixed(2)}" rx="0.6" fill="var(--accent)"><title>${Days.dayToISO(days[i])}: ${v} words marked known</title></rect>`).join("");

  $view.innerHTML = `
    <h1>Progress</h1>
    <div class="stats">
      <div class="stat"><b>${t.studied}</b><span>cards today</span></div>
      <div class="stat"><b>${t.known}</b><span>new known today</span></div>
      <div class="stat"><b>${streak}</b><span>day streak</span></div>
    </div>
    <h2>All ${n} words</h2>
    <div class="stack"><span class="s-known" style="width:${(100 * known / n).toFixed(2)}%"></span></div>
    <div class="legend"><span><span class="dot s-known"></span> Known ${known}</span><span><span class="dot s-unknown"></span> Unknown ${n - known}</span>
      <span class="muted">${(100 * known / n).toFixed(1)}%</span></div>
    <h2>By frequency</h2>
    ${Store.RANGES.map((size) => {
      const ws = rangeWords(size), k = ws.filter((e) => isKnown(e.w)).length;
      return `<div class="band"><div class="row"><span>${rangeLabel(size)}</span>
        <span class="muted">${k} / ${ws.length} known · ${Math.round(100 * k / ws.length)}%</span></div>
        <div class="stack"><span class="s-known" style="width:${100 * k / ws.length}%"></span></div></div>`;
    }).join("")}
    <h2>Words marked known — last 30 days</h2>
    <div class="card"><svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Words marked known per day, last 30 days">${bars}</svg>
      <div class="row muted small" style="justify-content:space-between"><span>${Days.dayToISO(days[0]).slice(5)}</span><span>max ${Math.max(...vals)} / day</span><span>today</span></div></div>`;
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
    <div class="card">
      <div class="row"><label class="grow" for="ord">Card order</label>
        <select id="ord"><option value="freq">Most frequent first</option><option value="shuffle">Shuffled</option></select></div>
      <div class="row" style="margin-top:12px"><label class="grow" for="sx">Show an example sentence on the card</label>
        <input type="checkbox" id="sx" ${state.settings.showExample ? "checked" : ""}></div>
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
    <p class="muted small">App ${APP_VERSION} · word list ${esc(DATA.version)} · built ${esc(DATA.generated)} · ${DATA.words.length} words from ${DATA.exams.length} exams${DAY_OFFSET ? ` · test day offset ${DAY_OFFSET > 0 ? "+" : ""}${DAY_OFFSET}` : ""}</p>`;

  document.getElementById("ord").value = state.settings.order;
  document.getElementById("ord").onchange = (e) => { state.settings.order = e.target.value; save(); session = null; toast("Saved"); };
  document.getElementById("sx").onchange = (e) => { state.settings.showExample = e.target.checked; save(); toast("Saved"); };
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
  if (!Store.RANGES.includes(state.settings.range)) state.settings.range = 100;
  if (state.dataVersion && state.dataVersion !== DATA.version) toast("The word list has been updated.");
  state.dataVersion = DATA.version; save();
  route();
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
start();
