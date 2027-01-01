// Metals for the filling of a casting mould. Tl, Ts: freezing begins and ends (°C); L: latent heat (kJ/kg); cl, cs: specific heat, liquid and solid (J/kgK);
// kl, ks: conductivity (W/mK); rho: density of the liquid (g/cm³); beta: shrinkage while freezing (%); pour: usual pouring temperature (°C), shot: in die casting.
// Source of most heat values: thermophysical properties table of NIST (materialsdata.nist.gov 11115/166). Die casting alloys: values as commonly printed
// by makers. Shrinkage, pouring temperatures and what the table leaves out: common values.
// Filling time of die casting: [wall up to mm, share of solid allowed %], as in the die calculation (cast.js)
const MG = [[0.8, 5], [1.25, 10], [2, 15], [3, 25], [99, 35]], ZN = [[0.8, 10], [1.25, 15], [2, 22], [3, 28], [99, 35]];
export const ALLOYS = {
  alsi7mg: { label: "AlSi7Mg (A356)", Tl: 614, Ts: 567, L: 425, cl: 1160, cs: 963, kl: 66, ks: 159, rho: 2.4, beta: 5, pour: 710 },
  alsi6cu4: { label: "AlSi6Cu4 (A319)", Tl: 605, Ts: 516, L: 393, cl: 1170, cs: 963, kl: 70, ks: 110, rho: 2.49, beta: 4.5, pour: 710 },
  alsi9cu3: { label: "AlSi9Cu3 (EN AC-46000)", Tl: 593, Ts: 538, L: 389, cl: 1100, cs: 963, kl: 70, ks: 96, rho: 2.48, beta: 4.5, pour: 700, shot: 660 },
  alsi12: { label: "AlSi12 (EN AC-44300)", Tl: 582, Ts: 574, L: 389, cl: 1100, cs: 963, kl: 70, ks: 121, rho: 2.45, beta: 4, pour: 700, shot: 660 },
  al: { label: "Saf alüminyum", Tl: 660, Ts: 657, L: 397, cl: 1080, cs: 1000, kl: 91, ks: 211, rho: 2.37, beta: 6.5, pour: 720 },
  az91: { label: "Magnezyum AZ91", Tl: 596, Ts: 469, L: 373, cl: 1428, cs: 1100, kl: 60, ks: 72, rho: 1.63, beta: 4.2, pour: 700, shot: 640, die: { K: 0.0252, Z: 3.7, S: MG } },
  zamak: { label: "Zamak 3", Tl: 387, Ts: 381, L: 110, cl: 500, cs: 419, kl: 60, ks: 105, rho: 6.2, beta: 3.5, pour: 430, shot: 415, die: { K: 0.0312, Z: 2.5, S: ZN } },
  bronze: { label: "Alüminyum bronzu", Tl: 1077, Ts: 1040, L: 240, cl: 582, cs: 480, kl: 27, ks: 42, rho: 6.43, beta: 4, pour: 1180 },
  brass: { label: "Pirinç (CuZn40)", Tl: 905, Ts: 900, L: 160, cl: 489, cs: 420, kl: 80, ks: 120, rho: 7.5, beta: 4.5, pour: 1000 },
  grey: { label: "Kır dökme demir", Tl: 1190, Ts: 1080, L: 240, cl: 950, cs: 690, kl: 28, ks: 29, rho: 6.96, beta: 1, pour: 1320 },
  nodular: { label: "Sfero dökme demir", Tl: 1178, Ts: 1140, L: 220, cl: 830, cs: 690, kl: 29, ks: 31, rho: 6.62, beta: 2, pour: 1380 },
  steel: { label: "Çelik döküm", Tl: 1520, Ts: 1420, L: 251, cl: 856, cs: 690, kl: 30, ks: 33, rho: 7, beta: 3, pour: 1580 },
};
export const ALLOY = [["Tl", "Katılaşmanın başladığı sıcaklık (°C)"], ["Ts", "Katılaşmanın bittiği sıcaklık (°C)"], ["L", "Gizli ısı (kJ/kg)"], ["cl", "Sıvının özgül ısısı (J/kgK)"], ["cs", "Katının özgül ısısı (J/kgK)"], ["kl", "Sıvının ısı iletkenliği (W/mK)"], ["ks", "Katının ısı iletkenliği (W/mK)"], ["rho", "Sıvının yoğunluğu (g/cm³)"], ["beta", "Katılaşma çekmesi (%)"]];
// wall: temperature of the mould; h: heat that crosses into it (W/m²K); b: how well it takes heat up (W√s/m²K); root: filling time = root·√(mass in kg).
// Common values; the real h depends on coating, pressure and the gap that opens while the part shrinks.
export const WAYS = {
  sand: { label: "Kum kalıp", wall: 25, h: 1000, b: 1060, rule: { root: 2 } },
  chill: { label: "Kokil (metal kalıp, yer çekimiyle)", wall: 250, h: 1500, b: 11900, rule: { root: 1.5 } },
  die: { label: "Basınçlı döküm", wall: 200, h: 10000, b: 11900, rule: { K: 0.0346, Z: 4.8, S: [[1.2, 15], [2, 25], [3, 35], [99, 50]] } },
};
// What holds for a study: the alloy, or the user's own values, with the usual temperatures of the way of casting
export const castOf = (o) => {
  const w = WAYS[o.process || "sand"], a = ALLOYS[o.alloy || "alsi7mg"] || { ...ALLOYS.alsi7mg, label: "Kendi değerlerim", ...Object.fromEntries(ALLOY.filter(([k]) => o[k] != null).map(([k]) => [k, o[k]])) };
  return { ...a, pour: (o.process === "die" && a.shot) || a.pour, wall: w.wall, h: w.h, b: w.b, rule: (o.process === "die" && a.die) || w.rule };
};
