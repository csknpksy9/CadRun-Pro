// What comes before the finishing blow in closed die forging: the rolled bar that spreads the metal along a long part, and the blocker that brings it
// near to its shape. Each is turned into a "part" of its own, so that forge.js reckons its die like any other.

const PI = Math.PI;
const neat = (v) => +v.toFixed(3);
const TAN = Math.tan(PI / 6); // the bar grows at most by 30° from one section to the next: a common value

// Source: blocker 0.5 to 1 mm narrower than the finisher in plan, a little higher, its section = finished section + flash, fillet 1.2·R + 3.2 mm, at most a
// quarter of the depth: ASM Handbook 14, "Process Design in Impression-Die Forging". The flash 1.5 times as thick and at most 15 % more height are common values.
export function blockerOf(p, o) {
  const [x0, y0, z0, x1, y1, z1] = p.box;
  const gap = neat(0.5 + 0.5 * Math.min(1, Math.max(0, (Math.max(x1 - x0, y1 - y0) - 60) / 200)));
  const [kx, ky] = [x1 - x0, y1 - y0].map((l) => 1 - (2 * gap) / l);
  const more = (p.V + o.Vl) / p.V;
  const kz = Math.min(1.15, more / (kx * ky));
  const c = [(x0 + x1) / 2, (y0 + y1) / 2];
  const r = Math.max(1.5, Math.floor(2 * Math.min(1.2 * 2 + 3.2, (kz * Math.max(z1, -z0)) / 4)) / 2);
  const at = ([x, y]) => [c[0] + (x - c[0]) * kx, c[1] + (y - c[1]) * ky];
  return {
    ...p,
    box: [...at([x0, y0]), z0 * kz, ...at([x1, y1]), z1 * kz],
    V: p.V * kx * ky * kz,
    proj: p.proj * kx * ky,
    outline: p.outline.map((P) => P.map(at)),
    pins: (p.pins || []).map((q) => [...at(q), q[2] * kz, q[3] - r]), // the round edge takes from the level place
    spread: p.spread && { ...p.spread, A: p.spread.A.map((A) => A * kz * (p.spread.way === "x" ? ky : kx)) },
    early: { k: [kx, ky, kz].map((k) => +k.toFixed(6)), r, c: c.map(neat) },
    gap,
  };
}

// Leaves out points that a straight line through their neighbours meets within `tol`
function simpler(P, tol) {
  if (P.length < 3) return P;
  const [a, b] = [P[0], P.at(-1)];
  let k = 0;
  let far = tol;
  P.forEach((q, i) => {
    const d = Math.abs(a[1] + ((b[1] - a[1]) * (q[0] - a[0])) / (b[0] - a[0]) - q[1]);
    if (i && i < P.length - 1 && d > far) [k, far] = [i, d];
  });
  return k ? [...simpler(P.slice(0, k + 1), tol).slice(0, -1), ...simpler(P.slice(k), tol)] : [a, b];
}

// The rolled bar: at every place as much metal as the forging and its flash need there
export function barOf(p, o) {
  const along = p.spread.way === "x" ? 0 : 1;
  const [lo, hi] = [p.box[along], p.box[along + 3]];
  const mid = (p.box[1 - along] + p.box[4 - along]) / 2;
  const gap = 1;
  const n = p.spread.A.length;
  const step = (hi - lo) / n;
  const raw = p.spread.A.map((A) => Math.sqrt((A + o.sides) / PI));
  const top = Math.max(...raw);
  const grown = raw.map((r, i) => Math.max(0.35 * top, ...raw.map((q, j) => q - Math.abs(i - j) * step * TAN), r));
  // a dip shorter than the bar is thick is no use: the metal fills it by itself
  const near = Math.round(top / step);
  const most = (a, b) => Math.max(...grown.slice(Math.max(0, a), b + 1));
  const even = grown.map((r, i) => Math.min(most(i - near, i), most(i, i + near)));
  const k = Math.sqrt((p.V + o.Vf) / even.reduce((s, r) => s + PI * r * r * step, 0)); // no more metal than the stock brings
  const R = even.map((r) => Math.min(r * k, o.stock.d / 2));
  const row = R.map((r, i) => [lo + (i + 0.5) * step, r]);
  const inner = simpler(row, 0.02 * top + 0.15);
  const ends = (x, r, s) => [
    [x, 0.6 * r],
    [x + s * 0.3 * r, r],
  ];
  const first = ends(lo + gap, inner[0][1], 1);
  const last = ends(hi - gap, inner.at(-1)[1], -1).reverse();
  const prof = [...first, ...inner.filter((q) => q[0] > first[1][0] + 1 && q[0] < last[0][0] - 1), ...last].map((q) =>
    q.map(neat),
  );
  const cone = prof.slice(1).map((q, i) => [q[0] - prof[i][0], prof[i][1], q[1]]);
  const Rm = Math.max(...prof.map((q) => q[1]));
  const to = (x, y) => (along ? [mid + y, x] : [x, mid + y]);
  const rim = [...prof.map(([x, r]) => to(x, -r)), ...[...prof].reverse().map(([x, r]) => to(x, r))];
  const V = cone.reduce((s, [h, a, b]) => s + (PI * h * (a * a + a * b + b * b)) / 3, 0);
  return {
    name: p.name,
    forge: true,
    mould: true,
    box: [...to(prof[0][0], -Rm), -Rm, ...to(prof.at(-1)[0], Rm), Rm],
    V,
    A: cone.reduce((s, [h, a, b]) => s + PI * h * (a + b), 0),
    proj: cone.reduce((s, [h, a, b]) => s + h * (a + b), 0),
    s: 2 * Rm,
    side: 0,
    steep: 0,
    pins: [],
    outline: [along ? rim.reverse() : rim],
    spread: { way: p.spread.way, step, A: R.map((r) => PI * r * r) },
    bar: { along, mid: neat(mid), prof },
    dmax: 2 * Rm,
    dmin: 2 * Math.min(...prof.slice(1, -1).map((q) => q[1])),
    bent: bentBy(p, along, lo, hi, mid) / (top || 1),
  };
}

// How far the middle line of the outline strays from a straight one, mm
function bentBy(p, along, lo, hi, mid) {
  const P = p.outline.reduce((a, q) => (q.length > a.length ? q : a));
  let far = 0;
  for (let i = 1; i < 12; i++) {
    const x = lo + ((hi - lo) * i) / 12 + 1e-4;
    const Y = [];
    P.forEach((a, j) => {
      const b = P[(j + 1) % P.length];
      if (a[along] > x !== b[along] > x)
        Y.push(a[1 - along] + ((b[1 - along] - a[1 - along]) * (x - a[along])) / (b[along] - a[along]));
    });
    if (Y.length) far = Math.max(far, Math.abs((Math.min(...Y) + Math.max(...Y)) / 2 - mid));
  }
  return far;
}
