// Tolerance frames under the size of their hole, and the table of general tolerances.
import { register, run } from "./engine";
import { commit, getState, layerOf, log, runtime, setState } from "./store";
import { entBox, gctx, hitDist, pointInPoly, textBox, uid } from "./geom";
import { annoGeom } from "./symbols";
import { canHang, frameAt, hung, unhung } from "./callouts";
import { layoutSheet, layoutsOf } from "./spaces";
import { entById, idSet } from "./lookup";
import { sheetGeom, titleBlock } from "./sheet";
import { spot } from "./autodraw";
import { takenBy } from "./pmiview";
import { tidy } from "./tidy";

const doc = () => getState().doc, sheetNow = (d) => (d.space?.kind === "layout" ? layoutSheet(d, layoutsOf(d).find((l) => l.id === d.space.id)) : null);
const layer = (d) => (d.layers.some((l) => l.name === "Ölçü") ? "Ölçü" : d.currentLayer);

register("TOLERANCETIDY", function* () {
  const r = yield { kind: "select", msg: "Düzenlenecek ölçü ve tolerans çerçevelerini seçin (Enter = tümü)" }, d = doc(), ids = idSet(r.type === "select" && r.ids.length ? r.ids : d.entities.map((e) => e.id));
  const q = tidy(d.entities, d.settings.dimtxt, sheetNow(d), (e) => ids.has(e.id) && !layerOf(d, e.layer).locked);
  if (!q.joined && !q.moved) return log("Düzenlenecek delik ölçüsü bulunamadı", "warn");
  commit((now) => ({ ...now, entities: q.ents })); setState({ selection: [] });
  log(`${q.joined} tolerans çerçevesi kendi ölçüsünün altına alındı, ${q.moved} delik ölçüsü yeniden yerleştirildi`, "result");
}, { alias: ["TOLERANSTOPLA"] });

register("TOLERANCEATTACH", function* () {
  const a = yield { kind: "entity", msg: "Ölçünün altına alınacak tolerans çerçevesini seçin" }; if (a.type !== "entity") return;
  const f = entById(doc().entities, a.id); if (f?.type !== "sym" || f.kind !== "fcf") return log("Bir geometrik tolerans çerçevesi seçin", "err");
  const b = yield { kind: "entity", msg: "Çerçevenin bağlanacağı ölçüyü veya kılavuzlu notu seçin" }; if (b.type !== "entity") return;
  const h = entById(doc().entities, b.id); if (!canHang(h)) return log("Uzunluk, çap veya yarıçap ölçüsü ya da yazılı bir kılavuz seçin", "err");
  commit((d) => ({ ...d, entities: d.entities.filter((e) => e.id !== f.id).map((e) => (e.id === h.id ? hung(e, f, false) : e)) }));
}, { alias: ["TOLERANSBAGLA"] });

// The frame taken off the size again
export function takeOff(id, i) { const d = doc(), e = entById(d.entities, id); if (!e?.gt?.[i]) return; const [host, f] = unhung(e, i); commit((now) => ({ ...now, entities: now.entities.flatMap((x) => (x.id === id ? [host, f] : [x])) })); }
register("TOLERANCEDETACH", function* () {
  const r = yield { kind: "entity", msg: "Ayrılacak tolerans çerçevesine tıklayın" }; if (r.type !== "entity") return; const e = entById(doc().entities, r.id);
  if (!e?.gt?.length) return log("Bu nesnenin altında tolerans çerçevesi yok", "warn"); takeOff(e.id, Math.max(0, frameAt(e, r.p)));
}, { alias: ["TOLERANSAYIR"] });

// The size, note or frame under a picked place: what a new frame or datum may be hung on
export function hostUnder(ents, p) {
  const T = (e) => (e.th || 2.5) * gctx.anno, on = (e) => { const g = frameAt(e, p); return g >= 0 || (canHang(e) && hitDist(e, p) < 0.3 * T(e) && nearText(e, p, T(e))); };
  return [...ents].reverse().find((e) => (canHang(e) || e.kind === "fcf") && on(e)) || null;
}
// Beside the text, not merely on one of the lines
const nearText = (e, p, T) => { const { texts } = annoGeom(e), n = e.gt ? texts.findIndex((t) => pointInPoly(t.p, annoGeom(e).gt[0])) : texts.length, b = boxAround((n > 0 ? texts.slice(0, n) : texts).flatMap((t) => textBox({ p: t.p, text: t.s, h: t.h, rot: t.rot }))); return p[0] > b[0] - T * 0.5 && p[0] < b[2] + T * 0.5 && p[1] > b[1] - T * 0.6 && p[1] < b[3] + T * 0.5; };
const boxAround = (L) => [0, 1].map((k) => Math.min(...L.map((q) => q[k]))).concat([0, 1].map((k) => Math.max(...L.map((q) => q[k]))));

// ---------- general tolerances ----------
register("GENTOL", () => { const e = doc().entities.find((x) => x.type === "sym" && x.kind === "gentol"); setState({ mode: "2d", dialog: "gentol", symId: e?.id || null }); }, { alias: ["GENELTOLERANS", "TOLERANSTABLOSU"] });
register("GENTOLPLACE", function* () {
  const t = runtime.genTol; if (!t) return; const d = doc(), make = (p, cols = t.cols || 1) => ({ id: uid(), type: "sym", kind: "gentol", anno: true, th: d.settings.dimtxt, layer: layer(d), color: "BYLAYER", ...t, cols, p });
  const sheet = sheetNow(d), free = (cols) => { if (!sheet) return null; const g = sheetGeom(sheet), f = g.frame, b = entBox(make([0, 0], cols)), tb = titleBlock(sheet), s = spot(b[2] - b[0], b[3] - b[1], [f.x + 3, g.H - f.y - f.h + 3, f.x + f.w - 3, g.H - f.y - 3], sheet.frame === false ? takenBy(d.entities) : [...takenBy(d.entities), [tb.x, g.H - tb.y - tb.h, tb.x + tb.w, g.H - tb.y]], "tr"); return s && make([s[0], s[3]], cols); };
  const r = yield { kind: "point", msg: sheet ? "Tablonun sol üst köşesi (Enter = boş bir yere)" : "Tablonun sol üst köşesi", preview: (c) => [make(c)] }, e = r.type === "point" ? make(r.p) : r.type === "enter" ? [...new Set([t.cols || 1, 1, 2, 3, 4])].reduce((got, n) => got || free(n), null) : null; // too tall for the sheet: side by side
  if (r.type === "enter" && !e) return log("Paftada tabloya yetecek boş yer yok. Köşesini gösterin ya da daha az satır bırakın", "warn");
  if (e) commit((now) => ({ ...now, entities: [...now.entities, e] }));
});
export const placeTable = (t) => { runtime.genTol = t; setState({ dialog: null }); run("GENTOLPLACE"); };
