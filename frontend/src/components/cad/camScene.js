// What CAM shows in the 3D view: the axes of the setup, the raw stock, the tool paths, and the simulation of the cutting.
import * as THREE from "three";
import { getState, log, runtime, setState } from "@/cad/store";
import { LIVE, MillStock, TurnStock, arcPoints, between, dents, pieces, profileOf } from "@/cad/camsim";
import { OPS, camOf, opName, ready, workpieces } from "@/cad/cam";
import { told } from "@/cad/camleft";
import { cutting, holding } from "@/cad/camtools";
import { SolidStock, profileDistance, rawOf } from "@/cad/camsolid";
import { ROWS, milledRows, milledSkin, turnedSkin } from "@/cad/camskin";
import { turnTool } from "@/cad/turntool";
import { setupNow } from "@/cad/commandsCam";
import { canvasMap } from "@/cad/overlay3d";
import { tone } from "@/cad/theme";

export const OP_COLORS = ["#4FC3F7", "#81C784", "#FFB74D", "#BA68C8", "#F06292", "#4DB6AC", "#DCE775", "#9575CD", "#FF8A65", "#90A4AE"];
const UP = new THREE.Vector3(0, 0, 1), RAPID = new THREE.Color("#FFD54F"), RAW = new THREE.Color("#8D9BB0"), OK = new THREE.Color("#4CAF7A"), LEFT = new THREE.Color("#4F8FE8"), BAD = new THREE.Color("#FF4D4D");
const line = (P, color, o = {}) => new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(P, 3)), new THREE.LineBasicMaterial({ color, ...o }));

// A leaning ball tool cuts as the upright one with the same middle of the ball
const upright = (q, r) => { const f = (p, d) => p.map((v, i) => v + r * d[i] - (i === 2 ? r : 0)); return q.da ? { ...q, a: f(q.a, q.da), b: f(q.b, q.db) } : q; };
// What a field of heights or a turned outline can not show; with one of these the simulation cuts a solid as well
const WHOLE = ["under", "five", "rotary", "rline", "fgroove"], needs = (q) => WHOLE.includes(q.op.k) || (q.leg.turn && LIVE.includes(q.op.k));

// What the simulation finds, and what it says when it finds nothing: only what it has looked at
export const HITS = { rapid: "hızlı hareket malzemeye giriyor", body: "kalemin gövdesi parçaya çarpıyor", chuck: "kalem aynaya çarpıyor", hold: "takım bağlamaya çarpıyor", gouge: "bitmiş parçanın içine giriyor" };
const clean = (list) => {
  const turned = list.filter((q) => q.leg.turn), blind = turned.filter((q) => q.op.k === "fgroove" || LIVE.includes(q.op.k));
  return `Simülasyon bitti: hızlı hareketlerde çarpma yok${turned.length > blind.length ? ", torna kalemlerinin gövdesi parçaya ve aynaya değmiyor (ayna, ham parçanın arka ucunda sayılır)" : ""}${blind.length ? `. Takım gövdesine bakılmayan işlemler: ${[...new Set(blind.map((q) => opName(q.o)))].join(", ")}` : ""}`;
};
export function camScene(scene) {
  const g = new THREE.Group(), pathG = new THREE.Group(), baseG = new THREE.Group(), simG = new THREE.Group();
  g.add(baseG, pathG, simG); g.matrixAutoUpdate = false; scene.add(g);
  let sim = null, was = {};
  const clear = (q) => { while (q.children.length) { const c = q.children.pop(); c.traverse?.((x) => { x.geometry?.dispose(); x.material?.map?.dispose(); x.material?.dispose?.(); }); } };
  const place = (F) => { g.matrix.set(F.x[0], F.y[0], F.n[0], F.o[0], F.x[1], F.y[1], F.n[1], F.o[1], F.x[2], F.y[2], F.n[2], F.o[2], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; };
  const letter = (t, color, w) => { const c = document.createElement("canvas"); c.width = c.height = 48; const x = c.getContext("2d"); x.font = '700 36px "IBM Plex Sans", sans-serif'; x.fillStyle = color; x.textAlign = "center"; x.fillText(t, 24, 37); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasMap(c), depthTest: false })); m.scale.set(w, w, 1); m.renderOrder = 9; return m; };

  // From the coordinates of one setup to those of another, as a matrix
  const across = (A, B) => { const F = between(A, B), o = F(0, 0, 0), [x, y, z] = [F(1, 0, 0), F(0, 1, 0), F(0, 0, 1)].map((p) => p.map((v, i) => v - o[i])); return new THREE.Matrix4().set(x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2], 0, 0, 0, 1); };

  // What holds the part, also while it is seen from another direction of the same clamping
  const drawHold = (s, r, setup) => {
    const own = setup.on ? s.camRes[setup.on] : r;
    if (!own?.fix?.length || !own.frame) return;
    const G = new THREE.Group(), jaw = new THREE.MeshStandardMaterial({ color: "#B5743C", metalness: 0.2, roughness: 0.7, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }), strap = new THREE.MeshStandardMaterial({ color: "#D9A93A", metalness: 0.3, roughness: 0.5, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }), far = jaw.clone(), edge = new THREE.LineBasicMaterial({ color: tone("#D9A066"), transparent: true, opacity: 0.55 });
    far.opacity = 0.12; // the chuck or the vise behind: there, but not in the way of the part
    const path = (Path, c) => { const p = new Path(); for (let i = 0; i + 1 < c.length; i += 2) p[i ? "lineTo" : "moveTo"](c[i], c[i + 1]); return p; };
    for (const q of own.fix) {
      const sh = path(THREE.Shape, q.P[0]); sh.holes = q.P.slice(1).map((c) => path(THREE.Path, c));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: q.z1 - q.z0, bevelEnabled: false }), m = new THREE.Mesh(geo, q.up ? strap : ["Torna aynası", "Mengene gövdesi", "Pens başlığı", "Malafa flanşı"].includes(q.name) ? far : jaw), l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge);
      m.position.z = l.position.z = q.z0; m.name = "hold"; m.renderOrder = 5; G.add(m, l);
    }
    if (setup.on) G.applyMatrix4(across(own.frame, r.frame));
    baseG.add(G);
  };
  // main: the leg the simulation began with; its raw stock is shown, also while another direction is milled
  const drawBase = (s, r, setup, main) => {
    clear(baseG);
    if (!r?.box) return;
    const [x0, y0, z0, x1, y1, z1] = r.box, size = Math.max(x1 - x0, y1 - y0, z1 - z0) * 0.22, turn = setup.kind === "turn";
    for (const [d, c, t] of [[[1, 0, 0], tone("#FF5A5A"), "X"], [[0, 1, 0], tone("#5CD67A"), "Y"], [[0, 0, 1], tone("#5AA9FF"), "Z"]]) {
      if (!s.arrows || (turn && t === "Y")) continue;
      const a = new THREE.ArrowHelper(new THREE.Vector3(...d), new THREE.Vector3(), size, c, size * 0.22, size * 0.1);
      a.line.material.depthTest = a.cone.material.depthTest = false; a.line.renderOrder = a.cone.renderOrder = 8;
      const l = letter(t, c, size * 0.28); l.position.set(...d.map((v) => v * size * 1.18));
      baseG.add(a, l);
    }
    if (s.camShow.hold ?? true) drawHold(s, r, setup);
    if (!s.camShow.stock) return;
    const other = main && main.setup.id !== setup.id ? main.r : null, P = [], L = (other || r).outline || [], [za, zb] = other ? [other.box[2], other.box[5]] : [z0, z1];
    for (const q of L) for (let i = 0; i + 3 < q.length; i += 2) for (const z of [za, zb]) P.push(q[i], q[i + 1], z, q[i + 2], q[i + 3], z);
    for (const q of L) for (let k = 0, n = (q.length - 2) / 2, st = Math.max(1, Math.round(n / (n > 12 ? 8 : n))); k < n; k += st) P.push(q[2 * k], q[2 * k + 1], za, q[2 * k], q[2 * k + 1], zb);
    const raw = line(P, tone("#C9A25A"), { transparent: true, opacity: 0.85 });
    if (other) raw.applyMatrix4(across(other.frame, r.frame));
    baseG.add(raw);
    const V = [];
    for (const q of r.avoid || []) for (let i = 0; i + 3 < q.length; i += 2) for (const z of [z0, z1]) V.push(q[i], q[i + 1], z, q[i + 2], q[i + 3], z);
    if (V.length) baseG.add(line(V, tone("#FF5A5A")));
  };
  const drawPaths = (s, r, setup, only) => {
    clear(pathG);
    if (!r?.ops || !s.camShow.paths) return;
    const one = only || (s.camSel?.setup === setup.id && s.camSel.op), turn = setup.kind === "turn", P = [], C = [], fast = new THREE.Color(tone(`#${RAPID.getHexString()}`));
    setup.ops.forEach((o, i) => {
      const q = r.ops[o.id], c = new THREE.Color(tone(OP_COLORS[i % OP_COLORS.length]));
      if (o.off || !q?.moves || (one && one !== o.id)) return;
      let at = null;
      for (const m of q.moves) {
        if (m[0] === "comp") continue;
        const b = m.slice(1, 4), rapid = m[0] === 0, k = rapid ? fast : c;
        if (at && !(rapid && !s.camShow.rapid)) for (const p of m[0] === 2 || m[0] === 3 ? arcPoints(m, at, turn) : [b]) { P.push(...at, ...p); for (let n = 0; n < 2; n++) C.push(k.r, k.g, k.b); at = p; }
        at = b;
      }
    });
    if (!P.length) return;
    const l = line(P, "#ffffff", { vertexColors: true, transparent: true, opacity: one ? 1 : 0.8 });
    l.geometry.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    pathG.add(l);
    if (!one) return;
    const ghost = new THREE.LineSegments(l.geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthTest: false })); // the chosen path also shows faintly through the part
    ghost.renderOrder = 7; pathG.add(ghost);
  };

  // ---------- simulation ----------
  const toolMesh = (t, op, turn) => {
    const steel = new THREE.MeshStandardMaterial({ color: "#E0B040", metalness: 0.4, roughness: 0.4, transparent: true, opacity: 0.85, side: THREE.DoubleSide }), grey = new THREE.MeshStandardMaterial({ color: "#7C8798", metalness: 0.5, roughness: 0.5, transparent: true, opacity: 0.55 }), out = new THREE.Group();
    const T = turn && turnTool(t, op);
    if (T) { // an insert with its screw on its holder; the rake face lies in the plane where the lathe cuts, the rest is under it
      const metal = new THREE.MeshStandardMaterial({ color: "#A9B4C2", metalness: 0.25, roughness: 0.55, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ color: "#2A303A", metalness: 0.5, roughness: 0.5 }), th = T.insert.th;
      Object.assign(steel, { transparent: false, opacity: 1, metalness: 0.2 });
      for (const m of [steel, metal, dark]) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: m === dark ? -12 : m === steel ? -8 : -4 }); // the grid may lie in the same plane
      const slab = (P, y0, y1, mat) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(P.map(([z, r]) => new THREE.Vector2(r, z))), { depth: y0 - y1, bevelEnabled: false }), mat); m.rotation.x = Math.PI / 2; m.position.y = y0; out.add(m); };
      slab(T.insert.P, 0, -th, steel);
      for (const q of T.solids) slab(q.P, q.y0, q.y1, metal);
      for (const { r, R, z0, z1, half } of T.bars) {
        const a = half ? Math.asin(Math.min(0.9, (th * 0.3) / R)) : 0, sh = new THREE.Shape(half ? Array.from({ length: 33 }, (_, i) => { const u = Math.PI + a + ((Math.PI - 2 * a) * i) / 32; return new THREE.Vector2(R * Math.cos(u), R * Math.sin(u)); }) : Array.from({ length: 48 }, (_, i) => new THREE.Vector2(R * Math.cos((i * Math.PI) / 24), R * Math.sin((i * Math.PI) / 24))));
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false }), metal); m.position.set(r, 0, z0); out.add(m);
      }
      if (T.screw) { const { c, r } = T.screw, m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 24), dark); m.position.set(c[1], 0.05, c[0]); out.add(m); }
      return out;
    }
    // the cutting part, then neck, shank and holder
    const q = new THREE.Group(), C = cutting(t), top = C[C.length - 1];
    q.add(new THREE.Mesh(new THREE.LatheGeometry([...C, [0, top[1]]].map((p) => new THREE.Vector2(...p)), 32), steel));
    for (const [i, [r, z0, z1]] of holding(t).entries()) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 28), i === holding(t).length - 1 ? grey : steel); m.position.y = (z0 + z1) / 2; q.add(m); }
    q.rotation.x = Math.PI / 2; out.add(q);
    return out;
  };
  // The whole clamping, in the order of the program: the main setup, what is milled from other directions, cutting off. Each part of
  // it (leg) has its own coordinates and its own kind of stock.
  const begin = (s) => {
    const c = camOf(s.doc), legs = [], list = [];
    let at = 0;
    for (const { s: setup, ops } of told(c, s.camSim.setup)) {
      const r = s.camRes[setup.id], turn = setup.kind === "turn", leg = { r, setup, turn, start: at, n: 0 };
      if (!r?.ops || !r.frame) continue;
      for (const [o, i] of ops) {
        const q = r.ops[o.id], t = c.tools.find((x) => x.id === o.tool), full = ready(o, c);
        if (o.off || !q?.moves || !t) continue;
        const L = pieces(q.moves, full, turn, q.axis), time = L.reduce((a, p) => a + p.t, 0);
        list.push({ o, op: full, t, n: i, L, start: at, time, prof: turn ? null : profileOf(t), leg }); at += time; leg.n++;
      }
      if (leg.n || !legs.length) legs.push(leg);
    }
    if (!list.length) return null;
    const me = { legs, list, total: at, told: false, mesh: null, tool: null, inner: list.some((q) => q.leg.turn && (q.op.inside || ["bore", "borefin", "tdrill"].includes(q.op.k))), needs: list.some(needs) ? "all" : !legs[0].turn && legs.length > 1 ? "later" : "" }; // later: seen from another direction, a part that was milled is more than a field of heights
    me.open = s.camShow.cut ?? me.inner;
    me.reset = () => { Object.assign(me, { k: 0, i: 0, part_: 0, now: 0, bad: [], compared: null, done: false, cur: null, pos: null, move: 0, main: null, cuts: [], solid: null }); enter(me, legs[0]); if (!legs[0].n) enter(me, list[0].leg); };
    me.reset();
    const from = legs.find((q) => q.setup.id === s.camSim.setup && q.n); // a direction that was chosen: from its first operation
    if (from?.start > 0) me.want = from.start + 1e-9;
    return me;
  };
  // Goes on with the next part of the clamping, on what the ones before it have left
  const enter = (me, leg) => {
    const { r, setup } = leg, main = me.legs[0], same = me.leg === leg && me.mesh;
    if (setup.id === main.setup.id) {
      if (!me.main) me.main = leg.turn ? new TurnStock(r, +setup.stock?.hole || 0) : new MillStock(r);
      else if (leg.turn && me.cuts.length) me.main.dents = leg.dents ||= dents(me.main, goneIn(me, me.cuts, r.frame));
      me.stock = me.main; me.stock.dirty = leg.turn ? true : [0, 0, -1, -1];
    } else {
      const S = new MillStock(r);
      if (leg.H) S.H.set(leg.H); else {
        const to = between(r.frame, main.r.frame), L = me.cuts.map((q) => [q.stock, between(r.frame, q.r.frame)]);
        S.seen({ c: me.main.c, dz: me.main.dz, solid: ([x, y, z]) => me.main.solid(to(x, y, z)) && !L.some(([T, on]) => T.gone(on(x, y, z))) }, (...q) => q);
        leg.H = S.H.slice(); // the same again after going back
      }
      me.stock = S; me.cuts.push({ stock: S, r });
    }
    Object.assign(me, { leg, r, setup, turn: leg.turn, seen: null, compared: null, live: null });
    if (same) return;
    place(r.frame); drawBase(getState(), r, setup, main);
    build(me);
  };
  const build = (me) => {
    clear(simG);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.6, side: THREE.DoubleSide });
    if (!me.turn) {
      const { nx, ny, x0, y0, c, z0 } = me.stock, P = new Float32Array(nx * ny * 3), I = new Uint32Array((nx - 1) * (ny - 1) * 6);
      for (let i = 0, k = 0; i < nx; i++) for (let j = 0; j < ny; j++, k += 3) { P[k] = x0 + i * c; P[k + 1] = y0 + j * c; P[k + 2] = z0; }
      for (let i = 0, k = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) { const a = i * ny + j; I.set([a, a + ny, a + 1, a + 1, a + ny, a + ny + 1], k); k += 6; }
      const q = new THREE.BufferGeometry();
      q.setAttribute("position", new THREE.BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3)); q.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3)); q.setIndex(new THREE.BufferAttribute(I, 1));
      const n = new THREE.Vector3().setFromMatrixColumn(g.matrix, 2), o = new THREE.Vector3(0, 0, z0 + 1e-3).applyMatrix4(g.matrix);
      mat.clippingPlanes = [new THREE.Plane().setFromNormalAndCoplanarPoint(n, o)]; // where nothing is left there is nothing to see
      me.mesh = new THREE.Mesh(q, mat);
    } else me.mesh = new THREE.Group();
    me.round = null; me.mat = mat;
    if (me.turn || me.legs[0].turn) {
      me.mat = me.turn ? mat : mat.clone(); me.mat.clippingPlanes = null;
      Object.assign(me.mat, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); // for the dark lines at the corners
      if (!me.turn) { me.round = new THREE.Group(); me.round.matrixAutoUpdate = false; me.round.matrix.copy(across(me.legs[0].r.frame, me.r.frame)); simG.add(me.round); Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); }
    }
    me.mesh.frustumCulled = false; simG.add(me.mesh);
    me.whole = null; if (me.solid) me.solid.dirty.fill(1);
    me.tool = null; me.of = null;
    paint(me);
  };
  // Cuts the solid stock. On a lathe it begins with the first cut that is not turned, as the turned outline has left it
  const whole = (me, q, p) => {
    const main = me.legs[0], turned = q.leg.turn && !needs(q);
    if (!me.solid && turned) return 0;
    if (!me.solid) { const D = main.turn && profileDistance(me.main, 0.25); me.solid = new SolidStock(main.r.box, D ? (x, y, z) => D(Math.hypot(x, y), z) : rawOf(main.r)); me.late = false; }
    if (turned) { me.late = q.n + 1; return 0; }
    settle(me);
    const mark = (q.n % 254) + 1;
    if (q.op.k === "fgroove") return me.solid.ring(Math.min(p.a[0], p.b[0]), Math.max(p.a[0], p.b[0]) + (+q.t.w || 3), Math.min(p.a[2], p.b[2]), me.main.z1 + 5, mark);
    let { a, b, da = [0, 0, 1], db = da } = p;
    if (q.leg !== main && q.leg.setup.id !== main.setup.id) { const to = q.leg.to ||= between(q.leg.r.frame, main.r.frame), o = to(0, 0, 0), turn = (d) => to(...d).map((v, i) => v - o[i]); [a, b, da, db] = [to(...a), to(...b), turn(da), turn(db)]; }
    return me.solid.cut({ a, b, da, db }, q.t, mark);
  };
  const settle = (me) => { if (me.late) { me.solid.turned(me.main); me.late = false; } };
  const paintSolid = (me) => {
    settle(me);
    if (!me.whole) {
      me.whole = new THREE.Group(); me.whole.matrixAutoUpdate = false; me.whole.matrix.copy(across(me.legs[0].r.frame, me.r.frame));
      me.skin = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.6 }); simG.add(me.whole);
    }
    const S = me.solid, tones = new Map(), toneOf = (m) => { let c = tones.get(m); if (!c) tones.set(m, (c = m ? new THREE.Color(OP_COLORS[(m - 1) % OP_COLORS.length]).lerp(RAW, 0.35) : RAW)); return c; };
    for (let b = 0; b < S.dirty.length; b++) {
      const q = S.mesh(b);
      if (!q) continue;
      const old = me.whole.getObjectByName(`b${b}`);
      if (old) { old.geometry.dispose(); me.whole.remove(old); }
      if (!q.I.length) continue;
      const m = new THREE.Mesh(new THREE.BufferGeometry(), me.skin), C = new Float32Array(q.by.length * 3); q.by.forEach((v, i) => toneOf(v).toArray(C, 3 * i));
      m.geometry.setAttribute("position", new THREE.Float32BufferAttribute(q.P, 3)); m.geometry.setAttribute("normal", new THREE.Float32BufferAttribute(q.N, 3)); m.geometry.setAttribute("color", new THREE.BufferAttribute(C, 3)); m.geometry.setIndex(q.I); m.name = `b${b}`; me.whole.add(m);
    }
  };
  // What the cuts of other directions have taken, as a question about a place of the turned setup
  const goneIn = (me, cuts, frame) => { const L = cuts.map((q) => [q.stock, between(frame, q.r.frame)]); return (x, y, z) => L.some(([S, to]) => S.gone(to(x, y, z))); };
  // The turned stock as meshes under parent: what is only turned, and what was milled in blocks of rows, so that a cut renews few of them
  const dress = (me, parent, S, dent, all, k0 = 0, k1 = S.n) => {
    let q = parent.userData.skin;
    if (!q || q.dent !== dent || all) {
      if (q) for (const m of q.blocks.values()) { m.geometry.dispose(); parent.remove(m); }
      q = parent.userData.skin = { dent, blocks: new Map(), base: q?.base, lines: q?.lines, rows: null };
    }
    const had = q.rows; q.rows = dent ? milledRows(dent, had, k0, k1) : null;
    const put = (m, { P, V, C }) => { m.geometry.dispose(); m.geometry = new THREE.BufferGeometry(); for (const [k, v] of [["position", P], ["normal", V], ["color", C]]) m.geometry.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); }, mesh = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), me.mat); m.frustumCulled = false; parent.add(m); return m; };
    if (!q.base) { q.base = mesh(); q.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#1B2230" })); q.lines.frustumCulled = false; parent.add(q.lines); }
    if (!had || q.rows?.some((v, i) => v !== had[i])) { const G = turnedSkin(S, q.rows, me.open && !dent); put(q.base, G); q.lines.geometry.dispose(); q.lines.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(G.E, 3)); }
    if (dent) for (let b = Math.floor(Math.max(0, k0 - 1) / ROWS); b * ROWS <= Math.min(S.n - 1, k1); b++) { const G = milledSkin(S, dent, q.rows, b * ROWS, Math.min(S.n, (b + 1) * ROWS)); if (!G.P.length && !q.blocks.has(b)) continue; if (!q.blocks.has(b)) q.blocks.set(b, mesh()); put(q.blocks.get(b), G); }
  };
  const paint = (me) => {
    const solid = me.solid && !me.compared && (me.needs === "all" || me.leg !== me.legs[0]);
    me.mesh.visible = !solid && (!me.round || !!me.compared); if (me.round) me.round.visible = !solid; if (me.whole) me.whole.visible = solid;
    if (solid) return paintSolid(me);
    const S = me.stock, col = (m) => (m ? new THREE.Color(OP_COLORS[(m - 1) % OP_COLORS.length]).lerp(RAW, 0.35) : RAW);
    if (me.turn) {
      if (!S.dirty) return;
      S.dirty = false;
      return dress(me, me.mesh, S, S.dents, true);
    }
    if (me.round) { // milled on a lathe: the turned part, round on all sides, with what the driven tools have taken so far
      const T = me.main, { frame } = me.legs[0].r, D = S.dirty, all = !me.live;
      if (all) me.live = me.leg.first ? { ...me.leg.first, D: me.leg.first.D.slice() } : dents(T, goneIn(me, me.cuts.slice(0, -1), frame));
      if (all && !me.leg.first) me.leg.first = { ...me.live, D: me.live.D.slice() };
      const some = D[2] >= 0 && D[2] >= D[0];
      if (some) { // only the rows along the axis that the last moves can have reached
        const to = me.leg.home ||= between(me.r.frame, frame), Z = [];
        for (const i of [D[0] - 1, D[2] + 1]) for (const j of [D[1] - 1, D[3] + 1]) for (const z of [S.z0, S.z1]) Z.push(to(S.x0 + i * S.c, S.y0 + j * S.c, z)[2]);
        const k0 = Math.max(0, Math.floor((Math.min(...Z) - T.z0) / T.dz)), k1 = Math.min(T.n, Math.ceil((Math.max(...Z) - T.z0) / T.dz));
        if (k0 <= k1) { dents(T, goneIn(me, me.cuts, frame), T.n, me.live.m, me.live, k0, k1); if (!all) dress(me, me.round, T, me.live, false, k0, k1); }
      }
      if (all) dress(me, me.round, T, me.live, true);
      S.clean();
      if (!me.compared) return;
      me.seen = null;
    }
    const { nx, ny, H, by, c } = S, [i0, j0, i1, j1] = S.dirty[2] < 0 ? [0, 0, nx - 1, ny - 1] : [Math.max(0, S.dirty[0] - 1), Math.max(0, S.dirty[1] - 1), Math.min(nx - 1, S.dirty[2] + 1), Math.min(ny - 1, S.dirty[3] + 1)];
    if (S.dirty[2] < 0 && me.seen === S) return;
    me.seen = S; S.clean();
    const A = me.mesh.geometry.attributes, P = A.position.array, N = A.normal.array, C = A.color.array, tone = Array.from({ length: 256 }, (_, m) => col(m));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * ny + j, a = H[i ? k - ny : k], b = H[i < nx - 1 ? k + ny : k], d = H[j ? k - 1 : k], e = H[j < ny - 1 ? k + 1 : k], x = (a - b) / (2 * c), y = (d - e) / (2 * c), l = Math.hypot(x, y, 1), t = me.compared ? me.compared.tone[k] : tone[by[k]];
      P[3 * k + 2] = H[k]; N[3 * k] = x / l; N[3 * k + 1] = y / l; N[3 * k + 2] = 1 / l; C[3 * k] = t.r; C[3 * k + 1] = t.g; C[3 * k + 2] = t.b;
    }
    A.position.needsUpdate = A.normal.needsUpdate = A.color.needsUpdate = true;
    if (me.round) { // over the round part: only where it is seen from above, without the walls down to the bottom
      const I = [], up = (k) => H[k] > S.z0 + 1e-3;
      for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) { const k = i * ny + j; if (up(k) && up(k + 1) && up(k + ny) && up(k + ny + 1)) I.push(k, k + ny, k + 1, k + 1, k + ny, k + ny + 1); }
      me.mesh.geometry.setIndex(I);
    }
  };
  const hit = (me, q, p, deep, how) => { const prev = me.bad.find((b) => b.op === q.o.id && b.how === how); if (prev) { prev.n++; prev.deep = Math.max(prev.deep, deep); } else me.bad.push({ op: q.o.id, how, name: opName(q.o), deep, n: 1, at: p.b }); };
  // Goes on by some minutes of machining, for at most ms of computing. Returns false when it did not get there.
  const go = (me, min, ms) => {
    const t0 = performance.now(), end = Math.min(me.total, me.now + min);
    let n = 0;
    while (me.k < me.list.length) {
      const q = me.list[me.k], p = q.L[me.i];
      if (q.leg !== me.leg) enter(me, q.leg);
      if (!p) { me.k++; me.i = 0; me.part_ = 0; me.now = Math.max(me.now, q.start + q.time); continue; }
      const left = p.t * (1 - me.part_), room = end - me.now, f = left <= room + 1e-12 ? 1 : me.part_ + room / p.t, at = (v) => p.a.map((x, i) => x + (p.b[i] - x) * v), lean = (v) => p.da.map((x, i) => x + (p.db[i] - x) * v), piece = me.part_ || f < 1 ? { ...p, a: at(me.part_), b: at(f), ...(p.da ? { da: lean(me.part_), db: lean(f) } : {}) } : p;
      const blind = needs(q) && q.op.k !== "five", flat = q.op.k === "probe" ? 0 : me.turn ? me.stock.cut(piece, q.t, q.op) : OPS[q.o.k].round ? 0 : me.stock.cut(upright(piece, q.t.d / 2), q.prof, (q.n % 254) + 1);
      const cut = me.needs && q.op.k !== "probe" ? whole(me, q, piece) : 0, deep = !blind ? flat : piece.rapid && cut > 0.5 * me.solid.h + 0.05 ? cut : 0;
      if (deep > 0.02) hit(me, q, p, deep, "rapid");
      const jaw = q.leg.r.ops[q.o.id].clash;
      if (jaw && p.i === jaw.move) hit(me, q, p, jaw.deep, "hold");
      if (me.turn && !piece.rapid) { const G = me.stock.gouge(q.op); if (G) hit(me, q, p, G, "gouge"); }
      if (me.turn) { const T = me.stock.body(piece, q.t, q.op); if (T.part) hit(me, q, p, T.part, "body"); if (T.chuck) hit(me, q, p, T.chuck, "chuck"); }
      me.pos = piece.b; me.dir = piece.db; me.cur = q; me.move = p.i;
      if (f < 1) { me.part_ = f; me.now = end; return true; }
      me.now = Math.min(me.total, me.now + left); me.i++; me.part_ = 0;
      if (me.now >= end - 1e-12 && min < 1e8) return true;
      if ((++n % 20 === 0 || me.solid) && performance.now() - t0 > ms) return false;
    }
    me.now = me.total; me.done = true;
    return true;
  };
  const showTool = (me) => {
    if (!me.cur) return;
    if (me.of !== me.cur) { drawPaths(getState(), me.cur.leg.r, me.cur.leg.setup, me.cur.o.id); if (me.tool) { simG.remove(me.tool); me.tool.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); }); } me.of = me.cur; me.tool = toolMesh(me.cur.t, me.cur.op, me.turn); simG.add(me.tool); }
    if (me.dir) me.tool.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...me.dir).normalize());
    me.tool.position.set(...me.pos); me.tool.visible = !me.done && me.cur.leg === me.leg;
  };
  const compare = (me) => {
    if (me.turn) return;
    const s = getState(), inv = g.matrix.clone().invert(), v = new THREE.Vector3(), T = [], want = workpieces(s.doc, s.bodies, me.setup);
    for (const b of want) for (const i of b.indices) { v.fromArray(b.positions, i * 3).applyMatrix4(inv); T.push(v.x, v.y, v.z); }
    const P = me.stock.part(T), w = me.setup.on ? 2 : 1, q = me.stock.compare(P, w), { ny, nx, H, c } = me.stock, tone = new Array(nx * ny).fill(OK);
    for (let i = w; i < nx - w; i++) for (let j = w; j < ny - w; j++) { const k = i * ny + j, [lo, hi] = me.stock.around(P, k, w); if (H[k] < lo - 0.05) tone[k] = BAD; else if (H[k] > hi + 0.05 + c * 0.1) tone[k] = LEFT; }
    me.compared = { ...q, tone }; me.seen = null; paint(me); tell(me, true);
  };
  let said = 0;
  const tell = (me, force) => {
    const t = performance.now();
    if (!force && t - said < 160) return;
    said = t;
    setState({ camInfo: { now: me.now, total: me.total, op: me.cur?.o.id, name: me.cur ? opName(me.cur.o) : "", move: me.move, of: me.cur ? me.cur.leg.r.ops[me.cur.o.id].moves.length : 0, pos: me.pos, turn: me.turn, where: me.legs.length > 1 ? me.cur?.leg.setup.name : "", open: me.open, section: me.turn && !me.stock.dents && !(me.solid && me.needs), round: me.list.some((q) => !q.leg.turn && OPS[q.o.k].round), bad: me.bad, done: me.done, compared: me.compared && { gouge: me.compared.gouge, left: me.compared.left }, marks: me.list.map((q) => ({ id: q.o.id, name: opName(q.o), at: q.start / (me.total || 1), n: q.n })) } });
  };
  const jump = (me, to) => { if (to < me.now - 1e-6) { me.reset(); me.seen = null; } else if (me.compared) { me.compared = null; me.seen = null; } me.want = to; };
  runtime.camSim = {
    seek: (f) => sim && jump(sim, sim.total * f),
    end: () => sim && jump(sim, Infinity),
    // one move further, or back
    move: (d) => { if (!sim) return; let q = sim.list[Math.min(sim.k, sim.list.length - 1)], i = sim.k < sim.list.length ? Math.min(sim.i, q.L.length) : q.L.length; const T = q.L.slice(0, i).reduce((a, p) => a + p.t, 0); if (d > 0) { const p = q.L[i] || null; jump(sim, p ? q.start + T + p.t : sim.k < sim.list.length ? Math.min(sim.total, sim.now + 1e-6) : sim.now); } else jump(sim, Math.max(0, i > 1 ? q.start + T - q.L[i - 1].t : q.start - 1e-9)); },
    op: (d) => { if (!sim) return; const k = sim.list.findIndex((q) => sim.now < q.start + q.time - 1e-9), i = k < 0 ? sim.list.length : k; jump(sim, d > 0 ? (sim.list[i] ? sim.list[i].start + sim.list[i].time : sim.total) : i < sim.list.length && sim.now > sim.list[i].start + 1e-6 ? sim.list[i].start : sim.list[Math.max(0, i - 1)].start); },
    compare: () => sim && compare(sim),
    // The turned part whole, or with a quarter taken out
    section: () => { if (!sim) return; const cut = !sim.open; sim.open = cut; if (sim.main?.dirty === false) sim.main.dirty = true; setState((s) => ({ camShow: { ...s.camShow, cut } })); paint(sim); tell(sim, true); },
    get state() { return sim; },
  };
  // The open quarter of the turned stock and the rake face of the tool are turned to where one looks from: turning is the same on both
  // sides of its plane. What was milled beside the axis is not, that stock is closed and stays as it is.
  const seen = new THREE.Vector3();
  const facing = (me, camera) => {
    if (!me.turn) return;
    seen.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(g.matrix).invert());
    if (!me.side || Math.abs(seen.y) > 0.03 * seen.length()) me.side = seen.y < 0 ? -1 : 1;
    me.mesh.scale.y = me.stock.dents ? 1 : -me.side;
    if (me.tool) me.tool.scale.y = me.side;
  };
  const inverse = new THREE.Matrix4();
  const tick = (dt, camera) => {
    if (!sim) return;
    advance(dt);
    if (sim) facing(sim, camera);
  };
  let shown = 0;
  const advance = (dt) => {
    const q = getState().camSim;
    if (!q) return;
    if (sim.want != null) { // on the way to a place: with a solid stock most of the time goes into cutting, and only now and then into showing it
      if (go(sim, Math.max(0, sim.want - sim.now), sim.solid ? 80 : 30)) sim.want = null; else if (sim.solid && performance.now() - shown < 700) return;
      shown = performance.now();
    } else if (q.playing && !sim.done) go(sim, (dt * q.speed) / 60, 24); else return;
    paint(sim); showTool(sim);
    const over = sim.done && sim.want == null;
    if (over && q.playing) setState({ camSim: { ...q, playing: false } });
    if (over && !sim.told) { sim.told = true; sim.bad.forEach((b) => log(`${b.name}: ${HITS[b.how]} (${b.deep.toFixed(2)} mm)`, "err")); if (!sim.bad.length) log(clean(sim.list), "result"); }
    tell(sim, over || (sim.want == null && !q.playing));
  };
  // Follows the state of the program. Returns whether the simulation takes the place of the model.
  const sync = (s) => {
    const on = s.ribbon === "cam" && s.mode === "3d", setup = on ? setupNow(s) : null, r = setup && s.camRes[setup.id];
    g.visible = !!r?.frame;
    const now = { r: sim || s.camSim ? s.camRes : r, sel: s.camSel, show: s.camShow, sim: s.camSim?.stamp, ops: setup?.ops, on, back: s.back, arrows: s.arrows };
    const changed = Object.keys(now).some((k) => now[k] !== was[k]), again = now.sim !== was.sim || now.r !== was.r || on !== was.on;
    if (!changed) return !!sim && on;
    was = now;
    if (again) { clear(simG); sim = on && s.camSim ? begin(s) : null; if (sim) setTimeout(() => sim && tell(sim, true), 0); }
    const show = sim ? sim.leg : { r, setup }; // while cutting, what is chosen in the list does not turn the axes away
    g.visible = !!show.r?.frame;
    if (g.visible) place(show.r.frame);
    drawBase(s, show.r, show.setup || {}, sim?.legs[0]); drawPaths(s, show.r, show.setup || { ops: [] }, sim?.cur?.leg === sim?.leg ? sim?.cur?.o.id : undefined);
    pathG.visible = !sim || s.camShow.paths;
    return !!sim && on;
  };
  // whether the picture moves by itself: the simulation plays, or is on its way to a place
  const moving = () => { const q = getState().camSim; return !!sim && !!q && (sim.want != null || (!!q.playing && !sim.done)); };
  return { sync, tick, moving, box: () => (g.visible ? new THREE.Box3().setFromObject(baseG) : null) };
}
