// What a model costs to make and what it does to the climate: an estimate from its shape and from rates the person sets.
// A part with a CAM plan takes its times, tool changes and worn tools from the plan instead (camcost.js).
// Facts about the bodies come from backend/costing.py. doc.cost = { qty, unit, rates: { key: value }, mats: { name: { price, co2 } }, how: { src: method }, tools: { id: { price, life } } }.
import { densityOf } from "./materials";
import { toolName } from "./camtools";
import { cutClass } from "./cam";
import { planPiece, planned } from "./camcost";

export const METHODS = { mill: "Frezeleme", turn: "Tornalama", sheet: "Lazer kesim ve büküm", bar: "Profil kesme ve kaynak", print: "3B baskı", cam: "CAM planı" };
// price per kg (EUR, a rough start), kg CO2e per kg from cradle to gate, cutting: roughing cm³/min, share of the finishing speed of steel
// CO2 of aluminium: European Aluminium EPR 2024 (primary); Ti-6Al-4V and brass: makeitfrom.com; ABS, PLA, PA: Fabbaloo survey. The others are common round values.
const M = (price, co2, mrr, fin) => ({ price, co2, mrr, fin });
export const MATS = {
  "Çelik": M(1.2, 2.3, 40, 1), "S355 çelik": M(1.3, 2.3, 40, 1), "C45 çelik": M(1.5, 2.3, 35, 0.9), "42CrMo4 (ıslah)": M(2.2, 2.6, 25, 0.7), "Paslanmaz çelik": M(4, 5, 20, 0.6), "Dökme demir": M(1.8, 2, 45, 1.1),
  "Alüminyum": M(4.5, 10.1, 150, 3), "Alüminyum 7075-T6": M(8, 10.5, 150, 3), "Magnezyum AZ91D": M(5, 25, 150, 3), "Zamak (çinko)": M(3.5, 3.5, 90, 2.5), "Pirinç": M(8, 2.8, 90, 2.5), "Bakır": M(11, 4, 60, 1.8), "Titanyum": M(30, 36, 15, 0.4), "Ti-6Al-4V": M(45, 38, 8, 0.3),
  "POM": M(5, 3.2, 200, 4), "Naylon (PA)": M(6, 7.5, 180, 3.5), "ABS": M(4, 3.8, 200, 4), "PLA": M(18, 4.5, 200, 4), "Beton": M(0.1, 0.13, 40, 1),
};
// [key, label, start value, unit, methods it matters to]
export const RATES = [
  ["mill", "CNC freze", 50, "/saat", ["mill"]], ["turn", "CNC torna", 45, "/saat", ["turn"]], ["m4", "4 eksen freze", 60, "/saat", ["m4"]], ["m5", "5 eksen freze", 80, "/saat", ["m5"]], ["live", "Canlı takımlı torna", 60, "/saat", ["live"]], ["mt", "Çok görevli tezgah (Integrex tipi)", 95, "/saat", ["mt"]], ["laser", "Lazer kesim", 90, "/saat", ["sheet"]], ["press", "Abkant pres", 50, "/saat", ["sheet"]], ["weld", "Kaynak ve montaj işçiliği", 35, "/saat", ["bar"]], ["printer", "3B yazıcı", 4, "/saat", ["print"]],
  ["setup", "Hazırlık, bağlama başına", 20, "dk", ["mill", "turn", "cam"]], ["setupSheet", "Hazırlık, sac", 15, "dk", ["sheet"]], ["stock", "Ham parça payı, yüz başına", 2, "mm", ["mill", "turn"]], ["waste", "Sac ve profil firesi", 20, "%", ["sheet", "bar"]],
  ["load", "Parça takma ve sökme, bağlama başına", 2, "dk", ["cam"]], ["feedBar", "Çubuk sürme (sonunda kesme varsa)", 15, "sn", ["cam"]], ["change", "Takım değiştirme, freze mili", 8, "sn", ["cam"]], ["changeTurn", "Takım değiştirme, torna tareti", 3, "sn", ["cam"]],
  ["bend", "Büküm süresi", 15, "sn", ["sheet"]], ["cutBar", "Profil başına kesme ve kaynak", 8, "dk", ["bar"]], ["printRate", "Baskı hızı", 20, "cm³/saat", ["print"]],
  ["over", "Genel gider ve kâr", 20, "%", null], ["fixed", "Bir defalık masraf (kalıp, aparat)", 0, "", null], ["km", "Taşıma yolu", 500, "km", null], ["grid", "Elektrik", 0.478, "kg CO₂e/kWh", null],
];
const KW = { mill: 8, turn: 8, sheet: 15, bar: 5, print: 0.2, cam: 8 }, TRUCK = 0.1 / 1000; // kW while working; kg CO2e per kg and km
const PI = Math.PI;

export const ratesOf = (doc) => ({ ...Object.fromEntries(RATES.map(([k, , v]) => [k, v])), ...doc.cost?.rates });
export const valuesOf = (doc, name) => ({ ...(MATS[name] || { ...MATS["Çelik"], unknown: true }), ...doc.cost?.mats?.[name] });
// The ways a body can be made, the likeliest first
export const methodsFor = (r) => [...(r.bar ? ["bar"] : []), ...(r.sheet && r.sheet.t <= 6 ? ["sheet"] : []), ...(r.turned ? ["turn"] : []), "mill", ...(r.sheet && r.sheet.t > 6 ? ["sheet"] : []), "print"];

// One piece: { stock kg, mass kg, min: minutes at the machine, setup: minutes for the whole batch, money: per piece without setup, rows }
export function piece(r, how, rho, v, q) {
  const kg = (mm3) => (mm3 * rho) / 1e6, mass = kg(r.V);
  if (how === "sheet") {
    const s = r.sheet, fast = Math.min(12, (v.fin >= 2 ? 14 : 12) / s.t), cut = s.cut / 1000 / fast + (s.starts * (0.5 + 0.3 * s.t)) / 60, form = ((s.bends + s.forms) * q.bend) / 60, stock = kg(s.w * s.h * s.t) * (1 + q.waste / 100);
    return { mass, stock, min: cut + form, setup: q.setupSheet * (s.bends ? 2 : 1), work: (cut * q.laser + form * q.press) / 60, prep: (q.setupSheet * (q.laser + (s.bends ? q.press : 0))) / 60 };
  }
  if (how === "bar") return { mass, stock: mass * (1 + q.waste / 100), min: q.cutBar, setup: 0, work: (q.cutBar * q.weld) / 60, prep: 0 };
  if (how === "print") { const min = (r.V / 1000 / q.printRate) * 60; return { mass, stock: mass * 1.05, min, setup: 10, work: (min * q.printer) / 60, prep: (10 * q.printer) / 60 }; }
  const p = q.stock, turn = how === "turn" && r.turned, d = turn && r.turned.d + 2 * p, raw = turn ? (PI / 4) * d * d * (r.turned.l + 2 * p) : r.box.reduce((m, x) => m * (x + 2 * p), 1);
  // roughing by volume, finishing by surface, and each hole: getting there and drilling
  const rough = (raw - r.V) / 1000 / v.mrr, fine = r.A / 100 / (25 * v.fin), drill = r.holes.reduce((t, h) => t + 0.15 + h.deep / (120 * v.fin), 0), min = 1.25 * (rough + fine + drill), ways = turn ? 2 : Math.max(1, Math.min(6, Math.ceil(r.ways / 3))), rate = q[turn ? "turn" : "mill"];
  return { mass, stock: kg(raw), min, setup: q.setup * ways, work: (min * rate) / 60, prep: (q.setup * ways * rate) / 60 };
}
// The whole estimate: { rows, total, one, co2, warn }; amounts are for one set, that is one of the whole model. RES: the tool paths of
// the setups (camRes), where there are any. now: the document whose materials the plan was made for, when others are tried.
export function estimate(doc, facts, RES, now = doc) {
  const q = ratesOf(doc), qty = Math.max(1, doc.cost?.qty || 1), warn = new Set(), sum = { material: 0, work: 0, prep: 0, wear: 0, stock: 0, mass: 0, min: 0, cm: 0, ce: 0, ct: 0 };
  const matOf = (d, r) => d.mats?.[r.src] || d.mats?.[String(r.src).split(".")[0]] || null, minutesIn = (r, m) => piece(r, r.turned ? "turn" : "mill", 7.85, valuesOf(doc, m), q).min;
  const plan = planned(doc, RES, facts, q, (r) => minutesIn(r, matOf(now, r) || "Çelik"));
  const parts = facts.filter((r) => !r.ids.every((id) => plan.raw.has(id))), left = (r) => r.ids.filter((id) => !plan.raw.has(id)).length;
  const rows = parts.map((r) => {
    const name = matOf(doc, r), mat = name || "Çelik", was = matOf(now, r) || "Çelik", v = valuesOf(doc, mat), rho = densityOf(doc, mat) || 7.85, p = plan.rows.get(r), L = [...(p ? ["cam"] : []), ...methodsFor(r)], how = L.includes(doc.cost?.how?.[r.src]) ? doc.cost.how[r.src] : L[0], n = left(r);
    let x;
    if (how === "cam") {
      x = planPiece(r, p, rho, q, mat === was ? 1 : minutesIn(r, mat) / minutesIn(r, was));
      if (x.stock == null) x.stock = piece(r, r.turned ? "turn" : "mill", rho, v, q).stock;
      if (now === doc && cutClass(mat) !== cutClass(doc.cam.mat)) warn.add(`CAM planının kesme değerleri ${doc.cam.mat} için, parçanın malzemesi ${mat}; süre buna göre değişir. CAM panelindeki Malzeme satırından düzeltin`);
    } else x = piece(r, how, rho, v, q);
    if (!name) warn.add("Malzemesi seçilmeyen gövdeler çelik sayıldı");
    if (v.unknown && doc.cost?.mats?.[mat]?.price == null) warn.add(`${mat} için fiyat bilinmiyor, çeliğinki kullanıldı; aşağıda değiştirin`);
    const material = x.stock * v.price, wear = x.wear || 0, prep = x.prep / (qty * n), cm = x.stock * v.co2, ce = ((x.min + x.setup / (qty * n)) / 60) * KW[how] * q.grid, ct = x.mass * q.km * TRUCK;
    const add = { material, work: x.work, prep, wear, stock: x.stock, mass: x.mass, min: x.min, cm, ce, ct };
    for (const k of Object.keys(sum)) sum[k] += add[k] * n;
    return { ...r, ...x, n, mat, given: !!name, how, methods: L, material, prep, wear, cost: material + x.work + prep + wear, co2: cm + ce + ct };
  });
  if (!plan.rows.size || rows.some((r) => r.how === "cam")) plan.warn.forEach((w) => warn.add(w));
  const base = sum.material + sum.work + sum.prep + sum.wear, fixed = q.fixed / qty, over = ((base + fixed) * q.over) / 100, one = base + fixed + over;
  return { rows, sum, qty, fixed, over, one, total: one * qty, co2: sum.cm + sum.ce + sum.ct, warn: [...warn] };
}
// The average cost of one at other numbers: [{ qty, one, total }]
export const byQty = (doc, facts, RES, L = [1, 10, 50, 100, 500, 1000]) => [...new Set([...L, Math.max(1, doc.cost?.qty || 1)])].sort((a, b) => a - b).map((qty) => { const e = estimate({ ...doc, cost: { ...doc.cost, qty } }, facts, RES); return { qty, one: e.one, total: e.total }; });
// The same shapes in other materials: [{ name, mass, cost, co2 }]
export function compared(doc, facts, RES) {
  const srcs = facts.map((r) => r.src);
  return Object.keys(MATS).filter((n) => n !== "Beton").map((name) => { const e = estimate({ ...doc, mats: Object.fromEntries(srcs.map((s) => [s, name])) }, facts, RES, doc); return { name, mass: e.sum.mass, cost: e.one, co2: e.co2 }; });
}
export function toCsv(doc, e, nameOf) {
  const n = (v, d = 3) => v.toFixed(d).replace(".", ","), u = doc.cost?.unit || "EUR", L = [["Parça", "Adet", "Malzeme", "Yöntem", "Kütle (kg)", "Ham malzeme (kg)", "Süre (dk)", `Malzeme (${u})`, `İşçilik (${u})`, `Takım aşınması (${u})`, `Hazırlık (${u})`, `Birim (${u})`, "kg CO2e"]];
  for (const r of e.rows) L.push([nameOf(r), r.n, r.mat, METHODS[r.how], n(r.mass), n(r.stock), n(r.min, 1), n(r.material, 2), n(r.work, 2), n(r.wear, 2), n(r.prep, 2), n(r.cost, 2), n(r.co2, 2)]);
  L.push([], ["Bir defalık masraf payı", "", "", "", "", "", "", "", "", "", "", n(e.fixed, 2)], ["Genel gider ve kâr", "", "", "", "", "", "", "", "", "", "", n(e.over, 2)], ["Bir takımın toplamı", "", "", "", n(e.sum.mass), n(e.sum.stock), n(e.sum.min, 1), "", "", "", "", n(e.one, 2), n(e.co2, 2)], [`${e.qty} takım`, "", "", "", "", "", "", "", "", "", "", n(e.total, 2), n(e.co2 * e.qty, 2)]);
  for (const r of e.rows.filter((x) => x.ops)) {
    L.push([], [`${nameOf(r)}: işlemler`, "Bağlama", "Takım", "İşleme (dk)", "Takım değiştirme (dk)", `Tezgah (${u})`, `Takım aşınması (${u})`, `Toplam (${u})`]);
    for (const o of r.ops) L.push([o.name, o.on, `T${o.tool.n} ${toolName(o.tool)}`, n(o.time, 2), n(o.change, 2), n(o.money, 2), n(o.wear, 2), n(o.cost, 2)]);
    L.push(["Parça takma ve sökme", "", "", n(r.load, 2), "", n(r.loadMoney, 2), "", n(r.loadMoney, 2)]);
  }
  return "\ufeff" + L.map((r) => r.map((c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
}
