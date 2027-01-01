// Plastics for the filling of a mould. Viscosity after Cross and WLF: n, tau (Pa), D1 (Pa s), D2 (K), D3 (K/MPa), A1, A2 (K); Tn: no flow below (°C);
// k (W/mK), cp (J/kgK) and rho (g/cm³) of the melt; melt and wall: usual temperatures of melt and mould, eject: of the middle of the wall when the part comes out, as in the mould design (°C).
// Source of the viscosities: ABS cronfa.swansea.ac.uk 27002; PP core.ac.uk 53751307; PP with talc PMC13805235; PS scholars.lib.ntu.edu.tw 64100;
// PMMA eprints.whiterose.ac.uk 220393; PBT PMC6523385; PA66 GF43 from the manual of a filling program.
// Tn where not published, D3 of most, the heat values of PMMA and PP with talc, melt and mould temperatures: common values.
// Ts, al, be: the temperature at which it is solid (°C), thermal expansion (1e-5/K) and growth as pressure is let go (1e-5/MPa) of the free shrinkage law.
// Source: Jansen, Van Dijk, Husselman, Polym. Eng. Sci. 38 (1998) 838, table 1 (the power of ten of be is hard to read there; 1e-5 is the one that fits (1 - 2 nu) / E and the measured spread of 0.4 to 0.9 %). Only for plastics where that work found agreement with its moulded plates; 0: not known, shrinkage and warpage are left out.
export const MELTS = {
  abs: { label: "ABS", n: 0.23, tau: 99253, D1: 1.37e11, D2: 379.15, D3: 0, A1: 24.81, A2: 51.6, Tn: 130, k: 0.15, cp: 1697, rho: 0.935, melt: 240, wall: 60, eject: 89, Ts: 102, al: 8.4, be: 9 },
  pp: { label: "PP", n: 0.34, tau: 9915, D1: 3.86e10, D2: 263.15, D3: 0.347, A1: 19.62, A2: 61.55, Tn: 130, k: 0.16, cp: 2900, rho: 0.75, melt: 220, wall: 40, eject: 80 },
  pptalc: { label: "PP, %40 talklı", n: 0.3189, tau: 5574.59, D1: 1.10973e17, D2: 263.15, D3: 0, A1: 34.061, A2: 51.6, Tn: 135, k: 0.25, cp: 2200, rho: 1.03, melt: 230, wall: 40, eject: 85 },
  ps: { label: "PS", n: 0.3154, tau: 82999, D1: 2.119e11, D2: 373.15, D3: 0, A1: 26.8, A2: 51.6, Tn: 125, k: 0.173, cp: 2545.5, rho: 0.9686, melt: 220, wall: 40, eject: 80, Ts: 100, al: 7.7, be: 9.1 },
  pmma: { label: "PMMA", n: 0.2036, tau: 119000, D1: 5.21e18, D2: 377.15, D3: 0.198, A1: 48.14, A2: 51.6, Tn: 135, k: 0.19, cp: 2300, rho: 1.08, melt: 245, wall: 65, eject: 90 },
  pbt: { label: "PBT", n: 0.2139, tau: 353100, D1: 5.32e23, D2: 323, D3: 0, A1: 59.833, A2: 51.6, Tn: 200, k: 0.24, cp: 2110, rho: 1.016, melt: 255, wall: 70, eject: 135 },
  pa66gf: { label: "PA66, %43 cam elyaflı", n: 0.33358, tau: 226362, D1: 4.80707e19, D2: 323.15, D3: 0, A1: 47.535, A2: 51.6, Tn: 218, k: 0.33, cp: 1908, rho: 1.3053, melt: 290, wall: 85, eject: 150 },
};
// Names of the values, as the user enters them
export const MELT = [["n", "Akma üssü n"], ["tau", "Geçiş gerilmesi τ* (Pa)"], ["D1", "D1 (Pa·s)"], ["D2", "D2 (K)"], ["D3", "D3 (K/MPa)"], ["A1", "A1"], ["A2", "A2 (K)"], ["Tn", "Akmaz olduğu sıcaklık (°C)"], ["k", "Isı iletkenliği (W/mK)"], ["cp", "Özgül ısı (J/kgK)"], ["rho", "Erime yoğunluğu (g/cm³)"], ["Ts", "Katılaştığı sıcaklık (°C)"], ["al", "Isıl genleşme (10⁻⁵/K, 0: çekme hesaplanmaz)"], ["be", "Basınçla sıkışma (10⁻⁵/MPa)"]];
const NONE = { Ts: 0, al: 0, be: 0 };
export const meltOf = (o) => (MELTS[o.plastic || "abs"] ? { ...NONE, ...MELTS[o.plastic || "abs"] } : { label: "Kendi değerlerim", ...MELTS.abs, ...Object.fromEntries(MELT.filter(([k]) => o[k] != null).map(([k]) => [k, o[k]])) });
