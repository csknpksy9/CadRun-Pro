// Cutting the picture open to look inside; the model itself is not changed. Sections with a name are kept in doc.sections.
import { register } from "./engine";
import { commit, getState, log, setState } from "./store";
import { pick } from "./commandsSketch";
import { uid } from "./geom";
import { placeSection } from "./commandsView";
import { STD_FRAMES, toFrame } from "./solid";
import { KINDS, POINTS, fitted, forDrawing, holding, kindOf, leaned, lineThrough, midOf, reachOf } from "./section3d";

const now = () => getState().section, bodies = () => getState().bodies;
export const changeSection = (x) => setState((s) => ({ section: s.section && fitted({ ...s.section, ...x }, s.bodies) }));
export const startSection = (F, kind = "full", more = {}) => setState((s) => ({ section: fitted({ kind, base: F, F, d: 0, flip: false, ...more }, s.bodies), pick3d: [] }));
export const setKind = (kind) => changeSection({ kind, line: null });
// A plane of its own through the middle, or the one there is leaned
export const setPlane = (F) => changeSection({ base: F, F, tilt: 0, turn: 0, d: 0, line: null, c: null });
export const lean = (x) => { const q = { ...now(), ...x }; changeSection({ tilt: q.tilt || 0, turn: q.turn || 0, F: leaned(q.base || q.F, q.tilt, q.turn) }); };
export const nextName = (list = []) => { for (let i = 0; ; i++) { const n = `Kesit ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ""}`; if (!list.some((q) => q.name === n)) return n; } };

function* askPlane() {
  if (!bodies().length) { log("Kesilecek gövde yok", "err"); return null; }
  const r = yield { kind: "pick", msg: "Kesit düzlemini veya düz yüzü seçin <ortadan, Ön Düzleme paralel>", accept: ["plane"], options: [{ key: "Y", label: "Ortadan, Ön Düzleme paralel" }] };
  if (r.type === "enter" || (r.type === "keyword" && r.key === "Y")) return { ...STD_FRAMES.XZ, o: midOf(bodies()) };
  const q = r.type === "pick" && r.picks[0];
  return q ? q.frame || STD_FRAMES[q.ref.std] || getState().frames[q.ref.plane] : null;
}
// A place to go through: on the axis of what is round, else where it was clicked
const placeOf = (q) => {
  if (!q.ax || !q.p || !(q.round || q.shape === "circle")) return { p: q.p };
  const t = q.p.reduce((s, v, i) => s + (v - q.ax.o[i]) * q.ax.n[i], 0);
  return { p: q.ax.o.map((v, i) => v + q.ax.n[i] * t), axis: q.ax.n };
};
const ASK = {
  step: "Kesitin geçeceği delikleri sırayla tıklayın, sonra Enter",
  aligned: "Önce ortadaki deliği veya mili, sonra açılı duran deliği tıklayın",
  local: "Açılacak yerin ortasını tıklayın",
};
export function* passThrough() {
  const q = now(), many = POINTS.has(q.kind), msg = ASK[q.kind] || "Kesitin ortasından geçeceği deliği, mili veya köşeyi tıklayın";
  setState({ section: null }); // the whole model is needed to point at its holes
  let L;
  try { L = yield* pick(msg, ["round", "corner", "edge", ...(q.kind === "local" ? ["face"] : [])], { fresh: true, multi: many }); } finally { setState({ section: q, pick3d: [] }); }
  if (!L) return;
  const P = (many ? L : [L]).map(placeOf).filter((x) => x.p);
  if (many && P.length < 2) return log("En az iki yer gerekir", "err");
  const axis = P.find((x) => x.axis)?.axis, h = holding(q.F, axis), turned = h.F !== q.F, F = h.F, base = turned ? { base: F, tilt: 0, turn: 0 } : {}, A = P.map((x) => toFrame(F, x.p)), R = reachOf(bodies(), F);
  if (many) {
    const spread = (k) => Math.max(...A.map((p) => p[k])) - Math.min(...A.map((p) => p[k])), along = h.along || (spread(0) >= spread(1) ? "x" : "y"), k = along === "x" ? 0 : 1, d = A[0][2];
    if (q.kind === "aligned" && Math.hypot(A[1][k] - A[0][k], A[1][2] - d) < 1e-6) return log("En az iki yer gerekir", "err"); // both rims of one hole
    changeSection({ ...base, F, along, d, line: lineThrough(q.kind, A.map((p) => [p[0], p[1], p[2] - d]), R, k), c: [A[0][0], A[0][1]] });
    if (q.kind === "step" && now().line.length < 4) { changeSection({ kind: "full" }); log("Seçilen yerler aynı düzlemde: tam kesit yeterli", "result"); }
  } else changeSection({ ...base, F, c: [A[0][0], A[0][1]], ...(P[0].axis || (q.kind !== "local" && R[2][0] < A[0][2] && A[0][2] < R[2][1]) ? { d: A[0][2] } : {}), ...(h.along ? { along: h.along } : {}) });
}

register("SECTION3D", function* () {
  if (now()) return setState({ section: null });
  const F = yield* askPlane();
  if (F) startSection(F);
}, { alias: ["KESIT3B"], mode: "3d" });
const ALIAS = { full: "TAMKESIT3B", half: "YARIMKESIT3B", corner: "KOSEKESIT3B", step: "KADEMELIKESIT3B", aligned: "DONDURULMUSKESIT3B", local: "KISMIKESIT3B", slice: "PROFILKESIT3B" };
for (const { k, c } of KINDS) register(c, function* () {
  if (now()) setKind(k);
  else { const F = yield* askPlane(); if (!F) return; startSection(F, k); }
  if (ASK[k]) yield* passThrough();
}, { alias: [ALIAS[k]], mode: "3d" });
register("SECTIONPLANE", function* () { const F = yield* askPlane(); if (F) { if (now()) setPlane(F); else startSection(F); } }, { alias: ["KESITDUZLEMI"], mode: "3d" });
register("SECTIONPASS", function* () { if (!now()) return log("Önce bir kesit açın", "warn"); yield* passThrough(); }, { alias: ["KESITYERI"], mode: "3d" });
register("SECTIONWHOLE", function* () {
  if (!now()) return log("Önce bir kesit açın", "warn");
  for (;;) {
    const r = yield { kind: "body", msg: "Kesilmeden kalacak gövdeyi tıklayın, bir daha tıklayınca yine kesilir <bitir>" };
    if (r.type !== "body") return;
    const W = now()?.whole || [];
    changeSection({ whole: W.includes(r.id) ? W.filter((x) => x !== r.id) : [...W, r.id] });
  }
}, { alias: ["KESITDISI"], mode: "3d" });
register("SECTIONSAVE", () => {
  const q = now();
  if (!q) return log("Önce bir kesit açın", "warn");
  const list = getState().doc.sections || [], old = list.find((x) => x.id === q.id), one = { ...q, id: old?.id || uid(), name: q.name || old?.name || nextName(list) };
  commit((d) => ({ ...d, sections: old ? list.map((x) => (x.id === one.id ? one : x)) : [...list, one] }));
  setState({ section: one });
  log(`${one.name} kaydedildi (${kindOf(one).l})`, "result");
}, { alias: ["KESITKAYDET"], mode: "3d" });
register("SECTIONTODRAWING", function* () {
  if (!now()) return log("Önce bir kesit açın", "warn");
  const cut = forDrawing(now());
  if (!cut) return log("Köşe kesiti yalnız 3B görünüş içindir. Teknik resme yarım kesiti aktarabilirsiniz.", "warn");
  const r = placeSection(cut);
  if (r?.next) yield* r;
  else yield* []; // it asks nothing
}, { alias: ["KESITIAKTAR"], mode: "3d" });
export const openSaved = (id) => { const q = getState().doc.sections?.find((x) => x.id === id); setState((s) => ({ section: q ? fitted(q, s.bodies) : s.section && { ...s.section, id: null, name: null } })); };
export const dropSaved = (id) => { commit((d) => ({ ...d, sections: d.sections.filter((x) => x.id !== id) })); setState((s) => ({ section: s.section && { ...s.section, id: null, name: null } })); };
