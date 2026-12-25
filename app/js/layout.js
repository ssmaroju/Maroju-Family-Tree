/* Where everything goes: the tree (generations left to right), the register (one row
   per person) and the fan (generations as rings). Screen and print share these. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG, M = FT.model;
const L = FT.layout = {};

L.metrics = (o = {}) => {
  const s = U.clamp(+o.textSize || 1, 0.8, 1.6);
  const nameSize = 16 * s, subSize = 14 * s, metaSize = 13 * s;
  const screenW = !o.forPrint && typeof window !== "undefined" ? window.innerWidth : 1200;
  const coarse = !o.forPrint && typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const baseIndent = screenW < 480 ? 14 : screenW < 740 ? 18 : 24;
  const baseRow = coarse ? 42 : 36;
  return {
    s, nameSize, subSize, metaSize,
    nameFont: U.font(nameSize, { weight: 600 }),
    phFont: U.font(nameSize, { weight: 500, style: "italic" }),
    altFont: U.font(subSize, { weight: 500 }),
    spFont: U.font(subSize, { style: "italic" }),
    metaFont: U.font(metaSize, { family: "sans" }),
    badgeFont: U.font(metaSize, { weight: 500, family: "sans" }),
    lineH: 21 * s, subH: 18 * s,
    glyph: 8.5 * s, gap: 9 * s, span: 76 * s, pad: 36 * s, sib: 10 * s, cousin: 18 * s,
    row: Math.round(baseRow * s), indent: Math.round(baseIndent * s)
  };
};

/* the lines of text beside a person: name, the name in a second script, spouses, years */
L.lines = (p, o, m) => {
  const lang = o.names === "both" ? U.primary : (o.names || U.primary);
  const nm = M.name(p, lang);
  const out = [{ t: nm, font: p.placeholder ? m.phFont : m.nameFont, kind: "name", size: m.nameSize, h: m.lineH }];
  if (o.names === "both") for (const l of U.langs) {
    if (l === lang) continue;
    const alt = M.nameIn(p, l);
    if (alt && alt !== nm) out.push({ t: alt, font: m.altFont, kind: "alt", size: m.subSize, h: m.subH });
  }
  if (o.spouses !== false && p.spouses.length) {
    const parts = p.spouses.map(s => ({ id: s.id, t: M.name(s, lang) }));
    let x = U.measure("& ", m.spFont); const segs = [];
    parts.forEach((q, i) => { const w = U.measure(q.t, m.spFont); segs.push({ id: q.id, x0: x, x1: x + w }); x += w + (i < parts.length - 1 ? U.measure(" · ", m.spFont) : 0); });
    out.push({ t: "& " + parts.map(q => q.t).join(" · "), font: m.spFont, kind: "spouse", size: m.subSize, h: m.subH, segs });
  }
  if (o.lifespans !== false) { const ls = M.lifespan(p); if (ls) out.push({ t: ls, font: m.metaFont, kind: "meta", size: m.metaSize, h: m.subH }); }
  return out;
};

/* line weight: heavier where more of the family descends, like a branch */
L.weight = (p, maxDesc, m, style) => {
  const cfg = C.lines[style] || C.lines.branch;
  if (style !== "branch") return (cfg.width || 1) * Math.max(0.85, m.s);
  return (cfg.min + (cfg.max - cfg.min) * Math.pow((p.desc + 1) / (maxDesc + 1), 0.55)) * m.s;
};

/* ── connector shapes ──────────────────────────────────────────────────── */
const N = 20;
const f2 = v => (Math.round(v * 100) / 100).toString();
/* A ribbon around a horizontal S-curve, width w0 at the start and w1 at the end. With B, the
   line runs straight from S to B first: lines leave a generation only once they are past its
   longest name, so no curve crosses a label. Always the same number of points, so a ribbon
   can grow smoothly out of a collapsed one. */
L.ribbon = (S, E, w0, w1, curve = 0.55, B = S) => {
  const k = Math.max(6, (E[0] - B[0]) * curve);
  const P1 = [B[0] + k, B[1]], P2 = [E[0] - k, E[1]];
  const pts = [[S[0], S[1], 1, 0]];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    const x = u * u * u * B[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * E[0];
    const y = u * u * u * B[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * E[1];
    const tx = 3 * u * u * (P1[0] - B[0]) + 6 * u * t * (P2[0] - P1[0]) + 3 * t * t * (E[0] - P2[0]);
    const ty = 3 * u * u * (P1[1] - B[1]) + 6 * u * t * (P2[1] - P1[1]) + 3 * t * t * (E[1] - P2[1]);
    pts.push([x, y, tx, ty]);
  }
  let total = 0; const cum = [0];
  for (let i = 1; i < pts.length; i++) { total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(total); }
  const left = [], right = [];
  pts.forEach(([x, y, tx, ty], i) => {
    const len = Math.hypot(tx, ty) || 1, nx = -ty / len, ny = tx / len;
    const hw = (w0 + (w1 - w0) * (total ? cum[i] / total : 0)) / 2;
    left.push(f2(x + nx * hw) + "," + f2(y + ny * hw));
    right.push(f2(x - nx * hw) + "," + f2(y - ny * hw));
  });
  return "M" + left.join("L") + "L" + right.reverse().join("L") + "Z";
};
L.curve = (S, E, curve = 0.55, B = S) => {
  const k = Math.max(6, (E[0] - B[0]) * curve);
  return `M${f2(S[0])},${f2(S[1])}L${f2(B[0])},${f2(B[1])}C${f2(B[0] + k)},${f2(B[1])} ${f2(E[0] - k)},${f2(E[1])} ${f2(E[0])},${f2(E[1])}`;
};
/* square corners, the shared upright just before the children */
L.bracket = (S, E, r, bus) => {
  const xm = Math.max(S[0] + 2, bus);
  const dy = E[1] - S[1], sy = dy < 0 ? -1 : 1;
  const rr = Math.max(0, Math.min(r, Math.abs(dy) / 2, (xm - S[0]) / 2, (E[0] - xm) / 2));
  return `M${f2(S[0])},${f2(S[1])}H${f2(xm - rr)}Q${f2(xm)},${f2(S[1])} ${f2(xm)},${f2(S[1] + sy * rr)}V${f2(E[1] - sy * rr)}Q${f2(xm)},${f2(E[1])} ${f2(xm + rr)},${f2(E[1])}H${f2(E[0])}`;
};
/* the same structure squashed to a point, so a line can grow out of its parent */
L.collapsed = (style, P) => style === "branch" ? L.ribbon(P, [P[0] + 0.01, P[1]], 0, 0, 0.55, P) : style === "bracket" ? L.bracket(P, P, 0, P[0]) : L.curve(P, [P[0] + 0.01, P[1]], 0.55, P);
L.filled = style => style === "branch";

/* ── the tree: generations as columns ──────────────────────────────────── */
L.tree = (vroot, o, model) => {
  const m = L.metrics(o);
  vroot.each(n => {
    const p = n.data.p;
    n.lines = L.lines(p, o, m);
    n.nameW = U.measure(n.lines[0].t, n.lines[0].font);
    n.badge = n.data.hidden ? `+${n.data.hidden}` : "";
    n.badgeW = n.badge ? U.measure(n.badge, m.badgeFont) + 9 * m.s : 0;
    n.blockW = Math.max(n.nameW + n.badgeW, ...n.lines.slice(1).map(l => U.measure(l.t, l.font)));
    n.blockH = n.lines.reduce((a, l) => a + l.h, 0);
  });
  const colW = [];
  vroot.each(n => { colW[n.depth] = Math.max(colW[n.depth] || 0, n.blockW); });
  const colX = [m.pad + m.glyph];
  for (let d = 1; d < colW.length; d++) colX[d] = colX[d - 1] + m.glyph / 2 + m.gap + colW[d - 1] + m.span;
  d3.tree().nodeSize([1, 1]).separation((a, b) => (a.blockH + b.blockH) / 2 + (a.parent === b.parent ? m.sib : m.cousin))(vroot);
  let y0 = Infinity, y1 = -Infinity;
  vroot.each(n => { y0 = Math.min(y0, n.x - n.blockH / 2); y1 = Math.max(y1, n.x + n.blockH / 2); });
  const top = m.pad + 30 * m.s;
  const colRight = colX.map((x, d) => x + m.glyph / 2 + m.gap + colW[d]);
  vroot.each(n => {
    n.gx = colX[n.depth];
    n.busX = colRight[n.depth] + 8 * m.s;
    n.top = n.x - n.blockH / 2 - y0 + top;
    n.gy = n.top + n.lines[0].h / 2;
    n.lx = n.gx + m.glyph / 2 + m.gap;
    n.outX = n.lx + n.nameW + n.badgeW + 7 * m.s;
  });
  const last = colW.length - 1;
  const maxDesc = model.root ? model.root.desc : 1;
  const links = vroot.links().map(l => ({ id: l.target.data.p.id, s: l.source, t: l.target }));
  return {
    kind: "tree", m, nodes: vroot.descendants(), links, colX, maxDesc, root: vroot,
    width: colX[last] + m.glyph / 2 + m.gap + colW[last] + m.pad, height: y1 - y0 + top + m.pad,
    start: lk => [lk.s.outX, lk.s.gy],
    end: lk => [lk.t.gx - m.glyph / 2 - 2.5 * m.s, lk.t.gy]
  };
};
L.treeLink = (lay, lk, style, emph) => {
  const m = lay.m, S = lay.start(lk), E = lay.end(lk), B = [Math.min(Math.max(S[0], lk.s.busX), E[0] - 24 * m.s), S[1]];
  const w = L.weight(lk.t.data.p, lay.maxDesc, m, style) * (emph ? 1.6 : 1) + (emph ? 0.7 * m.s : 0);
  if (style === "branch") return { d: L.ribbon(S, E, w, w * C.lines.branch.taper, C.lines.branch.curve, B), w };
  if (style === "bracket") return { d: L.bracket(S, E, C.lines.bracket.radius * m.s, Math.max(B[0] + 6 * m.s, E[0] - 22 * m.s)), w };
  return { d: L.curve(S, E, C.lines.thread.curve, B), w };
};

/* ── the register: one row per person, indented by generation ──────────── */
L.list = (vroot, o, model) => {
  const m = L.metrics(o);
  const rows = [];
  vroot.eachBefore(n => rows.push(n));
  rows.forEach((n, i) => {
    n.row = i; n.ry = i * m.row + m.row / 2; n.rx = 22 * m.s + n.depth * m.indent;
    n.lines = L.lines(n.data.p, Object.assign({}, o, { lifespans: false }), m);
  });
  const maxDesc = model.root ? model.root.desc : 1;
  const links = [];
  for (const n of rows) for (const c of (n.children || [])) links.push({ id: c.data.p.id, s: n, t: c });
  return { kind: "list", m, nodes: rows, links, maxDesc, height: rows.length * m.row, width: 0 };
};
L.listLink = (lay, lk, style, emph) => {
  const m = lay.m, x = lk.s.rx, y0 = lk.s.ry + m.glyph / 2 + 2 * m.s, y = lk.t.ry, x1 = lk.t.rx - m.glyph / 2 - 3 * m.s;
  const r = Math.min(6 * m.s, (y - y0) / 2);
  const w = (style === "branch" ? Math.min(2.4 * m.s, L.weight(lk.t.data.p, lay.maxDesc, m, style) * 0.75) : (C.lines[style] || C.lines.thread).width * m.s) * (emph ? 1.8 : 1) + (emph ? 0.4 : 0);
  return { d: `M${f2(x)},${f2(y0)}V${f2(y - r)}Q${f2(x)},${f2(y)} ${f2(x + r)},${f2(y)}H${f2(x1)}`, w };
};

/* ── the fan: the founder in the middle, each generation a ring ────────── */
L.fan = (vroot, o, model) => {
  const m = L.metrics(o);
  const R0 = 82 * m.s, RW = 116 * m.s;
  vroot.count();
  d3.partition().size([2 * Math.PI, 1])(vroot);
  const depth = vroot.height;
  const R = R0 + depth * RW;
  const pad = 26 * m.s, cx = R + pad, cy = R + pad;
  const minScale = 0.6;
  vroot.each(n => {
    const p = n.data.p;
    n.a0 = n.x0; n.a1 = n.x1;
    n.r0 = n.depth ? R0 + (n.depth - 1) * RW : 0; n.r1 = n.depth ? n.r0 + RW : R0;
    n.mid = (n.a0 + n.a1) / 2;
    const all = L.lines(p, Object.assign({}, o, { lifespans: false }), m);
    n.lines = [];
    if (!n.depth) { placeCentre(n, all, m, R0); return; }
    const thick = RW - 16 * m.s, rm = (n.r0 + n.r1) / 2, arc = (n.a1 - n.a0) * rm - 10 * m.s;
    const tryFit = lines => {
      const w = Math.max(...lines.map(l => U.measure(l.t, l.font))) + (n.data.hidden ? U.measure(` +${n.data.hidden}`, m.badgeFont) : 0);
      const h = lines.reduce((a, l) => a + l.h, 0);
      const tan = Math.min(1, arc / w, thick / h), rad = Math.min(1, thick / w, arc / h);
      return tan >= rad ? { k: tan, orient: "tan", lines } : { k: rad, orient: "rad", lines };
    };
    let fit = tryFit(all);
    if (fit.k < minScale && all.length > 1) fit = tryFit(all.slice(0, 1));
    if (fit.k < minScale) {
      const hOK = fit.orient === "tan" ? thick >= m.lineH * minScale : arc >= m.lineH * minScale;
      const room = (fit.orient === "tan" ? arc : thick) / minScale;
      if (!hOK || room < 24 * m.s) return;
      const t = U.fitText(all[0].t, all[0].font, room);
      if (!t) return;
      fit = { k: minScale, orient: fit.orient, lines: [Object.assign({}, all[0], { t })] };
    }
    n.orient = fit.orient; n.k = fit.k;
    n.lines = fit.lines.map(l => Object.assign({}, l, { size: l.size * fit.k, h: l.h * fit.k, font: l.font.replace(/[\d.]+px/, (l.size * fit.k).toFixed(2) + "px") }));
  });
  return { kind: "fan", m, nodes: vroot.descendants(), root: vroot, R0, RW, R, cx, cy, width: 2 * cx, height: 2 * cy, maxDesc: model.root ? model.root.desc : 1 };
};
function placeCentre(n, all, m, R0) {
  const p = n.data.p, lang = U.primary;
  const given = M.given(p, lang), aka = U.T(p.knownAs, lang);
  const big = U.font(m.nameSize * 1.25, { weight: 600 });
  n.orient = "centre"; n.k = 1;
  n.lines = [{ t: given, font: big, kind: "name", size: m.nameSize * 1.25, h: m.lineH * 1.2 }];
  if (aka) n.lines.push({ t: U.fitText(aka, m.spFont, R0 * 1.7), font: m.spFont, kind: "spouse", size: m.subSize, h: m.subH });
  else if (all[1]) n.lines.push(Object.assign({}, all[1], { t: U.fitText(all[1].t, all[1].font, R0 * 1.7) }));
}
/* where a fan label sits: position and rotation in degrees (0 = upright) */
L.fanText = (lay, n) => {
  const rm = (n.r0 + n.r1) / 2, a = n.mid;
  const x = lay.cx + rm * Math.sin(a), y = lay.cy - rm * Math.cos(a);
  if (n.orient === "centre") return { x: lay.cx, y: lay.cy, rot: 0 };
  let deg = a * 180 / Math.PI;
  if (n.orient === "tan") { if (a > Math.PI / 2 && a < 3 * Math.PI / 2) deg -= 180; }
  else { deg -= 90; if (a > Math.PI) deg += 180; }
  return { x, y, rot: deg };
};
L.wedge = (lay, n, pad = 0.0025) => d3.arc()({ startAngle: n.a0, endAngle: n.a1, innerRadius: n.r0, outerRadius: n.r1 - 1.5, padAngle: n.depth ? pad : 0, padRadius: lay.R });
})();
