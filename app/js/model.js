/* The family as one structure: the page's own records (data.js) with every saved
   change from the shared record laid over them. Rebuilt whenever anything changes. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG;
const M = FT.model = {};
const BASE = ((window.TREE_DATA && window.TREE_DATA.people) || []).map(p => Object.freeze(Object.assign({}, p)));
const baseById = new Map(BASE.map(p => [p.id, p]));
M.base = id => baseById.get(id);

/* fields a person can carry. Text fields may hold one value per language. */
M.FIELDS = ["name", "given", "family", "knownAs", "sex", "placeholder", "born", "died", "married", "occupation", "story",
  "accomplishments", "quotes", "anecdotes", "links", "cv", "photo", "origin", "otherParent", "order", "parent", "spouseOf", "deleted"];
const META = new Set(["v", "id", "updatedAt", "updatedBy", "createdAt", "createdBy"]);

/* Records saved by the first version of the page used other field names. They are read
   as they are and rewritten in the new form the next time someone saves that person. */
const isLegacy = d => !!d && d.v !== 2;
M.isLegacy = isLegacy;
function fromLegacy(d) {
  const r = {};
  const put = (key, val) => { r[key] = typeof val === "string" && val.trim() ? val.trim() : null; };
  if ("name" in d) put("name", d.name);
  if ("firstName" in d) put("given", d.firstName);
  if ("lastName" in d) put("family", d.lastName);
  if ("otherName" in d || "Other Name" in d) put("knownAs", d.otherName || d["Other Name"]);
  if ("Sex" in d) r.sex = d.Sex === "Female" ? "F" : "M";
  if ("Occupation" in d) put("occupation", d.Occupation);
  if ("otherInfo" in d) put("story", d.otherInfo);
  if (d.parentId) r.parent = d.parentId;
  if (d.deleted) r.deleted = true;
  return r;
}
M.splitName = s => {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(s || "");
  return m ? { given: m[1].trim(), knownAs: m[2].trim() } : { given: String(s || "").trim() };
};
function apply(target, doc) {
  for (const [k, v] of Object.entries(doc)) {
    if (META.has(k) || k.startsWith("_")) continue;
    if (v === null || v === undefined) delete target[k]; else target[k] = v;
  }
}
const byOrder = (a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || String(a._meta && a._meta.createdAt || "").localeCompare(String(b._meta && b._meta.createdAt || "")) || String(a.id).localeCompare(String(b.id));

/* ── build ─────────────────────────────────────────────────────────────── */
M.build = (overrides = new Map()) => {
  const all = new Map();
  for (const p of BASE) all.set(p.id, Object.assign({}, p, { _base: true, _meta: {} }));
  const legacySpouse = [];
  for (const [id, doc] of overrides) {
    if (!doc || typeof doc !== "object") continue;
    const legacy = isLegacy(doc);
    let rec = all.get(id);
    if (!rec) { rec = { id, _added: true, _meta: {} }; all.set(id, rec); }
    apply(rec, legacy ? fromLegacy(doc) : doc);
    rec._meta = { updatedAt: doc.updatedAt, updatedBy: doc.updatedBy,
      createdAt: doc.createdAt || (rec._added ? doc.updatedAt : undefined), createdBy: doc.createdBy || (rec._added ? doc.updatedBy : undefined) };
    rec._legacy = legacy;
    if (legacy && typeof doc.Spouse === "string") legacySpouse.push([id, doc.Spouse]);
  }
  /* an old record named its spouses in one line of text; turn that into spouse records */
  for (const [id, line] of legacySpouse) {
    const p = all.get(id); if (!p) continue;
    const names = line.split(",").map(s => s.trim()).filter(Boolean);
    const newer = sid => overrides.has(sid) && !isLegacy(overrides.get(sid));
    names.forEach((nm, i) => {
      const sid = `${id}-s${i}`;
      if (newer(sid)) return;
      let s = all.get(sid);
      if (!s) { s = { id: sid, spouseOf: id, order: i, sex: p.sex === "F" ? "M" : "F", _added: true, _derived: true, _meta: Object.assign({}, p._meta) }; all.set(sid, s); }
      const parts = M.splitName(nm);
      s.given = parts.given; if (parts.knownAs) s.knownAs = parts.knownAs; else delete s.knownAs;
      delete s.name; delete s.deleted;
    });
    for (const s of all.values()) {
      if (s.spouseOf !== id) continue;
      const k = /-s(\d+)$/.exec(s.id);
      if (k && +k[1] >= names.length && !newer(s.id)) s.deleted = true;
    }
  }

  const people = new Map();
  for (const [id, r] of all) if (!r.deleted) { r.kids = []; r.spouses = []; r.partner = null; r.parentP = null; people.set(id, r); }
  const roots = [];
  for (const p of people.values()) {
    if (p.spouseOf) { const q = people.get(p.spouseOf); if (q && !q.spouseOf) { q.spouses.push(p); p.partner = q; } }
    else if (p.parent) { const q = people.get(p.parent); if (q && !q.spouseOf) { q.kids.push(p); p.parentP = q; } }
    else roots.push(p);
  }
  for (const p of people.values()) { p.kids.sort(byOrder); p.spouses.sort(byOrder); }

  /* walk down from the founder: anyone not reached (a broken or circular parent link) is left out */
  const blood = [], seen = new Set();
  const walk = (p, depth) => {
    seen.add(p.id); p.depth = depth; blood.push(p);
    p.kids = p.kids.filter(k => !seen.has(k.id));
    for (const k of p.kids) walk(k, depth + 1);
  };
  roots.sort((a, b) => (a.id === "r" ? -1 : b.id === "r" ? 1 : 0) || byOrder(a, b));
  for (const r of roots) if (!seen.has(r.id)) walk(r, 0);
  for (let i = blood.length - 1; i >= 0; i--) {
    const p = blood[i];
    p.desc = p.kids.reduce((a, k) => a + k.desc + 1, 0);
    p.leaves = p.kids.length ? p.kids.reduce((a, k) => a + k.leaves, 0) : 1;
  }
  const reached = new Set(blood.map(p => p.id));
  const married = [];
  for (const p of blood) for (const s of p.spouses) { s.depth = p.depth; married.push(s); }
  for (const [id, p] of people) if (!reached.has(id) && !(p.partner && reached.has(p.partner.id))) people.delete(id);

  /* the root is the founder; a second, unconnected root (rare) keeps its people searchable but off the chart */
  const root = roots.filter(r => reached.has(r.id)).sort((a, b) => b.desc - a.desc)[0] || null;
  const inChart = new Set(); if (root) { const st = [root]; while (st.length) { const q = st.pop(); inChart.add(q.id); st.push(...q.kids); } }

  /* family lines: the first generation that splits into three or more lines with descendants */
  let houseDepth = 1;
  for (let d = 0; d <= 4; d++) if (blood.filter(p => p.depth === d && p.desc > 0 && inChart.has(p.id)).length >= 3) { houseDepth = d; break; }
  let houses = 0;
  for (const p of blood) {
    if (!inChart.has(p.id) || p.depth < houseDepth) p.house = -1;
    else if (p.depth === houseDepth) p.house = p.desc > 0 ? houses++ : -1;
    else p.house = p.parentP ? p.parentP.house : -1;
  }
  for (const s of married) s.house = s.partner.house;

  /* family names, inferred where nobody has written one: sons keep their father's,
     a married daughter takes the family she married into, and her children take it too */
  const FAMRX = /the ([A-Z][a-z]+) family/;
  const lastWord = s => { const w = String(s || "").replace(/\(.*?\)/g, "").trim().split(/\s+/); return w.length >= 2 && w[w.length - 1].length > 1 ? w[w.length - 1] : ""; };
  for (const p of blood) {
    if (p.family) { p._family = p.family; continue; }
    const up = p.parentP ? p.parentP._family : C.family.surname;
    if (p.sex === "F" && !p.placeholder) {
      const sp = p.spouses[0];
      const fromSp = sp && (sp.family || (sp.origin && sp.origin.family) || lastWord(U.anyT(sp.name) || U.anyT(sp.given)));
      const m = FAMRX.exec(U.Tf(p.story, U.primary));
      p._family = fromSp || (m && m[1]) || up;
    } else p._family = up;
  }
  for (const s of married) {
    if (s.family) s._family = s.family;
    else if (s.sex === "F") s._family = s.partner._family;
    else s._family = (s.origin && s.origin.family) || lastWord(U.anyT(s.name) || U.anyT(s.given)) || s.partner._family;
  }

  const generations = blood.reduce((a, p) => Math.max(a, inChart.has(p.id) ? p.depth + 1 : 0), 0);
  return { people, blood: blood.filter(p => inChart.has(p.id)), married: married.filter(s => inChart.has(s.partner.id)),
           roots, root, generations, houseDepth, houses, inChart,
           get: id => people.get(id) };
};

/* ── names ─────────────────────────────────────────────────────────────── */
M.name = (p, lang = U.primary) => {
  if (!p) return "";
  if (p.placeholder) return `${U.Tf(p.name, lang) || U.Tf(p.given, lang) || "Unrecorded"}, unrecorded`;
  const n = U.T(p.name, lang); if (n) return n;
  const g = U.T(p.given, lang), k = U.T(p.knownAs, lang);
  if (g) return k ? `${g} (${k})` : g;
  if (lang !== U.primary) return M.name(p, U.primary);
  return U.anyT(p.name) || U.anyT(p.given) || "Unnamed";
};
/* the name only if it has been written in that language */
M.nameIn = (p, lang) => {
  if (!p || p.placeholder) return "";
  const n = U.T(p.name, lang); if (n) return n;
  const g = U.T(p.given, lang), k = U.T(p.knownAs, lang);
  return g ? (k ? `${g} (${k})` : g) : "";
};
M.given = (p, lang) => p.placeholder ? M.name(p, lang) : (U.Tf(p.given, lang) || M.name(p, lang));
M.fullName = (p, lang) => {
  if (!p || p.placeholder) return M.name(p, lang);
  const g = U.Tf(p.given, lang) || U.Tf(p.name, lang), f = U.Tf(p._family, lang);
  return f && g && !g.endsWith(f) ? `${g} ${f}` : g;
};
M.sexWord = (p, parentWord) => p.sex === "F" ? (parentWord ? "daughter" : "woman") : (parentWord ? "son" : "man");
M.lifespan = p => {
  const b = U.year(p.born && p.born.date), d = U.year(p.died && p.died.date);
  if (b && d) return `${b}–${d}`;
  if (b) return `born ${b}`;
  if (d) return `died ${d}`;
  return "";
};

/* ── lines of descent ──────────────────────────────────────────────────── */
M.anchor = p => p && p.partner ? p.partner : p;
M.chain = (model, id) => {
  let p = M.anchor(model.people.get(id)); const out = [];
  while (p) { out.unshift(p); p = p.parentP; }
  return out;
};
M.descendants = p => { const out = [], st = [...p.kids]; while (st.length) { const q = st.pop(); out.push(q); st.push(...q.kids); } return out; };
/* the other parent of a child: the one named on the record, else the only spouse */
M.otherParent = (model, child) => {
  if (!child.parentP) return null;
  if (child.otherParent) return model.people.get(child.otherParent) || null;
  return child.parentP.spouses.length === 1 ? child.parentP.spouses[0] : null;
};
M.childrenOfSpouse = (model, s) => s.partner.kids.filter(k => M.otherParent(model, k) === s || (!k.otherParent && s.partner.spouses.length === 1));

/* ── how two people are related ────────────────────────────────────────── */
function kin(ga, gb, female) {
  const great = n => n > 0 ? "great-".repeat(n) : "";
  if (ga === 0) { const w = female ? "mother" : "father"; return gb === 1 ? w : great(gb - 2) + "grand" + w; }
  if (gb === 0) { const w = female ? "daughter" : "son"; return ga === 1 ? w : great(ga - 2) + "grand" + w; }
  if (ga === 1 && gb === 1) return female ? "sister" : "brother";
  if (ga === 1) return great(gb - 2) + (female ? "aunt" : "uncle");
  if (gb === 1) return great(ga - 2) + (female ? "niece" : "nephew");
  const n = Math.min(ga, gb) - 1, r = Math.abs(ga - gb);
  return `${U.ordinal(n)} cousin${r ? " " + U.times(r) + " removed" : ""}`;
}
M.relation = (model, aId, bId, lang) => {
  const a = model.people.get(aId), b = model.people.get(bId);
  if (!a || !b) return null;
  const na = M.given(a, lang), nb = M.given(b, lang);
  if (a === b) return { text: `${na} is the same person.` };
  if (a.partner === b || b.partner === a) return { text: `${na} and ${nb} are husband and wife.`, common: [] };
  const A = M.anchor(a), B = M.anchor(b);
  const ca = M.chain(model, A.id), cb = new Set(M.chain(model, B.id));
  let common = null;
  for (let i = ca.length - 1; i >= 0; i--) if (cb.has(ca[i])) { common = ca[i]; break; }
  if (!common) return { text: `${na} and ${nb} are not joined in this tree.` };
  const ga = A.depth - common.depth, gb = B.depth - common.depth;
  /* a wife or husband is a blood ancestor when they are the parent on the line */
  const parentOnLine = (s, desc) => {
    if (!s.partner) return false;
    const line = M.chain(model, desc.id); const next = line[s.partner.depth + 1];
    return !!next && M.otherParent(model, next) === s;
  };
  let byMarriage = false;
  if (a.partner && !(ga === 0 && parentOnLine(a, B))) byMarriage = true;
  if (b.partner && !(gb === 0 && parentOnLine(b, A))) byMarriage = true;
  let term = kin(ga, gb, a.sex === "F");
  if (a.partner && byMarriage && ga === 0 && gb > 0) term = kin(0, gb, a.sex === "F");
  const both = [common].concat(common.spouses.length === 1 ? common.spouses : []);
  const commonText = ga && gb ? `Their common ancestor${both.length > 1 ? "s are" : " is"} ${both.map(p => M.name(p, lang)).join(" and ")}, ${ga === gb ? `${U.plural(ga, "generation")} up from each` : `${U.plural(ga, "generation")} up from ${na} and ${gb} from ${nb}`}.` : "";
  return { text: `${na} is ${nb}${/s$/.test(nb) ? "’" : "’s"} ${term}${byMarriage ? " by marriage" : ""}.`, common: both, commonText, ga, gb, A, B };
};

/* ── search ────────────────────────────────────────────────────────────── */
M.index = model => {
  const out = [];
  for (const p of model.people.values()) {
    if (p.partner && !model.inChart.has(p.partner.id)) continue;
    const keys = new Set();
    for (const l of U.langs) { keys.add(U.norm(M.name(p, l))); keys.add(U.norm(M.fullName(p, l))); keys.add(U.norm(U.T(p.knownAs, l))); }
    keys.delete("");
    out.push({ p, keys: [...keys] });
  }
  return out;
};
M.search = (idx, q, limit = 12) => {
  q = U.norm(q); if (!q) return [];
  const hits = [];
  for (const e of idx) {
    let best = 9;
    for (const k of e.keys) {
      const s = k === q ? 0 : k.startsWith(q) ? 1 : k.split(" ").some(w => w.startsWith(q)) ? 2 : k.includes(q) ? 3 : 9;
      if (s < best) best = s;
    }
    if (best < 9) hits.push([best + (e.p.partner ? 0.5 : 0) + e.p.depth * 0.01, e.p]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, limit).map(h => h[1]);
};

/* ── the visible tree for a view: folded branches closed, a traced line alone ── */
M.visible = (model, st) => {
  if (!model.root) return null;
  let allow = null;
  const t = st.trace && model.people.get(st.trace.id) ? st.trace : null;
  if (t) {
    allow = new Set(M.chain(model, t.id).map(p => p.id));
    if (t.desc) for (const q of M.descendants(M.anchor(model.people.get(t.id)))) allow.add(q.id);
    if (t.other && model.people.get(t.other)) for (const q of M.chain(model, t.other)) allow.add(q.id);
  }
  const make = p => {
    const node = { p, hidden: 0, folded: false, kids: [] };
    let kids = p.kids;
    if (allow) { const vis = kids.filter(k => allow.has(k.id)); node.hidden = kids.length - vis.length; kids = vis; }
    else if (st.folded && st.folded.has(p.id) && kids.length) { node.folded = true; node.hidden = p.desc; kids = []; }
    node.kids = kids.map(make);
    return node;
  };
  return d3.hierarchy(make(model.root), d => d.kids);
};

/* ── saving: what changed compared with the page's own copy ────────────── */
M.editable = p => { const r = {}; for (const k of M.FIELDS) if (p[k] !== undefined) r[k] = p[k]; return r; };
M.diff = (id, rec) => {
  const base = baseById.get(id), out = {};
  if (!base) { for (const k of M.FIELDS) if (rec[k] !== undefined && rec[k] !== null && rec[k] !== "") out[k] = rec[k]; return out; }
  for (const k of M.FIELDS) {
    const a = base[k], b = rec[k];
    if (U.same(a, b)) continue;
    out[k] = b === undefined || b === "" ? null : b;
  }
  return out;
};
})();
