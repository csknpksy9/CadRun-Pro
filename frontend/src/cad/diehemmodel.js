// The parts of a hemming die and where they stand, from the answer of diehem.js: two stations with their hems towards the middle,
// the second one turned round. Shown closed, with the part in both.
import { asmSpec, place, set } from "./machasm";
import { circle, line } from "./machmodel";
import { ISO, LEFT, SECTION, box4, cylPart, geoTol, platePart } from "./machparts";
import { PINS } from "./diecalc";
import { BOLTS, blockPart, spread } from "./diebendmodel";
import { capScrew, downwards, pin, sinkRound, upwards } from "./diemodel";
import { roundUp } from "./machfields";
import { entities } from "./dieshape";

const STEEL = "Çelik", row = (c, v, ...d) => ({ c, v, d }), f3 = (v) => String(+v.toFixed(3)).replace(".", ","), neat = (v) => +v.toFixed(4), half = (o) => place(o, [-1, 0, 0], [0, -1, 0]);
const fitting = (from, most) => BOLTS.filter((x) => x <= from + most).at(-1), pins = (r) => PINS.filter((x) => x <= r).at(-1), xy = (L) => L.map((p) => [p.x, p.y]);

export function dieHem(o) {
  const q = set("Kenar kıvırma kalıbı"), { S, g, ds, t1, t2, tb, Ha, Lf, side, Tb, X, Y, thick, xm } = o, [capD, capH] = o.CAP, [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]], steel = `${toolName}, ${hard}`, into = 2.2 * ds, drive = 2 * ds, tap = neat(0.85 * ds), head = capH + 1, y = [-Y, Y];
  const z = { anvil: t1, bed: t1 + Ha }; z.back = z.bed + o.top; z.top = z.back + tb; z.end = z.top + t2;
  const tapped = (L, at) => L.map((p) => ({ ...p, d: tap, text: `M${ds}, derinlik ${f3(into - 2)}`, z: neat(at), h: into, label: "Bağlama dişi" })), dowel = (L, at) => L.map((p) => ({ ...p, d: ds, fit: "H7", z: neat(at), h: drive, label: "Pim deliği" }));
  const world = (s, L) => L.map((p) => ({ x: neat(s * (g - p.x) * -1), y: neat(s * p.y) })), both = (L) => [...world(1, L), ...world(-1, L)]; // from a station to the die
  const across = (m, b, key, name, at, C, h) => m.add(key, "extrude", name, { sketch: m.sketch(`${key}sk`, `${name} taslağı`, { std: "YZ", d: neat(at) }, C.map((c, i) => circle(`c${i}`, [c.y, c.z], c.d / 2))), op: "cut", h: neat(h), flip: 1, target: b });

  // ---------- lower half ----------
  const xa = [-Lf + 14, side - 14], ax = xa[1] - xa[0] >= 3 * ds ? xa : [(side - Lf) / 2], ay = spread(Y, 14), scr = ax.flatMap((x) => ay.map((v) => ({ x, y: v }))), dow = [{ x: ax[0], y: -Y + 14 + 2.4 * ds }, { x: ax.at(-1), y: Y - 14 - 2.4 * ds }], ys = Array.from({ length: o.ns }, (_, i) => neat(-Y + 12 + ((2 * Y - 24) * i) / (o.ns - 1)));
  const long = PINS.find((l) => l >= 12 + S + 3) || 24, stand = long - S - 3 + 0.5, zt = Ha - o.zs, tie = fitting(Tb - head, into - 2), row1 = (d) => ys.map((v) => ({ y: v, z: zt, d }));
  q.add(blockPart({ key: "anvil", name: "Altlık", text: steel, hard, y, prof: [[-Lf, 0], [side, 0], [side, Ha], [-Lf, Ha]], holes: [...tapped(scr, 0), ...dowel(dow, 0), ...o.pins.map(([x, v]) => ({ x, y: v, d: o.pinD, fit: "H7", z: Ha - stand, h: stand, label: "Yan dayama pimi deliği" }))], extra: (m, b) => across(m, b, "ties", "Dayama cıvatası dişleri", -Lf, row1(tap), into),
    dims: [{ v: "left", k: "dia", c: [-ys[0], zt], r: tap / 2, ang: 130, pre: `${ys.length}×`, text: `M${ds}, derinlik ${f3(into - 2)}` }, { v: "left", k: "v", a: [Y, 0], b: [-ys[0], zt], side: 1, tol: "±0,1" }], tols: [{ v: "front", p: [-Lf * 0.4, Ha], dir: [0, 1], rows: [row("∥", geoTol(Lf + side, 6), "A")] }], rough: [{ v: "front", p: [-Lf * 0.7, Ha], dir: [0, 1], a: "Ra 0,8" }], notes: ["İki altlık eştir ve birlikte taşlanıp aynı yüksekliğe getirilir"] }), place([-g, 0, z.anvil]), half([g, 0, z.anvil]));
  const Hs = o.deep + o.up, zh = o.deep - o.zs;
  q.add(blockPart({ key: "stop", name: "Karşı dayama", text: "C45, 50 HRC", hard: "50 HRC", y, prof: [[-Tb, 0], [0, 0], [0, Hs, 1], [-Tb, Hs]], extra: (m, b) => { across(m, b, "bores", "Cıvata delikleri", -Tb, ys.map((v) => ({ y: v, z: zh, d: ds + 1 })), Tb); across(m, b, "caps", "Cıvata havşaları", -Tb, ys.map((v) => ({ y: v, z: zh, d: capD + 2 })), head); },
    dims: [{ v: "left", k: "dia", c: [-ys[0], zh], r: (capD + 2) / 2, ang: 130, pre: `${ys.length}×`, text: `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${head}` }, { v: "left", k: "v", a: [Y, 0], b: [-ys[0], zh], side: 1, tol: "±0,1" }, ...ys.map((v) => ({ v: "left", k: "h", a: [Y, 0], b: [-v, zh], side: -1 }))], rough: [{ v: "front", p: [0, Hs * 0.8], dir: [1, 0], a: "Ra 1,6" }], notes: ["Sacın arka kenarı bu yüze dayanır, yan itmeyi karşılar"] }), place([-g - Lf, 0, z.bed - o.deep]), half([g + Lf, 0, z.bed - o.deep]));
  q.add(capScrew("boltt", ds, tie, o.CAP), ...ys.map((v) => place([-g - Lf - Tb + head, v, z.bed - o.zs])), ...ys.map((v) => half([g + Lf + Tb - head, -v, z.bed - o.zs])));
  if (o.pins.length) q.add(pin("gauge", o.pinD, long), ...xy(both(o.pins.map(([x, v]) => ({ x, y: v })))).map(([a, b]) => upwards([a, b, z.bed + S + 3 - long])));
  const lower = both(scr), lowPins = both(dow);

  // ---------- pillars and shoes ----------
  const [d1, d2] = o.post, D = (d) => roundUp(1.38 * d, 1), Dm = D(d2), yp = Y + Dm / 2 + 6, xp = Math.max(0, X - Dm / 2), posts = [{ x: -xp, y: -yp, d: d1 }, { x: xp, y: yp, d: d2 }], Xs = roundUp(X + 10, 5), Ys = roundUp(yp + Dm / 2 + 10, 5), shoe = box4(-Xs, -Ys, Xs, Ys, 8), bush = (d) => ({ D: D(d), L: roundUp(1.6 * d, 5) }), rest = [{ x: -xp, y: yp }, { x: xp, y: -yp }], rd = 30, rs = 6;
  const capText = `Ø${ds + 1}, havşa Ø${capD + 2} derinlik ${head}`, clear = (L) => L.map((p) => ({ ...p, d: ds + 1, text: capText })), fitted = (L) => L.map((p) => ({ ...p, d: ds, fit: "H7" }));
  q.add(platePart({ key: "bottom", name: "Kalıp altlığı", t: t1, P: shoe, cutX: lower[0].x, holes: [...clear(lower), ...fitted(lowPins), ...posts.map((p) => ({ ...p, fit: "R7" })), ...rest.map((p) => ({ ...p, d: rs + 1 }))], notes: ["Cıvata havşaları alt yüzde", "Pim delikleri altlıklarla birlikte delinip raybalanacak"], extra: (m, b) => { sinkRound(m, b, "caps", "Cıvata havşaları", lower.map((p) => ({ ...p, d: capD + 2 })), 0, head); sinkRound(m, b, "capr", "Takoz cıvatası havşaları", rest.map((p) => ({ ...p, d: 12 })), 0, 7); } }), place([0, 0, 0]));
  // ---------- punches ----------
  const [sd, , sth, sl1, , sl4] = o.shank, sM = +sth.slice(1).split("×")[0], { apart } = o;
  const seats = (xl, xr, s) => { const x = neat((xl + xr) / 2), w = world(s, [{ x, y: 0 }])[0].x, L = spread(Y, 12 + 2.6 * ds), ok = L.filter((v) => Math.hypot(w - xm, v) >= apart), use = ok.length > 1 ? ok : [-1, 1].map((i) => i * Math.max(apart, Y - 12 - 2.6 * ds)); return { scr: use.map((v) => ({ x, y: neat(v) })), dow: [{ x, y: -Y + 12 }, { x, y: Y - 12 }] }; };
  const sa = seats(o.xlA, o.xrA, 1), sb = seats(o.xlB, o.xrB, -1);
  q.add(blockPart({ key: "fold", name: "Yatırma zımbası, 45°", text: steel, hard, y, prof: [[o.xrA, 0], [o.xrA, o.HA], [o.xlA, o.HA], [o.xlA, neat(o.zf - o.zr)], ...(o.xlA < o.xf - 0.01 ? [[neat(o.xf), neat(o.zf - o.zr)]] : [])].reverse(), holes: [...tapped(sa.scr, o.HA - into), ...dowel(sa.dow, o.HA - drive)], dims: [{ v: "front", k: "v", a: [o.xrA, 0], b: [Math.max(o.xlA, o.xf), o.zf - o.zr], side: 1 }], rough: [{ v: "front", p: [(o.xrA + Math.max(o.xlA, o.xf)) / 2, (o.zf - o.zr) / 2], dir: [-0.7, -0.7], a: "Ra 0,4" }], notes: ["Eğik yüz 45° ±0,2°, parlak"] }), place([-g, 0, z.bed + o.zr]));
  q.add(blockPart({ key: "press", name: "Ezme zımbası", text: steel, hard, y, prof: [[o.xlB, 0, 2], [o.xrB, 0], [o.xrB, o.Hb], [o.xlB, o.Hb]], holes: [...tapped(sb.scr, o.Hb - into), ...dowel(sb.dow, o.Hb - drive)], tols: [{ v: "front", p: [o.xlB + (o.xrB - o.xlB) * 0.6, 0], dir: [0, -1], rows: [row("∥", geoTol(2 * Y, 6), "A")] }], rough: [{ v: "front", p: [o.xlB + (o.xrB - o.xlB) * 0.85, 0], dir: [0, -1], a: "Ra 0,4" }], notes: [`Kapanınca altlıktan ${f3(+thick.toFixed(1))} mm yukarıda durur`] }), half([g, 0, z.bed + thick]));
  for (const p of q.parts.slice(-1)) p.spec.datums = [{ v: "front", p: [o.xlB + 8, o.Hb], dir: [0, 1], letter: "A" }];
  // ---------- upper half ----------
  const upper = [...world(1, sa.scr), ...world(-1, sb.scr)], upPins = [...world(1, sa.dow), ...world(-1, sb.dow)], bx = [neat(-g + o.xlA), neat(g - o.xlB)], bore = { x: xm, y: 0, d: neat(sM * 0.94), text: sth };
  q.add(platePart({ key: "backing", name: "Baskı plakası", mat: STEEL, text: "1.2842, 56 HRC", t: tb, tolT: "±0,02", P: box4(bx[0], -Y, bx[1], Y), holes: [...upper.map((p) => ({ ...p, d: ds + 1 })), ...fitted(upPins)], notes: ["İki yüzü paralel taşlanacak"] }), place([0, 0, z.back]));
  q.add(platePart({ key: "top", name: "Kalıp üstlüğü", t: t2, P: shoe, cutX: xm, holes: [...clear(upper), ...fitted(upPins), bore, ...posts.map((p) => ({ x: p.x, y: p.y, d: D(p.d), fit: "H7" }))], notes: ["Bağlama sapı iki istasyonun ortak basınç merkezinde", "Pim delikleri zımbalarla birlikte delinip raybalanacak"], extra: (m, b) => sinkRound(m, b, "caps", "Cıvata havşaları", upper.map((p) => ({ ...p, d: capD + 2 })), t2 - head, head) }), place([0, 0, z.top]));
  q.add({ key: "shank", name: `Bağlama sapı Ø${sd}`, mat: STEEL, text: "C45", std: `ISO 10242 ${sd}`, build: (m) => { const b = m.add("body", "extrude", "Bağlama sapı", { sketch: m.sketch("sk", "Sap taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], sd / 2)]), op: "new", h: sl1 }); m.add("thread", "extrude", "Sap dişi", { sketch: m.sketch("tsk", "Sap dişi taslağı", { std: "YZ", d: 0 }, [circle("c", [0, 0], (sM * 0.94) / 2)]), op: "add", h: Math.min(sl4 - sl1, t2), flip: 1, target: b }); } }, upwards([xm, 0, z.end]));
  // stop blocks that keep the height when the die is shut
  const Hr = neat(Math.floor((z.top - t1) * 20 + 0.01) / 20); q.add(cylPart("rest", `Kapanma takozu Ø${rd}×${f3(Hr)}`, rd, Hr, { di: rs * 0.85, mat: STEEL, text: "C45, 45 HRC" }), ...xy(rest).map(([a, b]) => upwards([a, b, t1]))); q.add(capScrew("boltr", rs, fitting(t1 - 7, 14), [10, 6]), ...xy(rest).map(([a, b]) => upwards([a, b, 7])));

  // ---------- the part in both stations ----------
  const y0 = neat(o.f.y0 - 5), y1 = neat(o.f.y1 + 5), bent = (key, name, turn, r) => ({ key, name, mat: STEEL, text: `Sac ${f3(S)} mm`, std: "Ürün", build: (m, ref) => { m.add("body", "extrude", "Açınım", { sketch: m.sketch("sk", "Açınım taslağı", { std: "XY", d: 0 }, o.loops.flatMap((L, i) => entities(L, `l${i}_`))), op: "new", h: S }); m.add("bend", "smbend", "Kıvırma", { sketch: m.sketch("bsk", "Büküm çizgisi", { std: "XY", d: S }, [line("b0", [0, y0], [0, y1])]), face: { f: `${ref("body")}/end` }, fix: [neat(-Lf + 4), neat((o.f.y0 + o.f.y1) / 2), S], angle: turn, r: neat(r), k: 0.44, pos: "mid" }); } });
  q.add(bent("part1", "Parça, 135° yatırılmış", 135, o.r0), place([-g, 0, z.bed])); q.add(bent("part2", "Parça, bitmiş", 180, o.rf), half([g, 0, z.bed]));

  // ---------- pillars, screws, pins ----------
  const tall = Math.floor((z.end - 6) / 5) * 5, foot = Math.max(2, Math.min(5, z.end - tall - 2));
  posts.forEach((p, i) => { const u = bush(p.d); q.add(cylPart(`post${i + 1}`, `Kılavuz sütun Ø${p.d}×${tall}`, p.d, tall, { mat: STEEL, text: "C15E, 60 HRC", std: "ISO 9182-2" }), upwards([p.x, p.y, foot])); q.add(cylPart(`bush${i + 1}`, `Kılavuz burç Ø${p.d}/${u.D}×${u.L}`, u.D, u.L, { di: p.d, mat: STEEL, text: "Çelik, bronz kaplı", std: "ISO 9448" }), upwards([p.x, p.y, z.end - u.L])); });
  const screw = (key, l, ...M) => { const same = q.parts.find((p) => p.name === `Cıvata M${ds}×${l}`); q.add(same || capScrew(key, ds, l, o.CAP), ...M); }, dowels = (key, l, ...M) => { const same = q.parts.find((p) => p.name === `Pim Ø${ds}×${l}`); q.add(same || pin(key, ds, l), ...M); };
  screw("boltl", fitting(t1 - head, into - 2), ...xy(lower).map(([a, b]) => upwards([a, b, head]))); screw("boltu", fitting(t2 - head + tb, into - 2), ...xy(upper).map(([a, b]) => downwards([a, b, z.end - head])));
  const p1 = pins(t1 + drive - 2), p2 = pins(t2 + tb + drive - 2); dowels("pinl", p1, ...xy(lowPins).map(([a, b]) => upwards([a, b, t1 + drive - 1 - p1]))); dowels("pinu", p2, ...xy(upPins).map(([a, b]) => downwards([a, b, z.back - drive + 1 + p2])));

  const whole = ["boltl", "boltu", "boltt", "boltr", "pinl", "pinu", "shank", "post1", "post2", "gauge", "rest"];
  q.asm = asmSpec(q, { whole, views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }], dims: [{ v: "front", k: "h", a: [-Xs, 0], b: [Xs, 0], side: -1 }, { v: "front", k: "v", a: [-Xs, 0], b: [-Xs, z.end], side: -1 }, { v: "left", k: "h", a: [-Ys, 0], b: [Ys, 0], side: -1 }, { v: "front", k: "h", a: [0, z.end], b: [xm, z.end + sl1], side: 1 }],
    notes: ["Kalıp kapalı konumda; solda yatırma, sağda ezme istasyonu", "Parça kalıba kenarı 90° bükülmüş olarak girer (tek yanlı L kalıbı)", "Parça ikinci istasyona yatay düzlemde yarım tur döndürülerek konur", "Yükseklik kapanma takozlarıyla sınırlanır", "Sütun çapları farklıdır; üstlük ters takılamaz"], table: [["Yatırma / ezme kuvveti", `${f3(Math.round(o.Fa / 100) / 10)} / ${f3(Math.round(o.Fb / 100) / 10)} kN`], ["Pres", `${o.press} kN`], ["Kapalı yükseklik", `${f3(z.end)} mm`], ["Ezilmiş kalınlık", `${f3(+thick.toFixed(1))} mm`]] });
  return q;
}
