// What a drawing writes beside its threads (ISO 6410-1): "G 3/8", "4× M8", "M8 × 16 / Ø6,8 × 20" for a blind hole. Pure functions.
//   the rows and lines of the threads come with the projection of each view: got.rows, got.threads (threads.py)
import { add, gctx, mul, norm, sub } from "./geom";

const num = (v) => String(+(+v).toFixed(2)).replace(".", gctx.dec || ",");
const spec = (q) => [q.n, q.inner, q.left, q.len.toFixed(2), q.blind ? q.deep.toFixed(2) : q.len < q.deep - 1e-2, q.r.toFixed(3)].join("|");
export function threadText(q, count = 1) {
  const part = q.len < q.deep - 1e-2;
  return `${count > 1 ? `${count}× ` : ""}${q.n}${q.left ? " LH" : ""}${part || (q.inner && q.blind) ? ` × ${num(q.len)}` : ""}${q.inner && (part || q.blind) ? ` / Ø${num(2 * q.r)}${q.blind ? ` × ${num(q.deep)}` : ""}` : ""}`;
}
// Equal threads that run the same way get one note. Threads of placed components are left to the sheets of their parts.
export function threadGroups(rows) {
  const G = new Map();
  rows.forEach((q, i) => { if (q.placed) return; const way = q.dir.map((c) => Math.round(Math.abs(c) * 1e3)).join(), k = `${spec(q)}|${way}|${q.body}`; if (!G.has(k)) G.set(k, []); G.get(k).push(i); });
  const used = new Map();
  return [...G.values()].map((L) => { const f = rows[L[0]].id, n = used.get(f) || 0; used.set(f, n + 1); return { id: `th:${f}${n ? `:${n}` : ""}`, L, q: rows[L[0]] }; });
}
// Where the note of a group points in a view: { score, p, dir } or null
export function threadSpot(g, V) {
  const box = V.got.bbox, mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; let best = null;
  for (const t of V.got.threads || []) {
    if (!g.L.includes(t.i) || t.k === "skew") continue;
    const q = g.q, away = sub(t.p, mid), far = Math.hypot(...away) > 1e-6 ? norm(away) : [0.7, 0.7]; let p, dir, score;
    if (t.k === "end") {
      // on the thread line, which is open in the upper right quarter
      const w = [135, 225, 315, 100, 350].map((d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]).reduce((a, b) => (b[0] * far[0] + b[1] * far[1] > a[0] * far[0] + a[1] * far[1] + 1e-6 ? b : a));
      dir = w; p = add(t.p, mul(w, (q.inner ? q.major : 2 * q.r) / 2)); score = (t.vis ? 0 : 4) + (q.inner ? 0 : 1);
    } else {
      const u = [-t.d[1], t.d[0]], s = u[0] * far[0] + u[1] * far[1] < -1e-6 ? -1 : 1;
      dir = mul(u, s); p = add(add(t.p, mul(t.d, q.len / 2)), mul(dir, q.major / 2)); score = (t.vis ? 0.5 : 4.5) - (q.inner ? 0 : 0.5);
    }
    const reach = -(p[0] * dir[0] + p[1] * dir[1]) * 1e-6; // the outermost of several
    if (!best || score + reach < best.score) best = { score: score + reach, p, dir };
  }
  return best;
}
