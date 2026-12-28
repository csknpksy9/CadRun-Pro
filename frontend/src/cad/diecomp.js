// Compound dies ("Kalıp Araçları > Sac Metal"): holes and outline in one stroke. The calculation; diecompmodel.js builds the die from `out`.
// Built as in S. Ataşimşek, Sac Kalıpları (1977), figures 615 and 701: the die ring and the piercing punches above, the punch that is a
// die for the holes at the same time below. Rubber springs lift the strip off it, the knock-out bar of the press pushes the part out of the ring.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import {
  CAPS,
  DIESCREWS,
  EDGE,
  HOLDERS,
  LAND,
  PRESSES,
  PULL,
  SHANKS,
  TOOLS,
  WORK,
  between,
  clearance,
  factor,
  plateFor,
  postFor,
  rimOf,
  row,
  stopAt,
  webs,
} from "./diecalc";
import {
  SAMPLE,
  along,
  boxOfPts,
  gap,
  inside,
  layouts,
  moved,
  points,
  roundOf,
  toEdge,
  turnedOver,
  within,
} from "./dieshape";

const G = 9.80665;
const PI = Math.PI;
const E = 210000;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
// Least wall between two cutting edges of the lower punch by thickness of the sheet, for an inverted compound die (values in common use, not found in the sources at hand; `wm` in the form overrides them)
const WALL = [
  [0.4, 1.4],
  [0.5, 1.6],
  [0.6, 1.8],
  [0.7, 2],
  [0.8, 2.3],
  [0.9, 2.5],
  [1, 2.7],
  [1.2, 3.2],
  [1.5, 3.8],
  [1.75, 4],
  [2, 4.9],
  [2.5, 5.8],
  [3, 6.7],
  [3.5, 7.8],
  [4, 8.5],
  [4.5, 9.3],
  [5, 10],
];
// Rubber springs, 90 Shore A, sizes of ISO 10069-1: outside, bore, [free lengths]; the shoulder screw through the bore (ISO 7379): shoulder, thread, head, its height
export const RUBBER = [
  [20, 8.5, [16, 20, 25, 32]],
  [25, 10.5, [20, 25, 32, 40]],
  [32, 13.5, [32, 40, 50, 63]],
  [40, 13.5, [32, 40, 50, 63, 80]],
  [50, 17, [32, 40, 50, 63, 80, 100]],
  [63, 17, [32, 40, 50, 63, 80, 100]],
  [80, 21, [32, 40, 50, 63, 80, 100]],
];
export const SCREWS = [
  [8, 6, 13, 5.5],
  [10, 8, 16, 7],
  [12, 10, 18, 9],
  [16, 12, 24, 11],
  [20, 16, 30, 14],
];
const RODS = { 20: 6, 25: 8, 32: 10, 40: 14, 50: 18, 64: 22 }; // knock-out rod through the shank
const YOUNG = (0.0981 * (56 + 7.62336 * 90)) / (0.137505 * (254 - 2.54 * 90));
export const RUBBER_MOST = 0.3; // after Gent, by hardness; share of its length that it may be pressed together
export const pushOf = (D, d, part) => {
  const l = 1 - part;
  return ((YOUNG / 3) * (1 / (l * l) - l) * PI * (D * D - d * d)) / 4;
};
export const wallOf = (S) => between(WALL, S);
export const BULGE = 1.18; // a rubber spring grows wider when pressed

export const COMPDIES = {
  diecomp: {
    label: "Kombine Kesme Kalıbı",
    group: "kalip",
    icon: "Layers2",
    src: "S. Ataşimşek, Sac Kalıpları (1977), Şekil 615 ve 701, kesme bağıntıları 1. ve 7. bölüm; lastik yay kuvveti Gent bağıntısı, boyutları ISO 10069-1; alt çakıda en az et yaygın tasarım değerleridir, elde bir kaynakla karşılaştırılmadı; kendi değerinizi yazabilirsiniz",
    note: "Delikler ve çevre aynı vuruşta kesilir; delik yeri ile çevre arasındaki hassasiyet adımlı kalıptan yüksektir, parça düz çıkar. Parça üst kalıpta kalır ve presin düşürücü çubuğuyla itilir. Kalıp kapalı konumda kurulur.",
    inputs: [
      { k: "part", l: "Kesilecek parça", t: "part", d: SAMPLE },
      num("S", "Sac kalınlığı", "mm", 2),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      { k: "flip", l: "Parçayı ters çevir (çapak öbür yüze)", t: "bool", d: 0 },
      sel("lay", "Banda yerleştirme", "auto", [
        ["auto", "En az fire"],
        ["own", "Açıyı ben vereceğim"],
      ]),
      num("th", "Yerleştirme açısı", "°", 0, { when: (v) => v.lay === "own" }),
      sel("gapby", "Kesme boşluğu", "clean", [
        ["clean", "Temiz kenar (c = 0,005)"],
        ["life", "Uzun kalıp ömrü (c = 0,01)"],
        ["own", "Yüzde vereceğim"],
      ]),
      num("pc", "Bir yandaki boşluk", "% kalınlık", 8, { when: (v) => v.gapby === "own" }),
      num("es", "Parçanın esneme payı", "mm", 0.015),
      sel(
        "tool",
        "Zımba ve dişi çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("wm", "Alt çakıda en az et (0: kendiliğinden)", "mm", 0),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
      num("rate", "Vuruş sayısı", "1/dk", 60),
    ],
    run(v) {
      const { S } = v;
      need(v.part?.loops?.length, "Önce kesilecek parçayı modelden okuyun");
      need(
        v.part.loops.length > 1,
        "Parçada delik yok; kombine kalıp çevreyi ve delikleri birlikte keser. Kesme Kalıbını kullanın",
      );
      need(S >= 0.1 && S <= 6, "Sac kalınlığı 0,1 ile 6 mm arasında olmalı");
      need(v.Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      const part = +v.flip ? turnedOver(v.part) : v.part;
      const tau = 0.8 * v.Rm;
      const rho = v.rho || 7.85;
      const warn = [];
      const pass = (x) => x === true;
      const margins = (w, h) => {
        const e = webs(S, w, h)[1];
        return [webs(S, h, h + 2 * e)[0], e];
      };
      const all = layouts(part, S, margins);
      const lay = v.lay === "own" ? layouts(part, S, margins, [v.th % 360])[0] : all[0];
      const { th, step, B, web } = lay;
      const at = (loop) => moved(loop, th, lay.o);
      const outer = at(part.loops[0]);
      const P = points(outer, 6);
      const b = boxOfPts(P);
      const O = { ...along(outer), ...inside(outer) };
      const H = part.loops.slice(1).map((q) => {
        const loop = at(q);
        const R = roundOf(loop);
        const Q = points(loop, 8);
        const k = boxOfPts(Q);
        return { loop, P: Q, round: R, ...along(loop), ...inside(loop), w: R?.d || Math.min(k[2] - k[0], k[3] - k[1]) };
      });
      // the wall of the lower punch: between a hole and the outline, and between two holes
      const wall = Math.min(
        ...H.map((h) => Math.min(...h.P.map((p) => toEdge(p, P)))),
        ...H.flatMap((h, i) => H.slice(i + 1).map((q) => gap(h.P, q.P))),
      );
      const least = +v.wm > 0 ? +v.wm : wallOf(S);
      // forces: outline and holes at once
      const c = v.gapby === "own" ? null : v.gapby === "life" ? 0.01 : 0.005;
      const Sp = c ? clearance(S, tau, c) : (v.pc / 100) * S;
      need(Sp > 0 && Sp < S / 2, "Kesme boşluğu sıfırdan büyük, kalınlığın yarısından küçük olmalı");
      H.forEach((h) => {
        h.F = h.L * S * tau * factor(h.w, S);
      });
      const Fo = O.L * S * tau;
      const Fh = H.reduce((s, h) => s + h.F, 0);
      const F = Fo + Fh;
      const [, k1, k2] = row(PULL, S);
      const Fs = k1 * Fo;
      const Fk = k2 * Fh + 0.06 * Fo;
      const land = row(LAND, S)[1];
      const stuck = Math.min(10, Math.ceil(land / S));
      const Fi = 0.05 * Fh * stuck;
      const cop = [0, 1].map((i) => (Fo * O.c[i] + H.reduce((s, h) => s + h.F * h.c[i], 0)) / F);
      const [, xs] = row(WORK, tau);
      const W = xs[S < 1 ? 0 : S <= 2 ? 1 : S <= 4 ? 2 : 3] * F * S * 1e-3;
      // the pins that carry the strip: two on either side and one in the opening of the part cut before
      const pen = 0.5;
      const Ts = S + pen + 0.5;
      const ds = row(DIESCREWS, Math.max(lay.w, lay.h) + 60)[1];
      const rs = Math.min(3, lay.w * 0.15, lay.h * 0.2);
      const q0 = stopAt(P, rs);
      need(q0, "Bant dayaması parçanın açıklığına sığmıyor");
      const brim = Math.min(1.5, web * 0.6);
      const stop = { x: q0.x + step, y: q0.y, r: rs, rs, rh: rs };
      const rg = 3;
      const guides = [-1, 1].flatMap((i) =>
        [-1, 1].map((j) => ({
          x: +(j * Math.max(rg + 1, lay.w * 0.3)).toFixed(2),
          y: +(i * (B / 2 + rg + 0.1)).toFixed(2),
          r: rg,
        })),
      );
      // rubber springs around the outline: the smallest plate that holds enough of them between the corner screws
      const side = Math.max(2 * EDGE, EDGE + 1.6 * ds + 6);
      const out0 = [Math.max(-b[0], b[2]), Math.max(-b[1], b[3])];
      const reachX = stop.x + stop.r + brim + 1;
      const reachY = B / 2 + 2 * rg + brim + 1.1;
      let pad = null;
      for (const [D, d, Ls] of RUBBER) {
        const wide = D * BULGE;
        const X = roundUp(Math.max(out0[0] + Math.max(side, rimOf(lay.w)), reachX + wide + 3), 5);
        const Y = roundUp(Math.max(out0[1] + Math.max(side, rimOf(lay.h)), reachY + wide + 3), 5);
        const xc = X - wide / 2 - 2;
        const yc = Y - wide / 2 - 2;
        const dx = X - EDGE;
        const dy = Y - EDGE;
        const m = Math.max(CAPS[ds][0] / 2 + 1, wide / 2);
        // free room along the long sides (a pin stands beside one screw) and along the short ones
        const ux = dx - 2.2 * ds - ds / 2 - wide / 2 - 2;
        const uy = Math.min(dy - m - wide / 2 - 2, yc - wide - 2);
        const many = (u) => (u < 0 ? 0 : 1 + Math.floor((2 * u) / (wide + 2)));
        const nx = many(ux);
        const ny = many(uy);
        for (const L0 of Ls) {
          const pre = Math.max(1, 0.05 * L0);
          const s = (pre + Ts) / L0;
          if (s > RUBBER_MOST) continue;
          const one = pushOf(D, d, s);
          const n = Math.max(4, Math.ceil(Fs / one));
          if (n > 2 * (nx + ny) || (!nx && !ny)) continue;
          let best = null;
          for (let i = 0; i <= nx; i++)
            for (let j = 0; j <= ny; j++)
              if (
                2 * (i + j) >= n &&
                (!best ||
                  i + j < best[0] + best[1] ||
                  (i + j === best[0] + best[1] &&
                    Math.abs(i / (ux + wide) - j / (uy + wide)) <
                      Math.abs(best[0] / (ux + wide) - best[1] / (uy + wide))))
              )
                best = [i, j];
          const [i, j] = best;
          const even = (q, u) =>
            Array.from({ length: q }, (_, t) => (q > 1 ? +(-u + (2 * u * t) / (q - 1)).toFixed(2) : 0));
          const spots = [
            ...even(i, ux).flatMap((x) => [
              { x, y: yc },
              { x: -x, y: -yc },
            ]),
            ...even(j, uy).flatMap((y) => [
              { x: xc, y },
              { x: -xc, y: -y },
            ]),
          ];
          const cost = X * Y + 40 * spots.length * D + 30 * L0;
          if (!pad || cost < pad.cost)
            pad = {
              cost,
              D,
              d,
              L0,
              pre,
              len: L0 - pre - Ts,
              one,
              n: spots.length,
              spots,
              X,
              Y,
              F: spots.length * one,
              F0: spots.length * pushOf(D, d, pre / L0),
              screw: SCREWS.filter((q) => q[0] < d).at(-1),
            };
        }
      }
      need(
        pad,
        "Bandı sıyıracak kadar lastik yay plakaya sığmıyor; parça bu sac için çok küçük. Adımlı kesme kalıbını kullanın",
      );
      const { X, Y } = pad;
      const LP = 2 * X;
      const WP = 2 * Y;
      const [, , hd, hk] = pad.screw;
      // plates. The ring holds the ejector by a shoulder; it is as thick as the force asks for
      const Fr = Math.cbrt(F / G);
      const Te = Ts;
      const brow = 5;
      const pocket = brow + Te + 0.5;
      const h = plateFor(Math.max(16, Fr, pocket + Math.max(8, S + 6)), "Dişi plaka", warn);
      const hl = h - pocket;
      const ts = plateFor(Math.max(16, Math.cbrt(Fs / G), 1.5 * pad.screw[1] + 5), "Sıyırıcı plaka", warn);
      const a1 = upTo(Math.max(18, 2 * ds), HOLDERS);
      const punches = H.map((q) => {
        const d = q.round ? q.round.d + v.es : null;
        const sh = q.round ? (d >= 6 ? d : upTo(d + 2, [5, 6, 8, 10])) : null;
        const A = d ? (PI * d * d) / 4 : q.A;
        const I = d ? (PI * d ** 4) / 64 : q.I;
        return {
          loop: q.loop,
          c: q.round?.c || q.c,
          d,
          sh,
          F: q.F,
          w: q.w,
          tip: q.F / A,
          head: q.F / (sh ? (PI * sh * sh) / 4 : A),
          nb: (2 * PI * PI * E * I) / (h * h) / q.F,
        };
      });
      // knock-out pins: through the holder on the shoulder or the face of the ejector, clear of the heads of the punches
      const g = Math.max(0.5, Math.max(lay.w, lay.h) / 40);
      const clearOf = (x, y, dk) =>
        within([x, y], P) &&
        toEdge([x, y], P) >= dk / 2 + 0.5 &&
        punches.every((p) =>
          p.d
            ? Math.hypot(x - p.c[0], y - p.c[1]) >= p.sh / 2 + 1.5 + dk / 2 + 1
            : !within([x, y], points(p.loop)) && toEdge([x, y], points(p.loop)) >= dk / 2 + 1.5,
        );
      let kicks = [];
      let dk = 0;
      let own = null;
      let least1 = Infinity;
      const small1 = Math.min(lay.w, lay.h);
      const base = small1 > 40 ? 8 : small1 > 24 ? 6 : 4;
      for (const d of [base, ...[8, 10, 12, 16, 20].filter((q) => q > base), ...[6, 5, 4, 3].filter((q) => q < base)]) {
        const C = [];
        const far = (p) => Math.min(...kicks.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
        const pickFar = (f) => C.reduce((m, p) => (f(p) > f(m) + 1e-6 ? p : m));
        kicks = [];
        for (let x = b[0] + g / 2; x < b[2]; x += g)
          for (let y = b[1] + g / 2; y < b[3]; y += g) if (clearOf(x, y, d)) C.push([+x.toFixed(2), +y.toFixed(2)]);
        if (C.length) kicks.push(pickFar((p) => Math.hypot(p[0] - O.c[0], p[1] - O.c[1])));
        while (kicks.length && kicks.length < 4) {
          const n = pickFar(far);
          if (far(n) < 2 * d) break;
          kicks.push(n);
        }
        const p = Fk / (kicks.length * ((PI * d * d) / 4));
        if (kicks.length > 1 && p < least1) {
          least1 = p;
          dk = d;
          own = kicks;
        }
        if (kicks.length > 2 && p <= 500) break;
      }
      kicks = own;
      need(kicks, "İtici pimlerine yer kalmıyor; delikler parçayı dolduruyor. Adımlı kesme kalıbını kullanın");
      // the bridge that spreads the push of the rod over the pins: bending beside the rod
      const need1 = v.eks * (F + Fs + Fi);
      const press = PRESSES.find((p) => p * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const sM = +shank[2].slice(1).split("×")[0];
      const rod = RODS[shank[0]];
      const K = [...kicks.map(([x, y]) => [x, y, dk / 2 + 3]), [...cop, rod / 2 + 4]];
      const kb = [
        Math.min(...K.map((k) => k[0] - k[2])),
        Math.min(...K.map((k) => k[1] - k[2])),
        Math.max(...K.map((k) => k[0] + k[2])),
        Math.max(...K.map((k) => k[1] + k[2])),
      ].map((q) => +q.toFixed(1));
      const bend = [0, 1].map((i) => {
        const M =
          (Fk / kicks.length) *
          Math.max(...[-1, 1].map((q) => kicks.reduce((m, p) => m + Math.max(0, q * (p[i] - cop[i])), 0)));
        return Math.sqrt((6 * M) / ((kb[3 - i] - kb[1 - i] - rod) * 450));
      });
      const kp = upTo(Math.max(10, ...bend), [10, 12, 16, 20, 25, 30, 35, 40, 50]);
      const rodP = Fk / ((PI * rod * rod) / 4);
      const tb = 10;
      const a = HOLDERS.find((q) => q >= Math.max(14, 1.5 * ds, (h + q) / 3)) || HOLDERS.at(-1);
      const l = h + a; // the piercing punches end level with the ring
      const well = kp + Te + 1;
      const t2 = plateFor(Math.max(22, well + 0.8 * sM, CAPS[ds][1] + 8), "Üst taban", warn);
      const t1 = plateFor(Math.max(28, hk + Ts + 2 + 10, 1.5 * ds + 6, 1.1 * Fr), "Alt taban", warn);
      // shoulder screws: a stock length whose head rests inside the lower shoe
      const under = a1 + pad.L0 - pad.pre;
      const room = [hk + Ts + 2, t1 - 6];
      const sl = [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 140, 160]
        .map((L) => [L, t1 + under - L])
        .map(([L, q]) => [L, +q.toFixed(2)])
        .filter(([, q]) => q >= room[0] && q <= room[1])
        .sort((p, q) => q[1] - p[1])[0] || [+(under + 6).toFixed(1), t1 - 6]; // length, height of the seat of its head
      const Hl = a1 + pad.len + ts + S + pen;
      const z0 = t1 + Hl;
      const shut = z0 - pen + h + a + tb + t2;
      const worst = punches.reduce((m, p) => (!m || p.nb < m.nb ? p : m), null);
      const tip = Math.max(...punches.map((p) => p.tip));
      const head = Math.max(...punches.map((p) => p.head));
      const small = punches.filter((p) => p.w < S);
      const post = postFor(LP * WP);
      const sheet = B * step * S * rho * 1e-3;
      const press1 = Fk / (kicks.length * ((PI * dk * dk) / 4));
      if (part.bends)
        warn.push(
          `Parçada ${part.bends} büküm var. Bu kalıp açınımı keser; büküm için ayrı bir bükme kalıbı gerekir (BUKMEKALIBI)`,
        );
      if (wall < least)
        warn.push(
          `Alt çakıda en ince et ${f2(wall)} mm; bu kalınlıkta en az ${f2(least)} mm önerilir. Çakı çatlayabilir; parçayı adımlı kesme kalıbıyla (KESMEKALIBI) yapın`,
        );
      if (small.length)
        warn.push(
          `Sac kalınlığından küçük ${small.length} delik var; zımba kırılabilir. Deliği büyütmek ya da matkapla delmek daha güvenlidir`,
        );
      if (tip > 1200)
        warn.push(`Zımba ucunda basınç ${say(tip)} MPa. 1200 MPa üstünde yüksek alaşımlı çelik ya da HSS gerekir`);
      if (Math.hypot(...cop) > Math.min(X, Y) / 4)
        warn.push(
          "Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu, kalıbı prese bağlarken buna dikkat edin",
        );
      const strip = {
        lay,
        N: 0,
        both: true,
        at: { outer: part.loops[0], holes: part.loops.slice(1).map((loop) => ({ loop, st: 0 })) },
        stop,
        guides,
        side: null,
        xm: 0,
        pilots: [],
        LP,
        WP,
        cop,
      };
      return {
        warn,
        strip,
        out: {
          S,
          B,
          step,
          web,
          edge: lay.edge,
          w: lay.w,
          hh: lay.h,
          use: lay.use,
          outer,
          punches,
          stop,
          guides,
          brim,
          pad,
          X,
          Y,
          ds,
          CAPS: CAPS[ds],
          pen,
          Ts,
          Te,
          brow,
          pocket,
          h,
          hl,
          ts,
          a1,
          a,
          l,
          tb,
          kp,
          well,
          t1,
          t2,
          sl,
          Hl,
          dk,
          kicks,
          kb,
          rod,
          shank,
          cop,
          Sp,
          wall,
          es: v.es,
          land,
          tool: TOOLS[v.tool],
          post,
          shut,
          press,
          F,
        },
        rows: [
          ["Bant genişliği", B, "mm"],
          ["Adım", step, "mm"],
          ["Köprü / kenar payı", `${f2(web)} / ${f2(lay.edge)}`, "mm"],
          ["Yerleştirme açısı", th, "°"],
          ["Malzemeden yararlanma", lay.use * 100, "%"],
          ["Bir vuruşta", 1, `parça: ${H.length} delik ve çevre birlikte`],
          ["Kesme kuvveti", F / 1000, "kN"],
          ["Bandı sıyırma kuvveti", Fs / 1000, "kN (lastik yaylar)"],
          ["Parçayı itme kuvveti", Fk / 1000, "kN (presin düşürücü çubuğu)"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Kesme işi", W, "J"],
          ["Volan gücü", (W * v.rate) / 60000 / 0.7, "kW"],
          ["Kesme boşluğu, bir yan", Sp, `mm (kalınlığın %${f2((100 * Sp) / S)} kadarı)`],
          ["Basınç merkezi, kalıp ortasından", `${f2(cop[0])} ; ${f2(cop[1])}`, "mm"],
          ["Alt çakıda en ince et", wall, `mm (en az ${f2(least)})`, pass(wall >= least)],
          [
            "Lastik yaylar",
            `${pad.n} × Ø${pad.D}×${pad.L0}`,
            `90 Shore A; sonda ${say(pad.F / 1000)} kN, sıkışma %${f2((100 * (pad.pre + Ts)) / pad.L0)} (en çok 30)`,
            pass(pad.F >= Fs),
          ],
          ["Kesme plakası (üst dişi)", `${LP}×${WP}×${h}`, "mm"],
          ["Burkulma emniyeti (en ince zımba)", worst.nb, "en az 1,78", pass(worst.nb >= 1.78)],
          ["En küçük delik / sac kalınlığı", Math.min(...punches.map((p) => p.w)) / S, "en az 1", !small.length],
          ["Zımba ucunda basınç", tip, "MPa"],
          ["Zımba başında basınç", head, head > 200 ? "MPa, 200 üstü: sert baskı plakası şart" : "MPa"],
          ["İtici pimlerde basma", press1, `MPa, ${kicks.length} × Ø${dk} (en çok 500)`, pass(press1 <= 500)],
          ["Düşürücü çubukta basma", rodP, `MPa, Ø${rod} 42CrMo4 (en çok 600)`, pass(rodP <= 600)],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Düşürücü çubuk yolu", Te, "mm"],
          ["Bir parça için bant", sheet, "g"],
          ["1 m banttan", Math.floor(1000 / step), "parça"],
        ],
        steps: [
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          [
            "Kesme boşluğu",
            S <= 3 ? (c ? "Sp = c·S·√τ (τ kg/mm²)" : "Sp = %·S") : c ? "2Sp = (1,5·0,01·S − 0,015)·√τ" : "Sp = %·S",
            `${f3(Sp)} mm`,
          ],
          [
            "Kesme kuvveti",
            "P = (U çevre + ΣU delik)·S·τ, küçük deliklerde τ artar",
            `${say(Fo / 1000)} + ${say(Fh / 1000)} = ${say(F / 1000)} kN`,
          ],
          ["Bandı sıyırma", `Ps = %${say(k1 * 100)}·P çevre`, `${say(Fs / 1000)} kN`],
          ["Parçayı itme", `Pk = %${say(k2 * 100)}·P delik + %6·P çevre`, `${say(Fk / 1000)} kN`],
          ["Delik pullarını itme", "Pi = 0,05·P delik·n", `n = ${stuck} ; ${say(Fi / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(P + Ps + Pi)`, `${say(need1 / 1000)} kN`],
          ["Kesme işi", "A = x·P·S", `${say(W)} J`],
          [
            "Lastik yay kuvveti",
            "F = E/3·(1/λ² − λ)·A, λ = 1 − sıkışma, E 90 Shore için",
            `E = ${say(YOUNG)} MPa ; bir yay ${say(pad.one / 1000)} kN`,
          ],
          ["Sıyırıcı yolu", "S + dalma + 0,5", `${f2(Ts)} mm`],
          ["Üst dişi ölçüsü (çevre)", "Parça − esneme payı", `−${f3(v.es)} mm`],
          ["Alt çakı ölçüsü (çevre)", "Dişi − 2·Sp", `−${f3(v.es + 2 * Sp)} mm`],
          ["Zımba ölçüsü (delik)", "Delik + esneme payı", `+${f3(v.es)} mm`],
          ["Alt çakı ölçüsü (delik)", "Zımba + 2·Sp", `+${f3(v.es + 2 * Sp)} mm`],
          ["Kesme plakası kalınlığı", "h = ∛P (kg), en az itici yuvası + 8", `${say(Fr)} → ${h} mm`],
          ["İtici köprüsü", "s = √(6·M/(b·σ)), σ = 450 MPa", `${f2(Math.max(...bend))} → ${kp} mm`],
          ["Burkulma", "Pk = 2·π²·E·J/l² (itici kılavuzlar)", `l = ${say(h)} mm`],
        ],
        table: {
          head: ["Açı °", "Adım mm", "Bant mm", "Yararlanma %"],
          rows: [lay, ...all.filter((q) => q !== lay)]
            .slice(0, 10)
            .map((q) => [String(q.th), f2(q.step), f2(q.B), f2(q.use * 100)]),
        },
      };
    },
  },
};
