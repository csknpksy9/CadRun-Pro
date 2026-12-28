// Compound dies: forces, the wall of the lower punch, the rubber springs, and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { RUBBER_MOST, pushOf, wallOf } from "./diecomp";
import { circleLoop, plateLoop, toEdge, points, within } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const G = 9.80665;
const mat = (n) => material(newDoc(), n);
const poly = (...P) => P.map((p, i) => ({ t: "line", p1: p, p2: P[(i + 1) % P.length] }));
const run = (v) => solve("diecomp", { ...fresh("diecomp"), ...v }, mat);
const value = (r, l) => r.rows.find(([n]) => n.startsWith(l))[1];
const PARTS = {
  sample: {},
  ell: {
    part: {
      name: "L",
      loops: [
        poly([0, 0], [70, 0], [70, 25], [25, 25], [25, 60], [0, 60]),
        circleLoop([12, 12], 6.5),
        circleLoop([58, 12], 6.5),
        circleLoop([12, 48], 4.2),
        poly([32, 8], [44, 8], [44, 16], [32, 16]),
      ],
    },
    S: 1.5,
  },
  washer: { part: { name: "Pul", loops: [circleLoop([0, 0], 44), circleLoop([0, 0], 25)] }, S: 2 },
  thin: { part: { name: "İnce", loops: [plateLoop(24, 16, 2), circleLoop([0, 0], 4)] }, S: 0.5 },
  big: {
    part: {
      name: "Büyük",
      loops: [plateLoop(220, 140, 10), circleLoop([-80, 0], 30), circleLoop([80, 0], 30), circleLoop([0, 0], 60)],
    },
    S: 3,
  },
};

test("holes and outline are cut at once", () => {
  // washer 44/25 of 2 mm, 40 kg/mm²
  const r = run({ ...PARTS.washer, mat: "", Rm: (40 * G) / 0.8 });
  expect((value(r, "Kesme kuvveti") * 1000) / G).toBeCloseTo((44 + 25) * Math.PI * 80, -1);
  expect(value(r, "Alt çakıda en ince et")).toBeCloseTo(9.5, 1);
  expect(r.out.cop[0]).toBeCloseTo(0, 3);
  expect(r.out.cop[1]).toBeCloseTo(0, 3);
});
test("a thin wall between two edges is refused by the check", () => {
  expect(wallOf(2)).toBeGreaterThan(wallOf(1));
  const r = run({
    part: { name: "", loops: [plateLoop(60, 34, 3), circleLoop([-24, 0], 8), circleLoop([18, 0], 8)] },
    S: 2,
  });
  expect(value(r, "Alt çakıda en ince et")).toBeCloseTo(2, 1);
  expect(passes(r)).toBe(false);
  expect(
    passes(
      run({
        part: { name: "", loops: [plateLoop(60, 34, 3), circleLoop([-24, 0], 8), circleLoop([18, 0], 8)] },
        S: 2,
        wm: 1.5,
      }),
    ),
  ).toBe(true);
  expect(r.warn.join()).toMatch(/Alt çakıda/);
});
test("a part without holes and one without room for the knock-out are told", () => {
  expect(() => run({ part: { name: "", loops: [plateLoop(40, 30, 2)] } })).toThrow(/delik yok/);
  expect(() => run({ part: { name: "", loops: [circleLoop([0, 0], 30), circleLoop([0, 0], 26)] }, S: 1 })).toThrow(
    /yer kalmıyor/,
  );
});
test("the springs carry the stripping force within their travel", () => {
  expect(pushOf(40, 13.5, 0.2)).toBeGreaterThan(2 * pushOf(40, 13.5, 0.1) * 0.95);
  for (const v of Object.values(PARTS)) {
    const { pad, Ts, sl, t1 } = run(v).out;
    expect(pad.F).toBeGreaterThanOrEqual(value(run(v), "Bandı sıyırma") * 1000);
    expect((pad.pre + Ts) / pad.L0).toBeLessThanOrEqual(RUBBER_MOST);
    expect(sl[1] - Ts - pad.screw[3]).toBeGreaterThan(0);
    expect(sl[1]).toBeLessThan(t1);
  }
});
test("knock-out pins press on the part, clear of the punches", () => {
  for (const v of Object.values(PARTS)) {
    const { kicks, dk, outer, punches } = run(v).out;
    const P = points(outer);
    for (const k of kicks) {
      expect(within(k, P) && toEdge(k, P) >= dk / 2).toBe(true);
      for (const p of punches)
        if (p.d) expect(Math.hypot(k[0] - p.c[0], k[1] - p.c[1])).toBeGreaterThan((p.sh + 3 + dk) / 2);
    }
  }
});
test("each die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries(PARTS)) {
    let n = 0;
    const e = { id: "h1", kind: "diecomp", name: "K", v: { ...fresh("diecomp"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(run(v))]).toEqual([k, true]);
    for (const p of [
      "bottom",
      "lowhold",
      "lowpunch",
      "stripper",
      "rubber",
      "shoulder",
      "stop",
      "guide",
      "strip",
      "part",
      "ring",
      "ejector",
      "pierce1",
      "holder",
      "backing",
      "bridge",
      "kick",
      "rod",
      "top",
      "shank",
      "post1",
      "boltl",
      "pinl",
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});
