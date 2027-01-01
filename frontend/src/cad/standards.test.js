import P from "./testdata/standard-shapes.json"; // own parts: a shaft with a bearing seat, a ring groove, an O-ring groove and a keyway; a plate with screw holes and a bearing recess
import { finders as DEFAULT, propose } from "./standards";

const L = (b, doc = {}) => propose([b], { features: [], ...doc }), names = (q) => q.map((x) => [x.what, x.choices[0].label]);

test("a shaft: ring groove, keyway, bearing seat and O-ring groove are read from their sizes", () => {
  const q = L(P.shaft); expect(names(q)).toEqual([["Mil kanalı", "Segman DIN 471 – 30×1,5"], ["Kama yuvası", "Kama yuvası DIN 6885 – 8×7, normal geçme (N9)"], ["Rulman yeri", "6206 rulman (30×62×16), k6"], ["Mil kanalı", "O-ring kanalı, kesit Ø2,62"]]);
  expect(q.map((x) => x.sure)).toEqual([true, true, true, false]);
});

test("a plate: screw heads, clearance holes and a bearing recess", () => {
  expect(names(L(P.plate))).toEqual([["4× Havşalı delik", "M8 silindir başlı cıvata yuvası (ISO 4762)"], ["2× Havşalı delik", "M6 havşa başlı cıvata yuvası (ISO 10642)"], ["Rulman yuvası", "6206 rulman (30×62×16), H7"], ["2× Delik", "M10 geçiş deliği (ISO 273 orta seri)"]]);
});

test("nothing is written before it is accepted; then sizes, tolerances and a note go to the model and the line goes away", () => {
  const [ring, key, seat] = L(P.shaft), doc = {}; const a = ring.choices[0].apply(doc); expect(doc).toEqual({});
  expect(a.pmi.map((e) => [e.k, e.v ?? e.text, e.tol?.code])).toEqual([["dia", 28.6, "h12"], ["dist", 1.6, "H13"], ["note", "Segman DIN 471 – 30×1,5", undefined]]);
  expect(L(P.shaft, a)).toHaveLength(3); expect(L(P.shaft, { stdNo: ring.ids })).toHaveLength(3);
  const k = key.choices[1].apply(a); expect(k.pmi.slice(3).map((e) => [e.k, e.v ?? e.text, e.tol?.code])).toEqual([["dist", 8, "P9"], ["note", "Kama yuvası DIN 6885 – 8×7, derinlik 4", undefined]]);
  // a size that is there keeps its own tolerance, one without gets it
  const f = seat.faces[0], own = (tol) => ({ pmi: [{ id: "d", k: "dia", refs: [f], v: 30, at: [0, 0, 0], tol }] });
  expect(seat.choices[0].apply(own({ t: "fit", code: "m6" })).pmi.map((e) => e.tol?.code)).toEqual(["m6", undefined]); expect(seat.choices[0].apply(own()).pmi[0]).toMatchObject({ id: "d", tol: { code: "k6" } });
});

test("a finder from elsewhere joins the list; the same hole is one line", () => {
  const hole = L(P.plate)[3], more = (b) => (b === P.plate ? [{ id: "thread:x", what: "Diş", faces: [hole.faces[0]], sure: true, choices: [{ label: "G 1/8", why: "", apply: (d) => d }] }] : []);
  const q = propose([P.plate], { features: [] }, [...DEFAULT, more]), x = q.find((e) => e.what === "Diş"); expect(x.choices.map((c) => c.label)).toEqual(["G 1/8", "M10 geçiş deliği (ISO 273 orta seri)"]); expect(x.ids).toHaveLength(2); expect(q).toHaveLength(4);
});

test("odd sizes are nothing standard", () => {
  const odd = (b, k) => ({ ...b, positions: b.positions.map((v) => v * k), bbox: b.bbox.map((v) => v * k), faces: b.faces.map((f) => ({ ...f, ...(f.r ? { r: f.r * k } : {}), p: f.p.map((v) => v * k), ...(f.ax ? { ax: { ...f.ax, o: f.ax.o.map((v) => v * k) } } : {}), ...(f.fr ? { fr: { ...f.fr, o: f.fr.o.map((v) => v * k) } } : {}) })) });
  const own = (b) => propose([b], { features: [] }, DEFAULT.slice(0, 4)).filter((q) => q.sure); // threads are close together, a chance hit is possible there
  expect(own(odd(P.shaft, 1.137))).toEqual([]); expect(own(odd(P.plate, 1.137))).toEqual([]);
});
