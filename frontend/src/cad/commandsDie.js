// "Kalıp Araçları > Sac Metal": reads the sheet part of the open model, or closed lines picked in the 2D drawing, and opens the
// calculation of its cutting, compound, bending, hemming, curling or drawing die with it. The die itself is made like the projects (commandsProj.js) from
// diemodel.js, diecompmodel.js, diebendmodel.js, diehemmodel.js, diecurlmodel.js, diedrawmodel.js and dieprogmodel.js.
import axios from "axios";
import { register } from "./engine";
import { getState, log } from "./store";
import { API } from "./io";
import { loopsOf, sheetOf } from "./dieshape";
import { isCurl, isHem, waysOf } from "./diebend";
import { listOf, openCalc } from "./commandsMach";
import { pick } from "./commandsSketch";
import { madeOf } from "./machproj";
import { material } from "./materials";
import { payload, sketchData } from "./solid";
import { pack } from "./spaces";
import { waysHere } from "./dieprog";

const doc = () => getState().doc, CUT = "diecut", BEND = "diebend", COMP = "diecomp", HEM = "diehem", CURL = "diecurl", DRAW = "diedraw", PROG = "dieprog", BENT = [BEND, HEM, CURL, DRAW, PROG]; // BENT: dies whose part only a solid can tell
const opened = (kind, id, v, extra) => {
  if (kind === DRAW) { openCalc(kind, id, { v: { ...v, stage: "1" } }); return log(`${v.part.name}: iç çap ${v.d}, iç derinlik ${v.h}, sac ${v.S} mm${v.dfl ? `, flanş çapı ${v.dfl}` : ""} okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result"); }
  if (kind === BEND && !v.part.folds?.length) return log(`${v.part.name}: parçada büküm yok, bükme kalıbı yapılamaz. Düz parça için KESMEKALIBI komutunu kullanın`, "err");
  if (kind === COMP && v.part.loops.length < 2) return log(`${v.part.name}: parçada delik yok, kombine kalıp gerekmez. KESMEKALIBI komutunu kullanın`, "err");
  if (kind === HEM && !v.part.folds?.some(isHem)) return log(`${v.part.name}: parçada üst üste katlanan (180°) kenar yok. Kenar, Sac Levha sekmesindeki Kıvırma ile katlanır`, "err");
  if (kind === CURL && !v.part.folds?.some((f, i) => isCurl(v.part, i, v.S))) return log(`${v.part.name}: parçada yuvarlatılmış kenar yok. Kenar, Sac Levha sekmesindeki Kıvırma ile, türü Yuvarlak seçilerek yapılır`, "err");
  if (kind === PROG && !waysHere(v.part, v.S).length) return log(`${v.part.name}: tek 90° büküm ya da karşılıklı iki 90° büküm bulunamadı. ${v.part.folds?.length ? "BUKMEKALIBI" : "KESMEKALIBI"} komutunu kullanın`, "err");
  openCalc(kind, id, { v: [HEM, CURL, PROG].includes(kind) ? { ...v, way: "auto" } : kind === BEND ? { ...v, way: (extra?.one && waysOf(v.part, v.S).find((w) => w.kind === "L")?.id) || "auto" } : { ...v, ...extra } }); log(`${v.part.name}: ${v.part.loops.length - 1} delik${v.part.bends ? `, ${v.part.bends} büküm (açınımı alındı)` : ""} okundu`, "result");
  return undefined;
};
// What the body is called and made of
const naming = (d, body) => { const name = body && d.mats?.[body.src], m = name && material(d, name); return { name: (d.features.some((f) => f.type === "component") && body?.name) || d.name || "Parça", mat: m?.su > 0 ? { mat: name } : {} }; };
// The sizes of a round cup
export async function readCup(body) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/cup`, { features: payload(d), params: { body: body.id } }), { name, mat } = naming(d, body);
  return { part: { name, cup: true, holes: q.holes }, d: q.d, h: q.h, S: q.S, r: q.r, dfl: q.dfl, ...(q.dfl ? { rf: q.rf } : {}), ...mat };
}
// The values that a part of the model brings along
export async function readPart(where, body, k = 0.44) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/flat`, { features: payload(d), params: { ...where, k, sheet: 1 } }), { name, mat } = naming(d, body);
  return { part: { name, bends: q.bends.filter((b) => !b.cross).length, ...sheetOf(q.curves, q.bends.filter((b) => !b.cross)) }, S: +q.t.toFixed(3), ...mat };
}
export function readLines(d, ids) {
  const own = new Set(ids), { curves } = sketchData(d.entities.filter((e) => own.has(e.id)));
  return { part: { name: d.name || "Parça", bends: 0, loops: loopsOf(curves) } };
}
function* read(kind, id, extra) {
  const s = getState();
  if (!BENT.includes(kind) && s.mode === "2d" && s.selection.length) { try { return opened(kind, id, readLines(s.doc, s.selection), extra); } catch (e) { return log(e.message, "err"); } }
  const B = s.bodies.filter((b) => b.solid);
  if (!B.length) { openCalc(kind, id, extra && !extra.one && { v: extra }); return log(`Açık çizimde katı parça yok; örnek parçayla açıldı. Kendi parçanız için parçayı açıp komutu yeniden verin${!BENT.includes(kind) ? " ya da 2B çizimde kapalı çizgileri seçin" : ""}`, "warn"); }
  let body = B.find((b) => b.id === s.selectedBody) || (B.length === 1 && B[0]), where = body && { body: body.id };
  if (!body) {
    const q = yield* pick(kind === DRAW ? "Kalıbı yapılacak kabın bir yüzünü seçin" : "Kalıbı yapılacak sac parçanın geniş düz yüzünü seçin", ["face"]);
    if (!q) return undefined;
    where = { face: q.ref }; body = B.find((b) => b.id === q.body) || B.find((b) => b.faces.some((f) => f.f === q.ref.f));
  }
  (kind === DRAW ? readCup(body) : readPart(where, body)).then((v) => opened(kind, id, v, extra)).catch((e) => log(`Parça okunamadı: ${e.response?.data?.detail || e.message}`, "err"));
  return undefined;
}
const start = (kind, extra) => function* () {
  const own = listOf().filter((e) => e.kind === kind && madeOf(pack(doc()), e)).at(-1);
  if (own) return openCalc(kind, own.id); // the drawing holds a die already
  return yield* read(kind, null, extra);
};
register("DIECUT", start(CUT), { alias: ["KESMEKALIBI", "SACKALIBI"] });
register("DIESIDE", start(CUT, { stopby: "side" }), { alias: ["YANCAKILIKALIP"] });
register("DIEBEND", start(BEND), { alias: ["BUKMEKALIBI"] });
register("DIECOMP", start(COMP), { alias: ["KOMBINEKALIP"] });
register("DIEBENDL", start(BEND, { one: true }), { alias: ["LBUKMEKALIBI"] });
register("DIEHEM", start(HEM), { alias: ["KIVIRMAKALIBI"] });
register("DIECURL", start(CURL), { alias: ["YUVARLAMAKALIBI"] });
register("DIEDRAW", start(DRAW), { alias: ["CEKMEKALIBI"] });
register("DIEPROG", start(PROG), { alias: ["BUKMELIADIMLIKALIP"] });
let into = null;
export const readInto = (kind, id) => { into = [kind, id || null]; };
register("DIEREAD", function* () { const [kind, id] = into || [CUT, null]; into = null; yield* read(kind, id); }, { alias: ["KALIPPARCASI"] });
const values = (kind) => () => openCalc(kind, listOf().filter((e) => e.kind === kind).at(-1)?.id);
register("DIEOPEN", values(CUT), { alias: ["KESMEKALIBIHESABI"] });
register("DIECOMPOPEN", values(COMP), { alias: ["KOMBINEKALIPHESABI"] });
register("DIEHEMOPEN", values(HEM), { alias: ["KIVIRMAKALIBIHESABI"] });
register("DIECURLOPEN", values(CURL), { alias: ["YUVARLAMAKALIBIHESABI"] });
register("DIEDRAWOPEN", values(DRAW), { alias: ["CEKMEKALIBIHESABI"] });
register("DIEPROGOPEN", values(PROG), { alias: ["BUKMELIADIMLIKALIPHESABI"] });
register("DIEBENDOPEN", values(BEND), { alias: ["BUKMEKALIBIHESABI"] });
