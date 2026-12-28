// What CAM shows in the 3D view: the axes of the setup, the raw stock, the tool paths, and the simulation of the cutting.
import * as THREE from "three";
import { getState, log, runtime, setState } from "@/cad/store";
import { LIVE, MillStock, TurnStock, arcPoints, between, dents, sharp, pieces, profileOf } from "@/cad/camsim";
import { OPS, camOf, machining, opName, ready } from "@/cad/cam";
import { cutting, holding } from "@/cad/camtools";
import { SolidStock, profileDistance, rawOf } from "@/cad/camsolid";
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
export const HITS = { rapid: "hızlı hareket malzemeye giriyor", body: "kalemin gövdesi parçaya çarpıyor", chuck: "kalem aynaya çarpıyor" };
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

  const drawBase = (s, r, setup) => {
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
    if (!s.camShow.stock) return;
    const P = [], L = r.outline || [];
    for (const q of L) for (let i = 0; i + 3 < q.length; i += 2) for (const z of [z0, z1]) P.push(q[i], q[i + 1], z, q[i + 2], q[i + 3], z);
    for (const q of L) for (let k = 0, n = (q.length - 2) / 2, st = Math.max(1, Math.round(n / (n > 12 ? 8 : n))); k < n; k += st) P.push(q[2 * k], q[2 * k + 1], z0, q[2 * k], q[2 * k + 1], z1);
    baseG.add(line(P, tone("#C9A25A"), { transparent: true, opacity: 0.85 }));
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
    for (const { s: setup, ops } of machining(c, s.camSim.setup)) {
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
    const me = { legs, list, total: at, told: false, mesh: null, tool: null, needs: list.some(needs) };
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
      else if (leg.turn && me.cuts.length) me.main.dents = leg.dents ||= dents(me.main, (() => { const L = me.cuts.map((q) => [q.stock, between(r.frame, q.r.frame)]); return (x, y, z) => L.some(([S, to]) => S.gone(to(x, y, z))); })());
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
    Object.assign(me, { leg, r, setup, turn: leg.turn, seen: null, compared: null });
    if (same) return;
    place(r.frame); drawBase(getState(), r, setup);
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
    } else me.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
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
      const F = between(me.legs[0].r.frame, me.r.frame), o = F(0, 0, 0), [x, y, z] = [F(1, 0, 0), F(0, 1, 0), F(0, 0, 1)].map((p) => p.map((v, i) => v - o[i]));
      me.whole = new THREE.Group(); me.whole.matrixAutoUpdate = false; me.whole.matrix.set(x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2], 0, 0, 0, 1);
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
  const paint = (me) => {
    const solid = me.solid && !me.compared;
    me.mesh.visible = !solid; if (me.whole) me.whole.visible = solid;
    if (solid) return paintSolid(me);
    const S = me.stock, col = (m) => (m ? new THREE.Color(OP_COLORS[(m - 1) % OP_COLORS.length]).lerp(RAW, 0.35) : RAW);
    if (me.turn) {
      if (!S.dirty) return;
      S.dirty = false;
      const dent = S.dents, sw = Math.PI * (dent ? 2 : 1.5), M = dent ? 90 : 60, P = [], V = [], C = [], c = [RAW.r, RAW.g, RAW.b], c2 = [0.55, 0.6, 0.68], cutTone = [0.45, 0.72, 0.85], lid = [0.82, 0.55, 0.3], E = [], live = (k) => k >= 0 && k <= S.n && S.out[k] > S.in[k] + 1e-6;
      const put = (p, v, q) => { P.push(...p); V.push(...v); C.push(...q); }, quad = (a, b, d, e, va, vb, vd, ve, q) => { put(a, va, q); put(b, vb, q); put(d, vd, q); put(b, vb, q); put(e, ve, q); put(d, vd, q); };
      // a straight piece of the outline turned around the axis; every piece has its own shading, so that corners stay corners
      const turnOf = ([za, ra], [zb, rb], q, s) => { const l = Math.hypot(zb - za, rb - ra) || 1, nr = (s * (zb - za)) / l, nz = (-s * (rb - ra)) / l; for (let j = 0; j < M; j++) { const u = (sw * j) / M, w = (sw * (j + 1)) / M, pt = (r, x, z) => [r * Math.cos(x), r * Math.sin(x), z], n0 = pt(nr, u, nz), n1 = pt(nr, w, nz); quad(pt(ra, u, za), pt(ra, w, za), pt(rb, u, zb), pt(rb, w, zb), n0, n1, n0, n1, q); } };
      const edge = ([z, r]) => { for (let j = 0; j < M; j++) for (const x of [j, j + 1]) E.push(r * Math.cos((sw * x) / M), r * Math.sin((sw * x) / M), z); }; // a dark line at every corner, as on the model
      const rows = dent ? me.leg.rows ||= Array.from({ length: S.n }, (_, k) => { for (let j = 0; j <= dent.m; j++) if (dent.D[k * (dent.m + 1) + j] < 1e9 || dent.D[(k + 1) * (dent.m + 1) + j] < 1e9) return true; return false; }) : null; // where something was milled
      for (let k = 0; k <= S.n;) { // stretches with material; milled ones are drawn on their own
        if (!live(k)) { k++; continue; }
        let e = k; const milled = rows?.[k];
        while (e < S.n && live(e + 1) && !!rows?.[e] === !!milled) e++;
        if (e === k) { k++; continue; }
        if (!milled) { const O = sharp(S.out.subarray(k, e + 1), S.z0 + k * S.dz, S.dz); for (let i = 1; i < O.length; i++) turnOf(O[i - 1], O[i], c, 1); O.forEach((q, i) => { const [a, b] = [O[i - 1], O[i + 1]], w = (x, y) => Math.atan2(y[1] - x[1], y[0] - x[0]); if (a && b && Math.abs(w(q, b) - w(a, q)) > 0.35) edge(q); }); }
        else for (let i = k; i < e; i++) {
          const m1 = dent.m + 1, W = (2 * Math.PI) / dent.m, z = S.z0 + i * S.dz, R = (a, j) => Math.min(S.out[i + a], dent.D[(i + a) * m1 + j]), dug = (j) => dent.D[i * m1 + j] < 1e9 || dent.D[(i + 1) * m1 + j] < 1e9;
          for (let j = 0; j < dent.m;) {
            const deep = dug(j) || dug(j + 1); let g = j + 1;
            if (!deep) while (g < dent.m && g - j < 4 && !dug(g + 1)) g++;
            const pt = (a, x) => { const r = R(a, x); return [r * Math.cos(x * W), r * Math.sin(x * W), z + a * S.dz]; }, A = pt(0, j), B = pt(0, g), D = pt(1, j), E = pt(1, g);
            if (!deep) { const n = (x) => [Math.cos(x * W), Math.sin(x * W), 0]; quad(A, B, D, E, n(j), n(g), n(j), n(g), c); } else {
              const u = B.map((v, x) => v - A[x] + E[x] - D[x]), w = D.map((v, x) => v - A[x] + E[x] - B[x]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, v = n.map((x) => x / l);
              quad(A, B, D, E, v, v, v, v, cutTone);
            }
            j = g;
          }
        }
        const I = sharp(S.in.subarray(k, e + 1).map((r) => Math.min(r, S.R)), S.z0 + k * S.dz, S.dz); for (let i = 1; i < I.length; i++) if (I[i][1] > 1e-6 || I[i - 1][1] > 1e-6) turnOf(I[i - 1], I[i], c2, -1);
        for (const [i, s] of [[k, -1], [e, 1]]) if (!live(i + s) || i + s < 0 || i + s > S.n) { turnOf([S.z0 + i * S.dz, S.in[i]], [S.z0 + i * S.dz, S.out[i]], c, -s); edge([S.z0 + i * S.dz, S.out[i]]); } // the ends
        if (!dent) { const O = sharp(S.out.subarray(k, e + 1), S.z0 + k * S.dz, S.dz), at = (L, z) => { let i = 1; while (i < L.length - 1 && L[i][0] < z) i++; const [a, b] = [L[i - 1], L[i]], l = b[0] - a[0]; return l < 1e-9 ? b[1] : a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / l))); }; // the two faces of the open quarter
          const Z = [...new Set([...O, ...I].map((q) => q[0]))].sort((p, q) => p - q);
          for (const a of [0, sw]) for (let i = 1; i < Z.length; i++) { const x = Z[i - 1] + 1e-6, y = Z[i] - 1e-6, pt = (r, z) => [r * Math.cos(a), r * Math.sin(a), z], n = a ? [Math.sin(a), -Math.cos(a), 0].map((v) => -v) : [0, -1, 0]; quad(pt(at(I, x), Z[i - 1]), pt(at(O, x), Z[i - 1]), pt(at(I, y), Z[i]), pt(at(O, y), Z[i]), n, n, n, n, lid); } }
        k = e;
        if (!live(k + 1)) k++;
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(V, 3)); q.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      if (!me.lines || me.lines.parent !== me.mesh) { me.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#1B2230" })); me.lines.frustumCulled = false; me.mesh.add(me.lines); Object.assign(me.mesh.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); }
      me.lines.geometry.dispose(); me.lines.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(E, 3));
      me.mesh.geometry.dispose(); me.mesh.geometry = q;
      return;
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
      const cut = me.needs ? whole(me, q, piece) : 0, deep = !blind ? flat : piece.rapid && cut > 0.5 * me.solid.h + 0.05 ? cut : 0;
      if (deep > 0.02) hit(me, q, p, deep, "rapid");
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
    const s = getState(), inv = g.matrix.clone().invert(), v = new THREE.Vector3(), T = [], want = me.setup.bodies?.length ? new Set(me.setup.bodies) : null;
    for (const b of s.bodies) if (b.solid !== false && (!want || want.has(b.id))) for (const i of b.indices) { v.fromArray(b.positions, i * 3).applyMatrix4(inv); T.push(v.x, v.y, v.z); }
    const P = me.stock.part(T), w = me.setup.on ? 2 : 1, q = me.stock.compare(P, w), { ny, nx, H, c } = me.stock, tone = new Array(nx * ny).fill(OK);
    for (let i = w; i < nx - w; i++) for (let j = w; j < ny - w; j++) { const k = i * ny + j, [lo, hi] = me.stock.around(P, k, w); if (H[k] < lo - 0.05) tone[k] = BAD; else if (H[k] > hi + 0.05 + c * 0.1) tone[k] = LEFT; }
    me.compared = { ...q, tone }; me.seen = null; paint(me); tell(me, true);
  };
  let said = 0;
  const tell = (me, force) => {
    const t = performance.now();
    if (!force && t - said < 160) return;
    said = t;
    setState({ camInfo: { now: me.now, total: me.total, op: me.cur?.o.id, name: me.cur ? opName(me.cur.o) : "", move: me.move, of: me.cur ? me.cur.leg.r.ops[me.cur.o.id].moves.length : 0, pos: me.pos, turn: me.turn, where: me.legs.length > 1 ? me.cur?.leg.setup.name : "", round: me.list.some((q) => !q.leg.turn && OPS[q.o.k].round), bad: me.bad, done: me.done, compared: me.compared && { gouge: me.compared.gouge, left: me.compared.left }, marks: me.list.map((q) => ({ id: q.o.id, name: opName(q.o), at: q.start / (me.total || 1), n: q.n })) } });
  };
  const jump = (me, to) => { if (to < me.now - 1e-6) { me.reset(); me.seen = null; } else if (me.compared) { me.compared = null; me.seen = null; } me.want = to; };
  runtime.camSim = {
    seek: (f) => sim && jump(sim, sim.total * f),
    end: () => sim && jump(sim, Infinity),
    // one move further, or back
    move: (d) => { if (!sim) return; let q = sim.list[Math.min(sim.k, sim.list.length - 1)], i = sim.k < sim.list.length ? Math.min(sim.i, q.L.length) : q.L.length; const T = q.L.slice(0, i).reduce((a, p) => a + p.t, 0); if (d > 0) { const p = q.L[i] || null; jump(sim, p ? q.start + T + p.t : sim.k < sim.list.length ? Math.min(sim.total, sim.now + 1e-6) : sim.now); } else jump(sim, Math.max(0, i > 1 ? q.start + T - q.L[i - 1].t : q.start - 1e-9)); },
    op: (d) => { if (!sim) return; const k = sim.list.findIndex((q) => sim.now < q.start + q.time - 1e-9), i = k < 0 ? sim.list.length : k; jump(sim, d > 0 ? (sim.list[i] ? sim.list[i].start + sim.list[i].time : sim.total) : i < sim.list.length && sim.now > sim.list[i].start + 1e-6 ? sim.list[i].start : sim.list[Math.max(0, i - 1)].start); },
    compare: () => sim && compare(sim),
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
    drawBase(s, show.r, show.setup || {}); drawPaths(s, show.r, show.setup || { ops: [] }, sim?.cur?.leg === sim?.leg ? sim?.cur?.o.id : undefined);
    pathG.visible = !sim || s.camShow.paths;
    return !!sim && on;
  };
  return { sync, tick, box: () => (g.visible ? new THREE.Box3().setFromObject(baseG) : null) };
}
