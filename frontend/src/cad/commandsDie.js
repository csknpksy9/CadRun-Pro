// "Kalıp Araçları > Sac Metal": reads the sheet part of the open model, or closed lines picked in the 2D drawing, and opens the
// calculation of its cutting die with it. The die itself is made like the projects (commandsProj.js) from diemodel.js.
import axios from "axios";
import { register } from "./engine";
import { getState, log } from "./store";
import { API } from "./io";
import { loopsOf } from "./dieshape";
import { listOf, openCalc } from "./commandsMach";
import { pick } from "./commandsSketch";
import { madeOf } from "./machproj";
import { material } from "./materials";
import { payload, sketchData } from "./solid";
import { pack } from "./spaces";

const doc = () => getState().doc, KIND = "diecut";
const opened = (id, v) => { openCalc(KIND, id, { v }); log(`${v.part.name}: ${v.part.loops.length - 1} delik${v.part.bends ? `, ${v.part.bends} büküm (açınımı alındı)` : ""} okundu`, "result"); };
// The values that a part of the model brings along
export async function readPart(where, body, k = 0.44) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/flat`, { features: payload(d), params: { ...where, k, sheet: 1 } }), name = body && d.mats?.[body.src], m = name && material(d, name);
  return { part: { name: (d.features.some((f) => f.type === "component") && body?.name) || d.name || "Parça", bends: q.bends.filter((b) => !b.cross).length, loops: loopsOf(q.curves) }, S: +q.t.toFixed(3), ...(m?.su > 0 ? { mat: name } : {}) };
}
export function readLines(d, ids) {
  const own = new Set(ids), { curves } = sketchData(d.entities.filter((e) => own.has(e.id)));
  return { part: { name: d.name || "Parça", bends: 0, loops: loopsOf(curves) } };
}
function* read(id) {
  const s = getState();
  if (s.mode === "2d" && s.selection.length) { try { return opened(id, readLines(s.doc, s.selection)); } catch (e) { return log(e.message, "err"); } }
  const B = s.bodies.filter((b) => b.solid);
  if (!B.length) { openCalc(KIND, id); return log("Açık çizimde katı parça yok; örnek parçayla açıldı. Kendi parçanız için parçayı açıp komutu yeniden verin ya da 2B çizimde kapalı çizgileri seçin", "warn"); }
  let body = B.find((b) => b.id === s.selectedBody) || (B.length === 1 && B[0]), where = body && { body: body.id };
  if (!body) {
    const q = yield* pick("Kalıbı yapılacak sac parçanın geniş düz yüzünü seçin", ["face"]);
    if (!q) return undefined;
    where = { face: q.ref }; body = B.find((b) => b.id === q.body) || B.find((b) => b.faces.some((f) => f.f === q.ref.f));
  }
  readPart(where, body).then((v) => opened(id, v)).catch((e) => log(`Parça okunamadı: ${e.response?.data?.detail || e.message}`, "err"));
  return undefined;
}
register("DIECUT", function* () {
  const own = listOf().filter((e) => e.kind === KIND && madeOf(pack(doc()), e)).at(-1);
  if (own) return openCalc(KIND, own.id); // the drawing holds a die already
  return yield* read(null);
}, { alias: ["KESMEKALIBI", "SACKALIBI"] });
let into = null;
export const readInto = (id) => { into = id || null; };
register("DIEREAD", function* () { const id = into; into = null; yield* read(id); }, { alias: ["KALIPPARCASI"] });
register("DIEOPEN", () => openCalc(KIND, listOf().filter((e) => e.kind === KIND).at(-1)?.id), { alias: ["KESMEKALIBIHESABI"] });
