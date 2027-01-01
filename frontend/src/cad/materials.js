// What the analyses know about each material, at room temperature. Where STATES has a line, strength and elongation (mostly the
// least that is guaranteed) come from the source beside it; the rest are typical values, and so are all fatigue curves. A drawing can hold
// its own values (doc.matprops), which win.
import { MATERIALS } from "./featuredefs";

// E, sy, su, sc MPa · el: elongation at break % · alpha 1e-6/K · k W/mK · cp J/kgK · sn: [cycles, stress amplitude MPa] for a load that turns around fully
const M = (E, nu, sy, su, alpha, k, cp, sn, more) => ({ E, nu, sy, su, alpha, k, cp, ...(sn ? { sn } : {}), ...more });
// Rubber: its hardness gives the stiffness (Gent), el says when it tears
const R = (shore, el) => ({ rubber: 1, shore, el, E: 5.5, nu: 0.4995, alpha: 160, k: 0.25, cp: 1800 });
export const MECH = {
  "Çelik": M(210000, 0.3, 235, 360, 12, 50, 460, [[1e3, 324], [1e6, 180]], { el: 26 }),
  "S355 çelik": M(210000, 0.3, 355, 470, 12, 50, 460, [[1e3, 423], [1e6, 235]], { el: 22 }),
  "C45 çelik": M(210000, 0.3, 340, 620, 11.5, 48, 470, [[1e3, 558], [1e6, 310]], { el: 14 }),
  "42CrMo4 (ıslah)": M(210000, 0.3, 750, 1000, 11.5, 42.6, 470, [[1e3, 900], [1e6, 500]], { el: 12 }),
  "Paslanmaz çelik": M(193000, 0.29, 190, 500, 16, 15, 500, [[1e3, 450], [1e6, 240]], { el: 45 }),
  "Dökme demir": M(110000, 0.26, 0, 250, 11, 50, 500, [[1e3, 225], [1e6, 100]], { sc: 840, brittle: 1 }),
  "Alüminyum": M(69000, 0.33, 240, 290, 23.2, 152, 897, [[1e3, 261], [5e8, 97]], { el: 8 }),
  "Alüminyum 7075-T6": M(71700, 0.33, 430, 510, 23.4, 130, 960, [[1e3, 459], [5e8, 159]], { el: 5 }),
  "Magnezyum AZ91D": M(45000, 0.35, 160, 240, 26, 72.7, 1050, [[1e3, 216], [5e8, 70]], { el: 3 }),
  "Zamak (çinko)": M(96000, 0.3, 208, 268, 27.4, 113, 419, [[1e3, 241], [5e8, 48]], { el: 6 }),
  "Pirinç": M(97000, 0.34, 200, 380, 20.5, 115, 380, [[1e3, 342], [1e8, 130]], { el: 25 }),
  "Bakır": M(117000, 0.34, 200, 250, 17, 390, 385, [[1e3, 225], [1e8, 90]], { el: 30 }),
  "Titanyum": M(103000, 0.37, 275, 345, 8.6, 16.4, 523, [[1e3, 310], [1e7, 170]], { el: 20 }),
  "Ti-6Al-4V": M(110000, 0.34, 880, 900, 8.6, 6.7, 526, [[1e3, 810], [1e7, 500]], { el: 10 }),
  "POM": M(2800, 0.37, 67, 67, 130, 0.39, 1400, null, { el: 32 }),
  "Naylon (PA)": M(2700, 0.39, 70, 75, 85, 0.25, 1700, null, { el: 50 }),
  "ABS": M(2200, 0.37, 42, 43, 90, 0.18, 1400, null, { el: 20 }),
  "PLA": M(3400, 0.36, 55, 58, 68, 0.13, 1800, null, { el: 4 }),
  "Beton": M(30000, 0.2, 0, 2.6, 10, 1.7, 900, null, { sc: 30, brittle: 1 }),
  "NBR kauçuk (70 Shore A)": R(70, 180),
  "EPDM kauçuk (70 Shore A)": R(70, 140),
  "Silikon kauçuk (70 Shore A)": R(70, 232),
};
// What the values stand for: grade, state and size, shown to the user. Where they come from is only noted here
export const STATES = {
  "Çelik": "S235, EN 10025-2 en az değerleri, 3-16 mm", // Salzgitter Flachstahl
  "S355 çelik": "S355J2, EN 10025-2 en az değerleri, 3-16 mm", // Salzgitter Flachstahl
  "C45 çelik": "normalize edilmiş, en az değerler, 16 mm'ye kadar", // Salzgitter Flachstahl
  "42CrMo4 (ıslah)": "42CrMoS4 +QT, EN 10277 en az değerleri, 16-40 mm", // Swiss Steel Group
  "Paslanmaz çelik": "1.4301, çözeltiye alınmış, en az değerler", // Swiss Steel Group
  "Dökme demir": "EN-GJL-250", // HEINRICH KIPP WERK, thermal values Matmatch
  "Alüminyum": "6061-T6 en az değerleri", // Wikipedia, 6061 aluminium alloy
  "Alüminyum 7075-T6": "alt sınır değerleri", // Wikipedia, 7075 aluminium alloy
  "Magnezyum AZ91D": "basınçlı döküm", // AZoM, AZ91D
  "Zamak (çinko)": "Zamak 3, basınçlı döküm", // Wikipedia, Zamak; zinc.org
  "Ti-6Al-4V": "tipik aralığın alt sınırı", // Wikipedia, Ti-6Al-4V
  "POM": "POM-C", // TECAFORM AH natural, Ensinger
  "NBR kauçuk (70 Shore A)": "70 Shore A, en az kopma uzaması", // 70 NBR 150, Freudenberg Sealing Technologies
  "EPDM kauçuk (70 Shore A)": "70 Shore A, en az kopma uzaması", // 70 EPDM 253815, Freudenberg Sealing Technologies
  "Silikon kauçuk (70 Shore A)": "70 Shore A", // 70 VMQ SI701807, Freudenberg Sealing Technologies
};
export const PROPS = [
  ["rho", "Yoğunluk", "g/cm³"], ["E", "Elastisite modülü", "MPa"], ["nu", "Poisson oranı", ""], ["sy", "Akma dayanımı", "MPa"], ["su", "Çekme dayanımı", "MPa"], ["el", "Kopma uzaması", "%"], ["sc", "Basma dayanımı (gevrek)", "MPa"],
  ["alpha", "Isıl genleşme", "1e-6/K"], ["k", "Isı iletkenliği", "W/mK"], ["cp", "Özgül ısı", "J/kgK"],
];
// Instead of the strengths: what describes a rubber-like material
export const RUBBER = [["rho", "Yoğunluk", "g/cm³"], ["shore", "Sertlik", "Shore A"], ["c10", "C10", "MPa"], ["c01", "C01", "MPa"], ["c20", "C20", "MPa"], ["c30", "C30", "MPa"], ["nu", "Poisson oranı", ""], ["el", "Kopma uzaması", "%"], ...PROPS.slice(-3)];
export const propsOf = (m) => (m?.rubber ? RUBBER : PROPS);
export const materialNames = (doc) => [...Object.keys(MATERIALS), ...Object.keys(doc?.matprops || {}).filter((n) => !(n in MATERIALS))];
// Everything known about a material, or null
export function material(doc, name) {
  const own = doc?.matprops?.[name];
  if (!own && !(name in MATERIALS)) return null;
  return { rho: MATERIALS[name], ...MECH[name], ...own };
}
export const stateOf = (doc, name) => (doc?.matprops?.[name] ? "bu çizimde girilen değerler" : STATES[name] || null);
export const densityOf = (doc, name) => material(doc, name)?.rho;
// "1000 324; 1e6 180" ↔ the points of the fatigue curve; null when they can not be read
export const snText = (sn) => (sn || []).map(([n, s]) => `${n >= 1e5 ? n.toExponential().replace("e+", "e") : n} ${s}`).join("; ");
export function readSn(t) {
  if (!t.trim()) return [];
  const L = t.split(/[;\n]/).filter((q) => q.trim()).map((q) => q.trim().split(/\s+/).map((v) => +v.replace(",", ".")));
  if (L.length < 2 || L.some((q) => q.length !== 2 || !(q[0] >= 1) || !(q[1] > 0))) return null;
  L.sort((a, b) => a[0] - b[0]);
  return L.every((q, i) => !i || (q[0] > L[i - 1][0] && q[1] < L[i - 1][1])) ? L : null;
}
// "0 235; 2 300; 15 360" ↔ lasting strain in % and the stress that belongs to it; kept as fractions. [] when empty, null when unreadable
export const curveText = (c) => (c || []).map(([p, s]) => `${+(p * 100).toPrecision(6)} ${s}`).join("; ");
export function readCurve(t) {
  if (!t.trim()) return [];
  const L = t.split(/[;\n]/).filter((q) => q.trim()).map((q) => q.trim().split(/\s+/).map((v) => +v.replace(",", ".")));
  if (L.length < 2 || L.some((q) => q.length !== 2 || !(q[0] >= 0) || !(q[1] > 0)) || L[0][0] !== 0) return null;
  return L.every((q, i) => !i || (q[0] > L[i - 1][0] && q[1] >= L[i - 1][1])) ? L.map(([p, s]) => [p / 100, s]) : null;
}
// "20 0.5; 100 1.6" ↔ a pull test: how much longer in %, force on the first area in MPa
export const pullText = (c) => (c || []).map(([p, s]) => `${+(p * 100).toPrecision(6)} ${s}`).join("; ");
export function readPull(t) {
  if (!t.trim()) return [];
  const L = t.split(/[;\n]/).filter((q) => q.trim()).map((q) => q.trim().split(/\s+/).map((v) => +v.replace(",", "."))).filter((q) => q[0] !== 0 || q[1] !== 0);
  return L.length >= 2 && L.every((q, i) => q.length === 2 && q[0] > (i ? L[i - 1][0] : 0) && q[1] > (i ? L[i - 1][1] : 0)) ? L.map(([p, s]) => [p / 100, s]) : null;
}
export function setMaterial(doc, name, patch) {
  return { ...doc, matprops: { ...doc.matprops, [name]: { ...(doc.matprops?.[name] || {}), ...patch } } };
}
