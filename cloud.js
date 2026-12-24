/* Cloud: the optional account (name + ID), answer sync and the leaderboard.
   No account is ever required. With nothing in config.js every method here does nothing.
   Talks to the functions in supabase/setup.sql over plain fetch, no library. */
(function () {
"use strict";
const cfg = window.B33_CLOUD || {};
const enabled = !!(cfg.url && cfg.key);
const base = (cfg.url || "").replace(/\/+$/, "");
const AK = "b33.account", RK = "b33.cloud.ans";

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

let acct = ls.get(AK);             // {name, code, show, score} or null
let remote = ls.get(RK) || {};     // question id -> the pick saved in the cloud
let pending = {};                  // answers waiting to be sent
let timer = null, retry = null;
let status = acct ? "saved" : "off";   // off | saved | saving | offline
const subs = [];
const emit = type => subs.forEach(f => { try { f(type); } catch (e) {} });

async function rpc(fn, args, keepalive) {
  const r = await fetch(base + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    keepalive: !!keepalive
  });
  let body = null;
  try { body = await r.json(); } catch (e) {}
  if (!r.ok) {
    const err = new Error((body && body.message) || "Something went wrong, try again");
    err.status = r.status;
    throw err;
  }
  return body;
}
const auth = () => ({ p_name: acct.name, p_code: acct.code });
const persist = () => { ls.set(AK, acct); ls.set(RK, remote); };

function setStatus(s) { if (status !== s) { status = s; emit("status"); } }

/* ---- sending answers ---- */
function record(q, pick, ok) {
  if (!enabled || !acct) return;
  pending[q] = { q, pick, ok: !!ok };
  remote[q] = pick;
  persist();
  clearTimeout(timer);
  timer = setTimeout(() => flush(false), 700);
}
async function flush(keepalive) {
  if (!enabled || !acct) return;
  const sent = Object.assign({}, pending);
  const rows = Object.values(sent);
  if (!rows.length) return;
  setStatus("saving");
  try {
    const score = await rpc("b33_save", Object.assign(auth(), { p_rows: rows }), keepalive);
    Object.keys(sent).forEach(q => { if (pending[q] === sent[q]) delete pending[q]; });
    acct.score = score; persist();
    clearTimeout(retry);
    setStatus("saved"); emit("account");
  } catch (e) {
    setStatus("offline");
    clearTimeout(retry);
    retry = setTimeout(() => flush(false), 8000);
  }
}

/* ---- pulling what is saved ---- */
async function pull() {
  const d = await rpc("b33_load", auth());
  const next = {};
  (d.rows || []).forEach(x => { if (x.pick) next[x.q] = x.pick; });
  Object.keys(pending).forEach(q => { next[q] = pending[q].pick; });
  const changed = JSON.stringify(next) !== JSON.stringify(remote);
  remote = next;
  acct.name = d.name; acct.show = d.show; acct.score = d.score;
  persist();
  return changed;
}
async function refresh() {
  if (!enabled || !acct) return;
  try { const changed = await pull(); setStatus("saved"); emit("account"); if (changed) emit("data"); }
  catch (e) { if (e.status === undefined) setStatus("offline"); }
}

/* ---- account ---- */
async function signIn(name, code, show) {
  const r = await rpc("b33_signin", { p_name: name, p_code: code, p_show: !!show });
  acct = { name: r.name, code: String(code).trim(), show: r.show, score: r.score };
  remote = {}; pending = {};
  persist();
  const local = typeof api.collect === "function" ? api.collect() : [];
  if (local.length) await rpc("b33_save", Object.assign(auth(), { p_rows: local }));
  await pull();
  setStatus("saved");
  emit("account"); emit("data");
  return { created: !!r.created };
}
function signOut() {
  acct = null; remote = {}; pending = {};
  ls.del(AK); ls.del(RK);
  clearTimeout(timer); clearTimeout(retry);
  setStatus("off");
  emit("account"); emit("data");
}
async function setShow(v) {
  if (!acct) return;
  await rpc("b33_set_show", Object.assign(auth(), { p_show: !!v }));
  acct.show = !!v; persist(); emit("account");
}
function board(range) {
  return rpc("b33_board", { p_range: range === "week" ? "week" : "all", p_name: acct ? acct.name : null, p_code: acct ? acct.code : null });
}

const api = {
  enabled,
  collect: null,                       // set by practice.js: returns every local answer as [{q,pick,ok}]
  account: () => acct ? { name: acct.name, show: acct.show, score: acct.score } : null,
  status: () => status,
  remoteAns: () => remote,
  record, signIn, signOut, setShow, board, refresh,
  onChange: fn => subs.push(fn)
};
window.Cloud = api;

if (enabled) {
  window.addEventListener("online", () => flush(false));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(true); });
  window.addEventListener("pagehide", () => flush(true));
  if (acct) refresh();
}
})();
