import { MELTS } from "./melts";
// Studies of the model: what goes to the solver, when a result is out of date, and how values become colours and words
import { curveText, material, propsOf, pullText, readCurve, readPull, readSn, stateOf, setMaterial, snText, MECH } from "./materials";
import { MATERIALS } from "./featuredefs";
import { FIXES, LOADS, OPTS, TYPES, freshStudy, itemName, loadFits, missing, patchItem, sameStamp, stampOf, studiesOf, toSolver } from "./studies";
import { at, autoScale, fieldsOf, firstFrame, follows, frameName, part, ramp, read, scaleOf, show, shown, valuesOfField } from "./results";
import { headline } from "./simreport";
import { RIBBON, MENUS, toolsOf } from "./menus";
import { newDoc } from "./store";
import { resolveName } from "./engine";
import "./commandsApp";

const BODIES = [{ id: "e1", src: "e1", name: "Gövde", solid: true, volume: 1000 }, { id: "e2", src: "e2", name: "Pim", solid: true, volume: 10 }, { id: "y", src: "y", name: "Yüzey", solid: false }];
const FACE = { f: "e1/end", i: 0, n: 1 };
const start = (type = "static", more = {}) => { const doc = { ...newDoc(), params: [{ name: "P", expr: "250" }], mats: { e1: "Çelik", e2: "Çelik" } }; return { ...doc, studies: [{ ...freshStudy(doc, type, "s1"), ...more }] }; };
const send = (d, only) => toSolver(d, BODIES, d.studies[0], only);

test("every material has values and every command of the tabs exists", () => {
  for (const n of Object.keys(MATERIALS)) { expect(MECH[n]?.E).toBeGreaterThan(0); expect(material(null, n).rho).toBe(MATERIALS[n]); }
  for (const t of ["sim", "hazirlik"]) for (const p of RIBBON[t].panels) for (const [c] of toolsOf(p)) expect([c, resolveName(c)]).toEqual([c, c]);
  for (const i of MENUS.find((m) => m.id === "analiz").items) if (i !== "-") expect(resolveName(i.c)).toBe(i.c);
  for (const D of [...Object.values(FIXES), ...Object.values(LOADS)]) expect(resolveName(D.cmd)).toBe(D.cmd);
  expect(Object.keys(OPTS).sort()).toEqual(Object.keys(TYPES).sort());
});
test("what is sent: formulas worked out, defaults filled in, surfaces and skipped items left out", () => {
  const d = start("static", { fixtures: [{ id: "f", name: "Ankastre 1", kind: "fixed", refs: [FACE] }], loads: [{ id: "l", name: "Kuvvet 1", kind: "force", refs: [FACE], v: "=P*2", how: "dir", dir: { axis: "Z" }, flip: 1 }, { id: "m", name: "Basınç 1", kind: "pressure", refs: [FACE], v: 3, skip: 1 }, { id: "h", name: "Isı", kind: "tfix", refs: [FACE], v: 90 }] });
  const { study, error } = send(d);
  expect(error).toBeUndefined();
  expect(study.loads).toEqual([{ id: "l", name: "Kuvvet 1", kind: "force", refs: [FACE], v: 500, how: "dir", dir: { axis: "Z" }, flip: 1 }]);
  expect(Object.keys(study.bodies)).toEqual(["e1", "e2"]);
  expect(study.bodies.e1).toMatchObject({ E: 210000, rho: 7.85, sy: 235 });
  expect(study.mesh).toEqual({ level: "medium", curved: true, refine: [] });
  expect(study.opts).toMatchObject({ adapt: 0, t0: 20 });
});
test("what is missing is said before anything is sent", () => {
  const d = start();
  expect(missing(d, BODIES, d.studies[0])).toEqual(["Mesnet ekleyin", "Yük ekleyin"]);
  expect(send({ ...d, mats: { e1: "Çelik" } }).error).toMatch("Pim");
  expect(send({ ...d, mats: {} }, "mesh").study.only).toBe("mesh");
  expect(toSolver({ ...d, mats: { e1: "Çelik" } }, BODIES, { ...d.studies[0], off: ["e2"] }).error).toBeUndefined();
  expect(send(start("static", { loads: [{ id: "l", name: "Yük", kind: "pressure", refs: [FACE], v: "=yok" }] })).error).toMatch("hesaplanamıyor");
  expect(send(start("static", { loads: [{ id: "l", name: "Yük", kind: "pressure", refs: [] }] })).error).toMatch("yüz seçilmemiş");
});
test("temperatures from a heat study come along", () => {
  let d = start("static", { opts: { heat: "h1" } });
  expect(send(d).error).toMatch("silinmiş");
  d = { ...d, studies: [...d.studies, { ...freshStudy(d, "thermal", "h1"), loads: [{ id: "t", name: "Sıcak", kind: "tfix", refs: [FACE], v: 90 }] }] };
  expect(send(d).study.thermal).toMatchObject({ type: "thermal", loads: [{ kind: "tfix", v: 90 }] });
});
test("a result is out of date when something it stands on changes, and only then", () => {
  const d = start("static", { loads: [{ id: "l", name: "a", kind: "pressure", refs: [FACE], v: 1 }] }), was = stampOf(d, d.studies[0]);
  const other = { ...d, layers: [], studies: d.studies.map((s) => ({ ...s, name: "Başka" }))};
  expect(sameStamp(was, stampOf(other, other.studies[0]))).toBe(true);
  const n = patchItem(d, "s1", "loads", "l", { v: 2 });
  expect(sameStamp(was, stampOf(n, n.studies[0]))).toBe(false);
  const m = setMaterial(d, "Çelik", { sy: 300 });
  expect(sameStamp(was, stampOf(m, m.studies[0]))).toBe(false);
  expect(material(m, "Çelik")).toMatchObject({ sy: 300, E: 210000 });
});
test("studies belong to the part they were made in, and names stay apart", () => {
  const d = start(), p = { ...d, part: "p1" };
  expect(studiesOf(p)).toEqual([]);
  expect(freshStudy(p, "static", "x")).toMatchObject({ part: "p1", name: "Statik dayanım 2" });
  expect(itemName({ loads: [{ name: "Kuvvet 1" }] }, "loads", "Kuvvet")).toBe("Kuvvet 2");
  expect([loadFits("static", "force"), loadFits("thermal", "force"), loadFits("thermal", "conv")]).toEqual([true, false, true]);
});
test("fatigue curves are read and written", () => {
  expect(readSn("1000 324; 1e6 180")).toEqual([[1000, 324], [1e6, 180]]);
  expect(readSn("1000 100; 1e6 180")).toBeNull();
  expect(readSn("abc")).toBeNull();
  expect(readSn(snText(MECH["Çelik"].sn))).toEqual(MECH["Çelik"].sn);
});
test("results: fields, colours and enlargement", () => {
  const b = (T, a) => btoa(String.fromCharCode(...new Uint8Array(new T(a).buffer)));
  const r = read({ type: "static", nodes: 3, pos: b(Float32Array, [0, 0, 0, 100, 0, 0, 0, 0, 0]), tri: b(Uint32Array, [0, 1, 2]), rim: b(Uint32Array, [0, 1]), lines: b(Uint32Array, [0, 1]), body: b(Uint8Array, [0, 0, 0]), disp: b(Float32Array, [0, 0, 0, 0, 0.3, 0.4, 0, 0, 0]), fields: { vm: b(Float32Array, [0, 50, 100]), fos: b(Float32Array, [1e6, 5, 2.5]), press: b(Float32Array, [NaN, NaN, NaN]) } });
  expect(fieldsOf(r)).toEqual(["vm", "fos", "disp", "ux", "uy", "uz"]);
  expect([...valuesOfField(r, "disp")].map((v) => +v.toFixed(4))).toEqual([0, 0.5, 0]);
  expect(scaleOf(r, "vm", 0)).toEqual({ lo: 0, hi: 100, log: false });
  expect(scaleOf(r, "fos", 0)).toEqual({ lo: 2.5, hi: 10, log: false });
  expect(scaleOf(r, "vm", 0, { hi: 60 }).hi).toBe(60);
  expect(autoScale(r, 0)).toBe(10);
  const s = { lo: 1, hi: 1e6, log: true };
  expect(part(1e3, s)).toBeCloseTo(0.5); expect(at(0.5, s)).toBeCloseTo(1e3);
  expect(ramp("classic", 12)[0]).toEqual([36, 56, 184]); expect(ramp("classic", 12, true)[11]).toEqual([36, 56, 184]);
  expect([show(1234.567), show(0.00001234), shown("life", 1e12), shown("fos", 1e6)]).toEqual(["1235", "1,23e-5", "sonsuz", "∞"]);
});
test("a fall needs no supports or loads, and sends only what counts", () => {
  const d = start("drop", { opts: { how: "speed", speed: "=P/50" } });
  expect(missing(d, BODIES, d.studies[0])).toEqual([]);
  expect(send(d).study).toMatchObject({ type: "drop", fixtures: [], loads: [], opts: { how: "speed", speed: 5, way: "-z" } });
  expect(send(d).study.opts.height).toBeUndefined();
});
test("friction goes along only where it is worked out", () => {
  const pairs = [{ id: "p", name: "Temas 1", kind: "contact", refs: [FACE], mu: 0.2 }], more = { contact: "contact", mu: 0.15, pairs };
  expect(send(start("static", more)).study).toMatchObject({ mu: 0.15, pairs: [{ mu: 0.2 }] });
  const s = send(start("fatigue", more)).study;
  expect([s.mu, s.pairs[0].mu]).toEqual([undefined, undefined]);
});
test("shells take surfaces in and leave out what they can not do", () => {
  const B = [...BODIES.slice(0, 2), { ...BODIES[2], faces: [{}] }], d = start("static", { off: ["e1", "e2"], opts: { shell: 1, thick: 2, plastic: 1 } });
  const { study } = toSolver({ ...d, mats: { y: "Çelik" } }, B, d.studies[0]);
  expect(study).toMatchObject({ shell: 1, thick: 2 });
  expect(Object.keys(study.bodies)).toEqual(["y"]);
  expect(study.opts.plastic).toBeUndefined();
  const solid = start("static", { opts: { plastic: 1 } });
  expect(send(solid).study.opts).toMatchObject({ plastic: 1, steps: 0 });
  expect(send(solid).study.shell).toBeUndefined();
});
test("hardening curves are read and written", () => {
  expect(readCurve("0 235; 2 300; 15,5 360")).toEqual([[0, 235], [0.02, 300], [0.155, 360]]);
  expect([readCurve("1 235; 2 300"), readCurve("0 300; 2 200"), readCurve("x")]).toEqual([null, null, null]);
  expect(readCurve(curveText([[0, 235], [0.02, 300]]))).toEqual([[0, 235], [0.02, 300]]);
  for (const m of Object.values(MECH)) if (m.sy && m.su > m.sy) expect(m.el).toBeGreaterThan(0);
});
test("frames of a growing load and of a fall", () => {
  const r = { type: "static", summary: { full: 1, vm: 1, disp: 1, reached: false, share: 0.42, peeq: 0.01, yielded: 0.2, left: 0.3, fos: 1.2 }, frames: [{ value: 0.5 }, { value: 1 }, { value: 0 }] };
  expect([follows(r), firstFrame(r)]).toEqual([true, 1]);
  expect(r.frames.map((f, i) => frameName("static", f, i))).toEqual(["yük: %50", "yük: %100", "yük kaldırıldı"]);
  expect(frameName("drop", { value: 0.25 }, 0)).toBe("0,25 ms");
  expect(headline(r).map((q) => q[1])).toEqual(["1", "1", "%42", "%1", "%20", "0,3", "1,2"]);
});
test("members as beams: what does not belong to them stays out", () => {
  const hold = { id: "f", name: "Dönebilen uç 1", kind: "pin", refs: [FACE] }, load = { id: "l", name: "Yük", kind: "force", refs: [FACE], v: 10 };
  const bolt = { id: "c", name: "Cıvata 1", refs: [FACE], g: "8.8", how: "part", part: 70 };
  const d = start("static", { fixtures: [hold], loads: [load], bolts: [bolt], opts: { beam: true } });
  const { study, error } = send(d);
  expect(error).toBeUndefined();
  expect(study.beam).toBeTruthy();
  expect(study.bolts || []).toEqual([]);
  expect(study.fixtures[0].kind).toBe("pin");
  expect(send(start("static", { fixtures: [hold], loads: [load] })).error).toMatch("kiriş");
});
test("bolts go along in a static study, and drawings from before them still work", () => {
  const base = { fixtures: [{ id: "f", name: "A", kind: "fixed", refs: [FACE] }], loads: [{ id: "l", name: "Yük", kind: "force", refs: [FACE], v: 10 }] };
  const bolt = { id: "c", name: "Cıvata 1", refs: [FACE], d: "=P/25" };
  expect(send(start("static", { ...base, bolts: [bolt] })).study.bolts).toMatchObject([{ id: "c", name: "Cıvata 1", refs: [FACE], d: 10 }]);
  expect(send(start("static", { ...base, bolts: [{ ...bolt, skip: true }] })).study.bolts || []).toEqual([]);
  const old = start("static", base);
  delete old.studies[0].bolts;
  expect(send(old).error).toBeUndefined();
});
test("rubber has its own values, and ready materials name their source", () => {
  const m = material(null, "NBR kauçuk (70 Shore A)");
  expect(propsOf(m).map(([k]) => k)).toContain("shore");
  expect(propsOf(material(null, "Çelik")).map(([k]) => k)).not.toContain("shore");
  expect(readPull(pullText([[0.2, 0.5], [1, 1.6], [2, 2.7]]))).toEqual([[0.2, 0.5], [1, 1.6], [2, 2.7]]);
  expect(readPull("20 0,5; 100 1,6; 200 2,7")).toEqual([[0.2, 0.5], [1, 1.6], [2, 2.7]]);
  expect(stateOf(null, "Çelik")).toMatch("S235");
  expect(stateOf({ matprops: { Çelik: { sy: 240 } } }, "Çelik")).toMatch("bu çizimde");
  expect(stateOf(null, "Pirinç")).toBe(null);
});
test("every plastic in the list has all its values, in a sensible order of temperatures", () => {
  for (const m of Object.values(MELTS)) {
    for (const k of ["n", "tau", "D1", "D2", "A1", "A2", "Tn", "k", "cp", "rho", "melt", "wall", "eject"]) expect(m[k]).toBeGreaterThan(0);
    expect(m.wall < m.eject && m.eject < m.Tn && m.Tn < m.melt && m.n < 1).toBe(true);
    const K = m.melt + 273.15, e0 = m.D1 * Math.exp((-m.A1 * (K - m.D2)) / (m.A2 + K - m.D2)), e = e0 / (1 + ((e0 * 1000) / m.tau) ** (1 - m.n));
    expect(e > 30 && e < 600).toBe(true); // Pa s at 1000 1/s: usual for injection moulding
  }
});
test("flow through a part: openings only, the fluid in one piece, no material needed", () => {
  const loads = [{ id: "a", name: "Giriş", kind: "inlet", refs: [FACE], how: "v", v: 2 }, { id: "b", name: "Çıkış", kind: "outlet", refs: [FACE] }], d = { ...start("flow", { loads }), mats: {} };
  expect(loadFits("flow", "inlet") && loadFits("flow", "outlet")).toBe(true);
  expect(loadFits("static", "inlet") || loadFits("fill", "outlet") || loadFits("flow", "force") || loadFits("flow", "gate")).toBe(false);
  expect(missing(d, BODIES, { ...d.studies[0], loads: [] })).toEqual(["Akış girişi ekleyin", "Akış çıkışı ekleyin"]);
  expect(missing(d, BODIES, d.studies[0])).toEqual([]);
  const { study, error } = send({ ...d, studies: [{ ...d.studies[0], opts: { fluid: "own", mu: 5 } }] });
  expect(error).toBeUndefined();
  expect(study.opts).toMatchObject({ mat: { rho: 998, mu: 5 }, rough: 1.5, mode: "auto" }); expect(study.opts.rho).toBeUndefined();
  expect(study.loads.map((q) => q.kind)).toEqual(["inlet", "outlet"]); expect(study.loads[0].v).toBe(2);
});
test("filling of a mould: gates only, the plastic in one piece, no material of the body needed", () => {
  const gate = { id: "g", name: "Yolluk girişi 1", kind: "gate", x: 1, y: 0, z: 2, d: 3 }, d = { ...start("fill", { loads: [gate, { id: "l", name: "Kuvvet", kind: "force", refs: [FACE], v: 1 }] }), mats: {} };
  const { study, error } = send(d);
  expect(error).toBeUndefined();
  expect(study.loads).toEqual([gate]);
  expect(study.fixtures).toEqual([]);
  expect(study.opts).toMatchObject({ melt: 240, wall: 60, most: 120, time: 0, way: "z", rlen: 0, eject: 89, hold: 0, htime: 0, mat: { n: 0.23, Tn: 130, Ts: 102 } });
  expect(send({ ...d, studies: [{ ...d.studies[0], opts: { plastic: "pp" } }] }).study.opts.mat).toMatchObject({ n: 0.34, al: 0, be: 0 }); // no proven values: no shrinkage
  expect(study.opts.rdia).toBeUndefined();
  expect(send({ ...d, studies: [{ ...d.studies[0], opts: { rlen: 80 } }] }).study.opts).toMatchObject({ rlen: 80, rdia: 6 });
  expect(study.opts.n).toBeUndefined();
  expect(send({ ...d, studies: [{ ...d.studies[0], opts: { plastic: "own", n: 0.5, melt: "=P" } }] }).study.opts).toMatchObject({ melt: 250, mat: { n: 0.5, tau: 99253 } });
  expect(missing(d, BODIES, d.studies[0])).toEqual([]);
  expect(missing(d, BODIES, { ...d.studies[0], loads: [] })).toEqual(["Yolluk girişi ekleyin"]);
  expect(loadFits("static", "gate") || loadFits("fill", "force") || loadFits("thermal", "gate")).toBe(false);
});
test("casting of metal: the alloy in one piece, the usual values of the way of casting unless the user gives others", () => {
  const gate = { id: "g", name: "Yolluk girişi 1", kind: "gate", x: 1, y: 0, z: 2, d: 12 }, d = { ...start("cast", { loads: [gate] }), mats: {} }, opts = (o) => send({ ...d, studies: [{ ...d.studies[0], opts: o }] }).study.opts;
  expect(opts({})).toMatchObject({ process: "sand", pour: 710, wall: 25, h: 1000, flow: "auto", down: "-z", mat: { Tl: 614, beta: 5 }, rule: { root: 2 } });
  expect(opts({ process: "die", alloy: "alsi9cu3" })).toMatchObject({ pour: 660, wall: 200, rule: { K: 0.0346 } });
  expect(opts({ process: "die", alloy: "az91", wall: 230 })).toMatchObject({ pour: 640, wall: 230, rule: { K: 0.0252 } });
  expect(opts({ alloy: "own", L: 400, flow: "sprue", head: 200, base: 18 })).toMatchObject({ mat: { L: 400, Tl: 614 }, head: 200, base: 18 });
  expect(opts({}).Tl).toBeUndefined();
  expect(missing(d, BODIES, { ...d.studies[0], loads: [] })).toEqual(["Yolluk girişi ekleyin"]);
});
