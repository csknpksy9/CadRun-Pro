// What flows through a part: rho (kg/m³) and mu (mPa·s, dynamic viscosity) at the temperature in the name.
// Water and air: common table values (20 °C and 60 °C). Hydraulic oil: ISO VG class at 40 °C (mm²/s) times a usual density of 870. Compressed air: 6 bar above the surroundings, ideal gas.
export const FLUIDS = {
  water: { label: "Su, 20 °C", rho: 998, mu: 1.002 },
  hot: { label: "Su, 60 °C", rho: 983, mu: 0.467 },
  vg32: { label: "Hidrolik yağ VG 32, 40 °C", rho: 870, mu: 27.8 },
  vg46: { label: "Hidrolik yağ VG 46, 40 °C", rho: 870, mu: 40 },
  air: { label: "Hava, 20 °C", rho: 1.204, mu: 0.0182 },
  air6: { label: "Basınçlı hava, 6 bar, 20 °C", rho: 8.33, mu: 0.0182 },
};
export const FLUID = [["rho", "Yoğunluk (kg/m³)"], ["mu", "Dinamik viskozite (mPa·s)"]];
export const fluidOf = (o) => FLUIDS[o.fluid || "water"] || { label: "Kendi değerlerim", ...FLUIDS.water, ...Object.fromEntries(FLUID.filter(([k]) => o[k] != null).map(([k]) => [k, o[k]])) };
// A pressure in the unit in which it is easy to read: [number, unit]
export const pressure = (pa) => (Math.abs(pa) >= 1000 ? [pa / 1e5, "bar"] : [pa, "Pa"]);
