// The interface is written in Turkish; English and German are put in its place only where text reaches the screen: in the elements
// React makes (jsx-runtime.js), on the canvases and in reports. Files, commands and calculations go on using the Turkish texts.
// en.json and de.json hold them by their Turkish text, see scripts/texts.mjs; what is missing there is shown in Turkish.
import { useSyncExternalStore } from "react";
import { strip } from "./key";

export const LANGS = [["tr", "Türkçe"], ["en", "English"], ["de", "Deutsch"]];
const KEY = "cadrun.lang", LETTER = /\p{L}/u, LOAD = { en: () => import("./en.json"), de: () => import("./de.json") };
let now = "tr", words = null, patterns = [], seen = new Map();
const heard = new Set();

export const lang = () => now;
export const foreign = () => words !== null;
export const locale = () => ({ en: "en-GB", de: "de-DE" }[now] || "tr-TR");
const kept = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
export const startLang = () => (LOAD[kept()] ? kept() : "tr");

const cut = (k) => k.split(/\{\d+\}/);
// The texts with gaps, those that say most first
export const patternsOf = (entries) => entries.filter(([k]) => /\{\d+\}/.test(k)).map(([k, v]) => {
  const lit = cut(k), size = lit.reduce((n, l) => n + l.trim().length, 0);
  return { lit, v, size, probe: lit.reduce((a, b) => (b.length > a.length ? b : a)) };
}).sort((a, b) => b.size - a.size);
export function speak(code, dict) {
  now = code; words = dict ? new Map(Object.entries(dict)) : null; seen = new Map();
  patterns = patternsOf([...(words || [])]);
  if (typeof document !== "undefined") document.documentElement.lang = code;
  heard.forEach((f) => f());
}
export async function setLang(code) {
  const dict = LOAD[code] ? (await LOAD[code]()).default : null;
  try { localStorage.setItem(KEY, code); } catch (e) { /* private window: only for this visit */ }
  speak(dict ? code : "tr", dict);
}
export const useLang = () => useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, lang);

// The texts that stand in the gaps of a pattern, or null
export function gaps(lit, s) {
  const n = lit.length - 1, out = [];
  if (!s.startsWith(lit[0]) || !s.endsWith(lit[n])) return null;
  const end = s.length - lit[n].length;
  let at = lit[0].length;
  for (let i = 1; i <= n; i++) {
    const to = i === n ? end : lit[i] ? s.indexOf(lit[i], at) : at;
    if (to < at || to > end) return null;
    const g = s.slice(at, to);
    if (g && ((LETTER.test(lit[i - 1].slice(-1)) && LETTER.test(g[0])) || (LETTER.test(lit[i][0] || "") && LETTER.test(g.slice(-1))))) return null; // the middle of a word
    out.push(g); at = to + lit[i].length;
  }
  return out;
}
const SPLIT = [/(\n)/, /( [·|→] )/, /(;\s)/, /(: )/, /(, )/, /( \/ )/, /( \()/, /(\. )/];
const exact = (s) => { // word for word, or the same with a capital: "yok" of "Yok"
  if (words.has(s)) return words.get(s);
  const [a, k, b] = strip(s);
  if (k !== s && words.has(k)) return a + words.get(k) + b;
  const up = /^\p{Ll}[\p{L} ]*$/u.test(k) ? k[0].toLocaleUpperCase("tr") + k.slice(1) : "";
  return words.has(up) ? a + (now === "en" ? words.get(up)[0].toLowerCase() + words.get(up).slice(1) : words.get(up)) + b : LETTER.test(s) ? null : s;
};
// "Alın freze Ø50 45°", "Yön <Yukarı>", "Yön [E: Eksen / K: Kutu] <E>:", "42CrMo4 (ıslah) (7,85 g/cm³)", "⏥  Düzlemsellik": what stands beside a text is told apart
const BESIDE = [/^(.*\p{L}.*?)((?:[ :]*)(?:<[^<>]*>|\[[^\]]*\]):?)$/u, /^(.*\p{L}.*?)( \([^()]*\))$/u, /^(.*?\p{L}{3,}\)?)((?: +(?:[A-Z]{1,2}|mm|(?:[^\s\p{Ll}]|x)*\d(?:[^\s\p{Ll}]|x)*))+)$/u], MARK = /^([^\p{L}\d\s"'(\[<{]+\s*|[\d.,×–… ]*\d )(\p{L}.*)$/u;
function beside(s, deep) {
  const m = s.match(MARK);
  if (m) { const t = look(m[2], deep + 1); return t === null ? null : m[1] + t; }
  for (const r of BESIDE) {
    const q = s.match(r);
    if (!q) continue;
    const head = part(q[1], deep + 1), end = q[2].replace(/([<[(])(.*)([>\])])/, (_, a, t, b) => a + t.split(/( ?\/ ?)/).map((x) => { const o = x.match(/^(\S{1,3}: ?)(.+)$/); return o ? o[1] + part(o[2], deep + 1) : part(x, deep + 1); }).join("") + b);
    if (head !== q[1] || end !== q[2]) return head + end;
  }
  return null;
}
// "Cıvata M6×20 ve pul", "1. ve 2. büküm": two texts joined by a word; good only when nothing of them stays in Turkish
function both(s, deep) {
  const i = s.lastIndexOf(" ve "), was = lost;
  if (i < 1) return null;
  lost = 0;
  const t = `${part(s.slice(0, i), deep + 1)} ${{ en: "and", de: "und" }[now]} ${part(s.slice(i + 4), deep + 1)}`, whole = !lost;
  lost = was;
  return whole ? t : null;
}
let lost = 0; // letters that stayed in Turkish
const open = (s) => /\p{Ll}{3}/u.test(s) && !s.includes('"');
function look(s, deep) {
  const known = exact(s);
  if (known !== null) return known === s && !LETTER.test(s) ? null : known;
  if (deep > 6) return null;
  const nth = s.match(/^(.*\p{L}.*)(_\d+)$/u); // the second of a name: "Cıvata M6×20 ve pul_2"
  if (nth) { const t = look(nth[1], deep + 1); return t === null ? null : t + nth[2]; }
  for (const cutAt of SPLIT) { // sentences that are all known, one after another
    const L = s.split(cutAt);
    if (L.length < 3) continue;
    const T = L.map((x, i) => (i % 2 ? x : exact(x)));
    if (T.every((x) => x !== null)) return T.join("");
  }
  const [a, k, b] = strip(s), was = lost;
  if (a.endsWith("<")) { const m = k.match(/^(.+) (açık|kapalı)$/); if (m) return `${a}${part(m[1], deep + 1)} ${(m[2] === "açık" ? { en: "on", de: "ein" } : { en: "off", de: "aus" })[now]}${b}`; } // <Izgara açık>
  let best = null, tries = 0;
  for (const [t, l, r] of k === s ? [[s, "", ""]] : [[s, "", ""], [k, a, b]]) for (const p of patterns) { // the one that leaves the least in Turkish
    if (tries > 5 || !t.includes(p.probe)) continue;
    const g = gaps(p.lit, t);
    if (!g) continue;
    tries++; lost = 0;
    const put = g.map((x, i) => (p.lit[i].endsWith('"') ? x : part(x, deep + 1))); // a name in quotes stays as it is
    if (!best || lost < best.lost) best = { lost, text: l + p.v.replace(/\{(\d+)\}/g, (_, i) => put[i]) + r };
    if (!best.lost) break;
  }
  lost = 0;
  const near = best && !best.lost ? null : beside(s, deep);
  if (near !== null && (!best || lost < best.lost)) best = { lost, text: near };
  lost = was;
  const pair = best && !best.lost ? null : both(s, deep);
  if (pair !== null) return pair;
  if (best) { lost = was + best.lost; return best.text; }
  for (const cutAt of SPLIT) {
    const L = k.split(cutAt);
    if (L.length < 3) continue;
    const T = L.map((x, i) => (i % 2 ? x : part(x, deep + 1)));
    if (T.some((x, i) => x !== L[i])) return a + T.join("") + b;
  }
  const m = s.match(/^(.*?\p{L})([\s_-]?\d+)$/u); // Gövde3
  return m && words.has(m[1]) ? words.get(m[1]) + m[2] : null;
}
const part = (s, deep) => { if (!s) return s; const t = look(s, deep); if (t === null && open(s)) lost += s.length; return t ?? s; };

// 1.234,5 and 12,5 as an English reader writes them; 0,0 is a point
const point = (s) => (now === "en" && s.includes(",") ? s.replace(/(?<![\d.,@])(\d{1,3}(?:\.\d{3})+|\d+),(\d+)(?![\d,.<])/g, (m, a, b) => (m === "0,0" ? m : `${a.replace(/\./g, ",")}.${b}`)) : s);

// The words of a drawing that is being made (tables, notes, names of sheets): its numbers stay as they were written
export const word = (s) => (words && typeof s === "string" && s ? part(s, 0) : s);
export const wordsIn = (o) => (Array.isArray(o) ? o.map(wordsIn) : word(o)); // a table

export function tr(s) {
  if (!words || typeof s !== "string" || !s) return s;
  let t = seen.get(s);
  if (t === undefined) {
    t = point(part(s, 0)).replace(/(^|[\s(<:])%(\d+(?:[.,]\d+)?)(?!\d)/g, "$1$2%");
    if (seen.size > 20000) seen.clear();
    seen.set(s, t);
  }
  return t;
}
export const trHtml = (h) => (words ? h.replace(/(<(?:style|script)[\s\S]*?<\/(?:style|script)>)|>([^<]+)(?=<)/g, (m, code, t) => (code ? m : `>${tr(t)}`)).replace("<html lang=\"tr\"", `<html lang="${now}"`) : h);
