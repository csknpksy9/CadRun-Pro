// Real teeth and rope grooves of the projects in "Projelerim", as ordinary features: a sketch of one gap, a cut, a pattern round the axis.
// A feature with params.drawn is shown in drawing views as the features listed there instead (none: it is left out). Drawings
// show gears and threads without their teeth (ISO 2203, ISO 6410), and hidden lines of long screws take minutes.
import { arc, at2, axis, corners, gearOutline, line, outline } from "./machmodel";

const PI = Math.PI, T20 = Math.tan(PI / 9), spline = (id, pts) => ({ id, type: "spline", layer: "0", color: "BYLAYER", pts });
export const asDrawn = (L) => (L.some((f) => f.params?.drawn) ? L.flatMap((f) => f.params?.drawn || [f]) : L);
const round = (m, role, name, feat, count, from = "XY") => m.add(role, "circular", name, { feats: [feat], axis: { sketch: m.sketch(`${role}ax`, `${name} ekseni`, { std: from, d: 0 }, [axis(0, -10, 10)]), line: `${m.id(`${role}ax`)}ax` }, count, angle: 360, drawn: [] });

// ---------- straight bevel gear ----------
// The apex of its cone is the origin, the axis X. The tooth form is that of the spur gear with z/cos δ teeth on the back cone
// (Tredgold); every straight line of a flank runs through the apex, so the gap between two parallel planes is ruled exactly.
export function bevelGaps(m, { mod, z, dl, R, b, turn = 0, body, name }) {
  const c = Math.cos(dl), s = Math.sin(dl), zv = z / c, d = zv * mod, ext = 0.3 * mod, G = gearOutline({ z: zv, x: 0, d, db: d * Math.cos(PI / 9), da: d + 2 * mod + 2 * ext, df: d - 2.5 * mod, at: PI / 9, m: mod, play: 0.03 * mod }).E;
  const of = (id) => G.find((e) => e.id === id), pts = (e, n = 4) => (e.type === "spline" ? e.pts : e.type === "line" ? [e.p1, e.p2] : Array.from({ length: n + 1 }, (_, i) => at2(e.r, e.a0 + ((e.a1 - e.a0) * i) / n, e.c)));
  // a place on the back cone, seen from the apex, in the plane x = X
  const put = (X) => ([u, v]) => { const r = Math.hypot(u, v), a = Math.atan2(v, u) / c, x = R / c - r * s; return at2((r * c * X) / x, turn + a); };
  const ha = mod + ext, hf = 1.25 * mod, X1 = (R - b) * c - (ha * s * (R - b)) / R - 0.5 * mod, X2 = R * c + hf * s + 0.5 * mod;
  const names = ["fb0", "lb0", "rb0", "g0", "ra1", "la1", "fa1"].filter(of), sk = [Math.max(X1, 0.1 * R * c), X2].map((X, i) => {
    const P = names.map((n) => [n, pts(of(n)).map(put(X))]), ends = P.flatMap(([, q]) => [q[0], q.at(-1)]), far = (q) => Math.hypot(...q), [p, q] = [...ends].sort((a, w) => far(w) - far(a));
    return m.sketch(`gap${i}`, `${name} diş boşluğu ${i + 1}`, { std: "YZ", d: X }, [...P.map(([n, q]) => (q.length === 2 ? line(n, ...q) : spline(n, q))), line("top", p, q)]);
  });
  return round(m, "teeth", "Dişler", m.add("gap", "loft", "Diş boşluğu", { sketches: sk, ruled: 1, op: "cut", target: body, drawn: [] }), z);
}

// ---------- worm ----------
// Straight flanks in the section through the axis (ZA). From x0 the thread is len long; r1 pitch radius; mid: where a thread
// has its middle on the +Z side. The gap runs out of both ends.
export function wormThread(m, { mod, z1, r1, x0, len, mid, body }) {
  const px = PI * mod, lead = z1 * px, rf = r1 - 1.2 * mod, ra = r1 + 1.15 * mod, w = (r) => px / 4 + (r - r1) * T20;
  // the helix starts at +Y, a quarter of a turn before +Z
  const first = mid - px / 2 - lead / 4, from = first - Math.ceil((first - (x0 - px)) / px) * px, turns = (x0 + len + px - from) / lead;
  return m.add("cut", "thread", "Vida dişi", { base: { std: "YZ", d: +from.toFixed(6) }, prof: [[rf, -w(rf)], [rf, w(rf)], [ra, w(ra)], [ra, -w(ra)]], pitch: lead, starts: z1, turns: +turns.toFixed(6), left: 0, target: body, drawn: [] });
}

// ---------- worm wheel ----------
// What the worm leaves of the wheel when both turn: in each plane across the wheel the worm is a rack, and the wheel's flank is
// the envelope of that rack. c: middle of the wheel on its axis X, a: distance of the axes; the worm runs at -Z.
export function wheelSection({ mod, z1, r1, a, z2, w, out, play = 0.03 * mod }) {
  const r2 = (z2 * mod) / 2, k = (z1 * mod) / 2, ro = r1 + 1.2 * mod, ri = r1 - 1.15 * mod, half = (r) => (PI * mod) / 4 - (r - r1) * T20 + play / 2, H = (r) => Math.sqrt(r * r - w * w), root = a - H(ro);
  const flank = (s) => {
    const P = [];
    for (let i = 0; i <= 60; i++) {
      const h = H(ri) + ((H(ro) - H(ri)) * i) / 60, X = (q) => -k * Math.atan2(w, q) + s * half(Math.hypot(w, q)), dX = (X(h + 1e-4) - X(h - 1e-4)) / 2e-4;
      if (dX * s >= -0.02) throw new Error("Bu değerlerle çark dişleri alttan kesiliyor; vida çapını büyütün veya ağız sayısını azaltın");
      const x = -(h - r1) / dX, th = (x - X(h)) / r2, u = x, v = h - a, q = [u * Math.cos(th) + v * Math.sin(th), -u * Math.sin(th) + v * Math.cos(th)];
      if (Math.hypot(...q) > out + 0.2 * mod) { P.length = 0; continue; } // beyond the wheel
      if (P.length && Math.hypot(...q) > Math.hypot(...P.at(-1)) - 1e-6) break; // undercut: from here down the tip of the worm cuts
      P.push(q);
    }
    const len = (q) => Math.hypot(...q), e = P.at(-1), t = [P[0][0] - P[1][0], P[0][1] - P[1][1]], l = len(t);
    return [[P[0][0] + (t[0] * mod) / l, P[0][1] + (t[1] * mod) / l], ...P.slice(0, -1), ...(len(e) > root + 1e-3 ? [e, e.map((q) => (q * root) / len(e))] : [e])];
  };
  return [flank(1), flank(-1)]; // [u along the worm, v away from it], from the tip to the root
}
export function wheelGaps(m, { mod, z1, r1, a, z2, b, c, out, body }) {
  const N = 6, W = Array.from({ length: N + 1 }, (_, i) => (b / 2 + 0.5) * (-1 + (2 * i) / N)), M = 9;
  // the same number of places on each flank, evenly spread, so that the sections fit one another
  const even = (P) => { const L = [0]; P.forEach((p, i) => i && L.push(L[i - 1] + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]))); return Array.from({ length: M }, (_, j) => { const s = (L.at(-1) * j) / (M - 1), i = Math.max(1, L.findIndex((q) => q >= s - 1e-9)), t = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); return P[i].map((q, h) => P[i - 1][h] + (q - P[i - 1][h]) * t); }); };
  const sk = W.map((w, i) => { const [A, B] = wheelSection({ mod, z1, r1, a, z2, w, out }).map((P) => even(P).map(([u, v]) => [-u, v])); return m.sketch(`sec${i}`, `Diş boşluğu ${i + 1}`, { std: "YZ", d: c + w }, [spline("a", A), line("r", A.at(-1), B.at(-1)), spline("b", [...B].reverse()), line("t", B[0], A[0])]); });
  return round(m, "teeth", "Dişler", m.add("gap", "loft", "Diş boşluğu", { sketches: sk, op: "cut", target: body, drawn: [] }), z2);
}

// ---------- rope grooves ----------
// n turns of rope d on the pitch diameter Dt with pitch p; the first turn lies half a pitch behind x
export function ropeGroove(m, i, { d, Dt, p, n, x, left, body, crest }) {
  const r = 0.53 * d, R = Dt / 2, up = R - crest, A = Math.asin(up / r), h = r * Math.cos(A), P = [];
  // in drawings the helix is shown as rings
  for (let j = 0; j < n; j++) { const c = x + (j + 0.5) * p; P.push(arc(`a${j}`, [c, R], r, PI + A, 2 * PI - A), line(`c${j}`, [c + h, crest], [c - h, crest])); }
  const id = m.id(`cut${i}`), sid = `${id}_r`, ring = [{ id: sid, type: "sketch", name: "Kanal halkaları", params: { plane: { std: "XY", d: 0 }, ents: [...P, axis(0, x - 5, x + n * p + 5)].map((e) => ({ ...e, id: `${sid}${e.id}` })) }, suppressed: false }, { id, type: "revolve", name: "Halat kanalları", params: { sketch: sid, angle: 360, op: "cut", target: body }, suppressed: false }];
  // a long helix is cut in parts of 20 turns that meet each other; one long sweep would take minutes
  const N = Math.max(1, Math.ceil((n - 1) / 20)), one = (n - 1) / N > 1 ? Math.ceil((n - 1) / N) : n - 1; let last;
  for (let j = 0, from = 0; from < n - 1; j++, from += one) { const k = j ? `${i}_${j}` : `${i}`, path = m.add(`helix${k}`, "helix", left ? "Sol helis" : "Sağ helis", { base: { std: "YZ", d: +(x + p / 2 + from * p).toFixed(6) }, u: 0, v: 0, r: R, pitch: p, turns: Math.min(one, n - 1 - from), left: left ? 1 : 0, drawn: [] }); last = m.add(`cut${k}`, "sweep", "Halat kanalı", { round: 1, d: +(2 * r).toFixed(6), wall: 0, path, op: "cut", target: body, frenet: 0, drawn: j ? [] : ring }); }
  return last;
}
