// What machining costs when a part has a CAM plan: the time of every operation, tool changes, loading and worn tools.
// Pure functions; the times come from the tool paths (camRes), the rates from costing.js, prices of tools from doc.cost.tools = { id: { price, life } }.
import { CUT, autoValues, cutOf, machineOf, machining, opName, ready } from "./cam";
import { TOOL_KINDS, widest } from "./camtools";

const PI = Math.PI, FREE = { smax: 1e9, fmax: 1e9, tmax: 1e9 };
const INDEXED = ["face", "hfeed", "idrill"]; // cutters that take inserts, one for each tooth
const EDGE = { cer: 6, cbn: 25, pcd: 30 }; // one edge of an insert, EUR; carbide 3

// A usual price (EUR, a rough start) and the minutes of cutting that a tool lasts at the speed of the table
export function wearOf(t) {
  const D = TOOL_KINDS[t.k] || {}, d = t.k === "form" ? 2 * widest(t) : +t.d || 10, hss = t.mat === "hss", edge = EDGE[t.mat] || 3;
  if (D.turn) return { price: edge, life: 15, per: "ağız" };
  if (INDEXED.includes(t.k)) return { price: edge * (+t.z || (t.k === "idrill" ? 2 : 4)), life: 30, per: "uç takımı" };
  if (t.k === "bore") return { price: edge, life: 30, per: "ağız" };
  const price = D.g === "hole" ? (["tap", "ftap"].includes(t.k) ? 10 + 0.15 * d * d : t.k === "ream" ? 15 + 0.25 * d * d : hss ? 2 + 0.06 * d * d : 15 + 0.4 * d * d) : t.k === "tmill" ? 40 + 0.3 * d * d : t.k === "form" ? 80 : (10 + 0.2 * d * d) * (hss ? 0.4 : D.g === "form" ? 1.5 : 1);
  return { price: Math.round(price * (EDGE[t.mat] ? 3 : 1)), life: D.g === "hole" ? 30 : 60, per: "takım" };
}
export const toolCost = (cost, t) => ({ ...wearOf(t), ...cost?.tools?.[t.id] });

// How much longer or shorter a tool lasts at the speed that is used, after Taylor: v·Tⁿ stays the same. Slower than usual helps up to twice.
export function lifeAt(op, tool, cam) {
  const { s, vc, ...bare } = op, now = ready(op, cam), usual = autoValues(bare, tool, { ...cam, mach: FREE });
  const v = now.vc && usual.vc ? now.vc / usual.vc : now.s && usual.s ? now.s / usual.s : 1, n = tool.mat === "hss" ? 0.125 : ["cer", "cbn", "pcd"].includes(tool.mat) ? 0.4 : 0.25;
  return Math.min(2, Math.max(0.02, v ** (-1 / n)));
}

// The rate of the machine that a clamping runs on, as a key of RATES
export const rateKey = (cam, setup) => { const k = cam.mach?.kind; return { m4: "m4", m5: "m5", tc: "live", ty: "live", mt: "mt" }[k] || (setup.kind === "turn" ? "turn" : "mill"); };
// The class of cutting values that fits a material
export const cutClass = (m) => (CUT[m] ? m : /^Alüminyum/.test(m) ? "Alüminyum" : /^Ti-/.test(m) ? "Titanyum" : cutOf(m) === CUT.Plastik ? "Plastik" : "Çelik");

const box = (b) => [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
// The volume that one part takes from the stock, mm³. With parting off the rest in the chuck is the next part.
export function stockVolume(cam, s, r, facts) {
  const st = s.stock || {}, b = r?.box;
  if (st.k === "body") return facts.find((q) => q.ids.includes(st.body))?.V ?? null;
  if (!b) return null;
  const [x, y, z] = box(b), hole = s.kind === "turn" ? +st.hole || 0 : 0, off = s.ops.find((o) => o.k === "partoff" && !o.off);
  const long = off && r.part ? b[5] - r.part[2] + (+cam.tools.find((t) => t.id === off.tool)?.w || 3) : z;
  return s.kind === "turn" || st.k === "cyl" ? (PI / 4) * (x * x - hole * hole) * Math.min(long, z) : x * y * z;
}

// One clamping of the plan: { setup, key, ops: [{ name, tool, time, feed, change, wear }], load, V, bad }, all for one run of its program
export function clamping(cam, main, RES, cost, q) {
  const open = machining(cam, main.id).flatMap(({ s, ops }) => ops.filter(([o]) => !o.off).map(([o]) => ({ s, o }))), bad = [], ops = [];
  const M = machineOf(cam), turret = main.kind === "turn" && !M.b, change = (turret ? q.changeTurn : q.change) / 60;
  for (const { s, o } of open) {
    const r = RES[s.id]?.ops?.[o.id], tool = cam.tools.find((t) => t.id === o.tool), name = opName(o);
    if (!(r?.time > 0) || !tool) { bad.push(`${s.name}, ${name}`); continue; }
    const w = toolCost(cost, tool), life = w.life * (cost?.tools?.[tool.id]?.life ? 1 : lifeAt(o, tool, cam)), feed = r.feed ?? r.time;
    ops.push({ id: o.id, name, on: s.name, tool, time: r.time, feed, life, change: 0, wear: life > 0 ? (feed / life) * w.price : 0 });
  }
  // the next part starts with the tool that the last one ended with, so with one tool there is nothing to change
  ops.forEach((p, i) => { if (p.tool.id !== ops[(i || ops.length) - 1].tool.id) p.change = change; });
  return { setup: main, key: rateKey(cam, main), ops, bad, load: (open.some(({ o }) => o.k === "partoff") ? q.feedBar : q.load * 60) / 60 };
}

// What the plan says about every row of facts: Map(src → { ops, load, setups, stock mm³, … }), each for one piece, and warnings.
// weight(r): how much of a clamping that holds several different parts goes to a row
export function planned(doc, RES, facts, q, weight = (r) => r.V) {
  const cam = doc.cam, out = new Map(), warn = [], raw = new Set();
  if (!cam?.setups?.length || !RES) return { rows: out, warn, raw };
  for (const s of cam.setups) if (!s.on && s.stock?.k === "body" && s.stock.body) raw.add(s.stock.body);
  const held = new Map(); // row → the ids of it that were in some clamping
  for (const s of cam.setups.filter((x) => !x.on)) {
    const c = clamping(cam, s, RES, doc.cost, q);
    c.bad.forEach((b) => warn.push(`${b}: takım yolu hesaplanamadı, süresi maliyete girmedi`));
    if (!c.ops.length) continue;
    const L = facts.map((r) => [r, r.ids.filter((id) => (s.bodies?.length ? s.bodies.includes(id) : true) && !raw.has(id))]).filter(([, ids]) => ids.length);
    const W = L.reduce((t, [r, ids]) => t + weight(r) * ids.length, 0), VV = L.reduce((t, [r, ids]) => t + r.V * ids.length, 0), V = stockVolume(cam, s, RES[s.id], facts);
    for (const [r, ids] of L) {
      const w = W > 0 ? (weight(r) * ids.length) / W : 1 / L.length, me = out.get(r) || { runs: [], first: [] };
      me.runs.push({ ...c, share: w }); // a clamping that is the first for one of these bodies brings its stock
      const had = held.get(r) || new Set(), fresh = ids.filter((id) => !had.has(id));
      if (fresh.length && V != null) me.first.push({ V: (V * r.V) / VV, n: fresh.length });
      fresh.forEach((id) => had.add(id)); held.set(r, had); out.set(r, me);
    }
  }
  const rows = new Map();
  for (const [r, me] of out) {
    const n = held.get(r).size, got = me.first.reduce((t, x) => t + x.n, 0);
    const runs = me.runs.map((c) => { const k = c.share / n; return { ...c, k, load: c.load * k, ops: c.ops.map((p) => ({ ...p, time: p.time * k, feed: p.feed * k, change: p.change * k, wear: p.wear * k })) }; });
    rows.set(r, { runs, V: got === n ? me.first.reduce((t, x) => t + x.V * x.n, 0) / n : null });
  }
  return { rows, warn, raw };
}

// One piece after its plan, in the form that piece() of costing.js gives. slow: how much longer another material takes
export function planPiece(r, p, rho, q, slow = 1) {
  const kg = (mm3) => (mm3 * rho) / 1e6, ops = [], z = { min: 0, setup: 0, work: 0, prep: 0, wear: 0, load: 0, loadMoney: 0, change: 0 };
  for (const c of p.runs) {
    const rate = q[c.key] / 60;
    for (const o of c.ops) {
      const time = (o.time - o.feed) + o.feed * slow, wear = o.wear * slow, money = (time + o.change) * rate;
      ops.push({ ...o, time, wear, money, cost: money + wear, rate: q[c.key], clamp: c.setup.name });
      z.min += time + o.change; z.change += o.change; z.work += money; z.wear += wear;
    }
    z.min += c.load; z.load += c.load; z.work += c.load * rate; z.loadMoney += c.load * rate;
    z.setup += q.setup * c.share; z.prep += (q.setup * c.share * q[c.key]) / 60; // once for the batch, however many are made
  }
  return { ...z, mass: kg(r.V), stock: p.V == null ? null : kg(Math.max(p.V, r.V)), ops, keys: [...new Set(p.runs.map((c) => c.key))] };
}
