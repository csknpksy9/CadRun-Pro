// The parts of a sheet metal die and where they stand, from the answer of diecalc.js. The die is shown closed, at the bottom of
// its stroke. All plates share one XY: the middle of the die is at 0, the strip runs along X and is fed towards +X; Z is up.
import { asmSpec, place, set } from "./machasm";
import { circle, line } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, discPart, platePart } from "./machparts";
import { EDGE } from "./diecalc";
import { roundUp, upTo } from "./machfields";
import { boxOfPts, entities, moved, points, toEdge, within } from "./dieshape";

const XY = (d) => ({ std: "XY", d }), row = (c, v, ...d) => ({ c, v, d }), f3 = (v) => String(+v.toFixed(3)).replace(".", ","), upwards = (o) => place(o, [0, 0, 1], [0, 1, 0], [-1, 0, 0]), downwards = (o) => place(o, [0, 0, -1], [0, 1, 0], [1, 0, 0]);
const STEEL = "Çelik", HEAD = 5; // height of the head of a punch
export { downwards, upwards };
// Cuts closed outlines into a body, from height z upwards; off: how far beyond the outline on every side
export const sink = (m, body, key, name, loops, z, h, off) => loops.length && m.add(key, "extrude", name, { sketch: m.sketch(`${key}sk`, `${name} taslağı`, XY(z), loops.flatMap((l, i) => entities(l, `l${i}_`))), op: "cut", h, flip: 1, target: body, ...(off ? { off: +off.toFixed(4) } : {}) });
export const sinkRound = (m, body, key, name, C, z, h) => C.length && m.add(key, "extrude", name, { sketch: m.sketch(`${key}sk`, `${name} taslağı`, XY(z), C.map((c, i) => circle(`c${i}`, [c.x, c.y], c.d / 2))), op: "cut", h, flip: 1, target: body });
const sized = (P) => { const b = boxOfPts(P); return (off, tol) => [{ v: "front", k: "h", a: [b[0], b[3]], b: [b[2], b[3]], side: 1, text: f3(b[2] - b[0] + 2 * off), tol }, { v: "front", k: "v", a: [b[2], b[1]], b: [b[2], b[3]], side: 1, text: f3(b[3] - b[1] + 2 * off), tol }]; };

// Where an opening lies in its plate, from the corner that all other places are measured from, and how large it is
const placed = (P, corner, off, tol, loc) => { const b = boxOfPts(P); return [...sized(P)(off, tol), { v: "front", k: "h", a: corner, b: [b[0] - off, b[1] - off], side: -1, tol: loc }, { v: "front", k: "v", a: corner, b: [b[0] - off, b[1] - off], side: -1, tol: loc }]; };
export const SHARP = (p) => { p.spec.notes = p.spec.notes.map((n) => (n === GENERAL[2] ? "Kesme ağzı dışındaki keskin kenarlar 0,5×45° kırılacak" : n)); return p; };

// Hexagon socket head screw along X, its head at x < 0
export const capScrew = (key, d, l, [dk, k]) => ({ key, name: `Cıvata M${d}×${l}`, mat: STEEL, text: "Çelik 8.8", std: "ISO 4762", build: (m) => { const b = m.add("body", "extrude", `Cıvata M${d}`, { sketch: m.sketch("sk", "Gövde taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], d / 2)]), op: "new", h: l }); m.add("head", "extrude", "Cıvata başı", { sketch: m.sketch("hsk", "Baş taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], dk / 2)]), op: "add", h: k, flip: 1, target: b }); } });
export const pin = (key, d, l) => cylPart(key, `Pim Ø${d}×${l}`, d, l, { mat: STEEL, text: "Sert çelik", std: "ISO 8734" });
// A turned part that is held by its shank, its head at x = 0
export function turned({ key, name, S, text, notes, grip = 1, tip, a = "Ra 0,4" }) {
  const p = discPart({ key, name, mat: STEEL, text, S, faces: false, notes }), at = S.slice(0, tip).reduce((s, q) => s + q.L, 0);
  p.spec.datums = [{ v: "front", on: `d${grip}`, letter: "A" }];
  if (tip != null) { p.spec.tols.push({ v: "front", p: [at + S[tip].L * 0.5, S[tip].d / 2], dir: [0, 1], rows: [row("◎", "Ø0,01", "A")] }); p.spec.rough.push({ v: "front", p: [at + S[tip].L * 0.7, S[tip].d / 2], a }); }
  return p;
}
// Places for the screws that hold a cutting punch from above: inside its outline, clear of the pilots and of the shank
function gripsOf(P, d, avoid, clear) {
  const b = boxOfPts(P), C = [], k = Math.max(1, Math.max(b[2] - b[0], b[3] - b[1]) / 30);
  for (let x = b[0] + k; x < b[2]; x += k) for (let y = b[1] + k; y < b[3]; y += k) if (within([x, y], P) && toEdge([x, y], P) >= 1.2 * d && avoid.every((q) => Math.hypot(q.c[0] - x, q.c[1] - y) >= q.r) && Math.hypot(clear.c[0] - x, clear.c[1] - y) >= clear.r) C.push([+x.toFixed(2), +y.toFixed(2)]);
  let best = null, far = 0; for (const p of C) for (const q of C) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); if (l > far) { far = l; best = [p, q]; } }
  return best && far >= 2.5 * d ? best : [];
}

export function dieCut(o) {
  const q = set("Kesme ve delme kalıbı"), { S, N, LP, WP, h, hz, ts, a, l, open, pen, t1, t2, tb, ds, Sp, es, land, step, B, slack, stop } = o, pillar = o.guide === "pillar", X = LP / 2, Y = WP / 2, [capD, capH] = o.CAPS;
  const at = (loop, i) => moved(loop, o.th, [o.o[0] + i * step - o.xm, o.o[1]]), shiftX = ([x, y]) => [x - o.xm, y], out = at(o.outer, N), Pn = points(out, 6), cop = shiftX(o.cop);
  const punches = o.punches.map((p) => ({ ...p, c: shiftX(p.c), at: at(p.loop, p.st) })), round = punches.filter((p) => p.d), shaped = punches.filter((p) => !p.d), pilots = o.pilots.map((p) => ({ ...p, c: shiftX(p.c) })), st = { ...stop, x: stop.x - o.xm };
  // heights, from the bottom of the lower shoe
  const z = { die: t1, strip: t1 + h, plate: t1 + h + hz, hold: t1 + h + hz + ts + open }; z.back = z.hold + a; z.top = z.back + tb; z.end = z.top + t2;
  // screws and pins stand beside the strip, in the guide rails
  const yr = Y - o.rail / 2, xs = X - Math.max(1.6 * ds, EDGE), bolts = [-1, 1].flatMap((i) => [...(LP > 180 ? [-1, 0, 1] : [-1, 1])].map((j) => ({ x: j * xs, y: i * yr }))), dowels = [{ x: -xs + 2.2 * ds, y: yr }, { x: xs - 2.2 * ds, y: -yr }];
  const holesOf = (d, extra = {}) => bolts.map((p) => ({ ...p, d, ...extra })), pinned = dowels.map((p) => ({ ...p, d: ds, fit: "H7" })), capText = `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${capH + 1}`, thread = { text: `M${ds}` }, tap = ds * 0.85;
  const box = box4(-X, -Y, X, Y), rel = Math.min(1.5, 0.25 * Math.max(4, Sp * 4 + 4)), fine = { loc: "±0,01", pos: "0,02" }, off = { punch: -(es / 2 + Sp), die: -es / 2, pierce: es / 2, hole: es / 2 + Sp };
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]], plates = { mat: STEEL }, tie = upTo(Math.min(o.w, o.hh) / 5, [5, 6, 8]), TIE = { 5: [8.5, 5], 6: [10, 6], 8: [13, 8] }[tie], grips = gripsOf(Pn, tie, pilots.map((p) => ({ c: p.c, r: p.d / 2 + tie / 2 + 4 })), { c: cop, r: o.shank[0] / 2 + TIE[0] / 2 + 1 });

  const all = (outer, hole, tol, loc) => [...placed(Pn, [-X, -Y], outer, tol, loc), ...shaped.flatMap((p) => placed(points(p.at, 6), [-X, -Y], hole, tol, loc))];

  // ---------- shoes ----------
  const [d1, d2] = o.post, D = (d) => roundUp(1.38 * d, 1), Dm = D(d2), xp = X + Dm / 2 + 14, yp = Math.max(Y - Dm / 2 - 4, B / 2 + Dm / 2 + 6), posts = pillar ? [{ x: -xp, y: -yp, d: d1 }, { x: xp, y: yp, d: d2 }] : [], Xs = pillar ? roundUp(xp + Dm / 2 + 12, 5) : X + 30, Ys = pillar ? Math.max(Y, roundUp(yp + Dm / 2 + 10, 5)) : Y, shoe = box4(-Xs, -Ys, Xs, Ys, 8);
  const slugs = round.map((p) => ({ x: p.c[0], y: p.c[1], d: Math.ceil(p.d + 2 * Sp + 2 * rel + 1) }));
  q.add(platePart({ key: "bottom", name: "Kalıp altlığı", t: t1, P: shoe, cutX: (boxOfPts(Pn)[0] + boxOfPts(Pn)[2]) / 2, holes: [...holesOf(tap, thread), ...pinned, ...slugs, ...posts.map((p) => ({ x: p.x, y: p.y, d: p.d, fit: "R7" }))], notes: ["Pim delikleri dişi plaka ile birlikte delinip raybalanacak", "Düşürme boşlukları dişi plakadakinden büyük"], extra: (m, b) => { sink(m, b, "drop", "Düşürme boşluğu", [out], 0, t1, off.die + rel + 0.5); sink(m, b, "drops", "Delik düşürme boşluğu", shaped.map((p) => p.at), 0, t1, off.hole + rel + 0.5); } }), place([0, 0, 0]));
  // ---------- die ----------
  const dieTol = { t: "dev", up: 0.01, lo: 0 }, low = h - land;
  q.add(SHARP(platePart({ key: "die", name: "Dişi plaka", ...plates, text: `${toolName}, ${hard}`, t: h, tolT: "±0,05", P: box, ...fine, cutX: (boxOfPts(Pn)[0] + boxOfPts(Pn)[2]) / 2, dims: [...all(off.die, off.hole, dieTol, "±0,01"), { v: "side", k: "h", a: [low, Y], b: [h, Y], side: 1 }],
    holes: [...holesOf(ds + 1), ...pinned, ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 2 * Sp).toFixed(3), fit: "H6", text: `Ø${f3(p.d + 2 * Sp)}` })), { x: st.x, y: st.y, d: 2 * st.rs, fit: "H7" }],
    notes: [`Kesme ağzı parçadan çepeçevre ${f3(es / 2)} mm küçük, keskin kenarlı; ağız yüksekliği ${land} mm, altı çepeçevre ${f3(rel)} mm geniş`, `Delik ağızları zımbadan ${f3(2 * Sp)} mm büyük`, "Kesme profili 2B çizimden aktarılıp tel erozyonla kesilecek, Ra 0,8", `Sertleştirme: ${hard}, sonra taşlama`],
    extra: (m, b) => { sink(m, b, "cut", "Kesme ağzı", [out], low, land, off.die); sink(m, b, "relief", "Boşaltma", [out], 0, low, off.die + rel); sink(m, b, "cuts", "Delik ağzı", shaped.map((p) => p.at), low, land, off.hole); sink(m, b, "reliefs", "Delik boşaltması", shaped.map((p) => p.at), 0, low, off.hole + rel); sinkRound(m, b, "steps", "Delik boşaltması, yuvarlak", round.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 2 * Sp + 2 * rel).toFixed(3) })), 0, low); } })), place([0, 0, z.die]));
  // ---------- guide rails, strip, stripper ----------
  const rail = (key, name, s) => platePart({ key, name, text: "S355", t: hz, tolT: "±0,05", P: s > 0 ? box4(-X, Y - o.rail, X, Y) : box4(-X, -Y, X, -Y + o.rail), holes: [...bolts, ...dowels].filter((p) => p.y * s > 0).map((p) => (dowels.includes(p) ? { ...p, d: ds, fit: "H7" } : { ...p, d: ds + 1 })), notes: ["Banda bakan kenar taşlanacak"] });
  q.add(rail("railb", "Bant kılavuzu, arka", 1), place([0, 0, z.strip])); q.add(rail("railf", "Bant kılavuzu, ön", -1), place([0, 0, z.strip]));
  const passing = { loc: "±0,02", pos: "0,03" }, wide = (d) => +(d + 2 * slack).toFixed(3);
  q.add(platePart({ key: "stripper", name: o.guide === "plate" ? "Kılavuz ve sıyırıcı plaka" : "Sıyırıcı plaka", text: o.guide === "plate" ? "C45" : "S355", mat: o.guide === "plate" ? "C45 çelik" : "S355 çelik", t: ts, P: box, ...passing, cutX: (boxOfPts(Pn)[0] + boxOfPts(Pn)[2]) / 2, dims: all(off.punch + slack, off.pierce + slack, dieTol, "±0,02"), holes: [...holesOf(ds + 1, { text: capText }), ...pinned, ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: wide(p.d), ...(o.guide === "plate" ? { fit: "H7", text: `Ø${f3(wide(p.d))}` } : {}) }))], notes: [`Zımbaların çevresinde ${f3(slack)} mm boşluk`],
    extra: (m, b) => { sinkRound(m, b, "caps", "Cıvata havşaları", bolts.map((p) => ({ ...p, d: capD + 2 })), ts - capH - 1, capH + 1); sink(m, b, "win", "Erkek geçişi", [out], 0, ts, off.punch + slack); sink(m, b, "wins", "Zımba geçişi", shaped.map((p) => p.at), 0, ts, off.pierce + slack); } }), place([0, 0, z.plate]));
  // the strip as it looks after this stroke
  const next = boxOfPts(points(at(o.outer, N + 1), 12)), first = Math.min(...[Pn, ...punches.map((p) => points(p.at, 12))].map((P) => boxOfPts(P)[0])), sl = roundUp(Math.max(next[2] + o.web, X + 5), 1), s0 = -roundUp(Math.max(-first + step * 0.6, X + 15), 1), gone = [], pierced = [];
  for (let i = 0; i <= N + 1; i++) { if (i >= N) gone.push(at(o.outer, i)); punches.forEach((p) => { if (i >= p.st && i < N) pierced.push(at(p.loop, i)); }); }
  const pilotAt = pilots[0]?.c || [(boxOfPts(Pn)[0] + boxOfPts(Pn)[2]) / 2, 0], b0 = boxOfPts(Pn);
  q.add({ key: "strip", name: "Bant ve yerleştirme planı", mat: STEEL, text: `Sac ${f3(S)} mm`, build: (m) => { const b = m.add("body", "extrude", "Bant", { sketch: m.sketch("sk", "Bant taslağı", XY(0), rect(s0, -B / 2, sl, B / 2)), op: "new", h: S }); sink(m, b, "cut", "Kesilenler", gone, 0, S, 0); sink(m, b, "holes", "Delinenler", pierced, 0, S, off.pierce); },
    spec: { views: [{ ...TOP, id: "front", at: undefined, hidden: false }], dims: [{ v: "front", k: "v", a: [s0, -B / 2], b: [s0, B / 2], side: -1, tol: "0/-0,2" }, { v: "front", k: "h", a: [b0[0], b0[1]], b: [next[0], b0[1]], side: -1 }, { v: "front", k: "h", a: [b0[0], b0[3]], b: [b0[2], b0[3]], side: 1 }, { v: "front", k: "v", a: [next[2], next[3]], b: [sl, B / 2], side: 1 }], datums: [], tols: [], rough: [], cuts: [], thin: [], notes: [`Besleme yönü: soldan sağa, adım ${f3(step)} mm`, `Köprü en az ${f3(o.web)} mm, malzemeden yararlanma %${f3(Math.round(o.use * 1000) / 10)}`, `${N + 1} istasyon`] } }, place([0, 0, z.strip]));
  q.add({ key: "part", name: "Kesilen parça", mat: STEEL, text: `Sac ${f3(S)} mm`, std: "Ürün", build: (m) => m.add("body", "extrude", "Kesilen parça", { sketch: m.sketch("sk", "Parça taslağı", XY(0), [out, ...punches.map((p) => at(p.loop, N))].flatMap((L, i) => entities(L, `l${i}_`))), op: "new", h: S, off: +off.die.toFixed(4) }) }, place([0, 0, z.strip - pen - S]));

  // ---------- punches ----------
  const deep = 2 * tie, heads = pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 3).toFixed(2) })), bp = sized(Pn)(off.punch, { t: "dev", up: 0, lo: -0.01 }), mid = (b0[0] + b0[2]) / 2;
  q.add({ key: "punch", name: "Kesme zımbası (erkek)", mat: STEEL, text: `${toolName}, ${hard}`, build: (m) => { const b = m.add("body", "extrude", "Kesme zımbası", { sketch: m.sketch("sk", "Kesme zımbası taslağı", XY(0), entities(out, "o")), op: "new", h: l, off: +off.punch.toFixed(4) }); sinkRound(m, b, "pil", "Arama pimi delikleri", pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: p.d })), 0, l); sinkRound(m, b, "pilh", "Arama pimi baş yuvaları", heads, l - 4, 4); sinkRound(m, b, "taps", "Bağlama dişleri", grips.map(([x, y]) => ({ x, y, d: tie * 0.85 })), l - deep, deep); },
    spec: { views: [{ ...TOP, id: "front", at: undefined, hidden: false }, { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", cut: [pilotAt[0] || mid, 0, 0], hidden: false }], dims: [...bp, { v: "side", k: "h", a: [0, b0[1]], b: [l, b0[1]], side: -1, tol: "+0,05/0" }, ...pilots.slice(0, 1).map((p) => ({ v: "front", k: "dia", c: p.c, r: p.d / 2, ang: 230, pre: pilots.length > 1 ? `${pilots.length}×` : "", text: `Ø${f3(p.d)}`, tol: "H7" })), ...(pilots.length > 1 ? [{ v: "front", k: Math.abs(pilots[0].c[0] - pilots[1].c[0]) > Math.abs(pilots[0].c[1] - pilots[1].c[1]) ? "h" : "v", a: pilots[0].c, b: pilots[1].c, side: -1, tol: "±0,01" }] : []), ...grips.slice(0, 1).map((c) => ({ v: "front", k: "dia", c, r: tie * 0.425, ang: 130, pre: "2×", text: `M${tie}` }))], datums: [{ v: "side", p: [l, b0[1] + (b0[3] - b0[1]) * 0.3], dir: [1, 0], letter: "A" }], tols: [{ v: "side", p: [l * 0.4, b0[3] + off.punch], dir: [0, 1], rows: [row("⊥", "0,01", "A")] }], rough: [{ v: "side", p: [0, b0[1] + (b0[3] - b0[1]) * 0.6], dir: [-1, 0], a: "Ra 0,4" }], cuts: [], thin: [], notes: [...GENERAL.slice(0, 2), `Kesme profili parçadan çepeçevre ${f3(-off.punch)} mm küçük, kesme kenarları keskin`, "Profil 2B çizimden aktarılıp tel erozyonla kesilecek", `Sertleştirme: ${hard}, sonra taşlama`, grips.length ? `Bağlama dişleri M${tie}, derinlik ${deep}` : "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır"] } }, place([0, 0, z.back - l]));
  const kinds = new Map(); round.forEach((p) => { const k = p.d.toFixed(3); kinds.set(k, [...(kinds.get(k) || []), p]); });
  const headOf = (p) => +(p.sh + 3).toFixed(3); let n = 0;
  for (const L of kinds.values()) {
    const p = L[0], thin = p.sh > p.d, tip = Math.min(l - a, ts + hz + pen + 4); n += 1;
    q.add(SHARP(turned({ key: `pierce${n}`, name: `Delme zımbası Ø${f3(p.d)}`, text: `${toolName}, ${hard}`, notes: [`Sertleştirme: ${hard}, baş 45 HRC`, "Kesme kenarı keskin, uç yüzü taşlanmış"], tip: thin ? 2 : 1, S: [{ L: HEAD, d: headOf(p) }, ...(thin ? [{ L: l - HEAD - tip, d: p.sh, fit: "m6" }, { L: tip, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" }] : [{ L: l - HEAD, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" }])] })), ...L.map((w) => downwards([w.c[0], w.c[1], z.back])));
  }
  shaped.forEach((p, i) => { const b = boxOfPts(points(p.at, 6)); q.add({ key: `form${i + 1}`, name: `Delme zımbası, özel ${i + 1}`, mat: STEEL, text: `${toolName}, ${hard}`, build: (m) => m.add("body", "extrude", "Delme zımbası", { sketch: m.sketch("sk", "Delme zımbası taslağı", XY(0), entities(p.at, "o")), op: "new", h: l, off: +off.pierce.toFixed(4) }),
    spec: { views: [{ ...TOP, id: "front", at: undefined, hidden: false }, { id: "side", n: [-1, 0, 0], x: [0, 0, 1], at: "right", hidden: false }], dims: [...sized(points(p.at, 6))(off.pierce, { t: "dev", up: 0.01, lo: 0 }), { v: "side", k: "h", a: [0, b[1]], b: [l, b[1]], side: -1, tol: "+0,05/0" }], datums: [], tols: [], rough: [{ v: "side", p: [0, (b[1] + b[3]) / 2], dir: [-1, 0], a: "Ra 0,4" }], cuts: [], thin: [], notes: [...GENERAL.slice(0, 2), `Profil parçadaki delikten çepeçevre ${f3(off.pierce)} mm büyük`, `Sertleştirme: ${hard}, sonra taşlama`, "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır"] } }, place([0, 0, z.back - l])); });
  const sizes = new Map(); pilots.forEach((p) => sizes.set(p.d, [...(sizes.get(p.d) || []), p])); n = 0;
  for (const [d, L] of sizes) { const beyond = Math.max(1.5, S) + 1, nose = +(d * 0.5).toFixed(2); n += 1; q.add(turned({ key: `pilot${n}`, name: `Arama pimi Ø${f3(d)}`, text: "1.2842, 58 HRC", tip: 1, notes: ["Uç yuvarlatılıp parlatılacak"], S: [{ L: 4, d: +(d + 2.6).toFixed(2) }, { L: +(l - 4 + beyond).toFixed(2), d, dia: `Ø${f3(d)}`, fit: "m6" }, { L: nose, d: d * 0.98, noDia: 1, prof: (x) => [[x, d / 2], [x + nose * 0.6, d * 0.36], [x + nose, d * 0.15]] }] }), ...L.map((p) => downwards([p.c[0], p.c[1], z.back]))); }
  const grip = +Math.min(h - 2, 6 * st.rs + 4).toFixed(1), stem = +(2 * st.rs).toFixed(2), knob = +(2 * st.rh).toFixed(2), plain = knob - stem < 0.2;
  q.add(turned({ key: "stop", name: "Dayama pimi", text: "1.2842, 58 HRC", tip: 0, grip: plain ? 0 : 1, notes: ["Bant adımını sınırlar"], S: plain ? [{ L: st.h + grip, d: stem, fit: "m6" }] : [{ L: st.h, d: knob, fit: "h6" }, { L: grip, d: stem, fit: "m6" }] }), downwards([st.x, st.y, z.strip + st.h]));

  // ---------- upper half ----------
  const clash = round.some((p, i) => round.slice(i + 1).some((w) => Math.hypot(p.c[0] - w.c[0], p.c[1] - w.c[1]) < (headOf(p) + headOf(w)) / 2)), tieHoles = grips.map(([x, y]) => ({ x, y, d: tie + 1 }));
  q.add(platePart({ key: "holder", name: "Zımba tutucu plaka", text: "C45", mat: "C45 çelik", t: a, P: box, ...fine, cutX: mid, dims: all(off.punch, off.pierce, "H7", "±0,01"), holes: [...holesOf(tap, thread), ...pinned, ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: p.sh, fit: "H7", text: `Ø${f3(p.sh)}` }))], notes: [`Zımba başı yuvaları derinlik ${HEAD}, üst yüz zımbalarla birlikte taşlanacak`, ...(clash ? ["Yakın zımbaların başları birbirine bakan yanda düzlenecek"] : [])],
    extra: (m, b) => { sink(m, b, "seat", "Kesme zımbası yuvası", [out], 0, a, off.punch); sink(m, b, "seats", "Özel zımba yuvası", shaped.map((p) => p.at), 0, a, off.pierce); round.forEach((p, i) => sinkRound(m, b, `hd${i}`, "Zımba başı yuvası", [{ x: p.c[0], y: p.c[1], d: headOf(p) + 0.5 }], a - HEAD, HEAD)); } }), place([0, 0, z.hold]));
  q.add(platePart({ key: "backing", name: "Baskı plakası", ...plates, text: "1.2842, 56 HRC", t: tb, tolT: "±0,02", P: box, holes: [...holesOf(ds + 1), ...pinned, ...tieHoles], notes: ["İki yüzü paralel taşlanacak"] }), place([0, 0, z.back]));
  const [sd, , sth, sl1, , sl4] = o.shank, sM = +sth.slice(1).split("×")[0], bush = (d) => ({ D: D(d), L: roundUp(1.6 * d, 5) }), tieCap = TIE[1] + 1;
  q.add(platePart({ key: "top", name: "Kalıp üstlüğü", t: t2, P: shoe, cutX: cop[0], holes: [...holesOf(ds + 1, { text: capText }), ...pinned, ...tieHoles.map((p) => ({ ...p, text: `Ø${tie + 1}, havşa Ø${TIE[0] + 2} derinlik ${tieCap}` })), { x: +cop[0].toFixed(2), y: +cop[1].toFixed(2), d: +(sM * 0.94).toFixed(2), text: sth }, ...posts.map((p) => ({ x: p.x, y: p.y, d: D(p.d), fit: "H7" }))], notes: ["Bağlama sapı basınç merkezinde", "Pim delikleri tutucu plaka ile birlikte delinip raybalanacak"],
    extra: (m, b) => { sinkRound(m, b, "caps", "Cıvata havşaları", bolts.map((p) => ({ ...p, d: capD + 2 })), t2 - capH - 1, capH + 1); sinkRound(m, b, "ties", "Zımba cıvatası havşaları", tieHoles.map((p) => ({ ...p, d: TIE[0] + 2 })), t2 - tieCap, tieCap); } }), place([0, 0, z.top]));
  q.add({ key: "shank", name: `Bağlama sapı Ø${sd}`, mat: STEEL, text: "C45", std: `ISO 10242 ${sd}`, build: (m) => { const b = m.add("body", "extrude", "Bağlama sapı", { sketch: m.sketch("sk", "Sap taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], sd / 2)]), op: "new", h: sl1 }); m.add("thread", "extrude", "Sap dişi", { sketch: m.sketch("tsk", "Sap dişi taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], (sM * 0.94) / 2)]), op: "add", h: Math.min(sl4 - sl1, t2), flip: 1, target: b }); } }, upwards([+cop[0].toFixed(2), +cop[1].toFixed(2), z.end]));

  // ---------- pillars, screws, pins ----------
  const long = Math.floor((z.end - 6) / 5) * 5, tall = Math.max(2, Math.min(5, z.end - long - 2));
  posts.forEach((p, i) => { const u = bush(p.d); q.add(cylPart(`post${i + 1}`, `Kılavuz sütun Ø${p.d}×${long}`, p.d, long, { mat: STEEL, text: "C15E, 60 HRC", std: "ISO 9182-2" }), upwards([p.x, p.y, tall])); q.add(cylPart(`bush${i + 1}`, `Kılavuz burç Ø${p.d}/${u.D}×${u.L}`, u.D, u.L, { di: p.d, mat: STEEL, text: "Çelik, bronz kaplı", std: "ISO 9448" }), upwards([p.x, p.y, z.end - u.L])); });
  const fitting = (from, least, most) => o.bolts.find((x) => x >= from + least && x <= from + most) || o.bolts.filter((x) => x <= from + most).at(-1), pins = (room) => o.pins.filter((x) => x <= room).at(-1);
  const g1 = ts - capH - 1 + hz + h, b1 = fitting(g1, 1.3 * ds, t1 - 2), room1 = z.plate + ts, p1 = pins(room1 - 2), g2 = t2 - capH - 1 + tb, b2 = fitting(g2, 1.2 * ds, a), p2 = pins(t2 + tb + a - 2), xy = (L) => L.map((p) => [p.x, p.y]);
  q.add(capScrew("boltl", ds, b1, o.CAPS), ...xy(bolts).map(([x, y]) => downwards([x, y, room1 - capH - 1]))); q.add(pin("pinl", ds, p1), ...xy(dowels).map(([x, y]) => downwards([x, y, room1 - 1])));
  q.add(b2 === b1 ? q.parts.find((p) => p.key === "boltl") : capScrew("boltu", ds, b2, o.CAPS), ...xy(bolts).map(([x, y]) => downwards([x, y, z.end - capH - 1]))); q.add(p2 === p1 ? q.parts.find((p) => p.key === "pinl") : pin("pinu", ds, p2), ...xy(dowels).map(([x, y]) => downwards([x, y, z.end - 1])));
  if (grips.length) q.add(capScrew("boltp", tie, fitting(t2 - tieCap + tb, 1.2 * tie, deep - 1), TIE), ...grips.map(([x, y]) => downwards([x, y, z.end - tieCap])));

  const whole = ["punch", "stop", "boltl", "boltu", "boltp", "pinl", "pinu", "shank", "post1", "post2", ...q.parts.map((p) => p.key).filter((k) => /^(pierce|form|pilot)/.test(k))];
  q.asm = asmSpec(q, { whole, views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }], dims: [{ v: "front", k: "h", a: [-Xs, 0], b: [Xs, 0], side: -1 }, { v: "front", k: "v", a: [-Xs, 0], b: [-Xs, z.end], side: -1 }, { v: "left", k: "h", a: [-Ys, 0], b: [Ys, 0], side: -1 }, { v: "front", k: "v", a: [cop[0] + sd / 2, z.end], b: [cop[0] + sd / 2, z.end + sl1], side: 1 }, { v: "front", k: "h", a: [cop[0], z.end + sl1], b: [Xs, z.end + sl1], side: 1 }],
    notes: ["Kalıp kapalı konumda gösterildi", `Kesme boşluğu bir yanda ${f3(Sp)} mm`, "Besleme yönü soldan sağa", ...(pillar ? ["Sütun çapları farklıdır; üstlük ters takılamaz"] : ["Kalıbı prese bağlarken erkek ile dişi ortalanacak"])], table: [["Kesme kuvveti", `${Math.round(o.F / 1000)} kN`], ["Pres", `${o.press} kN`], ["Kapalı yükseklik", `${f3(z.end)} mm`], ["Bant / adım", `${f3(B)} × ${f3(S)} / ${f3(step)} mm`]] });
  return q;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p, i, L) => line(`r${i}`, p, L[(i + 1) % 4]));
