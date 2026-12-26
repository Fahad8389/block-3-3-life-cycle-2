/* Cloud: the optional account (name + ID), answer sync and the leaderboard.
   No account is ever required. With nothing in config.js every method here does nothing.
   Talks to the functions in supabase/setup.sql over plain fetch, no library. */
(function () {
"use strict";
const cfg = window.B33_CLOUD || {};
const enabled = !!(cfg.url && cfg.key);
const base = (cfg.url || "").replace(/\/+$/, "");
const AK = "b33.account", RK = "b33.cloud.ans", TK = "b33.cloud.att", QK = "b33.cloud.attq";

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

let acct = ls.get(AK);             // {name, code, show, score} or null
let remote = ls.get(RK) || {};     // question id -> the pick saved in the cloud
let remoteAtt = ls.get(TK) || []; // finished runs saved in the cloud: [{s,t,r,g,n}]
let attQ = ls.get(QK) || [];       // finished runs waiting to be sent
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
const persist = () => { ls.set(AK, acct); ls.set(RK, remote); ls.set(TK, remoteAtt); ls.set(QK, attQ); };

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
/* a finished run of a lecture: kept as history, never overwritten by a retake */
function attempt(row) {
  if (!enabled || !acct) return;
  attQ.push(row);
  persist();
  clearTimeout(timer);
  timer = setTimeout(() => flush(false), 700);
}
async function flush(keepalive) {
  if (!enabled || !acct) return;
  const sent = Object.assign({}, pending);
  const rows = Object.values(sent);
  const runs = attQ.slice();
  if (!rows.length && !runs.length) return;
  setStatus("saving");
  try {
    if (rows.length) {
      const score = await rpc("b33_save", Object.assign(auth(), { p_rows: rows }), keepalive);
      Object.keys(sent).forEach(q => { if (pending[q] === sent[q]) delete pending[q]; });
      acct.score = score;
    }
    if (runs.length) {
      await rpc("b33_attempts_save", Object.assign(auth(), { p_rows: runs }), keepalive);
      attQ = attQ.filter(x => !runs.includes(x));
      runs.forEach(x => { if (!remoteAtt.some(y => y.s === x.s && y.t === x.t)) remoteAtt.push(x); });
    }
    persist();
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
  const att = (d.attempts || []).slice();
  attQ.forEach(x => { if (!att.some(y => y.s === x.s && y.t === x.t)) att.push(x); });
  const changed = JSON.stringify(next) !== JSON.stringify(remote) || JSON.stringify(att) !== JSON.stringify(remoteAtt);
  remote = next; remoteAtt = att;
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
  remote = {}; remoteAtt = []; attQ = []; pending = {};
  persist();
  const local = typeof api.collect === "function" ? api.collect() : [];
  if (local.length) await rpc("b33_save", Object.assign(auth(), { p_rows: local }));
  const runs = typeof api.collectAttempts === "function" ? api.collectAttempts() : [];
  if (runs.length) await rpc("b33_attempts_save", Object.assign(auth(), { p_rows: runs }));
  await pull();
  setStatus("saved");
  emit("account"); emit("data");
  return { created: !!r.created };
}
function signOut() {
  acct = null; remote = {}; remoteAtt = []; attQ = []; pending = {};
  ls.del(AK); ls.del(RK); ls.del(TK); ls.del(QK);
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
  collectAttempts: null,               // set by practice.js: returns every local finished run as [{s,t,r,g,n}]
  account: () => acct ? { name: acct.name, show: acct.show, score: acct.score } : null,
  status: () => status,
  remoteAns: () => remote,
  remoteAttempts: () => remoteAtt,
  record, attempt, signIn, signOut, setShow, board, refresh,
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
