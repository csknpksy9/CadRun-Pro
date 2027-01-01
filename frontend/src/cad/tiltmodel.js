// What a tilting gravity die has beside the halves, from the answer of tilt.js: the basin on the upper side of the moving half and the bar on the
// fixed half that closes it. Own axes of both: x out from the side of the die, y across, z over the parting plane.
import { place } from "./machasm";
import { outline } from "./machmodel";
import { box4 } from "./machparts";
import { blockPart } from "./diebendmodel";
import { capScrew } from "./diemodel";
import { across } from "./dieframe";
import { HEADS } from "./mould";
import { along, longest } from "./mouldmodel";
import { slab } from "./sidecoremodel";
import { BASIN } from "./tilt";

const neat = (x) => +x.toFixed(4) + 0;
const f2 = (v) => String(+(+v).toFixed(2)).replace(".", ",");
const DEEP = { 10: 22, 8: 18 }; // threads in the halves
const EAR = 12; // thickness of the ears
const TILT = Math.tan((BASIN.fall * Math.PI) / 180);

// Places of the screws on the upper side of a half, x from the middle of the mouth, z over the parting plane
export const seats = (o, up) => {
  const t = o.tilt;
  return up
    ? [-1, 1].map((i) => [neat(i * 0.3 * t.W), neat(t.stop + BASIN.bar / 2)])
    : [-1, 1].flatMap((i) => [-13, 13 - o.hl].map((z) => [neat(i * t.ear), z]));
};
const size = (up) => (up ? 8 : 10);
export function basinCuts(m, body, o, up) {
  const [sx, sy] = o.shift;
  const d = size(up);
  const top = neat(sy + o.b / 2);
  const C = seats(o, up).map(([x, z]) => ({ x: neat(x + o.tilt.x + sx), z, d: neat(0.85 * d) }));
  along(m, body, "basin", up ? "Eşik dişleri" : "Pota dişleri", C, neat(top - DEEP[d]), top);
}
export function basinNote(o, up) {
  const C = seats(o, up);
  const z = [...new Set(C.map((c) => f2(Math.abs(c[1]))))].join(" ve ");
  const at = `ağzın ortasından ±${f2(Math.abs(C[0][0]))} mm, ayırma yüzeyinden ${z} mm`;
  return up
    ? `Üst yüzde eşik için ${C.length}×M8 derinlik ${DEEP[8] - 2}: ${at}`
    : `Üst yüzde pota için ${C.length}×M10 derinlik ${DEEP[10] - 2}: ${at}`;
}

// Drawn from the side and from the die, where the holes are seen; L: sizes in the view from the die, x across
const fromDie = (part, L) => ({
  ...part,
  spec: {
    ...part.spec,
    views: part.spec.views.filter((w) => w.id !== "top"),
    dims: [...part.spec.dims.filter((c) => c.v !== "top"), ...L.map((c) => ({ v: "left", ...c }))],
  },
});
// zp: height of the parting plane in the assembly
export function basinParts(q, o, zp) {
  const t = o.tilt;
  const w = BASIN.wall;
  const r = t.W / 2;
  const low = neat(t.lip - t.L * TILT); // the deepest point of the floor
  const under = neat(w * Math.hypot(1, TILT)); // the floor is as thick as the walls
  const spot = place([t.x, neat(o.b / 2), zp], [0, 1, 0], [-1, 0, 0], [0, 0, 1]);
  const S = BASIN.slit;
  const ear = neat(r + w + BASIN.ear);
  const lowSeats = seats(o, false);
  const basin = blockPart({
    key: "basin",
    name: "Döküm potası",
    text: "S355",
    prof: [
      [0, neat(t.lip - under)],
      [neat(t.L + w), neat(low - under - w * TILT)],
      [neat(t.L + w), t.top],
      [S, t.top],
      [S, 0],
      [0, 0],
    ],
    y: [neat(-r - w), neat(r + w)],
    cutY: 0,
    hidden: false,
    dims: [
      { v: "front", k: "h", a: [0, t.top], b: [t.L, t.top], side: 1 },
      { v: "front", k: "v", a: [neat(t.L + w), 0], b: [neat(t.L + w), t.top], side: 1 },
    ],
    notes: [
      `Sacları ${w} mm; içten kaynaklı, köşeler R5. Taban ağızdan başlayarak ${BASIN.fall}° aşağı eğimlidir`,
      `Kulaklarda 4×Ø11: ortadan ±${f2(t.ear)} mm, ayırma yüzeyinden 13 ve ${f2(o.hl - 13)} mm`,
      `Sabit yarımın üstünde kalan yan saclar ${f2(S)} mm boşlukla durur; kalıp açılırken sürtmez`,
      "İçi yalıtkan kaplanır ya da seramik elyafla astarlanır, kalıba oturan yüz macunla sızdırmaz yapılır",
    ],
    extra: (m, b) => {
      m.add("well", "extrude", "Potanın içi", {
        sketch: m.sketch(
          "wellsk",
          "Potanın içi taslağı",
          { std: "XZ", d: neat(-r) },
          outline(
            [
              [-2, t.lip],
              [0, t.lip],
              [t.L, low],
              [t.L, neat(t.top + 2)],
              [-2, neat(t.top + 2)],
            ].map(([x, y]) => ({ p: [x, y] })),
          ),
        ),
        op: "cut",
        flip: 1,
        h: neat(2 * r),
        target: b,
      });
      for (const [i, y0, y1] of [
        [0, -ear, neat(-r - w / 2)],
        [1, neat(r + w / 2), ear],
      ])
        slab(m, b, `ear${i}`, "Bağlama kulağı", [0, y0, EAR, y1], neat(2 - o.hl), neat(o.hl - 3), "add");
      const C = lowSeats.map(([x, z]) => ({ y: -x, z, d: 11 }));
      across(m, b, "seats", "Cıvata delikleri", 0, C, EAR);
    },
  });
  const [z0, z1] = [neat(2 - o.hl), -1];
  q.add(
    fromDie(basin, [
      { k: "h", a: [-r, t.top], b: [r, t.top], side: 1 },
      { k: "h", a: [neat(-r - w), t.top], b: [neat(r + w), t.top], side: 1 },
      { k: "h", a: [-t.ear, -13], b: [t.ear, -13], side: -1 },
      { k: "h", a: [-ear, z0], b: [ear, z0], side: -1 },
      { k: "v", a: [t.ear, neat(13 - o.hl)], b: [t.ear, -13], side: 1 },
      { k: "v", a: [ear, z0], b: [ear, z1], side: 1 },
      { k: "dia", c: [-t.ear, -13], r: 5.5, ang: 130, pre: "4×" },
    ]),
    spot,
  );
  const mid = neat(t.stop + BASIN.bar / 2);
  const sill = blockPart({
    key: "sill",
    name: "Pota eşiği",
    text: "1.2344, 44 HRC",
    prof: box4(0, t.stop, t.barH, neat(t.stop + BASIN.bar)),
    y: [neat(S - r), neat(r - S)],
    dims: [],
    notes: [
      `2×Ø9: ortadan ±${f2(0.3 * t.W)} mm, kalınlığın ortasında`,
      `Potanın yan sacları arasında iki yanda ${f2(S)} mm boşlukla durur; metalin sabit yarımın üstüne taşmasını önler`,
    ],
    extra: (m, b) =>
      across(
        m,
        b,
        "seats",
        "Cıvata delikleri",
        0,
        seats(o, true).map(([x, z]) => ({ y: -x, z, d: 9 })),
        t.barH,
      ),
  });
  q.add(
    fromDie(sill, [
      { k: "h", a: [neat(-0.3 * t.W), mid], b: [neat(0.3 * t.W), mid], side: 1 },
      { k: "h", a: [neat(S - r), t.stop], b: [neat(r - S), t.stop], side: -1, tol: "0/-0,1" },
      { k: "v", a: [neat(r - S), t.stop], b: [neat(0.3 * t.W), mid], side: 1 },
      { k: "dia", c: [neat(-0.3 * t.W), mid], r: 4.5, ang: 230, pre: "2×" },
    ]),
    spot,
  );
  for (const [key, up, head] of [
    ["boltp", false, EAR],
    ["boltb", true, t.barH],
  ]) {
    const d = size(up);
    const len = longest(head + DEEP[d] - 2);
    q.add(
      q.parts.find((x) => x.name === `Cıvata M${d}×${len}`) || capScrew(key, d, len, HEADS[d]),
      ...seats(o, up).map(([x, z]) =>
        place([neat(t.x + x), neat(o.b / 2 + head), neat(zp + z)], [0, -1, 0], [1, 0, 0], [0, 0, 1]),
      ),
    );
  }
}
