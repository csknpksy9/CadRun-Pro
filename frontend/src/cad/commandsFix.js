// Holding of parts: further clampings for what one can not reach, the way a clamping is held, and the fixture that is made for it.
import axios from "axios";
import { register as add, run } from "./engine";
import { getState, log, setState } from "./store";
import { API } from "./io";
import { word } from "@/i18n";
import { camOf, dropSetup, fitsMachine, mapSetup, newSetup, OPS, otherMaterial } from "./cam";
import { here, makePlan, selCam, sent, setCam, setupHere, setupNow, settled, shapes, why } from "./commandsCam";
import { chain, followers, groupsOf, turnText } from "./camleft";
import { GRIPS, f2, hardest, holdName, holding, isJaw, pickOf } from "./fixture";
import { listOf, openCalc } from "./commandsMach";
import { partName } from "./partname";

const register = (name, fn, o) => add(name, (api) => { if (getState().ribbon !== "cam" || getState().mode !== "3d") setState({ mode: "3d", ribbon: "cam" }); return fn(api); }, o);
const doc = () => getState().doc, cam = () => camOf(doc()), post = async (what, body) => (await axios.post(`${API}/cam/${what}`, { features: shapes(), mach: cam().mach, ...body })).data;
const steel = (c) => !/alüminyum|pirinç|bakır|titanyum|ti-|plastik|paslanmaz/i.test(c.mat || ""); // what a magnet holds
const mainOf = (id) => { const L = cam().setups, s = L.find((q) => q.id === id); return L.find((q) => q.id === s?.on) || s; };
const legsOf = (id) => cam().setups.filter((q) => q.id === id || q.on === id);
// The force of a clamping: of its own operations, or of the ones before when it has none yet
export const forceOf = (id) => { const own = hardest(legsOf(id), cam()); return own.F ? own : hardest(cam().setups, cam()); };
export const checkOf = (h, F, H) => holding({ ...h, H }, F || 1, {});
const kept = ({ k, a, h, d, c, C, at, o, raw, area, w, grip, dc }) => Object.fromEntries(Object.entries({ k, a, h, d, c, C, at, o, raw, area, w, grip, dc }).filter(([, v]) => v !== undefined));
// The setup is turned so that the jaws of a vise close along Y, its solid jaw along X
const turnedBy = (h) => { if (!isJaw(h.k)) return undefined; const r = ((((h.a || 0) - 90) % 180) + 180) % 180; return +(r > 90 ? r - 180 : r).toFixed(3) || undefined; };

register("CAMSECOND", async () => {
  const s = setupHere();
  if (!s) return;
  try {
    if (!chain(cam(), s.id).some((q) => q.ops.length)) await makePlan(mainOf(s.id).id);
    log("Bağlamalarda işlenemeyen yüzeyler aranıyor...");
    const { last, ...r } = await leftover(s.id);
    if (!r.left.length) return log("Bu bağlamalarla parçanın bütün yüzeylerine ulaşılıyor; başka bağlama gerekmiyor", "result");
    log(`${r.left.length} yüzeye bu bağlamalarla ulaşılamıyor`, "result");
    if (!r.ways.length) return log(r.hidden ? "Kalan yüzeylere hiçbir yönden düz takımla ulaşılamıyor; tel erozyon, dalma erozyon ya da alttan kesen takım gerekir" : "Kalan yüzeyler için uygun bir bağlama yönü bulunamadı", "warn");
    setState({ dialog: "camsecond", camSecond: { ...r, from: last.id } });
  } catch (e) { log(`İkinci bağlama aranamadı: ${why(e)}`, "err"); }
}, { alias: ["IKINCIBAGLAMA", "SONRAKIBAGLAMA"], mode: "3d" });

// What all the clampings of a part leave, and the ways to go on
async function leftover(id) {
  const c = cam(), me = chain(c, id)[0], all = c.setups.filter((q) => !q.on && (q.bodies || []).join() === (me.bodies || []).join() && fitsMachine(c, q));
  return { ...(await post("remain", { groups: groupsOf(c, all, sent), steel: steel(c) })), last: all[all.length - 1] };
}
const MOST = 4; // clampings of a part that a plan makes by itself
// After the plan of a clamping: the ones after it are planned again, and where the part is still not finished, the next one is added and
// planned too. Each step begins with a stop of the program, as the part is turned over by hand.
export async function further(sid) {
  const s = cam().setups.find((q) => q.id === sid), at = here(), same = () => { if (at !== here()) throw new Error("Plan hesaplanırken başka bir sekmeye geçildi, bu yüzden durdu. O sekmeye dönüp İşlem Planı'nı yeniden çalıştırın; kaldığı yerden sürer"); };
  if (!s || s.on || s.sub || cam().single || !s.ops.length) return;
  for (const q of followers(cam(), sid)) { await makePlan(q.id); same(); }
  const faces = (q) => `${JSON.stringify(q.dir?.f ? [q.dir.f, q.dir.i || 0] : q.dir || { std: "XY" })}|${q.flip ? 1 : 0}`; // which side of the part looks up
  let left = Infinity, added = null;
  for (;;) {
    const r = await leftover(sid);
    same();
    const n = r.left.length, L = chain(cam(), r.last.id), seen = new Set(L.map(faces)), fresh = r.ways.filter((q) => !seen.has(faces(q.setup))), w = fresh.find((q) => q.need > 0 && pickOf(q.holds, 1) >= 0);
    if (added && n >= left) { setCam((c) => dropSetup(c, added.id)); log(`${n} yüzey ${added.name} ile de işlenemiyor; ${added.name} kaldırıldı`, "warn"); break; }
    if (!n) { log(r.last.from ? `Parça ${chain(cam(), r.last.id).length} bağlamada bitiyor; her bağlama arasında program durur` : "Parça tek bağlamada bitiyor", "result"); break; }
    if (!w || L.length >= MOST) {
      log(r.same.length ? `${n} yüzey için işlem oluşmadı; ${r.same.length} tanesine bu bağlamalarda yandan ya da eğik bir yönden ulaşılabilir: Frezeleme Yönü ya da Eğik Düzlem ekleyin` : r.hidden >= n ? `${n} yüzeye hiçbir yönden düz takımla ulaşılamıyor; tel erozyon, dalma erozyon ya da alttan kesen takım gerekir` : fresh.length && !fresh.some((q) => pickOf(q.holds, 1) >= 0) ? `${n} yüzey işlenmedi: parçayı ikinci bağlamada tutacak yer kalmıyor. Parçada bir tutma payı bırakın` : `${n} yüzey bu bağlamalarla bitmiyor; İkinci Bağlama komutuyla kalan yönlere bakın`, "warn");
      break;
    }
    left = n; added = null;
    const h = w.holds[pickOf(w.holds, forceOf(r.last.id).F)], next = await clampOn(w, h, r.last.id);
    same();
    if (!legsOf(next.id).some((q) => q.ops.length)) { setCam((c) => dropSetup(c, next.id)); log(`${n} yüzeye bu bağlamalarla ulaşılamıyor; ${next.name} için takım yolu bulunamadı, eklenmedi`, "warn"); break; }
    added = next;
    log(`DİKKAT: parça tek bağlamada bitmiyor (${n} yüzey kalıyor). ${next.name} eklendi: ${holdName(h)}, ${w.flip ? "parça ters çevrilir" : "parça yan yatırılır"}. ${turnText(cam(), next)}`, "warn");
    if (h.special) log(`${next.name} parçaya özel aparat ister; Bağlama Kalıbı komutu onu çizer`, "result");
  }
  selCam(sid);
}
async function clampOn(way, h, from) {
  const { kind, stock, ...rest } = way.setup, rot = turnedBy(h), s = { ...newSetup(cam(), kind), ...rest, stock, ...(rot ? { rot } : {}), ...(way.walls ? { walls: 1 } : {}), from, hold: kept(h) };
  setCam((c) => ({ ...c, setups: [...c.setups, s] }));
  selCam(s.id);
  await makePlan(s.id);
  return s;
}

// Adds the clamping that was chosen in the dialog, with its operations; build: also opens the fixture that is made for the part
export async function addSecond(way, h, build) {
  const q = getState().camSecond;
  setState({ dialog: null });
  try {
    const s = await clampOn(way, h, q.from);
    log(`${s.name} eklendi: ${h.name}${way.flip ? ", parça ters çevrilir" : ", parça yan yatırılır"}. ${turnText(cam(), s)}`, "warn");
    await settled();
    const bad = clashes(s.id);
    const blind = unseen(s.id);
    if (blind) log(`${blind} işlemde takımın bağlamaya çarpması denetlenmez (5 eksen, döner eksen, tornada canlı takım); simülasyonda gözle bakın`, "warn");
    if (bad || !blind) log(bad ? `${s.name}: ${bad} işlemde takım bağlamaya çarpıyor. Bağlama Şekli ile yüksekliği azaltın ya da başka bağlama seçin` : `${s.name}: takım yolları bağlamaya değmiyor`, bad ? "err" : "result");
    if (build) await openFixture(s.id);
  } catch (e) { log(`Bağlama eklenemedi: ${why(e)}`, "err"); }
}
// Leaning and turning tools are not compared with what holds the part (struck() in backend/cam/job.py)
const unseen = (id) => { const L = legsOf(id), turn = L[0]?.kind === "turn"; return L.flatMap((s) => s.ops).filter((o) => !o.off && (["five", "rotary", "rline"].includes(o.k) || (turn && !OPS[o.k]?.turn))).length; };
export const clashes = (id) => { const R = getState().camRes; return legsOf(id).flatMap((s) => Object.values(R[s.id]?.ops || {})).filter((o) => o.clash).length; };

register("CAMHOLD", async () => {
  const now = setupHere(), s = now && mainOf(now.id);
  if (!s) return;
  try {
    const c = cam(), { ops, hold, ...setup } = sent(s, c), before = chain(c, s.id, true);
    let faces;
    if (before.length) faces = (await post("remain", { groups: groupsOf(c, before, sent), options: false })).left.map((q) => q.ref);
    const { holds } = await post("holds", { setup, faces, steel: steel(c) });
    setState({ dialog: "camhold", camHold: { id: s.id, holds, first: !faces } });
  } catch (e) { log(`Bağlama şekilleri bulunamadı: ${why(e)}`, "err"); }
}, { alias: ["BAGLAMASEKLI"], mode: "3d" });
export function setHold(id, h) {
  setCam((c) => mapSetup(c, id, (s) => { const rot = h && !h.raw ? turnedBy(h) : undefined; return { ...s, hold: h ? kept(h) : undefined, ...(rot !== undefined ? { rot } : {}), ...(h?.low ? { stock: { ...s.stock, low: h.low } } : {}) }; }));
  setState({ dialog: null });
  if (h?.low) log(`Çubuk parçanın arkasında ${f2(h.low)} mm sayıldı; ayak ya da pens parçayı değil bu payı tutar`, "result");
}
// A raw stock with something below the part to hold it by
export const leaveBelow = (id, low = 8) => { setCam((c) => mapSetup(c, id, (s) => ({ ...s, stock: { ...s.stock, low } }))); setState({ dialog: null }); log(`Hamın altında ${low} mm pay bırakıldı; bu pay ikinci bağlamada alınır`, "result"); run("CAMHOLD"); };

export async function openFixture(id) {
  const s = mainOf(id || setupNow()?.id);
  if (!s?.hold || !["soft", "nest", "chuck", "pie"].includes(s.hold.k)) return log("Bu bağlama standart parçalarla yapılır. Parçaya özel aparat için Bağlama Şekli'nden biçimli çene ya da yuvalı plaka seçin", "warn");
  try {
    const c = cam(), { ops, ...setup } = sent(s, c), part = await post("fixture", { setup }), F = Math.max(1, Math.round(forceOf(s.id).F)), name = `${word("Bağlama kalıbı")}, ${partName(doc()) || doc().name || "Parça"} ${s.name}`;
    const own = otherMaterial(doc(), getState().bodies, s)?.name || c.mat, old = listOf().find((e) => e.kind === "fixture" && e.name === name);
    openCalc("fixture", old?.id || null, { name, v: { part: { ...part, name: partName(doc()) || doc().name || "Parça" }, F, mat: own, have: (GRIPS[s.hold.k] || 30000) / 1000 } });
  } catch (e) { log(`Bağlama aparatı hazırlanamadı: ${why(e)}`, "err"); }
}
register("CAMFIXTURE", async () => {
  const s = setupHere();
  if (s) await openFixture(s.id);
}, { alias: ["BAGLAMAKALIBI", "FIXTURE"], mode: "3d" });

