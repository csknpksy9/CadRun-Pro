// The single hook with its nut and thrust bearing: chosen by load, group of the mechanism and strength class.
// Sizes after DIN 15401-1 and capacities after DIN 15400, taken from tables that crane makers publish.
import { circle, corners, outline } from "./machmodel";

// no: mouth a1, opening a2, sections b1 × h1 (level) and b2 × h2 (upright), shank d1; capacity of the first column in kg;
// thrust bearing: name, bore, D, H
const ROWS = [
  [1, 50, 40, 38, 48, 32, 40, 30, 5000, "51205", 25, 47, 15], [1.6, 56, 45, 45, 56, 38, 48, 36, 8000, "51206", 30, 52, 16], [2.5, 63, 50, 53, 67, 45, 58, 42, 12500, "51207", 35, 62, 18],
  [4, 71, 56, 63, 80, 53, 67, 48, 20000, "51208", 40, 68, 19], [5, 80, 63, 71, 90, 60, 75, 53, 25000, "51209", 45, 73, 20], [6, 90, 71, 80, 100, 67, 85, 60, 32000, "51210", 50, 78, 22],
  [8, 100, 80, 90, 112, 75, 95, 67, 40000, "51212", 60, 95, 26], [10, 112, 90, 100, 125, 85, 106, 75, 50000, "51213", 65, 100, 27], [12, 125, 100, 112, 140, 95, 118, 85, 63000, "51215", 75, 110, 27],
  [16, 140, 112, 125, 160, 106, 132, 95, 80000, "51217", 85, 125, 31], [20, 160, 125, 140, 180, 118, 150, 106, 100000, "51218", 90, 135, 35], [25, 180, 140, 160, 200, 132, 170, 118, 125000, "51220", 100, 150, 38],
  [32, 200, 160, 180, 224, 150, 190, 132, 160000, "51224", 120, 170, 39], [40, 224, 180, 200, 250, 170, 212, 150, 200000, "51226", 130, 190, 45],
].map(([no, a1, a2, b1, h1, b2, h2, d1, top, bearing, d, D, H]) => ({ no, a1, a2, b1, h1, b2, h2, d1, top, bearing, d, D, H, nut: Math.round(0.9 * d) }));
// Thrust ball bearings of the heavier series 513 by bore: D, H (ISO 104)
const HEAVY = { 25: [52, 18], 30: [60, 21], 35: [68, 24], 40: [78, 26], 45: [85, 28], 50: [95, 31], 60: [110, 35], 65: [115, 36], 75: [135, 44], 85: [150, 49], 90: [155, 50], 100: [170, 55], 120: [210, 70], 130: [225, 75] };
const ballsIn = (q) => { const Dw = +(0.42 * (q.D - q.d)).toFixed(2), dm = (q.D + q.d) / 2; return { Dw, dm, Z: Math.floor((0.9 * Math.PI * dm) / Dw) }; };
const R10 = [1, 1.25, 1.6, 2, 2.5, 3.2, 4, 5, 6.3, 8], step = (m) => { const e = Math.floor(Math.log10(m) + 1e-9), i = R10.findIndex((q) => Math.abs(q - m / 10 ** e) < 1e-6); return e * 10 + i; };
export const HOOK_CLASSES = [["M", "M"], ["P", "P"], ["S", "S"], ["T", "T"], ["V", "V"]];
const FIRST = { V: 1, T: 2, S: 3, P: 4, M: 5 };
// What a hook of this row carries in a class and a group M1 … M8, in kg; none beyond the tenth column
export function hookLoad(q, cls, gr) { const c = FIRST[cls] + Math.max(3, gr) - 3; if (c > 10) return 0; const s = step(q.top) - (c - 1); return Math.round(R10[((s % 10) + 10) % 10] * 10 ** Math.floor(s / 10)); }
// m: load in kg, F: force on the hook in N, which the thrust bearing at rest must carry 1.2 times
export function hookFor(m, cls, gr, F = m * 9.81) {
  const q = ROWS.find((r) => hookLoad(r, cls, gr) >= m); if (!q) throw new Error("Bu yük ve grup için tek ağızlı kanca yok; daha yüksek kanca sınıfı seçin");
  const C0 = (r) => { const { Dw, Z } = ballsIn(r); return 50 * Z * Dw * Dw; }, [D, H] = HEAVY[q.d], big = { ...q, D, H, bearing: q.bearing.replace("512", "513") }, r = C0(q) >= 1.2 * F ? q : big;
  return { ...r, cls, load: hookLoad(q, cls, gr), C0: C0(r) };
}
// Round block that the nut rests on: its flat top must carry the bearing and its middle the bending over the length l
// e: diameter that its ends need in the cheeks, which stay below the flat top
export function hookBeam(h, F, l, e = 0, s = 120) {
  for (let D = Math.ceil((1.2 * h.D) / 5) * 5; ; D += 5) { const top = Math.floor(Math.sqrt((D / 2) ** 2 - (h.D / 2 + 2) ** 2)), W = ((D * 0.92 - h.d1 - 1) * (D / 2 + top) ** 2) / 6, sg = (F * l) / 4 / W; if ((sg <= s && 2 * top >= e + 2) || D > 600) return { D, top, sg }; }
}

// Origin: middle of the mouth, the shank along +Z; up: height of the underside of the bearing above it
export const hookReach = (h) => h.a1 / 2 + h.h2;
export const hookPart = (key, h, up) => ({
  key, name: `Kanca no. ${String(h.no).replace(".", ",")} ${h.cls}`, mat: "Çelik", text: "Dövme çelik", std: `DIN 15401-1 no. ${String(h.no).replace(".", ",")} ${h.cls}`,
  build: (m) => {
    const ri = h.a1 / 2, k = 0.8, pow = (v) => Math.sign(v) * Math.abs(v) ** k, N = 16, sk = [];
    // a section in the half plane at the angle f round the mouth: from radius a, t deep, w wide at the mouth, narrower outside
    const cut = (f, a, t, w, slim = 0.35) => {
      const P = Array.from({ length: N }, (_, i) => { const q = (i * 2 * Math.PI) / N, c = pow(Math.cos(q)), r = a + (t * (1 + c)) / 2; return [r, ((w * (1 - slim * (0.5 + c / 2))) / 2) * pow(Math.sin(q))]; });
      const g = ((f % 360) + 360) % 360, side = g > 180 ? -1 : 1, plane = g === 180 ? { std: "XY", d: 0 } : m.add(`pl${sk.length}`, "plane", `Kesit düzlemi ${sk.length + 1}`, { kind: "angle", base: { std: "XY" }, axis: { axis: "Y" }, angle: side > 0 ? 180 - g : 360 - g });
      put(typeof plane === "string" ? { plane } : plane, P.map(([r, y]) => (g === 180 ? [-r, y] : [y, side * r])));
    };
    const put = (plane, pts) => sk.push(m.sketch(`s${sk.length}`, `Kanca kesiti ${sk.length + 1}`, plane, [{ id: "c", type: "spline", layer: "0", color: "BYLAYER", closed: true, pts }]));
    const z0 = 1.5 * h.a1, round = (z, r) => put({ std: "XY", d: z }, Array.from({ length: N }, (_, i) => { const q = (i * 2 * Math.PI) / N; return [-r * Math.cos(q), r * Math.sin(q)]; }));
    round(z0 + 0.3 * h.d1, h.d1 / 2); round(z0, h.d1 / 2);
    cut(130, ri * 1.02, h.d1 * 0.6 + h.h1 * 0.4, h.d1 * 0.6 + h.b1 * 0.4, 0.2); cut(155, ri, h.h1 * 0.96, h.b1); cut(180, ri, h.h1, h.b1); cut(225, ri, (h.h1 + h.h2) / 2, (h.b1 + h.b2) / 2);
    cut(270, ri, h.h2, h.b2); cut(305, ri, h.h2 * 0.9, h.b2 * 0.95); cut(335, ri * 1.02, h.h2 * 0.72, h.b2 * 0.82); cut(362, ri * 1.1, h.h2 * 0.5, h.b2 * 0.64); cut(382, ri * 1.26, h.h2 * 0.3, h.b2 * 0.44, 0.1); cut(393, ri * 1.42, h.h2 * 0.12, h.b2 * 0.2, 0);
    const b = m.add("body", "loft", "Kanca", { sketches: sk, op: "new" }), from = z0 + 0.3 * h.d1;
    m.add("shank", "extrude", "Kanca sapı", { sketch: m.sketch("ssk", "Sap taslağı", { std: "XY", d: from }, [circle("c", [0, 0], h.d1 / 2)]), op: "add", h: up - from, target: b });
    m.add("neck", "extrude", "Dişli sap", { sketch: m.sketch("nsk", "Dişli sap taslağı", { std: "XY", d: up - 1 }, [circle("c", [0, 0], h.d / 2)]), op: "add", h: h.H + h.nut + 1, target: b });
    m.add("lockslot", "extrude", "Emniyet laması kanalı", { sketch: m.sketch("lssk", "Emniyet laması kanalı", { std: "XY", d: up + h.H + h.nut }, outline(corners([[-h.D, -slotOf(h) / 2], [h.D, -slotOf(h) / 2], [h.D, slotOf(h) / 2], [-h.D, slotOf(h) / 2]]))), op: "cut", h: slotOf(h), target: b });
  },
});
export const hookNeed = (h) => Math.ceil(1.5 * h.a1 + 0.3 * h.d1 + 5); // least height of the shoulder above the mouth
// The nut and the two washers of the thrust bearing with its balls; origin: underside of the bearing, along +Z
const slotOf = (h) => Math.max(6, Math.round(h.d / 6)); // the bar that locks nut and shank
export const nutPart = (key, h) => ({ key, name: `Kanca somunu Ø${h.d}`, mat: "C45 çelik", text: "C45, emniyet laması ve 2 cıvatasıyla", std: "DIN 15413", build: (m) => { const w = slotOf(h), rect = (x, y) => outline(corners([[-x, -y], [x, -y], [x, y], [-x, y]])), b = m.add("body", "extrude", "Kanca somunu", { sketch: m.sketch("sk", "Somun taslağı", { std: "XY", d: 0 }, [circle("o", [0, 0], h.D / 2 - 1), circle("i", [0, 0], h.d / 2 + 0.02)]), op: "new", h: h.nut }); m.add("slot", "extrude", "Kilit kanalı", { sketch: m.sketch("lsk", "Kilit kanalı taslağı", { std: "XY", d: h.nut }, rect(h.D, w / 2)), op: "cut", h: w, target: b }); m.add("bar", "extrude", "Emniyet laması", { sketch: m.sketch("bsk", "Emniyet laması taslağı", { std: "XY", d: h.nut - w }, rect(0.42 * h.D, w / 2)), op: "new", h: w }); } });
export const thrustPart = (key, h) => ({ key, name: `Eksenel bilyalı rulman ${h.bearing}`, mat: "Çelik", text: "Rulman çeliği", std: `DIN 711 ${h.bearing}`, build: (m) => {
  const { Dw, dm, Z } = ballsIn(h), t = (h.H - 0.55 * Dw) / 2, r = 0.53 * Dw, mid = h.H / 2, ax = { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [0, -5], p2: [0, h.H + 5] };
  [["low", "Alt bilezik", h.d / 2 + 0.2, h.D / 2, 0, t, 1], ["high", "Üst bilezik", h.d / 2, h.D / 2 - 0.2, h.H - t, h.H, -1]].forEach(([role, name, a, b, z0, z1, s]) => {
    const cy = mid + s * (r - Dw / 2), face = s > 0 ? z1 : z0, w = Math.acos(Math.min(1, Math.abs(cy - face) / r)), g = r * Math.sin(w), q = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    const P = s > 0 ? [[a, z0], [b, z0], [b, z1], [dm / 2 + g, z1], null, [a, z1]] : [[a, z1], [b, z1], [b, z0], [dm / 2 + g, z0], null, [a, z0]];
    const E = []; P.forEach((p, i) => { if (!p) return; if (P[i + 1] === null) E.push({ id: i, p, arc: [[dm / 2, cy], r, q - w, q + w] }, { id: `${i}e`, p: [dm / 2 - g, face] }); else E.push({ id: i, p }); });
    m.add(role, "revolve", name, { sketch: m.sketch(`${role}sk`, `${name} kesiti`, { std: "XZ", d: 0 }, [...outline(E), ax]), angle: 360, op: "new" });
  });
  const ball = m.add("ball", "revolve", "Bilya", { sketch: m.sketch("bsk", "Bilya kesiti", { std: "XZ", d: 0 }, [{ id: "b0", type: "arc", layer: "0", color: "BYLAYER", c: [dm / 2, mid], r: Dw / 2, a0: 0, a1: Math.PI }, { id: "b1", type: "line", layer: "0", color: "BYLAYER", p1: [dm / 2 - Dw / 2, mid], p2: [dm / 2 + Dw / 2, mid] }, { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [dm / 2 - Dw, mid], p2: [dm / 2 + Dw, mid] }]), angle: 360, op: "new" });
  m.add("balls", "circular", "Bilyalar", { feats: [ball], axis: { sketch: m.sketch("axsk", "Rulman ekseni", { std: "XZ", d: 0 }, [ax]), line: `${m.id("axsk")}ax` }, count: Z });
} });
