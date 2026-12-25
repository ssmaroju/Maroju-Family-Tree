/* The three ways of looking at the family on screen. Each view draws from the layouts in
   layout.js, keeps its own zoom and scroll, and reports clicks back to the app. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG, M = FT.model, L = FT.layout;
const V = FT.views = {};
const ease = d3.easePolyOut.exponent(5);   /* ease-out quint */

/* line-centre offsets for a stack of label lines; the first line's centre is 0 */
const stackY = lines => { const out = []; let y = -lines[0].h / 2; for (const l of lines) { out.push(y + l.h / 2); y += l.h; } return out; };
const base = (cy, size) => cy + size * 0.34;

/* behaviour every view shares: a scrolling stage that can be dragged and zoomed */
class Stage {
  constructor(app, kind) { this.app = app; this.kind = kind; this.scale = 1; this.first = true; this.prev = new Map(); this.traceKey = ""; this.hoverKey = ""; }
  mountStage(host, label) {
    this.host = host;
    this.stage = U.h("div", { class: `stage ${this.kind}-stage`, tabindex: "-1", role: "region", "aria-label": label });
    /* a marker past the drawing's far corner, so it can scroll out from under the person panel */
    this.spacer = U.h("div", { class: "spacer", "aria-hidden": "true" });
    this.stage.append(this.spacer);
    host.replaceChildren(this.stage);
    const st = this.stage; let drag = null;
    for (const ev of ["pointerdown", "wheel", "keydown", "touchstart"]) st.addEventListener(ev, () => { this.touched = true; }, { passive: true });
    st.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      if (e.target.closest(".node, .lrow, .wedge, button, a, input")) return;
      drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop, moved: false, id: e.pointerId };
    });
    st.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; try { st.setPointerCapture(e.pointerId); } catch (x) {} st.classList.add("dragging"); }
      if (drag.moved) { st.scrollLeft = drag.l - dx; st.scrollTop = drag.t - dy; }
    });
    const end = () => { if (!drag) return; if (drag.moved) { this.dragged = true; setTimeout(() => { this.dragged = false; }, 0); } st.classList.remove("dragging"); drag = null; };
    st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
    st.addEventListener("wheel", e => {
      if (!(e.ctrlKey || e.metaKey) || !this.zoomable) return;
      e.preventDefault();
      const r = st.getBoundingClientRect();
      this.zoomBy(Math.exp(-e.deltaY * 0.0085), { x: e.clientX - r.left, y: e.clientY - r.top });
    }, { passive: false });
    /* two-finger pinch-to-zoom on iPhone, Android, and iPad for Tree and Fan views */
    let pinch = null;
    const touchDist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const touchMid = (t, r) => ({ x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top });
    st.addEventListener("touchstart", e => {
      if (!this.zoomable || e.touches.length !== 2) return;
      const d = touchDist(e.touches);
      if (d < 8) return;
      const r = st.getBoundingClientRect(), mid = touchMid(e.touches, r);
      pinch = {
        d0: d, k0: this.scale,
        wx: (st.scrollLeft + mid.x) / this.scale,
        wy: (st.scrollTop + mid.y) / this.scale
      };
    }, { passive: true });
    st.addEventListener("touchmove", e => {
      if (!pinch || !this.zoomable || e.touches.length !== 2) return;
      e.preventDefault();
      const d = touchDist(e.touches);
      if (d < 8) return;
      const r = st.getBoundingClientRect(), mid = touchMid(e.touches, r);
      const k = U.clamp(pinch.k0 * (d / pinch.d0), 0.18, 2.6);
      this.scale = k; this.applySize();
      st.scrollLeft = pinch.wx * k - mid.x;
      st.scrollTop = pinch.wy * k - mid.y;
      this.app.zoomChanged(k);
      this.dragged = true;
    }, { passive: false });
    const endPinch = e => {
      if (!pinch) return;
      if (!e.touches || e.touches.length < 2) {
        pinch = null;
        setTimeout(() => { this.dragged = false; }, 80);
      }
    };
    st.addEventListener("touchend", endPinch, { passive: true });
    st.addEventListener("touchcancel", endPinch, { passive: true });
    st.addEventListener("click", e => {
      if (this.dragged) return;
      if (!e.target.closest(".node, .lrow, .wedge, button, a") && this.app.state.sel) this.app.select(null);
    });
  }
  get zoomable() { return this.kind !== "list"; }
  room() {
    if (!this.lay || !this.spacer) return;
    const k = this.kind === "list" ? 1 : this.scale, cover = this.app.panelCover(), below = this.app.panelBelow();
    this.spacer.style.transform = `translate(${Math.ceil((this.lay.width || 0) * k + cover)}px, ${Math.ceil(this.lay.height * k + below + (this.kind === "list" ? 32 : 0))}px)`;
  }
  setScale(k, anchor) {
    const st = this.stage, old = this.scale;
    k = U.clamp(k, 0.18, 2.6);
    const ax = anchor ? anchor.x : st.clientWidth / 2, ay = anchor ? anchor.y : st.clientHeight / 2;
    const cx = (st.scrollLeft + ax) / old, cy = (st.scrollTop + ay) / old;
    this.scale = k; this.applySize();
    st.scrollLeft = cx * k - ax; st.scrollTop = cy * k - ay;
    this.app.zoomChanged(k);
  }
  zoomBy(f, anchor) { this.setScale(this.scale * f, anchor); }
  fit(o = {}) {
    if (!this.lay) return;
    const st = this.stage, cover = this.app.panelCover(), below = this.app.panelBelow();
    const k = Math.min((st.clientWidth - cover - 32) / this.lay.width, (st.clientHeight - below - 56) / this.lay.height, 1.25);
    /* on a phone a whole line shrunk to fit is unreadable; keep names legible and let it scroll */
    this.scale = U.clamp(Math.max(k, o.min || 0), 0.18, 2.6); this.applySize();
    st.scrollTo({ left: 0, top: 0 });
    this.app.zoomChanged(this.scale);
  }
  scrollToPoint(x, y, smooth, frac = 0.5) {
    this.room();
    const st = this.stage, k = this.scale, cover = this.app.panelCover(), below = this.app.panelBelow();
    const viewW = Math.max(160, st.clientWidth - cover), viewH = Math.max(120, st.clientHeight - below);
    const left = x * k - viewW * 0.32, top = y * k - viewH * frac;
    st.scrollTo({ left: Math.max(0, left), top: Math.max(0, top), behavior: smooth && !this.app.reduced ? "smooth" : "auto" });
  }
  visible(x, y, w) {
    const st = this.stage, k = this.scale, cover = this.app.panelCover(), below = this.app.panelBelow();
    return x * k >= st.scrollLeft + 16 && (x + w) * k <= st.scrollLeft + st.clientWidth - cover - 16 &&
           y * k >= st.scrollTop + 40 && y * k <= st.scrollTop + st.clientHeight - below - 36;
  }
  dur(animate) { return animate && !this.app.reduced ? 520 : 0; }
}

/* ═════════════════════════════ TREE ═════════════════════════════ */
V.Tree = class extends Stage {
  constructor(app) { super(app, "tree"); }
  mount(host) {
    this.mountStage(host, "Family tree, generations from left to right");
    this.ruler = U.h("div", { class: "ruler", "aria-hidden": "true" });
    this.stage.append(this.ruler);
    const svg = this.svg = d3.select(this.stage).append("svg").attr("class", "chart tree").attr("role", "group").attr("aria-label", "Family tree");
    const defs = svg.append("defs");
    this.clip = defs.append("clipPath").attr("id", "tv-clip").append("rect");
    this.hclip = defs.append("clipPath").attr("id", "tv-hclip").append("rect");
    this.gPaper = svg.append("g").attr("class", "paper");
    this.gLinks = svg.append("g").attr("class", "links");
    this.gHover = svg.append("g").attr("class", "trace hover").attr("clip-path", "url(#tv-hclip)");
    this.gTrace = svg.append("g").attr("class", "trace").attr("clip-path", "url(#tv-clip)");
    this.gNodes = svg.append("g").attr("class", "nodes");
    this.bind();
  }
  bind() {
    const A = this.app, svg = this.svg.node();
    svg.addEventListener("click", e => {
      if (this.dragged) return;
      const g = e.target.closest(".node"); if (!g) return;
      e.stopPropagation();
      const id = g.dataset.id;
      if (e.target.closest(".fold")) { A.toggle(id); return; }
      const sp = e.target.closest("[data-sid]");
      A.select(sp ? sp.dataset.sid : id, { from: "chart" });
    });
    svg.addEventListener("pointerover", e => { const g = e.target.closest(".node"); A.hover(g ? (e.target.closest("[data-sid]") || g).dataset.sid || g.dataset.id : null); });
    svg.addEventListener("pointerleave", () => A.hover(null));
    svg.addEventListener("keydown", e => {
      const g = e.target.closest(".node"); if (!g) return;
      const id = g.dataset.id, n = this.lay && this.lay.nodes.find(x => x.data.p.id === id); if (!n) return;
      let to = null;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); A.select(id, { from: "chart" }); return; }
      if (e.key === "ArrowLeft") to = n.parent;
      else if (e.key === "ArrowRight") to = n.children && n.children[0];
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const col = this.lay.nodes.filter(x => x.depth === n.depth).sort((a, b) => a.gy - b.gy);
        to = col[col.indexOf(n) + (e.key === "ArrowUp" ? -1 : 1)];
      } else if (e.key === "-" && n.children) { A.toggle(id); return; }
      else if ((e.key === "+" || e.key === "=") && n.data.folded) { A.toggle(id); return; }
      if (to) { e.preventDefault(); this.focusNode(to.data.p.id); }
    });
  }
  focusNode(id) {
    const el = this.gNodes.node().querySelector(`.node[data-id="${CSS.escape(id)}"]`);
    if (el) { el.focus({ preventScroll: true }); this.focus(id, true); }
  }
  applySize() {
    const lay = this.lay, k = this.scale; if (!lay) return;
    this.svg.attr("width", Math.ceil(lay.width * k)).attr("height", Math.ceil(lay.height * k)).attr("viewBox", `0 0 ${lay.width} ${lay.height}`);
    this.ruler.style.width = Math.ceil(lay.width * k) + "px";
    for (const [i, el] of [...this.ruler.children].entries()) el.style.left = (lay.colX[i] * k) + "px";
    /* a drawing shorter than the screen (one traced line) sits in the middle of it */
    const free = this.stage.clientHeight - this.app.panelBelow() - lay.height * k;
    this.svg.style("margin-top", (free > 0 ? Math.round(free / 2) - 36 : -36) + "px");
    this.room();
  }
  render(o = {}) {
    const A = this.app, set = A.settings, st = A.state, style = set.lines;
    const vroot = M.visible(A.model, st); if (!vroot) return;
    const lay = this.lay = L.tree(vroot, set, A.model);
    const dur = this.dur(o.animate), t = d3.transition().duration(dur).ease(ease);
    this.ruler.replaceChildren(...lay.colX.map((x, d) => U.h("span", { class: "gen", "data-d": d, text: U.roman(d + 1) })));
    this.applySize();
    this.drawPaper(lay);
    const prev = this.prev;
    const from = n => { let a = n.parent; while (a) { const q = prev.get(a.data.p.id); if (q) return q; a = a.parent; } return null; };

    /* lines between parents and children */
    const filled = L.filled(style), colour = set.lineColours;
    this.gLinks.attr("class", `links ${style}`);
    const paint = (sel) => sel
      .attr("stroke-width", d => filled ? null : L.treeLink(lay, d, style).w)
      .style("fill", d => filled && colour && d.t.data.p.house >= 0 ? `var(--house-${d.t.data.p.house % 5})` : null)
      .style("stroke", d => !filled && colour && d.t.data.p.house >= 0 ? `var(--house-${d.t.data.p.house % 5})` : null);
    this.gLinks.selectAll("path.link").data(lay.links, d => d.id).join(
      enter => enter.append("path").attr("class", "link")
        .attr("d", d => { const q = prev.get(d.s.data.p.id); return L.collapsed(style, q ? [q.outX, q.gy] : lay.start(d)); })
        .call(paint)
        .call(e => e.transition(t).attr("d", d => L.treeLink(lay, d, style).d)),
      update => update.call(paint).call(u => (o.restyle ? u : u.transition(t)).attr("d", d => L.treeLink(lay, d, style).d)),
      exit => exit.call(x => x.transition(t).duration(dur * 0.5).attr("opacity", 0).remove())
    );

    /* people */
    const sel = this.gNodes.selectAll("g.node").data(lay.nodes, d => d.data.p.id);
    const ne = sel.enter().append("g").attr("class", "node").attr("tabindex", 0).attr("role", "button")
      .attr("transform", d => { const q = from(d); return q ? `translate(${q.gx},${q.gy})` : `translate(${d.gx},${d.gy})`; })
      .attr("opacity", 0);
    sel.exit().transition(t).duration(dur * 0.45).attr("opacity", 0).remove();
    const all = ne.merge(sel);
    all.each(function (d) { drawNode(d3.select(this), d, lay, set); });
    all.transition(t).attr("transform", d => `translate(${d.gx},${d.gy})`).attr("opacity", 1);

    this.prev = new Map(lay.nodes.map(n => [n.data.p.id, { gx: n.gx, gy: n.gy, outX: n.outX }]));
    this.traceKey = ""; this.hoverKey = "";
    this.mark(dur);
    if (this.first) {
      this.first = false;
      const k = Math.min(1, Math.max(this.stage.clientWidth < 720 ? 0.8 : 0.62, (this.stage.clientWidth - 24) / lay.width));
      this.scale = k; this.applySize(); this.app.zoomChanged(k);
      const r = lay.root;
      this.stage.scrollTop = Math.max(0, r.gy * k - this.stage.clientHeight * 0.42);
    }
  }
  drawPaper(lay) {
    const th = this.app.themeColours();
    this.gPaper.selectAll("*").remove();
    if (!th.paperRules) return;
    const step = 26 * lay.m.s;
    const g = this.gPaper;
    for (let y = step * 2; y < lay.height; y += step) g.append("line").attr("x1", 0).attr("x2", lay.width).attr("y1", y).attr("y2", y).attr("class", "rule-line");
    if (th.margin) g.append("line").attr("x1", lay.m.pad * 0.55).attr("x2", lay.m.pad * 0.55).attr("y1", 0).attr("y2", lay.height).attr("class", "margin-line");
  }
  /* classes for the picked person, their line, the one under the pointer; and the traced line itself */
  mark(dur = 0) {
    const A = this.app, st = A.state, lay = this.lay; if (!lay) return;
    const focus = A.focusId(), chain = new Set(focus ? M.chain(A.model, focus).map(p => p.id) : []);
    const sel = st.sel, selP = sel && A.model.get(sel), selAnchor = selP ? M.anchor(selP).id : null;
    this.gNodes.selectAll("g.node")
      .classed("sel", d => d.data.p.id === selAnchor && !(selP && selP.partner))
      .classed("spsel", d => !!(selP && selP.partner && d.data.p.id === selAnchor))
      .classed("chain", d => chain.has(d.data.p.id))
      .classed("hover", d => { const h = st.hover && A.model.get(st.hover); return !!h && M.anchor(h).id === d.data.p.id; });
    this.gNodes.selectAll("[data-sid]").classed("on", function () { return this.dataset.sid === sel; });
    this.ruler.querySelectorAll(".gen").forEach(el => el.classList.toggle("on", !!selP && +el.dataset.d === M.anchor(selP).depth));
    this.drawTrace(this.gTrace, this.clip, focus, "sel", dur ? 700 : 560);
    this.drawTrace(this.gHover, this.hclip, st.hover && st.hover !== focus ? st.hover : null, "hover", 300);
  }
  drawTrace(g, clip, id, kind, ms) {
    const A = this.app, lay = this.lay, style = A.settings.lines;
    const chain = id && A.model.get(id) ? M.chain(A.model, id) : [];
    const ids = new Set(chain.map(p => p.id));
    const links = lay.links.filter(l => ids.has(l.t.data.p.id) && ids.has(l.s.data.p.id));
    const key = links.map(l => l.id).join("|") + "/" + style + "/" + lay.width;
    if (key === (kind === "sel" ? this.traceKey : this.hoverKey)) return;
    if (kind === "sel") this.traceKey = key; else this.hoverKey = key;
    const filled = L.filled(style);
    g.attr("class", `trace ${kind} ${style}`);
    g.selectAll("path").data(links, d => d.id).join("path")
      .attr("d", d => L.treeLink(lay, d, style, true).d)
      .attr("stroke-width", d => filled ? null : L.treeLink(lay, d, style, true).w);
    const endN = links.length ? links[links.length - 1].t : null;
    const endX = endN ? endN.gx + lay.m.glyph : 0;
    clip.interrupt().attr("x", 0).attr("y", 0).attr("height", lay.height);
    if (!links.length) { clip.attr("width", 0); return; }
    if (this.app.reduced) clip.attr("width", endX);
    else clip.attr("width", 0).transition().duration(ms).ease(d3.easeCubicInOut).attr("width", endX);
  }
  focus(id, smooth = true) {
    const A = this.app, p = id && A.model.get(id); if (!p || !this.lay) return;
    const n = this.lay.nodes.find(x => x.data.p.id === M.anchor(p).id); if (!n) return;
    if (!this.visible(n.gx - 12, n.gy, n.blockW + 30)) this.scrollToPoint(n.gx, n.gy, smooth);
  }
};

function drawNode(g, d, lay, set) {
  const m = lay.m, p = d.data.p, n = d.data;
  g.selectAll("*").remove();
  const kids = p.kids.length > 0;
  g.attr("data-id", p.id)
    .attr("class", `node${p.placeholder ? " ph" : ""}${n.folded ? " folded" : ""}${kids ? "" : " leaf"}${p.sex === "F" ? " f" : " m"}`)
    .attr("aria-label", `${M.name(p)}${p.spouses.length ? ", married to " + p.spouses.map(s => M.name(s)).join(" and ") : ""}, generation ${U.roman(p.depth + 1)}${n.folded ? `, ${n.hidden} more in this branch` : ""}`);
  g.append("rect").attr("class", "hit").attr("x", -m.glyph - 4 * m.s).attr("y", -d.lines[0].h / 2 - 2).attr("width", d.blockW + m.glyph * 2 + m.gap + 8 * m.s).attr("height", d.blockH + 4).attr("rx", 5 * m.s);
  const r = m.glyph / 2;
  const fold = g.append("g").attr("class", "fold" + (kids ? "" : " off"));
  if (kids && !d.data.hidden) fold.append("title").text(n.folded ? "Open this branch" : "Fold this branch");
  if (kids) fold.append("circle").attr("class", "fold-hit").attr("r", 12 * m.s);
  if (p.placeholder) fold.append("circle").attr("class", "glyph dashed").attr("r", r * 1.05);
  else if (p.sex === "F") fold.append("circle").attr("class", "glyph").attr("r", r * 1.12);
  else fold.append("rect").attr("class", "glyph").attr("x", -r).attr("y", -r).attr("width", 2 * r).attr("height", 2 * r).attr("rx", 1.2 * m.s);
  if (set.lineColours && p.house >= 0) fold.select(".glyph").style("fill", n.folded ? null : `var(--house-${p.house % 5})`).style("stroke", `var(--house-${p.house % 5})`);
  const ys = stackY(d.lines);
  d.lines.forEach((ln, i) => {
    const tx = g.append("text").attr("class", ln.kind).attr("x", m.glyph / 2 + m.gap).attr("y", base(ys[i], ln.size))
      .attr("font-size", ln.size.toFixed(2));
    if (ln.kind === "spouse") {
      tx.append("tspan").text("& ");
      const ps = p.spouses;
      ps.forEach((s, j) => {
        tx.append("tspan").attr("data-sid", s.id).attr("class", "sp-name").text(M.name(s, set.names === "both" ? U.primary : set.names));
        if (j < ps.length - 1) tx.append("tspan").text(" · ");
      });
    } else tx.text(ln.t);
  });
  if (d.badge) g.append("text").attr("class", "badge" + (n.folded ? " fold" : "")).attr("x", m.glyph / 2 + m.gap + d.nameW + 7 * m.s).attr("y", base(0, m.metaSize)).attr("font-size", m.metaSize.toFixed(2)).text(d.badge)
    .append("title").text(n.folded ? `${n.hidden} more in this branch. Open it.` : `${U.plural(n.hidden, "other child", "other children")} not shown on this line`);
}

/* ═════════════════════════════ REGISTER ═════════════════════════════ */
V.List = class extends Stage {
  constructor(app) { super(app, "list"); }
  mount(host) {
    this.mountStage(host, "Family register, one person per row");
    this.box = U.h("div", { class: "list-box" });
    this.stage.append(this.box);
    this.svg = d3.select(this.box).append("svg").attr("class", "list-lines").attr("aria-hidden", "true");
    const defs = this.svg.append("defs");
    this.clip = defs.append("clipPath").attr("id", "lv-clip").append("rect");
    this.hclip = defs.append("clipPath").attr("id", "lv-hclip").append("rect");
    this.gPaper = this.svg.append("g").attr("class", "paper");
    this.gLinks = this.svg.append("g").attr("class", "links");
    this.gHover = this.svg.append("g").attr("class", "trace hover").attr("clip-path", "url(#lv-hclip)");
    this.gTrace = this.svg.append("g").attr("class", "trace").attr("clip-path", "url(#lv-clip)");
    this.gGlyph = this.svg.append("g").attr("class", "glyphs");
    this.rows = U.h("div", { class: "rows", role: "list" });
    this.box.append(this.rows);
    const A = this.app;
    this.rows.addEventListener("click", e => {
      const row = e.target.closest(".lrow"); if (!row) return;
      if (e.target.closest(".lfold")) { A.toggle(row.dataset.id); return; }
      const sp = e.target.closest("[data-sid]");
      A.select(sp ? sp.dataset.sid : row.dataset.id, { from: "chart" });
    });
    this.rows.addEventListener("pointerover", e => { const row = e.target.closest(".lrow"); A.hover(row ? (e.target.closest("[data-sid]") || row).dataset.sid || row.dataset.id : null); });
    this.rows.addEventListener("pointerleave", () => A.hover(null));
    this.rows.addEventListener("keydown", e => {
      const row = e.target.closest(".lrow"); if (!row) return;
      const rows = [...this.rows.children], i = rows.indexOf(row);
      const n = this.lay && this.lay.nodes[i];
      if (e.key === "ArrowDown" && rows[i + 1]) { e.preventDefault(); rows[i + 1].focus(); }
      else if (e.key === "ArrowUp" && rows[i - 1]) { e.preventDefault(); rows[i - 1].focus(); }
      else if (e.key === "ArrowRight" && n && n.data.folded) { e.preventDefault(); A.toggle(row.dataset.id); }
      else if (e.key === "ArrowLeft" && n) { e.preventDefault(); if (n.children) A.toggle(row.dataset.id); else if (n.parent) { const pr = rows[this.lay.nodes.indexOf(n.parent)]; if (pr) pr.focus(); } }
    });
  }
  applySize() { this.room(); }
  render(o = {}) {
    const A = this.app, set = A.settings, st = A.state, style = set.lines;
    const vroot = M.visible(A.model, st); if (!vroot) return;
    const lay = this.lay = L.list(vroot, set, A.model);
    const m = lay.m, dur = this.dur(o.animate), t = d3.transition().duration(dur).ease(ease);
    const width = Math.max(...lay.nodes.map(n => n.rx)) + m.glyph * 2;
    lay.width = width;
    this.box.style.height = lay.height + 24 + "px";
    this.box.style.setProperty("--row", m.row + "px");
    this.box.style.setProperty("--ts", String(m.s));
    this.svg.attr("width", width).attr("height", lay.height + 4).attr("viewBox", `0 0 ${width} ${lay.height + 4}`);
    /* ruled paper sits behind full rows, so it is drawn across the box with CSS when the theme asks */
    this.box.classList.toggle("ruled", !!A.themeColours().paperRules);
    const filled = false, colour = set.lineColours;
    this.gLinks.attr("class", `links list ${style}`);
    this.gLinks.selectAll("path.link").data(lay.links, d => d.id).join(
      enter => enter.append("path").attr("class", "link").attr("d", d => L.listLink(lay, d, style).d).attr("opacity", 0).call(e => e.transition(t).attr("opacity", 1)),
      update => update.call(u => u.transition(t).attr("d", d => L.listLink(lay, d, style).d)),
      exit => exit.remove()
    ).attr("stroke-width", d => L.listLink(lay, d, style).w)
     .style("stroke", d => colour && d.t.data.p.house >= 0 ? `var(--house-${d.t.data.p.house % 5})` : null);
    void filled;
    this.gGlyph.selectAll("g.lg").data(lay.nodes, d => d.data.p.id).join(
      enter => enter.append("g").attr("class", "lg").attr("transform", d => `translate(${d.rx},${d.ry})`),
      update => update.call(u => u.transition(t).attr("transform", d => `translate(${d.rx},${d.ry})`)),
      exit => exit.remove()
    ).each(function (d) {
      const g = d3.select(this), p = d.data.p, r = m.glyph / 2;
      g.selectAll("*").remove();
      g.attr("class", `lg${d.data.folded ? " folded" : ""}${p.placeholder ? " ph" : ""}`);
      if (p.placeholder) g.append("circle").attr("class", "glyph dashed").attr("r", r * 1.05);
      else if (p.sex === "F") g.append("circle").attr("class", "glyph").attr("r", r * 1.12);
      else g.append("rect").attr("class", "glyph").attr("x", -r).attr("y", -r).attr("width", 2 * r).attr("height", 2 * r).attr("rx", 1.2 * m.s);
      if (colour && p.house >= 0) g.select(".glyph").style("fill", d.data.folded ? null : `var(--house-${p.house % 5})`).style("stroke", `var(--house-${p.house % 5})`);
    });
    const lang = set.names === "both" ? U.primary : set.names;
    let maxRowW = width + 180;
    for (const n of lay.nodes) {
      const p = n.data.p;
      const nmW = U.measure(M.name(p, lang), m.nameFont);
      const spText = set.spouses !== false && p.spouses.length ? "& " + p.spouses.map(s => M.name(s, lang)).join(" · ") : "";
      const spW = spText ? U.measure(spText, m.spFont) + 16 : 0;
      const metaW = 58 * m.s;
      maxRowW = Math.max(maxRowW, Math.ceil(n.rx + m.glyph / 2 + m.gap + nmW + spW + metaW + 28));
    }
    lay.width = Math.max(width, maxRowW);
    this.box.style.minWidth = maxRowW + "px";
    this.rows.replaceChildren(...lay.nodes.map(n => {
      const p = n.data.p, kids = p.kids.length > 0;
      const row = U.h("div", { class: `lrow${p.placeholder ? " ph" : ""}${n.data.folded ? " folded" : ""}`, role: "listitem button", tabindex: "0", "data-id": p.id,
        style: { top: (n.ry - m.row / 2) + "px", paddingLeft: (n.rx + m.glyph / 2 + m.gap) + "px" },
        "aria-label": `${M.name(p)}, generation ${U.roman(p.depth + 1)}` });
      if (kids) row.append(U.h("span", { class: "lfold", style: { left: (n.rx - 14 * m.s) + "px", width: 28 * m.s + "px" }, title: n.data.folded ? "Open this branch" : "Fold this branch" }));
      row.append(U.h("span", { class: "lname", text: M.name(p, lang) }));
      if (set.names === "both") for (const l of U.langs) { if (l === lang) continue; const alt = M.nameIn(p, l); if (alt && alt !== M.name(p, lang)) row.append(U.h("span", { class: "lalt", text: alt })); }
      if (n.data.hidden) row.append(U.h("span", { class: "lbadge", text: `+${n.data.hidden}` }));
      if (set.spouses !== false && p.spouses.length) {
        const sp = U.h("span", { class: "lsp" }, "& ");
        p.spouses.forEach((s, j) => { sp.append(U.h("span", { class: "sp-name", "data-sid": s.id, text: M.name(s, lang) })); if (j < p.spouses.length - 1) sp.append(" · "); });
        row.append(sp);
      }
      const ls = set.lifespans !== false ? M.lifespan(p) : "";
      row.append(U.h("span", { class: "lmeta", text: [ls, U.roman(p.depth + 1)].filter(Boolean).join("  ·  ") }));
      return row;
    }));
    this.traceKey = ""; this.hoverKey = "";
    this.room();
    this.mark(dur);
  }
  mark(dur = 0) {
    const A = this.app, st = A.state, lay = this.lay; if (!lay) return;
    const focus = A.focusId(), chain = new Set(focus ? M.chain(A.model, focus).map(p => p.id) : []);
    const selP = st.sel && A.model.get(st.sel), selA = selP ? M.anchor(selP).id : null;
    const hovA = st.hover && A.model.get(st.hover) ? M.anchor(A.model.get(st.hover)).id : null;
    for (const row of this.rows.children) {
      const id = row.dataset.id;
      row.classList.toggle("sel", id === selA && !(selP && selP.partner));
      row.classList.toggle("spsel", !!(selP && selP.partner) && id === selA);
      row.classList.toggle("chain", chain.has(id));
      row.classList.toggle("hover", id === hovA);
    }
    this.rows.querySelectorAll("[data-sid]").forEach(el => el.classList.toggle("on", el.dataset.sid === st.sel));
    this.gGlyph.selectAll("g.lg").classed("chain", d => chain.has(d.data.p.id)).classed("sel", d => d.data.p.id === selA);
    this.drawTrace(this.gTrace, this.clip, focus, "sel", dur ? 700 : 520);
    this.drawTrace(this.gHover, this.hclip, st.hover && st.hover !== focus ? st.hover : null, "hover", 260);
  }
  drawTrace(g, clip, id, kind, ms) {
    const A = this.app, lay = this.lay, style = A.settings.lines;
    const chain = id && A.model.get(id) ? M.chain(A.model, id) : [];
    const ids = new Set(chain.map(p => p.id));
    const links = lay.links.filter(l => ids.has(l.t.data.p.id) && ids.has(l.s.data.p.id));
    const key = links.map(l => l.id).join("|") + style + lay.height;
    if (key === (kind === "sel" ? this.traceKey : this.hoverKey)) return;
    if (kind === "sel") this.traceKey = key; else this.hoverKey = key;
    g.attr("class", `trace ${kind} list`);
    g.selectAll("path").data(links, d => d.id).join("path").attr("d", d => L.listLink(lay, d, style, true).d).attr("stroke-width", d => L.listLink(lay, d, style, true).w);
    const endY = links.length ? links[links.length - 1].t.ry + 4 : 0;
    clip.interrupt().attr("x", 0).attr("y", 0).attr("width", lay.width + 40);
    if (!links.length) { clip.attr("height", 0); return; }
    if (this.app.reduced) clip.attr("height", endY);
    else clip.attr("height", 0).transition().duration(ms).ease(d3.easeCubicInOut).attr("height", endY);
  }
  focus(id, smooth = true) {
    const A = this.app, p = id && A.model.get(id); if (!p || !this.lay) return;
    const n = this.lay.nodes.find(x => x.data.p.id === M.anchor(p).id); if (!n) return;
    const st = this.stage, y = n.ry, below = A.panelBelow();
    this.room();
    if (y < st.scrollTop + 40 || y > st.scrollTop + st.clientHeight - below - 40) st.scrollTo({ top: Math.max(0, y - (st.clientHeight - below) * 0.4), behavior: smooth && !A.reduced ? "smooth" : "auto" });
  }
  fit() {}
  setScale() {}
};

/* ═════════════════════════════ FAN ═════════════════════════════ */
V.Fan = class extends Stage {
  constructor(app) { super(app, "fan"); }
  mount(host) {
    this.mountStage(host, "Family fan, the founder at the centre and each generation a ring");
    const svg = this.svg = d3.select(this.stage).append("svg").attr("class", "chart fan").attr("role", "group").attr("aria-label", "Family fan");
    this.gRings = svg.append("g").attr("class", "rings");
    this.gW = svg.append("g").attr("class", "wedges");
    this.gT = svg.append("g").attr("class", "labels").attr("aria-hidden", "true");
    const A = this.app, el = svg.node();
    el.addEventListener("click", e => { if (this.dragged) return; const w = e.target.closest(".wedge"); if (!w) return; e.stopPropagation(); A.select(w.dataset.id, { from: "chart" }); });
    el.addEventListener("pointerover", e => { const w = e.target.closest(".wedge"); A.hover(w ? w.dataset.id : null); if (w) A.tip(w.getAttribute("aria-label"), e); else A.tip(null); });
    el.addEventListener("pointermove", e => { if (e.target.closest(".wedge")) A.tip(undefined, e); });
    el.addEventListener("pointerleave", () => { A.hover(null); A.tip(null); });
    el.addEventListener("keydown", e => { const w = e.target.closest(".wedge"); if (w && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); A.select(w.dataset.id, { from: "chart" }); } });
  }
  applySize() {
    const lay = this.lay, k = this.scale; if (!lay) return;
    this.svg.attr("width", Math.ceil(lay.width * k)).attr("height", Math.ceil(lay.height * k)).attr("viewBox", `0 0 ${lay.width} ${lay.height}`);
    this.room();
  }
  render(o = {}) {
    const A = this.app, set = A.settings, st = A.state;
    const vroot = M.visible(A.model, Object.assign({}, st, { trace: null }));
    if (!vroot) return;
    const lay = this.lay = L.fan(vroot, set, A.model);
    this.applySize();
    const th = A.themeColours(), dur = this.dur(o.animate);
    const fillOf = n => {
      const p = n.data.p;
      if (!n.depth) return th.sheet;
      const hue = p.house >= 0 ? th.houses[p.house % th.houses.length] : th.muted;
      return U.mix(th.ground, hue, p.placeholder ? 0.05 : U.clamp(0.10 + (lay.root.height - n.depth) * 0.012, 0.08, 0.2) + (n.depth % 2 ? 0.03 : 0));
    };
    this.gRings.selectAll("*").remove();
    for (let d = 1; d <= lay.root.height; d++) {
      const r = lay.R0 + (d - 1) * lay.RW;
      this.gRings.append("circle").attr("cx", lay.cx).attr("cy", lay.cy).attr("r", r).attr("class", "ring");
      this.gRings.append("text").attr("class", "ring-n").attr("x", lay.cx).attr("y", lay.cy - r - lay.RW / 2).attr("dy", "0.34em").text(U.roman(d + 1));
    }
    const g = this.gW.attr("transform", `translate(${lay.cx},${lay.cy})`);
    g.selectAll("path.wedge").data(lay.nodes, d => d.data.p.id).join(
      enter => enter.append("path").attr("class", "wedge").attr("tabindex", 0).attr("role", "button").attr("opacity", 0).call(e => e.transition().duration(dur).delay(d => d.depth * 40).attr("opacity", 1)),
      update => update,
      exit => exit.remove()
    ).attr("d", d => L.wedge(lay, d)).attr("data-id", d => d.data.p.id)
     .attr("fill", fillOf)
     .classed("ph", d => !!d.data.p.placeholder)
     .attr("aria-label", d => `${M.name(d.data.p)}${d.data.p.spouses.length ? ", married to " + d.data.p.spouses.map(s => M.name(s)).join(" and ") : ""}, generation ${U.roman(d.data.p.depth + 1)}${d.data.hidden ? `, ${d.data.hidden} more in this branch` : ""}`);
    this.gT.selectAll("*").remove();
    for (const n of lay.nodes) {
      if (!n.lines.length) continue;
      const pos = L.fanText(lay, n), ys = stackY(n.lines);
      const tg = this.gT.append("g").attr("transform", `translate(${pos.x.toFixed(2)},${pos.y.toFixed(2)}) rotate(${pos.rot.toFixed(2)})`).attr("data-id", n.data.p.id).attr("class", "fl" + (n.data.p.placeholder ? " ph" : ""));
      n.lines.forEach((ln, i) => tg.append("text").attr("class", ln.kind).attr("text-anchor", "middle").attr("y", base(ys[i], ln.size)).attr("font-size", ln.size.toFixed(2)).text(ln.t + (i === 0 && n.data.hidden ? `  +${n.data.hidden}` : "")));
    }
    this.mark();
    if (this.first) { this.first = false; this.fit(); }
  }
  mark() {
    const A = this.app, st = A.state; if (!this.lay) return;
    const focus = A.focusId(), chain = new Set(focus ? M.chain(A.model, focus).map(p => p.id) : []);
    const hov = st.hover && A.model.get(st.hover) ? new Set(M.chain(A.model, st.hover).map(p => p.id)) : new Set();
    const selA = st.sel && A.model.get(st.sel) ? M.anchor(A.model.get(st.sel)).id : null;
    const trace = !!(st.trace && A.model.get(st.trace.id));
    const keep = trace ? new Set(M.visible(A.model, st).descendants().map(n => n.data.p.id)) : null;
    this.gW.selectAll("path.wedge")
      .classed("chain", d => chain.has(d.data.p.id)).classed("sel", d => d.data.p.id === selA)
      .classed("hov", d => hov.has(d.data.p.id)).classed("dim", d => !!keep && !keep.has(d.data.p.id));
    this.gT.selectAll("g.fl").classed("sel", function () { return this.dataset.id === selA; }).classed("dim", function () { return !!keep && !keep.has(this.dataset.id); });
  }
  fit() {
    if (!this.lay) return;
    const st = this.stage, lay = this.lay;
    const k = U.clamp(Math.min((st.clientWidth - this.app.panelCover() - 16) / lay.width, (st.clientHeight - this.app.panelBelow() - 16) / lay.height), 0.18, 1.2);
    this.scale = k; this.applySize(); this.app.zoomChanged(k);
    st.scrollLeft = Math.max(0, (lay.width * k - st.clientWidth) / 2); st.scrollTop = Math.max(0, (lay.height * k - st.clientHeight) / 2);
  }
  focus(id, smooth = true) {
    const A = this.app, p = id && A.model.get(id); if (!p || !this.lay) return;
    const n = this.lay.nodes.find(x => x.data.p.id === M.anchor(p).id); if (!n) return;
    const pos = L.fanText(this.lay, n);
    if (!this.visible(pos.x - 40, pos.y, 80)) this.scrollToPoint(pos.x, pos.y, smooth);
  }
};
})();
