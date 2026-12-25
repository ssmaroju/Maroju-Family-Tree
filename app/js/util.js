/* Shared helpers: text in several languages, colours, building DOM safely, measuring text. */
(() => {
"use strict";
const FT = window.FT = window.FT || {};
const C = window.TREE_CONFIG;
const U = FT.util = {};

/* ── languages ────────────────────────────────────────────────────────────
   A text value is plain text (the main language) or { en: "…", te: "…" }. */
U.langs = C.languages.map(l => l.code);
U.primary = U.langs[0];
U.langName = code => (C.languages.find(l => l.code === code) || {}).name || code;
U.T = (v, lang) => {
  if (v == null) return "";
  if (typeof v === "string") return lang === U.primary ? v : "";
  if (typeof v === "object") return typeof v[lang] === "string" ? v[lang] : "";
  return String(v);
};
U.anyT = v => typeof v === "string" ? v
  : (v && typeof v === "object") ? (U.langs.map(l => v[l]).concat(Object.values(v)).find(x => typeof x === "string" && x) || "") : "";
/* the value in `lang`, else the main language, else whatever there is */
U.Tf = (v, lang) => U.T(v, lang) || U.T(v, U.primary) || U.anyT(v);
U.hasT = v => !!U.anyT(v);
/* canonical form: empty parts dropped, main-language-only becomes a plain string, nothing becomes undefined */
U.packT = o => {
  if (o == null) return undefined;
  if (typeof o === "string") return o.trim() || undefined;
  if (typeof o !== "object") return undefined;
  const r = {}; let n = 0;
  for (const k of U.langs.concat(Object.keys(o))) {
    if (k in r || typeof o[k] !== "string" || !o[k].trim()) continue;
    r[k] = o[k].trim(); n++;
  }
  if (!n) return undefined;
  return n === 1 && r[U.primary] ? r[U.primary] : r;
};
U.setT = (v, lang, text) => {
  const o = typeof v === "string" ? { [U.primary]: v } : (v && typeof v === "object" ? Object.assign({}, v) : {});
  o[lang] = text || "";
  return U.packT(o);
};
/* Telugu and other Indic scripts get their own font in canvas text */
U.isIndic = s => /[\u0900-\u0DFF]/.test(s || "");

/* ── small things ─────────────────────────────────────────────────────── */
U.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
U.uid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
U.roman = n => {
  const map = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let s = ""; for (const [v, t] of map) while (n >= v) { s += t; n -= v; } return s;
};
U.ordinal = n => ["zeroth", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][n] || `${n}th`;
U.times = n => n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
U.norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
U.year = v => { const m = /(\d{3,4})/.exec(String(v || "")); return m ? m[1] : ""; };
U.fmtDay = iso => { const t = new Date(iso); return isNaN(t) ? "" : t.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };
U.todayLong = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/* ── genealogy dates: canonical YYYY-MM-DD, YYYY-MM, or YYYY ─────────── */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MSHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = n => String(n).padStart(2, "0");
const pad4 = n => String(n).padStart(4, "0");
const daysIn = (y, m) => new Date(y, m, 0).getDate();
const monthNum = w => {
  const s = String(w || "").toLowerCase().replace(/\.$/, "");
  if (s.length < 3) return 0;
  const i = MONTHS.findIndex(m => m.toLowerCase().startsWith(s));
  return i >= 0 ? i + 1 : 0;
};
U.todayISO = () => {
  const t = new Date();
  return `${pad4(t.getFullYear())}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`;
};
U.parseDate = raw => {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return { ok: true, empty: true, value: undefined, label: "", min: "", max: "" };
  const today = U.todayISO(), maxY = +today.slice(0, 4), minY = 1400;
  const checkYear = y => y < minY ? `Enter a 4-digit year from ${minY} onwards.` : y > maxY ? "Date cannot be in the future." : "";
  const full = (y, m, d) => {
    const ye = checkYear(y); if (ye) return { ok: false, error: ye };
    if (m < 1 || m > 12) return { ok: false, error: "Month must be between 01 and 12." };
    const maxD = daysIn(y, m);
    if (d < 1 || d > maxD) return { ok: false, error: `${MONTHS[m - 1]} ${y} only has ${maxD} days.` };
    const iso = `${pad4(y)}-${pad2(m)}-${pad2(d)}`;
    if (iso > today) return { ok: false, error: "Date cannot be in the future." };
    return { ok: true, value: iso, label: `${d} ${MSHORT[m - 1]} ${y}`, min: iso, max: iso };
  };
  const ym = (y, m) => {
    const ye = checkYear(y); if (ye) return { ok: false, error: ye };
    if (m < 1 || m > 12) return { ok: false, error: "Month must be between 01 and 12." };
    const iso = `${pad4(y)}-${pad2(m)}`;
    if (iso > today.slice(0, 7)) return { ok: false, error: "Date cannot be in the future." };
    return { ok: true, value: iso, label: `${MONTHS[m - 1]} ${y}`, min: `${iso}-01`, max: `${iso}-${pad2(daysIn(y, m))}` };
  };
  let m;
  if (/^\d{4}$/.test(s)) {
    const y = +s, ye = checkYear(y);
    return ye ? { ok: false, error: ye } : { ok: true, value: pad4(y), label: String(y), min: `${pad4(y)}-01-01`, max: `${pad4(y)}-12-31` };
  }
  if ((m = /^(\d{4})[-/.](\d{1,2})$/.exec(s))) return ym(+m[1], +m[2]);
  if ((m = /^([A-Za-z]{3,9})\.?[\s,./-]+(\d{4})$/.exec(s))) { const mo = monthNum(m[1]); return mo ? ym(+m[2], mo) : { ok: false, error: "Check the month spelling." }; }
  if ((m = /^(\d{4})[\s,./-]+([A-Za-z]{3,9})\.?$/.exec(s))) { const mo = monthNum(m[2]); return mo ? ym(+m[1], mo) : { ok: false, error: "Check the month spelling." }; }
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) return full(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s)) && +m[1] >= minY && +m[1] <= maxY + 50) return full(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s,./-]+([A-Za-z]{3,9})\.?[\s,./-]+(\d{4})$/i.exec(s))) { const mo = monthNum(m[2]); return mo ? full(+m[3], mo, +m[1]) : { ok: false, error: "Check the month spelling." }; }
  if ((m = /^([A-Za-z]{3,9})\.?[\s,./-]+(\d{1,2})(?:st|nd|rd|th)?[\s,./-]+(\d{4})$/i.exec(s))) { const mo = monthNum(m[1]); return mo ? full(+m[3], mo, +m[2]) : { ok: false, error: "Check the month spelling." }; }
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s)) || (m = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) {
    const a = +m[1], b = +m[2], y = +m[3];
    if (a > 12 && b >= 1 && b <= 12) return full(y, b, a);
    if (b > 12 && a >= 1 && a <= 12) return full(y, a, b);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      const usFirst = /^en-US/i.test((typeof navigator !== "undefined" && navigator.language) || "en-US");
      return usFirst ? full(y, a, b) : full(y, b, a);
    }
    return { ok: false, error: "Check the month (01–12) and day." };
  }
  return { ok: false, error: "Use YYYY-MM-DD (e.g. 1988-05-14), YYYY-MM, or YYYY." };
};
U.fmtDate = raw => {
  const r = U.parseDate(raw);
  return r.ok && !r.empty ? r.label : String(raw == null ? "" : raw);
};
U.autoDateInput = (raw, deleting) => {
  let s = String(raw || "").replace(/[^0-9A-Za-z\s,./-]/g, "").slice(0, 24);
  if (deleting) return s;
  if (/^\d{5,8}$/.test(s)) {
    const first4 = +s.slice(0, 4);
    if (first4 >= 1400 && first4 <= 2099) {
      return s.length <= 6 ? `${s.slice(0, 4)}-${s.slice(4)}` : `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }
    if (s.length === 8) return `${s.slice(0, 2)}/${s.slice(2, 4)}/${s.slice(4, 8)}`;
  }
  let m;
  if ((m = /^(\d{4}-\d{2})(\d)$/.exec(s))) return `${m[1]}-${m[2]}`;
  return s;
};
U.plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + "s")}`;
U.load = (key, fallback) => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } };
U.store = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } };
U.same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);

/* links open only when they are https */
U.safeUrl = raw => {
  let s = String(raw || "").trim();
  if (!s) return null;
  s = s.replace(/^http:\/\//i, "https://");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s.replace(/^\/+/, "");
  try { const u = new URL(s); return u.protocol === "https:" && u.hostname.includes(".") ? u.href : null; } catch (e) { return null; }
};
U.hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

/* a person's id inside the page address: letters, digits and hyphens only */
U.toHash = id => "p-" + String(id).replace(/-/g, "--").replace(/\./g, "-");
U.fromHash = h => {
  if (!h || !h.startsWith("p-")) return null;
  const s = h.slice(2); let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "-") out += s[i];
    else if (s[i + 1] === "-") { out += "-"; i++; }
    else out += ".";
  }
  return out;
};

/* ── colour: OKLCH (and hex, rgb) to something canvas and SVG files understand ── */
U.rgb = str => {
  str = String(str || "").trim();
  let m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/i.exec(str);
  if (m) {
    let L = +m[1]; if (m[2]) L /= 100;
    const c = +m[3], h = +m[4] * Math.PI / 180, alpha = m[5] == null ? 1 : +m[5] / (m[6] ? 100 : 1);
    const A = c * Math.cos(h), B = c * Math.sin(h);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
                -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
                -0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s];
    const g = x => { x = U.clamp(x, 0, 1); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * (x ** (1 / 2.4)) - 0.055)); };
    return [g(lin[0]), g(lin[1]), g(lin[2]), alpha];
  }
  m = /^#([0-9a-f]{3,8})$/i.exec(str);
  if (m) {
    let h = m[1]; if (h.length <= 4) h = [...h].map(c => c + c).join("");
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(str);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0] || 0, p[1] || 0, p[2] || 0, p[3] == null ? 1 : p[3]]; }
  return [0, 0, 0, 1];
};
U.css = str => {
  const [r, g, b, a] = U.rgb(str);
  return a >= 1 ? "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("") : `rgba(${r},${g},${b},${+a.toFixed(3)})`;
};
/* mix two colours; t = 0 gives a, 1 gives b */
U.mix = (a, b, t) => {
  const x = U.rgb(a), y = U.rgb(b);
  const c = [0, 1, 2].map(i => Math.round(x[i] + (y[i] - x[i]) * t));
  const al = x[3] + (y[3] - x[3]) * t;
  return al >= 1 ? "#" + c.map(v => v.toString(16).padStart(2, "0")).join("") : `rgba(${c.join(",")},${+al.toFixed(3)})`;
};
U.opaque = str => { const [r, g, b] = U.rgb(str); return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join(""); };

/* ── DOM ─────────────────────────────────────────────────────────────────
   h("p", { class: "x", text: value }) never parses markup: values from the
   shared record always arrive as text. */
const PROPS = new Set(["value", "checked", "disabled", "selected", "hidden", "readOnly", "required", "multiple", "spellcheck", "indeterminate"]);
U.h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k === "dataset") Object.assign(e.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
};
const NS = "http://www.w3.org/2000/svg";
U.s = (tag, attrs, ...kids) => {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
};
U.esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* small line icons; fixed markup, never built from data */
const ICONS = {
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  share: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.5"/><path d="M7 14h10v6.5H7z"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  trace: '<path d="M4 19c4 0 4-7 8-7s4-7 8-7"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>',
  edit: '<path d="M14.5 5.5l4 4L8 20H4v-4z"/><path d="M12.5 7.5l4 4"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4.5l3 2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  down: '<path d="M12 4v12M6 11l6 6 6-6M5 20h14"/>',
  up: '<path d="M12 20V8M6 13l6-6 6 6M5 4h14"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.8-3.3 3-5 5.5-5s4.7 1.7 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.3c2.3.1 4.2 1.6 5 4.7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3.5v3M16 3.5v3M3.5 9.5h17"/>'
};
U.icon = (name, cls) => {
  const e = document.createElementNS(NS, "svg");
  e.setAttribute("viewBox", "0 0 24 24"); e.setAttribute("aria-hidden", "true");
  e.setAttribute("class", "icon" + (cls ? " " + cls : ""));
  e.innerHTML = ICONS[name] || "";
  return e;
};

/* ── text measuring (canvas uses the page's loaded fonts, Telugu shaping included) ── */
const mctx = document.createElement("canvas").getContext("2d");
const mcache = new Map();
U.measure = (text, font) => {
  const key = font + "\u0001" + text;
  let w = mcache.get(key);
  if (w == null) {
    mctx.font = font; w = mctx.measureText(text).width;
    if (mcache.size > 30000) mcache.clear();
    mcache.set(key, w);
  }
  return w;
};
U.resetMeasure = () => mcache.clear();
U.font = (size, { weight = 400, style = "normal", family = "serif" } = {}) =>
  `${style} ${weight} ${(+size).toFixed(2)}px ${family === "sans" ? C.fonts.sans : C.fonts.serif}`;
/* greedy word wrap to a width */
U.wrap = (text, font, maxW, maxLines = 99) => {
  const words = String(text || "").split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (!cur || U.measure(t, font) <= maxW) cur = t;
    else { lines.push(cur); cur = w; if (lines.length === maxLines) break; }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) lines[maxLines - 1] = U.fitText(lines[maxLines - 1] + " …", font, maxW);
  return lines;
};
/* shorten to a width with an ellipsis */
U.fitText = (text, font, maxW) => {
  if (U.measure(text, font) <= maxW) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (U.measure(text.slice(0, mid).trimEnd() + "…", font) <= maxW) lo = mid; else hi = mid - 1; }
  return lo ? text.slice(0, lo).trimEnd() + "…" : "";
};
})();
