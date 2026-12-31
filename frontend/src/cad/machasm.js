// The projects of "Projelerim": which parts a calculation needs, where they stand, and what the assembly drawing says.
//   projectOf(kind, v, r) → { name, parts: [part], places: [{ key, m }], asm: spec of the assembly drawing } or null
import { circle, corners, line, outline } from "./machmodel";
import { keyFor } from "./machtables";
import { roundUp } from "./machfields";
import { bevelGaps, wheelGaps, wormThread } from "./machteeth";
import { asmSpec, onto, set } from "./machset";
import { HOISTS } from "./machhoist";
import { into, setScrew } from "./machhard";
import { HUBS } from "./machhubs";
import { bevelUnit, boxNotes, wormUnit } from "./machgear";
import { dieCut } from "./diemodel";
import { dieBend } from "./diebendmodel";
import { dieComp } from "./diecompmodel";
import { dieHem } from "./diehemmodel";
import { dieCurl } from "./diecurlmodel";
import { dieDraw } from "./diedrawmodel";
import { dieProg } from "./dieprogmodel";
import { mould } from "./mouldmodel";
import { blow } from "./blowmodel";
import { forge } from "./forgemodel";
import { extrusion } from "./extrusionmodel";
import { powder } from "./powdermodel";
import { rimCut } from "./rimcutmodel";
import { fixture } from "./fixturemodel";
import { fineCut } from "./finecutmodel";
import { trim } from "./trimmodel";
import { pierce } from "./piercemodel";
import { gravity } from "./gravitymodel";
import { porthole } from "./portholemodel";
import { thermoform } from "./thermoformmodel";
import { FRONT, GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, discPart, geoTol, place, platePart, shaftPart, tapHole } from "./machparts";

const row = (c, v, ...d) => ({ c, v, d });
export { place };
export { asmSpec, set };
const seat = (d, L, o) => ({ L, d, r: 0, fit: "", key: 0, ...o });

// ---------- gears ----------
const DRIVE = {
  bevel: (v, o) => { const gears = [];
    [0, 1].forEach((i) => { const g = o.g[i], n = i ? "Konik çark" : "Konik pinyon", x0 = g.x0, P = [[x0, g.B / 2], [x0, Math.min(g.inn[0], g.root[0])], [g.inn[1], g.inn[0]], [g.out[1], g.out[0]], [g.bot[1], g.bot[0]], [g.back, g.bot[0]], [g.back, g.hub / 2], [g.end, g.hub / 2], [g.end, g.B / 2]]; if (g.root[0] < g.B / 2 + 2) throw new Error(`${n} göbeği bu mil çapına sığmıyor`);
      const k = keyFor(g.B), da = 2 * g.out[0];
      gears.push({ key: `g${i}`, name: n, mat: "C45 çelik", text: "C45, dişler sertleştirilmiş", build: (m) => { const b = m.add("body", "revolve", n, { sketch: m.sketch("sk", `${n} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [x0 - 5, 0], p2: [g.end + 5, 0] }]), angle: 360, op: "new" }); if (k) { const h = k.b / 2; m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("ksk", "Kama kanalı", { std: "YZ", d: x0 }, outline(corners([[-h, 0], [h, 0], [h, g.B / 2 + k.t2], [-h, g.B / 2 + k.t2]]))), op: "cut", h: g.end - x0, flip: 1, target: b }); } bevelGaps(m, { mod: o.m, z: o.z[i], dl: o.dl[i], R: o.R, b: o.b, turn: i ? Math.PI + Math.PI / o.z[1] : 0, body: b, name: n }); },
        spec: { views: [SECTION, { ...LEFT, n: [1, 0, 0], x: [0, 1, 0], hidden: false }], dims: [{ v: "front", k: "h", a: [x0, 0], b: [g.end, 0], side: -1 }, { v: "front", k: "h", a: [g.out[1], -g.out[0]], b: [g.end, -g.hub / 2], side: -1, tol: "±0,05" }, { v: "front", k: "v", a: [g.out[1], -g.out[0]], b: [g.out[1], g.out[0]], side: -1, pre: "Ø", tol: "h8" }, { v: "front", k: "v", a: [g.end, -g.B / 2], b: [g.end, g.B / 2], side: 1, pre: "Ø", tol: "H7", name: "bore" }, { v: "front", k: "v", a: [g.end, -g.hub / 2], b: [g.end, g.hub / 2], side: 1, pre: "Ø" }, ...(k ? [{ v: "left", k: "h", a: [-k.b / 2, g.B / 2 + k.t2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "JS9" }, { v: "left", k: "v", a: [0, -g.B / 2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "+0,2/0" }] : [])], datums: [{ v: "front", on: "bore", letter: "A" }], tols: [{ v: "front", p: [(g.out[1] + g.inn[1]) / 2, (g.out[0] + g.inn[0]) / 2], rows: [row("↗", geoTol(da, 7), "A")] }, { v: "front", p: [g.end, g.hub / 2 - 1], rows: [row("↗", geoTol(da, 6), "A")] }], rough: [{ v: "front", p: [(x0 + g.end) / 2, -g.B / 2], a: "Ra 1,6", inside: 1 }], cuts: [], thin: [], notes: [...GENERAL, "Dişler ISO 2203'e göre gösterilmedi; diş verileri tablodadır"], table: [["Modül (dış)", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z[i])], ["Eş diş sayısı", String(o.z[1 - i])], ["Bölüm konisi açısı", `${String(+((o.dl[i] * 180) / Math.PI).toFixed(3)).replace(".", ",")}°`], ["Kavrama açısı", "20°"], ["Diş genişliği", String(o.b)], ["Kalite", "ISO 17485 - 7"]] } }); });
    const { q, box, yl, yr, out } = bevelUnit(o, gears), B = o.box; q.asm = asmSpec(q, { views: [{ ...TOP, id: "front", at: undefined, cut: [0, 0, 0], hidden: false, whole: ["pshaft", "wshaft"] }, { ...FRONT, id: "side", at: "below", hidden: false }, ISO], dims: [{ v: "side", k: "v", a: [B.X0, box.bottom], b: [0, 0], side: -1, tol: "±0,2" }, { v: "side", k: "h", a: [0, box.bottom], b: [out, 0], side: -1 }, { v: "front", k: "v", a: [0, yl], b: [0, yr], side: -1 }], table: [["Çevrim oranı", `${o.z[1]}/${o.z[0]}`], ["Modül", String(o.m).replace(".", ",")]], notes: [...boxNotes(220), "Diş boşluğu 0,1 ile 0,15 mm, temas izi diş boyunun ortasında"] }); return q; },
  worm: (v, o) => { const df1 = o.d1 - 2.4 * o.m, px = Math.PI * o.m, tw = o.b2, da2 = o.d2 + 2 * o.m, de = da2 + o.m, hub = roundUp(1.7 * o.bore, 5);
    const worm = (seg, x0, L, tap) => { const w = shaftPart({ key: "worm", name: "Sonsuz vida mili", text: "16MnCr5, sementasyon 58 HRC", seg, bearings: [0, 4], taps: { right: tap } });
      w.spec.notes.push("Vida dişleri ISO 2203'e göre gösterilmedi; diş verileri tablodadır (ZA profili)", "Dişler sertleştirildikten sonra taşlanır, Ra 0,8");
      const threadless = w.build; w.build = (m, ref) => { threadless(m, ref); wormThread(m, { mod: o.m, z1: o.z1, r1: o.d1 / 2, x0, len: L, mid: x0 + L / 2, body: ref("body") }); }; w.spec.thin.push(...[1, -1].map((s) => ({ v: "front", p: [x0, (s * df1) / 2], q: [x0 + L, (s * df1) / 2] }))); w.spec.table = [["Eksenel modül", String(o.m).replace(".", ",")], ["Ağız sayısı", String(o.z1)], ["Bölüm çapı", `Ø${o.d1}`], ["Eksenel hatve", String(+px.toFixed(3)).replace(".", ",")], ["Helis açısı", `${String(+((o.g * 180) / Math.PI).toFixed(3)).replace(".", ",")}° sağ`], ["Kavrama açısı", "20°"], ["Eksen aralığı", String(o.a)], ["Kalite", "DIN 3974 - 7"]]; return w; };
    const rt = o.a - da2 / 2, h = Math.sqrt(Math.max(0, rt * rt - (o.a - de / 2) ** 2)), hw = Math.min(h, tw / 2 - 1), throat = (x) => { const c = x + tw / 2, yb = o.a - Math.sqrt(rt * rt - hw * hw), A = Math.atan2(yb - o.a, -hw), Z = Math.atan2(yb - o.a, hw); return [[x, yb], { p: [c - hw, yb], arc: [[c, o.a], rt, A, Z] }, [c + hw, yb], [x + tw, yb]]; };
    const wheel = discPart({ key: "wheel", name: "Sonsuz vida çarkı", mat: "Pirinç", text: "CuSn12Ni2-C", keyed: true, bore: [{ L: tw + 20, d: o.bore, fit: "H7" }], S: [{ L: 10, d: hub }, { L: tw, d: +(2 * throat(0)[0][1]).toFixed(2), fit: "h9", prof: throat }, { L: 10, d: hub }], table: [["Modül", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z2)], ["Bölüm çapı", `Ø${o.d2}`], ["Boğaz çapı", `Ø${da2}`], ["Boğaz yarıçapı", `R${String(+rt.toFixed(2)).replace(".", ",")}`], ["Eksen aralığı", `${o.a} ±0,03`], ["Kalite", "DIN 3974 - 7"]], notes: ["Dişler ISO 2203'e göre gösterilmedi; diş verileri tablodadır"] });
    const toothless = wheel.build; wheel.build = (m, ref) => { toothless(m, ref); wheelGaps(m, { mod: o.m, z1: o.z1, r1: o.d1 / 2, a: o.a, z2: o.z2, b: tw, c: 10 + tw / 2, out: de / 2, body: ref("body") }); };
    const { q, box, yo, out } = wormUnit(o, { worm, wheel }), B = o.box; q.asm = asmSpec(q, { views: [{ ...SECTION, whole: ["worm", "vokey"] }, { ...LEFT, cut: [0, 0, 0], hidden: false, whole: ["wshaft"] }, ISO], dims: [{ v: "front", k: "v", a: [-B.X, 0], b: [0, o.a], side: -1, tol: "±0,03" }, { v: "front", k: "v", a: [-B.X, box.bottom], b: [-B.X, 0], side: -1, tol: "±0,2" }, { v: "front", k: "h", a: [0, box.bottom], b: [out, 0], side: -1 }, { v: "left", k: "h", a: [-yo, o.a], b: [yo, o.a], side: 1 }], table: [["Çevrim oranı", `${o.z2}/${o.z1}`], ["Eksenel modül", String(o.m).replace(".", ",")], ["Eksen aralığı", `${o.a} ±0,03`]], notes: [...boxNotes(460), "Çark, temas izi ortada olacak şekilde ayar pullarıyla yerleştirilir"] }); return q; },
};
// ---------- the vice ----------
function vise(v, o) {
  const q = set("Mengene"), { t, m, Ds, Dg, dh, arm, hk, aw, ah, wj, op, code } = o, hb = 35, hc = Dg / 2 + 5, jw = 45, tp = 12, ph = 40, Hj = Math.max(hc + Ds / 2 + 10, ph + 60), jm = 55, sl = 40, kw = 90, kt = 12, tip = Math.max(8, Math.floor(t.d3) - 1), tl = 30;
  const xm = jw + 2 * tp + op, back = xm + jm + 15, xn = back + 20, Lb = xn + m, mats = { body: [o.matG, o.nameG], nut: [o.matN, o.nameN], screw: [o.matV, o.nameV] }, XZ = (d) => ({ std: "XZ", d }), YZ = (d) => ({ std: "YZ", d }), XY = (d) => ({ std: "XY", d }), rect = (a) => outline(corners(box4(...a)));
  const thread = op + m + 20, W = wj, foot = W / 2 + 30, spec = (s) => ({ datums: [], tols: [], rough: [], cuts: [], thin: [], ...s, notes: [...GENERAL, ...(s.notes || [])] });
  // 1 body: bed with the fixed jaw, the boss for the nut and the slot that guides the moving jaw
  q.add({ key: "body", name: "Gövde", mat: mats.body[0], text: mats.body[1],
    build: (p) => {
      const b = p.add("body", "extrude", "Gövde", { sketch: p.sketch("sk", "Gövde taslağı", XZ(0), outline(corners([[0, -hb], [Lb, -hb], [Lb, 0], [jw, 0], [jw, Hj - ph], [jw, Hj], [0, Hj]]))), op: "new", end: "sym", h: W });
      p.add("feet", "extrude", "Bağlama kulakları", { sketch: p.sketch("fsk", "Kulak taslağı", XZ(0), rect([Lb * 0.3, -hb, Lb * 0.7, -hb + 18])), op: "add", end: "sym", h: 2 * foot, target: b });
      p.add("boss", "extrude", "Somun göbeği", { sketch: p.sketch("bsk", "Göbek taslağı", YZ(xn), [circle("c", [0, hc], Dg / 2)]), op: "add", h: m, target: b });
      p.add("rib", "extrude", "Göbek ayağı", { sketch: p.sketch("rsk", "Göbek ayağı taslağı", YZ(xn), rect([-Dg * 0.4, -1, Dg * 0.4, hc - Ds / 2 - 4])), op: "add", h: m, target: b });
      p.add("bore", "extrude", "Somun deliği", { sketch: p.sketch("osk", "Somun deliği taslağı", YZ(xn), [circle("c", [0, hc], Ds / 2)]), op: "cut", h: m, flip: 1, target: b });
      p.add("slot", "extrude", "Kızak kanalı", { sketch: p.sketch("ssk", "Kızak kanalı taslağı", YZ(jw), rect([-sl / 2, -hb, sl / 2, 0])), op: "cut", h: back - jw, flip: 1, target: b });
      p.add("under", "extrude", "Lama boşluğu", { sketch: p.sketch("usk", "Lama boşluğu taslağı", YZ(jw), rect([-kw / 2 - 1, -hb, kw / 2 + 1, -hb + kt + 1])), op: "cut", h: back - jw, flip: 1, target: b });
      p.add("feeth", "extrude", "Bağlama delikleri", { sketch: p.sketch("hsk", "Bağlama delikleri taslağı", XY(-hb), [-1, 1].map((i) => circle(`c${i + 1}`, [Lb / 2, i * (foot - 14)], 7))), op: "cut", h: hb, flip: 1, target: b });
      tapHole(p, "taps", YZ(jw), [-1, 1].map((i) => [i * W * 0.3, Hj - ph / 2]), 8, b, { depth: 18 });
    },
    spec: spec({ views: [SECTION, LEFT, { ...TOP, hidden: false }], dims: [
      { v: "front", k: "h", a: [0, -hb], b: [Lb, -hb], side: -1 }, { v: "front", k: "h", a: [0, Hj], b: [jw, Hj], side: 1 }, { v: "front", k: "h", a: [xn, -hb], b: [xn + m, -hb], side: -1, tol: "±0,1" }, { v: "front", k: "v", a: [0, -hb], b: [0, Hj], side: -1 }, { v: "front", k: "v", a: [0, -hb], b: [jw, 0], side: -1 }, { v: "front", k: "v", a: [Lb, 0], b: [Lb, hc], side: 1, tol: "±0,05" }, { v: "front", k: "v", a: [Lb, hc - Ds / 2], b: [Lb, hc + Ds / 2], side: 1, pre: "Ø", tol: "H6", name: "bore" }, { v: "front", k: "v", a: [Lb, hc - Dg / 2], b: [Lb, hc + Dg / 2], side: 1, pre: "Ø" },
      { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }, { v: "left", k: "h", a: [-foot, -hb], b: [foot, -hb], side: -1 }, { v: "left", k: "h", a: [-foot + 14, -hb], b: [foot - 14, -hb], side: -1 }, { v: "left", k: "h", a: [-W * 0.3, Hj - ph / 2], b: [W * 0.3, Hj - ph / 2], side: 1 }, { v: "left", k: "v", a: [foot, -hb], b: [foot, -hb + 18], side: 1 }, { v: "left", k: "v", a: [-W * 0.3, Hj - ph / 2], b: [-W / 2, Hj], side: -1 },
      { v: "top", k: "v", a: [back, -sl / 2], b: [back, sl / 2], side: 1, tol: "H7", name: "slot" }, { v: "top", k: "h", a: [jw, -sl / 2], b: [back, -sl / 2], side: -1 }, { v: "top", k: "dia", c: [Lb / 2, foot - 14], r: 7, ang: 50, pre: "2×" }],
    datums: [{ v: "front", p: [jw + op / 2, 0], dir: [0, 1], letter: "A" }, { v: "top", on: "slot", letter: "B" }],
    tols: [{ v: "front", p: [Lb, hc - Ds / 2 + 1], on: "bore", rows: [row("∥", `Ø0,04`, "A"), row("⌖", "Ø0,06", "A", "B")] }, { v: "front", p: [jw, Hj * 0.6], dir: [1, 0], rows: [row("⊥", "0,03", "A")] }, { v: "front", p: [jw + op * 0.85, 0], dir: [0, 1], rows: [row("⏥", "0,03")] }],
    rough: [{ v: "front", p: [jw + op * 0.2, 0], dir: [0, 1], a: "Ra 1,6" }, { v: "front", p: [xn + m * 0.4, hc - Ds / 2], a: "Ra 1,6", inside: 1 }], words: [{ v: "left", p: [W * 0.3, Hj - ph / 2], text: "2×M8-6H, derinlik 18" }], notes: [`Lama boşluğu ${kw + 2}×${kt + 1}`] }) }, place([0, 0, 0]));
  // 2 nut, pressed in
  q.add(discPart({ key: "nut", name: `Somun ${t.name}`, mat: mats.nut[0], text: mats.nut[1], bore: [{ L: m, d: t.d - t.P }], S: [{ L: m, d: Ds, fit: code }], faces: false, notes: [`İç diş: ${t.name}-7H`, "Dış çap kenarı 2×15° giriş pahlı"], dims: [] }), place([xn, 0, hc]));
  const nut = q.parts.at(-1); nut.spec.datums.push({ v: "front", on: "d0", letter: "A" }); nut.spec.tols = [{ v: "front", p: [m * 0.3, -t.d / 2 + t.P / 2], inside: 1, rows: [row("◎", "Ø0,05", "A")] }, { v: "front", p: [m * 0.6, Ds / 2], rows: [row("⌭", "0,008")] }]; nut.spec.rough.push({ v: "front", p: [m * 0.2, Ds / 2], a: "Ra 0,8" }); nut.spec.thin.push(...[1, -1].map((i) => ({ v: "front", p: [0, (i * t.d) / 2], q: [m, (i * t.d) / 2] }))); nut.spec.dims = nut.spec.dims.map((x) => (x.name === "bore" ? { ...x, text: t.name + "-7H", pre: "" } : x));
  // 3 screw
  const free = xn + m + hk + 15 - (xm + jm), Ls = Math.max(thread, free - 12), seg = [seat(tip, tl, { fit: "f8" }), seat(t.d, Ls, { thread: 1, d3: t.d3 })];
  const screw = shaftPart({ key: "screw", name: `Vida ${t.name}`, mat: mats.screw[0], text: mats.screw[1], seg, bearings: [0, 0] });
  screw.spec.dims = screw.spec.dims.map((x) => (x.name === "d1" ? { ...x, pre: "", text: `${t.name}-7e` } : x)); screw.spec.tols = [{ v: "front", p: [tl + Ls * 0.4, t.d / 2], dir: [0, 1], rows: [row("↗", "0,05", "A")] }, { v: "front", p: [tl, (tip + t.d) / 4], dir: [-1, 0], rows: [row("⊥", "0,02", "A")] }]; screw.spec.notes.push("Dayanma yüzü Ra 1,6", `Diş dibi çapı Ø${String(t.d3).replace(".", ",")}`);
  // the set screw of the jaw runs in a groove of the smooth end and pulls the jaw back
  const deep = Math.min(3, +(tip * 0.15).toFixed(1)), round = screw.build; screw.build = (p, ref) => { round(p, ref); p.add("groove", "revolve", "Tespit kanalı", { sketch: p.sketch("groovesk", "Tespit kanalı kesiti", XY(0), [...outline(corners(box4(tl / 2 - 4.5, tip / 2 - deep, tl / 2 + 4.5, tip / 2 + 1))), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [0, 0], p2: [tl, 0] }]), angle: 360, op: "cut", target: ref("body") }); };
  screw.spec.dims.push({ v: "front", k: "h", a: [tl / 2 - 4.5, tip / 2 - deep], b: [tl / 2 + 4.5, tip / 2 - deep], side: 1 }, { v: "front", k: "v", a: [tl / 2, -tip / 2 + deep], b: [tl / 2, tip / 2 - deep], side: 0, pre: "Ø" });
  q.add(screw, place([xm + jm - tl, 0, hc]));
  // 4 head and 5 handle, both welded
  const xh = xm + jm + Ls - hk;
  q.add({ key: "head", name: "Vida başı", mat: "Çelik", text: "S235", build: (p) => { const b = p.add("body", "extrude", "Vida başı", { sketch: p.sketch("sk", "Baş taslağı", YZ(0), [...rect([-hk / 2, -hk / 2, hk / 2, hk / 2]), circle("c", [0, 0], t.d / 2 + 0.1)]), op: "new", h: hk }); p.add("eye", "extrude", "Kol yuvası", { sketch: p.sketch("esk", "Kol yuvası taslağı", XZ(hk / 2), [circle("c", [hk / 2, 0], dh / 2 + 0.1)]), op: "cut", h: 8, target: b }); },
    spec: spec({ views: [{ ...LEFT, id: "front", at: undefined, hidden: false }, { ...FRONT, id: "side", at: "right", cut: [0, 0, 0], hidden: false }], dims: [{ v: "front", k: "h", a: [-hk / 2, -hk / 2], b: [hk / 2, -hk / 2], side: -1 }, { v: "front", k: "v", a: [-hk / 2, -hk / 2], b: [-hk / 2, hk / 2], side: -1 }, { v: "side", k: "h", a: [0, -hk / 2], b: [hk, -hk / 2], side: -1 }, { v: "side", k: "v", a: [hk, -t.d / 2 - 0.1], b: [hk, t.d / 2 + 0.1], side: 1, pre: "Ø", tol: "H8", name: "bore" }], datums: [{ v: "side", on: "bore", letter: "A" }], tols: [{ v: "side", p: [hk * 0.7, hk / 2], rows: [row("∥", "0,1", "A")] }], notes: [`Kol yuvası Ø${dh} H8, derinlik 8, yan yüzün ortasında`] }) }, place([xh, 0, hc]));
  q.add({ ...cylPart("handle", "Kol", dh, arm + 8, { mat: "Çelik", text: "S235" }), spec: spec({ views: [{ ...FRONT, hidden: false }], dims: [{ v: "front", k: "h", a: [0, -dh / 2], b: [arm + 8, -dh / 2], side: -1 }, { v: "front", k: "v", a: [arm + 8, -dh / 2], b: [arm + 8, dh / 2], side: 1, pre: "Ø", tol: "h9" }], tols: [{ v: "front", p: [arm * 0.4, dh / 2], rows: [row("⏤", "0,2")] }], rough: [{ v: "front", p: [arm * 0.7, dh / 2], a: "Ra 3,2" }] }) }, place([xh + hk / 2, -hk / 2 + 8, hc], [0, -1, 0], [1, 0, 0]));
  // 6 moving jaw with its tongue
  q.add({ key: "jaw", name: "Hareketli çene", mat: mats.body[0], text: mats.body[1],
    build: (p) => {
      const b = p.add("body", "extrude", "Hareketli çene", { sketch: p.sketch("sk", "Çene taslağı", XZ(0), rect([0, 0, jm, Hj])), op: "new", end: "sym", h: W });
      p.add("tongue", "extrude", "Kızak dili", { sketch: p.sketch("tsk", "Kızak dili taslağı", XZ(0), rect([0, -hb + kt + 1.2, jm, 1])), op: "add", end: "sym", h: sl, target: b });
      p.add("bore", "extrude", "Vida ucu deliği", { sketch: p.sketch("bsk", "Vida ucu deliği taslağı", YZ(jm), [circle("c", [0, hc], tip / 2)]), op: "cut", h: tl + 1, target: b });
      p.add("lock", "extrude", "Tespit vidası deliği", { sketch: p.sketch("lsk", "Tespit vidası deliği taslağı", XY(Hj), [circle("c", [jm - tl / 2, 0], 4.5)]), op: "cut", h: Hj - hc - tip / 2 - 20, target: b }); tapHole(p, "lockt", XY(hc + tip / 2 + 20), [[jm - tl / 2, 0]], 8, b, { depth: 20 });
      tapHole(p, "keep", XY(-hb + kt + 1.2), [[jm * 0.25, 0], [jm * 0.75, 0]], 8, b, { depth: 18, flip: true });
      tapHole(p, "taps", YZ(0), [-1, 1].map((i) => [i * W * 0.3, Hj - ph / 2]), 8, b, { depth: 18, flip: true });
    },
    spec: spec({ views: [SECTION, LEFT], dims: [{ v: "front", k: "h", a: [0, -hb + kt + 1.2], b: [jm, -hb + kt + 1.2], side: -1 }, { v: "front", k: "v", a: [0, 0], b: [0, Hj], side: -1 }, { v: "front", k: "v", a: [jm, 0], b: [jm, hc], side: 1, tol: "±0,05" }, { v: "front", k: "v", a: [jm, hc - tip / 2], b: [jm, hc + tip / 2], side: 1, pre: "Ø", tol: "H8", name: "bore" }, { v: "front", k: "h", a: [jm - tl / 2, Hj], b: [jm, Hj], side: 1 }, { v: "front", k: "h", a: [jm - tl - 1, hc - tip / 2], b: [jm, hc - tip / 2], side: 1 }, { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }, { v: "left", k: "h", a: [-W * 0.3, Hj - ph / 2], b: [W * 0.3, Hj - ph / 2], side: 1 }, { v: "left", k: "v", a: [-W * 0.3, Hj - ph / 2], b: [-W / 2, Hj], side: -1 }, { v: "left", k: "h", a: [-sl / 2, -hb + kt + 1.2], b: [sl / 2, -hb + kt + 1.2], side: -1, tol: "g6", name: "tongue" }, { v: "left", k: "v", a: [sl / 2, -hb + kt + 1.2], b: [W / 2, 0], side: 1, tol: "-0,1/-0,2" }],
      datums: [{ v: "left", p: [-W * 0.42, 0], dir: [0, -1], letter: "A" }, { v: "left", on: "tongue", letter: "B" }], tols: [{ v: "front", p: [0, Hj * 0.6], dir: [-1, 0], rows: [row("⊥", "0,03", "A")] }, { v: "front", p: [jm, hc], on: "bore", rows: [row("∥", "Ø0,04", "A")] }], rough: [{ v: "left", p: [W * 0.32, 0], dir: [0, -1], a: "Ra 1,6" }], words: [{ v: "left", p: [W * 0.3, Hj - ph / 2], text: "2×M8-6H, derinlik 18" }, { v: "front", p: [jm - tl / 2, hc + tip / 2 + 10], text: "M8-6H, boy 20, üstü Ø9" }, { v: "front", p: [jm * 0.25, -hb + kt + 1.2], text: "2×M8-6H, derinlik 18" }] }) }, place([xm, 0, 0]));
  // 7 jaw plates, 8 keeper, 9 screws
  q.add(platePart({ key: "plate", name: "Çene plakası", mat: "C45 çelik", text: "C45, 50 HRC", t: tp, tolT: "±0,05", P: box4(-W / 2, -ph / 2, W / 2, ph / 2), holes: [-1, 1].map((i) => ({ x: i * W * 0.3, y: 0, d: 9, sink: 18, text: "Ø9, havşa Ø18×90°" })), notes: ["Sıkma yüzü tırtıllı"] }), onto([jw, 0, Hj - ph / 2]), place([xm, 0, Hj - ph / 2], [0, -1, 0], [0, 0, 1], [-1, 0, 0]));
  q.add(platePart({ key: "keeper", name: "Kızak laması", t: kt, P: box4(-jm / 2, -kw / 2, jm / 2, kw / 2), holes: [-1, 1].map((i) => ({ x: (i * jm) / 4, y: 0, d: 9, sink: 18, text: "Ø9, havşa Ø18×90°" })) }), place([xm + jm / 2, 0, -hb + 1 + kt], [1, 0, 0], [0, -1, 0], [0, 0, -1]));
  q.add(into("m8", 8, tp, 17, { head: "sunk" }), ...[-1, 1].flatMap((i) => [place([jw + tp, i * W * 0.3, Hj - ph / 2], [-1, 0, 0], [0, -1, 0]), place([xm - tp, i * W * 0.3, Hj - ph / 2])]), ...[0.25, 0.75].map((i) => place([xm + jm * i, 0, -hb + 1], [0, 0, 1], [0, 1, 0], [-1, 0, 0])));
  q.add({ ...setScrew("lock", 8, 16), name: "Pim uçlu tespit vidası M8×16", std: "ISO 4028" }, place([xm + jm - tl / 2, 0, hc + tip / 2 - deep + 16.3], [0, 0, -1], [0, 1, 0], [1, 0, 0]));
  q.asm = asmSpec(q, { whole: ["screw", "handle", "m8", "lock"], dims: [{ v: "front", k: "h", a: [jw + tp, Hj], b: [xm - tp, Hj], side: 1 }, { v: "front", k: "h", a: [0, -hb], b: [xh + hk, -hb], side: -1 }, { v: "front", k: "v", a: [0, -hb], b: [0, Hj], side: -1 }, { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }], fits: [{ v: "front", a: [xn + m * 0.75, hc - Ds / 2], b: [xn + m * 0.75, hc + Ds / 2], text: `Ø${Ds} H6/${code}` }],
    notes: [`Vida ile baş çepeçevre köşe kaynak a${aw}`, `Kol ile baş çepeçevre köşe kaynak a${ah}`, `Somun gövdeye ${code} sıkı geçme ile basılır`], table: [["Sıkıştırma kuvveti", `${o.F} N`], ["Çene genişliği", `${W} mm`], ["Çene açıklığı", `${op} mm`]] });
  q.asm.welds = [{ v: "front", p: [xh, hc + t.d / 2], size: `a${aw}`, around: 1 }, { v: "front", p: [xh + hk / 2, hc + dh / 2], size: `a${ah}`, around: 1 }];
  return q;
}

const MAKE = { ...DRIVE, ...HUBS, fixture: (v, o) => fixture({ ...o, mat: v.mat || "Çelik" }), trim: (v, o) => trim(o), finecut: (v, o) => fineCut(o), rimcut: (v, o) => rimCut(o), pierce: (v, o) => pierce(o), porthole: (v, o) => porthole(o), gravity: (v, o) => gravity(o), lowpress: (v, o) => gravity(o), diecut: (v, o) => dieCut(o), diebend: (v, o) => dieBend(o), diecomp: (v, o) => dieComp(o), diehem: (v, o) => dieHem(o), diecurl: (v, o) => dieCurl(o), diedraw: (v, o) => dieDraw(o), dieprog: (v, o) => dieProg(o), mould: (v, o) => mould(o), thermoset: (v, o) => mould(o), diecast: (v, o) => mould(o), blow: (v, o) => blow(o), forge: (v, o) => forge(o), thermoform: (v, o) => thermoform(o), extrusion: (v, o) => extrusion(o), powder: (v, o) => powder(o), vise, ...HOISTS };
export const isProject = (kind) => kind in MAKE;
export function projectOf(kind, v, r) { const q = MAKE[kind]?.(v, r.out); return q || null; }
