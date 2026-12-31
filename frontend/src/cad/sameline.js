// Dimensions hold on to the lines of a view by their ids. When a view is taken anew its lines can come in another order or number (a part
// is cut open, a hole was added), so each new line gets the id of the old line it stands for. Pure functions.
import { cross, dist, dot, norm, polar, span, sub } from "./geom";
import { findRefs } from "./assoc";

const EPS = 1e-4;
const near = (a, b) => dist(a, b) < EPS;
const off = (a, b, p) => Math.abs(cross(norm(sub(b, a)), sub(p, a)));
const ends = (e) => (e.type === "line" ? [e.p1, e.p2] : e.type === "polyline" ? [e.pts[0], e.pts[e.pts.length - 1]] : e.type === "arc" ? [polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)] : []);
const tag = (e) => e.id.slice(e.id.indexOf(":") + 1).replace(/\d+/g, "");
const way = (e) => { if (e.type !== "line") return ""; const d = sub(e.p2, e.p1); return Math.abs(d[1]) < EPS ? "h" : Math.abs(d[0]) < EPS ? "v" : "o"; };
const sort = (e) => `${tag(e)}|${e.type}|${way(e)}`;
const back = (e) => (e.type === "line" ? { ...e, p1: e.p2, p2: e.p1 } : e.type === "polyline" ? { ...e, pts: [...e.pts].reverse() } : e);
// The same line at the same place? Returns b, turned round where it runs the other way, or null
function alike(a, b) {
  if (a.type !== b.type || tag(a) !== tag(b)) return null;
  if (a.type === "circle") return near(a.c, b.c) && Math.abs(a.r - b.r) < EPS ? b : null;
  if (a.type === "arc") return near(a.c, b.c) && Math.abs(a.r - b.r) < EPS && ends(a).every((p, i) => near(p, ends(b)[i])) && Math.abs(span(a.a0, a.a1) - span(b.a0, b.a1)) < 1e-3 ? b : null;
  if (a.type === "polyline" && (a.pts.length !== b.pts.length || !near(a.pts[a.pts.length >> 1], b.pts[b.pts.length % 2 ? b.pts.length >> 1 : (b.pts.length >> 1) - 1]) && !near(a.pts[a.pts.length >> 1], b.pts[b.pts.length >> 1]))) return null;
  if (a.type !== "line" && a.type !== "polyline") return null;
  const [p, q] = ends(a), [r, s] = ends(b); return near(p, r) && near(q, s) ? b : near(p, s) && near(q, r) ? back(b) : null;
}

// old, fresh: the lines of one view before and now. still: the part and the view are the same, only what is cut open differs,
// so a line that is not at its old place is another line. Returns fresh with the ids to use.
export function keepIds(old, fresh, still = false) {
  if (!old.length || (!still && old.length === fresh.length && old.every((e, i) => e.id === fresh[i].id && sort(e) === sort(fresh[i])))) return fresh;
  const out = fresh.map(() => null), used = new Set(), by = new Map();
  fresh.forEach((f, i) => { const k = `${tag(f)}|${f.type}`; if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
  const free = (e) => (by.get(`${tag(e)}|${e.type}`) || []).filter((i) => !out[i]), give = (e, i, f) => { out[i] = { ...f, id: e.id }; used.add(e.id); };
  for (const e of old) for (const i of free(e)) { const f = alike(e, fresh[i]); if (f) { give(e, i, f); break; } }
  if (!still) {
    // what changed its size: a line that keeps one end, and whose other end is gone, went along with the change
    const corners = fresh.flatMap(ends), moves = [], to = (p) => moves.find((m) => near(m[0], p))?.[1] || (corners.some((q) => near(p, q)) ? p : null);
    for (let more = true; more;) {
      more = false;
      for (const e of old) {
        if (used.has(e.id) || !["line", "arc"].includes(e.type)) continue;
        const E = ends(e), T = E.map(to), fits = (f) => ends(f).every((q, k) => !T[k] || near(T[k], q));
        if (!T.some(Boolean) && e.type !== "line") continue;
        // grown on both sides: it still runs along the same straight line
        const on = (f) => T.some(Boolean) || (off(E[0], E[1], ends(f)[0]) < EPS && off(E[0], E[1], ends(f)[1]) < EPS && dot(sub(E[1], E[0]), sub(f.p2, f.p1)) > 0 && dot(sub(f.p2, E[0]), sub(E[1], E[0])) > 0 && dot(sub(E[1], f.p1), sub(E[1], E[0])) > 0);
        const L = free(e).flatMap((i) => [fresh[i], ...(e.type === "line" ? [back(fresh[i])] : [])].filter((f) => way(f) === way(e) && fits(f) && on(f)).map((f) => [i, f]));
        if (L.length !== 1) continue;
        give(e, ...L[0]); ends(L[0][1]).forEach((q, k) => { if (!T[k]) moves.push([E[k], q]); }); more = true;
      }
    }
  }
  const taken = new Set(old.map((e) => e.id)); let n = 0;
  return out.map((e, i) => { if (e) return e; const f = fresh[i]; let id = f.id; while (taken.has(id)) id = f.id.replace(/\d+/, () => String(1000 + n++)); taken.add(id); return { ...f, id }; });
}

const idsOf = (ref) => (ref.src ? [ref.src] : Object.values(ref).flatMap(([id, i]) => [id, ...(i?.x ? [i.x[1]] : [])]));
// Dimensions whose line went away take hold of the line that now ends at the same place. lost: gets the ids of those that found nothing
export function takeHold(ents, gone, lost = []) {
  if (!gone.size) return ents;
  return ents.map((d) => {
    if (d.type !== "dim" || !d.ref || !idsOf(d.ref).some((id) => gone.has(id))) return d;
    const ref = findRefs(d, ents), now = Object.keys(ref);
    if (Object.keys(d.ref).some((k) => k !== "pc" && !now.includes(k))) lost.push(d.id);
    return { ...d, ref };
  });
}
// How far a view was turned: every point goes round to the other side of the middle
export const halfTurn = (e, m) => (e.type === "line" ? { ...e, p1: sub(m, e.p1), p2: sub(m, e.p2) } : e.type === "polyline" ? { ...e, pts: e.pts.map((p) => sub(m, p)) } : e.c && e.type !== "dim" ? { ...e, c: sub(m, e.c), ...(e.a0 != null ? { a0: e.a0 + Math.PI, a1: e.a1 + Math.PI } : {}) } : e);
export { idsOf };
