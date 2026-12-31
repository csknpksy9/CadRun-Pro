// What every project is put together with: the list of parts with their places, and the spec of its assembly drawing.
import { FRONT, ISO, LEFT, place, SECTION, under } from "./machparts";

export const set = (name) => { const parts = [], places = [], q = { name, parts, places, add: (p, ...m) => { if (!parts.some((x) => x.key === p.key)) parts.push(p); m.forEach((x) => places.push({ key: p.key, m: x })); return p; } }; return q; };
// What every assembly drawing has: section from the front, the view from the side, and the free picture
export const asmSpec = (q, { whole = [], dims = [], notes = [], table, views, fits = [] } = {}) => ({ views: views || [{ ...SECTION, whole }, { ...LEFT, hidden: false }, ISO], dims, fits, datums: [], tols: [], rough: [], cuts: [], thin: [], notes, table, balloons: 1 });
export const onto = (o) => place(o, [0, 1, 0], [0, 0, 1], [1, 0, 0]); // a plate stood up: its thickness along X
export const put = (q, p, M, ...L) => q.add(p, ...L.map((m) => under(M, m))); // several equal parts at once
export const back = (x, y = 0, z = 0) => place([x, y, z], [-1, 0, 0], [0, -1, 0]); // turned half round about Z
export const shift = (M, x, y = 0, z = 0) => under(M, place([x, y, z]));
export const OPEN = [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }, ISO];
