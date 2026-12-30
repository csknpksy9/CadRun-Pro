// How the part lies on the strip: along it, across it, at an angle or with the least waste, and what each of them makes of the sheet
import { boxOfPts, layouts, moved, points } from "./dieshape";
import { need, num, sel } from "./machfields";

const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
export const LAYS = [
  sel("lay", "Banda yerleştirme", "auto", [
    ["auto", "En az fire"],
    ["flat", "Yatay (uzun kenar bant boyunca)"],
    ["up", "Dikey (uzun kenar banda dik)"],
    ["own", "Açılı (açıyı ben vereceğim)"],
  ]),
  num("th", "Yerleştirme açısı", "°", 0, { when: (v) => v.lay === "own" }),
];
// The angle at which the longer side of the part lies along the strip. A part read from a model may stand askew: then most of
// its straight edges say how it lies (the smallest box would put a cross at 45°), and a round one goes by its smallest box
function flatAngle(part) {
  const size = (i) => {
    const b = boxOfPts(points(moved(part.loops[0], i), 6));
    return [b[2] - b[0], b[3] - b[1]];
  };
  const long = (i) => {
    const [w, h] = size(i);
    return w >= h - 0.01 ? i : i + 90;
  };
  const edges = part.loops[0]
    .filter((q) => q.t === "line")
    .map((q) => {
      const [x, y] = [q.p2[0] - q.p1[0], q.p2[1] - q.p1[1]];
      return { a: ((((-Math.atan2(y, x) * 180) / Math.PI) % 90) + 90) % 90, l: Math.hypot(x, y) };
    });
  const near = (a, b) => Math.min(Math.abs(a - b), 90 - Math.abs(a - b)) < 0.5;
  const sum = (a) => edges.reduce((t, q) => t + (near(a, q.a) ? q.l : 0), 0);
  const top = edges.reduce((m, q) => (!m || sum(q.a) > sum(m.a) + 0.01 ? q : m), null);
  if (top) return long(near(top.a, 0) && top.a > 45 ? 0 : +top.a.toFixed(2));
  let best = null;
  for (let i = 0; i < 90; i++) {
    const [w, h] = size(i);
    if (!best || w * h < best.A * 0.995) best = { A: w * h, th: long(i) };
  }
  return best.th;
}
// The least angle between a bend of the part and the strip, which is rolled along its length; null for a part without bends
export function grainOf(part, th) {
  const A = (part.folds || []).map((q) => {
    const a = (((Math.atan2(q.p2[1] - q.p1[1], q.p2[0] - q.p1[0]) * 180) / Math.PI + th) % 180) + 360;
    return Math.min(a % 180, 180 - (a % 180));
  });
  return A.length ? Math.min(...A) : null;
}
// The chosen layout, all others and the four choices with their use of the sheet. real: what side cutters do to the list
export function layOf({ part, S, margins, v, real = (L) => L }) {
  need(v.lay !== "own" || Number.isFinite(v.th), "Yerleştirme açısını yazın");
  const all = real(layouts(part, S, margins));
  const at = (th) => real(layouts(part, S, margins, [th]))[0];
  const flat = flatAngle(part);
  const L = { auto: all[0], flat: at(flat), up: at((flat + 90) % 180) };
  if (v.lay === "own") L.own = at(v.th % 360);
  const lay = L[v.lay] || L.auto;
  const names = {
    auto: (a) => `En az fire, ${a}°`,
    flat: (a) => `Yatay, ${a}°`,
    up: (a) => `Dikey, ${a}°`,
    own: (a) => `Açılı, ${a}°`,
  };
  const grain = grainOf(part, lay.th);
  const options = Object.entries(L).map(([k, q]) => ({
    key: k,
    l: names[k](f2(q.th)),
    use: q.use * 100,
    t: `adım ${f2(q.step)}, bant ${f2(q.B)} mm`,
    on: k === (L[v.lay] ? v.lay : "auto"),
    set: { lay: k },
  }));
  const say =
    grain !== null && grain < 45
      ? [
          `Bu yerleşimde bir büküm bandın hadde yönüyle ${f2(grain)}° yapıyor; 45°'den küçükse büküm çatlamaya yatkın olur. Sonra bükülecek parçada başka bir açı seçin ya da büküm yarıçapını büyütün`,
        ]
      : [];
  return { lay, all, options, say };
}
