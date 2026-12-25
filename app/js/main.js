/* The page: header, the three views, the person panel, tracing a line, settings,
   the sections below the tree, and the address bar. Everything else reports here. */
(() => {
"use strict";
const FT = window.FT, U = FT.util, C = window.TREE_CONFIG, M = FT.model, S = FT.store, V = FT.views, L = FT.layout, P = FT.panel, PR = FT.print;
const h = U.h, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const SKEY = "maroju-tree/v3/settings";
const VIEWS = ["tree", "fan", "list"];
const SIZES = [[1, "Normal"], [1.15, "Larger"], [1.3, "Largest"]];

function loadSettings() {
  const saved = U.load(SKEY, {});
  /* language follows the device until someone picks one in Settings (namesChosen);
     the family symbol follows the language until someone picks one (symbolChosen) */
  if (!saved.namesChosen) delete saved.names;
  if (!saved.symbolChosen) delete saved.symbol;
  const s = Object.assign({}, C.defaults, { mode: "auto" }, saved);
  if (!saved.namesChosen) s.names = deviceLang();
  if (!saved.symbolChosen) s.symbol = s.names === "te" ? "te" : "en";
  if (!C.themes[s.theme]) s.theme = C.defaults.theme;
  if (!C.lines[s.lines]) s.lines = "branch";
  if (s.names !== "both" && !U.langs.includes(s.names)) s.names = U.primary;
  if (!["te", "en"].includes(s.symbol)) s.symbol = C.defaults.symbol || "en";
  if (!["auto", "light", "dark"].includes(s.mode)) s.mode = "auto";
  s.textSize = U.clamp(+s.textSize || 1, 1, 1.3);
  return s;
}
const keepSettings = () => U.store(SKEY, app.settings);
/* Telugu when the phone or computer is set to Telugu, otherwise the tree's first language */
function deviceLang() {
  const prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]).map(l => String(l).toLowerCase().split("-")[0]);
  const first = prefs.find(l => U.langs.includes(l));
  return first || U.primary;
}
const showBoth = () => app.settings.names === "both";
const wide = () => window.innerWidth >= 740;
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
/* on claude.ai the viewer may set data-theme="dark" or "light" on the page; "as the device" follows it */
const viewerTheme = () => document.documentElement.getAttribute("data-theme");
const isDark = () => app.settings.mode === "dark" || (app.settings.mode === "auto" && (viewerTheme() === "dark" || (viewerTheme() !== "light" && darkQuery.matches)));

const app = FT.app = {
  state: { sel: null, hover: null, trace: null, folded: new Set() },
  settings: loadSettings(),
  model: null, view: null, viewName: "tree", index: null,
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  lang: () => app.settings.names === "both" ? U.primary : app.settings.names,
  focusId: () => app.state.sel || (app.state.trace && app.state.trace.id) || null,
  panelCover: () => P.isOpen() && wide() ? $("#panel").offsetWidth : 0,
  panelBelow: () => P.isOpen() && !wide() ? $("#panel").offsetHeight : 0,
  zoomChanged: k => { const z = $("#z-pct"); if (z) z.textContent = Math.round(k * 100) + "%"; },
  themeColours, tip, toast, select, hover, toggle, trace, openSignIn,
  panelOpened: () => {},
  saved
};
let pendingSelect = null, pendingTrace = false, firstData = true, lastHash = null, scaleBefore = null;

/* ── colours ───────────────────────────────────────────────────────────── */
function applyTheme() {
  const t = C.themes[app.settings.theme] || C.themes[C.defaults.theme];
  const vars = (v, dark) => {
    const map = { ground: v.ground, sheet: v.sheet, field: v.field, ink: v.ink, muted: v.muted, faint: v.faint, line: v.line, rule: v.rule,
      accent: v.accent, "accent-text": v.accentText, wash: v.wash, "paper-rules": v.paperRules || "transparent", margin: v.margin || "transparent",
      band: dark ? v.accent : v.accentText, "on-band": dark ? v.ground : v.sheet };
    return Object.entries(map).map(([k, c]) => `--${k}:${c};`).join("") + (v.houses || []).map((c, i) => `--house-${i}:${c};`).join("");
  };
  const fonts = `--serif:${C.fonts.serif};--sans:${C.fonts.sans};`;
  $("#theme-vars").textContent =
    `:root{${fonts}${vars(t.light, false)}color-scheme:light}` +
    `@media (prefers-color-scheme: dark){:root:not([data-mode=light]){${vars(t.dark, true)}color-scheme:dark}}` +
    `:root[data-theme=dark]:not([data-mode=light]){${vars(t.dark, true)}color-scheme:dark}` +
    `:root[data-theme=light]:not([data-mode=dark]){${vars(t.light, false)}color-scheme:light}` +
    `:root[data-mode=dark]{${vars(t.dark, true)}color-scheme:dark}`;
  const root = document.documentElement;
  if (app.settings.mode === "auto") root.removeAttribute("data-mode"); else root.dataset.mode = app.settings.mode;
  root.dataset.palette = app.settings.theme;
  const tc = $("#theme-color");
  if (tc) { const v = isDark() ? t.dark : t.light; tc.content = U.css(v.ground); }
  applyEmblem();
}
function symbolGlyph(code) {
  const sym = (C.family && C.family.symbol) || {};
  if (code === "en") return sym.en || (U.T(C.family.surname, "en") || "M").slice(0, 1).toUpperCase();
  return sym.te || "మా";
}
function applyEmblem() {
  const code = app.settings.symbol === "en" ? "en" : "te";
  const glyph = symbolGlyph(code);
  const el = $("#emblem");
  if (el) {
    el.textContent = glyph;
    el.lang = code;
    const other = symbolGlyph(code === "te" ? "en" : "te");
    el.title = `Family symbol: ${glyph} (click to switch to ${other})`;
    el.setAttribute("aria-label", `Family symbol: ${glyph} (click to switch to ${other})`);
  }
  const band = U.css((C.family && C.family.faviconColor) || "#1E4D8C");
  const onBand = "#FDF8EE";
  try {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const g = c.getContext("2d");
    const rr = (x, y, w, h, r) => {
      g.beginPath();
      g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    };
    rr(2, 2, 60, 60, 15); g.fillStyle = band; g.fill();
    rr(6.5, 6.5, 51, 51, 11.5); g.strokeStyle = onBand; g.globalAlpha = 0.42; g.lineWidth = 1.8; g.stroke();
    g.globalAlpha = 1; g.fillStyle = onBand; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = code === "te" ? `700 28px ${C.fonts.serif}` : `700 35px ${C.fonts.serif}`;
    g.fillText(glyph, 32, code === "te" ? 34.5 : 33.5);
    const uri = c.toDataURL("image/png");
    const fav = $("#favicon"), appIcon = $("#apple-icon");
    if (fav) { fav.type = "image/png"; fav.href = uri; }
    if (appIcon) appIcon.href = uri;
  } catch (e) { /* static favicon.svg stays in place */ }
}
function themeColours() {
  const t = C.themes[app.settings.theme] || C.themes[C.defaults.theme], v = isDark() ? t.dark : t.light;
  const c = x => x ? U.css(x) : null;
  return { ground: c(v.ground), sheet: c(v.sheet), ink: c(v.ink), muted: c(v.muted), faint: c(v.faint), line: c(v.line), accent: c(v.accent), houses: (v.houses || []).map(U.css), paperRules: c(v.paperRules), margin: c(v.margin) };
}

/* ── choosing people ───────────────────────────────────────────────────── */
function visibleIds() { const v = M.visible(app.model, app.state); return new Set(v ? v.descendants().map(n => n.data.p.id) : []); }
function mark() { document.body.classList.toggle("has-sel", !!app.focusId()); if (app.view) app.view.mark(); }
function select(id, opts = {}) {
  const st = app.state;
  if (!id) {
    if (P.isOpen() && !P.close()) return;
    st.sel = null; mark(); setHash(null); if (app.view) app.view.room(); return;
  }
  const p = app.model.get(id); if (!p) return;
  if (!P.show(id)) return;
  let redraw = false;
  if (st.trace && !visibleIds().has(M.anchor(p).id)) { st.trace = null; redraw = true; drawTraceBar(); }
  for (const a of M.chain(app.model, id).slice(0, -1)) if (st.folded.delete(a.id)) redraw = true;
  st.sel = id;
  if (redraw) app.view.render({ animate: true }); else mark();
  const go = () => app.view.focus(id, true);
  redraw ? setTimeout(go, app.reduced ? 0 : 380) : requestAnimationFrame(go);
  setHash(id);
  if (pendingTrace) { pendingTrace = false; resetSearchHint(); trace(id); }
}
let hoverFrame = 0;
function hover(id) {
  if (app.state.hover === id) return;
  app.state.hover = id;
  if (!hoverFrame) hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; if (app.view) app.view.mark(); });
}
function toggle(id) {
  const st = app.state, p = app.model.get(id);
  if (!p || !p.kids.length) return;
  if (st.trace) { toast("Only one line is showing. Choose Show everyone to open the other branches."); return; }
  if (st.folded.has(id)) st.folded.delete(id); else st.folded.add(id);
  app.view.render({ animate: true });
}
function saved(id) {
  if (app.model.get(id)) select(id, { from: "save" });
  else pendingSelect = id;
}

/* ── tracing one line ──────────────────────────────────────────────────── */
function trace(id, opts = {}) {
  const st = app.state, was = !!st.trace, v = app.view;
  if (!id) { if (!st.trace) return; st.trace = null; }
  else { if (!app.model.get(id)) return; st.trace = { id, desc: !!opts.desc, other: opts.other || null }; }
  drawTraceBar();
  /* the zoom before tracing belongs to this view only; another view keeps its own */
  if (!was && st.trace) scaleBefore = v.zoomable ? { v, k: v.scale } : null;
  v.render({ animate: true });
  const after = () => {
    if (app.view !== v) return;
    if (st.trace && app.viewName === "tree") v.fit({ min: window.innerWidth < 720 ? 0.85 : 0 });
    else if (!st.trace && scaleBefore && scaleBefore.v === v) v.setScale(scaleBefore.k);
    if (!st.trace) scaleBefore = null;
    const f = app.focusId(); if (f) v.focus(f, false);
  };
  setTimeout(after, app.reduced ? 0 : 540);
  mark(); P.refresh();
}
function drawTraceBar() {
  const bar = $("#tracebar"), t = app.state.trace, p = t && app.model.get(t.id);
  bar.replaceChildren();
  if (!p) { bar.hidden = true; sizeChanged(); return; }
  const lang = app.lang(), model = app.model, chain = M.chain(model, t.id);
  bar.hidden = false;
  const say = h("p", { class: "tb-say" }, "The line of ", h("strong", { text: M.name(p, lang) }),
    chain.length > 1 ? `, ${U.plural(chain.length, "generation")} back to ${M.name(chain[0], lang)}.` : ", the founder.");
  const desc = h("input", { type: "checkbox", id: "tb-desc", checked: t.desc });
  desc.addEventListener("change", () => { t.desc = desc.checked; app.view.render({ animate: true }); });
  const cmpIn = h("input", { type: "search", id: "tb-cmp", placeholder: window.innerWidth < 720 ? "Compare with…" : "Compare with someone", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": "tb-res", "aria-autocomplete": "list", "aria-label": "Compare with someone" });
  const cmpList = h("ul", { id: "tb-res", class: "results", role: "listbox", hidden: true });
  combo(cmpIn, cmpList, q => { t.other = q.id; drawTraceBar(); app.view.render({ animate: true }); });
  const row = h("div", { class: "tb-row" }, say,
    h("label", { class: "check on-band", for: "tb-desc" }, desc, h("span", { class: "long", text: "Their descendants too" }), h("span", { class: "short", text: "Descendants" })),
    h("div", { class: "tb-cmp" }, cmpIn, cmpList),
    h("div", { class: "tb-acts" },
      h("button", { type: "button", class: "btn band", onclick: () => PR.open({ chart: "line", person: t.id }) }, U.icon("print"), h("span", { text: "Print this line" })),
      h("button", { type: "button", class: "btn band solid", onclick: () => trace(null) }, U.icon("close"), h("span", { text: "Show everyone" }))));
  bar.append(row);
  const other = t.other && model.get(t.other);
  if (other) {
    const rel = M.relation(model, t.id, other.id, lang);
    bar.append(h("div", { class: "tb-rel" },
      h("p", {}, h("span", { text: rel ? rel.text : "" }), rel && rel.commonText ? h("span", { class: "tb-common", text: " " + rel.commonText }) : null),
      h("button", { type: "button", class: "plink on-band", text: `Stop comparing with ${M.given(other, lang)}`, onclick: () => { t.other = null; drawTraceBar(); app.view.render({ animate: true }); } })));
  }
  sizeChanged();
}

/* ── search ────────────────────────────────────────────────────────────── */
const idx = () => app.index || (app.index = M.index(app.model));
function context(p) {
  const lang = app.lang();
  if (p.partner) return `${p.sex === "F" ? "wife" : "husband"} of ${M.name(p.partner, lang)}`;
  if (p.parentP) return `${p.sex === "F" ? "daughter" : "son"} of ${M.name(p.parentP, lang)} · ${U.roman(p.depth + 1)}`;
  return "the founder";
}
function combo(input, list, onPick) {
  let hits = [], active = -1;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const draw = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
    const lang = app.lang();
    list.replaceChildren(...(hits.length ? hits.map((p, i) => {
      const alt = showBoth() ? U.langs.filter(l => l !== lang).map(l => M.nameIn(p, l)).find(Boolean) : null;
      return h("li", { role: "option", id: `${list.id}-${i}`, "data-i": i, "aria-selected": String(i === active), class: i === active ? "on" : "" },
        h("span", { class: "r-name", text: M.name(p, lang) }), alt ? h("span", { class: "r-alt", text: alt }) : null, h("span", { class: "r-ctx", text: context(p) }));
    }) : [h("li", { class: "r-none", role: "option", "aria-disabled": "true", text: "Nobody by that name yet." })]));
    list.hidden = false; input.setAttribute("aria-expanded", "true");
    if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`); else input.removeAttribute("aria-activedescendant");
  };
  const find = () => { hits = M.search(idx(), input.value, 8); active = hits.length ? 0 : -1; draw(); };
  const choose = p => { close(); input.value = ""; onPick(p); };
  input.addEventListener("input", find);
  input.addEventListener("focus", () => { if (input.value.trim()) find(); });
  input.addEventListener("blur", () => setTimeout(close, 140));
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); active = (active + 1) % hits.length; draw(); }
    else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); active = (active - 1 + hits.length) % hits.length; draw(); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[active]) choose(hits[active]); }
    else if (e.key === "Escape") { e.stopPropagation(); if (!list.hidden) close(); else if (input.value) input.value = ""; else input.blur(); }
  });
  list.addEventListener("pointerdown", e => e.preventDefault());
  list.addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) choose(hits[+li.dataset.i]); });
}
function resetSearchHint() { const q = $("#q"); q.placeholder = "Find someone"; $(".find").classList.remove("asking"); }

/* ── views ─────────────────────────────────────────────────────────────── */
function switchView(name, keepHash) {
  if (!VIEWS.includes(name)) name = "tree";
  app.viewName = name; app.settings.view = name; keepSettings();
  const Cls = name === "fan" ? V.Fan : name === "list" ? V.List : V.Tree;
  app.view = new Cls(app);
  app.view.mount($("#host"));
  app.view.render({ animate: false });
  $$(".viewsw button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === name)));
  $("#zoom").hidden = name === "list";
  document.body.dataset.view = name;
  mark();
  if (app.state.sel) requestAnimationFrame(() => app.view.focus(app.state.sel, false));
  if (!keepHash) setHash(app.state.sel);
}

/* ── the address bar: #tree, #fan, #list, or #p-… for one person ───────── */
function setHash(id) {
  const want = id ? U.toHash(id) : app.viewName;
  if (location.hash.slice(1) === want) return;
  lastHash = want;
  try { location.replace("#" + want); } catch (e) { /* some frames refuse; the page still works */ }
}
function readHash() {
  const raw = location.hash.slice(1);
  if (!raw || raw === lastHash) return;
  lastHash = raw;
  if (VIEWS.includes(raw)) { if (app.state.sel) select(null); if (raw !== app.viewName) switchView(raw, true); return; }
  const id = U.fromHash(raw);
  if (id && app.model.get(id)) select(id, { from: "hash" });
}

/* ── small things that speak ───────────────────────────────────────────── */
let toastTimer = 0;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 4200);
}
function tip(text, e) {
  const t = $("#tip");
  if (text === null) { t.hidden = true; return; }
  if (typeof text === "string") { t.textContent = text; t.hidden = false; }
  if (t.hidden || !e) return;
  const x = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8), y = Math.min(e.clientY + 18, window.innerHeight - t.offsetHeight - 8);
  t.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function sizeChanged() {
  const top = $("#top").offsetHeight + ($("#tracebar").hidden ? 0 : $("#tracebar").offsetHeight) + ($("#notice").hidden ? 0 : $("#notice").offsetHeight);
  document.documentElement.style.setProperty("--top-h", top + "px");
}
function showNotice() { const n = $("#notice"); n.textContent = S.notice || ""; n.hidden = !S.notice; sizeChanged(); }

/* ── settings ──────────────────────────────────────────────────────────── */
function setSetting(key, val) {
  app.settings[key] = val;
  /* until someone picks a symbol, it follows the language */
  if (key === "names" && !app.settings.symbolChosen) { app.settings.symbol = val === "te" ? "te" : "en"; applyTheme(); }
  if (key === "names") applyTitle();
  keepSettings();
  if (key === "theme" || key === "mode" || key === "symbol") applyTheme();
  app.index = null;
  const relayout = ["names", "spouses", "lifespans", "textSize"].includes(key);
  app.view.render(relayout ? { animate: true } : { restyle: true });
  buildSettings(true); drawBelow(); drawTraceBar(); P.refresh(); PR.refresh();
}
function openSettings() {
  const box = $("#settings");
  buildSettings();
  box.hidden = false; $("#b-settings").setAttribute("aria-expanded", "true");
  const f = box.querySelector("[aria-checked=true], button"); if (f) f.focus();
}
function openSignIn() {
  openSettings();
  const f = $("#set-google") || $("#set-link-email") || $("#set-signout");
  if (f) { f.scrollIntoView({ block: "center", behavior: app.reduced ? "auto" : "smooth" }); f.focus({ preventScroll: true }); }
}
function closeSettings(back = true) {
  const box = $("#settings"); if (box.hidden) return;
  box.hidden = true; $("#b-settings").setAttribute("aria-expanded", "false");
  if (back) $("#b-settings").focus();
}
function buildSettings(keepFocus) {
  const box = $("#settings"), focused = keepFocus && document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : null;
  const scroll = box.scrollTop, st = app.settings;
  const radio = (group, value, current, label, onPick, extra) => h("button", Object.assign({ type: "button", role: "radio", id: `set-${group}-${value}`, "aria-checked": String(String(value) === String(current)), onclick: () => onPick(value) }, extra || {}), label);
  const seg = (group, label, options, current, onPick) => h("div", { class: "set-row" }, h("span", { class: "f-label", id: `set-${group}-l`, text: label }),
    h("div", { class: "seg", role: "radiogroup", "aria-labelledby": `set-${group}-l` }, options.map(([v, t]) => radio(group, v, current, t, onPick))));
  const toggleRow = (key, label) => {
    const c = h("input", { type: "checkbox", id: `set-${key}`, checked: st[key] !== false });
    c.addEventListener("change", () => setSetting(key, c.checked));
    return h("label", { class: "check", for: `set-${key}` }, c, h("span", { text: label }));
  };
  const themes = h("div", { class: "themes", role: "radiogroup", "aria-label": "Colours" }, Object.entries(C.themes).map(([key, t]) =>
    radio("theme", key, st.theme, [swatch(t), h("span", { class: "tn", text: t.name })], v => setSetting("theme", v), { class: "theme", title: t.note })));
  const lines = h("div", { class: "lines", role: "radiogroup", "aria-label": "Lines" }, Object.entries(C.lines).map(([key, l]) =>
    radio("lines", key, st.lines, [linePreview(key), h("span", { class: "tn", text: l.name })], v => setSetting("lines", v), { class: "lstyle", title: l.note })));
  const langs = U.langs.map(l => [l, U.langName(l)]).concat(U.langs.length > 1 ? [["both", "Both"]] : []);
  const folds = h("div", { class: "row" },
    h("button", { type: "button", class: "btn quiet small", id: "set-open", onclick: () => { app.state.folded.clear(); app.view.render({ animate: true }); toast("Every branch is open."); } }, U.icon("plus"), h("span", { text: "Open every branch" })),
    h("button", { type: "button", class: "btn quiet small", id: "set-fold", onclick: () => { foldFrom(4); app.view.render({ animate: true }); toast("Folded after the fourth generation."); } }, U.icon("minus"), h("span", { text: "Fold after generation IV" })));
  const rec = h("div", { class: "set-rec" }, h("p", { class: "hint", text: modeText("settings") }), S.backend === "firebase" ? signInBlock() : null,
    S.backend === "firebase" && S.isAdmin ? editorsBlock() : null,
    h("div", { class: "row" }, h("button", { type: "button", class: "btn quiet small", onclick: exportAll, disabled: !S.canSave() }, U.icon("down"), h("span", { text: "Download everyone (JSON)" }))));
  if (S.mode === "local" || S.isAdmin) {
    const file = h("input", { type: "file", id: "set-import", accept: "application/json,.json", class: "visually-hidden" });
    file.addEventListener("change", () => importFile(file));
    rec.lastChild.append(h("label", { class: "btn quiet small", for: "set-import" }, U.icon("up"), h("span", { text: "Bring in a file" })), file);
  }
  box.replaceChildren(
    h("div", { class: "set-top" }, h("h2", { id: "set-title", text: "Settings" }), h("button", { type: "button", class: "icon-btn", "aria-label": "Close settings", title: "Close", onclick: () => closeSettings() }, U.icon("close"))),
    h("section", { class: "set-sec" }, h("h3", { text: "Colours" }), themes, seg("mode", "Light or dark", [["auto", "As the device"], ["light", "Light"], ["dark", "Dark"]], st.mode, v => setSetting("mode", v))),
    h("section", { class: "set-sec" }, h("h3", { text: "Lines" }), lines, h("p", { class: "hint", text: (C.lines[st.lines] || {}).note || "" }), toggleRow("lineColours", "A colour for each family line")),
    h("section", { class: "set-sec" }, h("h3", { text: "Names" }),
      seg("symbol", "Family symbol and tab icon", [["en", `${symbolGlyph("en")} (English)`], ["te", `${symbolGlyph("te")} (Telugu)`]], st.symbol || "en", v => { app.settings.symbolChosen = true; setSetting("symbol", v); }),
      U.langs.length > 1 ? seg("names", "Language for names and stories", langs, st.names, v => { app.settings.namesChosen = true; setSetting("names", v); }) : null,
      toggleRow("spouses", "Husbands and wives beside each person"), toggleRow("lifespans", "Years of birth and death"),
      seg("size", "Text size", SIZES, st.textSize, v => setSetting("textSize", +v))),
    h("section", { class: "set-sec" }, h("h3", { text: "Branches" }), folds),
    h("section", { class: "set-sec" }, h("h3", { text: "The record" }), rec));
  box.scrollTop = scroll;
  if (focused) { const f = box.querySelector("#" + CSS.escape(focused)); if (f) f.focus({ preventScroll: true }); }
}
/* signing in to save to the family record on Firebase */
function signInBlock() {
  if (S.awaitingLinkEmail) {
    const input = h("input", { type: "email", id: "set-link-email", autocomplete: "email", placeholder: "name@example.com" });
    const err = h("p", { class: "err", role: "alert" });
    const finish = async () => {
      err.textContent = ""; doneBtn.disabled = true;
      try { const me = await S.finishEmailLink(input.value); toast(`Signed in as ${me.email}.`); }
      catch (e) { err.textContent = S.signInError(e); doneBtn.disabled = false; input.focus(); }
    };
    input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); finish(); } });
    const doneBtn = h("button", { type: "button", class: "btn primary small", onclick: finish }, h("span", { text: "Finish signing in" }));
    const cancelBtn = h("button", { type: "button", class: "btn quiet small", onclick: () => S.cancelEmailLink() }, h("span", { text: "Cancel" }));
    return h("div", { class: "signin" },
      h("label", { class: "f", for: "set-link-email" }, h("span", { class: "f-label", text: "Confirm your email to complete the sign-in link" }), input),
      err, h("div", { class: "row" }, doneBtn, cancelBtn));
  }
  if (S.signedIn()) {
    return h("div", { class: "signin" },
      h("div", { class: "row" }, h("button", { type: "button", class: "btn quiet small", id: "set-signout", onclick: async () => { await S.signOut(); toast("Signed out on this device."); } }, U.icon("close"), h("span", { text: `Sign out ${S.account.email}` }))));
  }
  const err = h("p", { class: "err", role: "alert" });
  const sent = h("p", { class: "signin-ok", role: "status", hidden: true });
  const gBtn = h("button", { type: "button", class: "btn primary small", id: "set-google", onclick: async () => {
    err.textContent = ""; gBtn.disabled = true;
    try { const me = await S.signInWithGoogle(); toast(`Signed in as ${me.email}.`); }
    catch (e) { const msg = S.signInError(e); if (msg) err.textContent = msg; gBtn.disabled = false; }
  } }, U.icon("people"), h("span", { text: "Sign in with Google" }));

  const emailIn = h("input", { type: "email", id: "set-link-email", autocomplete: "email", placeholder: "name@example.com" });
  const sendLink = async () => {
    err.textContent = ""; sent.hidden = true; linkBtn.disabled = true;
    try {
      const to = await S.sendSignInLink(emailIn.value);
      emailIn.value = "";
      sent.textContent = `Sent a sign-in link to ${to}. Open that email and follow the link to finish signing in.`;
      sent.hidden = false;
    } catch (e) { err.textContent = S.signInError(e); emailIn.focus(); }
    finally { linkBtn.disabled = false; }
  };
  emailIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); sendLink(); } });
  const linkBtn = h("button", { type: "button", class: "btn quiet small", id: "set-send-link", onclick: sendLink }, U.icon("link"), h("span", { text: "Email me a sign-in link" }));

  return h("div", { class: "signin" },
    h("div", { class: "row" }, gBtn),
    h("div", { class: "signin-or" },
      h("label", { class: "f", for: "set-link-email" }, h("span", { class: "f-label", text: "Or get a one-time link by email" }), emailIn),
      h("div", { class: "row" }, linkBtn)),
    sent, err);
}
/* owner control over which email addresses may edit the family tree */
function editorsBlock() {
  const entries = S.editors.slice();
  if (S.ownerEmail && !entries.some(e => (e.email || e.id) === S.ownerEmail)) entries.unshift({ id: S.ownerEmail, email: S.ownerEmail, role: "admin" });
  const list = h("ul", { class: "ed-list" }, entries.map(e => {
    const email = e.email || e.id;
    const isOwner = email === S.ownerEmail;
    return h("li", {},
      h("span", { class: "ed-who" }, email, e.note ? h("span", { class: "ed-tag", text: `· ${e.note}` }) : null, isOwner ? h("span", { class: "ed-tag", text: "(owner)" }) : null),
      !isOwner ? h("button", { type: "button", class: "plink danger", text: "Remove", onclick: async () => {
        try { await S.removeEditor(email); toast(`Removed ${email}.`); } catch (ex) { toast(S.why(ex)); }
      } }) : null);
  }));
  const emailIn = h("input", { type: "email", id: "set-ed-email", autocomplete: "off", placeholder: "family.member@example.com", "aria-label": "Family member email address" });
  const noteIn = h("input", { type: "text", id: "set-ed-note", autocomplete: "off", placeholder: "Who this is (optional)", "aria-label": "Name or note (optional)" });
  const err = h("p", { class: "err", role: "alert" });
  const add = async () => {
    err.textContent = ""; addBtn.disabled = true;
    try {
      const added = await S.addEditor(emailIn.value, noteIn.value);
      emailIn.value = ""; noteIn.value = "";
      toast(`${added} can now edit the tree.`);
    } catch (ex) { err.textContent = S.why(ex); emailIn.focus(); }
    finally { addBtn.disabled = false; }
  };
  emailIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  noteIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  const addBtn = h("button", { type: "button", class: "btn quiet small", onclick: add }, U.icon("plus"), h("span", { text: "Allow this email to edit" }));
  return h("div", { class: "ed-box" },
    h("h4", { text: "Who can edit" }),
    h("p", { class: "hint", text: "People on this list can sign in with Google or an emailed link to add and edit family records." }),
    list,
    h("div", { class: "ed-add" }, emailIn, noteIn, err, h("div", { class: "row" }, addBtn)));
}
function swatch(t) {
  const v = isDark() ? t.dark : t.light, c = U.css;
  return U.s("svg", { viewBox: "0 0 96 56", class: "sw", "aria-hidden": "true" },
    U.s("rect", { width: 96, height: 56, rx: 9, fill: c(v.ground) }),
    v.paperRules ? [16, 28, 40].map(y => U.s("line", { x1: 0, x2: 96, y1: y + 6, y2: y + 6, stroke: c(v.paperRules), "stroke-width": 0.8 })) : null,
    U.s("path", { d: L.ribbon([20, 28], [52, 14], 2.2, 1.4), fill: c(v.line) }),
    U.s("path", { d: L.ribbon([20, 28], [52, 42], 2.2, 1.4), fill: c(v.line) }),
    U.s("path", { d: L.ribbon([20, 28], [52, 28], 2.8, 2), fill: c(v.accent) }),
    U.s("rect", { x: 11, y: 24, width: 8, height: 8, rx: 1.6, fill: c(v.accent) }),
    [14, 28, 42].map((y, i) => [U.s("circle", { cx: 58, cy: y, r: 3, fill: c(i === 1 ? v.accent : v.ink) }), U.s("rect", { x: 65, y: y - 2.5, width: i === 1 ? 22 : 18, height: 5, rx: 2.5, fill: c(i === 1 ? v.accentText : v.ink) })]));
}
function linePreview(style) {
  const svg = U.s("svg", { viewBox: "0 0 96 56", class: "lp", "aria-hidden": "true" });
  const S0 = [18, 28], ends = [[62, 11], [62, 28], [62, 45]], wid = [2.4, 1.5, 1.1];
  ends.forEach((E, i) => {
    if (style === "branch") svg.append(U.s("path", { d: L.ribbon(S0, E, wid[i], wid[i] * 0.7, 0.55), fill: "currentColor" }));
    else if (style === "bracket") svg.append(U.s("path", { d: L.bracket(S0, E, 5, 46), fill: "none", stroke: "currentColor", "stroke-width": 1.2 }));
    else svg.append(U.s("path", { d: L.curve(S0, E, 0.55), fill: "none", stroke: "currentColor", "stroke-width": 1.2 }));
    svg.append(U.s("circle", { cx: E[0] + 6, cy: E[1], r: 3, fill: "currentColor" }));
    svg.append(U.s("rect", { x: E[0] + 13, y: E[1] - 2, width: 16, height: 4, rx: 2, fill: "currentColor", opacity: 0.5 }));
  });
  svg.append(U.s("rect", { x: 9, y: 24, width: 8, height: 8, rx: 1.6, fill: "currentColor" }));
  return svg;
}
function foldFrom(gen) { app.state.folded.clear(); for (const p of app.model.blood) if (p.depth >= gen - 1 && p.kids.length) app.state.folded.add(p.id); }
async function exportAll() {
  try { const r = await S.saveFile(`${U.norm(U.T(C.family.surname, U.primary)) || "family"}-family-tree.json`, S.exportJSON(app.model), "application/json"); if (r === "saved") toast("Saved."); }
  catch (e) { toast("The file could not be saved here."); }
}
async function importFile(input) {
  const file = input.files && input.files[0]; input.value = "";
  if (!file) return;
  try { const n = await S.importJSON(await file.text(), app.model); toast(n ? `Brought in changes for ${U.plural(n, "person", "people")}.` : "Nothing in that file differs from the tree."); }
  catch (e) { toast(e && e.message && !e.code ? e.message : S.why(e)); }
}
function modeText(where) {
  if (S.backend === "firebase") {
    if (S.mode === "connecting") return "Connecting to the family record…";
    if (S.signedIn() && S.canWrite) return `Signed in as ${S.account.email}. Changes appear for everyone right away, and every change can be undone.`;
    if (S.signedIn()) return `Signed in as ${S.account.email}, which can read but not edit yet. Open Share (the arrow at the top) and choose Ask to edit.`;
    return where === "settings"
      ? "Anyone with the link can read this tree. Family members on the editors list can sign in here with Google or an emailed link to add to it."
      : "Anyone with the link can read this tree. Family members on the editors list sign in under Settings, then The record, with Google or an emailed link; changes show up for everyone right away.";
  }
  if (S.mode === "shared") return S.canWrite ? "Everyone with access to this page sees the same tree. Each change is kept in that person's history and can be undone." : "You can read this tree. To add to it, ask whoever shared it with you for Contributor access.";
  if (S.mode === "local") return "This copy is not connected to the shared record, so changes stay in this browser. Download them to keep them.";
  if (S.mode === "connecting") return "Connecting to the shared record…";
  return S.notice || "Open this page on claude.ai, signed in, to add to it.";
}

/* ── below the tree ────────────────────────────────────────────────────── */
const drawBelowSoon = U.debounce(() => drawBelow(), 160);
const plink = (p, text) => h("button", { type: "button", class: "plink", onclick: () => { select(p.id, { from: "below" }); window.scrollTo({ top: 0, behavior: app.reduced ? "auto" : "smooth" }); }, text: text || M.name(p, app.lang()) });
function drawBelow() {
  const box = $("#below"), m = app.model; if (!m || !m.root) return;
  const lang = app.lang();
  /* about the record */
  const byGen = []; for (const p of m.blood) byGen[p.depth] = (byGen[p.depth] || 0) + 1;
  const most = Math.max(1, ...byGen);
  const narr = C.family.narrator && m.get(C.family.narrator);
  const rev = /revised (.+)$/i.exec((window.TREE_DATA && window.TREE_DATA.source) || "");
  const about = h("section", { class: "b-about", "aria-labelledby": "h-about" },
    h("div", { class: "b-text" },
      h("h2", { id: "h-about", text: "About this record" }),
      h("p", { class: "lead", text: U.Tf(C.family.intro, lang) }),
      h("p", { text: `${U.plural(m.blood.length + m.married.length, "person", "people")} across ${U.plural(m.generations, "generation")}: ${m.blood.length} born into the family, ${m.married.length} who married into it.` }),
      narr ? h("p", {}, "Told by ", plink(narr, M.fullName(narr, lang)), rev ? `, and last written down on ${rev[1]}. What the family adds now is kept with it.` : ".") : null),
    h("figure", { class: "b-gens" },
      h("figcaption", { text: "Born into the family, by generation" }),
      h("ol", {}, byGen.map((n, d) => h("li", {}, h("span", { class: "g", text: U.roman(d + 1) }), h("span", { class: "track" }, h("span", { class: "bar", style: { width: (100 * n / most).toFixed(1) + "%" } })), h("span", { class: "c", text: String(n) }))))));
  /* recent changes */
  const feed = S.history.slice(0, 12);
  S.resolve(feed.map(e => e.by)).then(ok => { if (ok) drawBelowSoon(); });
  const changes = h("section", { class: "b-changes", "aria-labelledby": "h-changes" }, h("h2", { id: "h-changes", text: "Recent changes" }),
    feed.length ? h("ol", { class: "feed" }, feed.map(e => {
      const p = m.get(e.pid);
      return h("li", {}, p ? plink(p) : h("span", { class: "gone", text: e.name || "Someone no longer in the tree" }),
        h("p", { class: "meta", text: `${S.nameOf(e.by) || "Someone"} ${e.summary || "made a change"}, ${U.fmtDay(e.at)}` }));
    })) : h("p", { class: "note", text: "Nothing yet. When someone adds a memory, a saying or a new child, it shows here." }));
  /* how to add */
  const how = h("section", { class: "b-how", "aria-labelledby": "h-how" }, h("h2", { id: "h-how", text: "Adding to the tree" }),
    h("p", { text: "Pick anyone to open their page. A saying or a memory takes a line or two, right there; Edit holds the rest: dates, work, accomplishments, a short CV, links and a photograph." }),
    h("p", { text: "To add someone new, open their mother's or father's page and choose Add a child. Husbands and wives, brothers and sisters, and the founder's parents are added the same way." }),
    U.langs.length > 1 ? h("p", { text: `Anything can be written in ${U.langs.map(U.langName).join(" and ")}. Switch the language at the top of the form; whatever is left empty in one shows in the other.` }) : null,
    h("p", { class: "mode", text: modeText() }));
  /* everyone, A to Z */
  const rows = [...m.people.values()].filter(p => !p.placeholder && (p.partner ? m.inChart.has(p.partner.id) : m.inChart.has(p.id)))
    .map(p => ({ p, n: M.name(p, lang) })).sort((a, b) => U.norm(a.n).localeCompare(U.norm(b.n)) || a.p.depth - b.p.depth);
  const groups = [];
  for (const r of rows) { const k = Array.from(r.n.normalize("NFC"))[0].toUpperCase(); const g = groups[groups.length - 1]; if (g && g[0] === k) g[1].push(r); else groups.push([k, [r]]); }
  const index = h("section", { class: "b-index", "aria-labelledby": "h-index" }, h("h2", { id: "h-index", text: "Everyone, A to Z" }),
    h("div", { class: "az" }, groups.map(([k, rs]) => h("div", { class: "az-g" }, h("h3", { text: k }),
      h("ul", {}, rs.map(r => h("li", {}, plink(r.p, r.n), h("span", { class: "g", text: r.p.partner ? `married ${M.given(r.p.partner, lang)}` : U.roman(r.p.depth + 1) }))))))));
  box.replaceChildren(about, h("div", { class: "b-pair" }, changes, how), index);
}

/* ── sharing: a panel with the link, ways to send it, and who has access ── */
let shareWhole = false, copiedTimer = 0;
function shareTarget() {
  const p = !shareWhole && app.state.sel && app.model.get(app.state.sel);
  const base = location.origin + location.pathname.replace(/index\.html$/, "");
  return { p, url: p ? `${base}#${U.toHash(p.id)}` : base };
}
function shareText(p) {
  const title = U.anyT(C.family.title);
  return p ? `${M.name(p, U.primary)} in the ${title}` : `The ${title}: our family's story, generation by generation.`;
}
function openShare() {
  closeSettings(false);
  shareWhole = false;
  const box = $("#sharebox"); buildShare();
  box.hidden = false; $("#b-share").setAttribute("aria-expanded", "true");
  const f = $("#sh-copy"); if (f) f.focus();
}
function closeShare(back = true) {
  const box = $("#sharebox"); if (!box || box.hidden) return;
  box.hidden = true; $("#b-share").setAttribute("aria-expanded", "false");
  if (back) $("#b-share").focus();
}
async function copyText(text, input) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    /* older browsers: copy from the selected field */
    if (input) { input.focus(); input.select(); try { if (document.execCommand("copy")) return true; } catch (ex) {} }
    return false;
  }
}
function buildShare(keepFocus) {
  const box = $("#sharebox"); if (!box) return;
  const focused = keepFocus && document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : null;
  const { p, url } = shareTarget(), text = shareText(p), sel = app.state.sel && app.model.get(app.state.sel);
  const field = h("input", { type: "text", id: "sh-url", readonly: true, value: url, "aria-label": "Link to share", onfocus: e => e.target.select() });
  const copyLabel = h("span", { text: "Copy link" });
  const copyBtn = h("button", { type: "button", class: "btn primary", id: "sh-copy", onclick: async () => {
    const ok = await copyText(url, field);
    clearTimeout(copiedTimer);
    copyLabel.textContent = ok ? "Copied" : "Press Ctrl+C or ⌘C";
    copyBtn.classList.toggle("done", ok);
    if (ok) toast("Link copied. Paste it into a message or an email.");
    copiedTimer = setTimeout(() => { copyLabel.textContent = "Copy link"; copyBtn.classList.remove("done"); }, 2400);
  } }, U.icon("link"), copyLabel);
  const which = sel ? h("div", { class: "seg sh-which", role: "radiogroup", "aria-label": "What to share" },
    [[false, `${M.given(sel, U.primary)}'s page`], [true, "The whole tree"]].map(([whole, label]) =>
      h("button", { type: "button", role: "radio", id: `sh-w-${whole ? "all" : "one"}`, "aria-checked": String(shareWhole === whole), text: label,
        onclick: () => { shareWhole = whole; buildShare(true); } }))) : null;
  const msg = `${text}\n${url}`;
  const send = h("div", { class: "sh-send" },
    h("a", { class: "btn quiet small", href: `https://wa.me/?text=${encodeURIComponent(msg)}`, target: "_blank", rel: "noopener noreferrer" }, h("span", { text: "WhatsApp" })),
    h("a", { class: "btn quiet small", href: `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(msg)}` }, h("span", { text: "Email" })),
    navigator.share ? h("button", { type: "button", class: "btn quiet small", onclick: async () => {
      try { await navigator.share({ title: U.anyT(C.family.title), text, url }); } catch (e) { /* closed without sharing */ }
    } }, U.icon("share"), h("span", { text: "More…" })) : null);

  box.replaceChildren(
    h("div", { class: "set-top" }, h("h2", { id: "sh-title", text: "Share" }), h("button", { type: "button", class: "icon-btn", "aria-label": "Close sharing", title: "Close", onclick: () => closeShare() }, U.icon("close"))),
    h("section", { class: "set-sec" },
      which,
      h("div", { class: "sh-link" }, field, copyBtn),
      send),
    h("section", { class: "set-sec" },
      h("h3", { text: "Who has access" }),
      h("p", { class: "sh-line" }, h("strong", { text: "Anyone with the link" }), " can read the tree. They don't need to sign in."),
      accessBlock()),
    contributorsBlock());
  if (focused) { const f = document.getElementById(focused); if (f) f.focus(); }
}
function accessBlock() {
  if (S.backend !== "firebase") return h("p", { class: "hint", text: "This copy is not connected to the shared record, so no one else can edit it." });
  if (!S.signedIn()) return h("div", {},
    h("p", { class: "sh-line" }, h("strong", { text: "To help edit," }), S.hasJoinCode()
      ? " sign in. You opened an invite link, so you can edit as soon as you are signed in."
      : " sign in with Google or any email address, then ask to edit. If someone sent you an invite link, sign in after opening it and you can edit straight away."),
    h("div", { class: "row" }, h("button", { type: "button", class: "btn quiet small", onclick: () => { closeShare(false); openSignIn(); } }, U.icon("people"), h("span", { text: "Sign in" }))));
  if (S.isAdmin) return h("div", {}, requestsBlock(), inviteLinkBlock(), inviteBlock());
  if (S.canWrite) return h("p", { class: "sh-line" }, `You can edit as ${S.account.email}. To bring someone else in, send them this link: they can sign in and ask to edit, and the owner approves it with one tap.`);
  return askBlock();
}
/* a signed-in reader asks to edit; the owner sees it in their Share panel */
function askBlock() {
  const r = S.myRequest;
  if (r) return h("div", { class: "sh-done", role: "status" },
    h("p", { text: `You asked to edit on ${dayText(r.at)}, signed in as ${S.account.email}. As soon as the owner approves, the edit buttons appear here by themselves.` }),
    h("button", { type: "button", class: "plink", text: "Withdraw the request", onclick: async () => { try { await S.cancelRequest(); } catch (ex) { toast(S.why(ex)); } } }));
  const note = h("input", { type: "text", id: "sh-ask-note", autocomplete: "off", maxlength: 300, placeholder: "Who you are, e.g. Gopal's son (optional)", "aria-label": "A note for the owner (optional)" });
  const err = h("p", { class: "err", role: "alert" });
  const ask = async () => {
    err.textContent = ""; btn.disabled = true;
    try { await S.requestAccess(note.value); toast("Request sent."); }
    catch (ex) { err.textContent = S.why(ex); btn.disabled = false; }
  };
  note.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); ask(); } });
  const btn = h("button", { type: "button", class: "btn primary small", id: "sh-ask", onclick: ask }, h("span", { text: "Ask to edit" }));
  return h("div", {},
    h("p", { class: "sh-line", text: `You are signed in as ${S.account.email}, which can read the tree but not edit it yet.` }),
    h("div", { class: "ed-add" }, note, err, h("div", { class: "row" }, btn)));
}
const dayText = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };
/* the owner: people waiting for an answer */
function requestsBlock() {
  const list = S.requests || [];
  if (!list.length) return null;
  return h("div", { class: "sh-req" },
    h("h4", { text: `Asking to edit · ${list.length}` }),
    h("ul", { class: "ed-list" }, list.map(r => h("li", {},
      h("span", { class: "ed-who" }, r.name ? h("strong", { text: r.name + " " }) : null, r.email,
        r.note ? h("span", { class: "ed-tag", text: `· ${r.note}` }) : null,
        h("span", { class: "ed-tag", text: dayText(r.at) })),
      h("span", { class: "ed-acts" },
        h("button", { type: "button", class: "btn primary small", text: "Approve", onclick: async e => {
          e.currentTarget.disabled = true;
          try { await S.approveRequest(r.email, r.name || r.note || ""); toast(`${r.email} can now edit.`); } catch (ex) { toast(S.why(ex)); e.currentTarget.disabled = false; }
        } }),
        h("button", { type: "button", class: "plink danger", text: "Decline", onclick: async () => {
          try { await S.declineRequest(r.email); } catch (ex) { toast(S.why(ex)); }
        } }))))));
}
/* the owner: one link that lets family members in without waiting */
function inviteLinkBlock() {
  const url = S.inviteUrl();
  const head = h("h4", { text: "Invite link" });
  if (!url) return h("div", {}, head,
    h("p", { class: "hint", text: "Make a link that lets anyone who opens it and signs in edit straight away, with no approval needed. Share it only in family groups; you can switch it off at any time." }),
    h("div", { class: "row" }, h("button", { type: "button", class: "btn quiet small", id: "sh-mk-inv", onclick: async () => {
      try { await S.makeInvite(); } catch (ex) { toast(S.why(ex)); }
    } }, U.icon("link"), h("span", { text: "Make an invite link" }))));
  const field = h("input", { type: "text", id: "sh-inv-url", readonly: true, value: url, "aria-label": "Invite link", onfocus: e => e.target.select() });
  const msg = `You're invited to help with the ${U.anyT(C.family.title)}. Open this link and sign in with Google or your email, and you can add and correct entries:\n${url}`;
  return h("div", {}, head,
    h("p", { class: "hint", text: "Anyone who opens this and signs in can edit. Switch it off once everyone has joined, or make a new one to stop the old link working." }),
    h("div", { class: "sh-link" }, field, h("button", { type: "button", class: "btn quiet", onclick: async () => {
      toast(await copyText(url, field) ? "Invite link copied." : "Press Ctrl+C or ⌘C to copy.");
    } }, U.icon("link"), h("span", { text: "Copy" }))),
    h("div", { class: "sh-send" },
      h("a", { class: "btn quiet small", href: `https://wa.me/?text=${encodeURIComponent(msg)}`, target: "_blank", rel: "noopener noreferrer" }, h("span", { text: "WhatsApp" })),
      h("button", { type: "button", class: "plink", text: "New link", onclick: async () => { try { await S.makeInvite(); toast("New invite link made. The old one no longer works."); } catch (ex) { toast(S.why(ex)); } } }),
      h("button", { type: "button", class: "plink danger", text: "Switch off", onclick: async () => { try { await S.stopInvite(); toast("Invite link switched off."); } catch (ex) { toast(S.why(ex)); } } })));
}
/* the owner invites editors from here; the app cannot send email itself, so it prepares one */
let lastInvite = null;
function inviteMail(email) {
  const base = location.origin + location.pathname.replace(/index\.html$/, "");
  const title = U.anyT(C.family.title);
  const body = `Hello,\n\nI've added you as an editor of the ${title}. Open this link:\n${base}\n\nThen choose Sign in. Use "Sign in with Google" if this is a Gmail address, or "Email me a sign-in link" for any other email. Sign in with this address: ${email}\n\nYou can then add memories, sayings, dates and photos, and correct anything that's wrong. Every change is kept and can be undone.\n`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`You can now edit the ${title}`)}&body=${encodeURIComponent(body)}`;
}
function inviteBlock() {
  const entries = S.editors.slice();
  if (S.ownerEmail && !entries.some(e => (e.email || e.id) === S.ownerEmail)) entries.unshift({ id: S.ownerEmail, email: S.ownerEmail, role: "admin" });
  const emailIn = h("input", { type: "email", id: "sh-inv-email", autocomplete: "off", placeholder: "name@example.com, any email works", "aria-label": "Email address to invite" });
  const noteIn = h("input", { type: "text", id: "sh-inv-note", autocomplete: "off", placeholder: "Who this is (optional)", "aria-label": "Name or note (optional)" });
  const err = h("p", { class: "err", role: "alert" });
  const invite = async () => {
    err.textContent = ""; btn.disabled = true;
    try { lastInvite = await S.addEditor(emailIn.value, noteIn.value); buildShare(); const m = $("#sh-mail"); if (m) m.focus(); }
    catch (ex) { err.textContent = S.why(ex); emailIn.focus(); }
    finally { btn.disabled = false; }
  };
  [emailIn, noteIn].forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); invite(); } }));
  const btn = h("button", { type: "button", class: "btn quiet small", id: "sh-invite", onclick: invite }, U.icon("plus"), h("span", { text: "Add editor" }));
  const done = lastInvite ? h("div", { class: "sh-done", role: "status" },
    h("p", { text: `${lastInvite} can now edit. Send them the link and how to sign in:` }),
    h("div", { class: "row" },
      h("a", { class: "btn primary small", id: "sh-mail", href: inviteMail(lastInvite) }, h("span", { text: "Email the invitation" })),
      h("button", { type: "button", class: "plink", text: "Done", onclick: () => { lastInvite = null; buildShare(); } }))) : null;
  const list = h("ul", { class: "ed-list" }, entries.map(e => {
    const email = e.email || e.id, isOwner = email === S.ownerEmail;
    return h("li", {},
      h("span", { class: "ed-who" }, email, e.note ? h("span", { class: "ed-tag", text: `· ${e.note}` }) : null, h("span", { class: "ed-tag", text: isOwner ? "owner" : "can edit" })),
      !isOwner ? h("span", { class: "ed-acts" },
        h("a", { class: "plink", href: inviteMail(email), text: "Resend" }),
        h("button", { type: "button", class: "plink danger", text: "Remove", onclick: async () => {
          try { await S.removeEditor(email); toast(`${email} can no longer edit.`); } catch (ex) { toast(S.why(ex)); }
        } })) : null);
  }));
  return h("div", { class: "sh-inv" },
    h("h4", { text: "Add an editor by email" }),
    h("p", { class: "hint", text: "Gmail addresses can sign in with Google; any other email gets a one-time sign-in link." }),
    h("div", { class: "ed-add" }, emailIn, noteIn, err, h("div", { class: "row" }, btn)),
    done,
    h("h4", { text: `Editors · ${entries.length}` }),
    list);
}
/* who has been adding to the tree, from the public change history */
function contributorsBlock() {
  const by = new Map();
  for (const e of S.history || []) {
    const key = e.by || e.byName; if (!key) continue;
    const name = e.byName || S.names.get(e.by) || "A family member";
    const cur = by.get(key) || { name, n: 0, last: "" };
    cur.n++; if (String(e.at) > cur.last) cur.last = String(e.at);
    by.set(key, cur);
  }
  const rows = [...by.values()].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 8);
  const when = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };
  return h("section", { class: "set-sec" },
    h("h3", { text: "Who has been adding" }),
    rows.length ? h("ul", { class: "ed-list" }, rows.map(r => h("li", {},
      h("span", { class: "ed-who", text: r.name }),
      h("span", { class: "ed-tag", text: `${U.plural(r.n, "change")} · last ${when(r.last)}` })))) :
      h("p", { class: "hint", text: "No one has made changes yet." }),
    h("p", { class: "hint", text: "People who only read the tree don't sign in, so they aren't listed here." }));
}

/* ── the header ────────────────────────────────────────────────────────── */
/* the family's name in the chosen language; the other language only when showing both */
function applyTitle() {
  const lang = app.lang(), main = $(".t-main"), ta = $(".t-alt");
  main.textContent = U.T(C.family.title, lang) || U.anyT(C.family.title);
  main.lang = U.T(C.family.title, lang) ? lang : U.primary;
  const altLang = showBoth() ? U.langs.find(l => l !== lang && U.T(C.family.title, l)) : null;
  ta.hidden = !altLang;
  if (altLang) { ta.textContent = U.T(C.family.title, altLang); ta.lang = altLang; }
  document.title = U.T(C.family.title, lang) || U.anyT(C.family.title);
}
function setupHeader() {
  applyTitle();
  const emb = $("#emblem");
  if (emb) emb.addEventListener("click", () => {
    const next = app.settings.symbol === "en" ? "te" : "en";
    app.settings.symbolChosen = true;
    setSetting("symbol", next);
  });
  $$("[data-icon]").forEach(b => b.prepend(U.icon(b.dataset.icon)));
  combo($("#q"), $("#results"), p => { select(p.id, { from: "search" }); if (!wide()) $("#q").blur(); });
  $("#q").addEventListener("blur", () => { if (pendingTrace) setTimeout(() => { if (document.activeElement !== $("#q")) { pendingTrace = false; resetSearchHint(); } }, 200); });
  $$(".viewsw button").forEach(b => b.addEventListener("click", () => { if (b.dataset.view !== app.viewName) switchView(b.dataset.view); }));
  $("#b-trace").addEventListener("click", () => {
    const f = app.state.sel;
    if (app.state.trace && (!f || app.state.trace.id === f)) { trace(null); return; }
    if (f) { trace(f); return; }
    pendingTrace = true; $(".find").classList.add("asking");
    const q = $("#q"); q.placeholder = "Whose line? Type a name"; q.focus();
  });
  $("#b-print").addEventListener("click", () => PR.open());
  $("#b-share").addEventListener("click", () => $("#sharebox").hidden ? openShare() : closeShare());
  const accBtn = $("#b-account");
  if (accBtn) accBtn.addEventListener("click", () => openSignIn());
  $("#b-settings").addEventListener("click", () => $("#settings").hidden ? openSettings() : closeSettings());
  $("#z-in").addEventListener("click", () => app.view.zoomBy(1.25));
  $("#z-out").addEventListener("click", () => app.view.zoomBy(0.8));
  $("#z-pct").addEventListener("click", () => app.view.setScale(1));
  $("#z-fit").addEventListener("click", () => app.view.fit());
  document.addEventListener("pointerdown", e => { const box = $("#settings"); if (!box.hidden && !box.contains(e.target) && !e.target.closest("#b-settings, #b-account")) closeSettings(false); });
  document.addEventListener("pointerdown", e => { const box = $("#sharebox"); if (!box.hidden && !box.contains(e.target) && !e.target.closest("#b-share")) closeShare(false); });
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || PR.isOpen()) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (e.key === "/" && !typing) { e.preventDefault(); $("#q").focus(); }
    else if (e.key === "Escape") {
      if (!$("#sharebox").hidden) closeShare();
      else if (!$("#settings").hidden) closeSettings();
      else if (typing) return;
      else if (P.isOpen()) select(null);
      else if (app.state.trace) trace(null);
    }
  });
}

function updateAccountButton() {
  const b = $("#b-account");
  if (!b) return;
  const span = b.querySelector("span");
  if (S.signedIn() && S.account) {
    const short = (S.account.name || S.account.email || "Account").split(/\s+/)[0];
    if (span) span.textContent = short;
    b.classList.add("signed-in");
    b.classList.toggle("can-write", !!S.canWrite);
    b.title = S.canWrite ? `Signed in as ${S.account.email} (can edit)` : `Signed in as ${S.account.email} (read-only)`;
    b.setAttribute("aria-label", b.title);
  } else {
    if (span) span.textContent = "Sign in";
    b.classList.remove("signed-in", "can-write");
    b.title = "Sign in to edit the family tree";
    b.setAttribute("aria-label", "Sign in to edit the family tree");
  }
}

/* ── the shared record ─────────────────────────────────────────────────── */
function onStore(what) {
  if (what === "data" || what === "ready") {
    app.model = M.build(S.overrides); app.index = null;
    const st = app.state;
    if (st.sel && !app.model.get(st.sel)) { st.sel = null; P.close(); setHash(null); }
    if (st.trace && !app.model.get(st.trace.id)) st.trace = null;
    for (const id of [...st.folded]) if (!app.model.get(id)) st.folded.delete(id);
    app.view.render({ animate: !firstData });
    firstData = false;
    drawTraceBar();
    if (pendingSelect && app.model.get(pendingSelect)) { const id = pendingSelect; pendingSelect = null; select(id, { from: "save" }); }
    P.afterData(); drawBelowSoon(); PR.refresh();
  }
  if (what === "mode" || what === "ready" || what === "editors") { document.body.classList.toggle("can-edit", S.editable()); updateAccountButton(); P.refresh(); drawBelowSoon(); if (!$("#settings").hidden) buildSettings(true); if (!$("#sharebox").hidden) buildShare(true); }
  if (what === "history") { P.refresh(); drawBelowSoon(); if (!$("#sharebox").hidden) buildShare(true); }
  if (what === "photo") P.refresh();
  if (what === "signed_in") toast("Signed in.");
  if (what === "joined") toast("Welcome. You can now edit the family tree.");
  if (what === "requests" || what === "mode") {
    const b = $("#b-share"), n = S.isAdmin ? (S.requests || []).length : 0;
    b.classList.toggle("has-dot", n > 0);
    b.title = n ? `${U.plural(n, "person", "people")} asking to edit` : "Share the link, or invite someone to edit";
    if (what === "requests" && !$("#sharebox").hidden) buildShare(true);
  }
  if (what === "email_link") openSignIn();
  if (what === "notice" || what === "mode") showNotice();
}

/* ── fonts: measure names only once the real faces have arrived ────────── */
function loadFonts() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const sample = "Aa Somanna తెలుగు";
  const want = [[400], [500], [600], [700], [400, "italic"], [500, "italic"]].map(([w, s]) => document.fonts.load(U.font(16, { weight: w, style: s || "normal" }), sample))
    .concat([[400], [500], [700]].map(([w]) => document.fonts.load(U.font(16, { weight: w, family: "sans" }), sample)));
  return Promise.race([Promise.allSettled(want), new Promise(r => setTimeout(r, 4000))]);
}

/* ── start ─────────────────────────────────────────────────────────────── */
function snapshot() {
  const st = app.state, v = app.view;
  return { view: app.viewName, sel: st.sel, trace: st.trace, folded: [...st.folded], panel: P.state(),
    scroll: v && v.stage ? [v.stage.scrollLeft, v.stage.scrollTop] : null, scale: v ? v.scale : null };
}
function start(hot) {
  hot = hot || {};
  applyTheme();
  setupHeader();
  P.init(app, $("#panel")); PR.init(app);
  app.model = M.build(S.overrides);
  const st = app.state;
  if (Array.isArray(hot.folded)) hot.folded.forEach(id => st.folded.add(id));
  else if (app.model.people.size > C.growth.foldAbove) foldFrom(C.growth.foldBelow);
  if (hot.trace && app.model.get(hot.trace.id)) st.trace = hot.trace;
  const fromHash = location.hash.slice(1);
  const first = hot.view || (VIEWS.includes(fromHash) ? fromHash : null) || (U.load(SKEY, {}).view) || (window.innerWidth < 720 ? "list" : C.defaults.view);
  sizeChanged();
  switchView(first, true);
  drawTraceBar();
  if (hot.sel && app.model.get(hot.sel)) { select(hot.sel, { from: "hot" }); if (hot.panel) P.restore(hot.panel); }
  else readHash();
  if (hot.scale && app.view.setScale && app.viewName !== "list") { app.view.scale = hot.scale; app.view.applySize(); app.zoomChanged(hot.scale); }
  if (hot.scroll && app.view.stage) { app.view.stage.scrollLeft = hot.scroll[0]; app.view.stage.scrollTop = hot.scroll[1]; }
  drawBelow();
  window.addEventListener("hashchange", readHash);
  window.addEventListener("resize", U.debounce(() => {
    sizeChanged();
    if (app.viewName === "fan" || app.viewName === "list") app.view.render();
    else if (app.view) app.view.room();
  }, 150));
  new ResizeObserver(() => sizeChanged()).observe($("#top"));
  const followDevice = () => { if (app.settings.mode === "auto") { applyTheme(); app.view.render({ restyle: true }); if (!$("#settings").hidden) buildSettings(true); PR.refresh(); } };
  darkQuery.addEventListener("change", followDevice);
  new MutationObserver(followDevice).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.claude && window.claude.hot && typeof window.claude.hot.snapshot === "function") window.claude.hot.snapshot(snapshot);
  S.on(onStore);
  S.init().catch(e => { console.error(e); S.notice = "The shared record could not be reached."; showNotice(); });
  loadFonts().then(() => {
    U.resetMeasure();
    applyEmblem();
    /* names were first measured in a stand-in font; measure again, and fit again if nobody has moved the view yet */
    if (!app.view.touched && !hot.scale && app.viewName !== "list") app.view.first = true;
    app.view.render({ restyle: true });
    if (st.sel) app.view.focus(st.sel, false);
    document.body.classList.add("fonts-in");
  });
}
const hot = window.claude && window.claude.hot;
if (hot && typeof hot.ready === "function") hot.ready(start); else start(hot && hot.data ? hot.data : {});
})();
