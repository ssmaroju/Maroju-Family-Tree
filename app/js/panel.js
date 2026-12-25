/* The reading panel beside the tree: one person's page, the form to change it, and its history. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG, M = FT.model, S = FT.store;
const h = U.h;
const P = FT.panel = {};
let A = null, el = null, body = null;
/* what the panel shows: { mode: "view" | "edit" | "history", id, kind, of, draft, lang, baseAt, warn } */
let cur = { mode: "closed" };

P.init = (app, node) => {
  A = app; el = node;
  el.addEventListener("keydown", e => { if (e.key === "Escape" && cur.mode !== "closed") { e.stopPropagation(); cur.mode === "edit" ? cancelEdit() : A.select(null); } });
  /* keep focused inputs clear of the virtual keyboard & sticky Save bar on phones and iPads */
  el.addEventListener("focusin", e => {
    const t = e.target;
    if (!t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.type === "file" || t.type === "radio") return;
    setTimeout(() => { try { t.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) {} }, 260);
  });
  /* swipe down on the mobile sheet grab bar to close when viewing */
  let touchY = null;
  el.addEventListener("touchstart", e => {
    if (window.innerWidth >= 740 || cur.mode === "edit" || !e.target.closest(".p-grab, .p-top")) { touchY = null; return; }
    if (body && body.scrollTop > 4) { touchY = null; return; }
    touchY = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener("touchend", e => {
    if (touchY == null) return;
    const dy = (e.changedTouches[0] && e.changedTouches[0].clientY || touchY) - touchY;
    touchY = null;
    if (dy > 58) A.select(null);
  }, { passive: true });
};
P.state = () => cur.mode === "closed" ? null : JSON.parse(JSON.stringify({ mode: cur.mode, id: cur.id, kind: cur.kind, of: cur.of, draft: cur.draft, spousesDraft: cur.spousesDraft, lang: cur.lang, baseAt: cur.baseAt, quick: cur.quick }));
P.restore = snap => { if (snap && snap.mode) { cur = Object.assign({}, snap); render(); } };
P.isOpen = () => cur.mode !== "closed";
P.editing = () => cur.mode === "edit";
P.show = id => {
  if (cur.mode === "edit") {
    if (cur.id === id || cur.of === id) return true;
    if (dirty()) { flash("Save or cancel your changes first."); return false; }
  }
  if (cur.mode === "view" && cur.id === id) { render(); return true; }
  cur = { mode: "view", id }; render(true); return true;
};
P.close = () => {
  if (cur.mode === "edit" && dirty()) { flash("Save or cancel your changes first."); return false; }
  cur = { mode: "closed" }; el.classList.remove("open"); el.setAttribute("aria-hidden", "true"); el.inert = true; return true;
};
P.refresh = () => { if (cur.mode !== "closed" && cur.mode !== "edit") render(); else if (cur.mode === "edit") refreshEditHints(); };
P.edit = (id, kind = "edit", of = null) => {
  const p = A.model.get(id || of);
  if (!p) return;
  if (!S.editable()) { flash(S.mode === "connecting" ? "The record is still loading." : (S.backend === "firebase" || S.backend === "github") && !S.signedIn() ? "Sign in first: open Settings, then The record." : "Your access to this page is read-only."); return; }
  const draft = kind === "edit" ? JSON.parse(JSON.stringify(M.editable(p))) : blank(kind, p);
  const spousesDraft = kind === "edit" && !p.partner && p.spouses.length
    ? p.spouses.map(s => ({ id: s.id, draft: JSON.parse(JSON.stringify(M.editable(s))) }))
    : [];
  const doc = kind === "edit" ? S.overrides.get(p.id) : null;
  cur = {
    mode: "edit", id: kind === "edit" ? p.id : null, kind, of: kind === "edit" ? null : p.id,
    draft, spousesDraft, lang: U.primary, baseAt: doc ? doc.updatedAt || "" : "",
    start: JSON.stringify({ draft, spousesDraft })
  };
  render(true);
  A.panelOpened();
};

function blank(kind, of) {
  const d = { sex: "M" };
  if (kind === "spouse") d.sex = of.sex === "F" ? "M" : "F";
  if (kind === "child" && of.partner) d.otherParent = of.id;
  return d;
}
const dirty = () => cur.mode === "edit" && JSON.stringify({ draft: cur.draft, spousesDraft: cur.spousesDraft || [] }) !== cur.start;
function flash(msg) { A.toast(msg); }

/* ── shell ─────────────────────────────────────────────────────────────── */
function render(fresh) {
  const keep = !fresh && body ? body.scrollTop : 0;
  el.replaceChildren();
  el.classList.add("open"); el.classList.toggle("editing", cur.mode === "edit"); el.removeAttribute("aria-hidden"); el.inert = false;
  body = h("div", { class: "p-body" });
  const grab = h("div", { class: "p-grab", "aria-hidden": "true" }, h("span"));
  grab.addEventListener("click", () => { if (window.innerWidth < 740 && cur.mode !== "edit") A.select(null); });
  el.append(grab, body);
  const p = A.model.get(cur.id || cur.of);
  if (!p) { body.append(h("p", { class: "p-note", text: "This person is no longer in the tree." }), closeBtn()); return; }
  if (cur.mode === "edit") editor(p);
  else if (cur.mode === "history") history(p);
  else view(p);
  body.scrollTop = keep;
  if (fresh) { const f = body.querySelector("h2, input, textarea"); if (f && cur.mode === "view") f.focus({ preventScroll: true }); }
}
const closeBtn = () => h("button", { class: "icon-btn p-close", type: "button", "aria-label": "Close", title: "Close", onclick: () => A.select(null) }, U.icon("close"));
const btn = (label, onclick, cls = "", icon) => h("button", { type: "button", class: "btn " + cls, onclick }, icon ? U.icon(icon) : null, h("span", { text: label }));
const link = (p, label) => h("button", { type: "button", class: "plink", onclick: () => A.select(p.id, { reveal: true }), text: label || M.name(p, A.lang()) });
/* every language a value is written in, or the one the viewer chose */
function texts(v) {
  const want = A.settings.names;
  if (want === "both") return U.langs.map(l => [l, U.T(v, l)]).filter(x => x[1]);
  const t = U.T(v, want);
  if (t) return [[want, t]];
  const f = U.Tf(v, want);
  return f ? [[U.primary, f]] : [];
}
const para = (v, cls = "p-text") => texts(v).map(([l, t]) => h("p", { class: cls + (l !== U.primary ? " alt" : ""), lang: l, text: t }));
const section = (title, ...kids) => { const k = kids.flat().filter(Boolean); return k.length ? h("section", { class: "p-sec" }, h("h3", { text: title }), k) : null; };
const place = o => o ? [U.fmtDate(U.anyT(o.date) || o.date), U.Tf(o.place, A.lang())].filter(Boolean).join(", ") : "";

/* ── one person's page ─────────────────────────────────────────────────── */
function view(p) {
  const model = A.model, lang = A.lang(), sp = !!p.partner;
  const top = h("div", { class: "p-top" }, h("p", { class: "p-gen", text: genLine(p) }), closeBtn());
  body.append(top);
  if (p.photo) body.append(h("img", { class: "p-photo", src: S.photoUrl(p.photo), alt: `Photograph of ${M.name(p, lang)}`, loading: "lazy" }));
  const name = h("h2", { class: "p-name", id: "p-name", tabindex: "-1", text: M.name(p, lang) });
  body.append(name);
  if (A.settings.names === "both") for (const l of U.langs) { const alt = M.nameIn(p, l); if (alt && alt !== M.name(p, lang)) body.append(h("p", { class: "p-alt", lang: l, text: alt })); }
  const full = M.fullName(p, lang), aka = U.Tf(p.knownAs, lang);
  const sub = [full && full !== M.name(p, lang) && !M.name(p, lang).startsWith(full) ? full : "", aka && !M.name(p, lang).includes(aka) ? `known as ${aka}` : "", M.lifespan(p)].filter(Boolean);
  if (sub.length) body.append(h("p", { class: "p-sub", text: sub.join(" · ") }));

  const rel = h("div", { class: "p-rel" });
  if (sp) {
    rel.append(h("p", {}, `${p.sex === "F" ? "Wife" : "Husband"} of `, link(p.partner), "."));
    if (p.origin && (p.origin.family || p.origin.place)) rel.append(h("p", { text: `Born into the ${[U.Tf(p.origin.family, lang) && `${U.Tf(p.origin.family, lang)} family`, U.Tf(p.origin.place, lang) && `of ${U.Tf(p.origin.place, lang)}`].filter(Boolean).join(" ")}.` }));
  } else if (p.parentP) {
    const other = M.otherParent(model, p);
    rel.append(h("p", {}, `${p.sex === "F" ? "Daughter" : "Son"} of `, link(p.parentP), other ? [" and ", link(other)] : null, "."));
  }
  if (p.spouses.length) rel.append(h("p", {}, "Married ", p.spouses.flatMap((s, i) => [i ? (i === p.spouses.length - 1 ? " and " : ", ") : "", link(s)]), "."));
  const annivRows = sp
    ? (place(p.married) ? [[(!p.died && !p.partner.died) ? "Anniversary" : "Married", place(p.married)]] : [])
    : p.spouses.filter(s => place(s.married)).map(s => [
        p.spouses.length > 1 ? `Married (${M.given(s, lang)})` : ((!p.died && !s.died) ? "Anniversary" : "Married"),
        place(s.married)
      ]);
  const facts = [["Born", place(p.born)], ...annivRows, ["Died", place(p.died)], ["Work", U.Tf(p.occupation, lang)]].filter(f => f[1]);
  if (facts.length) rel.append(h("dl", { class: "p-facts" }, facts.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })])));
  if (rel.childNodes.length) body.append(rel);

  const acts = h("div", { class: "p-acts" });
  const tracing = A.state.trace && A.state.trace.id === p.id;
  acts.append(btn(tracing ? "Show everyone" : "Show only this line", () => A.trace(tracing ? null : p.id), tracing ? "on" : "", "trace"));
  if (S.editable()) {
    acts.append(btn("Edit", () => P.edit(p.id), "", "edit"));
    if (sp && p.partner) acts.append(btn(`Edit ${M.given(p.partner, lang)}`, () => { A.select(p.partner.id); P.edit(p.partner.id); }, "", "edit"));
    else if (p.spouses.length === 1) acts.append(btn(`Edit ${M.given(p.spouses[0], lang)}`, () => { A.select(p.spouses[0].id); P.edit(p.spouses[0].id); }, "", "edit"));
  } else if ((S.backend === "firebase" || S.backend === "github") && S.ready() && !S.signedIn()) {
    acts.append(btn("Sign in to edit", () => A.openSignIn(), "", "people"));
  }
  body.append(acts);
  if (S.editable()) body.append(addRow(p));

  if (p.placeholder) body.append(h("p", { class: "p-note", text: "Their names were not written down. If you know them, edit this entry to name one, and add the others as brothers or sisters." }));
  body.append(...para(p.story).map(x => (x.classList.add("lead"), x)));

  const quotes = (p.quotes || []).filter(q => U.hasT(q.text));
  if (quotes.length || S.editable()) body.append(section("In their words", quotes.map(quoteEl), quick(p, "quote")));
  const anecdotes = (p.anecdotes || []).filter(a => U.hasT(a.text) || U.hasT(a.title));
  if (anecdotes.length || S.editable()) body.append(section("Remembered", anecdotes.map(anecdoteEl), quick(p, "memory")));
  const acc = (p.accomplishments || []).filter(a => U.hasT(a.text));
  if (acc.length) body.append(section("Accomplishments", h("ul", { class: "p-acc" }, acc.map(a => h("li", {}, a.year ? h("span", { class: "yr", text: a.year }) : null, h("span", {}, texts(a.text).map(([l, t], i) => h("span", { lang: l, class: i ? "alt" : "", text: (i ? " " : "") + t }))))))));
  if (U.hasT(p.cv)) body.append(section("Life and work", para(p.cv, "p-cv")));
  const links = (p.links || []).map(l => Object.assign({}, l, { href: U.safeUrl(l.url) })).filter(l => l.href);
  if (links.length) body.append(section("Links", h("ul", { class: "p-links" }, links.map(l => h("li", {}, h("a", { href: l.href, target: "_blank", rel: "noopener noreferrer" }, U.icon("out"), h("span", { text: U.Tf(l.label, lang) || U.hostOf(l.href) })), h("span", { class: "host", text: U.hostOf(l.href) }))))));
  if (!p.placeholder && !U.hasT(p.story) && !quotes.length && !anecdotes.length && !acc.length && !U.hasT(p.cv) && !links.length)
    body.append(h("p", { class: "p-note", text: `Nothing more is written about ${M.given(p, lang)} yet.${S.editable() ? " If you knew " + (p.sex === "F" ? "her" : "him") + ", add a saying, a memory, or where " + (p.sex === "F" ? "she" : "he") + " lived." : ""}` }));

  body.append(familySec(p));
  body.append(recordSec(p));
}
function genLine(p) {
  if (p.partner) return `Married in · generation ${U.roman(p.depth + 1)}`;
  if (!p.parentP) return `The founder · generation ${U.roman(p.depth + 1)}`;
  return `Generation ${U.roman(p.depth + 1)}`;
}
function quoteEl(q) {
  const lang = A.lang();
  const parts = texts(q.text);
  const orig = q.lang && U.T(q.text, q.lang) ? q.lang : null;
  if (orig && A.settings.names !== "both" && !parts.some(x => x[0] === orig)) parts.unshift([orig, U.T(q.text, orig)]);
  return h("figure", { class: "p-quote" },
    h("blockquote", {}, parts.map(([l, t], i) => h("p", { lang: l, class: i ? "alt" : "", text: t }))),
    U.hasT(q.context) ? h("figcaption", { text: U.Tf(q.context, lang) }) : null);
}
function anecdoteEl(a) {
  const lang = A.lang();
  return h("article", { class: "p-memory" },
    U.hasT(a.title) ? h("h4", { text: U.Tf(a.title, lang) }) : null,
    texts(a.text).map(([l, t], i) => h("p", { lang: l, class: i ? "alt" : "", text: t })),
    U.hasT(a.by) ? h("p", { class: "by", text: `Told by ${U.Tf(a.by, lang)}` }) : null);
}
const spouseWord = sex => sex === "M" ? "wife" : sex === "F" ? "husband" : "husband or wife";
const spouseHeading = p => p.partner ? (p.partner.sex === "F" ? "Wife" : "Husband")
  : p.spouses.length > 1 ? (p.sex === "M" ? "Wives" : p.sex === "F" ? "Husbands" : "Husbands or wives")
  : (p.sex === "M" ? "Wife" : p.sex === "F" ? "Husband" : "Husband or wife");

function addItems(p, run) {
  const go = run || (kind => P.edit(null, kind, p.id));
  const items = [];
  if (!p.partner) items.push([`Add ${spouseWord(p.sex)}`, () => go("spouse")]);
  items.push(["Add child", () => go("child")]);
  if (!p.partner && p.parentP) items.push(["Add sibling", () => go("sibling")]);
  if (!p.partner && !p.parentP) items.push(["Add parent", () => go("parent")]);
  return items;
}

function addRow(p) {
  return h("div", { class: "p-add-bar", role: "group", "aria-label": "Add family members" },
    addItems(p).map(([label, onclick]) => h("button", { type: "button", class: "btn small add-rel", onclick }, U.icon("plus"), h("span", { text: label }))));
}
/* a short form right on the page, for a saying or a memory, without opening the full editor */
function quick(p, kind) {
  if (!S.editable()) return null;
  const open = cur.quick && cur.quick.kind === kind;
  if (!open) return h("button", { type: "button", class: "btn quiet small", onclick: () => { cur.quick = { kind, text: "", extra: "", lang: U.primary }; render(); const t = body.querySelector(`#q-${kind}`); if (t) t.focus(); } },
    U.icon("plus"), h("span", { text: kind === "quote" ? "Add a saying" : "Add a memory" }));
  const q = cur.quick;
  const langSel = U.langs.length > 1 ? h("select", { id: `q-${kind}-lang`, "aria-label": "Written in", onchange: e => { q.lang = e.target.value; } }, U.langs.map(l => h("option", { value: l, selected: q.lang === l, text: U.langName(l) }))) : null;
  const ta = h("textarea", { id: `q-${kind}`, rows: 3, placeholder: kind === "quote" ? `Something ${M.given(p, A.lang())} used to say` : "What you remember", oninput: e => { q.text = e.target.value; } });
  ta.value = q.text || "";
  const extra = h("input", { id: `q-${kind}-x`, type: "text", placeholder: kind === "quote" ? "When, or to whom (optional)" : "Your name, or who told it (optional)", oninput: e => { q.extra = e.target.value; } });
  extra.value = q.extra || "";
  const err = h("p", { class: "err", role: "alert", text: q.error || "" });
  /* the page may redraw while saving (someone else's change arriving), so say it on whatever form is showing */
  const say = msg => { q.error = msg; const now = body.querySelector(".quick .err"); if (now) now.textContent = msg; else A.toast(msg); };
  const save = async () => {
    const text = (q.text || "").trim();
    if (!text) { say(kind === "quote" ? "Write the saying first." : "Write the memory first."); return; }
    const item = kind === "quote" ? { text: U.setT(undefined, q.lang, text), lang: q.lang } : { text: U.setT(undefined, q.lang, text) };
    if ((q.extra || "").trim()) item[kind === "quote" ? "context" : "by"] = q.extra.trim();
    const listKey = kind === "quote" ? "quotes" : "anecdotes";
    const next = JSON.parse(JSON.stringify(M.editable(p)));
    next[listKey] = (next[listKey] || []).concat([item]);
    try { await S.batch(() => commitEdit(p, next, kind === "quote" ? "added a saying" : "added a memory")); cur.quick = null; A.toast(kind === "quote" ? "Saying saved." : "Memory saved."); render(); }
    catch (ex) { say(S.why(ex)); }
  };
  return h("div", { class: "quick" }, ta, h("div", { class: "row" }, extra, langSel), err,
    h("div", { class: "row" }, btn("Save", save, "primary"), btn("Cancel", () => { cur.quick = null; render(); }, "quiet")));
}
function familySec(p) {
  const model = A.model, canAdd = S.editable();
  const addChip = (label, kind) => canAdd ? h("button", { type: "button", class: "plink add-chip", onclick: () => P.edit(null, kind, p.id) }, U.icon("plus"), h("span", { text: label })) : null;
  const chips = (title, list, extra) => (list.length || extra)
    ? h("div", { class: "p-fam" }, h("h4", { text: title }), h("div", { class: "chips" }, list.map(q => link(q)), extra))
    : null;
  const anchor = M.anchor(p);
  const parents = p.partner ? [] : [p.parentP, p.parentP && M.otherParent(model, p)].filter(Boolean);
  const kids = p.partner ? M.childrenOfSpouse(model, p) : p.kids;
  const sibs = !p.partner && p.parentP ? p.parentP.kids.filter(k => k !== p) : [];
  const spouses = p.partner ? [p.partner] : p.spouses;
  return section("Family",
    chips("Line of descent", M.chain(model, anchor.id).slice(0, -1).concat(p.partner ? [anchor] : [])),
    chips("Parents", parents, !p.partner && !p.parentP ? addChip("Add parent", "parent") : null),
    chips(spouseHeading(p), spouses, !p.partner ? addChip(`Add ${spouseWord(p.sex)}`, "spouse") : null),
    chips(kids.length ? `Children · ${kids.length}` : "Children", kids, addChip("Add child", "child")),
    chips(sibs.length ? `Brothers and sisters · ${sibs.length}` : "Brothers and sisters", sibs, !p.partner && p.parentP ? addChip("Add sibling", "sibling") : null));
}
function recordSec(p) {
  const entries = S.history.filter(e => e.pid === p.id);
  const doc = S.overrides.get(p.id);
  const at = doc && doc.updatedAt, by = doc && doc.updatedBy;
  const line = h("p", { class: "p-stamp" });
  if (at) { line.append(`${p._added ? "Added" : "Last changed"} by `, who(by), ` on ${U.fmtDay(at)}.`); }
  else line.append(p._base ? "As recorded in the family history." : "");
  const sec = h("section", { class: "p-sec p-record" }, line);
  if (entries.length) sec.append(h("button", { type: "button", class: "plink", onclick: () => { cur = { mode: "history", id: p.id }; render(true); }, text: `See ${U.plural(entries.length, "change")}` }));
  return sec;
}
/* a person's name from their account id, filled in when it arrives */
function who(id) {
  const span = h("span", { class: "who", text: S.nameOf(id) || "someone" });
  if (id && !S.nameOf(id)) S.resolve([id]).then(ok => { if (ok) span.textContent = S.nameOf(id) || "someone"; });
  return span;
}

/* ── history ───────────────────────────────────────────────────────────── */
function history(p) {
  body.append(h("div", { class: "p-top" }, h("button", { type: "button", class: "btn quiet small", onclick: () => { cur = { mode: "view", id: p.id }; render(true); } }, U.icon("back"), h("span", { text: M.name(p, A.lang()) })), closeBtn()));
  body.append(h("h2", { class: "p-name small", text: "Changes" }));
  const entries = S.history.filter(e => e.pid === p.id);
  const list = h("ol", { class: "p-hist" });
  entries.forEach((e, i) => {
    const li = h("li", {}, h("p", { class: "what" }, who(e.by), ` ${e.summary || (e.action === "add" ? "added this person" : "made a change")}`), h("p", { class: "when", text: U.fmtDay(e.at) }));
    if (S.editable() && e.before !== undefined) li.append(h("button", { type: "button", class: "plink", text: i === 0 ? "Undo this change" : "Go back to before this change", onclick: () => restore(p, e) }));
    list.append(li);
  });
  body.append(entries.length ? list : h("p", { class: "p-note", text: "No changes yet." }));
}
async function restore(p, e) {
  try {
    if (e.action === "add" || e.before === null) await S.batch(() => commitEdit(p, Object.assign(M.editable(p), { deleted: true }), "undid adding this person"));
    else await S.batch(() => commitEdit(p, e.before, "went back to an earlier version"));
    A.toast("Restored."); cur = { mode: "view", id: p.id }; render();
  } catch (ex) { A.toast(S.why(ex)); }
}

/* ── saving one person ─────────────────────────────────────────────────── */
const describe = (before, after) => {
  const names = { story: "the story", quotes: "sayings", anecdotes: "memories", accomplishments: "accomplishments", links: "links", cv: "life and work", born: "birth", died: "death", married: "the anniversary", occupation: "work",
    given: "the name", family: "the family name", knownAs: "the other name", name: "the name", photo: "the photo", origin: "where they came from", sex: "son or daughter", order: "the order", otherParent: "the mother or father" };
  const ch = M.FIELDS.filter(k => !U.same(before[k], after[k]) && names[k]).map(k => names[k]);
  return ch.length ? "changed " + [...new Set(ch)].slice(0, 4).join(", ") : "saved without changes";
};
async function commitEdit(p, next, summary) {
  const now = new Date().toISOString(), me = S.me;
  const prev = S.overrides.get(p.id);
  const before = M.editable(p);
  const keep = { parent: p.parent, spouseOf: p.spouseOf, order: p.order };
  const full = Object.assign({}, next);
  for (const k of ["parent", "spouseOf", "order"]) if (full[k] === undefined && keep[k] !== undefined) full[k] = keep[k];
  /* an old-style record named its spouses in a line of text; give them their own records first */
  if (prev && M.isLegacy(prev) && typeof prev.Spouse === "string") {
    for (const s of p.spouses) {
      const sd = S.overrides.get(s.id);
      if (sd && !M.isLegacy(sd)) continue;
      await S.put(s.id, clean(Object.assign({ v: 2 }, M.diff(s.id, M.editable(s)), { updatedAt: now, updatedBy: me, createdAt: now, createdBy: me })));
    }
  }
  const doc = Object.assign({ v: 2 }, M.diff(p.id, full), { updatedAt: now, updatedBy: me });
  const c0 = prev && (prev.createdAt || (p._added ? prev.updatedAt : null)), c1 = prev && (prev.createdBy || (p._added ? prev.updatedBy : null));
  if (c0) doc.createdAt = c0; if (c1) doc.createdBy = c1;
  await S.put(p.id, clean(doc));
  await S.log(clean({ pid: p.id, at: now, by: me, action: "edit", summary: summary || describe(before, full), name: M.name(p), before, after: full }));
}
const clean = o => JSON.parse(JSON.stringify(o));

/* ── the form ──────────────────────────────────────────────────────────── */
function editor(p) {
  const d = cur.draft, kind = cur.kind, lang = cur.lang, model = A.model;
  const of = cur.of ? model.get(cur.of) : null;
  const title = kind === "edit" ? `Editing ${M.name(p, U.primary)}`
    : kind === "child" ? `A new child of ${M.given(of, U.primary)}${of.partner ? ` and ${M.given(of.partner, U.primary)}` : of.spouses.length === 1 ? ` and ${M.given(of.spouses[0], U.primary)}` : ""}`
    : kind === "spouse" ? `${of.sex === "F" ? "Husband" : "Wife"} of ${M.given(of, U.primary)}`
    : kind === "sibling" ? `A brother or sister of ${M.given(of, U.primary)}`
    : `A parent of ${M.given(of, U.primary)}`;
  body.append(h("div", { class: "p-top" }, h("p", { class: "p-gen", text: kind === "edit" ? "Changing the record" : "Adding to the record" }), h("button", { class: "icon-btn p-close", type: "button", "aria-label": "Cancel", title: "Cancel", onclick: cancelEdit }, U.icon("close"))));
  body.append(h("h2", { class: "p-name small", text: title }));
  const form = h("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); save(); } });
  body.append(form);

  if (U.langs.length > 1) {
    const seg = h("div", { class: "seg small", role: "group", "aria-label": "Writing in" },
      U.langs.map(l => h("button", { type: "button", "aria-pressed": String(l === lang), lang: l, text: U.langName(l), onclick: () => { cur.lang = l; render(); } })));
    form.append(h("div", { class: "f-lang" }, h("span", { class: "f-label", text: "Writing in" }), seg,
      h("p", { class: "hint", text: lang === U.primary ? "Names, stories and sayings can each be written in every language. Dates and links are shared." : `Fill in what you know in ${U.langName(lang)}. Anything left empty shows in ${U.langName(U.primary)}.` })));
  }
  const tfield = (label, key, o = {}) => field(label, `f-${key}`, U.T(getPath(d, key), lang), v => setPath(d, key, U.setT(getPath(d, key), lang, v)), Object.assign({ lang }, o));
  const pfield = (label, key, o = {}) => field(label, `f-${key}`, getPath(d, key) || "", v => setPath(d, key, v.trim() ? v : undefined), o);

  const fs1 = fieldset("Name");
  const inferredFamily = kind === "edit" ? U.Tf(p._family, lang) : "";
  fs1.append(h("div", { class: "pair" },
    tfield("Given name", "given", { autocomplete: "off", hint: lang === U.primary && kind === "edit" && p.placeholder ? "Naming this entry turns it into a person." : "" }),
    tfield("Family name", "family", { placeholder: inferredFamily, hint: inferredFamily && !U.T(d.family, lang) ? "Worked out from the family line" : "" })));
  fs1.append(tfield("Also known as", "knownAs", { placeholder: "A nickname, or what the grandchildren called them" }));
  fs1.append(tfield("Name as shown in the tree", "name", { placeholder: "Leave empty to use the given name", hint: "Only if the tree should show something other than the given name." }));
  const sexes = kind === "spouse" || (kind === "edit" && p.partner) ? [["F", "Woman"], ["M", "Man"]] : kind === "parent" ? [["M", "Father"], ["F", "Mother"]] : [["M", "Son"], ["F", "Daughter"]];
  fs1.append(choice("sex", sexes, d.sex || "M", v => { d.sex = v; }));
  form.append(fs1);

  if (kind === "edit") {
    const jumpToAdd = nextKind => {
      if (dirty()) save(false, nextKind);
      else { cur = { mode: "view", id: p.id }; P.edit(null, nextKind, p.id); }
    };
    const jumpToPerson = targetId => {
      if (dirty()) save(false, null, targetId);
      else { cur = { mode: "view", id: targetId }; A.select(targetId); P.edit(targetId); }
    };
    (cur.spousesDraft || []).forEach((spEntry, idx) => {
      const s = model.get(spEntry.id); if (!s) return;
      const sd = spEntry.draft;
      const sRole = s.sex === "F" ? "Wife" : "Husband";
      const stfield = (label, key, o = {}) => field(label, `f-sp-${idx}-${key}`, U.T(getPath(sd, key), lang), v => setPath(sd, key, U.setT(getPath(sd, key), lang, v)), Object.assign({ lang }, o));
      const fsSp = fieldset(cur.spousesDraft.length > 1 ? `${sRole} · ${M.name(s, U.primary)}` : `${sRole} & marriage`);
      const spBox = h("div", { class: "f-spouse-card" },
        h("div", { class: "pair" },
          stfield(`${sRole}’s given name`, "given", { autocomplete: "off" }),
          stfield("Family name", "family", { placeholder: U.Tf(s._family, lang) || "" })),
        stfield("Also known as", "knownAs", { placeholder: "Nickname (optional)" }),
        h("div", { class: "pair" },
          dateField("Anniversary / wedding date", "married.date", sd, { id: `f-sp-${idx}-married.date`, placeholder: "YYYY-MM-DD or YYYY", hint: "YYYY-MM-DD, YYYY-MM, or YYYY" }),
          stfield("Where married", "married.place")),
        h("div", { class: "f-spouse-more" },
          h("button", { type: "button", class: "plink", text: `Open the full editor for ${M.given(s, lang)} →`, onclick: () => jumpToPerson(s.id) })));
      fsSp.append(spBox);
      form.append(fsSp);
    });
    const kids = p.partner ? M.childrenOfSpouse(model, p) : p.kids;
    const spouses = p.partner ? [p.partner] : p.spouses;
    const summaryBits = [];
    if (p.partner) summaryBits.push(`${spouseHeading(p)}: ${M.name(p.partner, lang)}`);
    else if (spouses.length) summaryBits.push(`${spouseHeading(p)}: ${spouses.map(s => M.name(s, lang)).join(", ")}`);
    if (kids.length) summaryBits.push(`Children: ${kids.map(k => M.name(k, lang)).join(", ")}`);
    const fsFam = fieldset("Family members");
    const famBtns = addItems(Object.assign({}, p, { sex: d.sex || p.sex }), jumpToAdd).map(([label, onclick]) =>
      h("button", { type: "button", class: "btn small add-rel", onclick }, U.icon("plus"), h("span", { text: label })));
    if (p.partner) {
      famBtns.unshift(h("button", { type: "button", class: "btn small add-rel", onclick: () => jumpToPerson(p.partner.id) }, U.icon("edit"), h("span", { text: `Edit ${M.given(p.partner, lang)}` })));
    }
    fsFam.append(h("div", { class: "f-fam" },
      summaryBits.length ? h("p", { class: "f-fam-now", text: summaryBits.join(" · ") }) : null,
      h("p", { class: "hint", text: dirty() ? "Add or edit a family member next. Your changes here are saved first." : "Add a family member connected to this person:" }),
      h("div", { class: "p-add-bar" }, famBtns)));
    form.append(fsFam);
  }

  if ((kind === "edit" && p.partner) || kind === "spouse") {
    const fsO = fieldset("Born into");
    fsO.append(h("div", { class: "pair" }, tfield("Family", "origin.family"), tfield("Village or town", "origin.place")));
    form.append(fsO);
    const partnerPerson = kind === "spouse" ? of : p.partner;
    const fsM = fieldset(partnerPerson ? `Marriage with ${M.given(partnerPerson, U.primary)}` : "Marriage");
    fsM.append(h("div", { class: "pair" },
      dateField("Anniversary / wedding date", "married.date", d, { placeholder: "YYYY-MM-DD or YYYY", hint: "YYYY-MM-DD, YYYY-MM, or YYYY" }),
      tfield("Where married", "married.place")));
    form.append(fsM);
  }
  const fs2 = fieldset("Life");
  fs2.append(h("div", { class: "pair" },
    dateField("Born", "born.date", d, { placeholder: "YYYY-MM-DD or YYYY", hint: "YYYY-MM-DD, YYYY-MM, or YYYY" }),
    tfield("Where", "born.place")));
  fs2.append(h("div", { class: "pair" },
    dateField("Died", "died.date", d, { placeholder: "Leave empty if living", hint: "Leave empty if living" }),
    tfield("Where", "died.place")));
  form.append(fs2);

  const fs3 = fieldset("Work and accomplishments");
  fs3.append(tfield("Work", "occupation", { placeholder: "Physician, goldsmith, teacher…" }));
  fs3.append(repeat("accomplishments", "Accomplishment", "Add an accomplishment", (item, i) => [
    h("div", { class: "pair narrow" },
      field("Year", `f-acc-${i}-y`, item.year || "", v => { item.year = v.trim() || undefined; }, { size: 6 }),
      field("What", `f-acc-${i}-t`, U.T(item.text, lang), v => { item.text = U.setT(item.text, lang, v); }, { lang }))
  ], () => ({})));
  fs3.append(field("Life and work", "f-cv", U.T(d.cv, lang), v => { d.cv = U.setT(d.cv, lang, v); }, { textarea: 5, lang, hint: "A short CV: schooling, work, places lived, things built or taught." }));
  form.append(fs3);

  const fs4 = fieldset("Story");
  fs4.append(field("What the family remembers", "f-story", U.T(d.story, lang), v => { d.story = U.setT(d.story, lang, v); }, { textarea: 7, lang }));
  form.append(fs4);

  const fs5 = fieldset("In their words");
  fs5.append(h("p", { class: "hint", text: "Things they used to say, kind or otherwise. Write a saying in the language it was said in, then add a translation by switching the language above." }));
  fs5.append(repeat("quotes", "Saying", "Add a saying", (item, i) => [
    field("Saying", `f-q-${i}`, U.T(item.text, lang), v => { item.text = U.setT(item.text, lang, v); }, { textarea: 2, lang }),
    h("div", { class: "pair" },
      field("When, or to whom", `f-q-${i}-c`, U.T(item.context, lang), v => { item.context = U.setT(item.context, lang, v); }, { lang }),
      U.langs.length > 1 ? selectField("First said in", `f-q-${i}-l`, U.langs.map(l => [l, U.langName(l)]), item.lang || U.primary, v => { item.lang = v; }) : null)
  ], () => ({ lang })));
  form.append(fs5);

  const fs6 = fieldset("Remembered");
  fs6.append(repeat("anecdotes", "Memory", "Add a memory", (item, i) => [
    field("Title", `f-a-${i}-t`, U.T(item.title, lang), v => { item.title = U.setT(item.title, lang, v); }, { lang, placeholder: "Optional" }),
    field("The memory", `f-a-${i}`, U.T(item.text, lang), v => { item.text = U.setT(item.text, lang, v); }, { textarea: 4, lang }),
    field("Told by", `f-a-${i}-b`, U.T(item.by, lang), v => { item.by = U.setT(item.by, lang, v); }, { lang })
  ], () => ({})));
  form.append(fs6);

  const fs7 = fieldset("Links");
  fs7.append(repeat("links", "Link", "Add a link", (item, i) => [
    h("div", { class: "pair" },
      field("Web address", `f-l-${i}-u`, item.url || "", v => { item.url = v.trim(); }, { type: "url", placeholder: "https://", inputmode: "url" }),
      field("Label", `f-l-${i}-t`, U.T(item.label, lang), v => { item.label = U.setT(item.label, lang, v); }, { lang, placeholder: "Optional" }))
  ], () => ({})));
  form.append(fs7);

  if (S.canUpload) form.append(photoField(d));

  if (kind === "child" || kind === "sibling") {
    const parent = kind === "child" ? M.anchor(of) : of.parentP;
    const sibs = parent ? parent.kids : [];
    const fs8 = fieldset("Place in the family");
    if (sibs.length) fs8.append(selectField("Comes after", "f-after", [["", "Before everyone (eldest)"]].concat(sibs.map(s => [s.id, M.name(s, U.primary)])), cur.after ?? (sibs.length ? sibs[sibs.length - 1].id : ""), v => { cur.after = v; }));
    if (kind === "child" && !of.partner && of.spouses.length > 1) fs8.append(selectField("Mother or father", "f-op", [["", "Not known"]].concat(of.spouses.map(s => [s.id, M.name(s, U.primary)])), d.otherParent || "", v => { d.otherParent = v || undefined; }));
    if (fs8.childNodes.length > 1) form.append(fs8);
  }

  const err = h("p", { class: "err", id: "f-err", role: "alert" });
  const warn = cur.warn ? h("div", { class: "warn", role: "alert" }, h("p", { text: "Someone else saved this person while you were editing. Saving now replaces their change." }), btn("Save anyway", () => save(true), "primary small")) : null;
  const actions = h("div", { class: "f-acts" }, btn(kind === "edit" ? "Save" : "Add to the tree", null, "primary"), btn("Cancel", cancelEdit, "quiet"));
  actions.firstChild.type = "submit";
  if (kind === "edit" && canRemove(p)) { const b = btn("Remove from the tree", () => removePerson(p, b), "quiet danger", "trash"); actions.append(b); }
  form.append(warn, err, actions);
  refreshEditHints();
}
function refreshEditHints() {
  if (cur.mode !== "edit" || !body) return;
  const doc = cur.id ? S.overrides.get(cur.id) : null;
  const changed = !!(cur.id && doc && (doc.updatedAt || "") !== (cur.baseAt || ""));
  if (changed && !cur.warn) { cur.warn = true; render(); }
}
function fieldset(legend) { return h("fieldset", { class: "fs" }, h("legend", { text: legend })); }
function field(label, id, value, onInput, o = {}) {
  const input = o.textarea ? h("textarea", { id, rows: o.textarea, lang: o.lang, placeholder: o.placeholder || "" })
    : h("input", { id, type: o.type || "text", lang: o.lang, placeholder: o.placeholder || "", autocomplete: o.autocomplete || "off", inputmode: o.inputmode, size: o.size });
  input.value = value || "";
  input.addEventListener("input", () => onInput(input.value));
  return h("label", { class: "f", for: id }, h("span", { class: "f-label", text: label }), input, o.hint ? h("span", { class: "hint", text: o.hint }) : null);
}
function dateField(label, path, d, o = {}) {
  const id = o.id || `f-${path}`;
  const startRaw = getPath(d, path) || "";
  const startParsed = U.parseDate(startRaw);
  const initial = startParsed.ok && !startParsed.empty ? startParsed.value : startRaw;
  if (initial && initial !== startRaw) setPath(d, path, initial);
  const input = h("input", { id, type: "text", placeholder: o.placeholder || "YYYY-MM-DD or YYYY", autocomplete: "off", spellcheck: "false" });
  input.value = initial;
  const picker = h("input", { type: "date", class: "date-native", max: U.todayISO(), tabindex: "-1", "aria-label": `${label}: choose from calendar` });
  if (/^\d{4}-\d{2}-\d{2}$/.test(initial)) picker.value = initial;
  const note = h("span", { class: "hint" });
  const updateNote = (raw, showError) => {
    const r = U.parseDate(raw);
    if (r.empty) {
      input.classList.remove("date-invalid");
      note.className = "hint";
      note.textContent = o.hint || "";
      picker.value = "";
      return r;
    }
    if (r.ok) {
      input.classList.remove("date-invalid");
      note.className = "hint date-ok";
      note.textContent = r.value === r.label ? `Year ${r.label}` : `${r.label} (${r.value})`;
      picker.value = /^\d{4}-\d{2}-\d{2}$/.test(r.value) ? r.value : "";
      return r;
    }
    if (showError) {
      input.classList.add("date-invalid");
      note.className = "hint date-err";
      note.textContent = r.error;
    } else {
      input.classList.remove("date-invalid");
      note.className = "hint";
      note.textContent = o.hint || "YYYY-MM-DD, YYYY-MM, or YYYY";
    }
    return r;
  };
  updateNote(initial, !!initial);
  input.addEventListener("input", e => {
    const deleting = e && e.inputType && e.inputType.startsWith("delete");
    const formatted = U.autoDateInput(input.value, deleting);
    if (formatted !== input.value) input.value = formatted;
    setPath(d, path, input.value.trim() ? input.value.trim() : undefined);
    updateNote(input.value, false);
  });
  input.addEventListener("blur", () => {
    const r = updateNote(input.value, true);
    if (r.ok && !r.empty) {
      input.value = r.value;
      setPath(d, path, r.value);
      updateNote(r.value, true);
    }
  });
  picker.addEventListener("change", () => {
    if (!picker.value) return;
    input.value = picker.value;
    setPath(d, path, picker.value);
    updateNote(picker.value, true);
  });
  const pickBtn = h("button", {
    type: "button", class: "date-btn", title: "Pick from calendar", "aria-label": `${label}: pick from calendar`,
    onclick: e => {
      e.preventDefault();
      if (typeof picker.showPicker === "function") { try { picker.showPicker(); return; } catch (ex) {} }
      picker.focus(); picker.click();
    }
  }, U.icon("calendar"), picker);
  return h("div", { class: "f" },
    h("label", { class: "f-label", for: id, text: label }),
    h("div", { class: "date-wrap" }, input, pickBtn),
    note);
}
function selectField(label, id, options, value, onChange) {
  const s = h("select", { id }, options.map(([v, t]) => h("option", { value: v, text: t, selected: v === value })));
  s.addEventListener("change", () => onChange(s.value));
  return h("label", { class: "f", for: id }, h("span", { class: "f-label", text: label }), s);
}
function choice(name, options, value, onChange) {
  return h("div", { class: "f choice", role: "radiogroup", "aria-label": options.map(x => x[1]).join(" or ") }, options.map(([v, t]) => {
    const id = `f-${name}-${v}`;
    const r = h("input", { type: "radio", name: `f-${name}`, id, value: v, checked: v === value });
    r.addEventListener("change", () => { if (r.checked) onChange(v); });
    return h("label", { for: id, class: "radio" }, r, h("span", { text: t }));
  }));
}
function repeat(key, noun, addLabel, fields, make) {
  const d = cur.draft;
  const wrap = h("div", { class: "rep", "data-key": key });
  (d[key] || []).forEach((item, i) => {
    wrap.append(h("div", { class: "rep-item" }, fields(item, i),
      h("button", { type: "button", class: "plink danger", text: `Remove this ${noun.toLowerCase()}`, onclick: () => { d[key].splice(i, 1); if (!d[key].length) delete d[key]; render(); } })));
  });
  wrap.append(h("button", { type: "button", class: "btn quiet small", onclick: () => {
    d[key] = (d[key] || []).concat([make()]); render();
    const items = body.querySelectorAll(`.rep[data-key="${key}"] .rep-item`), last = items[items.length - 1];
    const f = last && last.querySelector("input, textarea"); if (f) f.focus();
  } }, U.icon("plus"), h("span", { text: addLabel })));
  return wrap;
}
function photoField(d) {
  const fs = fieldset("Photograph");
  const img = d.photo ? h("img", { class: "f-photo", src: cur.photoPreview || S.photoUrl(d.photo), alt: "" }) : null;
  const input = h("input", { type: "file", id: "f-photo", accept: "image/*" });
  const status = h("p", { class: "hint", role: "status" });
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0]; if (!file) return;
    status.textContent = "Preparing the photo…";
    try {
      const blob = await shrink(file, S.backend === "firebase" ? 800 : 1100);
      status.textContent = "Uploading…";
      const res = await S.upload(blob);
      d.photo = res.id; cur.photoPreview = URL.createObjectURL(blob);
      render();
    } catch (e) { status.textContent = e && (e.code === "unsupported_type" || e.code === "too_large") ? e.message : "The photo did not upload. Try a JPEG or PNG under 20 MB."; }
  });
  fs.append(img, h("label", { class: "f", for: "f-photo" }, h("span", { class: "f-label", text: d.photo ? "Replace the photograph" : "Add a photograph" }), input), status);
  if (d.photo) fs.append(h("button", { type: "button", class: "plink danger", text: "Remove the photograph", onclick: () => { delete d.photo; cur.photoPreview = null; render(); } }));
  return fs;
}
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const encode = (limit, q) => {
      const k = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return new Promise(res => c.toBlob(res, "image/jpeg", q));
    };
    let blob = await encode(max, 0.84);
    if (S.backend === "firebase" && blob && blob.size > 340000) blob = await encode(Math.min(max, 680), 0.72);
    if (S.backend === "firebase" && blob && blob.size > 480000) blob = await encode(540, 0.65);
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
function getPath(o, path) { return path.split(".").reduce((a, k) => a == null ? undefined : a[k], o); }
function setPath(o, path, v) {
  const ks = path.split("."); let t = o;
  for (let i = 0; i < ks.length - 1; i++) { if (t[ks[i]] == null || typeof t[ks[i]] !== "object") t[ks[i]] = {}; t = t[ks[i]]; }
  if (v === undefined) delete t[ks[ks.length - 1]]; else t[ks[ks.length - 1]] = v;
  if (ks.length > 1 && Object.keys(o[ks[0]]).length === 0) delete o[ks[0]];
}
function cancelEdit() {
  const back = cur.id || cur.of;
  cur = { mode: "view", id: back }; render(true);
}
/* only someone with no children below them, and only by whoever added them or an Editor */
function canRemove(p) {
  if (p.kids.length || p === A.model.root) return false;
  return S.isAdmin || (p._added && p._meta && p._meta.createdBy && p._meta.createdBy === S.me);
}
async function removePerson(p, button) {
  if (!cur.confirmRemove) {
    cur.confirmRemove = true;
    const label = button && button.querySelector("span");
    if (label) label.textContent = `Press again to remove ${M.given(p, U.primary)}`;
    setTimeout(() => { cur.confirmRemove = false; if (label && label.isConnected) label.textContent = "Remove from the tree"; }, 5000);
    return;
  }
  try {
    await S.batch(async () => {
      await commitEdit(p, Object.assign(M.editable(p), { deleted: true }), "removed this person");
      for (const s of p.spouses) await commitEdit(s, Object.assign(M.editable(s), { deleted: true }), `removed along with ${M.given(p, U.primary)}`);
    });
    A.toast(`${M.given(p, U.primary)} is no longer in the tree.`);
    cur = { mode: "closed" }; A.select(null);
  } catch (ex) { A.toast(S.why(ex)); }
}

/* the form's contents, cleaned: empty languages and empty rows dropped */
function tidy(d) {
  const out = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      const rows = v.map(item => { const r = {}; for (const [ik, iv] of Object.entries(item)) { const t = typeof iv === "string" && ik !== "url" && ik !== "year" && ik !== "lang" ? U.packT(iv) : (typeof iv === "object" ? U.packT(iv) : iv); if (t !== undefined && t !== "") r[ik] = t; } return r; })
        .filter(r => U.hasT(r.text) || U.hasT(r.title) || r.url);
      if (rows.length) out[k] = rows;
    } else if (typeof v === "object" && k !== "born" && k !== "died" && k !== "married" && k !== "origin") { const t = U.packT(v); if (t !== undefined) out[k] = t; }
    else if (typeof v === "object") { const o = {}; for (const [ik, iv] of Object.entries(v)) { const t = ik === "date" ? (String(iv || "").trim() || undefined) : U.packT(iv); if (t !== undefined) o[ik] = t; } if (Object.keys(o).length) out[k] = o; }
    else if (typeof v === "string") { const t = v.trim(); if (t) out[k] = t; }
    else out[k] = v;
  }
  return out;
}
async function save(force, nextKind, jumpTargetId) {
  const err = body.querySelector("#f-err");
  const say = m => { if (err) err.textContent = m; };
  const kind = cur.kind, model = A.model;
  const rec = tidy(cur.draft);
  if (!U.hasT(rec.given) && !U.hasT(rec.name)) { say("A name is needed: at least the given name."); const f = body.querySelector("#f-given"); if (f) f.focus(); return; }
  const bParsed = U.parseDate(rec.born && rec.born.date);
  if (!bParsed.ok) {
    say(`Born: ${bParsed.error}`);
    const f = body.querySelector('[id="f-born.date"]');
    if (f) { f.classList.add("date-invalid"); f.focus(); }
    return;
  }
  if (!bParsed.empty) { rec.born.date = bParsed.value; setPath(cur.draft, "born.date", bParsed.value); }
  const dParsed = U.parseDate(rec.died && rec.died.date);
  if (!dParsed.ok) {
    say(`Died: ${dParsed.error}`);
    const f = body.querySelector('[id="f-died.date"]');
    if (f) { f.classList.add("date-invalid"); f.focus(); }
    return;
  }
  if (!dParsed.empty) { rec.died.date = dParsed.value; setPath(cur.draft, "died.date", dParsed.value); }
  if (!bParsed.empty && !dParsed.empty && bParsed.min > dParsed.max) {
    say("The date of death cannot be earlier than the date of birth.");
    const f = body.querySelector('[id="f-died.date"]');
    if (f) { f.classList.add("date-invalid"); f.focus(); }
    return;
  }
  const mParsed = U.parseDate(rec.married && rec.married.date);
  if (!mParsed.ok) {
    say(`Anniversary: ${mParsed.error}`);
    const f = body.querySelector('[id="f-married.date"]');
    if (f) { f.classList.add("date-invalid"); f.focus(); }
    return;
  }
  if (!mParsed.empty) { rec.married.date = mParsed.value; setPath(cur.draft, "married.date", mParsed.value); }
  if (!bParsed.empty && !mParsed.empty && bParsed.min > mParsed.max) {
    say("The wedding date cannot be earlier than the date of birth.");
    const f = body.querySelector('[id="f-married.date"]');
    if (f) { f.classList.add("date-invalid"); f.focus(); }
    return;
  }

  const spouseUpdates = [];
  if (kind === "edit" && Array.isArray(cur.spousesDraft)) {
    for (let i = 0; i < cur.spousesDraft.length; i++) {
      const spEntry = cur.spousesDraft[i];
      const s = model.get(spEntry.id);
      if (!s) continue;
      const sRec = tidy(spEntry.draft);
      if (!U.hasT(sRec.given) && !U.hasT(sRec.name)) {
        say(`${s.sex === "F" ? "Wife" : "Husband"}’s given name cannot be empty.`);
        const f = body.querySelector(`[id="f-sp-${i}-given"]`);
        if (f) f.focus();
        return;
      }
      const smParsed = U.parseDate(sRec.married && sRec.married.date);
      if (!smParsed.ok) {
        say(`Anniversary: ${smParsed.error}`);
        const f = body.querySelector(`[id="f-sp-${i}-married.date"]`);
        if (f) { f.classList.add("date-invalid"); f.focus(); }
        return;
      }
      if (!smParsed.empty) { sRec.married.date = smParsed.value; setPath(spEntry.draft, "married.date", smParsed.value); }
      if (s.name && U.same(sRec.name, s.name) && !U.same(sRec.given, s.given)) delete sRec.name;
      const sNext = Object.assign({}, sRec, { parent: s.parent, spouseOf: s.spouseOf, order: s.order });
      if (!U.same(M.editable(s), sNext)) spouseUpdates.push([s, sNext]);
    }
  }

  for (const l of rec.links || []) if (!U.safeUrl(l.url)) { say(`“${l.url}” is not a web address that can open from here. It should start with https://`); return; }
  (rec.links || []).forEach(l => { l.url = U.safeUrl(l.url); });
  if (kind === "edit" && cur.warn && !force) { say("Someone else saved this person while you were editing."); return; }
  const submit = body.querySelector(".f-acts .primary"); if (submit) submit.disabled = true;
  try {
    if (kind === "edit") {
      const p = model.get(cur.id);
      if (p.placeholder && U.hasT(rec.given)) { delete rec.placeholder; if (U.same(rec.name, p.name)) delete rec.name; }
      const next = Object.assign({}, rec, { parent: p.parent, spouseOf: p.spouseOf, order: p.order });
      if (p.placeholder && !U.hasT(rec.given)) next.placeholder = true;
      const selfChanged = !U.same(M.editable(p), next);
      if (selfChanged || spouseUpdates.length) {
        await S.batch(async () => {
          if (selfChanged || !spouseUpdates.length) await commitEdit(p, next);
          for (const [s, sNext] of spouseUpdates) await commitEdit(s, sNext);
        });
      }
      if (jumpTargetId) {
        A.toast("Saved.");
        cur = { mode: "view", id: jumpTargetId };
        A.select(jumpTargetId);
        P.edit(jumpTargetId);
        return;
      }
      if (nextKind) {
        A.toast("Saved.");
        cur = { mode: "view", id: p.id };
        P.edit(null, nextKind, p.id);
        return;
      }
      cur = { mode: "view", id: p.id }; A.toast("Saved."); render(true); A.saved(p.id);
    } else {
      const of = model.get(cur.of), now = new Date().toISOString(), me = S.me, id = S.newId();
      const full = Object.assign({}, rec);
      if (kind === "child" || kind === "sibling") {
        const parent = kind === "child" ? M.anchor(of) : of.parentP;
        full.parent = parent.id;
        full.order = orderAfter(parent.kids, cur.after === undefined ? (parent.kids.length ? parent.kids[parent.kids.length - 1].id : "") : cur.after);
        if (kind === "child" && of.partner) full.otherParent = of.id;
      } else if (kind === "spouse") { full.spouseOf = of.id; full.order = of.spouses.length ? (of.spouses[of.spouses.length - 1].order || 0) + 1 : 0; }
      await S.batch(async () => {
        await S.put(id, clean(Object.assign({ v: 2 }, full, { createdAt: now, createdBy: me, updatedAt: now, updatedBy: me })));
        await S.log(clean({ pid: id, at: now, by: me, action: "add", summary: kind === "parent" ? "added this person as a parent of " + M.name(of) : "added this person", name: M.name(Object.assign({ kids: [], spouses: [] }, full)), before: null, after: full }));
        if (kind === "parent") await commitEdit(of, Object.assign(M.editable(of), { parent: id, order: 0 }), "added a parent");
      });
      cur = { mode: "view", id }; A.toast(kind === "spouse" ? "Added." : "Added to the tree."); A.saved(id, true);
    }
  } catch (ex) { say(S.why(ex)); if (submit) submit.disabled = false; }
}
/* an order number that sorts after one sibling and before the next */
function orderAfter(sibs, afterId) {
  if (!sibs.length) return 0;
  const ords = sibs.map((s, i) => s.order ?? i);
  if (afterId === "") return ords[0] - 1;
  const i = sibs.findIndex(s => s.id === afterId);
  if (i < 0 || i === sibs.length - 1) return ords[ords.length - 1] + 1;
  return (ords[i] + ords[i + 1]) / 2;
}
P.afterData = () => { if (cur.mode === "view" && cur.id && !A.model.get(cur.id)) { cur = { mode: "closed" }; P.close(); } else P.refresh(); };
})();
