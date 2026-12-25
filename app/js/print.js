/* Print and download. The family is drawn once as a list of shapes and words (a "scene"),
   then sent to the preview, the SVG file, the PDF (painted on a canvas in strips, so even
   an A0 sheet stays inside what a browser can paint) and the printer. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG, M = FT.model, L = FT.layout, S = FT.store;
const h = U.h;
const PR = FT.print = {};
const PT = 72 / 25.4;                       // points in a millimetre
const KEY = "maroju-tree/v2/print";
const KEEP = ["chart", "scope", "paper", "orientation", "fit", "namePt", "margin", "overlap", "marks", "dpi", "title", "saveInk", "mark"];
let A = null, el = null, o = null, plan = null, busy = false, opener = null, uid = 0;

PR.init = app => { A = app; };
PR.isOpen = () => !!el;

/* ── options ───────────────────────────────────────────────────────────── */
function initial(over = {}) {
  const saved = U.load(KEY, {});
  const r = Object.assign({}, C.print, { scope: "all", mark: true }, pick(saved, KEEP), { theme: A.settings.theme, lines: A.settings.lines }, over);
  r.person = over.person || A.focusId() || null;
  if (r.chart === "line" && !r.person) r.chart = "tree";
  if (!C.papers[r.paper]) r.paper = "A4";
  if (!C.themes[r.theme]) r.theme = C.defaults.theme;
  if (!C.lines[r.lines]) r.lines = "branch";
  r.namePt = U.clamp(+r.namePt || 10, 5, 28); r.margin = U.clamp(+r.margin || 0, 0, 40); r.overlap = U.clamp(+r.overlap || 0, 0, 30);
  return r;
}
const pick = (obj, keys) => { const r = {}; for (const k of keys) if (obj && obj[k] !== undefined) r[k] = obj[k]; return r; };
const remember = () => U.store(KEY, pick(o, KEEP));

function palette() {
  const th = (C.themes[o.theme] || C.themes[C.defaults.theme]).light;
  const c = k => th[k] ? U.css(th[k]) : null;
  const white = "#fcfcfa";
  return {
    paper: o.saveInk ? white : c("ground"), sheet: o.saveInk ? white : c("sheet"),
    ink: c("ink"), muted: c("muted"), faint: c("faint"), line: c("line"), rule: c("rule"),
    accent: c("accent"), accentText: c("accentText"), houses: (th.houses || []).map(U.css),
    rules: o.saveInk ? null : c("paperRules"), margin: o.saveInk ? null : c("margin")
  };
}
const layoutSet = () => ({ forPrint: true, textSize: 1, names: A.settings.names, spouses: A.settings.spouses, lifespans: A.settings.lifespans, lines: o.lines, lineColours: A.settings.lineColours });
const shown = withTrace => o.scope === "shown" ? { folded: A.state.folded, trace: withTrace ? A.state.trace : null } : { folded: new Set(), trace: null };
const lang = () => A.settings.names === "both" ? U.primary : A.settings.names;
function marked() {
  const p = o.mark && o.person && A.model.get(o.person);
  return p ? { ids: new Set(M.chain(A.model, p.id).map(q => q.id)), end: M.anchor(p).id } : { ids: new Set(), end: null };
}

/* ── the scene: shapes and words in chart units ────────────────────────── */
const TXT = {
  name: { family: "serif", weight: 600 }, ph: { family: "serif", weight: 500, style: "italic" },
  alt: { family: "serif", weight: 500 }, spouse: { family: "serif", style: "italic" },
  meta: { family: "sans" }, badge: { family: "sans", weight: 500 }, head: { family: "serif", weight: 700 }
};
const T = (kind, t, x, y, size, fill, extra) => Object.assign({ k: "text", t, x, y, size, fill }, TXT[kind] || TXT.meta, extra || {});
const stackY = lines => { const out = []; let y = -lines[0].h / 2; for (const l of lines) { out.push(y + l.h / 2); y += l.h; } return out; };
const base = (cy, size) => cy + size * 0.34;
const houseOf = (set, pal) => p => set.lineColours && p.house >= 0 && pal.houses.length ? pal.houses[p.house % pal.houses.length] : null;
function glyph(items, p, x, y, m, pal, { folded = false, on = false, house = null } = {}) {
  const r = m.glyph / 2, col = on ? pal.accent : (house || pal.ink);
  if (p.placeholder) items.push({ k: "circle", cx: x, cy: y, r: r * 1.05, stroke: on ? pal.accent : pal.muted, sw: m.s, dash: [2 * m.s, 2 * m.s] });
  else if (p.sex === "F") items.push({ k: "circle", cx: x, cy: y, r: r * 1.12, fill: folded ? pal.paper : col, stroke: folded ? col : null, sw: 1.3 * m.s });
  else items.push({ k: "rect", x: x - r, y: y - r, w: 2 * r, h: 2 * r, rx: 1.2 * m.s, fill: folded ? pal.paper : col, stroke: folded ? col : null, sw: 1.3 * m.s });
}
const peopleIn = (nodes, set) => nodes.reduce((a, n) => a + 1 + (set.spouses !== false ? n.data.p.spouses.length : 0), 0);

function sceneTree(pal, set) {
  const vroot = M.visible(A.model, shown(true)); if (!vroot) return null;
  const lay = L.tree(vroot, set, A.model), m = lay.m, style = set.lines, filled = L.filled(style), hc = houseOf(set, pal);
  const items = [], mk = marked();
  if (pal.rules) {
    const step = 26 * m.s;
    for (let y = step * 2; y < lay.height; y += step) items.push({ k: "line", x1: 0, y1: y, x2: lay.width, y2: y, stroke: pal.rules, sw: 0.6 });
    if (pal.margin) items.push({ k: "line", x1: m.pad * 0.55, y1: 0, x2: m.pad * 0.55, y2: lay.height, stroke: pal.margin, sw: 0.9 });
  }
  lay.colX.forEach((x, d) => items.push(T("alt", U.roman(d + 1), x, m.pad * 1.05, m.subSize, pal.faint, { style: "italic", anchor: "middle" })));
  const link = (lk, emph, col) => { const { d, w } = L.treeLink(lay, lk, style, emph); return filled ? { k: "path", d, fill: col } : { k: "path", d, stroke: col, sw: w }; };
  for (const lk of lay.links) items.push(link(lk, false, hc(lk.t.data.p) || pal.line));
  for (const lk of lay.links) if (mk.ids.has(lk.t.data.p.id) && mk.ids.has(lk.s.data.p.id)) items.push(link(lk, true, pal.accent));
  for (const n of lay.nodes) {
    const p = n.data.p, on = mk.ids.has(p.id);
    glyph(items, p, n.gx, n.gy, m, pal, { folded: n.data.folded, on, house: hc(p) });
    const ys = stackY(n.lines), x = n.gx + m.glyph / 2 + m.gap;
    n.lines.forEach((ln, i) => {
      const kind = ln.kind === "name" && p.placeholder ? "ph" : ln.kind;
      const fill = ln.kind === "name" ? (p.id === mk.end ? pal.accentText : p.placeholder ? pal.muted : pal.ink) : ln.kind === "meta" ? pal.faint : pal.muted;
      items.push(T(kind, ln.t, x, n.gy + base(ys[i], ln.size), ln.size, fill));
    });
    if (n.badge) items.push(T("badge", n.badge, x + n.nameW + 7 * m.s, n.gy + base(0, m.metaSize), m.metaSize, pal.muted));
  }
  return { kind: "tree", width: lay.width, height: lay.height, items, m, people: peopleIn(lay.nodes, set), gens: lay.colX.length };
}

function sceneFan(pal, set) {
  const vroot = M.visible(A.model, shown(false)); if (!vroot) return null;
  const lay = L.fan(vroot, set, A.model), m = lay.m, mk = marked(), items = [];
  const wedges = { k: "g", x: lay.cx, y: lay.cy, items: [] };
  for (const n of lay.nodes) {
    const p = n.data.p;
    let fill = pal.sheet;
    if (n.depth) {
      const hue = p.house >= 0 && pal.houses.length ? pal.houses[p.house % pal.houses.length] : pal.muted;
      fill = U.mix(pal.paper, hue, p.placeholder ? 0.05 : U.clamp(0.10 + (lay.root.height - n.depth) * 0.012, 0.08, 0.2) + (n.depth % 2 ? 0.03 : 0));
    }
    if (mk.ids.has(p.id)) fill = U.mix(fill, pal.accent, 0.3);
    wedges.items.push({ k: "path", d: L.wedge(lay, n), fill, stroke: pal.paper, sw: 0.9 });
  }
  items.push(wedges);
  for (const n of lay.nodes) {
    if (!n.lines.length) continue;
    const pos = L.fanText(lay, n), ys = stackY(n.lines), p = n.data.p;
    const g = { k: "g", x: pos.x, y: pos.y, rot: pos.rot, items: [] };
    n.lines.forEach((ln, i) => {
      const kind = ln.kind === "name" && p.placeholder ? "ph" : ln.kind;
      const fill = ln.kind === "name" ? (p.id === mk.end ? pal.accentText : p.placeholder ? pal.muted : pal.ink) : pal.muted;
      g.items.push(T(kind, ln.t + (i === 0 && n.data.hidden ? `  +${n.data.hidden}` : ""), 0, base(ys[i], ln.size), ln.size, fill, { anchor: "middle" }));
    });
    items.push(g);
  }
  return { kind: "fan", width: lay.width, height: lay.height, items, m, people: peopleIn(lay.nodes, set), gens: lay.root.height + 1 };
}

function sceneList(pal, set) {
  const vroot = M.visible(A.model, shown(true)); if (!vroot) return null;
  const lay = L.list(vroot, set, A.model), m = lay.m, style = set.lines, mk = marked(), hc = houseOf(set, pal), ln = lang();
  const items = [], words = [];
  let colW = 0;
  for (const n of lay.nodes) {
    const p = n.data.p, y = n.ry + m.nameSize * 0.34;
    let x = n.rx + m.glyph / 2 + m.gap;
    const nm = M.name(p, ln);
    words.push(T(p.placeholder ? "ph" : "name", nm, x, y, m.nameSize, p.id === mk.end ? pal.accentText : p.placeholder ? pal.muted : pal.ink));
    x += U.measure(nm, p.placeholder ? m.phFont : m.nameFont) + 9 * m.s;
    if (set.names === "both") for (const l of U.langs) {
      if (l === ln) continue;
      const alt = M.nameIn(p, l);
      if (alt && alt !== nm) { words.push(T("alt", alt, x, y, m.subSize, pal.muted)); x += U.measure(alt, m.altFont) + 9 * m.s; }
    }
    if (n.data.hidden) { const b = `+${n.data.hidden}`; words.push(T("badge", b, x, y, m.metaSize, pal.muted)); x += U.measure(b, m.badgeFont) + 9 * m.s; }
    if (set.spouses !== false && p.spouses.length) { const t = "& " + p.spouses.map(s => M.name(s, ln)).join(" · "); words.push(T("spouse", t, x, y, m.subSize, pal.muted)); x += U.measure(t, m.spFont) + 12 * m.s; }
    const meta = [set.lifespans !== false ? M.lifespan(p) : "", U.roman(p.depth + 1)].filter(Boolean).join(" · ");
    words.push(T("meta", meta, x, y, m.metaSize, pal.faint)); x += U.measure(meta, m.metaFont);
    colW = Math.max(colW, x);
  }
  const width = colW + 12 * m.s;
  if (pal.rules) for (let i = 1; i <= lay.nodes.length; i++) items.push({ k: "line", x1: 0, y1: i * m.row, x2: width, y2: i * m.row, stroke: pal.rules, sw: 0.6 });
  for (const lk of lay.links) { const { d, w } = L.listLink(lay, lk, style); items.push({ k: "path", d, stroke: hc(lk.t.data.p) || pal.line, sw: w }); }
  for (const lk of lay.links) if (mk.ids.has(lk.t.data.p.id) && mk.ids.has(lk.s.data.p.id)) { const { d, w } = L.listLink(lay, lk, style, true); items.push({ k: "path", d, stroke: pal.accent, sw: w }); }
  for (const n of lay.nodes) glyph(items, n.data.p, n.rx, n.ry, m, pal, { folded: n.data.folded, on: mk.ids.has(n.data.p.id), house: hc(n.data.p) });
  items.push(...words);
  return { kind: "list", width, height: lay.height, items, m, rowH: m.row, rows: lay.nodes.length, people: peopleIn(lay.nodes, set), gens: 1 + Math.max(0, ...lay.nodes.map(n => n.depth)) };
}

/* one person's line back to the founder: a page to frame or send */
function sceneLine(pal, set) {
  const p0 = o.person && A.model.get(o.person); if (!p0) return null;
  const model = A.model, subj = M.anchor(p0), chain = M.chain(model, subj.id), ln = lang();
  const others = U.langs.filter(l => l !== ln);
  const NUM = 46, SPINE = 72, TX = 100, items = [], words = [];
  const F = { name: 23, last: 31, alt: 17.5, sp: 17.5, meta: 14.5 };
  const width0 = (t, kind, size) => U.measure(t, U.font(size, TXT[kind]));
  let y = 0, maxW = 0;
  const say = (kind, t, x, yy, size, fill, extra) => { words.push(T(kind, t, x, yy, size, fill, extra)); maxW = Math.max(maxW, x - TX + width0(t, kind, size)); };
  say("meta", U.Tf(C.family.title, ln), TX, 16, 15, pal.muted, { weight: 500 });
  const head = `The line of ${M.given(subj, ln)}`;
  say("head", head, TX, 68, 42, pal.ink);
  const sub = `${U.plural(chain.length, "generation")}, from ${M.name(chain[0], ln)} to ${M.name(subj, ln)}`;
  say("meta", sub, TX, 100, 16, pal.muted);
  y = 150;
  let prev = null;
  const mini = s => ({ glyph: s, s: s / 8.5 });
  chain.forEach((q, i) => {
    const last = i === chain.length - 1, next = chain[i + 1];
    const lines = [], nm = M.name(q, ln);
    lines.push({ kind: q.placeholder ? "ph" : "name", t: nm, size: last ? F.last : F.name, fill: last ? pal.accentText : pal.ink });
    for (const l of others) { const alt = M.nameIn(q, l); if (alt && alt !== nm) lines.push({ kind: "alt", t: alt, size: F.alt, fill: pal.muted }); }
    const sps = next ? [M.otherParent(model, next)].filter(Boolean) : q.spouses;
    if (sps.length) lines.push({ kind: "spouse", t: "& " + sps.map(s => M.name(s, ln)).join(" · "), size: F.sp, fill: pal.muted });
    const kids = q.parentP ? q.parentP.kids.length : 0;
    const meta = [M.lifespan(q), U.Tf(q.occupation, ln), q.parentP ? (kids === 1 ? "an only child" : `one of ${kids} children`) : ""].filter(Boolean).join("  ·  ");
    if (meta) lines.push({ kind: "meta", t: U.fitText(meta, U.font(F.meta, TXT.meta), 560), size: F.meta, fill: pal.faint });
    lines.forEach(l => { l.h = l.size * (l.kind === "name" || l.kind === "ph" ? 1.3 : 1.42); });
    const gy = y + lines[0].h / 2;
    say("alt", U.roman(q.depth + 1), NUM, gy + 18 * 0.34, 18, last ? pal.accentText : pal.faint, { style: "italic", anchor: "end" });
    const r = last ? 7.5 : 5.5;
    if (prev) spine(items, SPINE, prev.y + prev.r + 4, gy - r - 4, pal.accent);
    glyph(items, q, SPINE, gy, mini(r * 2), pal, { on: last });
    let ly = y;
    for (const l of lines) { say(l.kind, l.t, TX, ly + l.h / 2 + l.size * 0.34, l.size, l.fill); ly += l.h; }
    prev = { y: gy, r };
    y = ly + 30;
  });
  say("meta", `Printed ${U.todayLong()} from the family record.`, TX, y + 18, 13, pal.faint);
  return { kind: "line", width: TX + maxW + 40, height: y + 40, items: items.concat(words), m: L.metrics({}), people: chain.length, gens: chain.length };
}
function spine(items, x, y0, y1, col) {
  if (y1 <= y0) return;
  if (o.lines === "branch") items.push({ k: "path", d: `M${x - 1.7},${y0}L${x + 1.7},${y0}L${x + 1.1},${y1}L${x - 1.1},${y1}Z`, fill: col });
  else items.push({ k: "line", x1: x, y1: y0, x2: x, y2: y1, stroke: col, sw: 1.4, cap: o.lines === "bracket" ? "butt" : "round" });
}

/* the family's name above a chart that spreads across sheets: it grows with the names */
function withBand(sc, pal) {
  const m = sc.m, ts = m.nameSize * 2.3, ss = m.nameSize * 0.95, x = m.pad;
  const t1 = titleText(), t2 = subtitleText(sc);
  const bandH = m.pad * 0.8 + ts + ss * 2.2;
  return Object.assign({}, sc, {
    items: [T("head", t1, x, m.pad * 0.8 + ts * 0.8, ts, pal.ink), T("meta", t2, x, m.pad * 0.8 + ts + ss * 1.3, ss, pal.muted), { k: "g", x: 0, y: bandH, items: sc.items }],
    width: Math.max(sc.width, x + U.measure(t1, U.font(ts, TXT.head)) + m.pad, x + U.measure(t2, U.font(ss, TXT.meta)) + m.pad),
    height: sc.height + bandH
  });
}
const titleText = () => U.Tf(C.family.title, lang());
function subtitleText(sc) {
  const parts = [];
  if (A.settings.names === "both") for (const l of U.langs) if (l !== U.primary && U.T(C.family.title, l)) parts.push(U.T(C.family.title, l));
  const tr = o.scope === "shown" && A.state.trace && A.model.get(A.state.trace.id);
  if (tr && sc.kind !== "fan") parts.push(`the line of ${M.name(tr, lang())}`);
  parts.push(`${U.plural(sc.people, "person", "people")} in ${U.plural(sc.gens, "generation")}`);
  parts.push(`printed ${U.todayLong()}`);
  const s = parts.join("  ·  ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ── sheets ────────────────────────────────────────────────────────────── */
const orients = () => { const [a, b] = C.papers[o.paper] || C.papers.A4; const P = [Math.min(a, b), Math.max(a, b)], Lnd = [P[1], P[0]]; return o.orientation === "portrait" ? [P] : o.orientation === "landscape" ? [Lnd] : [P, Lnd]; };
const headH = (W, H) => { const ts = U.clamp(Math.min(W, H) * 0.024, 5, 11), ss = Math.max(2.7, ts * 0.42); return { ts, ss, full: ts + ss * 2.1 + ts * 0.55, run: ss * 2.9 }; };
const rowName = r => r < 26 ? String.fromCharCode(65 + r) : "R" + (r + 1);

function makePlan() {
  const pal = palette(), set = layoutSet();
  const sc = o.chart === "fan" ? sceneFan(pal, set) : o.chart === "list" ? sceneList(pal, set) : o.chart === "line" ? sceneLine(pal, set) : sceneTree(pal, set);
  if (!sc) return null;
  const fit = o.chart === "line" ? "one" : o.fit;
  const r = sc.kind === "list" ? planList(sc, fit) : fit === "one" ? planOne(sc) : planTile(sc, pal);
  return Object.assign(r, { pal, fit, nameMm: sc.m.nameSize * r.k });
}
function planOne(sc) {
  let best = null;
  for (const [W, H] of orients()) {
    const hh = o.title && sc.kind !== "line" ? headH(W, H).full : 0;
    const aw = W - 2 * o.margin, ah = H - 2 * o.margin - hh;
    let k = Math.min(aw / sc.width, ah / sc.height);
    if (sc.kind === "line") k = Math.min(k, 0.4);
    if (!best || k > best.k + 1e-9) best = { W, H, k, aw, ah, hh };
  }
  const { W, H, k, aw, ah, hh } = best;
  const px = o.margin + (aw - sc.width * k) / 2, py = o.margin + hh + Math.max(0, ah - sc.height * k) * (sc.kind === "line" ? 0.3 : 0.5);
  return { mode: "one", scene: sc, W, H, k, cols: 1, rows: 1, ov: 0, pages: [{ panes: [{ vx: 0, vy: 0, vw: sc.width, vh: sc.height, px, py, k }], head: hh ? "full" : null, label: "" }] };
}
function planTile(sc0, pal) {
  const sc = o.title ? withBand(sc0, pal) : sc0;
  const k = (o.namePt / PT) / sc.m.nameSize;
  const Wc = sc.width * k, Hc = sc.height * k;
  let best = null;
  for (const [W, H] of orients()) {
    const aw = W - 2 * o.margin, ah = H - 2 * o.margin, ov = Math.min(o.overlap, aw / 3, ah / 3);
    const cols = Wc <= aw ? 1 : Math.ceil((Wc - ov) / (aw - ov)), rows = Hc <= ah ? 1 : Math.ceil((Hc - ov) / (ah - ov));
    const n = cols * rows, match = (Wc > Hc) === (W > H);
    if (!best || n < best.n || (n === best.n && match && !best.match)) best = { W, H, aw, ah, ov, cols, rows, n, match };
  }
  const { W, H, aw, ah, ov, cols, rows } = best;
  const totW = cols * aw - (cols - 1) * ov, totH = rows * ah - (rows - 1) * ov;
  const ox = (totW - Wc) / 2, oy = (totH - Hc) / 2, pages = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    pages.push({ panes: [{ vx: (c * (aw - ov) - ox) / k, vy: (r * (ah - ov) - oy) / k, vw: aw / k, vh: ah / k, px: o.margin, py: o.margin, k }], head: null, label: rowName(r) + (c + 1), r, c });
  }
  return { mode: "tile", scene: sc, W, H, k, cols, rows, ov, pages, sizeMm: [Wc, Hc] };
}
/* the register flows down columns, newspaper fashion, and never splits a row */
function planList(sc, fit) {
  const n = sc.rows, rowH = sc.rowH, colW = sc.width, gut = 30 * sc.m.s;
  const slice = (a, b, x, y, k) => ({ vx: 0, vy: a * rowH, vw: colW, vh: (b - a) * rowH, px: x, py: y, k });
  if (fit === "one") {
    let best = null;
    for (const [W, H] of orients()) {
      const hh = o.title ? headH(W, H).full : 0, aw = W - 2 * o.margin, ah = H - 2 * o.margin - hh;
      for (let c = 1; c <= 14; c++) {
        const rpc = Math.ceil(n / c), w = c * colW + (c - 1) * gut, k = Math.min(aw / w, ah / (rpc * rowH));
        if (!best || k > best.k + 1e-9) best = { W, H, aw, hh, c, rpc, k, w };
        if (rpc === 1) break;
      }
    }
    const { W, H, aw, hh, c, rpc, k, w } = best, x0 = o.margin + (aw - w * k) / 2, panes = [];
    for (let j = 0; j < c; j++) { const a = j * rpc, b = Math.min(n, a + rpc); if (a < b) panes.push(slice(a, b, x0 + j * (colW + gut) * k, o.margin + hh, k)); }
    return { mode: "one", scene: sc, W, H, k, cols: 1, rows: 1, ov: 0, listCols: panes.length, pages: [{ panes, head: hh ? "full" : null, label: "" }] };
  }
  let best = null;
  for (const [W, H] of orients()) {
    const aw = W - 2 * o.margin, ah = H - 2 * o.margin, hd = headH(W, H);
    const k = Math.min((o.namePt / PT) / sc.m.nameSize, aw / colW);
    const cpp = Math.max(1, Math.floor((aw + gut * k) / ((colW + gut) * k)));
    const per = first => Math.max(1, Math.floor((ah - (o.title ? (first ? hd.full : hd.run) : 0)) / (rowH * k)));
    let left = n, count = 0;
    while (left > 0) { left -= cpp * per(count === 0); count++; }
    if (!best || count < best.count) best = { W, H, aw, ah, hd, k, cpp, per, count };
  }
  const { W, H, aw, hd, k, cpp, per } = best, pages = [];
  const used = Math.min(cpp, Math.ceil(n / per(true)));
  const x0 = o.margin + Math.max(0, aw - (used * colW + (used - 1) * gut) * k) / 2;
  let i = 0;
  while (i < n) {
    const first = pages.length === 0, hh = o.title ? (first ? hd.full : hd.run) : 0, rpc = per(first), panes = [];
    for (let j = 0; j < cpp && i < n; j++) { const b = Math.min(n, i + rpc); panes.push(slice(i, b, x0 + j * (colW + gut) * k, o.margin + hh, k)); i = b; }
    pages.push({ panes, head: o.title ? (first ? "full" : "run") : null, label: String(pages.length + 1) });
  }
  return { mode: "pages", scene: sc, W, H, k, cols: 1, rows: pages.length, ov: 0, listCols: cpp, pages };
}

/* what goes in the margins, in millimetres */
function headItems(pl, page, i) {
  if (!page.head) return [];
  const hd = headH(pl.W, pl.H), x = o.margin, pal = pl.pal;
  if (page.head === "full") return [T("head", titleText(), x, o.margin + hd.ts * 0.8, hd.ts, pal.ink), T("meta", subtitleText(pl.scene), x, o.margin + hd.ts + hd.ss * 1.45, hd.ss, pal.muted)];
  return [T("meta", `${titleText()}  ·  register`, x, o.margin + hd.ss, hd.ss, pal.muted), T("meta", `page ${i + 1} of ${pl.pages.length}`, pl.W - o.margin, o.margin + hd.ss, hd.ss, pal.muted, { anchor: "end" })];
}
function markItems(pl, page, i) {
  const items = [], m = o.margin, W = pl.W, H = pl.H, col = pl.pal.faint, sw = 0.22, size = U.clamp(m * 0.3, 2.4, 3);
  if (pl.mode === "pages" && pl.pages.length > 1 && m >= 5 && o.marks) items.push(T("meta", `${i + 1}`, W / 2, H - m * 0.45, size, col, { anchor: "middle" }));
  if (pl.mode !== "tile" || !o.marks || pl.pages.length < 2) return items;
  const len = Math.min(5, m * 0.6), gap = Math.min(1.5, m * 0.2);
  if (m >= 3) for (const [cx, cy, sx, sy] of [[m, m, -1, -1], [W - m, m, 1, -1], [m, H - m, -1, 1], [W - m, H - m, 1, 1]]) {
    items.push({ k: "line", x1: cx + sx * gap, y1: cy, x2: cx + sx * (gap + len), y2: cy, stroke: col, sw });
    items.push({ k: "line", x1: cx, y1: cy + sy * gap, x2: cx, y2: cy + sy * (gap + len), stroke: col, sw });
  }
  if (pl.ov > 0 && m >= 4) {
    const acc = pl.pal.accent;
    const vt = x => { items.push({ k: "line", x1: x, y1: m * 0.3, x2: x, y2: m * 0.85, stroke: acc, sw }); items.push({ k: "line", x1: x, y1: H - m * 0.85, x2: x, y2: H - m * 0.3, stroke: acc, sw }); };
    const hz = y => { items.push({ k: "line", x1: m * 0.3, y1: y, x2: m * 0.85, y2: y, stroke: acc, sw }); items.push({ k: "line", x1: W - m * 0.85, y1: y, x2: W - m * 0.3, y2: y, stroke: acc, sw }); };
    if (page.c < pl.cols - 1) vt(W - m - pl.ov);
    if (page.c > 0) vt(m + pl.ov);
    if (page.r < pl.rows - 1) hz(H - m - pl.ov);
    if (page.r > 0) hz(m + pl.ov);
  }
  if (m >= 5) items.push(T("meta", `${titleText()}  ·  sheet ${page.label}, ${i + 1} of ${pl.pages.length}  ·  ${pl.rows} down and ${pl.cols} across`, m, H - m * 0.4, size, col));
  return items;
}

/* ── drawing: SVG ──────────────────────────────────────────────────────── */
const f = v => (Math.round(v * 1000) / 1000).toString();
function svgItems(parent, items) {
  for (const it of items) {
    let e;
    if (it.k === "g") { e = U.s("g", { transform: `translate(${f(it.x || 0)},${f(it.y || 0)})${it.rot ? ` rotate(${f(it.rot)})` : ""}` }); svgItems(e, it.items); }
    else if (it.k === "text") {
      e = U.s("text", { x: f(it.x), y: f(it.y), "font-family": it.family === "sans" ? C.fonts.sans : C.fonts.serif, "font-size": f(it.size), "font-weight": it.weight && it.weight !== 400 ? it.weight : null, "font-style": it.style && it.style !== "normal" ? it.style : null, "text-anchor": it.anchor && it.anchor !== "start" ? it.anchor : null, fill: it.fill });
      e.textContent = it.t;
    } else {
      const paint = { fill: it.fill || "none", stroke: it.stroke || null, "stroke-width": it.stroke ? f(it.sw) : null, "stroke-dasharray": it.dash ? it.dash.map(f).join(" ") : null, "stroke-linecap": it.stroke ? (it.cap || "round") : null, "stroke-linejoin": it.stroke ? "round" : null };
      if (it.k === "path") e = U.s("path", Object.assign({ d: it.d }, paint));
      else if (it.k === "circle") e = U.s("circle", Object.assign({ cx: f(it.cx), cy: f(it.cy), r: f(it.r) }, paint));
      else if (it.k === "rect") e = U.s("rect", Object.assign({ x: f(it.x), y: f(it.y), width: f(it.w), height: f(it.h), rx: it.rx ? f(it.rx) : null }, paint));
      else if (it.k === "line") e = U.s("line", Object.assign({ x1: f(it.x1), y1: f(it.y1), x2: f(it.x2), y2: f(it.y2) }, paint));
    }
    if (e) parent.append(e);
  }
}
/* one sheet as SVG. With `ref`, the drawing is borrowed from an element already in the page (the preview); without, it is written in full (files, printing). */
function pageSvg(pl, page, i, ref) {
  const W = pl.W, H = pl.H, id = "pr" + (++uid);
  const svg = U.s("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: `0 0 ${f(W)} ${f(H)}`, width: f(W) + "mm", height: f(H) + "mm" });
  const defs = U.s("defs"); svg.append(defs);
  svg.append(U.s("rect", { x: 0, y: 0, width: f(W), height: f(H), fill: pl.pal.paper }));
  page.panes.forEach((pn, j) => {
    const cid = `${id}c${j}`;
    defs.append(U.s("clipPath", { id: cid }, U.s("rect", { x: f(pn.px), y: f(pn.py), width: f(pn.vw * pn.k), height: f(pn.vh * pn.k) })));
    const inner = U.s("g", { transform: `translate(${f(pn.px - pn.vx * pn.k)},${f(pn.py - pn.vy * pn.k)}) scale(${f(pn.k)})` });
    if (ref) inner.append(U.s("use", { href: "#" + ref }));
    else svgItems(inner, pl.scene.items);
    svg.append(U.s("g", { "clip-path": `url(#${cid})` }, inner));
  });
  svgItems(svg, headItems(pl, page, i).concat(markItems(pl, page, i)));
  return svg;
}

/* ── drawing: canvas ───────────────────────────────────────────────────── */
function drawItems(ctx, items) {
  for (const it of items) {
    if (it.k === "g") { ctx.save(); ctx.translate(it.x || 0, it.y || 0); if (it.rot) ctx.rotate(it.rot * Math.PI / 180); drawItems(ctx, it.items); ctx.restore(); continue; }
    if (it.k === "text") {
      ctx.font = U.font(it.size, it); ctx.fillStyle = it.fill;
      ctx.textAlign = it.anchor === "middle" ? "center" : it.anchor === "end" ? "right" : "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(it.t, it.x, it.y); continue;
    }
    const p = it.k === "path" ? new Path2D(it.d) : new Path2D();
    if (it.k === "circle") p.arc(it.cx, it.cy, it.r, 0, Math.PI * 2);
    else if (it.k === "rect") { if (it.rx && p.roundRect) p.roundRect(it.x, it.y, it.w, it.h, it.rx); else p.rect(it.x, it.y, it.w, it.h); }
    else if (it.k === "line") { p.moveTo(it.x1, it.y1); p.lineTo(it.x2, it.y2); }
    if (it.fill) { ctx.fillStyle = it.fill; ctx.fill(p); }
    if (it.stroke && it.sw > 0) { ctx.lineWidth = it.sw; ctx.strokeStyle = it.stroke; ctx.setLineDash(it.dash || []); ctx.lineCap = it.cap || "round"; ctx.lineJoin = "round"; ctx.stroke(p); ctx.setLineDash([]); }
  }
}
function drawPage(ctx, pl, page, i, ppm, y0) {
  ctx.setTransform(ppm, 0, 0, ppm, 0, -y0);
  ctx.fillStyle = pl.pal.paper; ctx.fillRect(0, 0, pl.W, pl.H);
  for (const pn of page.panes) {
    ctx.save();
    ctx.beginPath(); ctx.rect(pn.px, pn.py, pn.vw * pn.k, pn.vh * pn.k); ctx.clip();
    ctx.translate(pn.px - pn.vx * pn.k, pn.py - pn.vy * pn.k); ctx.scale(pn.k, pn.k);
    drawItems(ctx, pl.scene.items);
    ctx.restore();
  }
  drawItems(ctx, headItems(pl, page, i).concat(markItems(pl, page, i)));
}
/* keep every sheet inside what a browser canvas will hold */
function dpiFor(pl) {
  const inW = pl.W / 25.4, inH = pl.H / 25.4;
  return Math.max(72, Math.floor(Math.min(+o.dpi || 200, Math.sqrt(110e6 / (inW * inH)), 16000 / Math.max(inW, inH))));
}
const tick = () => new Promise(r => setTimeout(r, 0));
const toBlob = (cv, type, q) => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("The browser could not draw this sheet.")), type, q));

/* ── PDF: each sheet is a stack of JPEG strips ─────────────────────────── */
async function makePdf(pl, onStep) {
  const dpi = dpiFor(pl), pxW = Math.round(pl.W / 25.4 * dpi), pxH = Math.round(pl.H / 25.4 * dpi), STRIP = 2048, OVER = 2;
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  put("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
  cv.width = pxW;
  const ptW = pl.W * PT, ptH = pl.H * PT, sy = ptH / pxH;
  let next = 4; const kids = [];
  for (let i = 0; i < pl.pages.length; i++) {
    onStep(i);
    const strips = [];
    for (let y0 = 0; y0 < pxH; y0 += STRIP) {
      const hgt = Math.min(STRIP + OVER, pxH - y0);
      cv.height = hgt;
      drawPage(ctx, pl, pl.pages[i], i, dpi / 25.4, y0);
      const blob = await toBlob(cv, "image/jpeg", 0.92);
      strips.push({ y0, h: hgt, bytes: new Uint8Array(await blob.arrayBuffer()) });
      await tick();
    }
    const pageNo = next++, contentNo = next++, imgs = strips.map(() => next++);
    kids.push(pageNo);
    const cs = strips.map((s, j) => `q ${f(ptW)} 0 0 ${f(s.h * sy)} 0 ${f(ptH - (s.y0 + s.h) * sy)} cm /Im${j} Do Q\n`).join("");
    offs[pageNo] = len;
    put(`${pageNo} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(ptW)} ${f(ptH)}] /Resources << /XObject << ${imgs.map((n, j) => `/Im${j} ${n} 0 R`).join(" ")} >> >> /Contents ${contentNo} 0 R >>\nendobj\n`);
    offs[contentNo] = len;
    put(`${contentNo} 0 obj\n<< /Length ${enc.encode(cs).length} >>\nstream\n${cs}endstream\nendobj\n`);
    strips.forEach((s, j) => {
      offs[imgs[j]] = len;
      put(`${imgs[j]} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${s.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${s.bytes.length} >>\nstream\n`);
      put(s.bytes); put("\nendstream\nendobj\n");
    });
  }
  const d = new Date(), z = n => String(n).padStart(2, "0");
  offs[1] = len; put("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offs[2] = len; put(`2 0 obj\n<< /Type /Pages /Kids [${kids.map(n => n + " 0 R").join(" ")}] /Count ${kids.length} >>\nendobj\n`);
  offs[3] = len; put(`3 0 obj\n<< /Title ${pdfText(fileTitle())} /Creator ${pdfText(titleText())} /CreationDate (D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}) >>\nendobj\n`);
  const xref = len;
  let x = `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let n = 1; n < next; n++) x += String(offs[n]).padStart(10, "0") + " 00000 n \n";
  put(x);
  put(`trailer\n<< /Size ${next} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
const pdfText = s => "<FEFF" + Array.from(String(s), ch => {
  const c = ch.codePointAt(0);
  if (c <= 0xffff) return c.toString(16).padStart(4, "0");
  const v = c - 0x10000; return (0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16);
}).join("").toUpperCase() + ">";

/* ── files ─────────────────────────────────────────────────────────────── */
const slug = s => U.norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
function fileTitle() {
  if (o.chart === "line") { const p = A.model.get(o.person); return `${titleText()}: the line of ${p ? M.name(M.anchor(p), lang()) : ""}`; }
  return `${titleText()}: ${{ tree: "tree", fan: "fan", list: "register" }[o.chart]}`;
}
function fileName(ext) {
  const fam = slug(U.T(C.family.surname, U.primary)) || "family";
  let what = { tree: "tree", fan: "fan", list: "register" }[o.chart] || "tree";
  if (o.chart === "line") { const p = A.model.get(o.person); what = "line-of-" + (slug(p ? M.given(M.anchor(p), U.primary) : "") || "one-person"); }
  const size = plan && plan.pages.length > 1 ? `${o.paper}-${plan.pages.length}-sheets` : o.paper;
  return `${fam}-family-${what}-${size}.${ext}`;
}
/* one vector drawing: the single sheet, or the whole chart at the size the sheets would make */
function posterPlan() {
  if (plan.pages.length === 1) return plan;
  if (plan.mode === "pages") { const keep = o.fit; o.fit = "one"; const one = makePlan(); o.fit = keep; return one; }
  const sc = plan.scene, k = plan.k, m = o.margin;
  return Object.assign({}, plan, { mode: "one", W: sc.width * k + 2 * m, H: sc.height * k + 2 * m, cols: 1, rows: 1, pages: [{ panes: [{ vx: 0, vy: 0, vw: sc.width, vh: sc.height, px: m, py: m, k }], head: null, label: "" }] });
}
function svgFile() {
  const pl = posterPlan(), svg = pageSvg(pl, pl.pages[0], 0, null);
  svg.insertBefore(U.s("style", {}, `@import url("${C.fonts.stylesheet}");`), svg.firstChild);
  svg.insertBefore(U.s("title", {}, fileTitle()), svg.firstChild);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
}
async function pngFile() {
  const pl = plan, dpi = dpiFor(pl), cv = document.createElement("canvas");
  cv.width = Math.round(pl.W / 25.4 * dpi); cv.height = Math.round(pl.H / 25.4 * dpi);
  drawPage(cv.getContext("2d"), pl, pl.pages[0], 0, dpi / 25.4, 0);
  return toBlob(cv, "image/png");
}
async function save(kind) {
  if (busy || !plan) return;
  busy = true; sync();
  const say = t => { const s = el && el.querySelector(".st-status"); if (s) s.textContent = t; };
  try {
    await document.fonts.ready;
    let data, name;
    if (kind === "pdf") { data = await makePdf(plan, i => say(plan.pages.length > 1 ? `Drawing sheet ${i + 1} of ${plan.pages.length}…` : "Drawing the sheet…")); name = fileName("pdf"); }
    else if (kind === "svg") { data = svgFile(); name = fileName("svg"); }
    else { say("Drawing the picture…"); data = await pngFile(); name = fileName("png"); }
    say("Handing the file over…");
    const r = await S.saveFile(name, data, kind === "pdf" ? "application/pdf" : kind === "svg" ? "image/svg+xml" : "image/png");
    say(r === "declined" ? "Not saved." : `Saved ${name}.`);
  } catch (e) {
    console.error(e);
    say(e && (e.code === "unavailable" || e.code === "not_granted") ? "Downloads are not available in this view." : e && e.code === "rate_limited" ? "A save is already waiting for an answer. Try again in a moment." : "That file could not be made. Try a smaller sheet or less detail.");
  } finally { busy = false; sync(); }
}
/* outside claude.ai the browser can print the sheets directly */
function printNow() {
  if (!plan || S.inClaude) return;
  const holder = h("div", { id: "print-root" });
  const style = h("style", { text: `@page { size: ${f(plan.W)}mm ${f(plan.H)}mm; margin: 0 } @media print { body > *:not(#print-root) { display: none !important } #print-root { display: block !important } #print-root svg { display: block; width: ${f(plan.W)}mm; height: ${f(plan.H)}mm; break-after: page; page-break-after: always } }` });
  plan.pages.forEach((pg, i) => holder.append(pageSvg(plan, pg, i, null)));
  document.head.append(style); document.body.append(holder);
  const done = () => { holder.remove(); style.remove(); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => { try { window.print(); } catch (e) { done(); } setTimeout(done, 60000); }, 80);
}

/* ── the print room ────────────────────────────────────────────────────── */
PR.open = (over = {}) => {
  if (!A.model || !A.model.root) return;
  if (el) PR.close();
  opener = document.activeElement;
  o = initial(over);
  el = h("div", { class: "studio", role: "dialog", "aria-modal": "true", "aria-labelledby": "st-title" });
  el.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); PR.close(); } });
  document.body.append(el); document.body.classList.add("studio-open");
  build();
  requestAnimationFrame(() => { refresh(); const f0 = el.querySelector(".st-close"); if (f0) f0.focus(); });
};
PR.close = () => {
  if (!el) return;
  el.remove(); el = null; plan = null; document.body.classList.remove("studio-open");
  if (opener && opener.focus) opener.focus();
};
PR.refresh = () => { if (el) refresh(); };
window.addEventListener("resize", U.debounce(() => { if (el && plan) preview(); }, 120));

const later = U.debounce(() => refresh(), 120);
/* a choice redraws the controls (some appear or go) and the sheets; typing a number only redraws the sheets */
function set(key, val, typing) { o[key] = val; remember(); if (typing) later(); else { build(); refresh(); } }

function build() {
  const who = o.person && A.model.get(o.person), whoName = who ? M.name(M.anchor(who), lang()) : "";
  const top = h("header", { class: "st-top" },
    h("h2", { id: "st-title", text: "Print and download" }),
    h("p", { class: "st-sum", id: "st-sum" }),
    h("button", { type: "button", class: "icon-btn st-close", "aria-label": "Close", title: "Close", onclick: PR.close }, U.icon("close")));
  const controls = h("form", { class: "st-controls", onsubmit: e => e.preventDefault() });
  const charts = [
    ["tree", "Tree", "Generations from left to right"],
    ["fan", "Fan", "The founder in the middle, each generation a ring"],
    ["list", "Register", "Everyone in order, in columns"],
    ["line", "One line", who ? `${whoName}, back to the founder, on one page` : "Pick someone in the tree first"]
  ];
  controls.append(group("What to print", h("div", { class: "st-charts", role: "radiogroup", "aria-label": "What to print" }, charts.map(([v, t, note]) => {
    const dis = v === "line" && !who, id = "st-c-" + v;
    const r = h("input", { type: "radio", name: "st-chart", id, value: v, checked: o.chart === v, disabled: dis, onchange: () => set("chart", v) });
    return h("label", { class: "st-chart" + (dis ? " off" : ""), for: id }, r, h("span", { class: "st-c-t", text: t }), h("span", { class: "st-c-n", text: note }));
  }))));
  if (o.chart !== "line") {
    const g = group("Who", seg("st-scope", [["all", "Everyone"], ["shown", "As on screen"]], o.scope, v => set("scope", v)),
      h("p", { class: "hint", text: o.scope === "shown" ? (A.state.trace ? "Only the line you are tracing." : "Folded branches stay folded.") : "Every branch open." }));
    if (who) g.append(check("st-mark", `Mark the line of ${whoName}`, o.mark, v => set("mark", v)));
    controls.append(g);
  }
  controls.append(group("Look",
    select("st-theme", "Colours", Object.entries(C.themes).map(([k, t]) => [k, t.name]), o.theme, v => set("theme", v)),
    seg("st-lines", Object.entries(C.lines).map(([k, l]) => [k, l.name]), o.lines, v => set("lines", v), "Lines"),
    check("st-ink", "Save ink: white paper", o.saveInk, v => set("saveInk", v))));
  controls.append(group("Paper",
    select("st-paper", "Sheet", Object.entries(C.papers).map(([k, [a, b]]) => [k, `${k}  (${fmtMm(Math.min(a, b))} × ${fmtMm(Math.max(a, b))} mm)`]), o.paper, v => set("paper", v)),
    seg("st-orient", [["auto", "Best fit"], ["portrait", "Portrait"], ["landscape", "Landscape"]], o.orientation, v => set("orientation", v), "Turn")));
  if (o.chart !== "line") {
    const g = group("Size", seg("st-fit", [["one", "Fit on one sheet"], ["tile", "Across sheets"]], o.fit, v => set("fit", v)));
    if (o.fit === "tile") {
      g.append(num("st-pt", "Name size, points", o.namePt, 5, 28, 1, v => set("namePt", v, true)));
      if (o.chart !== "list") g.append(num("st-ov", "Overlap for taping, mm", o.overlap, 0, 30, 1, v => set("overlap", v, true)));
    }
    controls.append(g);
  }
  const det = group("Details", check("st-title-c", "Title and date", o.title, v => set("title", v)));
  if (o.fit === "tile" && o.chart !== "line") det.append(check("st-marks", o.chart === "list" ? "Page numbers" : "Sheet labels and trim marks", o.marks, v => set("marks", v)));
  det.append(h("div", { class: "pair" },
    num("st-margin", "Margin, mm", o.margin, 0, 40, 1, v => set("margin", v, true)),
    select("st-dpi", "Detail", [["150", "Draft, 150 dpi"], ["200", "Fine, 200 dpi"], ["300", "Finest, 300 dpi"]], String(o.dpi), v => set("dpi", +v))));
  controls.append(det);

  const can = S.canSave();
  const acts = h("div", { class: "st-acts" },
    h("button", { type: "button", class: "btn primary", disabled: !can, onclick: () => save("pdf") }, U.icon("down"), h("span", { text: "Download PDF" })),
    h("div", { class: "row" },
      h("button", { type: "button", class: "btn quiet", disabled: !can, onclick: () => save("svg"), title: "A vector drawing for print shops and editing" }, h("span", { text: "SVG" })),
      h("button", { type: "button", class: "btn quiet st-png", disabled: !can, onclick: () => save("png"), title: "A picture to send on a phone" }, h("span", { text: "Picture" })),
      S.inClaude ? null : h("button", { type: "button", class: "btn quiet", onclick: printNow }, U.icon("print"), h("span", { text: "Print" }))),
    h("p", { class: "st-status hint", role: "status", text: can ? "" : "Downloads are not available in this view." }));
  controls.append(acts);
  const view = h("div", { class: "st-preview", "aria-label": "Preview of the sheets" }, h("div", { class: "st-sheets" }));
  const keep = el.querySelector(".st-controls"), scroll = keep ? keep.scrollTop : 0, focusId = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : null;
  el.replaceChildren(top, h("div", { class: "st-body" }, controls, view));
  controls.scrollTop = scroll;
  if (focusId) { const f0 = el.querySelector("#" + CSS.escape(focusId)); if (f0) f0.focus({ preventScroll: true }); }
  if (plan) { summary(); sync(); }
}
const fmtMm = v => (Math.round(v * 10) / 10).toString();
function group(title, ...kids) { return h("fieldset", { class: "st-group" }, h("legend", { text: title }), kids.flat().filter(Boolean)); }
function seg(id, options, value, onPick, label) {
  const s = h("div", { class: "seg", role: "group", "aria-label": label || id, id }, options.map(([v, t]) => h("button", { type: "button", id: `${id}-${v}`, "aria-pressed": String(String(v) === String(value)), text: t, onclick: () => onPick(v) })));
  return label ? h("div", { class: "f" }, h("span", { class: "f-label", text: label }), s) : s;
}
function check(id, label, value, onSet) {
  const c = h("input", { type: "checkbox", id, checked: !!value });
  c.addEventListener("change", () => onSet(c.checked));
  return h("label", { class: "check", for: id }, c, h("span", { text: label }));
}
function select(id, label, options, value, onSet) {
  const s = h("select", { id }, options.map(([v, t]) => h("option", { value: v, text: t, selected: String(v) === String(value) })));
  s.addEventListener("change", () => onSet(s.value));
  return h("label", { class: "f", for: id }, h("span", { class: "f-label", text: label }), s);
}
function num(id, label, value, min, max, step, onSet) {
  const i = h("input", { type: "number", id, min, max, step, value: String(value), inputmode: "decimal" });
  i.addEventListener("input", () => { const v = parseFloat(i.value); if (isFinite(v) && v >= min && v <= max) onSet(v); });
  i.addEventListener("change", () => { const v = parseFloat(i.value); const c = U.clamp(isFinite(v) ? v : value, min, max); i.value = String(c); onSet(c); });
  return h("label", { class: "f", for: id }, h("span", { class: "f-label", text: label }), i);
}
function sync() { if (!el) return; el.querySelectorAll(".st-acts button").forEach(b => { b.disabled = busy || !S.canSave() && !b.textContent.includes("Print"); }); el.classList.toggle("busy", busy); const png = el.querySelector(".st-png"); if (png) png.hidden = !plan || plan.pages.length > 1; }

function refresh() {
  try { plan = makePlan(); } catch (e) { console.error(e); plan = null; }
  summary(); preview(); sync();
}
function summary() {
  const s = el && el.querySelector("#st-sum"); if (!s) return;
  if (!plan) { s.textContent = "Nothing to print yet."; return; }
  const pt = plan.nameMm * PT, ptT = pt >= 9.5 ? Math.round(pt) : Math.round(pt * 10) / 10;
  const turn = plan.W > plan.H ? "landscape" : "portrait", n = plan.pages.length;
  let t;
  if (n === 1) t = `One sheet of ${o.paper}, ${turn}.${o.chart === "line" ? "" : ` Names print at ${ptT} pt.`}`;
  else if (plan.mode === "pages") t = `${n} pages of ${o.paper}, ${turn}, ${plan.listCols > 1 ? `${plan.listCols} columns to a page` : "one column to a page"}. Names print at ${ptT} pt.`;
  else t = `${n} sheets of ${o.paper}, ${turn}: ${plan.cols} across and ${plan.rows} down. Names print at ${ptT} pt. Taped together it is ${cm(plan.sizeMm[0])} by ${cm(plan.sizeMm[1])}.`;
  if (o.chart !== "line" && pt < 5.5) t += n === 1 ? " That is small to read: try a larger sheet, or spread it across sheets." : " That is small to read.";
  if (n > 60) t += " That is a lot of paper; a larger name size is not needed to read it.";
  s.textContent = t;
}
const cm = mm => mm >= 1000 ? `${(Math.round(mm / 10) / 100).toString()} m` : `${Math.round(mm / 10)} cm`;
function preview() {
  const box = el && el.querySelector(".st-sheets"), pv = el && el.querySelector(".st-preview");
  if (!box || !pv) return;
  box.replaceChildren();
  if (!plan) return;
  const holder = U.s("svg", { class: "st-holder", width: 0, height: 0, "aria-hidden": "true", focusable: "false" });
  const g = U.s("g", { id: "st-scene" }); svgItems(g, plan.scene.items);
  holder.append(U.s("defs", {}, g)); box.append(holder);
  const n = plan.pages.length, tile = plan.mode === "tile";
  const availW = Math.max(200, pv.clientWidth - 56), availH = Math.max(200, pv.clientHeight - 56);
  const cols = tile ? plan.cols : n === 1 ? 1 : Math.max(1, Math.min(n, Math.floor(availW / 230)));
  const rows = Math.ceil(n / cols), gap = tile ? 6 : 18;
  let ppm = (availW - gap * (cols - 1)) / (cols * plan.W);
  if (tile || n === 1) ppm = Math.min(ppm, (availH - gap * (rows - 1) - (n > 1 ? rows * 22 : 0)) / (rows * plan.H));
  ppm = Math.max(ppm, n === 1 ? 0.4 : 0.22);
  const sw = plan.W * ppm, sh = plan.H * ppm;
  box.style.gridTemplateColumns = `repeat(${cols}, ${Math.floor(sw)}px)`;
  box.style.gap = `${gap}px`;
  plan.pages.forEach((pg, i) => {
    const svg = pageSvg(plan, pg, i, "st-scene");
    svg.setAttribute("width", Math.floor(sw)); svg.setAttribute("height", Math.floor(sh));
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", n > 1 ? `Sheet ${pg.label}` : "The sheet");
    box.append(h("figure", { class: "st-sheet" }, svg, n > 1 ? h("figcaption", { text: tile ? pg.label : `Page ${pg.label}` }) : null));
  });
}
})();
