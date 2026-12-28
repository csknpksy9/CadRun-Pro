// Curling dies: the flat length, the force, the first bend in the one-sided die and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { CURLSAMPLE, curlForce, neutral } from "./diecurl";
import { isCurl, waysOf, zone } from "./diebend";
import { circleLoop, plateLoop } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v, kind = "diecurl") => solve(kind, { ...fresh(kind), ...v }, mat);
const rad = (a) => (a * Math.PI) / 180;
const part = (w, h, S, r, a, up, ...H) => {
  const x = w / 2 - zone(rad(a), r, S) / 2;
  return {
    S,
    part: {
      name: "Menteşe",
      bends: 1,
      loops: [plateLoop(w, h, 0), ...H.map(([p, q, d]) => circleLoop([p, q], d))],
      folds: [{ p1: [x, -h / 2], p2: [x, h / 2], angle: a, r, up }],
    },
  };
};
const CASES = {
  sample: { S: 1, part: CURLSAMPLE },
  small: part(35, 30, 0.5, 1.5, 270, true),
  big: part(160, 300, 2, 8, 300, false, [-40, 0, 10]),
  thick: part(120, 80, 3, 6, 290, true),
  half: part(70, 50, 1.5, 5, 200, true),
};

test("the rolled length follows the neutral line of the source, the force its formula", () => {
  expect(neutral(9, 3) * rad(300)).toBeCloseTo(39.27, 1);
  expect(neutral(3.2, 2)).toBeCloseTo(2.4, 6); // examples 40 and 39
  expect(curlForce(360, 60, 1, 3.5, 0.1)).toBeCloseTo((360 * 60) / (4 * 3.5 * 0.9), 6);
});
test("only an edge that ends in its bend is a curl", () => {
  expect(isCurl(CURLSAMPLE, 0, 1)).toBe(true);
  const f = CURLSAMPLE.folds[0];
  const shifted = { ...CURLSAMPLE, folds: [{ ...f, p1: [f.p1[0] - 8, f.p1[1]], p2: [f.p2[0] - 8, f.p2[1]] }] };
  expect(isCurl(shifted, 0, 1)).toBe(false);
  expect(waysOf(shifted, 1)).toEqual([]);
  expect(() => run({ part: shifted })).toThrow(/yuvarlatılmış kenar yok/);
  expect(() => run(part(60, 40, 3, 4, 330, true))).toThrow(/kendi koluna/);
});
test("the edge is first bent square in the one-sided die, formed at the foot of its jaw", () => {
  for (const [k, v] of Object.entries(CASES)) {
    expect([k, waysOf(v.part, v.S).map((w) => w.kind)]).toEqual([k, ["L"]]);
    const r = run(v, "diebend");
    const { F, g } = r.out;
    const b = Math.max(...r.out.loops[0].flatMap((c) => (c.t === "line" ? [c.p1[0], c.p2[0]] : [])));
    expect([k, passes(r)]).toEqual([k, true]);
    expect(F[0].angle).toBe(90);
    expect(b - F[0].x).toBeCloseTo(zone(Math.PI / 2, F[0].r, v.S) / 2, 1);
    expect(g.foot).toBeCloseTo(F[0].r + v.S, 9);
  }
});
test("the punch, the slot and the blocks fit the sheet", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    expect([k, o.xf - o.S]).toEqual([k, expect.closeTo(0.1, 6)]);
    expect(o.zA).toBeLessThan(o.zc - o.R);
    expect(o.zA - o.hf).toBeGreaterThan(5);
    expect(o.W).toBeGreaterThanOrEqual(2 * o.R + 8);
    expect(o.Hb).toBeGreaterThan(o.zc + o.stroke + o.R);
    expect(o.zc + o.Hp).toBeGreaterThan(o.Hb);
    expect(o.lip).toBeGreaterThanOrEqual(0.3 - 1e-9);
  }
});
test("each die is complete and passes its checks", () => {
  for (const [k, v] of Object.entries(CASES))
    for (const kind of ["diecurl", "diebend"]) {
      let n = 0;
      const e = { id: "h1", kind, name: "K", v: { ...fresh(kind), ...v }, at: [0, 0, 0] };
      const d = { ...newDoc(), mech: [e] };
      const r = run(v, kind);
      const q = projectFor(d, e);
      const K = q.parts.map((p) => p.key);
      const w = withProject(d, e, q, (x) => `${x}${++n}`);
      expect([k, passes(r)]).toEqual([k, true]);
      for (const p of kind === "diecurl"
        ? [
            "bottom",
            "rear",
            "front",
            "punch",
            "backing",
            "top",
            "shank",
            "rest",
            "gauge",
            "part",
            "post1",
            "boltl",
            "pinl",
          ]
        : ["jawr", "jawl", "pad", "punch", "part"])
        expect([k, p, K.includes(p)]).toEqual([k, p, true]);
      expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
      expect(JSON.stringify(r.figure || {})).not.toMatch(/null|NaN/);
      for (const p of q.parts)
        if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    }
});
