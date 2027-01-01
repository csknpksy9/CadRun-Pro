// Low pressure casting: air on the metal in a closed furnace lifts it through a tube into the die that lies above. The die opens upwards: the
// fixed half with the sprue lies on the furnace, the moving half with the core takes the casting along and pushes it off above. Pressures,
// sprue, solidification, cycle and halves are found here; gravitymodel.js builds the parts, which are nearly those of a gravity casting die.
// As in the other dies z is the way it opens, z = 0 the parting plane, and the core stands below it: the die is drawn upside down at the end.
import {
  AIR,
  GATESPEED,
  GRAVITY,
  GRAVITYMETALS,
  PUSH,
  bar,
  castPins,
  frameOf,
  GRIP,
  neat,
  pass,
  solidTime,
  turned,
} from "./gravity";
import { areaOf } from "./forge";
import { MOULDSAMPLE, RISERS } from "./mould";
import { oneSide, sideCore, sideRows, sideStep } from "./sidecore";
import { need, num, roundUp, say, sel } from "./machfields";

const PI = Math.PI;
const f2 = (x) => String(+(+x).toFixed(2)).replace(".", ",");
export const LIQUID = 2.4; // g/cm³ of molten aluminium
export const LOSS = 1.2; // the metal needs this much more pressure than its height, for it flows and the furnace empties
const LIFT = 60; // mm/s in the tube, before the metal reaches the die
const TAPER = 5; // degrees by which the sprue widens towards the furnace
export const BUSH = { wall: 14, out: 8, seal: 5 }; // steel bush through the front plate, how far it stands out, the seal on it
export const AIRWAY = { d: 10, deep: 22 }; // channels for cooling air, from the skin of the casting
const GRID = 96; // steps of the reading in mouldpart.py
const WARM = 120; // °C by which the cooling air gets warmer
// kPa for a column of metal
export const pressureOf = (h) => ((LIQUID * 9.81 * h) / 1000) * LOSS;

const MU = 0.45 * Math.cos(Math.PI / 90) - Math.sin(Math.PI / 90); // friction on a 2° draft
export const LOWPRESSURES = {
  lowpress: {
    label: "Alçak Basınçlı Döküm Kalıbı",
    group: "kalip",
    title: "Metal Döküm Kalıpları",
    icon: "Boxes",
    // Source: Yükselme hızı 10-40 mm/s, sıkıştırma basıncı 50-80 kPa ve 10-20 s, üst kalıp 320 °C, alt 350 °C, metal 710-720 °C: Yuan (Atlantis Press 25837962); kalıp 330-350 °C, metal 720 °C: Monteiro ve ark. (A356 parça); yolluk ağzında 0,5 m/s: bruynseels.co.uk; ısı geçişi: IJMSE 413; basınç payı 1,2, yolluk modülü 1,2 kat, 5° koni ve kaplama yaygın değerler
    note: "Kapalı fırındaki metalin üstüne az basınçlı hava verilir; metal borudan yavaşça yükselir ve kalıbı alttan doldurur. Yolluk en son donar ve o ana kadar parçayı basınçla besler, bu yüzden besleyici gerekmez. Üst yarım dökümle birlikte kalkar, itici pimler onu yukarıda iter.",
    inputs: [
      { k: "part", l: "Döküm parça", t: "part", d: MOULDSAMPLE },
      sel(
        "metal",
        "Alaşım",
        "42100",
        Object.entries(GRAVITYMETALS).map(([k, q]) => [k, q.n]),
      ),
      num("sh", "Çekme payı (0: alaşıma göre)", "%", 0),
      num("s", "Et kalınlığı (0: modelden)", "mm", 0),
      num("u", "Metalin kalıpta yükselme hızı", "mm/s", 25),
      num("H0", "Fırındaki metalden kalıba yükseklik", "mm", 900),
      num("dp", "Sıkıştırmada basınç artışı", "kPa", 25),
      num("Tp", "Metal sıcaklığı", "°C", 715),
      num("Td", "Kalıp sıcaklığı", "°C", 340),
      num("w", "Kaplama kalınlığı", "mm", 0.2),
      num("wall", "Kalıp duvarı (0: ete göre)", "mm", 0),
      num("ph", "Maça silindirinin basıncı", "bar", 100, { when: (v) => !!v.part?.slides?.length }),
      num("idle", "Açma, çıkarma, kapama süresi", "s", 25),
      sel("steel", "Kalıp malzemesi", "2344", [
        ["2344", "1.2344, 44 HRC"],
        ["2343", "1.2343, 44 HRC"],
      ]),
    ],
    run(v) {
      const p = v.part;
      const warn = [];
      need(p?.box && p.outline?.length, "Önce parçayı modelden okuyun");
      need(
        !p.side && !p.lifts?.length && (!p.slides?.length || oneSide(p)),
        "Bu kalıpta yan delikler yalnız bir yanda, tek maçayla çıkarılır; öteki delikleri ve girintileri modelden kaldırın ya da açılma yönünü değiştirin",
      );
      need(p.top, "Yolluğun gireceği düz bir yer bulunamadı; açılma yönünü değiştirin");
      need(v.sh >= 0 && v.sh <= 3, "Çekme payı % 0 ile 3 arasında olmalı");
      need(v.Td >= 200 && v.Td <= 450, "Kalıp sıcaklığı 200 ile 450 °C arasında olmalı");
      need(v.Tp >= 660 && v.Tp <= 800, "Metal sıcaklığı 660 ile 800 °C arasında olmalı");
      need(v.w >= 0 && v.w <= 1, "Kaplama kalınlığı 0 ile 1 mm arasında olmalı");
      need(v.u >= 5 && v.u <= 100, "Yükselme hızı 5 ile 100 mm/s arasında olmalı");
      need(v.H0 >= 200 && v.H0 <= 2000, "Fırındaki metalden kalıba yükseklik 200 ile 2000 mm arasında olmalı");
      need(v.dp >= 0 && v.dp <= 100, "Basınç artışı 0 ile 100 kPa arasında olmalı");
      need(v.idle >= 0, "Süre sıfırdan küçük olamaz");
      need(v.wall === 0 || (v.wall >= 40 && v.wall <= 100), "Kalıp duvarı 40 ile 100 mm arasında olmalı");
      const q = { ...GRAVITYMETALS[v.metal], Tp: v.Tp };
      const sh = v.sh || q.sh;
      const k = 1 + sh / 100;
      const s = v.s || p.s;
      need(s >= 2 && s <= 40, `Et kalınlığı ${f2(s)} mm; bu hesap 2 ile 40 mm arası içindir`);
      if (s < 3) warn.push(`Et ${f2(s)} mm; alçak basınçlı dökümde en az 3 mm olmalı, ince duvar dolmadan donar`);
      if (v.u < 10 || v.u > 40)
        warn.push("Yükselme hızı 10 ile 40 mm/s dışında; yavaşta soğuk birleşme, hızlıda oksit ve gaz kalır");
      const aside = p.slides?.[0];
      const turn = aside?.way < 0 ? 180 : 0; // a side core leaves to the right
      const to = turned(turn);
      const B = p.box.map((c) => c * k);
      const [[x0, y0, z0], [x1, y1, z1]] = turn
        ? [
            [-B[3], -B[4], B[2]],
            [-B[0], -B[1], B[5]],
          ]
        : [B.slice(0, 3), B.slice(3)];
      const h = z1 - z0;
      const V = p.V * k ** 3;
      const proj = p.proj * k * k;
      const lines = p.outline.map((P) => P.map((c) => to(c.map((x) => x * k))));
      const rim = lines.reduce((g, P) => (Math.abs(areaOf(P)) > Math.abs(areaOf(g)) ? P : g));
      // ---------- sprue: it freezes last and fills slowly ----------
      const [gx, gy, gz, flat] = to(p.top.map((c) => c * k));
      const Q = (V * v.u) / h; // mm³/s on average; a floor fills more slowly than the walls, as metal has to spread in it
      const Ag = Q / GATESPEED;
      const dg = roundUp(Math.max(2.4 * s, Math.sqrt((4 * Ag) / PI), 12), 1);
      need(
        dg <= 0.8 * Math.min(x1 - x0, y1 - y0),
        `Yolluk Ø${dg} bu parçaya sığmıyor; yükselme hızını azaltın ya da açılma yönünü değiştirin`,
      );
      const read = 12 * k - Math.max(x1 - x0, y1 - y0) / GRID; // the backend measures no larger circle than this
      if (dg / 2 > flat + 0.5 && flat < read - 0.1)
        warn.push(`Yolluk Ø${dg}, girdiği düz yer Ø${f2(2 * flat)}; kökü elle uydurulmalı ya da parça düzeltilmeli`);
      const speed = Q / ((PI * dg * dg) / 4);
      const far = Math.max(...rim.map((c) => Math.hypot(c[0] - gx, c[1] - gy))); // from the sprue to the farthest rim
      if (far + h > 40 * s)
        warn.push(
          `Yolluktan en uzak yer ${say(far + h, 3)} mm; ete göre uzak, basınç oraya yetişmeden duvar donabilir. Eti yolluğa doğru kalınlaştırın`,
        );
      // ---------- halves ----------
      const wall = v.wall || Math.min(60, Math.max(40, roundUp(3 * s, 5)));
      const shift = [neat(gx), neat(gy)];
      const reach = [Math.max(x1 - gx, gx - x0), Math.max(y1 - gy, gy - y0)];
      let core = null;
      if (aside) {
        const [w0, w1] = [aside.y0, aside.y1].map((y) => y * k * aside.way).sort((c, g) => c - g);
        const top = aside.top * k;
        core = sideCore(
          { y0: w0, y1: w1, top, in: aside.in * k, out: aside.out * k },
          {
            grip: Math.min(GRIP, (2 * 40 * s) / Math.min(w1 - w0, top)),
            mu: MU,
            ph: v.ph,
            x: neat(x1 + 8),
            dies: 1000 * (pressureOf(v.H0 + BUSH.out + 30 + wall + h) + v.dp),
          },
        );
        core.tip = neat(aside.in * k);
        core.cut = [1, neat(w0), neat(w1), neat(top)];
        core.clear = Math.max(core.half + GRAVITY.guide + 17, core.off + 10); // to the pillars
      }
      const half = Math.max(reach[0] + GRAVITY.edge, core ? core.x + core.long - gx : 0);
      const a = Math.max(200, roundUp(2 * half, 10));
      const b = Math.max(200, roundUp(2 * Math.max(reach[1] + 45, core ? Math.abs(core.y - gy) + core.clear : 0), 10));
      const hu = roundUp(Math.max(Math.max(z1, 0) + wall, core?.need || 0), 5);
      const hl = roundUp(Math.max(-z0, 0) + wall, 5);
      need(a <= 1000 && b <= 1000 && hu <= 400, "Kalıp 1000 mm'yi aşıyor; bu tip için parça çok büyük");
      const frame = frameOf(a, b, core?.into || 0);
      const Tf = 30;
      const Ls = hu - gz;
      const wide = (l) => neat(dg + 2 * l * Math.tan((TAPER * PI) / 180));
      const dm = wide(Ls); // where the sprue leaves the half
      const Vs = (PI * Ls * (dg * dg + dg * dm + dm * dm)) / 12;
      // ---------- ejection, out of the upper half ----------
      const { pins, height, Fe, press } = castPins({
        p,
        k,
        to,
        s,
        lines,
        rim,
        span: Math.min(x1 - x0, y1 - y0),
      });
      const sigma = press(pins);
      if (sigma > PUSH) warn.push("İtici pimler sıcak parçaya fazla basıyor; eğimi artırın ya da düz yerleri büyütün");
      const every = pins.C.map(([x, y, z]) => [neat(x - gx), neat(y - gy), neat(z)]);
      const travel = roundUp(Math.max(height, 5) + 10, 1);
      const [e1, e2, rest] = [16, 20, 3];
      const Hr = RISERS.find((x) => x >= e1 + e2 + travel + rest);
      need(Hr, "İtme yolu bu kalıp için çok uzun");
      // ---------- channels for cooling air, along Y ----------
      const { d } = AIRWAY;
      const beside = (L) => (x) => L.every(([c, r]) => Math.abs(x - c) >= r + d / 2 + 4);
      const rowsOf = (free, X0, X1) => {
        const out = [];
        for (let x = Math.ceil(X0); x <= X1; x += 1)
          if (free(x) && (!out.length || x - out.at(-1) >= 3.5 * d)) out.push(x);
        return out;
      };
      const all = [...frame.posts.map((c) => [c[0], frame.db / 2]), ...frame.bolts.map((c) => [c[0], frame.M / 2])];
      const X = [x0 - gx + d / 2, x1 - gx - d / 2];
      const airUp = rowsOf(beside([...all, [0, dm / 2 + 4]]), ...X);
      const airLow = rowsOf(
        beside([...all, ...frame.back.map((c) => [c[0], frame.rp / 2]), ...every.map((c) => [c[0], pins.d / 2])]),
        15 - a / 2,
        a / 2 - 15,
      );
      // ---------- pressures ----------
      const p1 = pressureOf(v.H0);
      const p2 = pressureOf(v.H0 + BUSH.out + Tf + hu - z0);
      const p3 = p2 + v.dp;
      const F = (p3 / 1000) * (proj + (PI * dm * dm) / 4) * 1.5; // N
      if (p3 > 150) warn.push(`Sıkıştırma basıncı ${say(p3, 3)} kPa; bu yöntemde en çok 150 kPa kullanılır`);
      // ---------- time and heat ----------
      const t1 = v.H0 / LIFT;
      const t2 = (h + Tf + hu - z1) / v.u;
      const tw = solidTime(q, s / 2, v.Td, v.w);
      const tg = solidTime(q, dg / 4, v.Td, v.w);
      const cool = Math.max(tg, solidTime(q, s / 2, v.Td, v.w, q.Te));
      const cycle = t1 + t2 + cool + v.idle;
      const mass = ((V + Vs) * q.rho) / 1e6;
      const heat = mass * (q.L + q.c * (q.Tp - q.Te)); // kJ
      const skin = (2 * (a * b + (a + b) * (hu + hl))) / 1e6; // m²
      const loses = (AIR * skin * (v.Td - 30)) / 1000; // kW
      const rest1 = heat / cycle - loses;
      const flow = (Math.max(0, rest1) / (1.2 * 1.005 * WARM)) * 60; // m³/min of air
      if (rest1 > 0 && !(airUp.length && airLow.length))
        warn.push("Hava kanalına yer kalmadı; kalıp kendi kendine yeterince soğumaz, çevrim uzar");
      if (h / v.u > 0.6 * tw)
        warn.push(
          `Parça ${say(h / v.u, 3)} s'de doluyor, ince duvar ${say(tw, 3)} s'de donuyor; metal yarı yolda donabilir. Yükselme hızını artırın, kalıbı ısıtın ya da kaplamayı kalınlaştırın`,
        );
      const metal = [
        {
          t: "cone",
          c: shift,
          r1: neat(dg / 2 - 0.5 * Math.tan((TAPER * PI) / 180)),
          r2: dm / 2,
          z: neat(gz - 0.5),
          h: neat(Ls + 0.5),
        },
      ];
      const shown = (P) => P.map((c) => [c[0] - gx, c[1] - gy]);
      const dot = ([x, y], r) =>
        Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i * PI) / 12), y + r * Math.sin((i * PI) / 12)]);
      return {
        warn,
        figure: {
          title: "Hareketli (üst) yarım, ayırma yüzeyinden",
          label: "Alçak basınçlı döküm kalıbının yerleşimi",
          polys: [
            [bar(-a / 2, -b / 2, a / 2, b / 2), "a"],
            ...airLow.map((x) => [bar(x - d / 2, -b / 2, x + d / 2, b / 2), "p"]),
            ...lines.map((c) => [shown(c), c === rim ? "s" : "g"]),
            [dot([0, 0], dg / 2), "w"],
            ...every.map((c) => [dot(c, pins.d / 2), "e"]),
            ...frame.posts.map((c) => [dot(c, frame.dp / 2), "g"]),
            ...(core
              ? [
                  [bar(core.x - gx, core.y - gy - core.sw / 2, a / 2, core.y - gy + core.sw / 2), "m"],
                  [bar(core.tip - gx, core.cut[1] - gy, core.x - gx, core.cut[2] - gy), "m"],
                ]
              : []),
          ],
          key: [
            ["s", "Parça"],
            ["a", "Kalıp yarımı"],
            ["p", "Hava kanalı"],
            ["w", "Yolluk (karşı yarımda)"],
            ["e", "İtici pim"],
            ["g", "Kılavuz sütun"],
            ...(core ? [["m", "Yan maça (karşı yarımda)"]] : []),
          ],
        },
        out: {
          part: p,
          turn,
          side: core,
          k,
          sh,
          s,
          a,
          b,
          hu,
          hl,
          shift,
          metalwork: metal,
          ...frame,
          leg: GRAVITY.leg,
          Hr,
          e1,
          e2,
          rest,
          travel,
          pins: every,
          pinD: every.map(() => pins.d),
          Tb: 30,
          Tf,
          over: 25,
          coat: v.w,
          Td: v.Td,
          q,
          F,
          mass,
          cycle,
          steel: { 2344: "1.2344, 44 HRC", 2343: "1.2343, 44 HRC" }[v.steel],
          low: {
            dg,
            dm,
            gz,
            airUp,
            airLow,
            zUp: neat(Math.max(z1, 0) + AIRWAY.deep),
            zLow: neat(Math.min(z0, 0) - AIRWAY.deep),
            p1,
            p2,
            p3,
            t1,
            t2,
            tg,
            flow,
          },
        },
        rows: [
          ["Kalıp yarımları", `${f2(a)}×${f2(b)}`, `mm, kalınlık ${f2(hu)} ve ${f2(hl)}`],
          ["Kalıp duvarı", wall, "mm"],
          ["Et kalınlığı", s, "mm"],
          ["Çekme payı", sh, "%"],
          ["Bir parça", (V * q.rho) / 1e6, "kg"],
          ["Bir dökümün metali", mass, `kg (parça % ${say((V / (V + Vs)) * 100, 2)})`],
          ["Yolluk", `Ø${f2(dg)}/Ø${f2(dm)}`, `mm, ${f2(Ls)} mm uzun, ${TAPER}° koni`],
          ["Yolluk ağzında hız", speed / 1000, "m/s (en çok 0,5)", pass(speed <= 1.001 * GATESPEED)],
          ["Yolluğun modülü", dg / 4, `mm (en az ${f2(0.6 * s)})`, pass(dg / 4 >= 0.6 * s - 1e-9)],
          ["Yükseltme basıncı", p1, `kPa, ${say(t1, 3)} s`],
          ["Doldurma basıncı", p2, `kPa, ${say(t2, 3)} s`],
          ["Sıkıştırma basıncı", p3, `kPa, ${say(tg, 3)} s tutulur (en çok 150)`, pass(p3 <= 150)],
          ["Duvarın katılaşması", tw, "s"],
          ["Yolluğun katılaşması", tg, "s", pass(tg > tw)],
          ["Çevrim", cycle, "s"],
          ["Saatte", Math.floor(3600 / cycle), "parça"],
          ["Kalıba geçen ısı", heat, `kJ her dökümde, havaya ${say(loses, 3)} kW`],
          rest1 > 0
            ? ["Soğutma havası", flow, `m³/dk, ${airUp.length + airLow.length} kanala`]
            : ["Isıtma gücü", -rest1, "kW; kalıp aldığından çok ısı veriyor, brülörle ya da ısıtıcıyla sıcak tutulur"],
          ["Kapama kuvveti", F / 1000, "kN (1,5 emniyetle)"],
          ["Parçayı itme kuvveti", Fe / 1000, "kN"],
          ["İtici pimler", `${pins.C.length}×Ø${pins.d}`, "üst yarımda"],
          ["Pimin sıcak parçaya basıncı", sigma, `MPa (en çok ${PUSH})`, pass(sigma <= PUSH)],
          ["İtme yolu", travel, "mm"],
          ...(core ? sideRows(core) : []),
        ],
        steps: [
          [
            "Yolluk, hız",
            "A = V·u/(h·v)",
            `${say(V / 1000, 3)} cm³ · ${f2(v.u)} mm/s / (${f2(h)} mm · 0,5 m/s) = ${f2(Ag)} mm²`,
          ],
          ["Yolluk, ısı", "D/4 ≥ 1,2·s/2", `D ≥ ${f2(2.4 * s)} mm ; Ø${f2(dg)}`],
          ["Yükseltme basıncı", "p₁ = 1,2·ρ·g·H₀", `ρ = ${f2(LIQUID)} g/cm³, H₀ = ${f2(v.H0)} mm ; ${say(p1, 3)} kPa`],
          ["Doldurma basıncı", "p₂ = 1,2·ρ·g·H", `H = ${f2(p2 / pressureOf(1))} mm ; ${say(p2, 3)} kPa`],
          ["Basıncın artış hızı", "dp/dt = 1,2·ρ·g·u", `${say(pressureOf(v.u), 3)} kPa/s, kalıp dolarken`],
          [
            "Katılaşma",
            "∫ ΔT/(1/h + w/λ) dt = ρ·M·(L + c·ΔTa)",
            `h = 4459·t^-0,44 ; kaplama ${f2(v.w)} mm, λ = 0,4 W/mK ; duvar ${say(tw, 3)} s, yolluk ${say(tg, 3)} s`,
          ],
          [
            "Kapama kuvveti",
            "F = 1,5·p₃·A",
            `${say(p3, 3)} kPa · ${say((F * 1000) / 1.5 / p3)} mm² ; ${say(F / 1000, 3)} kN`,
          ],
          [
            rest1 > 0 ? "Soğutma havası" : "Isı dengesi",
            "q = (E/t − α·A·ΔT)/(ρ·c·ΔTh)",
            `${say(heat / cycle, 3)} − ${say(loses, 3)} kW, hava ${WARM} °C ısınır ; ${rest1 > 0 ? `${say(flow, 3)} m³/dk` : "hava gerekmez"}`,
          ],
          ...(core ? [sideStep(core)] : []),
        ],
      };
    },
  },
};
