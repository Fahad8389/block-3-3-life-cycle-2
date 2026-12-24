/* Account button, sign-in dialog and the leaderboard. Optional: with no cloud set up the buttons disappear
   and the leaderboard says it opens soon. All names are written with textContent, never as HTML. */
(function () {
"use strict";
const Cloud = window.Cloud;
const $ = (s, r) => (r || document).querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4" fill="#ffd27f"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="#4beab0"/></g></svg>';

/* ---------------- account buttons ---------------- */
const buttons = Array.from(document.querySelectorAll("[data-acct]"));
function paintButtons() {
  const a = Cloud.account(), st = Cloud.status();
  buttons.forEach(b => {
    b.hidden = !Cloud.enabled;
    b.textContent = "";
    if (a) {
      const av = el("span", "av", a.name.trim().charAt(0).toUpperCase() || "?");
      b.append(av, el("span", "lbl", a.name));
      b.title = st === "saving" ? "Saving your answers" : st === "offline" ? "Offline, will save when you are back" : "Your progress is saved";
      b.classList.toggle("off", st === "offline");
    } else {
      b.insertAdjacentHTML("afterbegin", PERSON);
      b.append(el("span", "lbl", "Save progress"));
      b.title = "Optional: save your progress with a name and an ID";
      b.classList.remove("off");
    }
  });
}

/* ---------------- dialog ---------------- */
const dlg = el("dialog", "acct-dlg"); dlg.id = "acctDlg"; dlg.setAttribute("aria-labelledby", "acctTitle");
document.body.appendChild(dlg);
dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });

function field(label, id, attrs) {
  const w = el("label", "fld"); w.htmlFor = id;
  w.append(el("span", null, label));
  const i = el("input"); i.id = id; Object.assign(i, attrs || {}); i.autocomplete = "off"; i.spellcheck = false;
  w.append(i); return w;
}
function toggle(id, text, checked) {
  const l = el("label", "toggle");
  const c = el("input"); c.type = "checkbox"; c.id = id; c.checked = checked;
  l.append(c, document.createTextNode(" " + text)); return l;
}
function head(title, sub) {
  const h = el("div", "dh");
  const t = el("div"); t.append(el("small", null, sub));
  const h2 = el("h2", null, title); h2.id = "acctTitle"; t.append(h2);
  const x = el("button", "x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", () => dlg.close());
  h.append(t, x); return h;
}

function openDialog() {
  if (!Cloud.enabled) return;
  dlg.textContent = "";
  const a = Cloud.account();
  const body = el("div", "dbody");
  if (!a) {
    dlg.append(head("Save your progress", "Optional, you can skip it"));
    body.append(el("p", "lead2", "Pick a name and an ID, a short code only you know. Use the same two on any phone or laptop and your answers come back. No email, no real name."));
    const form = el("form"); form.noValidate = true;
    const n = field("Name", "acctName", { maxLength: 24, placeholder: "How you want to be called" });
    const c = field("ID", "acctCode", { maxLength: 40, placeholder: "A short code you will remember" });
    const err = el("p", "err"); err.setAttribute("role", "alert");
    const row = el("div", "foot");
    const go = el("button", "btn dark", "Save my progress"); go.type = "submit";
    const no = el("button", "btn", "Not now"); no.type = "button"; no.addEventListener("click", () => dlg.close());
    row.append(go, no);
    form.append(n, c, toggle("acctShow", "Show me on the leaderboard", true), err, row);
    form.addEventListener("submit", async e => {
      e.preventDefault(); err.textContent = "";
      const name = $("#acctName", form).value, code = $("#acctCode", form).value;
      if (!name.trim() || !code.trim()) { err.textContent = "Type a name and an ID."; return; }
      go.disabled = true; go.textContent = "Saving...";
      try { await Cloud.signIn(name, code, $("#acctShow", form).checked); dlg.close(); }
      catch (ex) { err.textContent = ex.message || "Could not connect, try again."; go.disabled = false; go.textContent = "Save my progress"; }
    });
    body.append(form);
    body.append(el("p", "small", "Anyone who knows your name and ID can open your progress, so keep the ID to yourself."));
  } else {
    dlg.append(head("Hi, " + a.name, "Your progress is saved"));
    const tally = el("div", "tally"); tally.append(el("span", null, a.score + " questions right")); body.append(tally);
    const show = toggle("acctShow2", "Show me on the leaderboard", !!a.show);
    show.firstChild.addEventListener("change", async e => {
      const box = e.target, v = box.checked;
      try { await Cloud.setShow(v); } catch (ex) { box.checked = !v; }
    });
    const row = el("div", "foot");
    const out = el("button", "btn", "Sign out"); out.type = "button";
    out.addEventListener("click", () => { Cloud.signOut(); dlg.close(); });
    const close = el("button", "btn dark", "Close"); close.type = "button"; close.addEventListener("click", () => dlg.close());
    row.append(close, out);
    body.append(show, row, el("p", "small", "Signing out keeps what is on this device. Sign in again with the same name and ID to bring everything back."));
  }
  dlg.append(body);
  if (!dlg.open) dlg.showModal();
  const first = $("#acctName", dlg); if (first) first.focus();
}
document.addEventListener("click", e => { if (e.target.closest("[data-acct]")) openDialog(); });

/* ---------------- leaderboard ---------------- */
const sec = $("#board");
let range = "week", lastLoad = 0, loading = false, visible = false;
function renderBoard(d, failed) {
  const list = $("#boardList"), me = $("#boardMe"), join = $("#boardJoin");
  list.textContent = ""; me.textContent = "";
  if (failed) { list.append(el("p", "empty", "Could not load the leaderboard. Check your connection and tap Refresh.")); return; }
  const rows = d.rows || [];
  if (!rows.length) list.append(el("p", "empty", "Nobody on the board yet. Answer a question and be the first."));
  const top = rows.length ? Math.max.apply(null, rows.map(r => r.score)) : 1;
  const mine = Cloud.account();
  const ol = el("ol", "rows");
  rows.forEach(r => {
    const li = el("li", "row" + (mine && r.name.toLowerCase() === mine.name.toLowerCase() ? " me" : ""));
    li.append(el("span", "rk r" + Math.min(r.rank, 4), String(r.rank)), el("span", "nm", r.name));
    const sc = el("span", "sc"), bar = el("i"); bar.style.width = Math.max(6, Math.round(r.score / top * 100)) + "%";
    sc.append(bar, el("b", null, String(r.score)));
    li.append(sc);
    if (mine && r.name.toLowerCase() === mine.name.toLowerCase()) li.append(el("span", "you", "You"));
    ol.append(li);
  });
  if (rows.length) list.append(ol);
  if (mine && d.me) {
    const t = d.me.rank ? "You are #" + d.me.rank + " with " + d.me.score + " right " + (range === "week" ? "this week" : "so far") + ". Keep going."
      : d.me.shown === false ? "You have " + d.me.score + " right. You are hidden from the board, switch it on in your account."
      : "Answer a question and your name appears here.";
    me.append(el("p", "mine", t));
  }
  join.hidden = !!mine;
}
async function loadBoard(force) {
  if (!Cloud.enabled || loading) return;
  if (!force && Date.now() - lastLoad < 30000) return;
  loading = true; $("#boardRefresh").disabled = true;
  try { renderBoard(await Cloud.board(range), false); lastLoad = Date.now(); }
  catch (e) { renderBoard(null, true); }
  loading = false; $("#boardRefresh").disabled = false;
}
if (sec) {
  if (!Cloud.enabled) {
    $("#boardTabs").hidden = true; $("#boardJoin").hidden = true;
    $("#boardList").append(el("p", "empty", "The leaderboard opens soon."));
  } else {
    $("#boardList").append(el("p", "empty", "Loading..."));
    sec.querySelectorAll("[data-range]").forEach(b => b.addEventListener("click", () => {
      range = b.dataset.range;
      sec.querySelectorAll("[data-range]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
      loadBoard(true);
    }));
    $("#boardRefresh").addEventListener("click", () => loadBoard(true));
    $("#boardJoinBtn").addEventListener("click", openDialog);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) loadBoard(false); }, { rootMargin: "200px" }).observe(sec);
    } else { visible = true; loadBoard(false); }
    setInterval(() => { if (visible && document.visibilityState === "visible") loadBoard(true); }, 30000);
  }
}

/* ---------------- stay in sync ---------------- */
let boardTimer = null;
Cloud.onChange(type => {
  paintButtons();
  if (type === "account" || type === "data") {
    clearTimeout(boardTimer);
    boardTimer = setTimeout(() => { if (visible) loadBoard(true); }, 1500);
  }
});
paintButtons();
})();
