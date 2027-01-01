// What the eye rests on: the colour behind the drawing, light or dark menus, the grid and the coordinate arrows.
// Each is a choice of its own, kept in the browser; without a choice the program looks as it always did.
import { getState, log, setState } from "./store";

const KEY = "ocad.look";
export const BACKS = [
  ["", "Koyu", "#12161f"], ["#2b3038", "Antrasit", "#2b3038"], ["#46505e", "Gri mavi", "#46505e"], ["#cfd8e3", "Açık mavi", "#cfd8e3"],
  ["#e4e7eb", "Açık gri", "#e4e7eb"], ["#f3ecdc", "Krem", "#f3ecdc"], ["#dfe9dc", "Açık yeşil", "#dfe9dc"], ["#ffffff", "Beyaz", "#ffffff"],
];

// ---------- colours ----------
const HEX = /^#[0-9a-f]{6}$/i;
const rgbOf = (c) => { const h = c.length === 4 ? c.replace(/[0-9a-f]/gi, "$&$&") : c; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const hexOf = (C) => `#${C.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a, b, k) => { const A = rgbOf(a), B = rgbOf(b); return hexOf(A.map((v, i) => v + (B[i] - v) * k)); };
const lum = (C) => { const [r, g, b] = C.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(rgbOf(a)), y = lum(rgbOf(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const isLight = (c) => lum(rgbOf(c)) > 0.18; // black is then easier to read on it than white
const grey = (C) => Math.max(...C) - Math.min(...C) < 31;
const kept = new Map();
// The colour itself where it can be read on the background, otherwise the nearest one that can. White lines become black ones, as on paper.
export function seen(c, back, least = 2.6) {
  if (typeof c !== "string" || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return c;
  const key = `${c}${back}${least}`;
  let q = kept.get(key);
  if (!q) {
    const end = isLight(back) ? "#000000" : "#ffffff";
    q = c;
    if (contrast(c, back) < least) {
      if (grey(rgbOf(c))) q = end;
      else for (let k = 0.05; k <= 1.001 && contrast((q = mix(c, end, Math.min(k, 1))), back) < least; k += 0.05);
    }
    if (kept.size > 5000) kept.clear();
    kept.set(key, q);
  }
  return q;
}

// The colours of the drawing area; null for back2 means the usual dark one, where every colour stays as it is
const DARK = { back: null, flat: "#0B0D10", space: "#12161f", light: false, grid: ["#14181F", "#1C222C"], floor: ["#2a3240", "#1a1f29"], axes: ["#3a2226", "#1f3a26"], ink: "#E6EDF3", cross: "rgba(230,237,243,0.85)", ghost: ["#1F2937", "#2C3747", "#8FB0D6"] };
const made = {};
export function area(back = getState().back) {
  if (!back) return DARK;
  if (!made[back]) {
    const light = isLight(back), ink = light ? "#1A1E27" : "#E6EDF3";
    made[back] = {
      back, flat: back, space: back, light, ink, grid: [mix(back, ink, 0.07), mix(back, ink, 0.15)], floor: [mix(back, ink, 0.24), mix(back, ink, 0.1)],
      axes: [mix(back, "#d03030", 0.45), mix(back, "#1f9d45", 0.5)], cross: light ? "rgba(26,30,39,0.8)" : DARK.cross, ghost: [mix(back, ink, 0.55), mix(back, ink, 0.45), light ? "#2F5F96" : "#8FB0D6"],
    };
  }
  return made[back];
}
export const tone = (c, back = getState().back) => (back ? seen(c, back) : c);

// ---------- light menus ----------
// The menus and windows are written in dark colours. For the light look every one of them gets its counterpart, worked out from the style sheet.
const PAPER = "#eef0f3";
const hsl = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b); return (M + m) / 510; };
const lit = (C, L) => { const d = hsl(C), end = L > d ? 255 : 0, k = Math.abs(L - d) / Math.max(1e-6, L > d ? 1 - d : d); return C.map((v) => v + (end - v) * Math.min(1, k)); };
export function lightOf(prop, C, alpha = 1) {
  const L = hsl(C), plain = grey(C);
  if (/^(color|fill|stroke|caret-color)$/.test(prop)) {
    if (L < 0.2) return C; // dark letters stand on a coloured button, which keeps its colour
    if (plain && L < 0.36) return lit([90, 98, 112], 0.62); // hints and icons that are switched off
    return plain ? lit([90, 98, 112], Math.max(0.09, 0.1 + (0.93 - L) * 0.75)) : rgbOf(seen(hexOf(C), PAPER, 4.6));
  }
  if (L === 0 && alpha < 1) return C; // the shade behind a window
  if (/^background/.test(prop)) return L < 0.42 ? (plain ? lit([90, 98, 112], 1 - 0.55 * L) : lit(C, 0.9)) : C;
  if (/^(border|outline|--tw-ring-color)/.test(prop)) return plain ? (L < 0.45 ? lit([90, 98, 112], 1 - 0.95 * L) : C) : rgbOf(seen(hexOf(C), PAPER, 2.6));
  return C;
}
const COLOUR = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(\s*[/,]\s*([^()]+|var\([^)]*\)))?\s*\)|#[0-9a-f]{6}\b/gi;
export function lightRule(sel, css) {
  const out = [];
  for (const d of css.split(";")) {
    const i = d.indexOf(":"), p = d.slice(0, i).trim(), v = d.slice(i + 1).trim();
    if (!/color|^(background|border(-\w+)?|fill|stroke|outline)$/.test(p) || /url\(/.test(v)) continue;
    const w = v.replace(COLOUR, (all, r, g, b, tail = "", a) => { const C = r === undefined ? rgbOf(all) : [+r, +g, +b], q = lightOf(p, C, a === undefined ? 1 : parseFloat(a)).map(Math.round); return r === undefined ? hexOf(q) : `rgb(${q.join(" ")}${tail ? ` / ${a.trim()}` : ""})`; });
    out.push(`${p}: ${w}`);
  }
  return out.length ? `${sel.split(/,(?![^(]*\))/).map((s) => (/^\s*(:root|html)/.test(s) ? s : `:root[data-ui="light"] ${s.trim()}`)).join(", ")} { ${out.join("; ")} }` : "";
}
const walk = (rules) => [...rules].map((r) => (r.selectorText ? lightRule(r.selectorText, r.style.cssText) : r.cssRules && r.conditionText ? `@media ${r.conditionText} { ${walk(r.cssRules)} }` : "")).filter(Boolean).join("\n");
// Colours of drawn pictures in the windows stand in the elements, not in the style sheet
const drawn = () => [["fill", ["#C9D1D9", "#8C97A7", "#7E8A9C", "#E6EDF3", "#F4F6F8"], "color"], ["stroke", ["#C9D1D9", "#8C97A7", "#5E6877", "#7E8A9C", "#E6EDF3"], "color"], ["fill", ["#27303D", "#2B3444", "#0F1217", "#1A1E27"], "background"], ["stroke", ["#1A1E27", "#171B23", "#2B3240", "#2F3746"], "border"]]
  .flatMap(([a, L, p]) => L.map((c) => `:root[data-ui="light"] [${a}="${c}" i] { ${a}: ${hexOf(lightOf(p, rgbOf(c)))} }`)).join("\n");
function dress(ui) {
  const root = document.documentElement;
  if (ui === "light" && !document.getElementById("light-look")) {
    const text = [...document.styleSheets].map((s) => { try { return walk(s.cssRules); } catch (e) { return ""; } }).join("\n"), el = document.createElement("style");
    el.id = "light-look"; el.textContent = `:root[data-ui="light"] { color-scheme: light }\n${text}\n${drawn()}`;
    document.head.appendChild(el);
  }
  if (ui === "light") root.dataset.ui = "light"; else delete root.dataset.ui;
}
// A colour that an element is given directly, readable on the menus as they are now
export const onMenu = (c, ui) => { if (ui !== "light") return c; const C = rgbOf(c); return grey(C) ? hexOf(lightOf("color", C)) : seen(c, PAPER, 4.6); };

// ---------- choices ----------
const OWN = ["back", "ui", "grid", "arrows"];
export function setLook(p) {
  setState(p);
  if ("ui" in p) dress(p.ui);
  const s = getState();
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(OWN.map((k) => [k, s[k]])))); } catch (e) { /* only for this visit */ }
}
// The grid button takes the coordinate arrows of the 3D view along; they also have a switch of their own
export function flipGrid() {
  const on = !getState().grid;
  setLook({ grid: on, arrows: on });
  log(on ? "<Izgara ve koordinat okları açık>" : "<Izgara ve koordinat okları kapalı>");
}
export function flipArrows() {
  const on = !getState().arrows;
  setLook({ arrows: on });
  log(`<Koordinat okları ${on ? "açık" : "kapalı"}>`);
}
try {
  const q = JSON.parse(localStorage.getItem(KEY)) || {}, p = {};
  if (HEX.test(q.back)) p.back = q.back;
  for (const k of ["grid", "arrows"]) if (typeof q[k] === "boolean") p[k] = q[k];
  if (q.ui === "light") { p.ui = "light"; dress("light"); }
  setState(p);
} catch (e) { /* nothing kept */ }
