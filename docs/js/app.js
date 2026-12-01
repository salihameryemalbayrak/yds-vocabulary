import * as SRS from "./srs.js";
import * as Store from "./store.js";

// ---------- State ----------
const params = new URLSearchParams(location.search);
const DAY_OFFSET = parseInt(params.get("day") || "0", 10) || 0; // testing: ?day=+3
let DATA = null;          // {version, exams, words}
let BY_WORD = new Map();  // word -> entry
let state = Store.load();
const $view = document.getElementById("view");

const day = () => SRS.today(DAY_OFFSET);
const iso = () => SRS.dayToISO(day());
const save = () => Store.save(state);

// ---------- Helpers ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const POS = { noun: "noun", verb: "verb", adj: "adjective", adv: "adverb" };
const STATUS_LABEL = { new: "New", learning: "Learning", learned: "Learned", known: "Known" };

function statusOf(w) { return SRS.status(state.cards[w]); }
function meaningsOf(entry) { return state.meanings[entry.w] || entry.m; }
function isEdited(w) { return Object.prototype.hasOwnProperty.call(state.meanings, w); }
function mainMeaning(entry, n = 3) {
  const m = meaningsOf(entry);
  return m.length && m[0].length ? m[0].slice(0, n).join(", ") : "—";
}
function examLabel(i) { return DATA.exams[i] ? DATA.exams[i].label : "?"; }
function sourceText(x) {
  let q;
  if (x.q2) q = `Questions ${x.q}–${x.q2} · reading passage`;
  else if (x.q) q = `Question ${x.q}`;
  else q = "";
  if (x.s) q += " · as an answer option";
  return `${examLabel(x.e)}${q ? " · " + q : ""}`;
}
function highlight(text, entry) {
  const forms = [...new Set([entry.w, ...(entry.f || [])])].sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${forms.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  return esc(text).replace(re, "<mark>$1</mark>");
}
function logToday(kind) {
  const k = iso();
  state.log[k] = state.log[k] || { reviews: 0, new: 0 };
  state.log[k][kind] += 1;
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

function setKnown(w, known) {
  if (known) state.cards[w] = { ...(state.cards[w] || {}), known: true };
  else delete state.cards[w];
  save();
}

// ---------- Router ----------
const routes = {
  words: renderWords,
  word: renderWord,
  study: renderStudy,
  sort: renderSort,
  progress: renderProgress,
  settings: renderSettings,
};
function route() {
  const [, name = "words", arg] = location.hash.split("/");
  const fn = routes[name] || renderWords;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === (name === "word" ? "words" : name)));
  fn(arg ? decodeURIComponent(arg) : undefined);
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
  const counts = { all: DATA.words.length, new: 0, learning: 0, learned: 0, known: 0 };
  for (const e of DATA.words) counts[statusOf(e.w)]++;
  const examOpts = DATA.exams.map((x, i) => `<option value="${i}" ${String(i) === listUI.exam ? "selected" : ""}>${esc(x.label)}</option>`).join("");
  $view.innerHTML = `
    <h1>Words</h1>
    <input type="search" id="q" placeholder="Search a word or a Turkish meaning" value="${esc(listUI.q)}" autocomplete="off" autocapitalize="off">
    <div class="seg" id="seg">${["all", "new", "learning", "learned", "known"].map((s) =>
      `<button data-s="${s}" class="${listUI.status === s ? "on" : ""}">${s === "all" ? "All" : STATUS_LABEL[s]} ${counts[s]}</button>`).join("")}</div>
    <div class="row">
      <select id="sort" aria-label="Sort">
        <option value="freq">Most frequent</option><option value="count">Most occurrences</option><option value="az">A–Z</option>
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
    const ul = document.getElementById("list");
    ul.innerHTML = ws.slice(0, listUI.shown).map((e) => {
      const s = statusOf(e.w);
      return `<li><span class="rank">${e.r}</span>
        <a class="w" href="#/word/${encodeURIComponent(e.w)}"><b>${esc(e.w)}</b> <span class="dot s-${s}" title="${STATUS_LABEL[s]}"></span>
          <div class="m">${esc(mainMeaning(e))}</div>
          <div class="muted small">${POS[e.p] || e.p} · ${e.e.length}/${DATA.exams.length} exams</div></a>
        <button class="knowbtn ${s === "known" ? "on" : ""}" data-w="${esc(e.w)}">${s === "known" ? "✓ Known" : "I know it"}</button></li>`;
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
      const w = b.dataset.w, was = statusOf(w) === "known", prev = state.cards[w];
      setKnown(w, !was);
      draw();
      toast(was ? `"${w}" moved back to New` : `"${w}" marked as known`, {
        label: "Undo", run: () => { if (prev) state.cards[w] = prev; else delete state.cards[w]; save(); draw(); },
      });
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
  const s = statusOf(w), card = state.cards[w];
  const m = meaningsOf(e);
  const chips = (group, cls, gi) => group.map((t, ti) => `<span class="meaning ${cls}" data-g="${gi}" data-t="${ti}">${esc(t)}</span>`).join("");
  const examples = e.x.length ? e.x.map((x) => `<div class="example"><div>${highlight(x.t, e)}</div><div class="src">${esc(sourceText(x))}</div></div>`).join("")
    : `<p class="muted">No example sentence.</p>`;
  const due = card && !card.known && card.due != null ? (card.due <= day() ? "due today" : `next review in ${SRS.formatIvl(card.due - day())}`) : "";
  $view.innerHTML = `
    <a href="#/words" class="small">‹ Words</a>
    <div class="word-title">${esc(e.w)}</div>
    <div class="row muted small"><span>${POS[e.p] || e.p}</span>·<span>#${e.r} by frequency</span>
      <span class="pill"><span class="dot s-${s}"></span>${STATUS_LABEL[s]}${due ? " · " + due : ""}</span></div>

    <div class="card">
      <div class="row"><b class="grow">Meaning</b>${isEdited(w) ? `<span class="pill">edited</span>` : ""}</div>
      ${m.length && m[0].length ? `<div class="meanings">${chips(m[0], "", 0)}</div>` : `<p class="muted">No meaning yet — add one below.</p>`}
      ${m[1] && m[1].length ? `<div class="muted small">Other meanings</div><div class="meanings">${chips(m[1], "other", 1)}</div>` : ""}
      <p class="muted small">Press and hold a meaning to delete it.</p>
      <form class="addrow" id="addf"><input type="text" id="addm" placeholder="Add a meaning (Turkish)" autocomplete="off">
        <button class="btn primary" type="submit">Add</button></form>
      ${isEdited(w) ? `<button class="linkbtn" id="reset">Reset to dictionary meanings</button>` : ""}
    </div>

    <div class="row">
      <button class="btn ${s === "known" ? "" : "primary"}" id="known">${s === "known" ? "✓ Known — undo" : "I know this word"}</button>
      ${s === "new" ? `<button class="btn" id="learn">Add to study</button>` : ""}
    </div>

    <h2>In the exams</h2>
    <p class="muted small">Appears in ${e.e.length} of ${DATA.exams.length} exams, ${e.c} times${e.o ? ` (${e.o} times as an answer option)` : ""}.</p>
    ${examples}
    <div class="meanings">${e.e.map((i) => `<span class="pill">${esc(examLabel(i))}</span>`).join("")}</div>`;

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
    const was = s === "known", prev = state.cards[w];
    setKnown(w, !was); renderWord(w);
    toast(was ? "Moved back to New" : "Marked as known — it won't appear in your cards", {
      label: "Undo", run: () => { if (prev) state.cards[w] = prev; else delete state.cards[w]; save(); renderWord(w); },
    });
  };
  document.getElementById("learn")?.addEventListener("click", () => {
    state.cards[w] = { step: -1, ivl: 0, due: day(), reps: 0, lapses: 0 };
    logToday("new"); save(); renderWord(w); toast("Added to today's study");
  });
}

// ---------- Study (spaced repetition) ----------
let session = null;

function buildQueue(extraNew = 0) {
  const d = day();
  const due = [], fresh = [];
  const newDone = (state.log[iso()] || {}).new || 0;
  let newLeft = Math.max(0, state.settings.newPerDay - newDone) + extraNew;
  for (const e of DATA.words) {           // DATA.words is in frequency order
    const c = state.cards[e.w];
    if (!c) { if (newLeft > 0) { fresh.push(e.w); newLeft--; } }
    else if (!c.known && c.due <= d) due.push(e.w);
  }
  due.sort((a, b) => state.cards[a].due - state.cards[b].due);
  return [...due, ...fresh];
}

function renderStudy() {
  if (!session || !session.queue.length) session = { queue: buildQueue(), done: 0, revealed: false };
  drawStudy();
}

function drawStudy() {
  const q = session.queue;
  if (!q.length) {
    const tomorrow = DATA.words.filter((e) => { const c = state.cards[e.w]; return c && !c.known && c.due === day() + 1; }).length;
    $view.innerHTML = `<h1>Study</h1><div class="card" style="text-align:center">
      <p style="font-size:2rem;margin:8px">🎉</p><p><b>All done for today!</b></p>
      <p class="muted">${session.done} cards reviewed this session · ${tomorrow} due tomorrow</p>
      <button class="btn primary" id="more10">Study 10 more new words</button></div>`;
    document.getElementById("more10").onclick = () => { session = { queue: buildQueue(10), done: session.done, revealed: false }; drawStudy(); };
    return;
  }
  const w = q[0], e = BY_WORD.get(w), card = state.cards[w];
  const isNew = !card;
  const dueCount = q.filter((x) => state.cards[x]).length, newCount = q.length - dueCount;
  const ex = e.x[0];
  const pv = SRS.preview(card, day());
  $view.innerHTML = `
    <div class="studybar"><span>Review ${dueCount} · New ${newCount}</span><span>Done ${session.done}</span></div>
    <div class="card flash">
      ${isNew ? `<div><span class="pill">new word</span></div>` : ""}
      <div class="word-title">${esc(e.w)}</div>
      <div class="muted">${POS[e.p] || e.p}</div>
      ${state.settings.showExample && ex ? `<div class="front-ex">${highlight(ex.t, e)}</div>` : ""}
      ${session.revealed ? `<div class="back">
          <div class="meanings">${(meaningsOf(e)[0] || []).map((t) => `<span class="meaning">${esc(t)}</span>`).join("") || `<span class="muted">No meaning yet</span>`}</div>
          ${meaningsOf(e)[1]?.length ? `<div class="muted small">Also: ${esc(meaningsOf(e)[1].join(", "))}</div>` : ""}
          ${ex ? `<div class="src muted small" style="margin-top:8px">${esc(sourceText(ex))}</div>` : ""}
          <a class="small" href="#/word/${encodeURIComponent(w)}">Word details</a></div>` : ""}
    </div>
    ${session.revealed ? `<div class="grades">
        <button class="g-again" data-g="again">Again<small>${SRS.formatIvl(pv.again)}</small></button>
        <button class="g-hard" data-g="hard">Hard<small>${SRS.formatIvl(pv.hard)}</small></button>
        <button class="g-good" data-g="good">Good<small>${SRS.formatIvl(pv.good)}</small></button>
        <button class="g-easy" data-g="easy">Easy<small>${SRS.formatIvl(pv.easy)}</small></button></div>`
      : `<button class="btn primary" id="show" style="width:100%;padding:14px">Show answer</button>`}
    <div style="text-align:center"><button class="linkbtn" id="knowit">I know this word — don't show it again</button></div>`;

  document.getElementById("show")?.addEventListener("click", () => { session.revealed = true; drawStudy(); });
  $view.querySelectorAll(".grades button").forEach((b) => (b.onclick = () => grade(b.dataset.g)));
  document.getElementById("knowit").onclick = () => {
    const prev = state.cards[w];
    setKnown(w, true); q.shift(); session.revealed = false; drawStudy();
    toast(`"${w}" marked as known`, { label: "Undo", run: () => {
      if (prev) state.cards[w] = prev; else delete state.cards[w];
      save(); q.unshift(w); drawStudy();
    } });
  };
}

function grade(g) {
  const q = session.queue, w = q.shift(), wasNew = !state.cards[w];
  state.cards[w] = SRS.answer(state.cards[w], g, day());
  if (wasNew) logToday("new");
  logToday("reviews");
  save();
  session.done++;
  session.revealed = false;
  if (g === "again") q.splice(Math.min(3, q.length), 0, w); // see it again a few cards later
  drawStudy();
}

// ---------- Quick sort ----------
const sortUI = { revealed: false, history: [] };
function nextUnsorted() { return DATA.words.find((e) => !state.cards[e.w]); }

function renderSort() {
  const e = nextUnsorted();
  if (!e) { $view.innerHTML = `<h1>Quick sort</h1><p>Every word has been sorted. 🎉</p>`; return; }
  const left = DATA.words.filter((x) => !state.cards[x.w]).length;
  $view.innerHTML = `
    <h1>Quick sort</h1>
    <p class="muted small">Go through new words fast. Words you already know leave your cards for good; words to learn go into today's study.</p>
    <div class="studybar"><span>#${e.r} by frequency</span><span>${left} unsorted</span></div>
    <div class="card flash">
      <div class="word-title">${esc(e.w)}</div>
      <div class="muted">${POS[e.p] || e.p} · ${e.e.length}/${DATA.exams.length} exams</div>
      ${sortUI.revealed ? `<div class="back"><div class="meanings">${(meaningsOf(e)[0] || []).map((t) => `<span class="meaning">${esc(t)}</span>`).join("")}</div></div>`
        : `<div><button class="linkbtn" id="peek">Show meaning</button></div>`}
    </div>
    <div class="row">
      <button class="btn grow" id="learn" style="padding:14px">Learn it</button>
      <button class="btn primary grow" id="know" style="padding:14px">I know it</button>
    </div>
    <div class="row" style="justify-content:space-between">
      <button class="linkbtn" id="undo" ${sortUI.history.length ? "" : "disabled"}>‹ Undo</button>
      <a class="linkbtn" href="#/word/${encodeURIComponent(e.w)}">Details</a>
    </div>`;
  document.getElementById("peek")?.addEventListener("click", () => { sortUI.revealed = true; renderSort(); });
  const decide = (known) => {
    sortUI.history.push(e.w);
    if (known) state.cards[e.w] = { known: true };
    else { state.cards[e.w] = { step: -1, ivl: 0, due: day(), reps: 0, lapses: 0 }; logToday("new"); }
    save(); sortUI.revealed = false; renderSort();
  };
  document.getElementById("know").onclick = () => decide(true);
  document.getElementById("learn").onclick = () => decide(false);
  document.getElementById("undo").onclick = () => {
    const w = sortUI.history.pop(); if (!w) return;
    const c = state.cards[w];
    if (c && !c.known && (state.log[iso()] || {}).new) state.log[iso()].new--;
    delete state.cards[w]; save(); sortUI.revealed = false; renderSort();
  };
}

// ---------- Progress ----------
function renderProgress() {
  const n = DATA.words.length;
  const counts = { new: 0, learning: 0, learned: 0, known: 0 };
  for (const e of DATA.words) counts[statusOf(e.w)]++;
  const pct = (x) => (100 * x / n).toFixed(1);
  const bands = [100, 500, 1000, 2000, n].map((size) => {
    const ws = DATA.words.slice(0, size);
    const ok = ws.filter((e) => ["learned", "known"].includes(statusOf(e.w))).length;
    const lr = ws.filter((e) => statusOf(e.w) === "learning").length;
    return { size, ok, lr, total: ws.length };
  });
  // streak
  let streak = 0;
  for (let d = day(); ; d--) {
    const l = state.log[SRS.dayToISO(d)];
    if (l && l.reviews > 0) streak++;
    else if (d === day()) continue;
    else break;
  }
  const todayLog = state.log[iso()] || { reviews: 0, new: 0 };
  const dueToday = DATA.words.filter((e) => { const c = state.cards[e.w]; return c && !c.known && c.due <= day(); }).length;
  // 30-day chart
  const days = Array.from({ length: 30 }, (_, i) => day() - 29 + i);
  const vals = days.map((d) => (state.log[SRS.dayToISO(d)] || {}).reviews || 0);
  const max = Math.max(5, ...vals);
  const bw = 100 / 30;
  const bars = vals.map((v, i) => `<rect x="${(i * bw + bw * 0.15).toFixed(2)}" y="${(100 - (v / max) * 92).toFixed(2)}" width="${(bw * 0.7).toFixed(2)}" height="${((v / max) * 92).toFixed(2)}" rx="0.6" fill="var(--accent)"><title>${SRS.dayToISO(days[i])}: ${v} reviews</title></rect>`).join("");

  $view.innerHTML = `
    <h1>Progress</h1>
    <div class="stats">
      <div class="stat"><b>${todayLog.reviews}</b><span>reviewed today</span></div>
      <div class="stat"><b>${dueToday}</b><span>due now</span></div>
      <div class="stat"><b>${streak}</b><span>day streak</span></div>
    </div>
    <h2>All ${n} words</h2>
    <div class="stack">${["known", "learned", "learning", "new"].map((s) => `<span class="s-${s}" style="width:${pct(counts[s])}%"></span>`).join("")}</div>
    <div class="legend">${["known", "learned", "learning", "new"].map((s) => `<span><span class="dot s-${s}"></span> ${STATUS_LABEL[s]} ${counts[s]}</span>`).join("")}</div>
    <p class="muted small">Learned = reviewed until the interval reached 3 weeks. Known = you marked it as already known.</p>
    <h2>Most frequent words</h2>
    ${bands.map((b) => `<div class="band"><div class="row"><span>Top ${b.size === n ? "all" : b.size}</span>
      <span class="muted">${b.ok} done · ${b.lr} learning · ${Math.round(100 * b.ok / b.total)}%</span></div>
      <div class="stack"><span class="s-learned" style="width:${100 * b.ok / b.total}%"></span><span class="s-learning" style="width:${100 * b.lr / b.total}%"></span></div></div>`).join("")}
    <h2>Last 30 days</h2>
    <div class="card"><svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Reviews per day, last 30 days">${bars}</svg>
      <div class="row muted small" style="justify-content:space-between"><span>${SRS.dayToISO(days[0]).slice(5)}</span><span>max ${Math.max(...vals)} / day</span><span>today</span></div></div>`;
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
      <div class="row"><label class="grow" for="npd">New words per day</label>
        <input type="number" id="npd" min="0" max="200" value="${state.settings.newPerDay}" style="width:90px"></div>
      <div class="row" style="margin-top:12px"><label class="grow" for="sx">Show an example sentence on the front of the card</label>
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
    <p class="muted small">Word list version ${esc(DATA.version)} · built ${esc(DATA.generated)} · ${DATA.words.length} words from ${DATA.exams.length} exams${DAY_OFFSET ? ` · test day offset ${DAY_OFFSET > 0 ? "+" : ""}${DAY_OFFSET}` : ""}</p>`;

  document.getElementById("npd").onchange = (e) => {
    state.settings.newPerDay = Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0)); save(); session = null; toast("Saved");
  };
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
      const obj = JSON.parse(await f.text());
      if (!Store.validBackup(obj)) throw new Error("bad");
      confirmBox("Replace your current progress with this backup?", "Import", () => {
        state = { ...Store.load(), ...obj }; save(); session = null; toast("Backup imported"); renderSettings();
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
  if (state.dataVersion && state.dataVersion !== DATA.version) toast("The word list has been updated.");
  state.dataVersion = DATA.version; save();
  route();
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
start();
