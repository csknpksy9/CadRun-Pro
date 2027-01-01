// What a workshop needs of every machine project: parts that stand square, screws that hold, a drawing for every part that is not bought
import { fresh } from "./machcalc";
import { projectFor, partFeatures } from "./machproj";
import { SCREWS } from "./machhard";
import { MATERIALS } from "./featuredefs";
import { newDoc } from "./store";

const made = (kind, v = {}) => projectFor(newDoc(), { kind, v: { ...fresh(kind), ...v } });
const KINDS = ["vise", "bridge", "mono", "jib", "tower", "tackle", "winch", "elevator", "bevel", "worm", "flat", "vbelt", "steppulley", "flange", "pinbush", "sleeve", "disc", "plain", "flywheel"];
const OTHER = [["vise", { F: 40000, wj: 200, op: 200, Dg: 170 }], ["vise", { F: 8000, wj: 100, op: 80, Dg: 110 }], ["bridge", { rv: "41" }], ["bridge", { rv: "62" }], ["mono", { rv: "21" }], ["mono", { rv: "42" }], ["jib", { nf: "0" }], ["jib", { dead: "block", nf: "3" }]];
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

test.each([...KINDS.map((k) => [k, {}]), ...OTHER])("%s %o can be made", (kind, v) => {
  const q = made(kind, v), used = new Set(q.places.map((p) => p.key));
  for (const { key, m } of q.places) {
    expect(q.parts.some((p) => p.key === key)).toBe(true);
    const X = [m[0], m[4], m[8]], Y = [m[1], m[5], m[9]], Z = [m[2], m[6], m[10]], all = [dot(X, X), dot(Y, Y), dot(Z, Z), dot(X, Y), dot(Y, Z), dot(X, Z)], det = X[0] * (Y[1] * Z[2] - Y[2] * Z[1]) - X[1] * (Y[0] * Z[2] - Y[2] * Z[0]) + X[2] * (Y[0] * Z[1] - Y[1] * Z[0]);
    all.forEach((x, i) => expect([key, Math.abs(x - (i < 3 ? 1 : 0)) < 1e-6]).toEqual([key, true])); expect([key, Math.abs(det - 1) < 1e-6]).toEqual([key, true]);
  }
  for (const p of q.parts) {
    expect([p.key, used.has(p.key), p.mat in MATERIALS]).toEqual([p.key, true, true]);
    if (!p.std) expect([p.key, p.spec?.dims.length > 0, p.spec?.notes.length > 0]).toEqual([p.key, true, true]);
    for (const f of partFeatures(p, "p")) expect([p.key, f.id, /null|NaN/.test(JSON.stringify(f.params))]).toEqual([p.key, f.id, false]);
    const { M, tap, nut } = p.fix || {};
    if (tap != null) expect([p.name, tap >= 0.75 * M]).toEqual([p.name, true]); // thread in the part
    if (nut != null) expect([p.name, nut >= SCREWS[M][2]]).toEqual([p.name, true]); // the nut is full
  }
});
