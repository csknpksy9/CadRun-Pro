import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { MOULDSAMPLE } from "./mould";
import { newDoc } from "./store";
import { BASIN, QUICK, pouring, programme } from "./tilt";
import { seats } from "./tiltmodel";

const run = (v = {}) => solve("tilt", { ...fresh("tilt"), ...v }, (q) => material(newDoc(), q));
const row = (r, name) => r.rows.find((c) => c[0] === name);
const x = Math.max(...MOULDSAMPLE.outline[0].map((c) => c[0]));
const HOLED = (way) => ({ ...MOULDSAMPLE, slides: [{ way, y0: -7, y1: 9, top: 14, in: x - MOULDSAMPLE.s, out: x }] });
const CASES = {
  one: {},
  thick: { s: 5 },
  side: { up: "x", metal: "44200" },
  level: { raise: 20, t: 12 },
  holed: { part: HOLED(1), s: 4 },
  turned: { part: HOLED(-1), s: 4 },
};

test("no metal enters before the die moves, and all of it is in when the die stands", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { path, L, W, lip, top } = run(v).out.tilt;
    const o = run(v).out;
    const all = (o.mass * 1e6) / o.q.rho;
    expect([k, path[0].a, path[0].V]).toEqual([k, -(v.raise ?? 10), 0]);
    expect(path.at(-1).a).toBe(90);
    expect(path.at(-1).V / all).toBeGreaterThan(0.95);
    path.slice(1).forEach((c, i) => expect(c.V).toBeGreaterThanOrEqual(path[i].V));
    // the basin holds it at the start: below the lip, over the sloping floor
    const held =
      (W * L * L * (Math.tan((BASIN.fall * Math.PI) / 180) + Math.tan(((v.raise ?? 10) * Math.PI) / 180))) / 2;
    expect(held).toBeGreaterThanOrEqual(1.1 * all - 1e-6);
    expect(top).toBeGreaterThan(lip + L * Math.tan(((v.raise ?? 10) * Math.PI) / 180) + 14);
  }
});
test("a box fills as its volume says", () => {
  // a shallow box behind the lip: full once the die is upright, and the level stands where the metal left over puts it
  const V = 40 * 40 * 100;
  const boxes = [{ y0: -100, y1: 0, z0: -20, z1: 20, V }];
  const path = pouring({ boxes, lip: -20, cup: { L: 80, W: 60, top: 200 }, V: V * 0.5, raise: 10 });
  const end = path.at(-1);
  expect(end.V / (V * 0.5)).toBeCloseTo(1, 1);
  expect(end.fall).toBeGreaterThan(40);
  expect(end.fall).toBeLessThan(60); // half full when upright
});
test("the programme takes the time asked for and never tilts too fast", () => {
  const r = run();
  for (const t of [4, 10, 40]) {
    const S = programme(r.out.tilt.path, t);
    expect(S.reduce((g, c) => g + c.t, 0)).toBeCloseTo(t, 6);
    S.forEach((c) => expect((c.to - c.from) / c.t).toBeLessThanOrEqual(QUICK + 1e-6));
  }
  expect(row(r, "Ağızda hız")[1]).toBeLessThanOrEqual(0.5);
  const gentle = row(run({ t: 20 }), "Ağızda hız")[1];
  expect(gentle).toBeLessThan(0.5 * row(r, "Ağızda hız")[1]);
  expect(run({ t: 20 }).warn.join()).toMatch(/donabilir/);
  expect(run({ raise: 0 }).warn.join()).toMatch(/en az 5°/);
});
test("the mouth freezes after the wall and feeds it", () => {
  for (const v of Object.values(CASES)) {
    const r = run(v);
    expect(row(r, "Ağzın katılaşması")[1]).toBeGreaterThan(1.44 * row(r, "Duvarın katılaşması")[1]);
    expect(row(r, "Devirme momenti")[1]).toBeGreaterThan(0);
  }
});
test("nothing in the halves meets, and the basin stands clear of the pillars", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const { out: o } = run(v);
    const holes = [
      ...o.posts.map((c) => [...c, o.db / 2]),
      ...o.back.map((c) => [...c, o.rp / 2]),
      ...o.bolts.map((c) => [...c, 6]),
      ...o.pins.map((c, i) => [c[0], c[1], o.pinD[i] / 2]),
    ];
    holes.forEach((c, i) => {
      expect([k, i, Math.abs(c[0]) + c[2] < o.a / 2, Math.abs(c[1]) + c[2] < o.b / 2]).toEqual([k, i, true, true]);
      holes
        .slice(0, i)
        .forEach((g, j) =>
          expect([k, i, j, Math.hypot(c[0] - g[0], c[1] - g[1]) > c[2] + g[2] + 1]).toEqual([k, i, j, true]),
        );
      // the screws of basin and sill come 22 mm down from the upper side
      for (const up of [true, false])
        for (const [sx] of seats(o, up))
          expect([
            k,
            i,
            up,
            Math.abs(c[0] - o.tilt.x - sx) > c[2] + 5 || c[1] + c[2] < o.b / 2 - 22 || c[2] === 4,
          ]).toEqual([k, i, up, true]);
    });
    expect(Math.abs(o.tilt.x) + o.tilt.ear + 14).toBeLessThan(o.a / 2);
    const tops = o.metalwork.flatMap((c) => (c.t === "loft" ? c.B.map((p) => p[1]) : []));
    expect(Math.max(...tops) - o.shift[1]).toBeCloseTo(o.b / 2, 3);
  }
});
test("what this die cannot do is said", () => {
  expect(() => run({ raise: 30 })).toThrow(/0 ile 20°/);
  expect(() => run({ t: 1 })).toThrow(/Devirme süresi/);
  expect(() => run({ s: 1 })).toThrow(/Et kalınlığı/);
  expect(() => run({ part: { ...MOULDSAMPLE, side: 1 } })).toThrow(/yan delikler yalnız bir yanda/);
});
test("the die is complete and has no broken number", () => {
  for (const [k, v] of Object.entries(CASES)) {
    let n = 0;
    const e = { id: "h", kind: "tilt", name: "K", v: { ...fresh("tilt"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const spec = projectFor(d, e);
    const names = withProject(d, e, spec, (i) => `${i}${++n}`).doc.features;
    expect([k, /NaN|undefined|:null/.test(JSON.stringify(names))]).toEqual([k, false]);
    for (const p of spec.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
    const all = names.map((f) => f.name).join("|");
    for (const what of ["Sabit kalıp yarımı", "Hareketli kalıp yarımı", "Döküm potası", "Pota eşiği", "besleyicisiyle"])
      expect([k, what, all.includes(what)]).toEqual([k, what, true]);
    expect(JSON.stringify(spec.asm)).toMatch(/Devirme: −\d/);
    expect(JSON.stringify(spec.asm)).not.toMatch(/döküm havşası|besleyiciler üsttedir/);
  }
});
