// Dimensions, tolerance frames, symbols and notes moved by hand on the drawing: what they point at stays, the rest goes along.
import { add, dot, mul, perp } from "./geom";
import { linearDir } from "./dims";

// What can be taken hold of anywhere and dragged
export const loose = (e) => ["dim", "leader", "text"].includes(e.type) || (e.type === "sym" && !!(e.q || e.p) && e.kind !== "cut" && (e.kind !== "view" || !!e.label));
const still = (v) => Math.hypot(...v) < 1e-9;
// e moved by d
export function carried(e, d) {
  if (still(d)) return e;
  if (e.type === "dim") {
    if (e.kind !== "linear" && e.kind !== "aligned") return { ...e, off: add(e.off, d) };
    // across: the whole dimension line; along: only its text, which stays in the middle for small movements
    const u = linearDir(e), n = perp(u), a = dot(d, u), T = (e.th || 2.5) * 1.2, own = e.tOff || [0, 0], t = dot(own, u) + a, side = mul(n, dot(own, n)), { tOff, ...rest } = e;
    const at = Math.abs(t) < T && Math.abs(a) > 0 ? side : add(side, mul(u, t)), turned = e.kind === "linear" && e.rotated == null ? { rotated: u[0] ? "h" : "v" } : {};
    return { ...rest, ...turned, off: add(e.off, mul(n, dot(d, n))), ...(still(at) ? {} : { tOff: at }) };
  }
  if (e.type === "leader") return { ...e, pts: e.pts.length > 1 ? e.pts.map((p, i) => (i ? add(p, d) : p)) : e.pts.map((p) => add(p, d)) };
  return e.type === "sym" && e.q ? { ...e, q: add(e.q, d) } : { ...e, p: add(e.p, d) };
}
