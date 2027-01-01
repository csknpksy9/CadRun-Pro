import { CASTS, METALS, channel, edgeAt, fillTime, overflowShare, sprue } from "./cast";
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { MOULDSAMPLE } from "./mould";
import { newDoc } from "./store";

const run = (v = {}) => solve("diecast", { ...fresh("diecast"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
const ring = Array.from({ length: 72 }, (_, i) => [
  35 * Math.cos((i * Math.PI) / 36),
  35 * Math.sin((i * Math.PI) / 36),
]);
const CUP = {
  ...MOULDSAMPLE,
  box: [-35, -35, 0, 35, 35, 40],
  V: 27600,
  A: 23000,
  proj: 3848,
  s: 2.5,
  sm: 2.4,
  cores: [37.5],
  gate: { x: -35, s: 1 },
  outline: [ring, ring.map((c) => c.map((x) => (x * 32.5) / 35))],
};
const HOLE = { way: 1, y0: -8, y1: 8, top: 18, in: 28, out: 30 };
const SIDED = { ...MOULDSAMPLE, slides: [HOLE], across: { y: MOULDSAMPLE.box[1], s: 1 } };
const PAIR = { ...SIDED, slides: [HOLE, { ...HOLE, way: -1, y0: -3, y1: 13 }] };
const PLATE = {
  ...MOULDSAMPLE,
  box: [-20, -15, 0, 20, 15, 12],
  outline: [
    [
      [-20, -15],
      [20, -15],
      [20, 15],
      [-20, 15],
    ],
  ],
  gate: { x: -20, s: 1 },
  proj: 1200,
  V: 4000,
  pins: [
    [-10, -6, 0, 6],
    [10, 6, 0, 6],
    [-10, 6, 0, 6],
    [10, -6, 0, 6],
    [0, 0, 0, 6],
    [0, -8, 0, 5],
    [0, 8, 0, 5],
  ],
};
const CASES = {
  four: { n: "4" },
  zinc6: { part: PLATE, n: "6", metal: "ZP5" },
  slide: { part: SIDED },
  slides: { part: PAIR },
  hydslide: { part: PAIR, drive: "hyd" },
  zinchydslide: { part: SIDED, metal: "ZP5", drive: "hyd", ph: 160 },
  zincslide: { part: PAIR, metal: "ZP5" },
  one: {},
  two: { n: "2" },
  cup: { part: CUP },
  cup2: { part: CUP, n: "2" },
  zinc: { metal: "ZP5" },
  zinc2: { metal: "ZP3", n: "2" },
  zincup: { part: CUP, metal: "ZP5", n: "2" },
  high: { face: "high", metal: "43400" },
};

test("fill time, overflows and runners follow the published values", () => {
  // the worked example of the source: 2 mm wall, 660, 590 and 200 °C; there 20 % solid metal gives 29 ms
  const q = { ...METALS[46000], S: [[99, 20]] };
  expect(fillTime(q, 2).t).toBeCloseTo(0.0295, 3);
  expect(overflowShare(0.9, true)).toBe(1.5);
  expect(overflowShare(1.8, false)).toBe(0.25);
  expect(overflowShare(1.55, true)).toBeCloseTo(0.75, 9);
  expect(overflowShare(6, true)).toBe(0.25);
  const { h, w } = channel(100);
  expect(w).toBeCloseTo(2 * h, 9);
  expect((w - h * Math.tan(Math.PI / 18)) * h).toBeCloseTo(100, 6); // area of the trapezoid with walls of 10°
});
test("the edge of an outline is found from both sides", () => {
  const P = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  expect(edgeAt(P, 5)).toEqual([0, 10]);
  expect(edgeAt(P, 11)).toBeNull();
});
test("gate, press and plunger belong together", () => {
  const r = run();
  const c = r.out.cast;
  expect(row(r, "Yolluk ağzında hız")[1]).toBeCloseTo(40, 1);
  expect(r.out.press * 1000).toBeGreaterThanOrEqual(1.2 * r.out.F);
  expect(r.out.F).toBeGreaterThan(50 * MOULDSAMPLE.proj); // runner, overflows and biscuit count too
  expect(c.Ds).toBeGreaterThan(c.D + 20);
  expect(row(run({ n: "2" }), "Bir baskının metali")[1]).toBeGreaterThan(row(r, "Bir baskının metali")[1]);
  expect(row(run({ vg: 30 }), "Yolluk ağzında hız")[1]).toBeCloseTo(30, 1);
  expect(row(run({ Pm: 100 }), "Açma kuvveti")[1]).toBeCloseTo(2 * row(r, "Açma kuvveti")[1], 6);
});
test("the sleeve lies below the castings and nothing meets a cooling hole", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { out: o } = run(v);
    const c = o.cast;
    // the metal comes along X, or along Y between slides
    const [at, from, len, wide] = o.slide
      ? [c.y, o.box[1] - o.shift[1], o.b, o.a]
      : [c.x, o.box[0] - o.shift[0], o.a, o.b];
    expect([k, at + c.Ds / 2 < from]).toEqual([k, true]);
    expect([k, at - c.Ds / 2 > -len / 2 + 10, wide / 2 > c.Ds / 2 + 10]).toEqual([k, true, true]);
    expect([k, o.pins.length]).toEqual([k, o.pinD.length]);
    o.pins.forEach(([x, y], i) => {
      for (const w of o.cool) expect([k, i, Math.abs(x - w) >= o.pinD[i] / 2 + o.d / 2 + 2.9]).toEqual([k, i, true]);
      expect([k, i, Math.abs(x) + o.pinD[i] / 2 < o.a / 2, Math.abs(y) + o.pinD[i] / 2 < o.b / 2]).toEqual([
        k,
        i,
        true,
        true,
      ]);
    });
    for (const w of o.coolUp || o.cool) expect([k, Math.abs(w - c.x) > c.Ds / 2 + o.d / 2]).toEqual([k, true]);
  }
});
test("slides stand clear of the metal and their heels add to the opening force", () => {
  const [r, plain] = [run({ part: PAIR }), run({ part: { ...SIDED, slides: [] } })];
  const { slide: g, cast: c, out } = { ...r.out, out: r.out };
  expect(g.faces.map((f) => f.u)).toEqual([1, -1]);
  // 12 MPa on the nose of 16.1 × 18.1 mm round about, 2 mm deep, with 1° of draft; and 100 N
  const k = out.k ** 3;
  expect(g.Q).toBeGreaterThan(100);
  expect(g.be).toBeCloseTo(g.al + 3, 9);
  expect(g.push).toBeCloseTo(16 * 18 * out.k ** 2 * c.P, 3);
  expect(out.F).toBeGreaterThan(
    2 * g.push * Math.tan((g.be * Math.PI) / 180) + c.P * plain.out.part.proj * k ** (2 / 3),
  );
  for (const f of g.faces) {
    expect(Math.abs(f.x)).toBeCloseTo(out.a / 2, 9);
    expect(Math.abs(f.y - c.y) > g.half + 2 || Math.abs(f.x) > c.Ds / 2).toBe(true);
  }
  expect(plain.out.slide).toBeFalsy();
  // all the metal lies along Y: the sleeve below, the overflows above
  const Y = c.metal.flatMap((m) => (m.P || []).map((p) => p[1]));
  expect(Math.min(...Y)).toBeLessThan(MOULDSAMPLE.box[1]);
  expect(Math.max(...Y)).toBeGreaterThan(MOULDSAMPLE.box[4]);
});
test("what cannot be cast is said", () => {
  expect(() => run({ part: { ...MOULDSAMPLE, side: 2 } })).toThrow(/yan maçalarla çıkmayan 2 yer/);
  expect(() => run({ part: SIDED, n: "2" })).toThrow(/tek gözlüdür/);
  expect(() => run({ part: { ...SIDED, across: undefined } })).toThrow(/yeniden okuyun/);
  const wide = { ...HOLE, y0: -90, y1: 90, top: 60, in: 0 };
  expect(() => run({ part: { ...SIDED, slides: [wide] } })).toThrow(/Ø80/);
  expect(() => run({ part: { ...SIDED, slides: [wide] }, drive: "pin" })).toThrow(/hidrolik/);
  expect(() => run({ part: { ...MOULDSAMPLE, gate: null } })).toThrow(/yolluğun gireceği/);
  expect(() => run({ s: 0.3 })).toThrow(/Et kalınlığı/);
  expect(() => run({ Pm: 300 })).toThrow(/Döküm basıncı/);
  expect(CASTS.diecast.group).toBe("kalip");
});
test("the die is complete and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "diecast", name: "K", v: { ...fresh("diecast"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const w = withProject(d, e, spec, (x) => `${x}${++n}`);
    const names = w.doc.features.map((f) => f.name).join("|");
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(w.doc.features))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    const [cold, warm] = [
      ["Döküm kovanı", "Piston ucu"],
      ["Yolluk konisi", "Yolluk burcu", "Su perdesi"],
    ];
    const zinc = k.startsWith("zin");
    if (k.includes("slide"))
      for (const what of ["Yan maça", v.drive ? "Blok silindir" : "Eğik pim", "Kilit takozu", "Kılavuz çıta"])
        expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    for (const what of ["Erkek lokma", "Dişi lokma", ...(zinc ? warm : cold), "İtici pim", "dağıtıcısıyla"])
      expect([k, what, names.includes(what)]).toEqual([k, what, true]);
    for (const not of [...(zinc ? cold : warm), "Merkezleme bileziği"])
      expect([k, names.includes(not)]).toEqual([k, false]);
  }
});

test("the sprue for zinc leaves the metal enough room at every height", () => {
  for (const [A, L] of [
    [20, 60],
    [60, 53],
    [150, 110],
  ]) {
    const h = sprue(A, L);
    for (let x = 0; x <= h.hs; x++) {
      const [R, r] = [h.Rb - ((h.Rb - h.r0) * x) / L, h.rb - ((h.rb - h.rt) * x) / h.hs];
      expect([A, x, Math.PI * (R * R - r * r) >= 1.05 * A]).toEqual([A, x, true]);
    }
    expect(h.rb - h.db / 2).toBeGreaterThanOrEqual(3.4); // steel round the water
    expect(h.rb).toBeGreaterThan(h.rt + 1);
  }
});
test("zinc is cast from a hot chamber: no plunger, thin gates, short cycle", () => {
  const [r, al] = [run({ metal: "ZP5" }), run()];
  const h = r.out.cast.hot;
  expect(row(r, "Piston ve kovan")).toBeUndefined();
  expect(row(al, "Yolluk burcu")).toBeUndefined();
  expect(row(r, "Çevrim")[1]).toBeLessThan(row(al, "Çevrim")[1]);
  expect(row(r, "Bir parça")[1] / row(al, "Bir parça")[1]).toBeCloseTo(6.76 / 2.65, 1);
  expect(row(r, "Dolum süresi")[1]).toBeGreaterThan(5);
  expect(row(r, "Dolum süresi")[1]).toBeLessThan(50); // the range of the source for zinc
  expect(r.out.travel).toBeGreaterThan(h.hs);
  expect(r.out.metal).toBe("Zamak (çinko)");
  // the water under the spreader misses the pins and the return pins
  for (const v of [{ metal: "ZP5" }, { metal: "ZP3", n: "2" }]) {
    const { out: o } = run(v);
    o.pins.forEach(([x], i) => expect(Math.abs(x - o.cast.x) > o.pinD[i] / 2 + o.d / 2).toBe(true));
    o.back.forEach(([x]) => expect(Math.abs(x - o.cast.x) > o.rp / 2 + o.d / 2).toBe(true));
  }
});
test("four and six castings in a row share a runner that narrows behind each of them", () => {
  for (const [n, v] of [
    [4, { part: PLATE }],
    [6, {}],
    [6, { part: PLATE }],
    [6, { part: PLATE, metal: "ZP5" }],
  ]) {
    const r = run({ ...v, n: String(n) });
    const { out: o } = r;
    const bars = o.cast.metal.filter(
      (c) => c.t === "prism" && c.P.length === 4 && Math.abs(c.P[0][1] - c.P[2][1]) > o.cast.pitch,
    );
    const steps = bars.map((c) => ({ h: -c.h, to: Math.max(...c.P.map((q) => q[1])) }));
    steps.sort((a, b) => a.to - b.to);
    expect(steps).toHaveLength(n / 2);
    for (let i = 1; i < steps.length; i++) expect(steps[i].h).toBeLessThanOrEqual(steps[i - 1].h);
    if (!v.part) expect(steps.at(-1).h).toBeLessThan(steps[0].h);
    expect(steps.at(-1).to).toBeGreaterThan((n - 1) * o.cast.pitch);
    expect(o.b).toBeCloseTo(n * o.cast.pitch, 6);
    expect(o.L).toBeGreaterThan(o.b + 40);
    expect(row(r, "Bir baskının metali")[1]).toBeGreaterThan(n * row(r, "Bir parça")[1]);
    expect(row(r, "Saatte")[1]).toBe(Math.floor((3600 / o.cycle) * n));
  }
  expect(() => run({ n: "6", part: { ...MOULDSAMPLE, box: [-60, -90, 0, 60, 90, 30] } })).toThrow(/796×896/);
});
