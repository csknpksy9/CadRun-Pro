// Extrusion blow moulds ("Kalıp Araçları > Plastik"): the calculation; blowmodel.js builds the mould from `out`.
// The part comes from backend/blows.py: it stands on y = 0 with its mouth up, the halves meet at z = 0 and open along z, the mouth is at x = 0.
// Sources: "Blow molding" in the Encyclopedia of Polymer Science and Technology (pinching force per length, relief of 90 % of the walls at 45°,
// blow ratio up to 4, shrinkage), Plastics Technology "How to size a machine and tooling" (the larger of pinching and blowing force counts),
// LyondellBasell "A guide to polyolefin blow molding" (pinching edge 0.1 to 0.5 mm, vents 0.05 to 0.1 mm, air 80 to 120 psi, water 4 to 20 °C).
// The parison over a handle, 4 mm wider than it, and its shifted middle; swelling of the parison, heights of the neck and base blocks and sizes of screws and pins are common values or own choice.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { coolingTime } from "./mould";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const pass = (x) => !!x;
const neat = (v) => +v.toFixed(3);
// pinch: N/cm of pinched length, Sd, St: how much the parison grows in diameter and in thickness behind the die; the rest as in PLASTICS of mould.js
export const RESINS = {
  HDPE: {
    n: "PE-HD",
    al: 0.12,
    Tm: 200,
    Tw: 15,
    Te: 75,
    sh: 2.2,
    rho: 0.955,
    cp: 2.8,
    pinch: 1230,
    Sd: 1.35,
    St: 1.8,
    vent: 0.07,
  },
  LDPE: {
    n: "PE-LD",
    al: 0.12,
    Tm: 180,
    Tw: 15,
    Te: 60,
    sh: 1.6,
    rho: 0.92,
    cp: 2.8,
    pinch: 900,
    Sd: 1.4,
    St: 1.8,
    vent: 0.07,
  },
  PP: {
    n: "PP",
    al: 0.095,
    Tm: 215,
    Tw: 20,
    Te: 80,
    sh: 1.7,
    rho: 0.905,
    cp: 2.6,
    pinch: 1400,
    Sd: 1.3,
    St: 1.6,
    vent: 0.05,
  },
  PVC: {
    n: "PVC",
    al: 0.1,
    Tm: 190,
    Tw: 15,
    Te: 65,
    sh: 0.6,
    rho: 1.35,
    cp: 1.5,
    pinch: 880,
    Sd: 1.2,
    St: 1.35,
    vent: 0.05,
  },
  PC: {
    n: "PC",
    al: 0.092,
    Tm: 250,
    Tw: 60,
    Te: 125,
    sh: 0.6,
    rho: 1.2,
    cp: 1.9,
    pinch: 1750,
    Sd: 1.1,
    St: 1.2,
    vent: 0.05,
  },
  PETG: {
    n: "PET-G",
    al: 0.1,
    Tm: 215,
    Tw: 15,
    Te: 65,
    sh: 0.4,
    rho: 1.27,
    cp: 1.9,
    pinch: 980,
    Sd: 1.15,
    St: 1.3,
    vent: 0.05,
  },
};
const THICK = [46, 56, 66, 76, 86, 96, 116, 136, 156, 196, 246];
const FORCES = [20, 30, 50, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000];
// under: block below the bottom, tall: least height of the neck block, edge: from the outer cavity to the side, plate: back plate, over: how far it
// stands out, knife: striker plate, post: guide pillar, bush: its bush, tail: parison below the bottom, head: parison above the mouth
export const BLOW = {
  under: 30,
  tall: 42,
  edge: 38,
  plate: 20,
  over: 25,
  knife: 12,
  knifeDeep: 40,
  post: 14,
  bush: 20,
  tail: 25,
  head: 30,
  M: 10,
};
// The sample bottle: outer and inner profile [y, r]
const OUT = [
  [0, 0],
  [0, 26],
  [2, 29],
  [5, 30],
  [100, 30],
  [118, 24],
  [124, 14],
  [126, 12],
  [150, 12],
  [150, 0],
];
const IN = [
  [1.2, 0],
  [1.2, 25.5],
  [2.9, 28],
  [5.5, 28.8],
  [99.7, 28.8],
  [117.2, 22.9],
  [123, 13],
  [125.5, 10.4],
  [151, 10.4],
  [151, 0],
];
const radius = (P, y) => {
  for (let i = 1; i < P.length; i++) {
    const [[a, r], [b, R]] = [P[i - 1], P[i]];
    if (b > a && y >= a && y <= b) return r + ((R - r) * (y - a)) / (b - a);
  }
  return 0;
};
const solidOf = (P) =>
  P.slice(1).reduce((V, [b, R], i) => V + ((b - P[i][0]) * PI * (P[i][1] ** 2 + P[i][1] * R + R * R)) / 3, 0);
const sampleRows = Array.from({ length: 61 }, (_, i) => {
  const y = Math.min(149.85, Math.max(0.3, 2.5 * i));
  const r = radius(OUT, y);
  return [y, -r, r, -r, r, 2 * radius(IN, y), 2 * PI * r];
});
const hollow = solidOf(IN) - PI * 10.4 ** 2;
const full = solidOf(OUT);
export const BOTTLE = {
  name: "Örnek şişe",
  blow: true,
  box: [-30, 0, -30, 30, 150, 30],
  V: full - hollow,
  A: 28500,
  hold: hollow,
  s: 1.2,
  proj: 7750,
  bore: 20.8,
  neck: 24,
  rows: sampleRows,
  stuck: 0,
  way: "z",
  prof: { out: OUT, in: IN },
};

export const BLOWS = {
  blow: {
    label: "Şişirme Kalıbı",
    group: "kalip",
    title: "Plastik Kalıpları",
    icon: "Boxes",
    // Source: Sıkma kuvveti, kesme kenarı, çapak yuvası ve şişirme oranı: Encyclopedia of Polymer Science, LyondellBasell ve Plastics Technology kılavuzları; hortumun şişmesi yaygın değerler
    note: "Şişe ve bidon gibi içi boş parçalar için ekstrüzyon şişirme kalıbı. İki yarım kalıp sıcak hortumun üstüne kapanır, dipte hortumu sıkıp kaynatır, hava hortumu kalıba yaslar. Kalıp; dip, gövde ve boyun bloklarından, çakı plakalarından, üfleme piminden ve arka plakalardan kurulur. Kulplu bidonda hortum kulpu da örtecek genişlikte seçilir, kulpun içinde kesme kenarı ve çapak yuvası açılır.",
    inputs: [
      { k: "part", l: "İçi boş parça", t: "part", d: BOTTLE },
      sel(
        "plastic",
        "Plastik",
        "HDPE",
        Object.entries(RESINS).map(([k, q]) => [k, q.n]),
      ),
      sel("n", "Göz sayısı", "1", [
        ["1", "1"],
        ["2", "2"],
      ]),
      num("dp", "Hortum çapı (0: otomatik)", "mm", 0),
      num("s", "Et kalınlığı (0: modelden)", "mm", 0),
      num("sh", "Çekme payı (0: plastiğe göre)", "%", 0),
      num("P", "Üfleme basıncı", "bar", 7),
      num("SF", "Kapama emniyeti", "", 1.2),
      num("land", "Kesme kenarı genişliği", "mm", 0.3),
      num("idle", "Hortum alma, açma ve çıkarma süresi", "s", 8),
      num("dT", "Suyun ısınması", "°C", 3),
      sel("steel", "Gövde malzemesi", "al", [
        ["al", "Alüminyum 7075"],
        ["st", "1.2311, ön sertleştirilmiş"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const q = RESINS[v.plastic];
      const n = +v.n;
      const warn = [];
      need(p?.rows?.length > 5, "Parça okunamadı; modelden yeniden okuyun");
      const sh = v.sh || q.sh;
      need(sh > -1 && sh < 10, "Çekme payı yüzde 10'dan küçük olmalı");
      need(v.P >= 2 && v.P <= 15, "Üfleme basıncı 2 ile 15 bar arasında olmalı");
      need(v.land >= 0.1 && v.land <= 3, "Kesme kenarı 0,1 ile 3 mm arasında olmalı");
      need(v.SF >= 1, "Kapama emniyeti en az 1 olmalı");
      const k = 1 + sh / 100;
      const box = p.box.map((x) => x * k);
      const H = box[4];
      const rows = p.rows.map((r) => r.map((x) => x * k));
      const s = v.s || p.s;
      const half = (r) => Math.max(-r[1], r[2]);
      const least = (r) => Math.min(-r[1], r[2]);
      const wide = Math.max(...rows.map(half)); // the widest place from the axis of the mouth
      const across = Math.max(...rows.map((r) => r[2] - r[1]));
      const round = Math.max(...rows.map((r) => r[6]));
      const bore = p.bore * k;
      const neck = p.neck * k;
      need(s > 0.2 && s < bore / 2, "Et kalınlığı anlaşılamadı; değerini elle yazın");
      // A handle: the flat parison has to lie over all of it, so that both its sides are pinched together round the opening. Its middle moves
      // from the axis of the mouth towards the handle, no further than the neck needs
      const holes = (p.holes || []).map((c) => c.map((x) => x * k));
      const grip = holes.map((c) => {
        const side = c[0] + c[2] > 0 ? 2 : 1;
        const near = rows.filter((e) => e[0] >= c[1] && e[0] <= c[3]);
        const out = Math.max(...near.map((e) => Math.abs(e[side])));
        return { out, side: side === 2 ? 1 : -1, thick: Math.max(4, out - Math.max(Math.abs(c[0]), Math.abs(c[2]))) };
      });
      const both = new Set(grip.map((c) => c.side)).size > 1;
      const most = Math.max(0, ...grip.map((c) => c.out));
      const cover = !grip.length ? 0 : both ? 2 * most + 8 : most + neck / 2 + 8;
      const off = !grip.length || both ? 0 : neat((grip[0].side * (most - neck / 2)) / 2);
      // ---------- parison ----------
      const slim = 0.9 * bore; // drops through the mouth, so that the neck has no flash
      const stiff = Math.sqrt((4.5 * s * round) / PI); // thinner, its wall would fill the parison
      const auto = Math.max(across / slim <= 3.6 ? slim : across / 2.5, stiff, (2 * cover) / PI);
      const dp = v.dp || Math.round(auto * 2) / 2;
      const ratio = across / dp;
      const inside = dp <= bore;
      const tp = (s * round) / (PI * dp);
      need(ratio >= 1.05, "Hortum parçadan geniş; hortum çapını küçültün");
      need(tp < dp / 3, "Bu et kalınlığı için hortum çok ince; hortum çapını büyütün");
      const flat = (PI * dp) / 2 + tp; // width of the parison pressed flat
      need(
        flat >= cover - 6,
        `Hortum kulpu örtmüyor: yassı eni ${f2(flat)} mm, en az ${f2(cover - 6)} mm gerekir; hortum çapını büyütün`,
      );
      const lead = H + BLOW.tail + BLOW.head;
      const shot = ((PI * (dp - tp) * tp * lead) / 1000) * q.rho * n;
      const net = (p.V / 1000) * q.rho * n;
      if (shot < 1.02 * net)
        warn.push("Hortumun ağırlığı parçaya yetmiyor; hortum çapını ya da et kalınlığını artırın");
      if (ratio > 4) warn.push("Şişirme oranı 4'ü geçiyor; köşeler incelir, hortum çapını büyütün");
      if (p.stuck > 0.02)
        warn.push(
          `Yüzeyin yaklaşık % ${say(p.stuck * 100, 2)} kadarı açılma yönünde ters (dip çukuru ya da vida dişi); parça buradan esneyerek çıkar`,
        );
      // ---------- flash pockets [x0, y0, x1, y1] about each cavity ----------
      const room = flat / 2 + 4;
      const fits = (r) =>
        off ? -r[1] >= room - off + v.land + 1 && r[2] >= room + off + v.land + 1 : least(r) >= room + v.land + 1;
      const low = rows.find(fits);
      const high = [...rows].reverse().find(fits);
      if (!low && !holes.length) warn.push("Hortum parçanın her yanından taşıyor; çapak bütün çevrede kesilir");
      const deep = Math.max(0.5, 0.9 * tp);
      const base = -BLOW.under;
      const pockets = low ? [[off - room, base - 1, off + room, low[0]]] : [[off - room, base - 1, off + room, H + 1]];
      const from = Math.min(
        high?.[0] ?? H,
        ...holes.map((c, i) => Math.max(c[1] - 2 * grip[i].thick - 5, low?.[0] ?? 0)),
      );
      if (low && !inside) pockets.push([off - room, from, off + room, H + 1]);
      if (holes.some((c) => Math.min(c[2] - c[0], c[3] - c[1]) < 2 * (v.land + deep) + 4))
        warn.push("Kulpun içi çok dar; çapağı elle kesmek gerekir, açıklığı büyütün");
      // ---------- blocks ----------
      const slimRows = [];
      for (const r of [...rows].reverse()) {
        if (r[2] - r[1] > 1.25 * neck) break;
        slimRows.push(r);
      }
      const y0 = slimRows.at(-1)?.[0] ?? H; // where the neck begins
      const yn = Math.min(y0 - 8, H - BLOW.tall);
      const filledAt = rows.find((r) => half(r) >= 0.97 * wide)?.[0] ?? 0;
      const yb = Math.round(Math.min(Math.max(filledAt, 8), Math.max(8, 0.2 * H)) * 2) / 2;
      const hb = yn - yb;
      need(
        hb >= 64,
        `Parça bu kalıp için çok kısa; boyun ile dip arasında en az 64 mm gövde gerekir (şimdi ${f2(hb)} mm)`,
      );
      const d = hb < 90 ? 8 : 10;
      const reach = Math.max(wide, room + Math.abs(off));
      const Xc = n === 1 ? 0 : reach + 10;
      const W = roundUp(2 * (Xc + reach + BLOW.edge), 10);
      const cav = n === 1 ? [0] : [-Xc, Xc];
      // ---------- cooling: level holes through every block, 13 mm behind the cavity ----------
      const depthAt = (y) =>
        Math.max(0, ...rows.filter((r) => Math.abs(r[0] - y) <= d + H / 60).map((r) => Math.max(-r[3], r[4])));
      const m = Math.max(2, Math.floor(hb / (3.6 * d)));
      const gap = hb / m;
      const zone = (y) => ({ y: +y.toFixed(3), z: +Math.max(depthAt(y) + 13 + d / 2, deep + 20).toFixed(3) });
      const lines = {
        base: [zone(base / 2)],
        body: Array.from({ length: m }, (_, i) => zone(yb + (i + 0.5) * gap)),
        neck: [zone((H + yn) / 2)],
      };
      const all = Object.values(lines).flat();
      const T = THICK.find((t) => t >= Math.max(...all.map((c) => c.z)) + d / 2 + 5 + 2 * BLOW.M);
      need(T, "Parça bu kalıp için çok derin");
      const posts = (m > 2 ? [1, m - 1] : [1]).map((i) => +(yb + i * gap).toFixed(3));
      // ---------- forces ----------
      const top = inside ? 0 : flat - neck + 2 * (H - (low ? from : 0));
      // beside a handle the parison hangs out as far up as the part is narrower than it
      const beyond = [off - room + 4, off + room - 4].map(
        (x, i) => rows.filter((e) => (i ? e[2] < x : e[1] > x)).length,
      );
      const round0 = low
        ? flat + top
        : holes.length
          ? 2 * flat - neck + ((beyond[0] + beyond[1]) / rows.length) * H
          : 2 * (H + flat);
      const cut = round0 + holes.reduce((g, c) => g + c[4], 0);
      const Fk = ((q.pinch * cut) / 10) * n;
      const proj = p.proj * k * k * n;
      const Fb = (v.P / 10) * proj;
      const F = Math.max(Fk, Fb);
      const press = upTo((v.SF * F) / 1000, FORCES);
      need((v.SF * F) / 1000 <= FORCES.at(-1), "Kapama kuvveti seçilebilecek makinelerden büyük");
      // ---------- cooling ----------
      const tc = coolingTime(2 * s, q); // one side only: like a wall twice as thick between two
      const cycle = tc + v.idle;
      const power = ((shot / 1000) * q.cp * (q.Tm - q.Te)) / cycle;
      const water = (power / (4.186 * v.dT)) * 60;
      const turbulent = (10000 * PI * (d / 1000) * 1e-6 * 1000 * 60) / 4; // l/min for Re = 10 000 at 20 °C
      const loops = 2 * 3; // every block of each half has its own circuit
      const flow = Math.max(water / loops, turbulent);
      const db = (bore + neck) / 2; // where the blow pin shears the mouth
      let Lt = Math.max(6, H - y0);
      for (const r of rows)
        if (r[0] > H - Lt && r[0] < H - 0.5 && r[5] > 0 && r[5] < bore - 0.4) Lt = H - r[0] - H / 60;
      need(Lt >= 4, "Ağzın içi üfleme pimi için çok kısa ya da daralıyor");
      const bar = (a, b, c, e) => [
        [a, b],
        [c, b],
        [c, e],
        [a, e],
      ];
      const skin = [...rows.map((r) => [r[1], r[0]]), ...[...rows].reverse().map((r) => [r[2], r[0]])];
      const at = (P, x) => P.map((c) => [c[0] + x, c[1]]);
      return {
        warn,
        figure: {
          title: "Yarım kalıp, ayırma yüzeyinden",
          label: "Şişirme kalıbı",
          polys: [
            [bar(-W / 2, base, W / 2, yb), "a"],
            [bar(-W / 2, yb, W / 2, yn), "g"],
            [bar(-W / 2, yn, W / 2, H), "a"],
            ...all.map((c) => [bar(-W / 2, c.y - d / 2, W / 2, c.y + d / 2), "p"]),
            ...cav.flatMap((x) =>
              pockets.map((c) => [at(bar(c[0], Math.max(base, c[1]), c[2], Math.min(H, c[3])), x), "m"]),
            ),
            ...cav.map((x) => [at(skin, x), "s"]),
            ...cav.flatMap((x) => holes.map((c) => [at(bar(...c.slice(0, 4)), x), "m"])),
          ],
          key: [
            ["s", "Parça"],
            ["m", "Çapak yuvası"],
            ["p", "Soğutma kanalı (arkada)"],
            ["a", "Dip ve boyun bloğu"],
            ["g", "Gövde bloğu"],
          ],
        },
        out: {
          part: p,
          plastic: q.n,
          metal: v.steel,
          k,
          sh,
          s,
          n,
          H,
          W,
          T,
          d,
          cav,
          base,
          yb,
          yn,
          lines,
          posts,
          pockets,
          deep,
          land: v.land,
          bore,
          neck,
          db,
          Lt,
          dp,
          tp,
          inside,
          off,
          press,
          cycle,
          vent: q.vent,
          flow,
        },
        rows: [
          ["Yarım kalıp", `${f2(W)}×${f2(H - base)}×${T}`, "mm, arka plakasız"],
          ["Göz sayısı", n, ""],
          ["Şişe hacmi, ağza kadar", p.hold / 1000, "ml"],
          ["Parça ağırlığı", net / n, "g"],
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          [
            "Hortum",
            `Ø${f2(dp)}`,
            `mm, et ${f2(tp)} mm ; ${inside ? "ağzın içinden iner" : "ağızdan geniş, omuzda da kesilir"}`,
          ],
          ...(holes.length
            ? [["Kulp", holes.length, `açıklık ; yassı hortum ${f2(flat)} mm, kulpu örtmek için ${f2(cover - 6)} mm`]]
            : []),
          ...(off ? [["Hortum ekseninin kayması", Math.abs(off), "mm, ağzın ekseninden kulpa doğru"]] : []),
          ["Şişirme oranı", ratio, "en çok 4", pass(ratio <= 4)],
          ["Kafa: kalıp çapı ve aralığı", `Ø${f2(dp / q.Sd)}`, `mm, aralık ${f2(tp / q.St)} mm`],
          ["Hortum ağırlığı, bir baskı", shot, `g (çapak % ${say(Math.max(0, 1 - net / shot) * 100, 2)})`],
          ["Kesme kenarı", v.land, `mm, 45° ; çapak yuvası her yarımda ${f2(deep)} mm`],
          ["Sıkma kuvveti", Fk / 1000, `kN (${f2(cut * n)} mm kesme)`],
          ["Hava kuvveti", Fb / 1000, `kN (${f2(v.P)} bar)`],
          ["Seçilen kapama", press, `kN (gereken ${say((v.SF * F) / 1000)} kN)`],
          ["Soğuma süresi", tc, "s"],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor((3600 / cycle) * n), "parça"],
          ["Soğutma gücü", power, "kW"],
          ["Soğutma suyu", flow, `l/dk her devrede, ${loops} devre (Re en az 10000)`],
          ["Hava kanalı derinliği", q.vent, "mm"],
        ],
        steps: [
          ["Hortum eti", "tp = s·U/(π·dp)", `${f2(s)}·${f2(round)}/(π·${f2(dp)}) = ${f2(tp)} mm`],
          ["Şişirme oranı", "B = D/dp", `${f2(across)}/${f2(dp)} = ${f2(ratio)}`],
          ["Sıkma kuvveti", "F = q·L", `${q.pinch} N/cm · ${f2((cut * n) / 10)} cm = ${say(Fk / 1000)} kN`],
          [
            "Hava kuvveti",
            "F = p·A",
            `${f2(v.P)} bar · ${say(proj / 100)} cm² = ${say(Fb / 1000)} kN ; ikisinin büyüğü alınır`,
          ],
          ["Çapak yuvası", "h = 0,9·tp", `0,9·${f2(tp)} = ${f2(deep)} mm, her yarımda`],
          [
            "Soğuma",
            "t = (2s)²/(π²·a)·ln(4/π·(Tm − Tw)/(Te − Tw))",
            `(2·${f2(s)})²/(π²·${f2(q.al)})·ln(…) ; ${say(tc)} s, yalnız dıştan soğur`,
          ],
          ["Soğutma", "P = m·c·(Tm − Te)/t", `${say(power)} kW ; ${say(water)} l/dk`],
          ["Kafa", "Ds = dp/Sd ; b = tp/St", `Sd = ${f2(q.Sd)}, St = ${f2(q.St)}`],
        ],
      };
    },
  },
};
