// Geometrical tolerances that suit the picked place, with their datums: on the model, and in the views of a drawing, from where they go
// to the model as well. Also notes on the model and on the part as a whole.
import { register, run } from "./engine";
import { commit, getState, log, runtime, setState } from "./store";
import { add, gctx, uid } from "./geom";
import { pick } from "./commandsSketch";
import { place, put } from "./commandsPmi";
import { modelOf, renew, saysOf } from "./commandsView";
import { besides, faceOfPick, said, suggest } from "./geotol";
import { anchorOf, contentOf, elements, faceUnder, viewOf } from "./pmiview";
import { layoutsOf, outOfSpace } from "./spaces";
import { hasViews, viewNear } from "./views";

const doc = () => getState().doc;
// The person takes one of the proposals; Enter takes the first
function* chosen(L) {
  if (L.length === 1) return L[0];
  const r = yield { kind: "keyword", msg: `Önerilen tolerans <${said(L[0])}>`, options: L.map((o, i) => ({ key: String(i + 1), label: said(o) })) };
  return r.type === "enter" ? L[0] : r.type === "keyword" ? L[+r.key - 1] : null;
}
const datumsOf = (o) => o.datums.map((d) => ({ id: uid("m"), k: "datum", letter: d.letter, refs: [d.ref], on: d.on, at: d.at }));
const tell = (o) => log(`${said(o)} eklendi${o.datums.length ? `; ${o.datums.map((d) => d.letter).join(", ")} referansı da kondu` : ""}. Değer, ölçünün tolerans derecesinden önerildi; değiştirmek için işarete çift tıklayın`, "result");

register("PMIGTOLAUTO", function* () {
  const q = yield* pick("Tolerans verilecek yüze tıklayın", ["face", "edge"], {}), B = getState().bodies, g = q && faceOfPick(B, q.ref);
  if (!q) return;
  if (!g) return log("Bir yüz veya kenar seçin", "err");
  setState({ showPmi: true });
  const o = yield* chosen(suggest(g.b, g.f, doc().pmi, B)); if (!o) return;
  const e = { id: uid("m"), k: "gtol", rows: o.rows, refs: o.refs, on: q.ref.f && q.p ? q.p : g.f.p, ...(o.note ? { note: o.note } : {}) }, at = yield* place(e.on, (p) => ({ ...e, at: p }), "Sembolün"); if (!at) return;
  put({ ...e, at }, ...datumsOf(o)); setState({ pick3d: [] }); tell(o);
}, { alias: ["3BOTOTOL", "OTOTOLERANS3B"], mode: "3d" });

// ---------- in the views of a drawing ----------
// The document with entries added to the model that a sheet shows
export function withPmi(d, part, L) {
  const more = (o) => ({ ...o, pmi: [...(o.pmi || []), ...L] });
  if ((d.part || undefined) === (part || undefined)) return more(d);
  if (part) return { ...d, parts: { ...d.parts, [part]: more(d.parts[part]) } };
  const top = (u) => (u.up ? { ...u, up: top(u.up) } : more(u)); return { ...d, up: top(d.up) };
}
register("TOLERANCEAUTO", function* () {
  const d = doc(), id = d.space?.kind === "layout" ? d.space.id : null, l = id && layoutsOf(d).find((x) => x.id === id);
  if (!l || !hasViews(d.entities)) return log("Bu komut 3B modelden yapılmış bir teknik resim paftasında yer seçerek çalışır. Düz 2B çizimde Geometrik Tolerans komutunu kullanın", "err");
  const flat = outOfSpace(d), kept = runtime.sheetModel, same = kept && kept.part === l.part && kept.features === flat.features && kept.parts === flat.parts;
  if (!same) { // the bodies of the model are needed first
    log("Modelin yüzleri okunuyor...");
    modelOf(flat, l.part, true).then((M) => { runtime.sheetModel = { part: l.part, features: flat.features, parts: flat.parts, bodies: M.bodies }; if (doc().space?.id === id) run("TOLERANCEAUTO"); }).catch((e) => log(`Model okunamadı: ${e.message}`, "err"));
    return;
  }
  const { bodies } = kept, r = yield { kind: "point", msg: "Tolerans verilecek yüzün görünüşteki çizgisine tıklayın" }; if (r.type !== "point") return;
  const near = viewNear(d.entities.filter((e) => e.view), r.p, false), V = near && viewOf(d.entities, near.id), q = V && V.role !== "iso" && faceUnder(bodies, V, r.p, 2.5 * gctx.anno);
  if (!q) return log("Burada modelin bir yüzü bulunamadı. Bir kenar çizgisinin üzerine tıklayın; izometrik ve detay görünüşlerde çalışmaz", "err");
  const { pmi = [] } = saysOf(d, l.part), g = faceOfPick(bodies, q.ref), o = yield* chosen(suggest(g.b, g.f, pmi, bodies)); if (!o) return;
  const size = Math.hypot(...[0, 1, 2].map((i) => g.b.bbox[i + 3] - g.b.bbox[i])), e = { id: uid("m"), k: "gtol", rows: o.rows, refs: o.refs, on: q.on, at: besides(g.b, g.f, size).at, ...(o.note ? { note: o.note } : {}) }, D = datumsOf(o);
  const { els } = elements({ pmi: [...pmi.filter((x) => x.refs?.[0] && ["dia", "dist"].includes(x.k)), e], bodies }, [V], new Map([[e.id, V.id]])), el = els.find((x) => x.id === e.id), at = (el && anchorOf(el, V, d.entities)) || r.p;
  const T = d.settings.dimtxt, make = (c) => ({ id: uid(), type: "sym", anno: true, th: T, layer: d.layers.some((x) => x.name === "Ölçü") ? "Ölçü" : "0", color: "BYLAYER", kind: "fcf", rows: o.rows, ...(e.note ? { note: e.note } : {}), p: at, q: c, vs: V.k });
  const c = yield { kind: "point", msg: "Tolerans çerçevesinin yeri", base: at, preview: (x) => [make(x)] }; if (!["point", "enter"].includes(c.type)) return;
  const frame = { ...make(c.type === "point" ? c.p : add(at, [12, 14])), pmi: e.id, pv: V.id, was: contentOf(el || { rows: o.rows, sym: { note: e.note } }) };
  commit((now) => {
    const n = withPmi(now, l.part, [e, ...D]), had = (x) => x.items?.seen || ["notes", ...pmi.map((p) => p.id), ...(saysOf(d, l.part).info?.draw || []).map((_, i) => `draw:${i}`)];
    return { ...n, entities: [...n.entities, frame], layouts: layoutsOf(n).map((x) => (x.id === id ? { ...x, items: { seen: [...had(x), e.id] } } : x)) };
  });
  tell(o);
  if (D.length) renew().catch((err) => log(`Görünüşler güncellenemedi: ${err.message}`, "err"));
}, { alias: ["OTOTOLERANS", "TOLAUTO"] });

// ---------- notes ----------
register("PMINOTE", function* () {
  const r = yield { kind: "text", msg: "Modele bağlanacak not" }, text = r.type === "text" && r.s?.trim(); if (!text) return;
  const q = yield* pick("Notun bağlanacağı yüze veya kenara tıklayın", ["face", "edge"], { fresh: true }); if (!q) return;
  const e = { id: uid("m"), k: "note", text, refs: [q.ref], on: q.p }, at = yield* place(q.p, (p) => ({ ...e, at: p }), "Notun"); if (!at) return;
  put({ ...e, at }); setState({ pick3d: [], showPmi: true });
}, { alias: ["3BNOT"], mode: "3d" });
register("PARTNOTE", function* () {
  const r = yield { kind: "text", msg: "Parçanın genel notu (teknik resme de gelir)" }, v = r.type === "text" && r.s?.trim(); if (!v) return;
  commit((d) => ({ ...d, info: { ...d.info, notes: [...(d.info?.notes || []), { g: "note", n: "", v, own: 1 }] } }));
  log("Not, Parça Bilgileri listesine eklendi ve teknik resimlere de gelir", "result");
}, { alias: ["PARCANOTU"], mode: "3d" });
export const dropNote = (q) => commit((d) => ({ ...d, info: { ...d.info, notes: d.info.notes.filter((x) => x !== q) } }));
