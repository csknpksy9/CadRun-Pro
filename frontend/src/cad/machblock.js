// What a hoist is made of, as calculation: reeving, sheaves on their pin, hook block, drum with its shaft, bearings and geared motor,
// and the frame that carries them. Forces N, lengths mm, moments N·mm. machhoist.js makes the parts from it.
import { need, PI, roundUp, say } from "./machfields";
import { measuresOf, sizesOf } from "./profiles";
import { carriage, gearmotor, motorMass, motorSize, shaftFor } from "./machdrive";
import { lockOf, rollerFor2, SHEAVEB, socketOf } from "./machhard";
import { keyFor, KEY_LENGTHS } from "./machtables";

export const C45B = 120; // bending of a pin at rest, C45 normalised
// ---------- reeving ----------
// n parts of rope on a ropes. h: hook sheaves, u: fixed ones, each { x, rope, i }; the rope leaves the drum at the outermost hook
// sheave and goes inwards on a twin drum. fixed: the dead end is on the trolley ("top") or on the hook block ("block")
export function reeve(n, a, P, mid = 0) {
  const f = n / a, k = Math.floor(f / 2), odd = f % 2 === 1, nu = odd ? k : k - 1, h = [], u = [];
  if (a === 1) { for (let i = 0; i < k; i++) h.push({ x: (i - (k - 1) / 2) * P, rope: 0, i }); for (let i = 0; i < nu; i++) u.push({ x: h[i].x + P / 2, rope: 0, i }); return { f, k, odd, h, u, dead: odd ? "block" : "top", end: [h.at(-1)?.x ?? 0] }; }
  const g = odd ? P : k > 1 ? Math.max(P / 2, mid) : P / 2; // mid: room for the hangers of the lever between the fixed sheaves
  for (const s of [-1, 1]) { for (let i = 0; i < k; i++) h.push({ x: s * (g + (k - 1 - i) * P), rope: s < 0 ? 0 : 1, i }); for (let i = 0; i < nu; i++) u.push({ x: s * (g + (k - 1 - i) * P - P / 2), rope: s < 0 ? 0 : 1, i }); }
  return { f, k, odd, h, u, dead: odd ? "block" : "top", end: [0, 0] };
}

// ---------- sheaves on a pin ----------
const bend = (loads, A, B) => { const L = B - A, RB = loads.reduce((s, [x, F]) => s + F * (x - A), 0) / L, RA = loads.reduce((s, q) => s + q[1], 0) - RB; let M = 0; for (const [x] of loads) M = Math.max(M, Math.abs(RA * (x - A) - loads.filter(([q]) => q < x).reduce((s, [q, F]) => s + F * (x - q), 0))); return M; };
// Sheaves for rope d on Dm, each with the force q; places(P) gives their middles and the inner faces of the plates for a pitch P.
export function sheaves({ d, Dm, q, n, places, least = 0 }) {
  const Ro = Dm / 2 + d, life = (b) => ((b.C * 1000) / (0.75 * q)) ** (10 / 3) * (1e6 / (60 * Math.max(1, n)));
  // a pin of quenched steel only where C45 would ask for a bearing that is too large
  for (const [steel, lim] of [["C45", C45B], ["42CrMo4", 200]]) for (const b of SHEAVEB) {
    const w = roundUp(Math.max(3 * d, b.Ca + 6), 2), wide = Math.max(w, b.B, least), P = wide + 4, { xs, faces } = places(P, wide); if (b.C0 * 1000 < 1.8 * q || life(b) < 6300) continue;
    const M = bend(xs.map((x) => [x, q]), faces[0] - 8, faces[1] + 8), sg = (32 * M) / (PI * b.d ** 3); if (sg > lim) continue;
    need(Dm / 2 - 1.6 * d > b.D / 2 + 13, `Makara çapı Ø${Dm} bu yükün istediği yatağa (dış çap ${b.D}) göre küçük; makara çapını büyütün`);
    return { d, Dm, w, Ro, b, P, wide, steel, lim, q, sg, safe: (b.C0 * 1000) / q, h: life(b), pin: b.d, lock: lockOf(b.d), xs, faces };
  }
  throw new Error("Makara yatağına veya pimine gelen kuvvet tablodaki en büyük ölçüyü aşıyor; kol sayısını veya halat çapını değiştirin");
}
export const sheaveRows = (name, s) => [[`${name} rulmanı`, s.b.name, `(durağan emniyet ${say(s.safe)}, en az 1,8; ${say(Math.min(s.h, 1e6))} saat)`, s.safe >= 1.8 && s.h >= 6300], [`${name} pimi`, `Ø${s.pin}`, `(${say(s.sg)} MPa, en çok ${s.lim}, ${s.steel})`, s.sg <= s.lim]];

// Hook block: the sheaves of the reeving between two plates that also carry the beam of the hook
export function blockOf({ d, Dm, n, a = 1, F, hook, v = 6, least = 0 }) {
  const f = n / a, k = a * Math.floor(f / 2), S = F / n, nw = (v * n * 1000) / a / (PI * Dm), odd = f % 2 === 1, sock = socketOf(d), lev = a === 2 ? leverOf(S, sock) : null, mid = lev ? sock.wide / 2 + 10 + lev.th : 0;
  const s = sheaves({ d, Dm, q: 2 * S * (odd && a === 2 ? 1.5 : 1), n: nw, least, places: (P, wide) => { const R = reeve(n, a, P, mid), xs = R.h.map((e) => e.x), x0 = Math.min(...xs) - wide / 2 - 5, x1 = Math.max(...xs) + wide / 2 + 5, more = Math.max(0, ((hook?.D || 0) + 14 - (x1 - x0)) / 2); return { xs, faces: [x0 - more, x1 + more] }; } });
  const inner = s.faces[1] - s.faces[0], t = Math.max(12, s.lock.M, roundUp(F / (2 * s.pin * 90), 2));
  // an odd number of parts ends on the block itself: on a second pin above the sheaves
  const dB = roundUp(Math.max(sock.pin + 10, shaftFor((a * S * inner) / 4, 0, C45B)), 5), bar = odd && f > 1 ? { d: dB, lock: lockOf(dB), z: roundUp(Dm / 2 + d + dB / 2 + 25, 5), g: roundUp(dB / 2 + sock.w / 2 + 8, 1) } : null;
  return { ...s, n: k, falls: n, a, F, S, inner, t, hook, sock, lev, mid, bar, R: reeve(n, a, s.P, mid) };
}
// Fixed sheaves with wider bearings than those of the hook ask for a wider pitch: withTop makes the block again until both agree
const fits = (s, P) => { if (s.wide + 4 > P + 0.01) throw Object.assign(new Error("Üst makaralar kanca bloğunun makara aralığına sığmıyor; makara çapını büyütün"), { wide: s.wide }); };
export function withTop(o, top) { let least = 0; for (let i = 0; ; i++) { const B = blockOf({ ...o, least }); try { return [B, top(B)]; } catch (e) { if (!e.wide || i > 3) throw e; least = e.wide; } } }
// The fixed sheaves of the trolley and what the dead ends hang on
export function upperOf({ d, Dm, n, a = 1, F, P, v = 6, mid = 0 }) {
  const R = reeve(n, a, P, mid), S = F / n, nw = (v * n * 1000) / a / (PI * Dm), sock = socketOf(d); if (!R.u.length) return { R, S, d, Dm, Ro: Dm / 2 + d, sock, none: 1, t: Math.max(12, 0) };
  const xs = R.u.map((e) => e.x), s = sheaves({ d, Dm, q: 2 * S, n: nw, places: (_, wide) => ({ xs, faces: [Math.min(...xs) - wide / 2 - 4, Math.max(...xs) + wide / 2 + 4] }) });
  fits(s, P);
  return { ...s, P, R, S, sock, t: Math.max(12, s.lock.M, roundUp((2 * S * xs.length) / (2 * s.pin * 80), 2)) };
}
// The equalizing lever between two rope ends: a plate with three holes between two hangers. e: arm, pin, th: thickness of a hanger
// Half the length of a lever of the height H: its thick middle must stay between the forks of the sockets
export const leverArm = (H, pin, w) => Math.max(Math.max(0.75 * w + 3, (w + pin) / 2 + 10), 0.58 * w + Math.max(0, H / 2 - 0.8 * w) + 0.65 * pin + 3);
export function leverOf(S, sock) { const t = sock.plate, M = (2 * S * (2 * t)) / 8, pin = Math.max(sock.pin, shaftFor(M, 0, C45B), roundUp((2 * S) / (t * 110), 5)); let H = roundUp(2.4 * pin, 5), e = 0; for (;; H += 5) { e = roundUp(leverArm(H, pin, sock.w), 1); if ((6 * S * e) / (t * (H * H - (pin * pin * pin) / H)) <= 120) break; if (H > 900) throw new Error("Denge kolu bu halat kuvvetini taşımıyor; kol sayısını artırın"); } return { e, t, pin, H, th: Math.max(12, roundUp(S / (pin * 90), 2)), lock: lockOf(pin) }; }

// ---------- drum ----------
// a rope ends with the force S, each with zt turns: those of the lift, three dead ones and two under the clamps.
// P kW and n turns a minute of the drum make the geared motor and all diameters of the shaft
export function drumOf({ d, Dt, S, a, len, gap = 0, wall, P, n, plain, L: given, Df }) {
  const p = plain ? d : Math.round(2.2 * d) / 2, zt = plain ? Math.floor(given / d) : Math.ceil((len * 1000) / (PI * Dt) - 1e-9) + 5, M0 = d < 9 ? 6 : d < 13 ? 8 : d < 17 ? 10 : d < 21 ? 12 : 16, ea = plain ? 0 : roundUp(1.2 * p + 1.6 * M0, 1), L = plain ? given : a * (zt * p + ea) + (a === 2 ? gap : roundUp(p, 1)), T = (a * S * (plain ? Dt + d : Dt)) / 2;
  const out = { d, Dt, p, zt, a, gap: a === 2 ? gap : 0, ea, clampM: M0, L, wall, T, S, plain, P, n, Df: roundUp(Df || Dt + 5 * d, 5), tf: Math.max(12, roundUp(0.8 * wall, 2)) }; if (!P) return { ...out, rows: base(out), sd: S / (wall * p) };
  const g = gearmotor(P, n), Tm = Math.max(T, 1000 * g.T);
  // the geared motor sits on the shaft and leans on its torque pin: that force bends the shaft beside the bearing
  let dd = shaftFor(0, Tm, 80), z, r, Fm; for (let i = 0; i < 12; i++) { z = motorSize(g, dd); r = roundUp(0.6 * z.s, 5); Fm = Tm / r; const next = shaftFor((Fm * z.w) / 2, Tm, 80); if (next <= dd) break; dd = next; }
  const Lmid = z.w / 2 + 60, dbA = Math.max(dd + 5, shaftFor(Fm * Lmid, Tm, 80)), bB = rollerFor2(Math.max(40, shaftFor(S * 90, 0, 80)), S, n), hubA = (b) => Math.max(roundUp(b.d + 2, 5), bB.d + 10), roomy = (d0) => { const b = rollerFor2(d0, S + 1.3 * Fm, n); return b.D - Math.max(8, 0.1 * b.D) >= hubA(b) + 12 ? b : roomy(b.d + 1); }, bA = roomy(dbA), dA = hubA(bA), dc = dA + 10, k = keyFor(dA), kp = (l) => (2 * Tm) / (dA * (k.h - k.t1) * (l - k.b) * 1.5), kl = KEY_LENGTHS.find((l) => l > 1.5 * k.b && kp(l) <= 110); need(kl, "Tambur torku kama ile iletilemiyor; tambur çapını küçültün veya kol sayısını artırın");
  const ks = kp(kl), lA = roundUp(Math.max(0.9 * dA, kl + 12), 5), dB = Math.min(dA - 5, 5 * Math.floor((bB.D - Math.max(8, 0.1 * bB.D) - 2) / 5)), lB = Math.max(roundUp(0.7 * dB, 5), 40);
  const pinT = Math.max(20, shaftFor(Fm * 70, 0, 140)), hk = 20; // hk: how far the hubs stand out of the end plates
  const box = (b) => ({ b, h: b.B + 12, wall: b.D < 60 ? 20 : 24, od: b.D + 2 * (b.D < 60 ? 20 : 24) }), A = box(bA), B = box(bB), rows = [...base(out), ["Tambur mili", `Ø${dd} / Ø${bA.d} / Ø${dA}`, "mm (motor / yatak / göbek, 80 MPa ile)"], ["Tambur yatakları", `${bA.name} ve ${bB.name}`, `(${say(Math.min(bA.h, bB.h, 1e6))} saat, en az 6300)`, true], ["Tambur kaması", `2 × ${k.b}×${k.h}×${kl}`, `(${say(ks)} MPa, en çok 110)`, ks <= 110], ["Redüktör tork pimi", `Ø${pinT}`, `(${say(Fm)} N, kol ${say(r)} mm)`], ["Kaldırma freni", (1.6 * Tm) / 1000 / g.i, "N·m (motor milinde en az, 1,6 kat)"]];
  // whole length over the hubs; distance from a hub to the middle of its bearing: cover, its screw heads and some air
  const off = (x) => x.h / 2 + 10 + 7 + 6;
  return { ...out, T: Tm, g, z, r, Fm, dd, A: { ...A, d: dA, l: lA, off: off(A) }, B: { ...B, d: dB, l: lB, off: off(B) }, dc, k, kl, pinT, hk, W: L + 2 * out.tf + 2 * hk, shaft: dA, rows, sd: S / (wall * p) };
}
const base = (D) => [["Tambur sarımı", D.zt, D.a === 2 ? "sarım (her yanda, 3 ölü ve 2 bağlama sarımıyla)" : "sarım (3 ölü ve 2 bağlama sarımıyla)"], ["Tambur boyu", D.L, "mm"], ["Tambur torku", D.T / 1000, "N·m"]];
// From the axis of the drum down to what carries its bearing plates
export const footOf = (D) => roundUp(Math.max(D.Df / 2 + 30, D.r + D.pinT + 30, D.z.low + 10, D.A.od / 2 + 30), 5);
// Rope at the end of the drum: what is left behind the dead turns, and how many clamps hold it
export const clampsOf = (S, M) => { const rest = S / Math.exp(0.1 * 2 * PI * 3), one = 0.2 * 2 * 0.6 * 450 * PI * (M * 0.42) ** 2; return { rest, n: Math.max(3, Math.ceil((2.5 * rest) / one)), one }; };

// ---------- the frame of a trolley ----------
// Where the drum stands beside the hook: shell from xa to xb, middles of the bearings xB and xA. The rope runs away from the other
// sheaves while it winds off; clear: how far the bearing plate must stay beyond the last rope (monorail)
export function drumAt(D, R, clear = 0) {
  const lead = R.h[0]?.x ?? 0, last = Math.max(0, ...R.h.map((h) => h.x)); let xb = D.a === 2 ? D.L / 2 : lead + 28 + 1.5 * D.p;
  if (clear && D.a === 1) xb += Math.max(0, last + clear + 14 - (xb + D.tf + D.hk + D.A.off));
  const xa = xb - D.L; return { xa, xb, xB: xa - D.tf - D.hk - D.B.off, xA: xb + D.tf + D.hk + D.A.off, lead: D.a === 2 ? D.gap / 2 + D.p / 2 : xb - 1.5 * D.p };
}
// Angle of the rope between drum and hook sheave over the whole lift, z0: height of the drum over the block at the top
// The hook stops this far below the drum, so that the rope does not run aslant onto its sheave: 3.5 degrees where the headroom allows it
export function highest(D, R, at, least) { const h = R.h[0]?.x ?? 0, top = D.a === 2 ? at.lead - Math.abs(h) : at.lead - h; return Math.min(2 * least, Math.max(least, roundUp(Math.abs(top) / Math.tan((3.5 * PI) / 180), 10))); }
export function fleetOf(D, R, at, H, z0) { const h0 = Math.abs(R.h[0]?.x ?? 0), top = Math.abs(D.a === 2 ? at.lead - h0 : at.lead - (R.h[0]?.x ?? 0)), run = (D.zt - 5) * D.p, low = D.a === 2 ? at.lead + run - h0 : run - top; const deg = (x, z) => (Math.atan2(Math.abs(x), z) * 180) / PI; return Math.max(deg(top, z0), deg(low, z0 + H * 1000)); }

const upn = (size) => { const [h, b, tw, tf, r] = measuresOf("UPN", size); return { k: "UPN", s: size, h, b, tw, tf, r, W: (b * h ** 3 - (b - tw) * (h - 2 * tf) ** 3) / 6 / h }; };
// Estimated masses of the drum with its shaft and of its geared motor
export const drumMass = (D) => ({ drum: 7.85e-6 * (PI * (D.Dt - D.wall) * D.wall * D.L + (2 * PI * D.Df ** 2 * D.tf) / 4 + (PI * D.A.d ** 2 * (D.W + 300)) / 4), motor: motorMass(D.g) });
// the drum must clear the fixed sheaves in the frame, which are h high
const over = (D, B, h) => (B.R.u.length ? roundUp(B.Ro + D.Df / 2 + 20 - h / 2, 5) : 0);
// Where the two channels stand (backs inside, at yr and yf) between which the fixed sheaves (axis at yu) and the dead ends (y1) hang.
// The lead ropes sweep the whole length of the drum in the plane y = Dm/2, so the front channel with the flange b stays behind them
export function frameOf(B, b, h) {
  // falls run forward from the fixed sheaves to the hook; 700 below them at the least they must have passed under the front channel
  const p = Math.min(0.6, (h / 2 + 12) / 700), more = B.R.u.length ? Math.max(0, Math.ceil((p * (b + 1.5 * B.d + 10) - B.d / 2) / (1 - p))) : 0;
  const yf = Math.floor(B.Dm / 2 - B.d / 2 - 10 - b), w = 0.75 * B.sock.w + 12, e = B.lev?.e || 0, some = B.R.u.length > 0, yu = yf - B.Ro - 10 - more, yr = Math.ceil(some ? yu - B.Ro - 10 : -B.Dm / 2 - e - w) - (some ? 0 : 5);
  return { yf, yr, yu, y1: some ? (B.a === 2 ? yu : yu - 0.35 * B.Dm) : -B.Dm / 2 };
}
// Two channels across the trolley between two carriages like those of the bridge. F: lifted force, mt: mass of the trolley
export function trolleyOf({ block: B, drum: D, F, mt, m, k, v, ta, ss }) {
  const at = drumAt(D, B.R), mid = (at.xA + at.xB) / 2, S = D.a * D.S, stand = Math.max(D.A.h, D.B.h) / 2 + 12;
  for (const size of sizesOf("UPN")) {
    const s = upn(size); if (s.h < 140) continue;
    const f = frameOf(B, s.b, s.h), pitch = f.yf - f.yr, front = Math.max(0.5, -f.yr / pitch), gauge = roundUp(at.xA - at.xB + 2 * (stand + (k + 84) / 2 + s.b + 15), 10), share = 0.5 + Math.abs(mid) / gauge, R = front * share * F + (0.55 * mt * 9.81) / 2; let c;
    try { c = carriage({ R, gauge: pitch, wide: s.b, Ls: gauge, k, ss, m, v, ta, least: s.h }); } catch { continue; }
    if (c.s.h !== s.h) continue;
    const Lc = gauge - 2 * (c.gap / 2 + s.b), M = (((F - S) * Lc) / 4) * front + (S / D.a) * (stand + 25), sg = M / s.W; if (sg > ss) continue;
    return { at, ...f, ym: (f.yf + f.yr) / 2, mid, gauge, c, s, Lc, sg, share, foot: Math.max(footOf(D), over(D, B, s.h)) };
  }
  throw new Error("Araba şasisi için UPN profilleri yetmiyor; tambur çapını veya yükü küçültün");
}
// The frame under a monorail trolley: the drum hangs beside the sheaves, a counterweight balances it. b: flange of the beam
export function hungFrame({ block: B, drum: D, F, b, ss, base }) {
  const top = B.R.dead === "top", clear = Math.max(B.w / 2, B.b.B / 2) + 6 + (top && B.a === 1 && B.R.u.length ? 14 + B.sock.wide : 0), at = drumAt(D, B.R, clear), ya = -roundUp(Math.max(B.Ro + B.d + 25, B.lev && top && !B.R.u.length ? B.Dm / 2 + B.lev.e + 0.75 * B.sock.w + 12 : 0), 5), y1 = roundUp(B.Dm / 2 + B.d / 2 + 18 + Math.max(D.Df, D.A.od + 20) / 2, 5), yb = roundUp(y1 + Math.max(D.A.od / 2 + 20, D.Dt / 2), 5), w = drumMass(D), S = D.S * D.a;
  const xm = at.xA + D.A.h / 2 + 25 + D.z.w / 2, sum = w.drum * ((at.xA + at.xB) / 2) + w.motor * xm, side = -Math.sign(sum) || 1, arm = roundUp(Math.max(Math.abs(at.xA), Math.abs(at.xB)) + 80, 10), cw = Math.max(0, roundUp((Math.abs(sum) - 0.1 * b * (w.drum + w.motor)) / arm, 5)), share = Math.min(1, Math.max(0.5, y1 / (yb - ya)));
  const M = share * (S * Math.max(Math.abs(at.xA), Math.abs(at.xB)) + 9.81 * 1.2 * (w.drum + w.motor) * Math.abs(at.xA)) + ((F - S) * b) / 8, s = sizesOf("UPN").map(upn).find((q) => q.h >= 120 && M / q.W <= ss); need(s, "Monoray arabasının taşıyıcısı için UPN profilleri yetmiyor");
  const g = w.drum + w.motor + cw, off = (g * 9.81 * y1) / (F + g * 9.81); return { at, ya, yb, y1, s, sg: M / s.W, cw, side, arm, foot: footOf(D), share: 0.5 + Math.abs(off) / base, mass: roundUp(g + 100, 10) };
}
// Sheaves at the head of a boom or a tackle: guide ones first, then those of the reeving, one pitch apart
export function headOf({ B, S, q, guides = 1, v = 6, F }) {
  const R = B.R, P = B.P, h0 = R.h[0]?.x ?? P / 2, xs = [...Array.from({ length: guides }, (_, i) => h0 - P / 2 - (guides - 1 - i) * P), ...R.u.map((u) => u.x)];
  if (!xs.length) return { none: 1, R, S, d: B.d, Dm: B.Dm, Ro: B.Dm / 2 + B.d, t: 12, xs, sock: B.sock };
  const s = sheaves({ d: B.d, Dm: B.Dm, q: q || 2 * S, n: (v * B.falls * 1000) / (PI * B.Dm), places: (_, wide) => ({ xs, faces: [Math.min(...xs) - wide / 2 - 4, Math.max(...xs) + wide / 2 + 4] }) });
  if (xs.length > 1) fits(s, P);
  return { ...s, P, R, S, guides, a: 1, sock: B.sock, t: Math.max(12, s.lock.M, roundUp(F / (2 * s.pin * 80), 2)) };
}
// Two channels that carry a drum, and in their middle the fixed sheaves, on a structure that is already there
export function skidOf({ block: B, drum: D, F = 0, S, ss }) {
  const at = drumAt(D, B ? B.R : { h: [{ x: (D.L - 3 * D.p) / 2 - 28 }], u: [] }), foot = footOf(D), L = roundUp(at.xA - at.xB + 2 * (Math.max(D.A.h, D.B.h) / 2 + 80), 10), pull = B ? 0 : D.S, half = roundUp(0.35 * D.Df, 5);
  for (const s of sizesOf("UPN").map(upn).filter((q) => q.h >= 120)) {
    const f = B ? frameOf(B, s.b, s.h) : { yf: half, yr: -half }, front = B ? Math.max(0.5, -f.yr / (f.yf - f.yr)) : 0.5, M = (((F - S * D.a) * L) / 4) * front + S * 60 + (pull * (at.xA - at.xB)) / 8; if (M / s.W > ss) continue;
    // a rope that pulls sideways tips the frame over its edge: four anchors on each side
    const tip = (pull * (foot + s.h)) / (f.yf - f.yr) / 2, M0 = [[16, 157], [20, 245], [24, 353], [30, 561]].find(([, A]) => tip / A <= 100 && pull / 4 / A <= 60) || [30, 561];
    return { at, ...f, foot: B ? Math.max(foot, over(D, B, s.h)) : foot, L, s, sg: M / s.W, mid: (at.xA + at.xB) / 2, anchor: M0[0], sa: tip / M0[1], pull };
  }
  throw new Error("Tambur şasisi için UPN profilleri yetmiyor");
}
