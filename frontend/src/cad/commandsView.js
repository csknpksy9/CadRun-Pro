// Drawing views of the 3D model: base views, sections, details and their update.
import axios from "axios";
import { register, respond, run } from "./engine";
import { getState, setState, setEntities, asOneStep, log, commit, goSpace, setSheet, subscribe } from "./store";
import { uid, add, sub, mul, dist, dot, norm, perp, gctx } from "./geom";
import { API } from "./io";
import { scaleLabel } from "./sheet";
import { enter, layoutSheet, layoutsOf, outOfSpace } from "./spaces";
import { fieldsOf } from "./titleblock";
import { closeParts, openPart } from "./parts";
import { payload } from "./solid";
import { asDrawn } from "./machteeth";
import { hasThread } from "./threads";
import { facts, followed } from "./modeldata";
import { bornOf } from "./callouts";
import { onPaper, renewItems, speaks } from "./pmiview";
import { syncDims } from "./assoc";
import { build } from "./link";
import { deepFrom, localOf, moved, outOf, placeOn, rim, sectionOf, square, stepLine } from "./sections";
import { VIEW_NAMES, detailEntities, hasViews, renewViews, viewDirs, viewEntities, viewNear, viewSym } from "./views";

const doc = () => getState().doc;
const annoLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : "0");
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });
function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
const sym = (e) => ({ id: uid(), type: "sym", anno: true, th: doc().settings.dimtxt, layer: annoLayer(), color: "BYLAYER", ...e });
const nextLetter = () => { const used = new Set(doc().entities.filter((e) => e.type === "sym" && ["cut", "detail"].includes(e.kind)).map((e) => e.letter)); return [..."ABCDEFGHJKLMNPRSTUVWXYZ"].find((c) => !used.has(c)) || "A"; };

// What a view shows: everything, or only a part (part) or some features (feats) of the model
export const sourceOf = (v) => ({ ...(v.part ? { part: v.part } : {}), ...(v.feats ? { feats: v.feats } : {}) });
const simple = (d) => { const parts = Object.fromEntries(Object.entries(d.parts || {}).map(([id, p]) => [id, p.features && asDrawn(p.features) !== p.features ? { ...p, features: asDrawn(p.features) } : p])); return { ...d, features: asDrawn(d.features), ...(d.parts ? { parts } : {}) }; };
// true: with the teeth and helical grooves that drawings leave out
export function shownBy(whole, { part, feats }, exact) {
  const d = exact ? whole : simple(whole);
  if (part) return d.parts?.[part] ? payload(openPart(closeParts(outOfSpace(d)), part)) : [];
  const L = payload(closeParts(outOfSpace(d))); if (!feats) return L;
  const ids = new Set(feats), own = L.filter((f) => ids.has(f.id)), used = new Set(own.map((f) => f.params.part).filter(Boolean));
  return L.filter((f) => ids.has(f.id) || (f.type === "part" && used.has(f.id)));
}
// exact: the features with their teeth and grooves, which the mass is taken from when the views leave them out
export async function projectOne(features, views, exact) {
  const ask = async (f, v) => { const { data } = await axios.post(`${API}/cad/drawing`, { features: f, views: v }); return data; };
  try {
    const whole = exact && JSON.stringify(exact) !== JSON.stringify(features) ? ask(exact, []) : null, [data, full] = await Promise.all([ask(features, views), whole]);
    data.errors.filter((e) => !e.warn).forEach((e) => log(`Model özelliği atlandı: ${e.message}`, "warn"));
    return data.views.map((v) => ({ ...v, ...(data.threads ? { rows: data.threads } : {}), bodies: (full || data).bodies }));
  } catch (e) { throw new Error(e.response?.data?.detail || e.message); }
}
async function project(views) {
  const by = new Map(); views.forEach(({ part, feats, ...v }) => { const s = { part, feats }, k = JSON.stringify(s); if (!by.has(k)) by.set(k, { s, L: [] }); by.get(k).L.push(v); });
  const jobs = [...by.values()].map(({ s, L }) => ({ features: shownBy(doc(), s), exact: shownBy(doc(), s, true), L })).filter((j) => j.features.length);
  if (!jobs.length) throw new Error("Önce 3B sekmesinde katı bir model oluşturun");
  return (await Promise.all(jobs.map((j) => projectOne(j.features, j.L, j.exact)))).flat();
}

// ---------- drawing sheets ----------
export const drawingsOf = (d) => layoutsOf(d).filter((l) => hasViews(d.space?.kind === "layout" && d.space.id === l.id ? d.entities : l.entities));
const owner = (d, part) => { const q = closeParts(outOfSpace(d)); return part ? openPart(q, part) : q; };
// What the model that a sheet shows says of itself
export const saysOf = (d, part) => { const { pmi, info, marks } = owner(d, part); return { pmi, info, marks }; };
export const stampOf = (d, part) => { const { pmi, info, marks } = saysOf(d, part), said = pmi || info || marks ? [pmi?.map(({ at, v, ...e }) => e), info?.notes, info?.draw?.length, marks?.map((m) => m.items.map((i) => i.text))] : "", s = JSON.stringify(shownBy(d, { part })) + (said && JSON.stringify(said)); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}:${h}`; };
export const newName = (d) => { const used = new Set(layoutsOf(d).map((l) => l.name)); let i = 1; while (used.has(`Resim${i}`)) i++; return `Resim${i}`; };
export const projectViews = (names, o) => { const D = viewDirs(o.front, o.turns); return project(names.map((n) => ({ id: n, ...(o.part ? { part: o.part } : {}), ...D[n], hidden: o.hidden && n !== "iso", smooth: o.smooth }))); };
// Puts a finished sheet into the drawing and opens it
export function openDrawing(layout) {
  setState({ mode: "2d", dialog: null });
  commit((d) => { const q = outOfSpace(d); return enter({ ...q, layouts: [...layoutsOf(q), { ...layout, model: stampOf(d, layout.part) }] }, { kind: "layout", id: layout.id }); });
  setState({ ribbon: "teknik", selection: [], zoomFit2d: Date.now() });
  log(`"${layout.name}" paftası hazır (ölçek ${scaleLabel(layout.sheet.scale)}). Ölçü, tolerans ve semboller Teknik Resim sekmesinde, antet için antete çift tıklayın.`, "result");
  const n = new Set(layout.entities.flatMap(bornOf)).size; if (n) log(`Modelden ${n} ölçü, tolerans veya not bu paftaya geldi`, "result");
}
register("VIEWBASE", () => {
  if (!payload(doc()).length) { // a flat drawing has a sheet and a title block too
    log("3B model olmadığı için 2B çizimin sayfası ve anteti açıldı. Modelden görünüş çıkarmak için önce katı bir model oluşturun.", "warn");
    return setState({ dialog: "plot", mode: "2d" });
  }
  setState({ dialog: "drawing" });
}, { alias: ["GORUNUS", "SOLVIEW", "FLATSHOT", "TEKNIKRESIM", "DRAWING"] });
// The Teknik Resim tab: the last drawing of the model, or a new one
register("DRAWINGTAB", () => {
  const L = drawingsOf(doc()).filter((l) => l.part === doc().part);
  if (doc().space?.kind === "layout") return;
  if (L.length) goSpace({ kind: "layout", id: L[L.length - 1].id });
  else if (payload(doc()).length) setState({ dialog: "drawing" });
  else { const drawn = layoutsOf(doc()).filter((l) => l.entities?.length || doc().startAs === "sheet"); if (drawn.length) goSpace({ kind: "layout", id: drawn[drawn.length - 1].id }); }
}, {});

const onSheet = () => { if (doc().space?.kind === "layout" && hasViews(doc().entities)) return true; log("Bu komut 3B modelden yapılmış bir teknik resim paftasında çalışır. Önce VIEWBASE ile pafta oluşturun.", "err"); return false; };
register("VIEWADD", function* () {
  if (!onSheet()) return;
  const base = doc().entities.find((e) => e.kind === "view" && e.role === "front") || doc().entities.find((e) => e.kind === "view" && e.n);
  const r = yield { kind: "keyword", msg: "Eklenecek görünüş", options: opts("O:Ön U:Üst S:Sol G:Sağ A:Alt R:Arka I:İzometrik") };
  const role = { O: "front", U: "top", S: "left", G: "right", A: "bottom", R: "back", I: "iso" }[r.key];
  if (!role) return;
  const D = viewDirs([base.n, base.x])[role], flags = { hidden: role !== "iso" && base.hidden !== false, smooth: !!base.smooth, centers: base.centers !== false };
  const at = yield* pt(`${VIEW_NAMES[role]} görünüşün merkezi (ön görünüşle hizaya yaklaşınca hizalanır)`);
  if (!at) return;
  const space = doc().space.id;
  project([{ id: "v", ...D, hidden: flags.hidden, smooth: flags.smooth, ...sourceOf(base) }]).then(([v]) => {
    if (doc().space?.id !== space) return log("Görünüş eklenmedi: pafta kapatıldı", "warn");
    const k = base.k || 1, id = uid("v"), o = sub(at, mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k));
    if (role !== "iso") for (const i of [0, 1]) if (Math.abs(o[i] - base.p[i]) < 10 && Math.abs(o[1 - i] - base.p[1 - i]) > 10) o[i] = base.p[i];
    setEntities((l) => [...l, ...viewEntities(id, v, o, doc().layers, 1, k, flags.centers), sym(viewSym(id, v, o, 1, { k, role, ...flags, ...sourceOf(base) }))]);
    log(`${VIEW_NAMES[role]} görünüş eklendi`, "result"); bring();
  }).catch((e) => log(`Görünüş alınamadı: ${e.message}`, "err"));
}, { alias: ["GORUNUSEKLE"] });

// A new view may show what the others could not
// What the model says about a view that was just added comes along with it: one step of the history
const bring = () => { const id = doc().space?.id; if (!layoutsOf(doc()).find((l) => l.id === id)?.items) return; const join = asOneStep(); renew(undefined, join).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err")); };
const viewAt = (p) => viewNear(doc().entities.filter((e) => e.view), p, false)?.sym;

// ---------- sections ----------
const boxOfView = (id) => viewNear(doc().entities.filter((e) => e.view === id), [0, 0], false).box;
const cutSym = (o) => { const pts = o.pts.length > 2 ? { pts: o.pts } : {}; return sym({ kind: "cut", letter: o.letter, p: o.pts[0], q: o.pts[o.pts.length - 1], ...pts, flip: !!o.flip, ...(o.half ? { half: true } : {}) }); };
const need = () => log("Önce VIEWBASE ile 3B modelden görünüş oluşturun", "err");
function* onView(msg) { const p = yield* pt(msg); if (!p) return null; const parent = viewAt(p); return parent ? [p, parent] : void need(); }
// The view of a section, aligned with its parent across the viewing direction and centred on the picked point along it
function addSection({ parent, kind, line, pts, look, at, inside }) {
  const f = sectionOf(kind, parent, pts, look), space = doc().space?.id; if (!f) return;
  const slice = kind === "slice", k = parent.k || null;
  log("Kesit hesaplanıyor...");
  return project([{ id: "s", n: f.n, x: f.x, cut: f.cut, hidden: false, smooth: !!parent.smooth, ...(slice ? { slice: true } : {}), ...(parent.whole ? { whole: parent.whole } : {}), ...sourceOf(parent) }]).then(([v]) => {
    if (doc().space?.id !== space) return log("Görünüş eklenmedi: pafta kapatıldı", "warn");
    const c = mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k || 1), free = sub(at, c), id = uid("v"), rest = { ...(k ? { k, smooth: !!parent.smooth, centers: parent.centers !== false } : {}), ...(slice ? { slice: true } : {}), ...(parent.whole ? { whole: parent.whole } : {}), ...sourceOf(parent) };
    // a slice drawn on the view itself lies on its line with thin outlines (ISO 128-3) and needs neither letters nor arrows
    const o = slice ? free : f.upright ? [free[0], parent.p[1]] : [parent.p[0], free[1]];
    setEntities((l) => [...l, ...(inside ? [] : [line]), ...viewEntities(id, v, o, doc().layers, gctx.anno, k, parent.centers !== false, inside), sym(viewSym(id, v, o, gctx.anno, { cut: f.cut, hidden: false, ...rest, ...(inside ? { thin: true } : { label: `${line.letter}-${line.letter}`, line: line.id, on: parent.view, at: placeOn(parent, pts) }) }))]);
    log(inside ? "Profil kesiti görünüşün üzerine çizildi" : `${line.letter}-${line.letter} kesiti eklendi`, "result"); bring();
  }).catch((e) => log(`Kesit alınamadı: ${e.message}`, "err"));
}
// Which side the arrows look at, from the place of the new view. main: the leg that stays in place
const lookAt = (pts, main, c) => { const n = perp(norm(sub(main[1], main[0]))), s = dot(sub(c, main[0]), n) < 0 ? -1 : 1, first = perp(norm(sub(pts[1], pts[0]))); return { look: mul(n, s), flip: dot(first, mul(n, s)) < 0 }; };
const WHERE = "Kesit görünüşün yeri (bakış yönü bu tarafa olur)";

function* straight(kind) {
  const got = yield* onView("Kesit çizgisi başlangıcı (bir görünüşün üzerinde)"); if (!got) return;
  const [p, parent] = got, letter = nextLetter(), q0 = yield* pt("Kesit çizgisi bitişi", { base: p, preview: (c) => [cutSym({ letter, pts: [p, square(p, c)] })] });
  if (!q0 || dist(p, q0) < 1e-6) return;
  const pts = [p, square(p, q0)], show = (c) => cutSym({ letter, pts, flip: lookAt(pts, pts, c).flip });
  if (kind === "slice") {
    const r = yield { kind: "point", msg: "Profil kesitinin yeri (Enter = görünüşün üzerine, kesit çizgisinin olduğu yere)", preview: (c) => [show(c)] };
    if (r.type !== "point" && r.type !== "enter") return;
    const mid = mul(add(...pts), 0.5), at = r.type === "enter" ? mid : r.p, w = r.type === "enter" ? { look: perp(norm(sub(pts[1], pts[0]))), flip: false } : lookAt(pts, pts, at);
    return void addSection({ parent, kind, pts, look: w.look, at, inside: r.type === "enter", line: cutSym({ letter, pts, flip: w.flip }) });
  }
  const at = yield* pt(WHERE, { preview: (c) => [show(c)] }); if (!at) return;
  addSection({ parent, kind, pts, at, look: lookAt(pts, pts, at).look, line: show(at) });
}
register("SECTIONVIEW", () => straight("full"), { alias: ["VIEWSECTION", "KESITGORUNUS", "TAMKESIT"] });
register("SECTIONSLICE", () => straight("slice"), { alias: ["PROFILKESITI", "REMOVEDSECTION", "REVOLVEDSECTION"] });
register("SECTIONHALF", function* () {
  const got = yield* onView("Yarım kesitin ortası: parçanın simetri ekseninde bir nokta"); if (!got) return;
  const [c, parent] = got, letter = nextLetter(), box = boxOfView(parent.view), G = 8 * gctx.anno;
  const end = (q) => { const s = square(c, q), d = sub(s, c), u = Math.abs(d[0]) >= Math.abs(d[1]) ? [Math.sign(d[0]) || 1, 0] : [0, Math.sign(d[1]) || 1]; return outOf(box, c, u, G); };
  const s = yield* pt("Açılacak yarının tarafı", { base: c, preview: (q) => [cutSym({ letter, pts: [end(q), c], half: true })] }); if (!s) return;
  const a = end(s), line = (q) => { const w = lookAt([a, c], [a, c], q); return { ...w, pts: [a, c, outOf(box, c, mul(w.look, -1), G)] }; };
  const at = yield* pt(WHERE, { preview: (q) => { const w = line(q); return [cutSym({ letter, pts: w.pts, flip: w.flip, half: true })]; } }); if (!at) return;
  const w = line(at); addSection({ parent, kind: "half", pts: w.pts, look: w.look, at, line: cutSym({ letter, pts: w.pts, flip: w.flip, half: true }) });
}, { alias: ["YARIMKESIT", "HALFSECTION"] });
register("SECTIONSTEP", function* () {
  const got = yield* onView("Kesitin geçeceği ilk nokta (örneğin bir deliğin merkezi)"); if (!got) return;
  const [p, parent] = got, letter = nextLetter(), box = boxOfView(parent.view), G = 8 * gctx.anno, P = [p]; let dir = null;
  const line = (L) => stepLine(L, box, G, dir);
  for (;;) {
    const r = yield { kind: "point", msg: P.length < 2 ? "Geçeceği sonraki nokta [Yatay (Y) / Dikey (D)]" : "Geçeceği sonraki nokta, Enter = bitir [Yatay (Y) / Dikey (D)]", options: opts("Y:Yatay_çizgi D:Dikey_çizgi"), preview: (c) => [cutSym({ letter, pts: line([...P, c]) })] };
    if (r.type === "keyword") { dir = r.key === "Y" ? "h" : "v"; continue; }
    if (r.type === "enter" && P.length > 1) break;
    if (r.type !== "point") return;
    P.push(r.p);
  }
  const pts = line(P); if (pts.length < 4) return log("Noktalar aynı doğru üzerinde. Bu kesit için Tam Kesit yeterli", "warn");
  const main = [pts[0], pts[1]], at = yield* pt(WHERE, { preview: (c) => [cutSym({ letter, pts, flip: lookAt(pts, main, c).flip })] }); if (!at) return;
  const w = lookAt(pts, main, at); addSection({ parent, kind: "step", pts, look: w.look, at, line: cutSym({ letter, pts, flip: w.flip }) });
}, { alias: ["KADEMELIKESIT", "OFFSETSECTION"] });
register("SECTIONALIGNED", function* () {
  const got = yield* onView("İki kesit düzleminin kesiştiği eksen (örneğin flanşın merkezi)"); if (!got) return;
  const [c, parent] = got, letter = nextLetter(), box = boxOfView(parent.view), G = 8 * gctx.anno;
  const a0 = yield* pt("Yerinde kalan kolun geçeceği nokta (yatay veya dikey)", { base: c, preview: (q) => [cutSym({ letter, pts: [c, square(c, q)] })] }); if (!a0) return;
  const d = sub(a0, c), u = Math.abs(d[0]) >= Math.abs(d[1]) ? [Math.sign(d[0]) || 1, 0] : [0, Math.sign(d[1]) || 1], a = outOf(box, c, u, G);
  const b0 = yield* pt("Döndürülecek kolun geçeceği nokta", { base: c, preview: (q) => (dist(q, c) > 1e-6 ? [cutSym({ letter, pts: [a, c, outOf(box, c, norm(sub(q, c)), G)] })] : []) }); if (!b0) return;
  const v = norm(sub(b0, c)); if (dot(u, v) > 1e-6) return log("İki kol arasındaki açı en az 90° olmalı", "err");
  const pts = [a, c, outOf(box, c, v, G)], main = [a, c], at = yield* pt(WHERE, { preview: (q) => [cutSym({ letter, pts, flip: lookAt(pts, main, q).flip })] }); if (!at) return;
  const w = lookAt(pts, main, at); addSection({ parent, kind: "aligned", pts, look: w.look, at, line: cutSym({ letter, pts, flip: w.flip }) });
}, { alias: ["DONDURULMUSKESIT", "ALIGNEDSECTION"] });

// Takes one view anew with other settings; nothing changes when the model refuses it
// Dimensions whose line is no longer drawn keep their place and value, but no longer follow the part
const loose = (lost) => lost.length && log(`${lost.length} ölçünün bağlı olduğu çizgi artık görünmüyor. Bu ölçüleri denetleyin`, "warn");
async function retake(id, patch) {
  const s = doc().entities.find((e) => e.kind === "view" && e.view === id), space = doc().space?.id; if (!s) return false;
  const now = { ...s, ...patch }; for (const k in now) if (now[k] === undefined) delete now[k];
  const [v] = await project([request(now)]); if (doc().space?.id !== space) return false;
  const turn = !!s.turned !== !!now.turned ? add(s.p, now.p) : null, lost = [];
  setEntities((l) => renewViews(l.map((e) => (e.id === s.id ? now : e)), new Map([[id, v]]), doc().layers, gctx.anno, { still: true, turn, lost })); loose(lost); bring(); return true;
}
register("SECTIONLOCAL", function* () {
  const got = yield* onView("Kısmi kesitin sınırı: ilk nokta (açılacak yerin çevresine tıklayın)"); if (!got) return;
  const [p, view] = got, P = [p]; if (view.cut) return log("Bu görünüş zaten kesit. Kısmi kesit kesilmemiş bir görünüşe açılır", "err");
  const shown = (L) => (L.length > 2 ? [{ type: "polyline", pts: rim(L), closed: true }] : [{ type: "polyline", pts: L, closed: false }]);
  for (;;) {
    const r = yield { kind: "point", msg: P.length < 3 ? "Sınırın sonraki noktası" : "Sınırın sonraki noktası, Enter = kapat", base: P[P.length - 1], preview: (c) => shown([...P, c]) };
    if (r.type === "enter" && P.length > 2) break;
    if (r.type !== "point") return;
    P.push(r.p);
  }
  let deep = null;
  while (!deep) {
    const r = yield { kind: "point", msg: "Derinlik: başka bir görünüşte kesitin geçeceği nokta, örneğin delik merkezi (Enter = parçanın ortası)", preview: () => shown(P) };
    if (r.type === "enter") { deep = "mid"; break; }
    if (r.type !== "point") return;
    const o = viewAt(r.p); deep = o && o.view !== view.view ? deepFrom(view, o, r.p) : null;
    if (!deep) log("Derinlik bu görünüşte belli değil. Parçayı yandan, üstten ya da alttan gösteren görünüşe tıklayın", "warn");
  }
  log("Kesit hesaplanıyor...");
  (async () => {
    if (deep === "mid") { const [v] = await project([request(view)]), B = v.bodies.map((b) => b.bbox); deep = [0, 1, 2].map((i) => (Math.min(...B.map((b) => b[i])) + Math.max(...B.map((b) => b[i + 3]))) / 2); }
    if (await retake(view.view, { cut: localOf(view, rim(P), deep) })) log("Kısmi kesit açıldı. Kaldırmak için Kesit Ayarları", "result");
  })().catch((e) => log(`Kesit alınamadı: ${e.message}`, "err"));
}, { alias: ["KISMIKESIT", "BROKENOUT"] });
register("SECTIONQUARTER", function* () {
  if (!onSheet()) return;
  const base = doc().entities.find((e) => e.kind === "view" && e.role === "front") || doc().entities.find((e) => e.kind === "view" && e.n), space = doc().space.id;
  const at = yield* pt("Çeyreği açık izometrik görünüşün merkezi"); if (!at) return;
  const D = viewDirs([base.n, base.x]).iso, k = base.k || 1, src = { ...sourceOf(base), ...(base.whole ? { whole: base.whole } : {}) };
  log("Kesit hesaplanıyor...");
  (async () => {
    const [w] = await project([{ id: "v", n: D.n, x: D.x, hidden: false, ...src }]), B = w.bodies.map((b) => b.bbox), o = [0, 1, 2].map((i) => (Math.min(...B.map((b) => b[i])) + Math.max(...B.map((b) => b[i + 3]))) / 2);
    const cut = { kind: "half", o, along: "x", side: 1, n: base.n, x: base.x }, [v] = await project([{ id: "v", n: D.n, x: D.x, hidden: false, cut, ...src }]); if (doc().space?.id !== space) return;
    const id = uid("v"), p = sub(at, mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k));
    setEntities((l) => [...l, ...viewEntities(id, v, p, doc().layers, 1, k, false), sym(viewSym(id, v, p, 1, { k, role: "iso", hidden: false, centers: false, cut, ...src }))]);
    log("Çeyreği açık izometrik görünüş eklendi", "result");
  })().catch((e) => log(`Kesit alınamadı: ${e.message}`, "err"));
}, { alias: ["CEYREKKESIT"] });
// Settings of a section: bodies left whole, what is seen behind it, giving a local section up
register("SECTIONEDIT", function* () {
  const picked = doc().entities.filter((e) => getState().selection.includes(e.id)), one = picked.find((e) => e.view)?.view || doc().entities.find((e) => e.kind === "view" && e.line && picked.some((q) => q.id === e.line))?.view;
  const id = one || (yield* onView("Ayarları değişecek kesit görünüşü"))?.[1]?.view, v = id && doc().entities.find((e) => e.kind === "view" && e.view === id); if (!v) return;
  if (!v.cut) return log("Bu görünüş kesit değil. Kesitin kendisine tıklayın", "warn");
  setState({ dialog: "section", sectionOf: id });
}, { alias: ["KESITAYARLARI"] });
// turn: the view upside down, around its middle; the cut keeps the frame it was made in
export function turned(v) {
  const neg = (a) => a.map((c) => 0 - c), cut = Array.isArray(v.cut) ? v.cut : { ...v.cut, n: v.cut.n || v.n, x: v.cut.x || v.x }, B = boxOfView(v.view), m = [B[0] + B[2], B[1] + B[3]];
  return { x: neg(v.x), y: neg(v.y), cut, p: sub(m, v.p), turned: v.turned ? undefined : true };
}
export const editSection = (id, patch) => retake(id, patch).catch((e) => { log(`Kesit alınamadı: ${e.message}`, "err"); return false; });
// The bodies a view may leave whole: { id, name }
export function bodiesOf(v) {
  const d = v.part ? openPart(closeParts(outOfSpace(doc())), v.part) : outOfSpace(doc()), ids = new Set(shownBy(doc(), sourceOf(v)).map((f) => f.id));
  const L = d.features.filter((f) => f.type === "component" && ids.has(f.id)); if (L.length) return L.map((f) => ({ id: f.id, name: f.name }));
  return [...new Set(getState().bodies.map((b) => b.id.split("/")[0]))].map((id) => d.features.find((f) => f.id === id)).filter((f) => f && ids.has(f.id)).map((f) => ({ id: f.id, name: f.name }));
}
// A section made in the 3D model goes onto the open sheet, or the last one of the model. def: { name, kind, n, x, o, along, side, line, loop, whole }
export function placeSection(def, at = null) {
  const L = drawingsOf(doc()).filter((l) => l.part === doc().part);
  if (!(doc().space?.kind === "layout" && hasViews(doc().entities))) { if (!L.length) { log("Kesit için önce bir teknik resim oluşturun, sonra yeniden aktarın", "warn"); setState({ dialog: "drawing" }); return false; } goSpace({ kind: "layout", id: L[L.length - 1].id }); }
  setState({ mode: "2d", ribbon: "teknik", dialog: null, placing3d: def });
  run("SECTIONPLACE"); if (at) respond({ type: "point", p: at }); return true;
}
register("SECTIONPLACE", function* () {
  const def = getState().placing3d; if (!def) return; setState({ placing3d: null });
  const base = doc().entities.find((e) => e.kind === "view" && e.role === "front") || doc().entities.find((e) => e.kind === "view" && e.n), space = doc().space?.id, at = yield* pt(`${def.name || "Kesit"} görünüşün merkezi`); if (!at || !base) return;
  const { name, n, x, whole, kind, o, along, side, line, loop } = def, cut = { kind, o, along, side, line, loop, ...(def.cut || {}) }; for (const k in cut) if (cut[k] === undefined) delete cut[k];
  const slice = cut.kind === "slice", q = { n, x, hidden: false, cut: slice || cut.kind === "full" ? cut.o : cut, ...(slice ? { slice: true } : {}), ...(whole?.length ? { whole } : {}), ...sourceOf(base) }, letter = nextLetter(), k = base.k || 1;
  project([{ id: "s", ...q }]).then(([v]) => {
    if (doc().space?.id !== space) return log("Görünüş eklenmedi: pafta kapatıldı", "warn");
    const id = uid("v"), p = sub(at, mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k));
    setEntities((l) => [...l, ...viewEntities(id, v, p, doc().layers, 1, k, base.centers !== false), sym(viewSym(id, v, p, 1, { ...q, k, smooth: !!base.smooth, centers: base.centers !== false, label: name || `${letter}-${letter}` }))]); log(`${name || `${letter}-${letter}`} kesiti eklendi`, "result"); bring();
  }).catch((e) => log(`Kesit alınamadı: ${e.message}`, "err"));
}, {});

register("DETAILVIEW", function* () {
  const c = yield* pt("Detay dairesinin merkezi");
  if (!c) return;
  const letter = nextLetter();
  const r = yield { kind: "dist", msg: "Yarıçap", base: c, preview: (q) => [{ type: "circle", c, r: dist(c, q) }] };
  const R = r.type === "number" ? r.v : r.type === "point" ? dist(c, r.p) : 0;
  if (!(R > 0)) return;
  const s = yield { kind: "number", msg: "Büyütme <2>" }, k = s.type === "number" && s.v > 0 ? s.v : 2;
  const to = yield* pt("Detay görünüşün merkezi", { preview: (q) => [{ type: "circle", c: q, r: R * k }] });
  if (!to) return;
  const ring = sym({ kind: "detail", letter, p: c, r: R }), base = viewAt(c)?.k || 1, ents = detailEntities(doc().entities, c, R, k, to), id = ents[0]?.group;
  if (!ents.length) return log("Bu dairenin içinde çizim yok", "warn");
  setEntities((l) => [...l, ring, ...ents, { id: uid(), type: "circle", layer: annoLayer(), color: "BYLAYER", lw: 0.25, ltype: "Continuous", c: to, r: R * k, group: id, vs: k * base, edge: true },
    sym({ kind: "view", label: letter, vs: k * base, times: k, of: ring.id, p: to, q: add(to, [0, R * k + 3 * gctx.anno]), group: id })]);
  log(`${letter} detayı ${k} kat büyütüldü; üzerindeki ölçüler gerçek değeri yazar`, "result");
}, { alias: ["VIEWDETAIL", "DETAY"] });

// The mass on a sheet that shows one part follows that part
function weighed(d, l, got) {
  const v = (l.mech || l.part) && l.entities.find((e) => e.kind === "view" && got.has(e.view)), mass = v && facts(d, got.get(v.view).bodies).mass;
  return mass ? { ...l.sheet, ...followed(l.sheet, { mass }) } : l.sheet;
}
// The model of a sheet with its bodies: those on the screen, or built for it
export async function modelOf(d, part, all) {
  const says = saysOf(d, part), s = getState(); if (!all && !speaks(says)) return { ...says, threads: true, bodies: [] };
  if ((s.doc.part || undefined) === (part || undefined) && !s.building && s.bodies.length && s.doc.features === d.features) return { ...says, threads: true, bodies: s.bodies };
  return { ...says, threads: true, bodies: (await build(payload(owner(d, part)))).bodies };
}
const request = (v) => ({ id: v.view, n: v.n, x: v.x, cut: v.cut, hidden: v.hidden, smooth: !!v.smooth, ...(v.slice ? { slice: true } : {}), ...(v.whole ? { whole: v.whole } : {}), ...sourceOf(v) });
// Sections whose line was moved by hand follow it; when a moved line misses the model they stay as they were
async function takeAll(vs, moves) {
  if (!moves.size) return project(vs.map(request));
  try { return await project(vs.map((v) => request({ ...v, ...moves.get(v.view) }))); }
  catch (e) { moves.clear(); log(`Taşınan kesit çizgisi kullanılamadı: ${e.message}`, "warn"); return project(vs.map(request)); }
}
// Takes every view of the model anew, on all sheets, with the sizes and tolerances that come from the model. open: the sheet that gets them from now on
export async function renew(open, join = null) {
  const d = outOfSpace(doc()), places = [d.entities, ...layoutsOf(d).map((l) => l.entities || [])];
  const vs = places.flat().filter((e) => e.type === "sym" && e.kind === "view" && e.n);
  if (!vs.length) return 0;
  const moves = new Map(); for (const L of places) for (const v of L) { const m = v.kind === "view" && moved(v, L); if (m) moves.set(v.view, m); }
  const got = new Map((await takeAll(vs, moves)).map((v) => [v.id, v]));
  const stamps = new Map(); // one for each part that has sheets
  layoutsOf(d).forEach(({ part }) => stamps.has(part) || stamps.set(part, stampOf(d, part)));
  const models = new Map(); for (const l of layoutsOf(d)) if ((l.items || l.id === open) && hasViews(l.entities) && !models.has(l.part)) models.set(l.part, await modelOf(d, l.part));
  const shifted = (E) => (moves.size ? E.map((e) => (e.kind === "view" && moves.has(e.view) ? { ...e, ...moves.get(e.view) } : e)) : E), T = d.settings.dimtxt, told = [], lost = [], here = doc().space?.id;
  const said = (now, q, l) => {
    const gone = [], fresh = renewViews(shifted(l.entities), got, q.layers, 1, { lost: gone }), entities = l.id === here ? fresh : onPaper(() => syncDims(l.entities, fresh)), M = models.get(l.part); // the store takes care of the open sheet
    lost.push(...entities.filter((e) => gone.includes(e.id) && !e.pmi)); if (!M || !(l.items || l.id === open)) return { entities };
    const r = onPaper(() => renewItems(l.entities, entities, got, M, { T, sheet: layoutSheet(q, l), seen: l.id === open ? [] : l.items?.seen || [] })); told.push({ id: l.id, ...r });
    return { entities: r.ents, items: { seen: r.seen } };
  };
  commit((now) => {
    const q = outOfSpace(now), anno = 1 / (q.sheet?.scale || 1);
    return enter({ ...q, entities: renewViews(shifted(q.entities), got, q.layers, anno), ...(q.layouts ? { layouts: q.layouts.map((l) => (hasViews(l.entities) ? { ...l, model: stamps.get(l.part), sheet: weighed(now, l, got), ...said(now, q, l) } : l)) } : {}) }, now.space);
  });
  join?.();
  const r = told.find((x) => x.id === (open || doc().space?.id)); if (r) tell(r); loose(lost);
  return got.size;
}
// What came from the model onto the sheet that is open
function tell({ added, gone, left, noRoom }) {
  if (added) log(`Modelden ${added} ölçü, tolerans veya not bu paftaya geldi`, "result");
  if (gone) log(`${gone} ölçü veya tolerans modelde artık olmadığı için paftadan kaldırıldı`, "warn");
  if (left.length) log(leftText(left.length), "warn");
  if (noRoom) log("Parça notları için paftada boş yer yok. Daha büyük kâğıt seçin ya da görünüşleri kaydırın, sonra Modelden Al deyin", "warn");
}
export const leftText = (n) => `Modeldeki ${n} ölçü veya işaret bu görünüşlerde gösterilemiyor. Uygun bir görünüş veya kesit eklerseniz oraya gelir`;
register("MODELITEMS", () => {
  if (!onSheet()) return;
  const id = doc().space.id, l = layoutsOf(doc()).find((x) => x.id === id);
  if (!speaks(saysOf(doc(), l.part)) && !owner(doc(), l.part).features.some(hasThread)) return log("Modelde ölçü, tolerans, diş veya not yok. 3B bölümünde MBD Ölçüler sekmesinden ekleyebilirsiniz", "warn");
  const n = doc().entities.length;
  renew(id).then(() => doc().space?.id === id && doc().entities.length === n && log("Modeldeki ölçü, tolerans ve notlar bu paftada zaten var; değerleri yenilendi", "result")).catch((e) => log(`Modelden alınamadı: ${e.message}`, "err"));
}, { alias: ["MODELDENAL", "MODELOLCULERI"] });
register("VIEWUPDATE", () => {
  renew().then((n) => (n ? log(`${n} görünüş güncellendi`, "result") : log("Güncellenecek görünüş yok", "warn"))).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err"));
}, { alias: ["GORUNUSGUNCELLE"] });

// What the title block took from the model (material, mass, size) follows it
function follow(id, tell) {
  const { doc: d, bodies, building } = getState(), l = layoutsOf(d).find((x) => x.id === id);
  if (building || !l || l.mech || l.part !== d.part || d.space?.id !== id || !hasViews(d.entities) || !bodies.some((b) => b.solid)) return;
  const patch = followed({ ...d.sheet, ...l.sheet }, facts(d, bodies));
  if (!patch) return;
  setSheet(patch);
  const L = fieldsOf(layoutSheet(getState().doc)).filter(([k]) => patch[k]).map(([k, n]) => `${n}: ${patch[k]}`);
  if (tell && L.length) log(`Antete modelden yazıldı: ${L.join(", ")}`, "result");
}
// A sheet that is opened after the model changed takes its views anew by itself
let seen = null, built = null;
subscribe(() => {
  const d = doc(), id = d.space?.kind === "layout" ? d.space.id : null, { bodies } = getState();
  if (id && (id !== seen || bodies !== built)) { built = bodies; setTimeout(() => follow(id, true), 400); }
  if (id === seen) return;
  seen = id;
  if (!id || !hasViews(d.entities)) return;
  const l = layoutsOf(d).find((x) => x.id === id);
  setTimeout(() => {
    if (getState().doc.space?.id !== id) return;
    if (getState().ribbon !== "teknik") setState({ ribbon: "teknik" });
    if (l.model && l.model !== stampOf(doc(), l.part)) renew().then((n) => n && log("Model değişmiş, görünüşler yenilendi", "result")).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err"));
  }, 0);
});
