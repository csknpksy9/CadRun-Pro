// Porthole die for hollow aluminium profiles, tubes and boxes ("Kalıp Araçları > Ekstrüzyon"): the calculation; portholemodel.js builds the die from `out`.
// The billet is split by the bridges of the upper die, flows through the ports and is welded together again in the chamber of the lower die,
// then leaves between the opening of the lower die and the mandrels that hang from the bridges.
import { need, num, roundUp, say, sel } from "./machfields";
import { ccw, circleLoop, inside, points, within } from "./dieshape";
import {
  ALLOYS,
  HOTDIE,
  PRESSES,
  band,
  cornered,
  fits,
  flowStress,
  gapOf,
  heldTongue,
  hull,
  middle,
  plainer,
  runsOf,
  sampled,
  scaled,
  tongueOf,
} from "./extrusion";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const reach = (P) => Math.max(...P.map((p) => Math.hypot(...p)));
const SINK = 8; // the bridges stand this far below the face
const EDGE = 0.45; // of the container: how far out the ports may reach
// Depth of the welding chamber by the container, mm
export const chamberAt = (Dc) => (Dc <= 135 ? 12 : Dc <= 190 ? 15 : Dc <= 240 ? 20 : Dc <= 270 ? 25 : 30);
// Least height of a bridge that spans L under the pressure p: bending and shear, MPa and mm
export const bridgeFor = (L, p, most) => Math.max(L * Math.sqrt(p / (2 * most)), (p * L) / (2 * (most / Math.sqrt(3))));

// Where the bridges run, degrees: over the corners of a box, and one more over the middle of a long one
export function bridgesOf(w, h, n) {
  const turn = (from, k) => Array.from({ length: k }, (_, i) => (from + (360 * i) / k) % 360);
  if (n === 2) return w >= h ? [0, 180] : [90, 270];
  if (n === 3) return turn(90, 3);
  const a = Math.min(60, Math.max(30, (Math.atan2(h, w) * 180) / PI));
  const four = [a, 180 - a, 180 + a, 360 - a];
  if (n === 6) return (w >= h ? [...four, 90, 270] : [...four, 0, 180]).sort((x, y) => x - y);
  return four;
}

const FRAME = (w, h, t, r) => [
  cornered([
    [-w / 2, -h / 2, r],
    [w / 2, -h / 2, r],
    [w / 2, h / 2, r],
    [-w / 2, h / 2, r],
  ]),
  cornered([
    [-w / 2 + t, -h / 2 + t, Math.max(0.5, r - t)],
    [w / 2 - t, -h / 2 + t, Math.max(0.5, r - t)],
    [w / 2 - t, h / 2 - t, Math.max(0.5, r - t)],
    [-w / 2 + t, h / 2 - t, Math.max(0.5, r - t)],
  ]),
];
export const BOXSAMPLE = { name: "Örnek kutu profil 60×40×2", bar: true, bends: 0, loops: FRAME(60, 40, 2, 2.5) };

export const PORTHOLES = {
  porthole: {
    label: "Köprülü Ekstrüzyon Kalıbı",
    group: "kalip",
    title: "Ekstrüzyon Kalıpları",
    icon: "Boxes",
    // Source: Port oranı (kutu 10-30, boru 8-15), maçanın çıkıntısı ve yatak kuralı: sohu.com 489579713; köprü ve kaynak odası örnekleri: Materials 11 (2018) 1517 ve Metals 13 (2023) 911; akma gerilmesi: Appl. Sci. 10, 263; köprü hesabı kiriş formülü; oda derinliğinin kovana göre dağılımı, 650 MPa ve pres ölçüleri yaygın değerler
    note: "Alüminyum boru, kutu ve içi boş profiller için iki parçalı kalıp. Takoz üst kalıbın köprülerinde bölünür, portlardan geçip alt kalıbın kaynak odasında yeniden birleşir; profil, köprülere asılı maça ile alt kalıbın açıklığı arasından çıkar. Profilde bu yüzden boyuna kaynak izleri olur.",
    inputs: [
      { k: "part", l: "Profil", t: "part", d: BOXSAMPLE },
      sel(
        "metal",
        "Alaşım",
        "6063",
        Object.entries(ALLOYS).map(([k, q]) => [k, q.n]),
      ),
      sel("press", "Pres", "auto", [
        ["auto", "Profile göre"],
        ...PRESSES.map((p) => [String(p[0]), `${f2(p[0])} MN, kovan Ø${p[1]}`]),
      ]),
      sel("nb", "Köprü sayısı", "auto", [
        ["auto", "Biçime göre"],
        ["2", "2"],
        ["3", "3"],
        ["4", "4"],
        ["6", "6"],
      ]),
      num("bb", "Köprü eni (0: kovana göre)", "mm", 0),
      num("hw", "Kaynak odası derinliği (0: kovana göre)", "mm", 0),
      num("LD", "Takozun boy/çap oranı", "", 3.5),
      num("ram", "İtme hızı (0: alaşıma göre)", "mm/s", 0),
      num("Kw", "Köprü altında yatak boyu / et kalınlığı", "", 2),
      num("sh", "Çekme payı (0: ısıdan)", "%", 0),
      sel("steel", "Kalıp çeliği", "2344", [
        ["2344", "1.2344, 48 HRC, nitrürlü"],
        ["2367", "1.2367, 50 HRC, nitrürlü"],
      ]),
    ],
    run(v) {
      const { part } = v;
      const q = ALLOYS[v.metal];
      const warn = [];
      need(part?.loops?.length, "Önce profili modelden okuyun");
      need(
        part.loops.length > 1,
        "Profilin içinde kapalı boşluk yok; dolu ve açık profiller için EKSTRUZYONKALIBI komutunu kullanın",
      );
      need(part.loops.length <= 9, "En çok 8 boşluklu profil hesaplanır");
      need(v.LD >= 1 && v.LD <= 6, "Takozun boy/çap oranı 1 ile 6 arasında olmalı");
      need(v.Kw >= 0.5 && v.Kw <= 5, "Yatak boyu / et kalınlığı 0,5 ile 5 arasında olmalı");
      need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
      need(v.ram >= 0 && v.ram <= 50, "İtme hızı 0 ile 50 mm/s arasında olmalı");
      need(v.hw === 0 || (v.hw >= 8 && v.hw <= 60), "Kaynak odası 8 ile 60 mm arasında olmalı ya da 0 yazılmalı");
      need(v.bb === 0 || (v.bb >= 8 && v.bb <= 60), "Köprü eni 8 ile 60 mm arasında olmalı ya da 0 yazılmalı");
      if (v.metal === "7075")
        warn.push(
          "EN AW-7075 kaynak odasında iyi birleşmez; içi boş profiller bu alaşımdan çoğunlukla dikişsiz, iç mandrelle basılır",
        );
      // ---------- the profile, hot ----------
      const T = (q.T[0] + q.T[1]) / 2;
      const Tout = v.metal === "7075" ? 440 : 520;
      const warm = (23.5e-6 * (Tout - 20) - 12.5e-6 * (450 - 20)) * 100;
      const sh = v.sh || neat(roundUp(warm + 0.25, 0.05));
      const k = 1 + sh / 100;
      const [o0, ...h0] = part.loops.map(ccw);
      const mid = middle(points(o0, 3));
      const loop = scaled(o0, k, mid);
      const cores = h0.map((l) => scaled(l, k, mid));
      const cold = inside(o0).A - h0.reduce((s, l) => s + inside(l).A, 0);
      const A = cold * k * k;
      const out = sampled(loop);
      const ins = cores.map(sampled);
      // both sides of the walls together: what is inside for the metal lies outside a hollow
      const W = fits([...out.S, ...ins.flatMap((c) => c.S.map((s) => ({ ...s, u: s.u.map((x) => -x) })))]);
      const thin = Math.min(...W);
      const thick = Math.max(...W);
      need(thin >= 0.8, `En ince et ${f2(thin)} mm; içi boş profilde 0,8 mm'den ince et bu hesabın dışındadır`);
      if (thick / thin > 3.5)
        warn.push(
          `Et kalınlığı ${f2(thin)} ile ${f2(thick)} mm arasında değişiyor; büyük fark profili çıkışta büker ve maçayı yana iter`,
        );
      const least = Math.min(
        ...cores.map((l) => {
          const P = points(l, 6);
          const [X, Y] = [P.map((c) => c[0]), P.map((c) => c[1])];
          return Math.min(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y));
        }),
      );
      need(least >= 5 * k, `En dar boşluk ${f2(least / k)} mm; bundan yapılan maça 5 mm'den ince olur ve kırılır`);
      const H = plainer(hull(out.P));
      const core = plainer(hull(ins.flatMap((c) => c.P)));
      const coreL = core.reduce((x, a, i) => x + Math.hypot(a[0] - core.at(i - 1)[0], a[1] - core.at(i - 1)[1]), 0);
      const coreR = coreL / 2 / PI;
      const ext = [0, 1].map((i) => Math.max(...out.P.map((p) => p[i])) - Math.min(...out.P.map((p) => p[i])));
      const r0 = reach(out.P);
      const round = Math.max(...ext) / Math.min(...ext) < 1.05 && inside(loop).A > 0.9 * ((PI * ext[0] ** 2) / 4);
      const isTube = round && Math.abs(inside(loop).A - (PI * ext[0] ** 2) / 4) < 0.02 * inside(loop).A;
      const long = Math.max(...ext) / Math.min(...ext);
      const nb = v.nb === "auto" ? (long > 2 ? 6 : isTube && ext[0] < 45 ? 3 : 4) : +v.nb;
      const ways = bridgesOf(ext[0], ext[1], nb);
      // ---------- press, ports, bridges ----------
      const ram = v.ram || (q.v[0] + q.v[1]) / 2;
      const U = out.L + ins.reduce((s, c) => s + c.L, 0);
      const Cs = 0.98 + 0.02 * (U / (2 * Math.sqrt(PI * A))) ** 2.25;
      const under = (p, bb, more = 0) =>
        ways.some((w) => {
          const [c, s] = [Math.cos((w * PI) / 180), Math.sin((w * PI) / 180)];
          return p[0] * c + p[1] * s > 0 && Math.abs(p[1] * c - p[0] * s) < bb / 2 + more;
        });
      const tryOne = (P, i) => {
        const [MN, Dc, Db] = P;
        const Ac = (PI * Dc * Dc) / 4;
        const lam = Ac / A;
        const most = EDGE * Dc;
        const bb = v.bb || Math.max(12, roundUp(0.09 * Dc, 1));
        const start = Math.max(r0 + 5, 0.3 * Dc);
        if (start > most) return null;
        let Ro = 0;
        let Ap = 0;
        for (Ro = start; ; Ro = Math.min(most, Ro + 0.02 * Dc)) {
          // the area of the ports, counted on a grid
          const n = 60;
          const d = (2 * Ro) / n;
          Ap = 0;
          for (let a = 0; a < n; a++)
            for (let b = 0; b < n; b++) {
              const p = [-Ro + (a + 0.5) * d, -Ro + (b + 0.5) * d];
              if (Math.hypot(...p) < Ro && !under(p, bb) && !within(p, core)) Ap += d * d;
            }
          if (Ap / A >= (isTube ? 12 : 15) || Ro >= most - 1e-9) break;
        }
        const K = Ap / A;
        const L = 2 * Ro;
        const de = Dc / Math.sqrt(lam);
        const rate = (6 * ram * Dc * Dc * Math.log(lam)) / (Dc ** 3 - de ** 3);
        const s = q.f * flowStress(T, rate);
        const s0 = q.f * flowStress(T, Math.max(0.05, ram / Dc));
        const form = s * (0.8 + 1.5 * Math.log(lam)) * Cs;
        const Up = 2 * PI * Ro + coreL + 2 * nb * Math.max(0, Ro - coreR); // walls of the ports
        let H1 = 0.45 * Dc;
        let pport = 0;
        let pd = form;
        let hb = 0;
        for (let j = 0; j < 4; j++) {
          pport = ((s0 / Math.sqrt(3)) * Up * H1) / Ap; // the metal sticks to the walls of the ports
          pd = form + pport;
          hb = bridgeFor(L, pd, HOTDIE);
          H1 = Math.max(0.45 * Dc, hb + SINK);
        }
        const pf = ((4 * s0) / Math.sqrt(3)) * v.LD * (Db / Dc) ** 2;
        return {
          P,
          i,
          Dc,
          lam,
          Ac,
          bb,
          Ro,
          Ap,
          K,
          L,
          rate,
          s,
          s0,
          form,
          pport,
          pd,
          pf,
          hb,
          H1: roundUp(H1, 5),
          F: ((pd + pf) * Ac) / 1e6,
        };
      };
      const all = PRESSES.map((p, i) => (v.press === "auto" || String(p[0]) === v.press ? tryOne(p, i) : null)).filter(
        Boolean,
      );
      need(
        all.length,
        `Profil ${v.press === "auto" ? "listedeki en büyük kovana" : "bu kovana"} sığmıyor; portlar kovanın % 90'ı içinde kalmalı`,
      );
      const best = (L, f) => L.reduce((a, b) => (f(b) < f(a) - 1e-9 ? b : a));
      const ok = (x) => x.F <= x.P[0] && x.lam <= q.max && x.lam >= 10 && x.K >= 8;
      const good = all.filter(ok);
      const c = good.length
        ? best(good, (x) => Math.abs(Math.log(x.lam / Math.min(50, 0.6 * q.max))) + 0.15 * x.i)
        : best(
            all,
            (x) =>
              Math.max(0, x.F / x.P[0] - 1) +
              Math.max(0, x.lam / q.max - 1) +
              Math.max(0, 10 / x.lam - 1) +
              Math.max(0, 8 / x.K - 1),
          );
      const [MN, Dc, Db, D, DR, H0, HB, HS] = c.P;
      const { lam, bb, K, H1 } = c;
      const Ro = neat(c.Ro);
      if (lam > q.max)
        warn.push(
          `Ekstrüzyon oranı ${f2(lam)}; bu alaşım için en çok ${q.max}. Daha küçük kovan seçin; çok açıklıklı köprülü kalıp bu hesapta yok`,
        );
      if (lam < 10)
        warn.push(`Ekstrüzyon oranı ${f2(lam)}; 10'un altında kaynak yerleri zayıf kalır. Büyük kovan seçin`);
      if (K < 8)
        warn.push(
          `Portların toplam alanı profilin ${f2(K)} katı; en az 8 kat olmalı. Köprüleri daraltın ya da büyük pres seçin`,
        );
      if (c.F > MN)
        warn.push(
          `Gereken kuvvet ${f2(c.F)} MN, pres ${f2(MN)} MN. Takozu kısaltın, yavaş itin ya da büyük pres seçin`,
        );
      if (H1 > 0.75 * D)
        warn.push(`Köprülerin basıncı taşıması için üst kalıp ${H1} mm olmalı; bu presin kalıp yuvasına sığmayabilir`);
      // ---------- bearings: under a port the metal runs ahead, so it is held twice as long ----------
      const land = out.S.map((s, i) => {
        const far = Math.min(1, Math.hypot(...s.m) / (EDGE * Dc));
        const b = v.Kw * q.kb * W[i] * (under(s.m, bb, 1) ? 1 : 2) * (1 + 0.15 * (1 - far));
        return b > 4 ? Math.min(20, Math.round(b)) : Math.max(2, Math.round(b * 2) / 2);
      });
      const runs = runsOf(land, out.S, Math.max(6, 2 * thin, 0.06 * out.L));
      const bmax = Math.max(...runs.map((r) => r.b));
      const bmin = Math.min(...runs.map((r) => r.b));
      const g = gapOf(out);
      need(g >= 1.5, `Profilin iki yanı arasında yalnız ${f2(g)} mm açıklık var; kalıpta kalan dil bu basıncı taşımaz`);
      const off = [1, 1.5, 3].map((x) => neat(Math.min(x, (x / 3) * 0.2 * g)));
      const offB = neat(Math.min(4.5, 0.25 * g));
      const zones = runs
        .filter((r) => r.b < bmax)
        .map((r) => ({ b: r.b, P: band(out, r, off[0]) }))
        .filter((z) => z.P.length > 3);
      // ---------- chamber, mandrel, lower die ----------
      const hw = v.hw || roundUp(Math.max(chamberAt(Dc), 2 * thick), 1);
      const stick = Dc < 160 ? 2 : Dc < 240 ? 3 : 5; // the mandrel stands out past the bearing
      const slim = (hw + bmax + stick) / least;
      if (slim > 3)
        warn.push(
          `Maçanın boyu en dar eninin ${f2(slim)} katı; metalin yan itmesiyle eğilir ve et kalınlığı kaçar. Kaynak odasını sığlaştırın`,
        );
      const tongue = tongueOf(out);
      let H2 = Math.max(H0, roundUp(hw + bmax + stick + 15, 5));
      const held = (h) => (tongue ? heldTongue(tongue, c.pd, h - hw, HB, off[2], offB) : null);
      while (tongue && H2 < 0.5 * D && Math.max(held(H2).s, held(H2).sb) > HOTDIE) H2 += 5;
      const st = held(H2);
      const okT = !st || (st.s <= HOTDIE && st.sb <= HOTDIE && st.tau <= 0.58 * HOTDIE);
      if (!okT)
        warn.push(
          `Kalıpta kalan dil ${say(Math.max(st.s, st.sb), 3)} MPa ile zorlanıyor (en çok ${HOTDIE}). Profilin ağzını genişletin`,
        );
      const hb = H1 - SINK;
      const sb = (c.pd / 2) * (c.L / hb) ** 2;
      const tb = (c.pd * c.L) / (2 * hb);
      // ---------- screws and pins: behind the bridges' ring, beside the key ----------
      const M = D < 200 ? 8 : D < 300 ? 10 : 12;
      const rs = neat((Ro + D / 2) / 2);
      const polar = (a) => [neat(rs * Math.cos((a * PI) / 180)), neat(rs * Math.sin((a * PI) / 180))];
      const screws = [45, 135, 225, 315].map(polar);
      const pins = [20, 200].map(polar);
      // ---------- what comes out ----------
      const Lb = roundUp(v.LD * Db, 10);
      const Vb = ((PI * Db * Db) / 4) * Lb;
      const speed = (ram * lam * 60) / 1000;
      const kgm = cold * 2.7e-3;
      const seen = (r) => points(circleLoop([0, 0], 2 * r), 6);
      const arm = (w) => {
        const [x, y] = [Math.cos((w * PI) / 180), Math.sin((w * PI) / 180)];
        const at = (r, s) => [neat(r * x - (s * bb * y) / 2), neat(r * y + (s * bb * x) / 2)];
        return [at(0, -1), at(Ro, -1), at(Ro, 1), at(0, 1)];
      };
      const tone = [...new Set(runs.map((r) => r.b))];
      const much = (b) => runs.reduce((x, r) => x + (r.b === b ? r.l : 0), 0);
      return {
        warn,
        figure: {
          title: "Üst kalıp, takoz yanından",
          label: "Köprülü kalıpta portlar, köprüler ve profil",
          polys: [
            [seen(Dc / 2), "g"],
            [seen(Ro), "p"],
            ...ways.map((w) => [arm(w), "a"]),
            [core, "a"],
            [out.P, "w"],
            ...ins.map((x) => [x.P, "a"]),
          ],
          key: [
            ["g", `Kovan Ø${Dc}`],
            ["p", "Portlar"],
            ["a", "Köprüler ve maça"],
            ["w", "Profilin eti"],
          ],
        },
        out: {
          name: part.name,
          alloy: q.n,
          loop,
          cores,
          H,
          core,
          ways,
          k,
          sh,
          D,
          DR,
          Dc,
          Db,
          Lb,
          Ro,
          bb,
          sink: SINK,
          H1,
          H2,
          hw,
          stick,
          HB,
          HS,
          bmax,
          bmin,
          runs: runs.map((r) => ({ b: r.b, at: out.S[(r.i + Math.floor(r.n / 2)) % out.S.length].m })),
          zones,
          usual: tone.reduce((a, b) => (much(b) > much(a) ? b : a)),
          off,
          offB,
          M,
          screws,
          pins,
          steel: { 2344: "1.2344, 48 HRC, nitrürlü", 2367: "1.2367, 50 HRC, nitrürlü" }[v.steel],
          MN,
          F: c.F,
          T: q.T,
          Tout,
          lam,
          K,
          speed,
        },
        rows: [
          ["Kalıp takımı", `Ø${DR}×${H1 + H2 + HB + HS}`, "mm"],
          ["Üst kalıp", `Ø${D}×${H1}`, `mm, ${nb} köprü, eni ${f2(bb)} mm`],
          ["Alt kalıp", `Ø${D}×${H2}`, `mm, destek ${HB} mm, yastık ${HS} mm`],
          ["Profil", kgm, `kg/m, kesit ${say(cold)} mm², ${cores.length} boşluk`],
          ["Et kalınlığı", `${f2(thin / k)}-${f2(thick / k)}`, "mm (oran en çok 3,5)", thick / thin <= 3.5],
          ["Çekme payı", sh, "%"],
          ["Ekstrüzyon oranı", lam, `(10 ile ${q.max} arasında)`, lam >= 10 && lam <= q.max],
          ["Port oranı", K, `port alanı / profil alanı (en az 8), portlar ${say(c.Ap / 100)} cm²`, K >= 8],
          ["Kaynak odası", `Ø${f2(2 * Ro)}×${f2(hw)}`, "mm"],
          ["Akma gerilmesi", c.s, `MPa, ${T} °C'de`],
          ["Kalıp basıncı", c.pd, `MPa, ${say(c.pport, 3)} MPa'sı portlarda`],
          ["Kovan sürtünmesi", c.pf, "MPa, takozun başında"],
          ["Ekstrüzyon kuvveti", c.F, `MN (pres ${f2(MN)} MN)`, c.F <= MN],
          ["Köprünün eğilme gerilmesi", sb, `MPa (en çok ${HOTDIE})`, sb <= HOTDIE + 1],
          [
            "Köprünün kesme gerilmesi",
            tb,
            `MPa (en çok ${say(HOTDIE / Math.sqrt(3), 3)})`,
            tb <= HOTDIE / Math.sqrt(3) + 1,
          ],
          ["Maçanın boy/en oranı", slim, "(en çok 3)", slim <= 3],
          [
            "Yatak boyu",
            bmin === bmax ? f2(bmin) : `${f2(bmin)}-${f2(bmax)}`,
            `mm, ${runs.length} bölge; maçada ${f2(bmax + stick)} mm`,
          ],
          ...(st ? [["Dilin eğilme gerilmesi", Math.max(st.s, st.sb), `MPa (en çok ${HOTDIE})`, okT]] : []),
          ["Takoz", `Ø${Db}×${Lb}`, `mm, ${say((Vb * 2.7) / 1e6, 3)} kg, ${q.T[0]}-${q.T[1]} °C`],
          ["Profil boyu", (Vb * 0.88) / A / 1000, "m, takoz başına"],
          ["Çıkış hızı", speed, `m/dak, ${f2(ram)} mm/s itmeyle; çıkışta en çok ${Tout + 40} °C`],
        ],
        steps: [
          [
            "Çekme payı",
            "s = (αAl·ΔTAl − αçelik·ΔTkalıp) + gerdirme",
            v.sh ? `yazılan % ${f2(sh)}` : `${f2(warm)} + 0,25 ; % ${f2(sh)}`,
          ],
          ["Ekstrüzyon oranı", "λ = Akovan / Aprofil", `${say(c.Ac)} / ${say(A)} = ${say(lam, 3)}`],
          ["Port oranı", "K = Aport / Aprofil", `${say(c.Ap)} / ${say(A)} = ${say(K, 3)}`],
          [
            "Akma gerilmesi",
            "σ = arsinh((Z/A)^(1/n)) / β, Z = ε̇·e^(Q/RT)",
            `ε̇ = ${say(c.rate, 3)} 1/s ; ${say(c.s, 3)} MPa`,
          ],
          ["Biçimlendirme basıncı", "p = σ·(0,8 + 1,5·lnλ)·Cs", `Cs = ${say(Cs, 3)} ; ${say(c.form, 3)} MPa`],
          ["Portlardaki sürtünme", "p = (σ/√3)·Uport·H/Aport", `${say(c.pport, 3)} MPa`],
          ["Kuvvet", "F = (pkalıp + psürtünme)·Akovan", `${say(c.F, 3)} MN`],
          [
            "Köprü yüksekliği",
            "H ≥ L·√(p/(2·σem)) ve H ≥ p·L/(2·τem)",
            `L = ${f2(c.L)} mm ; ${f2(c.hb)} mm, seçilen ${f2(hb)} mm`,
          ],
          ["Kaynak odası", "kovana göre, en az 2·t", `${f2(hw)} mm`],
          [
            "Yatak boyu",
            "b = K·t köprü altında, 2·K·t port altında",
            `K = ${f2(v.Kw * q.kb)} ; ${f2(bmin)}-${f2(bmax)} mm`,
          ],
        ],
      };
    },
  },
};
