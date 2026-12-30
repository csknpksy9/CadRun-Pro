// Geometrical tolerances from the picked place: what suits a face of the model, how large, and which datums it goes by.
// Seats of a shaft go by the common axis of the toleranced seats, shoulders run true to it, holes have their position from three
// faces, flat faces lie parallel or square to the main one. The values are shares of standard tolerance grades (machparts.js geoTol),
// a start that the person adjusts. Pure functions.
import { along, dot, facePoints, fullRound, hollow, holesOf, len, near, offAxis, plus, refOf, sameAxis, sub, unit } from "./bodyfaces";
import { areaOf, find, nextLetter } from "./pmi";
import { geoTol } from "./machparts";
import { facing } from "./tbm";

const same = (a, r) => a.f === r.f && (a.i ?? 0) === (r.i ?? 0), row = (c, v, ...d) => ({ c, v, d: d.filter(Boolean) });
const spread = (P, n) => { const T = P.map((p) => dot(p, n)); return Math.max(...T) - Math.min(...T); };
const midAt = (b, f) => { const T = facePoints(b, f).map((p) => dot(p, f.ax.n)); return (Math.min(...T) + Math.max(...T)) / 2; };

// → [{ rows, refs, note?, datums: [{ ref, letter, on, at }] }], the best one first. pmi: what is on the model already
export function suggest(b, f, pmi = [], bodies = [b]) {
  const area = new Map(b.faces.map((q) => [q, areaOf(b, q)])), whole = [...area.values()].reduce((s, v) => s + v, 0), size = len(sub(b.bbox.slice(3), b.bbox.slice(0, 3))), datums = pmi.filter((e) => e.k === "datum").map((e) => ({ letter: e.letter, f: b.faces.find((q) => same(q, e.refs[0])) })).filter((d) => d.f);
  const tight = (q) => pmi.some((e) => e.k === "dia" && e.tol && !["ted", "ref"].includes(e.tol.t) && e.refs.some((r) => { const x = r.f ? b.faces.find((y) => same(y, r)) : null; return x ? x === q : r.e?.includes(q.f) && Math.abs(e.v - 2 * q.r) < 1e-3; }));
  const biggest = (L) => L.reduce((m, q) => (!m || area.get(q) > area.get(m) + 1e-6 ? q : m), null);
  // a tolerance with the letters it needs; those missing on the model come along as new datums
  const option = (make, refs = [f], more = {}) => {
    const fresh = [], letter = (q) => {
      const old = datums.find((d) => d.f === q || (q.ax && d.f.ax && sameAxis(q.ax, d.f.ax) && Math.abs(q.r - d.f.r) < 1e-6 && Math.abs(midAt(b, q) - midAt(b, d.f)) < 1e-6)) || fresh.find((d) => d.f === q); if (old) return old.letter;
      const l = nextLetter([...pmi, ...fresh.map((d) => ({ k: "datum", letter: d.letter }))]); fresh.push({ f: q, letter: l }); return l;
    };
    const rows = make(letter); return { rows, refs: refs.map(refOf), ...more, datums: fresh.map(({ f: q, letter: l }) => ({ ref: refOf(q), letter: l, ...besides(b, q, size) })) };
  };
  const outer = b.faces.filter((q) => q.t === "cylinder" && !hollow(b, q) && fullRound(b, q)), onAxis = (ax) => outer.filter((q) => sameAxis(q.ax, ax));
  // the axis of a turned part
  const main = biggest(outer), turned = main && onAxis(main.ax).reduce((s, q) => s + area.get(q), 0) > 0.4 * whole ? main.ax : null;
  // the faces whose common axis the others go by: the toleranced seats furthest apart, equal ones first
  const pairOn = (ax, not) => {
    const C = onAxis(ax), T = C.filter(tight), L = T.flatMap((p, i) => T.slice(i + 1).map((q) => [p, q])).sort((x, y) => (Math.abs(x[0].r - x[1].r) < 1e-6 ? 0 : 1) - (Math.abs(y[0].r - y[1].r) < 1e-6 ? 0 : 1) || Math.abs(midAt(b, y[0]) - midAt(b, y[1])) - Math.abs(midAt(b, x[0]) - midAt(b, x[1])))[0];
    if (L) return L.sort((p, q) => midAt(b, p) - midAt(b, q));
    const one = T.find((q) => q !== not) || biggest(C.filter((q) => q !== not)); return one ? [one] : [];
  };
  const by = (P) => (l) => P.map(l).join("-"), planes = b.faces.filter((q) => q.t === "plane");
  const mainPlane = (ok) => datums.find((d) => d.f.t === "plane" && d.f !== f && ok(d.f))?.f || biggest(planes.filter((q) => q !== f && ok(q)));

  if (f.t === "cylinder" && !hollow(b, f)) {
    const d = 2 * f.r; if (!fullRound(b, f)) return [option(() => [row("⌓", geoTol(d, 9))])];
    const P = pairOn(f.ax, f), own = P.includes(f) && P.length > 1, axis = by(P);
    if (own) return [option((l) => [row("⌭", geoTol(d, 5, 0.5)), row("↗", geoTol(d, 5), axis(l))]), option((l) => [row("⌰", geoTol(d, 5), axis(l))]), option((l) => [row("↗", geoTol(d, 5), axis(l))]), option(() => [row("⌭", geoTol(d, 5, 0.5))])];
    // the only toleranced seat is what the others go by
    if (P.length && tight(f) && !tight(P[0])) return [option(() => [row("⌭", geoTol(d, 5, 0.5))]), option((l) => [row("↗", geoTol(d, 6), axis(l))]), option((l) => [row("⌰", geoTol(d, 7), axis(l))])];
    if (P.length) return [option((l) => [row("↗", geoTol(d, 6), axis(l))]), option((l) => [row("⌰", geoTol(d, 7), axis(l))]), option((l) => [row("◎", `Ø${geoTol(d, 6)}`, axis(l))]), option(() => [row("⌭", geoTol(d, 6, 0.5))])];
    const foot = mainPlane((q) => along(q.fr.n, f.ax.n)); return [option(() => [row("⌭", geoTol(d, 7))]), option(() => [row("○", geoTol(d, 7))]), ...(foot ? [option((l) => [row("⊥", `Ø${geoTol(d, 7)}`, l(foot))])] : [])];
  }
  if (f.t === "cylinder" && fullRound(b, f)) {
    const d = 2 * f.r, R = [...onAxis(f.ax), ...holesOf(b).filter((q) => q !== f && sameAxis(q.ax, f.ax) && Math.abs(q.r - f.r) > 1e-6)], centre = R.find(tight) || biggest(R);
    if (centre) return [option((l) => [row("↗", geoTol(d, 7), l(centre))]), option((l) => [row("◎", `Ø${geoTol(d, 7)}`, l(centre))]), option(() => [row("⌭", geoTol(d, 7, 0.5))])];
    const A = mainPlane((q) => along(q.fr.n, f.ax.n)), B = A && mainPlane((q) => Math.abs(dot(q.fr.n, f.ax.n)) < 1e-6 && area.get(q) > 0.01 * whole), C = B && mainPlane((q) => Math.abs(dot(q.fr.n, f.ax.n)) < 1e-6 && Math.abs(dot(q.fr.n, B.fr.n)) < 1e-6 && area.get(q) > 0.01 * whole);
    const hub = !C && biggest([...outer, ...holesOf(b)].filter((q) => q !== f && q.r > f.r * 1.5 && along(q.ax.n, f.ax.n))), D = [A, ...(hub ? [hub] : [B, C])].filter(Boolean), L = holesOf(b).filter((q) => Math.abs(q.r - f.r) < 1e-6 && along(q.ax.n, f.ax.n) && !onAxis(q.ax).length), v = `Ø${geoTol(d, tight(f) ? 8 : 11)}`;
    if (!D.length) return [option(() => [row("⌭", geoTol(d, 7))])];
    const all = [f, ...L.filter((q) => q !== f)];
    return [...(all.length > 1 ? [option((l) => [row("⌖", v, ...D.map(l))], all, { note: `${all.length}×` })] : []), option((l) => [row("⌖", v, ...D.map(l))]), ...(A ? [option((l) => [row("⊥", `Ø${geoTol(d, 7)}`, l(A))])] : []), option(() => [row("⌭", geoTol(d, 7, 0.5))])];
  }
  if (f.t === "plane") {
    const n = f.fr.n, P = facePoints(b, f), wide = Math.max(1, len([0, 1, 2].map((i) => spread(P, [0, 1, 2].map((j) => +(i === j)))))), flat = option(() => [row("⏥", geoTol(wide, 7))]);
    if (turned && along(n, turned.n)) {
      const D = pairOn(turned), axis = by(D), r = Math.max(...P.map((p) => len(offAxis(p, turned))));
      if (D.length) return [option((l) => [row("↗", geoTol(2 * r, 6), axis(l))]), option((l) => [row("⊥", geoTol(2 * r, 6), axis(l))]), flat];
    }
    // the sides of a keyway lie evenly about the axis
    const other = turned && Math.abs(dot(n, turned.n)) < 1e-6 && planes.find((q) => q !== f && facing(f, q) === -1 && near(b, f).some((x) => near(b, q).includes(x)));
    if (other) { const w = Math.abs(dot(sub(other.fr.o, f.fr.o), n)), C = onAxis(turned).filter((q) => near(b, f).includes(q) || near(b, other).includes(q)), D = C.length ? [C.find(tight) || biggest(C)] : pairOn(turned); return [option((l) => [row("⌯", geoTol(w, 8), D.map(l).join("-"))], [f, other]), option((l) => [row("∥", geoTol(wide, 8), D.map(l).join("-"))]), flat]; }
    if (turned && Math.abs(dot(n, turned.n)) < 1e-6) { const D = pairOn(turned); if (D.length) return [option((l) => [row("∥", geoTol(wide, 8), D.map(l).join("-"))]), flat]; }
    const A = mainPlane(() => true), v = geoTol(wide, 8); if (!A) return [flat];
    const lead = area.get(f) > area.get(A) + 1e-6 && !datums.some((d) => d.f === A), way = (q) => (along(n, q.fr.n) ? "∥" : Math.abs(dot(n, q.fr.n)) < 1e-6 ? "⊥" : "∠"), L = [option((l) => [row(way(A), v, l(A))])];
    const second = planes.filter((q) => q !== f && q !== A && Math.abs(dot(q.fr.n, A.fr.n)) < 1e-6 && Math.abs(dot(q.fr.n, n)) < 1e-6), B = biggest(second); if (B && way(A) === "⊥") L.push(option((l) => [row("⊥", v, l(A), l(B))]));
    const slot = planes.find((q) => q !== f && facing(f, q) === -1 && near(b, f).some((x) => near(b, q).includes(x))), sides = slot && biggest(planes.filter((q) => along(q.fr.n, n) && q !== f && q !== slot)); if (sides) L.push(option((l) => [row("⌖", geoTol(Math.abs(dot(sub(slot.fr.o, f.fr.o), n)), 10), l(sides))], [f, slot]));
    return lead ? [flat, ...L] : [...L, flat];
  }
  if (f.ax && ["cone", "torus", "sphere"].includes(f.t)) { const D = pairOn(f.ax); if (D.length) return [option((l) => [row("↗", geoTol(2 * (f.r || D[0].r), 7), by(D)(l))]), option((l) => [row("⌓", geoTol(size, 8), by(D)(l))])]; }
  const L = datums.filter((d) => d.f !== f).slice(0, 3); return [option(() => [row("⌓", geoTol(size, 9), ...L.map((d) => d.letter))])];
}
// Where the sign of a datum stands beside its face
export function besides(b, f, size) {
  const on = f.p, out = f.fr ? f.fr.n : f.ax ? unit(offAxis(on, f.ax)) : [0, 0, 1], way = f.ax && hollow(b, f) ? f.ax.n : out;
  return { on, at: plus(on, way, 0.12 * size) };
}
// The face that a pick means: of an edge the round one before the flat one
export function faceOfPick(bodies, ref) {
  const q = find(bodies, ref); if (!q) return null; if (q.f) return { b: q.b, f: q.f };
  const L = q.b.faces.filter((f) => ref.e.includes(f.f)), f = L.find((x) => x.t === "cylinder") || L[0]; return f ? { b: q.b, f } : null;
}
export const said = (o) => `${o.note ? `${o.note} ` : ""}${o.rows.map((r) => [r.c, r.v, ...r.d].join(" ")).join(" | ")}`;
