/* Where changes are kept.

   Firebase (the usual case): the family record lives in Cloud Firestore — `people` (what the
   family has added to data.js, one document per person), `history` (one document per save),
   `photos` (portrait images shrunk to fit neatly inside Firestore on the free plan), and
   `editors` (the email addresses allowed to edit). Everyone with the link can read the tree
   and receives live updates; approved family members sign in with Google or an emailed link.

   This browser only: with no Firebase config in config.js, changes stay in this browser and
   can be exported as a file.

   claude.ai: opened as a claude.ai artifact, the page uses that artifact's shared record. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG;
const LOCAL_KEY = "maroju-tree/v2/local-edits", EMAIL_KEY = "maroju-tree/v2/email-for-signin";
const BLANK_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const FB = C.firebase && C.firebase.projectId && C.firebase.apiKey ? C.firebase : null;

const S = FT.store = {
  mode: "starting",        // starting, connecting, shared, local, readonly
  backend: "local",        // firebase, claude, local
  overrides: new Map(),    // person id -> saved record
  history: [],             // newest first
  editors: [],             // admin view of approved editor emails
  requests: [],            // admin view of people asking to edit
  invite: null,            // admin view of the invite link {code, active}
  myRequest: null,         // a reader's own pending request
  me: null, isAdmin: false, canWrite: false, canUpload: false,
  account: null,           // signed-in Firebase user: { uid, email, name, photoURL, emailVerified }
  awaitingLinkEmail: false,
  ownerEmail: FB && FB.ownerEmail ? String(FB.ownerEmail).toLowerCase() : "",
  db: null, user: null, assets: null, downloads: null,
  notice: "",
  names: new Map([["ssmaroju", "ssmaroju"]])
};
const subs = new Set();
S.on = fn => subs.add(fn);
const emit = what => subs.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } });
S.inClaude = !!(window.claude && typeof window.claude.use === "function");
S.backend = S.inClaude ? "claude" : FB ? "firebase" : "local";

const fail = (msg, extra) => Object.assign(new Error(msg), extra);
const sanitize = o => JSON.parse(JSON.stringify(o));
const learnNames = list => {
  for (const e of list) {
    if (!e) continue;
    if (e.by && e.byName) S.names.set(e.by, e.byName);
    if (e.updatedBy && e.updatedByName) S.names.set(e.updatedBy, e.updatedByName);
  }
};

S.init = async () => {
  if (S.backend === "firebase") return initFirebase();
  if (S.backend === "claude") return initClaude();
  loadLocal(); S.mode = "local"; S.canWrite = true; S.isAdmin = true; emit("ready");
};

/* ═══════════════════════ Firebase: Auth + Cloud Firestore ═══════════════════════ */
let fbApp = null, fbAuth = null, fbDb = null, authMod = null, fsMod = null;
let editorUnsub = null, editorsListUnsub = null, activeBatch = null, pendingLinkHref = null;
let requestsUnsub = null, myRequestUnsub = null, inviteUnsub = null, joinTried = false;
const JOIN_KEY = "maroju-tree/join";

/* an invite link carries ?join=CODE; keep the code until the visitor signs in
   (localStorage, because an emailed sign-in link opens in a new tab) */
(function keepJoinCode() {
  try {
    const u = new URL(window.location.href), code = u.searchParams.get("join");
    if (!code) return;
    if (/^[A-Za-z0-9_-]{16,64}$/.test(code)) U.store(JOIN_KEY, code);
    u.searchParams.delete("join");
    window.history.replaceState(null, "", u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "") + u.hash);
  } catch (e) { /* ignore */ }
})();
S.hasJoinCode = () => !!U.load(JOIN_KEY, "");
const photoCache = new Map(), photoPending = new Set();

function cleanLinkUrl() {
  try {
    const u = new URL(window.location.href);
    ["apiKey", "oobCode", "mode", "lang", "continueUrl"].forEach(k => u.searchParams.delete(k));
    const next = u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "") + u.hash;
    window.history.replaceState(null, "", next);
  } catch (e) { /* keep working even if history is restricted */ }
}

async function initFirebase() {
  S.mode = "connecting"; emit("mode");
  const ver = FB.sdkVersion || "11.0.0";
  const base = `https://www.gstatic.com/firebasejs/${ver}`;
  let appMod;
  try {
    [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`)
    ]);
  } catch (e) {
    console.error(e);
    S.mode = "readonly"; S.canWrite = false;
    S.notice = "Could not load Firebase. Check your internet connection and reload.";
    emit("ready"); return;
  }

  fbApp = appMod.initializeApp({
    apiKey: FB.apiKey,
    authDomain: FB.authDomain,
    projectId: FB.projectId,
    storageBucket: FB.storageBucket,
    messagingSenderId: FB.messagingSenderId,
    appId: FB.appId
  });
  fbAuth = authMod.getAuth(fbApp);
  fbDb = fsMod.getFirestore(fbApp);

  authMod.onAuthStateChanged(fbAuth, onFirebaseUser);
  if (typeof authMod.getRedirectResult === "function") {
    authMod.getRedirectResult(fbAuth).then(res => {
      if (res && res.user) emit("signed_in");
    }).catch(e => { console.warn("Redirect sign-in check:", e); });
  }

  if (authMod.isSignInWithEmailLink(fbAuth, window.location.href)) {
    pendingLinkHref = window.location.href;
    const savedEmail = U.load(EMAIL_KEY, "");
    if (savedEmail) {
      try {
        await authMod.signInWithEmailLink(fbAuth, savedEmail, pendingLinkHref);
        try { localStorage.removeItem(EMAIL_KEY); } catch (e) { /* private mode */ }
        pendingLinkHref = null; S.awaitingLinkEmail = false;
        cleanLinkUrl();
        emit("signed_in");
      } catch (e) {
        const code = e && e.code;
        if (code === "auth/invalid-action-code" || code === "auth/expired-action-code") {
          pendingLinkHref = null; S.awaitingLinkEmail = false; cleanLinkUrl();
          S.notice = "That sign-in link has expired or was already used. Request a fresh link under Settings → The record.";
          emit("notice");
        } else {
          S.awaitingLinkEmail = true;
        }
      }
    } else {
      S.awaitingLinkEmail = true;
    }
  }

  let got = false;
  const timer = setTimeout(() => {
    if (!got) { S.notice = "The shared record is slow to arrive, so this is the page's base copy for now."; emit("notice"); }
  }, 10000);

  fsMod.onSnapshot(fsMod.collection(fbDb, "people"), snap => {
    got = true; clearTimeout(timer);
    const docs = snap.docs.map(d => {
      const data = d.data();
      if (data && data.updatedBy && data.updatedByName) S.names.set(data.updatedBy, data.updatedByName);
      return [d.id, data];
    });
    S.overrides = new Map(docs);
    if (S.mode !== "shared") {
      S.mode = "shared";
      if (S.notice && S.notice.startsWith("The shared record")) S.notice = "";
      emit("ready");
      if (S.awaitingLinkEmail) emit("email_link");
    } else {
      emit("data");
    }
  }, err => {
    clearTimeout(timer);
    console.error(err);
    S.notice = err && err.code === "unavailable"
      ? "You are offline. Saved changes will reach everyone when the connection returns."
      : err && err.code === "permission-denied"
      ? "Sign in under Settings → The record to view the family tree."
      : "The shared record could not be reached right now.";
    if (S.mode === "connecting") { S.mode = "readonly"; S.canWrite = false; emit("ready"); }
    else emit("notice");
  });

  const histQuery = fsMod.query(fsMod.collection(fbDb, "history"), fsMod.orderBy("at", "desc"), fsMod.limit(800));
  fsMod.onSnapshot(histQuery, snap => {
    const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    learnNames(list);
    S.history = list;
    emit("history");
  }, err => { console.warn("Could not listen to history", err); });
}

function stopRoleListeners() {
  if (editorUnsub) { try { editorUnsub(); } catch (e) {} editorUnsub = null; }
  if (editorsListUnsub) { try { editorsListUnsub(); } catch (e) {} editorsListUnsub = null; }
  stopAdminExtras(); stopMyRequest();
}
function stopAdminExtras() {
  if (requestsUnsub) { try { requestsUnsub(); } catch (e) {} requestsUnsub = null; }
  if (inviteUnsub) { try { inviteUnsub(); } catch (e) {} inviteUnsub = null; }
  S.requests = []; S.invite = null;
}
function stopMyRequest() {
  if (myRequestUnsub) { try { myRequestUnsub(); } catch (e) {} myRequestUnsub = null; }
  S.myRequest = null;
}
/* the owner's view: people asking to edit, and the current invite link */
function startAdminExtras() {
  if (!fbDb) return;
  if (!requestsUnsub) requestsUnsub = fsMod.onSnapshot(fsMod.collection(fbDb, "requests"), snap => {
    S.requests = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    emit("requests");
  }, () => {});
  if (!inviteUnsub) inviteUnsub = fsMod.onSnapshot(fsMod.doc(fbDb, "meta", "invite"), snap => {
    S.invite = snap.exists() ? snap.data() : null;
    emit("requests");
  }, () => {});
}
/* a signed-in reader: has this person already asked? */
function startMyRequest(email) {
  if (myRequestUnsub || !fbDb) return;
  myRequestUnsub = fsMod.onSnapshot(fsMod.doc(fbDb, "requests", email), snap => {
    S.myRequest = snap.exists() ? snap.data() : null;
    emit("requests");
  }, () => {});
}
/* signed in through an invite link: add yourself to the editors list */
async function joinWithCode(email) {
  const code = U.load(JOIN_KEY, "");
  if (!code || joinTried) return;
  joinTried = true;
  try {
    const now = new Date().toISOString();
    await fsMod.setDoc(fsMod.doc(fbDb, "editors", email), { email, role: "editor", addedAt: now, addedBy: email, joinCode: code });
    try { localStorage.removeItem(JOIN_KEY); } catch (e) {}
    try { await fsMod.deleteDoc(fsMod.doc(fbDb, "requests", email)); } catch (e) {}
    S.notice = ""; emit("joined");
  } catch (e) {
    console.warn("Invite link", e);
    try { localStorage.removeItem(JOIN_KEY); } catch (ex) {}
    S.notice = "That invite link is no longer active. Use Ask to edit under Share, or ask whoever sent it for a new one.";
    emit("notice");
  }
}

function startEditorsList() {
  if (editorsListUnsub || !fbDb) return;
  editorsListUnsub = fsMod.onSnapshot(fsMod.collection(fbDb, "editors"), snap => {
    S.editors = snap.docs
      .map(d => Object.assign({ id: d.id }, d.data()))
      .sort((a, b) => String(a.email || a.id).localeCompare(String(b.email || b.id)));
    emit("editors");
  }, () => {});
}

function onFirebaseUser(user) {
  stopRoleListeners();
  if (!user || !user.email) {
    S.account = null; S.me = null; S.isAdmin = false; S.canWrite = false; S.canUpload = false; S.editors = []; joinTried = false;
    emit("mode");
    return;
  }
  const email = user.email.toLowerCase();
  const label = (user.displayName && user.displayName.trim()) || email.split("@")[0] || "Family member";
  const verified = !!user.emailVerified;
  S.account = { uid: user.uid, email, name: label, photoURL: user.photoURL || "", emailVerified: verified };
  S.me = user.uid;
  S.names.set(user.uid, label);

  const isOwner = verified && !!S.ownerEmail && email === S.ownerEmail;
  S.isAdmin = isOwner; S.canWrite = isOwner; S.canUpload = isOwner;
  if (isOwner) { startEditorsList(); startAdminExtras(); }
  emit("mode");

  if (!verified || !fbDb) return;
  editorUnsub = fsMod.onSnapshot(fsMod.doc(fbDb, "editors", email), snap => {
    if (!S.account || S.account.email !== email) return;
    const data = snap.exists() ? snap.data() : null;
    const admin = isOwner || !!(data && data.role === "admin");
    const write = admin || snap.exists();
    const changed = S.isAdmin !== admin || S.canWrite !== write;
    S.isAdmin = admin; S.canWrite = write; S.canUpload = write;
    if (admin) { startEditorsList(); startAdminExtras(); }
    else { if (editorsListUnsub) { editorsListUnsub(); editorsListUnsub = null; S.editors = []; } stopAdminExtras(); }
    if (write) stopMyRequest();
    else { startMyRequest(email); joinWithCode(email); }
    if (changed) emit("mode");
  }, () => {
    /* keep owner flags if reading editors doc fails */
  });
}

S.signedIn = () => S.backend === "firebase" ? !!S.account : false;

S.signInWithGoogle = async () => {
  if (!fbAuth || !authMod) throw fail("not ready", { code: "not_ready" });
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const res = await authMod.signInWithPopup(fbAuth, provider);
    return { email: res.user.email, name: res.user.displayName || res.user.email };
  } catch (e) {
    const code = e && e.code;
    if ((code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") && typeof authMod.signInWithRedirect === "function") {
      await authMod.signInWithRedirect(fbAuth, provider);
      return { email: "", name: "" };
    }
    throw e;
  }
};

S.sendSignInLink = async rawEmail => {
  if (!fbAuth || !authMod) throw fail("not ready", { code: "not_ready" });
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)) throw fail("bad email", { code: "auth/invalid-email" });
  const url = window.location.origin + window.location.pathname;
  await authMod.sendSignInLinkToEmail(fbAuth, email, { url, handleCodeInApp: true });
  U.store(EMAIL_KEY, email);
  return email;
};

S.finishEmailLink = async rawEmail => {
  if (!fbAuth || !authMod || !pendingLinkHref) throw fail("no pending link", { code: "auth/invalid-action-code" });
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)) throw fail("bad email", { code: "auth/invalid-email" });
  const res = await authMod.signInWithEmailLink(fbAuth, email, pendingLinkHref);
  try { localStorage.removeItem(EMAIL_KEY); } catch (e) { /* private mode */ }
  pendingLinkHref = null; S.awaitingLinkEmail = false;
  cleanLinkUrl();
  emit("mode");
  return { email: res.user.email, name: res.user.displayName || res.user.email };
};

S.cancelEmailLink = () => {
  pendingLinkHref = null; S.awaitingLinkEmail = false;
  cleanLinkUrl();
  emit("mode");
};

S.signOut = async () => {
  if (fbAuth && authMod) await authMod.signOut(fbAuth);
};

S.addEditor = async (rawEmail, rawNote) => {
  if (!fbDb || !fsMod || !S.isAdmin || !S.account) throw fail("permission denied", { code: "permission-denied" });
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email) || email.length > 254) throw fail("Enter a valid email address.", { code: "bad_email" });
  const doc = {
    email,
    role: email === S.ownerEmail ? "admin" : "editor",
    addedAt: new Date().toISOString(),
    addedBy: S.account.email
  };
  const note = String(rawNote || "").trim().slice(0, 200);
  if (note) doc.note = note;
  await fsMod.setDoc(fsMod.doc(fbDb, "editors", email), doc);
  return email;
};

/* self-service: ask to edit, and the owner's answers */
S.requestAccess = async rawNote => {
  if (!fbDb || !S.account) throw fail("Sign in first.", { code: "permission-denied" });
  const doc = { email: S.account.email, name: String(S.account.name || "").slice(0, 200), at: new Date().toISOString() };
  const note = String(rawNote || "").trim().slice(0, 300);
  if (note) doc.note = note;
  await fsMod.setDoc(fsMod.doc(fbDb, "requests", S.account.email), doc);
};
S.cancelRequest = async () => {
  if (!fbDb || !S.account) return;
  await fsMod.deleteDoc(fsMod.doc(fbDb, "requests", S.account.email));
};
S.approveRequest = async (email, name) => {
  await S.addEditor(email, name);
  try { await fsMod.deleteDoc(fsMod.doc(fbDb, "requests", email)); } catch (e) {}
};
S.declineRequest = async email => {
  if (!fbDb || !S.isAdmin) throw fail("permission denied", { code: "permission-denied" });
  await fsMod.deleteDoc(fsMod.doc(fbDb, "requests", email));
};
/* the owner's invite link: whoever signs in through it may edit */
S.makeInvite = async () => {
  if (!fbDb || !S.isAdmin) throw fail("permission denied", { code: "permission-denied" });
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const code = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await fsMod.setDoc(fsMod.doc(fbDb, "meta", "invite"), { code, active: true, createdAt: new Date().toISOString(), createdBy: S.account.email });
};
S.stopInvite = async () => {
  if (!fbDb || !S.isAdmin) throw fail("permission denied", { code: "permission-denied" });
  await fsMod.deleteDoc(fsMod.doc(fbDb, "meta", "invite"));
};
S.inviteUrl = () => {
  if (!S.invite || !S.invite.active) return "";
  return location.origin + location.pathname.replace(/index\.html$/, "") + "?join=" + encodeURIComponent(S.invite.code);
};

S.removeEditor = async rawEmail => {
  if (!fbDb || !fsMod || !S.isAdmin) throw fail("permission denied", { code: "permission-denied" });
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!email || email === S.ownerEmail) throw fail("The owner account cannot be removed.", { code: "owner_protected" });
  await fsMod.deleteDoc(fsMod.doc(fbDb, "editors", email));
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
S.newId = () => {
  if (S.backend === "firebase" && fbDb && fsMod) return fsMod.doc(fsMod.collection(fbDb, "people")).id;
  if (S.backend === "claude" && S.db) return S.db.collection("people").doc().id;
  return U.uid();
};

S.batch = async fn => {
  if (S.backend !== "firebase" || !fbDb || !fsMod || activeBatch) return fn();
  activeBatch = { ops: [] };
  let captured = null, ok = false;
  try {
    await fn();
    ok = true;
  } finally {
    captured = activeBatch;
    activeBatch = null;
  }
  if (!ok || !captured || !captured.ops.length) return;
  for (let i = 0; i < captured.ops.length; i += 450) {
    const wb = fsMod.writeBatch(fbDb);
    for (const op of captured.ops.slice(i, i + 450)) {
      if (op.kind === "put") wb.set(fsMod.doc(fbDb, "people", op.id), op.data);
      else if (op.kind === "log") wb.set(fsMod.doc(fsMod.collection(fbDb, "history")), op.data);
    }
    await wb.commit();
  }
};

S.put = async (id, doc) => {
  if (S.backend === "firebase") {
    if (!fbDb || S.mode !== "shared") throw fail("not connected", { code: "not_ready" });
    if (!S.account) throw fail("not signed in", { code: "not_signed_in" });
    const payload = sanitize(Object.assign({}, doc, S.account.name ? { updatedByName: S.account.name } : {}));
    if (activeBatch) { activeBatch.ops.push({ kind: "put", id, data: payload }); return; }
    await fsMod.setDoc(fsMod.doc(fbDb, "people", id), payload);
    return;
  }
  if (S.mode === "local") { local.people[id] = doc; persist(); S.overrides.set(id, doc); emit("data"); return; }
  if (!S.db || S.mode !== "shared") throw fail("not connected", { code: "not_ready" });
  await S.db.doc("people/" + id).set(doc);
  S.canWrite = true;
};

S.log = async entry => {
  if (S.backend === "firebase") {
    if (!fbDb || S.mode !== "shared") return;
    const payload = sanitize(Object.assign({}, entry, S.account && S.account.name && !entry.byName ? { byName: S.account.name } : {}));
    if (activeBatch) { activeBatch.ops.push({ kind: "log", data: payload }); return; }
    try { await fsMod.addDoc(fsMod.collection(fbDb, "history"), payload); }
    catch (e) { console.warn("The change was saved but not logged", e); }
    return;
  }
  if (S.mode === "local") { local.history.unshift(Object.assign({ id: U.uid() }, entry)); local.history = local.history.slice(0, 800); persist(); S.history = local.history.slice(); emit("history"); return; }
  try { await S.db.collection("history").add(entry); } catch (e) { console.warn("The change was saved but not logged", e); }
};

S.why = ex => {
  const code = ex && ex.code;
  if (code === "not_signed_in") return "Sign in first: open Settings, then The record.";
  if (code === "too_large" || code === "bad_email" || code === "owner_protected") return ex.message;
  if (code === "permission-denied" || code === "permission_denied" || code === "unauthenticated" || code === "invalid-argument" || code === "invalid_argument") {
    if (S.backend === "firebase") {
      if (!S.account) return "Sign in first under Settings → The record.";
      S.canWrite = false; S.canUpload = false; emit("mode");
      return `Your email (${S.account.email}) is not on the editors list yet. Ask the owner to add it under Settings → The record.`;
    }
    S.canWrite = false; emit("mode");
    return "Your access to this page lets you read but not change it.";
  }
  if (code === "not_ready") return "The record is still loading. Try again in a moment.";
  if (code === "unavailable") return "Could not reach the database. Check your internet connection and try again.";
  return "That did not save. Check the connection and try again.";
};

S.signInError = ex => {
  const code = ex && ex.code;
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "";
  if (code === "auth/popup-blocked") return "Your browser blocked the sign-in window. Allow pop-ups for this site, or use the emailed sign-in link below.";
  if (ex && /disallowed_useragent/i.test(String(ex.message || ""))) return "Google blocks sign-in inside in-app browsers (such as WhatsApp or Messages). Open this link in Safari or Chrome, or use the emailed sign-in link below.";
  if (code === "auth/unauthorized-domain") return "This domain is not yet listed under Firebase Authentication → Settings → Authorized domains.";
  if (code === "auth/operation-not-allowed") return "Email-link sign-in is not turned on yet in Firebase Authentication. Sign in with Google, or enable Email link under Authentication → Sign-in method.";
  if (code === "auth/invalid-email") return "Enter a complete email address, such as name@example.com.";
  if (code === "auth/invalid-action-code" || code === "auth/expired-action-code") return "That sign-in link has expired or was already used. Request a fresh link.";
  if (code === "auth/quota-exceeded" || code === "auth/too-many-requests") return "Too many sign-in emails were requested recently. Wait a little while or sign in with Google.";
  if (code === "auth/network-request-failed") return "Could not reach Google to sign in. Check your connection.";
  return "Signing in did not work. Try again.";
};

/* ── who did what: ids are stored, names are looked up ─────────────────── */
S.nameOf = id => {
  if (!id) return "";
  if (id === "local") return "You";
  if (S.names.has(id)) return S.names.get(id);
  if (typeof id === "string" && id.includes("@")) return id.split("@")[0];
  return S.backend === "claude" ? "" : String(id);
};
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
    if (n && S.backend === "firebase") await S.log({ pid: "", at: new Date().toISOString(), by: S.me, action: "import", summary: `brought in changes for ${U.plural(n, "person", "people")}`, name: "The record" });
  });
  return n;
};

/* ── photos and files ──────────────────────────────────────────────────── */
async function loadPhoto(ref) {
  if (!fbDb || !fsMod || photoPending.has(ref)) return;
  photoPending.add(ref);
  try {
    const snap = await fsMod.getDoc(fsMod.doc(fbDb, "photos", ref.slice(6)));
    const url = snap.exists() && snap.data() && snap.data().dataUrl;
    if (url) { photoCache.set(ref, url); emit("photo"); }
  } catch (e) { console.warn("Could not load photograph", e); }
  finally { photoPending.delete(ref); }
}
S.photoUrl = v => {
  if (!v) return "";
  if (/^(https:|data:image\/|blob:|\/_blob\/)/.test(v)) return v;
  if (v.startsWith("photo:")) {
    if (photoCache.has(v)) return photoCache.get(v);
    loadPhoto(v);
    return BLANK_IMG;
  }
  return "/_blob/" + encodeURIComponent(v);
};
const toDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || "")); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
S.upload = async blob => {
  if (S.backend === "firebase") {
    if (!fbDb || !fsMod || !S.canWrite || !S.me) throw fail("not signed in", { code: "not_signed_in" });
    if (blob.size > 580000) throw fail("That photo is too large even after shrinking. Try a smaller one.", { code: "too_large" });
    const dataUrl = await toDataUrl(blob);
    if (dataUrl.length > 790000) throw fail("That photo is too large even after shrinking. Try a smaller one.", { code: "too_large" });
    const id = U.uid();
    await fsMod.setDoc(fsMod.doc(fbDb, "photos", id), {
      dataUrl,
      mime: blob.type || "image/jpeg",
      size: blob.size,
      createdAt: new Date().toISOString(),
      createdBy: S.me
    });
    const ref = "photo:" + id;
    photoCache.set(ref, dataUrl);
    return { id: ref, url: dataUrl };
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
