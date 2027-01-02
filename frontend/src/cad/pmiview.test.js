import { gctx } from "./geom";
import { annoGeom, formOf, fromForm } from "./symbols";
import { dimGeom } from "./dims";
import { drawnOn, faceUnder, itemsFor, notesOf, renewItems } from "./pmiview";
import { cureDims, drawingSheet, refit, viewSym, viewEntities } from "./views";
import { quickDims } from "./quickdim";
import { suggest, said } from "./geotol";

// A shaft of three steps along X, Ø30 × 40, Ø40 × 100, Ø30 × 40, as the server would send it
const N = 24, STEPS = [[0, 40, 15], [40, 140, 20], [140, 180, 15]];
function body() {
  const positions = [], normals = [], indices = [], faces = [];
  const ring = (x, r, n) => { const at = positions.length / 3; for (let i = 0; i < N; i++) { const a = (i * 2 * Math.PI) / N; positions.push(x, r * Math.cos(a), r * Math.sin(a)); normals.push(...(n || [0, Math.cos(a), Math.sin(a)])); } return at; };
  STEPS.forEach(([x0, x1, r], k) => { const s = indices.length, a = ring(x0, r), b = ring(x1, r); for (let i = 0; i < N; i++) { const j = (i + 1) % N; indices.push(a + i, b + i, b + j, a + i, b + j, a + j); } faces.push({ f: `s${k}`, i: 0, n: 1, t: "cylinder", r, p: [(x0 + x1) / 2, 0, r], ax: { o: [0, 0, 0], n: [1, 0, 0] }, s, c: indices.length - s }); });
  const disc = (x, r0, r, n, f) => { const s = indices.length, a = ring(x, r, n), b = ring(x, r0, n); for (let i = 0; i < N; i++) { const j = (i + 1) % N; indices.push(a + i, a + j, b + j, a + i, b + j, b + i); } faces.push({ f, i: 0, n: 1, t: "plane", p: [x, 0, (r0 + r) / 2], fr: { o: [x, 0, 0], n, x: [0, 1, 0], y: [0, 0, 1] }, s, c: indices.length - s }); };
  disc(0, 0, 15, [-1, 0, 0], "e0"); disc(40, 15, 20, [-1, 0, 0], "e1"); disc(140, 15, 20, [1, 0, 0], "e2"); disc(180, 0, 15, [1, 0, 0], "e3");
  return { id: "b", positions, normals, indices, faces, edges: [], edgeGroups: [], bbox: [0, -20, -20, 180, 20, 20] };
}
const L = (a, b) => ({ t: "line", p1: a, p2: b });
const front = () => ({ id: "front", n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], bbox: [0, -20, 180, 20], hidden: [], smooth: [], hatches: [], axes: [L([0, 0], [180, 0])], visible: [...STEPS.flatMap(([a, b, r]) => [L([a, r], [b, r]), L([a, -r], [b, -r])]), ...[[0, 15], [40, 20], [140, 20], [180, 15]].map(([x, r]) => L([x, -r], [x, r]))] });
const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), dia = (id, f, v, x, code) => ({ id, k: "dia", refs: [ref(f)], v, at: [x, 0, 40], tol: { t: "fit", code } });
const PMI = () => [dia("a", "s0", 30, 20, "k6"), dia("b", "s2", 30, 160, "k6"), { id: "l", k: "dist", refs: [ref("e0"), ref("e1")], v: 40, at: [20, 0, -40], tol: { t: "sym", up: 0.1 } }, { id: "da", k: "datum", letter: "A", refs: [ref("s0")], on: [20, 0, 15], at: [20, 0, 40] }, { id: "g", k: "gtol", rows: [{ c: "↗", v: "0,01", d: ["A"] }], refs: [ref("e1")], on: [40, 0, 18], at: [30, 0, 40] }, { id: "n", k: "note", text: "Boyanmayacak", refs: [ref("s1")], on: [90, 0, 20], at: [90, 0, 50] }];
const text = (e) => (e.type === "dim" ? dimGeom(e).text.s : e.letter || e.text || e.rows?.map((r) => [r.c, r.v, ...r.d].join(" ")).join("|"));
beforeEach(() => { gctx.anno = 1; });

test("sizes, tolerances, datums and notes of the model come to the view that shows them", () => {
  const M = { pmi: PMI(), bodies: [body()] }, r = itemsFor(M, [front()], 1, 2.5), E = r.ents.front, by = Object.fromEntries(E.map((e) => [e.pmi, e]));
  expect(r.left).toEqual([]);
  expect(Object.fromEntries(E.map((e) => [e.pmi, text(e)]))).toEqual({ a: "Ø30 k6", b: "Ø30 k6", l: "40 ±0,1", da: "A", g: "↗ 0,01 A", n: "Boyanmayacak" });
  // the datum of an axis stands on the line of its diameter, the runout points at the shoulder
  expect(by.da.p[0]).toBeCloseTo(by.a.off[0], 6); expect(Math.abs(by.da.p[1])).toBeCloseTo(15, 6); expect(by.g.p[0]).toBeCloseTo(40, 6);
  // a size that no view shows is told
  expect(itemsFor({ ...M, pmi: [...M.pmi, dia("x", "gone", 9, 0, "h6")] }, [front()], 1, 2.5).left).toEqual(["x"]);
  // with the remaining sizes: Ø40 once, and the length 40 not twice
  const all = itemsFor(M, [front()], 1, 2.5, { rest: true }).ents.front.filter((e) => e.type === "dim").map(text).sort();
  expect(all).toEqual(["(180)", "100", "40", "40 ±0,1", "Ø30 k6", "Ø30 k6", "Ø40"]);
});

test("a sheet follows the model: changed tolerance, what was erased stays away, what is gone goes, a change by hand is kept", () => {
  const got = front(), M = { pmi: PMI(), bodies: [body()], info: { notes: [{ g: "note", v: "Keskin kenarlar kırılacak" }] } }, sheet = { paper: "A3", orient: "landscape", scale: 1 }, o = [100, 200];
  const base = [...viewEntities("v1", got, o, [], 1, 1), { ...viewSym("v1", got, o, 1, { k: 1, role: "front" }) }], P = new Map([["v1", got]]), one = renewItems(base, base, P, M, { T: 2.5, sheet });
  const names = (r) => r.ents.filter((e) => e.pmi).map((e) => e.pmi).sort();
  expect(names(one)).toEqual(["a", "b", "da", "g", "l", "n", "notes"]);
  expect(one.ents.find((e) => e.pmi === "a").p1[1]).toBeCloseTo(185, 6);
  // the person erases one, moves another and writes a tolerance of their own
  const hand = one.ents.filter((e) => e.pmi !== "b").map((e) => (e.pmi === "a" ? { ...e, off: [130, 0] } : e.pmi === "l" ? { ...e, tol: { t: "sym", up: 0.5 } } : e));
  const pmi = PMI().filter((e) => e.id !== "g").map((e) => (e.id === "a" ? { ...e, tol: { t: "fit", code: "m6" } } : e.id === "l" ? { ...e, tol: { t: "sym", up: 0.2 } } : e));
  const two = renewItems(hand, hand, P, { ...M, pmi }, { T: 2.5, sheet, seen: one.seen }), get = (id) => two.ents.find((e) => e.pmi === id);
  expect(names(two)).toEqual(["a", "da", "l", "n", "notes"]); expect(two.gone).toBe(1);
  expect(text(get("a"))).toBe("Ø30 m6"); expect(get("a").off[0]).toBe(130); expect(text(get("l"))).toBe("40 ±0,5"); expect(get("da").p[0]).toBeCloseTo(130, 6);
  // a size drawn by hand takes over the tolerance instead of getting a second one beside it
  const own = [...base, { id: "own", type: "dim", kind: "linear", rotated: "v", p1: [110, 185], p2: [110, 215], off: [90, 0], pre: "Ø", vs: 1, th: 2.5 }], three = renewItems(own, own, P, { ...M, pmi: [PMI()[0]] }, { T: 2.5, sheet });
  expect(three.ents.filter((e) => e.type === "dim").map((e) => [e.id, text(e)])).toEqual([["own", "Ø30 k6"]]);
});

test("the views of a new sheet keep room for what stands around them", () => {
  const got = [front()], M = { pmi: PMI(), bodies: [body()] }, o = { id: "l", name: "R", sheet: { paper: "A3", orient: "landscape", projection: 1 }, centers: true }, base = { layers: [], settings: { dimtxt: 2.5 } }, r = drawingSheet(o, got, base, { at: (k) => itemsFor(M, got, k, 2.5), notes: () => null }), v = r.layout.entities.find((e) => e.kind === "view");
  expect(r.fits).toBe(true); expect(r.layout.items.seen.sort()).toEqual(["a", "b", "da", "g", "l", "n"]);
  const a = r.layout.entities.find((e) => e.pmi === "a"); expect(a.pv).toBe(v.view); expect(Math.abs(a.p2[1] - a.p1[1])).toBeCloseTo(30 * r.scale, 6); expect(a.p1[1] + a.p2[1]).toBeCloseTo(2 * v.p[1], 6);
});

test("tolerances that suit the picked place", () => {
  const b = body(), f = (n) => b.faces.find((x) => x.f === n), pmi = [PMI()[0], PMI()[1]], first = (n, p = pmi) => suggest(b, f(n), p)[0];
  expect(said(first("s0"))).toMatch(/^⌭ \S+ \| ↗ \S+ A-B$/); expect(first("s0").datums.map((d) => [d.letter, d.ref.f])).toEqual([["A", "s0"], ["B", "s2"]]);
  expect(said(first("s1"))).toMatch(/^↗ \S+ A-B$/); expect(said(first("e1"))).toMatch(/^↗ \S+ A-B$/);
  // datums that are there are used again
  const have = [...pmi, { id: "d", k: "datum", letter: "C", refs: [ref("s2")] }]; expect(first("s1", have).rows[0].d).toEqual(["A-C"]); expect(first("s1", have).datums.map((d) => d.letter)).toEqual(["A"]);
});

test("a click on a line of a view finds the face of the model", () => {
  const b = body(), V = { id: "v", role: "front", n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], p: [100, 200], k: 0.5 };
  expect(faceUnder([b], V, [130, 210], 1).ref.f).toBe("s1"); expect(faceUnder([b], V, [120, 209], 0.4).ref.f).toBe("e1"); expect(faceUnder([b], V, [130, 204], 1)).toBe(null);
});

test("a keyway seen from the end of the shaft has a width, no diameter", () => {
  const e = (o) => ({ view: "v", layer: "0", vs: 1, ...o }), E = [e({ id: "v:v0", type: "circle", c: [0, 0], r: 17.5 }), e({ id: "v:v1", type: "line", p1: [-6, 12.5], p2: [-6, 16.4] }), e({ id: "v:v2", type: "line", p1: [6, 12.5], p2: [6, 16.4] }), e({ id: "v:v3", type: "line", p1: [-6, 12.5], p2: [6, 12.5] }), e({ id: "v:x0a", layer: "Eksen", type: "line", p1: [-21, 0], p2: [21, 0] }), e({ id: "v:x0b", layer: "Eksen", type: "line", p1: [0, -21], p2: [0, 21] })];
  const D = quickDims(E, false, [0, 30], { mk: (d) => ({ type: "dim", th: 2.5, vs: 1, ...d }), gap: 7.5, round: () => true });
  expect(D.map(text)).toEqual(["12"]);
  // a closed one is hidden there
  const mouth = e({ id: "v:v4", type: "arc", c: [0, 0], r: 17.5, a0: Math.atan2(16.4, 6), a1: Math.atan2(16.4, -6) }), H = quickDims([...E, mouth].map((x) => (/v[123]$/.test(x.id) ? { ...x, id: x.id.replace("v:v", "v:h"), layer: "Gizli" } : x)), false, [0, 30], { mk: (d) => ({ type: "dim", th: 2.5, vs: 1, ...d }), gap: 7.5, round: () => true }); expect(H.map(text)).toEqual(["12"]);
});

test("notes and drawn signs of an opened file", () => {
  const M = { info: { notes: [{ v: "Isıl işlem" }, { v: "Isıl işlem" }], draw: [{ n: "N1", l: [[[0, 0, 0], [5, 0, 0], [5, 0, 5]]] }, { n: "N2", l: [[[0, 0, 0], [5, 0, 0], [5, 5, 0]]] }, { s: "M8", at: [0, 0, 0] }] }, marks: [{ items: [{ k: "note", text: "Kontrol et" }, { k: "pen" }] }] };
  expect(notesOf(M)).toBe("Notlar:\n1. Isıl işlem\n2. M8\n3. Kontrol et");
  const r = drawnOn(M, [{ id: "v", role: "front", n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], p: [10, 10], k: 2 }]);
  expect(r.ents.map((e) => e.pts)).toEqual([[[10, 10], [20, 10], [20, 20]]]); expect(r.left).toEqual(["draw:1"]);
});

test("a frame made by the program opens in the dialog with its values", () => {
  const e = { rows: [{ c: "⌖", v: "Ø0,1 Ⓜ", d: ["A", "B"] }, { c: "⊥", v: "0,02", d: ["A"] }], note: "4×" }, f = fromForm("fcf", formOf(e));
  expect(f.rows).toEqual(e.rows); expect(f.note).toBe("4×"); expect(annoGeom({ type: "sym", kind: "fcf", th: 2.5, p: [0, 0], q: [9, 9], ...f }).texts.length).toBeGreaterThan(5);
});

test("at every scale of the sheet every size says what the model measures", () => {
  const b = body(), M = { pmi: PMI(), bodies: [b] }, base = { layers: [], settings: { dimtxt: 2.5 } }, sizes = (E) => E.filter((e) => e.type === "dim").map(text).sort(), want = ["(180)", "100", "40", "40 ±0,1", "Ø30 k6", "Ø30 k6", "Ø40"];
  const make = (scale) => { const got = [front()]; return drawingSheet({ id: "l", name: "R", scale, sheet: { paper: "A0", orient: "landscape", projection: 1 }, centers: true }, got, base, { at: (k) => itemsFor(M, got, k, 2.5, { rest: true }), notes: () => null }).layout; };
  for (const k of [0.1, 0.2, 0.5, 1, 2, 5]) {
    const l = make(k), E = l.entities; expect(l.sheet.scale).toBe(k); expect([k, sizes(E)]).toEqual([k, want]); expect(E.filter((e) => e.type === "dim" && e.vs !== k)).toEqual([]);
    // the scale changed afterwards
    for (const n of [0.5, 1, 2, 10]) expect([k, n, sizes(refit(E, l.sheet, { ...l.sheet, scale: n }))]).toEqual([k, n, want]);
  }
});

test("a sheet saved with sizes that said their length on paper is put right when it is opened", () => {
  const got = [front()], M = { pmi: PMI(), bodies: [body()] }, l = drawingSheet({ id: "l", name: "Resim1", scale: 2, sheet: { paper: "A0", orient: "landscape", projection: 1 }, centers: true }, got, { layers: [], settings: { dimtxt: 2.5 } }, { at: (k) => itemsFor(M, got, k, 2.5, { rest: true }), notes: () => null }).layout;
  const ill = l.entities.map((e) => { if (e.type !== "dim" || e.pre || e.pmi) return e; const { vs, ...q } = e; return q; }), sizes = (E) => E.filter((e) => e.type === "dim").map(text).sort(); expect(sizes(ill)).toContain("200");
  const r = cureDims({ entities: [], layouts: [{ ...l, entities: ill }] }); expect(sizes(r.doc.layouts[0].entities)).toEqual(sizes(l.entities)); expect(r).toMatchObject({ n: 3, names: ["Resim1"] });
  const open = cureDims({ entities: ill, space: { kind: "layout", id: "l" }, layouts: [{ ...l, entities: undefined }] }); expect(sizes(open.doc.entities)).toEqual(sizes(l.entities)); expect(open.n).toBe(3);
  // one that is in order stays the same object, and a value put right by hand stays
  const ok = { entities: [], layouts: [l] }; expect(cureDims(ok).doc).toBe(ok); const hand = ill.map((e) => (e.type === "dim" && !e.vs ? { ...e, lfac: 0.5 } : e)); expect(cureDims({ entities: [], layouts: [{ ...l, entities: hand }] }).n).toBe(0);
});

test("a frame under a size follows the model: new value, one by hand kept, gone with its entry", () => {
  const got = { id: "right", n: [1, 0, 0], x: [0, 1, 0], y: [0, 0, 1], bbox: [-20, -20, 20, 20], hidden: [], smooth: [], hatches: [], axes: [], visible: [{ t: "circle", c: [0, 0], r: 20 }, { t: "circle", c: [0, 0], r: 15 }] }, o = [100, 100], sheet = { paper: "A3", orient: "landscape", scale: 1 }, P = new Map([["v1", got]]);
  const size = { ...dia("a", "s2", 30, 160, "k6"), at: [160, 30, 30] }, tol = (v) => ({ id: "g", k: "gtol", rows: [{ c: "⌖", v, d: ["A"] }], refs: [ref("s2")], on: [180, 15, 0], at: [180, 40, 0] }), M = (pmi) => ({ pmi, bodies: [body()] });
  const base = [...viewEntities("v1", got, o, [], 1, 1), { ...viewSym("v1", got, o, 1, { k: 1, role: "right" }) }], run = (E, pmi, seen = []) => renewItems(E, E, P, M(pmi), { T: 2.5, sheet, seen }), held = (r) => r.ents.filter((e) => e.pmi === "a").map((e) => (e.gt || []).map((g) => [g.pmi, g.pv, g.rows[0].v]));
  const one = run(base, [size, tol("Ø0,1")]); expect(held(one)).toEqual([[["g", "v1", "Ø0,1"]]]); expect(one.seen.sort()).toEqual(["a", "g"]); expect(one.ents.some((e) => e.kind === "fcf")).toBe(false);
  const two = run(one.ents, [size, tol("Ø0,2")], one.seen); expect(held(two)).toEqual([[["g", "v1", "Ø0,2"]]]);
  const hand = two.ents.map((e) => (e.pmi === "a" ? { ...e, gt: e.gt.map((g) => ({ ...g, rows: [{ c: "⌖", v: "Ø0,5", d: ["A"] }] })) } : e)); expect(held(run(hand, [size, tol("Ø0,3")], two.seen))).toEqual([[["g", "v1", "Ø0,5"]]]);
  expect(held(run(two.ents, [size], two.seen))).toEqual([[]]);
  // the size was there first: a new tolerance goes under it
  const late = run(base, [size]); expect(held(run(late.ents, [size, tol("Ø0,1")], late.seen))).toEqual([[["g", "v1", "Ø0,1"]]]);
});
