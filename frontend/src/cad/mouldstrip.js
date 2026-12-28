// The stripper plate of an injection mould: a plate between the halves that pushes the part off its core by the whole rim.
// mould.js calculates the rest of the mould, mouldstripmodel.js builds the parts, backend/molds.py cuts the core and the ring round it.
import { need } from "./machfields";

const tan5 = Math.tan((5 * Math.PI) / 180);
// off, taper as in backend/molds.py; web: what the plate keeps below the ring, holding its screws; sag: how far the plate may bend
export const STRIP = { off: 0.2, wall: 0.8, web: 12, screw: 6, sag: 0.05, least: 26 };
export const STUD = { 10: 6, 12: 8, 14: 8, 16: 10, 20: 12 }; // thread at the end of a push rod

// F: force on the plate, one: on one part, rim: { len, n, apart } from the model, span: between the push rods, L: length of the plate
export function strips({ F, one, rim, k, s, span, L, rp, plates }) {
  const bend = (T) => (5 * F * span ** 3) / (384 * 210000 * ((L * T ** 3) / 12) * 0.5); // the nests halve its stiffness
  const T = plates.find((t) => t >= STRIP.least && bend(t) <= STRIP.sag);
  need(T, "Sıyırma kuvveti bu kalıp seti için çok büyük; göz sayısını azaltın");
  const room = 2 * (STRIP.off + T * tan5) + 4;
  need(
    rim.n < 2 || rim.apart * k >= room,
    `Erkekler arasında ${Math.round(room)} mm'den az yer var (iç kaburga kenara kadar iniyor); sıyırıcı plaka oraya sığmaz, itici pim seçin`,
  );
  return { T, sag: bend(T), sigma: one / (rim.len * k * (s - STRIP.off)), stud: STUD[rp] || 8 };
}
