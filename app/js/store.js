/* Where changes are kept.

   GitHub (the usual case): the family record is two files in the repository, data/changes.json
   (what the family has added to data.js, one entry per person) and data/history.json (one line
   per save). Anyone can read them. A family member who is a collaborator on the repository signs
   in with a GitHub token, and each save becomes one commit made in their name.

   This browser only: with no repository set in config.js, changes stay in this browser and can
   be exported as a file.

   claude.ai: opened as a claude.ai artifact, the page uses that artifact's shared record. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG;
const LOCAL_KEY = "maroju-tree/v2/local-edits", TOKEN_KEY = "maroju-tree/v2/github-token";
const G = C.github && C.github.owner && C.github.repo ? Object.assign({ branch: "main", root: "app/", changes: "data/changes.json", history: "data/history.json", photos: "photos/", keepHistory: 400 }, C.github) : null;
const S = FT.store = {
  mode: "starting",        // starting, connecting, shared, local, readonly
  backend: "local",        // github, claude, local
  overrides: new Map(),    // person id -> saved record
  history: [],             // newest first
  me: null, isAdmin: false, canWrite: false, canUpload: false,
  gh: null,                // the signed-in GitHub account: { login, name }
  db: null, user: null, assets: null, downloads: null,
  notice: "",
  names: new Map()
};
const subs = new Set();
S.on = fn => subs.add(fn);
const emit = what => subs.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } });
S.inClaude = !!(window.claude && typeof window.claude.use === "function");
S.backend = S.inClaude ? "claude" : G ? "github" : "local";
S.repo = G;

S.init = async () => {
  if (S.backend === "github") return initGitHub();
  if (S.backend === "claude") return initClaude();
  loadLocal(); S.mode = "local"; S.canWrite = true; S.isAdmin = true; emit("ready");
};

/* ═══════════════════════ GitHub: the repository is the record ═══════════════════════ */
const API = "https://api.github.com";
let token = null, headSha = null, pollTimer = 0, batch = null;
const enc = p => String(p).split("/").map(encodeURIComponent).join("/");
const repoUrl = () => `${API}/repos/${enc(G.owner)}/${enc(G.repo)}`;
const rawUrl = (path, ref) => `https://raw.githubusercontent.com/${enc(G.owner)}/${enc(G.repo)}/${enc(ref || G.branch)}/${enc(path)}`;
const fail = (msg, extra) => Object.assign(new Error(msg), extra);
async function call(url, opts = {}) {
  const headers = { Accept: opts.accept || "application/vnd.github+json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (opts.body) headers["Content-Type"] = "application/json";
  let res;
  try { res = await fetch(url.startsWith("http") ? url : `${repoUrl()}/${url}`, { method: opts.method || "GET", headers, cache: "no-store", body: opts.body ? JSON.stringify(opts.body) : undefined }); }
  catch (e) { throw fail("offline", { code: "unavailable" }); }
  if (!res.ok) {
    let msg = ""; try { msg = (await res.json()).message || ""; } catch (e) { /* not json */ }
    const code = res.status === 401 ? "unauthenticated" : res.status === 403 && /rate limit/i.test(msg) ? "rate_limited"
      : res.status === 403 || res.status === 404 ? "permission_denied" : res.status === 409 || res.status === 422 ? "conflict" : "github";
    throw fail(msg || "GitHub answered " + res.status, { status: res.status, code });
  }
  return res;
}
const api = async (url, opts) => { const res = await call(url, opts); return res.status === 204 ? null : opts && opts.raw ? res.text() : res.json(); };

/* reading: signed in, straight from the repository (fresh); otherwise from GitHub's file server,
   which may lag a few minutes; failing both, the copy that was deployed with the page */
async function readFile(path, ref) {
  if (token) return api(`contents/${enc(G.root + path)}?ref=${encodeURIComponent(ref || G.branch)}`, { accept: "application/vnd.github.raw+json", raw: true });
  let res;
  try { res = await fetch(rawUrl(G.root + path, ref), { cache: "no-store" }); } catch (e) { throw fail("offline", { code: "unavailable" }); }
  if (!res.ok) throw fail("GitHub answered " + res.status, { status: res.status, code: res.status === 404 ? "not_setup" : "github" });
  return res.text();
}
async function readBundled(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw fail("no copy with the page", { code: "not_setup" });
  return res.text();
}
const parseChanges = text => { const o = JSON.parse(text || "{}"); return new Map(Object.entries((o && o.people) || {})); };
const parseHistory = text => { const o = JSON.parse(text || "[]"); return Array.isArray(o) ? o : (o && o.entries) || []; };
const learnNames = list => { for (const e of list) if (e && e.by && e.byName) S.names.set(e.by, e.byName); };

async function initGitHub() {
  S.mode = "connecting"; emit("mode");
  token = U.load(TOKEN_KEY, null);
  if (token) await checkToken().catch(e => { if (e.code === "unauthenticated" || e.code === "permission_denied") forget("GitHub no longer accepts the token saved on this device. Sign in again to save changes."); });
  await loadRecord(true);
  startPolling();
}
async function loadRecord(first) {
  let changes, hist, bundled = false;
  try {
    const [c, h] = await Promise.all([readFile(G.changes), readFile(G.history).catch(e => e.status === 404 || e.code === "not_setup" ? "[]" : Promise.reject(e))]);
    changes = parseChanges(c); hist = parseHistory(h);
  } catch (e) {
    if (e.code === "unauthenticated" && token) { forget("GitHub no longer accepts the saved token. Sign in again to save changes."); return loadRecord(first); }
    try { changes = parseChanges(await readBundled(G.changes)); hist = parseHistory(await readBundled(G.history).catch(() => "[]")); bundled = true; }
    catch (e2) { changes = changes || new Map(); hist = hist || []; bundled = true; }
    S.notice = e.code === "rate_limited" ? "GitHub is limiting requests from this connection for a while, so this is the copy saved with the page."
      : e.code === "not_setup" ? "" : "GitHub could not be reached, so this is the copy saved with the page.";
    emit("notice");
  }
  if (!bundled && S.notice) { S.notice = ""; emit("notice"); }
  learnNames(hist);
  S.overrides = changes; S.history = hist;
  if (first) { S.mode = "shared"; emit("ready"); } else { emit("data"); emit("history"); }
}
/* someone else may be saving too: look for a newer commit now and then, while the page is in view */
let polling = false, listening = false;
async function poll() {
  if (polling || !token || document.visibilityState !== "visible") return;
  polling = true;
  try {
    const sha = (await api(`commits/${enc(G.branch)}`, { accept: "application/vnd.github.sha", raw: true })).trim();
    if (headSha && sha !== headSha) await loadRecord(false);
    headSha = sha;
  } catch (e) { /* try again next time */ }
  polling = false;
}
function startPolling() {
  clearInterval(pollTimer);
  if (!token) return;
  if (!listening) { listening = true; document.addEventListener("visibilitychange", poll); }
  poll();
  pollTimer = setInterval(poll, 60000);
}

/* signing in: a token from github.com/settings/tokens, kept on this device only */
async function checkToken() {
  const res = await call(`${API}/user`);
  const me = await res.json();
  const scopes = res.headers.get("X-OAuth-Scopes");
  const repo = await api(repoUrl());
  const perm = repo.permissions || {};
  const scoped = scopes === null || /\b(public_repo|repo)\b/.test(scopes) && !(repo.private && !/\brepo\b/.test(scopes));
  S.gh = { login: me.login, name: me.name || "" };
  S.me = me.login; S.names.set(me.login, me.name || me.login);
  S.isAdmin = !!perm.admin; S.canWrite = !!(perm.push && scoped); S.canUpload = S.canWrite;
  S.tokenNote = scoped ? "" : "This token can read the record but not save to it. Make a new one with the public_repo box ticked.";
  emit("mode");
}
S.signIn = async (value, remember = true) => {
  const t = String(value || "").trim();
  if (!/^(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})$/.test(t)) throw fail("bad token", { code: "bad_token" });
  const before = token; token = t;
  try { await checkToken(); }
  catch (e) { token = before; throw e; }
  if (remember) U.store(TOKEN_KEY, t);
  await loadRecord(false);
  startPolling();
  return S.gh;
};
function forget(note) {
  token = null; try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* private mode */ }
  S.gh = null; S.me = null; S.isAdmin = false; S.canWrite = false; S.canUpload = false; S.tokenNote = "";
  clearInterval(pollTimer);
  if (note) { S.notice = note; emit("notice"); }
  emit("mode");
}
S.signOut = () => forget();
S.signedIn = () => !!S.gh;
S.tokenUrl = () => G ? `https://github.com/settings/tokens/new?scopes=${G.private ? "repo" : "public_repo"}&description=${encodeURIComponent(U.anyT(C.family.title) + " on " + (location.host || "this computer"))}` : "";
S.repoUrl = () => G ? `https://github.com/${enc(G.owner)}/${enc(G.repo)}` : "";

/* one change to the family, one commit: the people it touches, its lines in the history, any photo */
const changesText = people => JSON.stringify({
  about: "What the family has added to data.js, one entry per person, keyed by the id used in data.js. The page writes this file when someone saves; it can also be edited here. A field set to null clears what data.js says.",
  people: Object.fromEntries([...people.entries()].sort((a, b) => a[0].localeCompare(b[0])))
}, null, 2) + "\n";
const historyText = list => "[\n" + list.map(e => JSON.stringify(e)).join(",\n") + "\n]\n";
async function commit(puts, logs, blobs, message) {
  if (!token) throw fail("not signed in", { code: "not_signed_in" });
  const extra = [];
  for (const b of blobs) {
    const r = await api("git/blobs", { method: "POST", body: { content: b.base64, encoding: "base64" } });
    extra.push({ path: G.root + b.path, mode: "100644", type: "blob", sha: r.sha });
  }
  const stamp = S.gh && S.gh.name ? { byName: S.gh.name } : {};
  for (let attempt = 0; attempt < 5; attempt++) {
    const parent = (await api(`git/ref/heads/${enc(G.branch)}`)).object.sha;
    const base = await api(`git/commits/${parent}`);
    let people = null, hist = null;
    if (puts.length) {
      let text;
      try { text = await readFile(G.changes, parent); }
      catch (e) { throw e.status === 404 ? fail("no record", { code: "not_setup" }) : e; }
      people = parseChanges(text);
      /* someone saved one of these people after this page read them: show theirs, save nothing */
      const clash = puts.find(([id]) => { const mine = S.overrides.get(id), theirs = people.get(id); return (theirs && theirs.updatedAt) !== (mine && mine.updatedAt); });
      if (clash) { S.overrides = people; emit("data"); throw fail("changed meanwhile", { code: "conflict" }); }
      for (const [id, doc] of puts) people.set(id, doc);
    }
    if (logs.length) {
      const text = await readFile(G.history, parent).catch(e => e.status === 404 ? "[]" : Promise.reject(e));
      hist = logs.map(e => Object.assign({}, e, stamp)).reverse().concat(parseHistory(text)).slice(0, G.keepHistory);
    }
    const tree = extra.slice();
    if (people) tree.push({ path: G.root + G.changes, mode: "100644", type: "blob", content: changesText(people) });
    if (hist) tree.push({ path: G.root + G.history, mode: "100644", type: "blob", content: historyText(hist) });
    const t = await api("git/trees", { method: "POST", body: { base_tree: base.tree.sha, tree } });
    const c = await api("git/commits", { method: "POST", body: { message, tree: t.sha, parents: [parent] } });
    try { await api(`git/refs/heads/${enc(G.branch)}`, { method: "PATCH", body: { sha: c.sha, force: false } }); }
    catch (e) { if (e.code === "conflict") continue; throw e; }
    headSha = c.sha;
    if (people) { S.overrides = people; emit("data"); }
    if (hist) { learnNames(hist); S.history = hist; emit("history"); }
    return c.sha;
  }
  throw fail("busy", { code: "busy" });
}
const messageFor = (logs, fallback) => {
  const lines = logs.map(e => `${e.name || e.pid}: ${e.summary || "changed"}`);
  if (!lines.length) return fallback || "Update the family record";
  const head = lines[0].length > 68 ? lines[0].slice(0, 67) + "…" : lines[0];
  return lines.length > 1 || head !== lines[0] ? `${head}\n\n${lines.join("\n")}` : head;
};
/* everything saved inside fn goes out as one commit */
S.batch = async fn => {
  if (S.backend !== "github" || batch) return fn();
  batch = { puts: [], logs: [] };
  let b;
  try { await fn(); } finally { b = batch; batch = null; }
  if (b.puts.length || b.logs.length) await commit(b.puts, b.logs, [], messageFor(b.logs));
};

/* ═══════════════════════ claude.ai: the artifact's shared record ═══════════════════════ */
async function initClaude() {
  S.mode = "connecting"; emit("mode");
  const use = n => Promise.resolve().then(() => window.claude.use(n)).catch(() => null);
  const [user, db, downloads, assets] = await Promise.all([use("user"), use("db"), use("downloads"), use("assets")]);
  Object.assign(S, { user, db, downloads, assets, canUpload: !!assets });
  if (user) {
    try { S.isAdmin = !!(await user.canEdit()); } catch (e) { S.isAdmin = false; }
    try { const c = await user.can("data.write"); S.canWrite = c !== false; } catch (e) { S.canWrite = true; }
    try { S.me = await user.id(); } catch (e) { S.me = null; }
  } else S.canWrite = !!db;
  if (!db) { S.mode = "readonly"; S.canWrite = false; S.notice = "Sign in to claude.ai to add to the record."; emit("ready"); return; }
  let got = false;
  const timer = setTimeout(() => { if (!got) { S.notice = "The shared record is slow to arrive, so this is the page's own copy for now."; emit("notice"); } }, 10000);
  db.collection("people").onSnapshot(snap => {
    got = true; clearTimeout(timer);
    S.overrides = new Map(snap.docs.map(d => [d.id, d.data()]));
    if (S.mode !== "shared") { S.mode = "shared"; S.notice = ""; emit("mode"); }
    emit("data");
  }, err => {
    clearTimeout(timer);
    S.notice = err && err.code === "unavailable" ? "You are offline. Saved changes will reach everyone when the connection returns." : "The shared record is not available in this view.";
    if (S.mode === "connecting") { S.mode = "readonly"; S.canWrite = false; }
    emit("notice");
  });
  db.collection("history").orderBy("at", "desc").limit(800).onSnapshot(snap => {
    S.history = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    emit("history");
  }, () => {});
}

/* ── writing ───────────────────────────────────────────────────────────── */
S.ready = () => S.mode === "shared" || S.mode === "local";
S.editable = () => S.ready() && S.canWrite;
S.newId = () => (S.backend === "claude" && S.db) ? S.db.collection("people").doc().id : U.uid();
S.put = async (id, doc) => {
  if (S.backend === "github") { if (batch) { batch.puts.push([id, doc]); return; } await commit([[id, doc]], [], [], messageFor([], `Update ${id}`)); return; }
  if (S.mode === "local") { local.people[id] = doc; persist(); S.overrides.set(id, doc); emit("data"); return; }
  if (!S.db || S.mode !== "shared") throw fail("not connected", { code: "not_ready" });
  await S.db.doc("people/" + id).set(doc);
  S.canWrite = true;
};
S.log = async entry => {
  if (S.backend === "github") { if (batch) { batch.logs.push(entry); return; } await commit([], [entry], [], messageFor([entry])); return; }
  if (S.mode === "local") { local.history.unshift(Object.assign({ id: U.uid() }, entry)); local.history = local.history.slice(0, 800); persist(); S.history = local.history.slice(); emit("history"); return; }
  try { await S.db.collection("history").add(entry); } catch (e) { console.warn("The change was saved but not logged", e); }
};
S.why = ex => {
  const code = ex && ex.code, gh = S.backend === "github";
  if (code === "not_signed_in") return "Sign in first: open Settings, then The record.";
  if (code === "unauthenticated" && gh) { forget(); return "GitHub no longer accepts your token. Sign in again from Settings."; }
  if (code === "conflict") return "Someone else saved this person a moment ago, so this was not saved. Their change is showing now; add yours again.";
  if (code === "busy") return "Others were saving at the same moment. Try again.";
  if (code === "rate_limited") return "GitHub is limiting requests for a few minutes. Try again shortly.";
  if (code === "not_setup") return `The family record is not on GitHub yet: ${G ? G.root + G.changes : "the data file"} is missing from the ${G ? G.branch : "main"} branch.`;
  if (code === "too_large") return ex.message;
  if (code === "invalid_argument" || code === "permission_denied" || code === "unauthenticated") {
    S.canWrite = false; emit("mode");
    return gh ? "Your GitHub account can read this record but not save to it. Ask the owner to add you as a collaborator on the repository."
      : "Your access to this page lets you read but not change it. Ask the person who shared it for Contributor or Editor access.";
  }
  if (code === "not_ready") return "The record is still loading. Try again in a moment.";
  return "That did not save. Check the connection and try again.";
};
S.signInError = ex => {
  const code = ex && ex.code;
  if (code === "bad_token") return "That does not look like a GitHub token. A token starts with ghp_ or github_pat_.";
  if (code === "unauthenticated") return "GitHub did not accept that token. It may have expired or been mistyped.";
  if (code === "permission_denied") return "That token cannot see this repository.";
  if (code === "rate_limited") return "GitHub is limiting requests for a few minutes. Try again shortly.";
  if (code === "unavailable") return "GitHub could not be reached. Check the connection.";
  return "Signing in did not work. Try again.";
};

/* ── who did what: ids are stored, names are looked up ─────────────────── */
S.nameOf = id => id === "local" ? "You" : (S.names.get(id) || (S.backend === "github" ? (id || "") : ""));
S.resolve = async ids => {
  const want = [...new Set(ids.filter(id => id && id !== "local" && !S.names.has(id)))];
  if (!want.length || !S.user || typeof S.user.profiles !== "function") return false;
  try {
    const ps = await S.user.profiles(want);
    want.forEach(id => S.names.set(id, (ps && ps[id] && ps[id].name) || ""));
    return true;
  } catch (e) { return false; }
};

/* ── this browser only ─────────────────────────────────────────────────── */
let local = { people: {}, history: [] };
function loadLocal() {
  const got = U.load(LOCAL_KEY, null);
  if (got && typeof got === "object") local = { people: got.people || {}, history: got.history || [] };
  S.overrides = new Map(Object.entries(local.people));
  S.history = local.history.slice();
  S.me = "local";
}
function persist() {
  if (!U.store(LOCAL_KEY, local)) { S.notice = "This browser would not keep the change. Export your edits to keep them."; emit("notice"); }
}
/* every person as one file, to keep, share, or fold into data.js */
S.exportJSON = model => JSON.stringify({
  exported: new Date().toISOString(),
  note: "Every person in the tree, with all changes applied. Ids match data.js.",
  people: [...model.people.values()].map(p => Object.assign({ id: p.id }, FT.model.editable(p)))
}, null, 1);
S.importJSON = async (text, model) => {
  const obj = JSON.parse(text);
  const list = Array.isArray(obj) ? obj : obj.people;
  if (!Array.isArray(list)) throw new Error("This file has no list of people.");
  let n = 0;
  await S.batch(async () => {
    for (const rec of list) {
      if (!rec || !rec.id) continue;
      const doc = Object.assign({ v: 2 }, FT.model.diff(rec.id, rec), { updatedAt: new Date().toISOString(), updatedBy: S.me });
      if (Object.keys(doc).length <= 3) continue;
      await S.put(rec.id, doc); n++;
    }
    if (n && S.backend === "github") await S.log({ pid: "", at: new Date().toISOString(), by: S.me, action: "import", summary: `brought in changes for ${U.plural(n, "person", "people")}`, name: "The record" });
  });
  return n;
};

/* ── photos and files ──────────────────────────────────────────────────── */
S.photoUrl = v => {
  if (!v) return "";
  if (/^(https:|data:image\/|blob:|\/_blob\/)/.test(v)) return v;
  if (G && v.startsWith(G.photos)) return rawUrl(G.root + v);
  return "/_blob/" + encodeURIComponent(v);
};
const toBase64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
S.upload = async blob => {
  if (S.backend === "github") {
    if (!S.canWrite) throw fail("not signed in", { code: "not_signed_in" });
    if (blob.size > 4e6) throw fail("That photo is too large even after shrinking. Try a smaller one.", { code: "too_large" });
    const path = `${G.photos}${U.uid()}.jpg`;
    await commit([], [], [{ path, base64: await toBase64(blob) }], "Add a photograph");
    return { id: path, url: S.photoUrl(path) };
  }
  if (!S.assets) throw new Error("Photos can be added once you are signed in.");
  return S.assets.upload(blob);
};
S.canSave = () => !!S.downloads || !S.inClaude;
S.saveFile = async (filename, data, mime) => {
  if (S.downloads) {
    try { await S.downloads.save({ filename, data }); return "saved"; }
    catch (e) { if (e && e.code === "declined") return "declined"; throw e; }
  }
  if (S.inClaude) throw fail("Downloads are not available in this view.", { code: "unavailable" });
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = U.h("a", { href: url, download: filename, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "saved";
};
})();
