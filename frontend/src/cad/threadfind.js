// Threads that a model without thread data may have: a hole as wide as the drill or the core of a standard thread, a shaft as thick as its
// outer diameter. Only proposals, since a plain hole can have the same size; standards.js shows them and applies what the person picks.
import { dot, facePoints, fullRound, hollow, refOf, sameAxis, sub } from "./bodyfaces";
import { coreOf, matching } from "./threads";
import { getState } from "./store";
import { fmt, uid } from "./geom";
import { word } from "@/i18n";

const whole = (d) => Math.abs(d - Math.round(d)) < 1e-3;
const free = (F, base) => { let n = 1; while (F.some((f) => f.name === `${base}${n}`)) n++; return `${base}${n}`; };
// The document with a plain thread on each of the faces
export function withThreads(doc, faces, name) {
  const made = []; for (const face of faces) made.push({ id: uid("f"), type: "thread", name: free([...doc.features, ...made], word("Diş")), params: { face, size: name, pitch: 0, len: 0, flip: 0, left: 0, real: 0 }, suppressed: false });
  return { ...doc, features: [...doc.features, ...made] };
}
// [{ id, what, faces, choices: [{ label, why, apply }], inner, d, sure }], equal holes of a body together; the likeliest thread first.
// sure: the size is seldom used for anything but a thread; a shaft of 25.4 or 20.4 may well be a plain one and is only a maybe. rows: the threads that the model has already.
export function threadFinder(b, doc, rows = getState().threads3d || []) {
  if (!b?.faces || !b.indices || doc.features.some((f) => f.type === "component" && f.id === b.id.split("/")[0])) return [];
  const fitted = new Set((doc.pmi || []).filter((e) => e.k === "dia" && e.tol?.t === "fit").flatMap((e) => (e.refs || []).map((r) => r.f)));
  const done = (f) => rows.some((q) => q.body === b.id && Math.abs(q.r - f.r) < 0.02 && sameAxis({ o: q.o, n: q.dir }, f.ax));
  // one face for each round wall, also where two equal holes lie on one axis
  const walls = b.faces.filter((f) => f.t === "cylinder").map((f) => ({ f, inner: hollow(b, f) })), own = walls.filter((w, i) => fullRound(b, w.f) && walls.findIndex((g) => g.inner === w.inner && Math.abs(g.f.r - w.f.r) < 1e-4 && sameAxis(g.f.ax, w.f.ax) && level(g.f, w.f)) === i), G = new Map();
  for (const { f, inner } of own) { // equal holes together; every section of a shaft by itself, for a thread on one is seldom meant for all
    if (fitted.has(f.f) || done(f)) continue;
    const k = `${inner ? "in" : "out"}:${(2 * f.r).toFixed(2)}${inner ? "" : `:${f.f}:${f.i || 0}`}`; if (!G.has(k)) G.set(k, { inner, d: 2 * f.r, L: [] }); G.get(k).L.push(f);
  }
  return [...G].flatMap(([k, { inner, d, L }]) => {
    const long = Math.min(...L.map((f) => { const h = facePoints(b, f).map((p) => dot(p, f.ax.n)); return Math.max(...h) - Math.min(...h); })); // the floor of a narrow groove is no thread, whatever its size
    const T = matching(d, inner).filter((t) => long >= 1.5 * (t.P || 0)).slice(0, 6); if (!T.length) return [];
    const faces = L.map(refOf), said = (t) => (!inner ? `dış çap ${fmt(t.d, 2)}` : Math.abs(d - t.drill) <= Math.abs(d - coreOf(t)) + 0.02 ? `matkap çapı ${fmt(t.drill, 2)}` : `diş dibi çapı ${fmt(coreOf(t), 2)}`);
    return [{ id: `thread:${b.id}:${k}`, what: "Diş", inner, d: +d.toFixed(3), sure: !whole(d) && (inner || !whole(10 * d)), maybe: !whole(d), faces, choices: T.map((t) => ({ label: t.n, why: said(t), apply: (q) => withThreads(q, faces, t.n) })) }];
  });
}
// Halves of one round wall lie at the same height; other sections of the same size are walls of their own
const level = (g, f) => g === f || Math.abs(dot(sub(g.p, f.p), f.ax.n)) < 1e-3;
