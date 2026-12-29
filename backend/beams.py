"""Frames of long members as beams: the members of the Profil tab, held together rigidly where they meet.

A member is a line through the middle of its section with twelve unknowns for each piece of it (Timoshenko beams). What its section
is worth is worked out on a mesh of the section itself, so any drawn profile will do.
"""
import json
import math

import cadquery as cq
import numpy as np
import scipy.sparse as sp
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepTools import BRepTools
from OCP.gp import gp_Pnt
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import LinearOperator, eigsh, splu
from scipy.spatial import cKDTree

import features
import fem
import meshing
from fem import Unsolved
from simulate import Case, num, pack

PIECES = 16  # of a member
CLOSE = 0.1  # mm between bodies that count as welded


def bar(E, G, A, Iy, Iz, J, Ay, Az, L):
    """Stiffness of a straight beam along x that also gives in shear (Timoshenko): u v w and the turns about x y z at both ends."""
    K = np.zeros((12, 12))

    def pair(i, j, k):
        K[i, i] += k
        K[j, j] += k
        K[i, j] -= k
        K[j, i] -= k
    pair(0, 6, E * A / L)
    pair(3, 9, G * J / L)
    for v, t, I, S, s in ((1, 5, Iz, Ay, 1), (2, 4, Iy, Az, -1)):
        q = 12 * E * I / (G * S * L * L)
        k = E * I / (1 + q) / L
        pair(v, v + 6, 12 * k / L ** 2)
        for i in (t, t + 6):
            K[i, i] += (4 + q) * k
            for j, way in ((v, 1), (v + 6, -1)):
                K[i, j] += s * way * 6 * k / L
                K[j, i] += s * way * 6 * k / L
        K[t, t + 6] += (2 - q) * k
        K[t + 6, t] += (2 - q) * k
    return K


def tensioned(N, L):
    """What a pull N adds to the stiffness across the beam."""
    K = np.zeros((12, 12))
    for v, t, s in ((1, 5, 1), (2, 4, -1)):
        at = np.ix_([v, t, v + 6, t + 6], [v, t, v + 6, t + 6])
        d = np.diag([1, s, 1, s])
        K[at] += d @ np.array([[36, 3 * L, -36, 3 * L], [3 * L, 4 * L * L, -3 * L, -L * L], [-36, -3 * L, 36, -3 * L], [3 * L, -L * L, -3 * L, 4 * L * L]]) @ d * N / 30 / L
    return K


def massed(m, L, polar, turn):
    """Mass matrix. m: mass of a length unit, polar: its moment of inertia about the axis, turn: (about y, about z)"""
    M = np.zeros((12, 12))
    M[np.ix_([0, 6], [0, 6])] = m * L / 6 * np.array([[2, 1], [1, 2]])
    M[np.ix_([3, 9], [3, 9])] = polar * L / 6 * np.array([[2, 1], [1, 2]])
    for v, t, s in ((1, 5, 1), (2, 4, -1)):
        at = np.ix_([v, t, v + 6, t + 6], [v, t, v + 6, t + 6])
        d = np.diag([1, s, 1, s])
        M[at] += d @ np.array([[156, 22 * L, 54, -13 * L], [22 * L, 4 * L * L, 13 * L, -3 * L * L], [54, 13 * L, 156, -22 * L], [-13 * L, -3 * L * L, -22 * L, 4 * L * L]]) @ d * m * L / 420
    return M + _rotary(turn, L)


def _rotary(turn, L):
    y, z = tensioned(turn[0], L), tensioned(turn[1], L)
    M = np.zeros((12, 12))
    for K, at in ((z, [1, 5, 7, 11]), (y, [2, 4, 8, 10])):
        M[np.ix_(at, at)] = K[np.ix_(at, at)]
    return M


# ---------- what a section is worth ----------

_sections = {}
# places and weights of a rule for triangles that is exact up to the fourth order
_A, _B = 0.445948490915965, 0.091576213509771
SPOTS = np.array([[_A, _A], [1 - 2 * _A, _A], [_A, 1 - 2 * _A], [_B, _B], [1 - 2 * _B, _B], [_B, 1 - 2 * _B]])
WEIGHTS = np.array([0.223381589678011] * 3 + [0.109951743655322] * 3) / 2


def _six(p):
    """Values and slopes of the shape functions of a six-node triangle."""
    a, b = p.T
    c = 1 - a - b
    N = np.stack([c * (2 * c - 1), a * (2 * a - 1), b * (2 * b - 1), 4 * c * a, 4 * a * b, 4 * b * c], 1)
    o = np.zeros_like(a)
    D = np.stack([np.stack([1 - 4 * c, 4 * a - 1, o, 4 * (c - a), 4 * b, -4 * b], 1), np.stack([1 - 4 * c, o, 4 * b - 1, -4 * a, 4 * a, 4 * (c - b)], 1)], 2)
    return N, D


class Section:
    """Area, moments of inertia, torsion, shear and the stresses of unit loads, in the main directions of the section.

    c: middle, turn: angle from the drawing to the main directions (2, 3), s: shear centre from the middle, both in (2, 3).
    P: points of the mesh in (2, 3); shear of a unit torque and of unit forces along 2 and 3 there: tau (3, n, 2)."""

    def __init__(self, curves):
        loops = features.loops({"curves": curves})
        face = cq.Face.makeFromWires(*loops[0])
        X, T, rim = _mesh(face)
        N, D = _six(SPOTS)

        def points(Y):
            J = np.einsum("tai,qak->tqik", Y[T], D)
            return np.einsum("qak,tqki->tqai", D, np.linalg.inv(J)), np.linalg.det(J) * WEIGHTS, np.einsum("qa,tai->tqi", N, Y[T])
        _, w, Q = points(X)
        self.A = w.sum()
        self.c = np.einsum("tq,tqi->i", w, Q) / self.A
        r = Q - self.c
        I = np.einsum("tq,tqi,tqj->ij", w, r, r)  # ∫x², ∫xy, ∫y²
        self.turn = 0.5 * math.atan2(2 * I[0, 1], I[0, 0] - I[1, 1]) if abs(I[0, 1]) > 1e-9 * I.trace() else 0.0
        c, s = math.cos(self.turn), math.sin(self.turn)
        self.R = np.array([[c, s], [-s, c]])  # from the drawing into (2, 3)
        P = (X - self.c) @ self.R.T
        G, w, Q = points(P)
        y, z = Q[..., 0], Q[..., 1]
        self.I2, self.I3 = float((w * z * z).sum()), float((w * y * y).sum())
        n = len(P)
        rows, cols = np.repeat(T, 6, 1).ravel(), np.tile(T, (1, 6)).ravel()
        K = sp.csc_matrix((np.einsum("tqai,tqbi,tq->tab", G, G, w).ravel(), (rows, cols)), shape=(n, n))
        free = splu(K[1:, 1:].tocsc())

        def solve(f):
            u = np.zeros(n)
            g = np.bincount(T.ravel(), f.ravel(), n)
            u[1:] = free.solve(g[1:])
            return np.einsum("tqai,ta->tqi", G, u[T])
        warp = solve(np.einsum("tqai,tqi,tq->ta", G, np.stack([z, -y], 2), w))
        t = warp + np.stack([-z, y], 2)
        self.J = float((w * (t ** 2).sum(2)).sum())
        across = [solve(np.einsum("qa,tq,tq->ta", N, v, w) / I_) for v, I_ in ((y, self.I3), (z, self.I2))]
        moment = [float((w * (y * q[..., 1] - z * q[..., 0])).sum()) for q in across]
        self.s = np.array([moment[1], -moment[0]])
        self.s[np.abs(self.s) < 1e-6 * math.sqrt(self.A)] = 0
        self.A2, self.A3 = (float(1 / (w * (q ** 2).sum(2)).sum()) for q in across)
        # stresses at the nodes. Sharp inner corners would go on growing with a finer mesh: the last hundredth of the area is cut off
        out, inv = [], np.linalg.pinv(np.concatenate([np.ones((6, 1)), SPOTS], 1))
        corners = np.array([[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 0.5, 0], [1, 0.5, 0.5], [1, 0, 0.5]])
        area = w.sum(1)
        share = np.bincount(T.ravel(), np.repeat(area, 6), n)
        for q in (t / self.J, *across):
            at = np.einsum("ap,pq,tqi->tai", corners, inv, q)
            v = np.stack([np.bincount(T.ravel(), (at[..., i] * area[:, None]).ravel(), n) for i in (0, 1)], 1) / share[:, None]
            size, inside = np.linalg.norm(v, axis=1), np.sort(np.linalg.norm(q, axis=2).ravel())
            order = np.argsort(np.linalg.norm(q, axis=2).ravel())
            top = inside[min(len(inside) - 1, np.searchsorted(np.cumsum(w.ravel()[order]), 0.99 * self.A))] * 1.02
            out.append(v * np.minimum(1, top / np.maximum(size, 1e-300))[:, None])
        self.P, self.tau, self.rim = P, np.array(out), rim
        self.tree = cKDTree(P[rim])
        self.reach = float(np.linalg.norm(P, axis=1).max())

    def stress(self, F, p, near=None):
        """Normal stress and shear along 2 and 3 at points p (k, 2) from forces F (k, 6): N, V2, V3 and T, M2, M3."""
        near = self.rim[self.tree.query(p)[1]] if near is None else near
        n = F[:, 0] / self.A + F[:, 4] * p[:, 1] / self.I2 - F[:, 5] * p[:, 0] / self.I3
        t = F[:, 3, None] * self.tau[0, near] + F[:, 1, None] * self.tau[1, near] + F[:, 2, None] * self.tau[2, near]
        return n, t


def section_of(curves):
    key = json.dumps(curves, sort_keys=True)
    if key not in _sections:
        if len(_sections) > 200:
            _sections.pop(next(iter(_sections)))
        _sections[key] = Section(curves)
    return _sections[key]


@meshing.meshes
def _mesh(face):
    """→ points (n, 2), triangles (t, 6), numbers of the points on the outline"""
    import gmsh
    import os
    import tempfile
    A, S = face.Area(), sum(e.Length() for e in face.Edges())
    h = max(1.1 * A / S, math.sqrt(A / 3000))
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "s.brep")
        BRepTools.Write_s(face.wrapped, path)
        gmsh.initialize(interruptible=False)
        try:
            opt = gmsh.option.setNumber
            for k, v in {"General.Terminal": 0, "General.NumThreads": 1, "Mesh.MeshSizeMax": h, "Mesh.MeshSizeFromCurvature": 16, "Mesh.MeshSizeMin": h / 4}.items():
                opt(k, v)
            gmsh.model.occ.importShapes(path)
            gmsh.model.occ.synchronize()
            gmsh.model.mesh.generate(2)
            gmsh.model.mesh.setOrder(2)
            tags, X, _ = gmsh.model.mesh.getNodes()
            at = np.zeros(int(tags.max()) + 1, int)
            at[tags.astype(int)] = np.arange(len(tags))
            T = at[gmsh.model.mesh.getElementsByType(9)[1].astype(int)].reshape(-1, 6)
            rim = np.unique(at[gmsh.model.mesh.getElementsByType(8)[1].astype(int)])
        finally:
            gmsh.finalize()
    X = np.array(X).reshape(-1, 3)[:, :2]
    P = X[T[:, :3]]
    back = np.linalg.det(P[:, 1:] - P[:, :1]) < 0
    T[back] = T[back][:, [0, 2, 1, 5, 4, 3]]
    return X, T, rim


# ---------- members ----------

class Member:
    """The line of one member. S: how far each known place is along it, line: the drawn line there, o: where the drawing of the section
    has its origin, x and y: how the drawing lies."""

    def __init__(self, bid, data):
        self.id, self.name = bid, data["name"]
        self.sec = section_of(data["sec"])
        o, x, y, d = (np.array(data[k], float) for k in ("o", "x", "y", "d"))
        p, q = np.array(data["p"], float), np.array(data["q"], float)
        if data.get("edge") is None:
            line, X, Y = np.array([p, q]), np.array([x, x]), np.array([y, y])
        else:
            n = 48
            line = np.array([data["edge"].positionAt(i / n).toTuple() for i in range(n + 1)])
            D = np.array([data["edge"].tangentAt(i / n).toTuple() for i in range(n + 1)])
            if np.linalg.norm(line[0] - p) > np.linalg.norm(line[-1] - p):
                line, D = line[::-1], -D[::-1]
            X, Y = [x], [y]
            for a, b in zip(D, D[1:]):  # turned with the line and not about it
                v, c = np.cross(a, b), a @ b
                R = np.eye(3) * c + np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]) + np.outer(v, v) / (1 + c)
                X.append(R @ X[-1])
                Y.append(R @ Y[-1])
            X, Y = np.array(X), np.array(Y)
        off = np.array([(o - p) @ x, (o - p) @ y])
        self.curved = len(line) > 2
        for t in data.get("moves") or []:
            f = lambda P: np.array([(lambda g: (g.X(), g.Y(), g.Z()))(gp_Pnt(*map(float, v)).Transformed(t)) for v in P])
            k = abs(t.ScaleFactor())
            new = f(line)
            X, Y = (f(line + X) - new) / k, (f(line + Y) - new) / k
            line, off = new, off * k
        side = np.einsum("ij,ij->i", np.cross(X, Y), np.gradient(line, axis=0))
        if side[0] < 0:  # seen in a mirror: the other way along it is right again
            line, X, Y = line[::-1], X[::-1], Y[::-1]
        self.line, self.X, self.Y = line, X, Y
        self.mid = line + X * (off[0] + self.sec.c[0]) + Y * (off[1] + self.sec.c[1])
        self.S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        self.L = float(self.S[-1])
        self.off = np.linalg.norm(off + self.sec.c)
        self.breaks = [0.0, self.L]

    def at(self, s, what):
        return np.stack([np.interp(s, self.S, what[:, k]) for k in range(3)], -1)

    def near(self, P):
        """How far along the line the places nearest to P (k, 3) are."""
        best, out = np.full(len(P), np.inf), np.zeros(len(P))
        for a, b, s in zip(self.mid, self.mid[1:], self.S):
            d = b - a
            L = np.linalg.norm(d)
            t = np.clip((P - a) @ d / L ** 2, 0, 1)
            far = np.linalg.norm(P - a - t[:, None] * d, axis=1)
            ok = far < best - 1e-9
            best[ok], out[ok] = far[ok], s + t[ok] * L
        return out

    def stop(self, s):
        """A place where something is joined on; places that nearly meet are one."""
        for b in self.breaks:
            if abs(b - s) < 1e-4 * self.L:
                return b
        self.breaks.append(float(s))
        return float(s)

    def cut(self):
        self.breaks.sort()
        out = [0.0]
        for a, b in zip(self.breaks, self.breaks[1:]):
            n = max(2, 2 * math.ceil((b - a) / self.L * (48 if self.curved else PIECES) / 2))
            out += list(a + (b - a) * np.arange(1, n + 1) / n)
        self.stations = np.array(out)


def meeting(a, b):
    """Where two lines come nearest to each other, or all along where they run side by side: [(place on a, place on b, gap)]"""
    if not (a.curved or b.curved):
        p, u, q, v = a.line[0], (a.line[1] - a.line[0]) / a.L, b.line[0], (b.line[1] - b.line[0]) / b.L
        if abs(u @ v) > 1 - 1e-6:
            s = sorted(((q - p) @ u, (b.line[1] - p) @ u))
            lo, hi = max(0.0, s[0]), min(a.L, s[1])
            if hi - lo > 1e-3 * min(a.L, b.L):
                S = np.linspace(lo, hi, 9)
                return [(s, float(np.clip((p + u * s - q) @ v, 0, b.L)), np.linalg.norm(p + u * s - q - v * np.clip((p + u * s - q) @ v, 0, b.L))) for s in S]
    best = None
    for i in range(len(a.S) - 1):
        for j in range(len(b.S) - 1):
            p, u, q, v = a.line[i], a.line[i + 1] - a.line[i], b.line[j], b.line[j + 1] - b.line[j]
            uu, vv, uv, w = u @ u, v @ v, u @ v, p - q
            det = uu * vv - uv * uv
            s = np.clip((uv * (v @ w) - vv * (u @ w)) / det, 0, 1) if det > 1e-9 * uu * vv else 0.0
            for _ in range(3):
                t = np.clip((w + s * u) @ v / vv, 0, 1)
                s = np.clip((t * v - w) @ u / uu, 0, 1)
            gap = np.linalg.norm(w + s * u - t * v)
            if best is None or gap < best[2] - 1e-9:
                best = a.S[i] + s * math.sqrt(uu), b.S[j] + t * math.sqrt(vv), gap
    return [best]


def apart(a, b):
    return BRepExtrema_DistShapeShape(a.shape, b.shape).Value()


class Frame(Case):
    """A study in which the members of the Profil tab are beams."""

    def _model(self, bodies):
        return meshing.Model(bodies, together=False)

    def make_mesh(self, sizes=None):
        model = self.model
        for k, word in (("plastic", "Kalıcı şekil değiştirme"), ("large", "Büyük yer değiştirme"), ("adapt", "Uyarlamalı ağ")):
            if self.opts.get(k):
                self.notes.append(f"{word} kiriş analizinde hesaba katılmaz")
        if self.study.get("bolts"):
            self.notes.append("Cıvatalar kiriş analizinde hesaba katılmaz")
        if self.study.get("thermal"):
            self.notes.append("Isı analizinin sıcaklıkları kiriş analizine aktarılmaz; Sıcaklık yükü verin")
        self.tell(0.05, "Kirişler kuruluyor")
        self.members, plates = [], []
        self.which = np.full(len(model.ids), -1)
        self.volumes = np.array([model.bodies[b].cq().Volume() for b in model.ids])
        for i, bid in enumerate(model.ids):
            data = self.st.bars.get(bid)
            if not data or "sec" not in data:
                plates.append(i)
                continue
            m = Member(bid, data)
            c = np.array(model.bodies[bid].cq().Center().toTuple())
            s = m.near(c[None])[0]
            fill = self.volumes[i] / m.sec.A / m.L
            if len(model.bodies[bid].cq().Solids()) != 1 or not 0.15 < s / m.L < 0.85 or not 0.15 < fill < 1.7 or (not m.curved and np.linalg.norm(m.at(s, m.mid) - c) > m.sec.reach):
                raise ValueError(f"{self.name(bid)}: bu gövde artık tek bir profil değil (birleştirilmiş, bölünmüş veya taşınmış). Kiriş analizinin dışında bırakın ya da katı elemanlarla çözün")
            m.i, m.fill = i, fill
            self.which[i] = len(self.members)
            self.members.append(m)
        if not self.members:
            raise ValueError("Kiriş analizine Profil sekmesiyle çizilen elemanlar girer; seçilen gövdelerde profil yok")
        short = [self.name(m.id) for m in self.members if m.L < 6 * m.sec.reach]
        if short:
            self.notes.append(f"Kısa ve kalın elemanlar var ({', '.join(short[:3])}{'…' if len(short) > 3 else ''}); kiriş hesabı boyu kesitinin en az on katı olan elemanlarda doğrudur")
        self.join(plates)
        self.skin()
        self.pieces()

    def join(self, plates):
        """Finds which members hold on to each other, and what plates sit on them."""
        M, ids, links = self.members, self.model.ids, []
        for i, a in enumerate(M):
            for j in range(i):
                b = M[j]
                spots = meeting(a, b)
                if min(s[2] for s in spots) > a.sec.reach + a.off + b.sec.reach + b.off + CLOSE:
                    continue
                if min(s[2] for s in spots) > 1e-3 and apart(self.model.bodies[a.id], self.model.bodies[b.id]) > CLOSE:
                    continue
                links += [((i, a.stop(s)), (j, b.stop(t))) for s, t, _ in spots]
            self.tell(0.05 + 0.1 * i / len(M), "Birleşim yerleri aranıyor")
        self.plates, left = [], []
        for k in plates:
            body = self.model.bodies[ids[k]]
            c = np.array(body.cq().Center().toTuple())
            near = [(np.linalg.norm(m.at(s, m.mid) - c), i, s) for i, m in enumerate(M) for s in [m.near(c[None])[0]]]
            home = next(((i, s) for _, i, s in sorted(near)[:12] if apart(body, self.model.bodies[M[i].id]) <= CLOSE), None)
            if home is None:
                left.append(self.name(ids[k]))
            else:
                self.plates.append((k, home[0], M[home[0]].stop(home[1]), c))
        if left:
            self.notes.append(f"Profil olmayan ve bir profile değmeyen gövdeler hesaba girmedi: {', '.join(left[:4])}{'…' if len(left) > 4 else ''}")
        if self.plates:
            self.notes.append("Levha, kapak ve berkitmeler bağlandıkları profille birlikte hareket eden rijit parçalar sayıldı; kendi gerilmeleri hesaplanmaz")
        self.start = []
        n = 0
        for m in M:
            m.cut()
            self.start.append(n)
            n += len(m.stations)
        node = lambda q: self.start[q[0]] + int(np.argmin(np.abs(M[q[0]].stations - q[1])))
        pairs = np.array([(node(a), node(b)) for a, b in links], int).reshape(-1, 2)
        self.count, self.joint = connected_components(sp.csr_matrix((np.ones(len(pairs)), pairs.T), shape=(n, n)), directed=False)
        self.C = np.concatenate([m.at(m.stations, m.mid) for m in M])  # the nodes
        many = np.bincount(self.joint, minlength=self.count)[:, None]
        self.O = np.stack([np.bincount(self.joint, self.C[:, k], self.count) for k in range(3)], 1) / many  # the joints
        self.meets = len(set(map(tuple, np.sort(self.joint[pairs], 1)))) if len(pairs) else 0
        self.home = {k: node((i, s)) for k, i, s, _ in self.plates}
        self.scale = float(np.ptp(self.C, axis=0).max())

    def skin(self):
        """The faces of the bodies as triangles with nodes halfway along their sides: where loads act, and what is shown."""
        model, area = self.model, self.model.area()
        h = max(math.sqrt(2.3 * area / 9000), min(m.sec.reach for m in self.members) / 1.5)
        X, T, face, lines, h = meshing.surface(model, {"size": h, "curved": False}, area, lambda t: self.tell(0.15, t))
        E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]], lines])
        e, k = np.unique(np.sort(E, 1), axis=0, return_inverse=True)
        k = k.ravel()
        mid, t = len(X) + k, len(T)
        owner = np.zeros(model.faces.Extent() + 1, int)
        for i, bid in enumerate(model.ids):
            for q in range(1, model.bodies[bid].map.Extent() + 1):
                owner[model.of_face[bid, q]] = i
        m = self.mesh = meshing.Mesh.__new__(meshing.Mesh)
        m.X = np.concatenate([X, (X[e[:, 0]] + X[e[:, 1]]) / 2])
        m.tri, m.tri_face, m.tri_el = np.column_stack([T, mid[:t], mid[t:2 * t], mid[2 * t:3 * t]]), face, np.arange(t)
        m.body, m.lines = owner[face], np.column_stack([lines, mid[3 * t:]])
        m.solid, m.T = m.body, np.column_stack([m.tri[:, [0, 1, 2, 2]], np.zeros((t, 6), int)])
        body = np.zeros(len(m.X), int)
        body[m.tri.ravel()] = np.repeat(m.body, 6)
        self.of_node = body
        self.copies, self.temp, self.vol, self.spare = np.zeros(0, int), None, self.volumes, 0
        # which member each node moves with, and how far along it
        self.on_member, self.along = np.full(len(m.X), -1), np.zeros(len(m.X))
        for i, q in enumerate(self.members):
            at = body == q.i
            self.on_member[at], self.along[at] = i, q.near(m.X[at])
        for k, i, s, _ in self.plates:
            self.on_member[body == k], self.along[body == k] = i, s

    def pieces(self):
        """The elements: their nodes, length, directions (rows of R) and section."""
        E, ends = [], []
        for i, (m, a) in enumerate(zip(self.members, self.start)):
            for k, (s, t) in enumerate(zip(m.stations, m.stations[1:])):
                d = self.C[a + k + 1] - self.C[a + k]
                L = np.linalg.norm(d)
                d = d / L
                c, w = math.cos(m.sec.turn), math.sin(m.sec.turn)
                x = m.at((s + t) / 2, m.X) * c + m.at((s + t) / 2, m.Y) * w
                x -= d * (x @ d)
                x /= np.linalg.norm(x)
                E.append((L, np.stack([d, x, np.cross(d, x)])))
                ends.append((a + k, a + k + 1, i))
        self.ends = np.array(ends)
        self.len = np.array([q[0] for q in E])
        self.R = np.array([q[1] for q in E])
        n = len(E)
        # from the joints to the twelve movements of each piece in its own directions
        self.B = np.zeros((n, 12, 12))
        for side in (0, 1):
            r = (self.C - self.O[self.joint])[self.ends[:, side]]
            W = np.zeros((n, 3, 3))  # turn × r
            W[:, 0, 1], W[:, 0, 2], W[:, 1, 0], W[:, 1, 2], W[:, 2, 0], W[:, 2, 1] = r[:, 2], -r[:, 1], -r[:, 2], r[:, 0], r[:, 1], -r[:, 0]
            q = 6 * side
            self.B[:, q:q + 3, q:q + 3] = self.R
            self.B[:, q:q + 3, q + 3:q + 6] = self.R @ W
            self.B[:, q + 3:q + 6, q + 3:q + 6] = self.R
        # forces across act at the shear centre
        self.Z = np.broadcast_to(np.eye(12), (n, 12, 12)).copy()
        s = np.array([m.sec.s for m in self.members])[self.ends[:, 2]]
        for q in (0, 6):
            self.Z[:, q + 1, q + 3], self.Z[:, q + 2, q + 3] = -s[:, 1], s[:, 0]
        self.dof = (self.joint[self.ends[:, :2]][:, :, None] * 6 + np.arange(6)).reshape(n, 12)
        E, nu = (np.array([num(q, k) for q in self.mats]) for k in ("E", "nu"))
        rho = self.density_of()
        self.K, self.M = np.empty((n, 12, 12)), np.empty((n, 12, 12))
        for k, (L, (_, _, i)) in enumerate(zip(self.len, self.ends)):
            m = self.members[i]
            if not E[m.i] > 0:
                raise ValueError(f"{self.name(m.id)}: malzemesinin elastisite modülü değeri eksik")
            q, r = m.sec, rho[m.i] * m.fill
            self.K[k] = bar(E[m.i], E[m.i] / 2 / (1 + nu[m.i]), q.A, q.I2, q.I3, q.J, q.A2, q.A3, L)
            self.M[k] = massed(r * q.A, L, r * (q.I2 + q.I3), (r * q.I2, r * q.I3))

    def density_of(self):
        return np.array([num(q, "rho") for q in self.mats]) * 1e-9

    def total(self, blocks, over=None):
        n = 6 * self.count
        d = self.dof
        K = sp.csr_matrix((blocks.ravel(), (np.repeat(d, 12, 1).ravel(), np.tile(d, (1, 12)).ravel())), shape=(n, n))
        for j, B in over or []:
            at = 6 * j + np.arange(6)
            K = K + sp.csr_matrix((B.ravel(), (np.repeat(at, 6), np.tile(at, 6))), shape=(n, n))
        return K.tocsc()

    # ---------- what acts ----------

    def put(self, f, i, s, F, M):
        """Forces F and moments M (k, 3) at the places s of members i, taken at the middle line, go into f (pieces, 12)."""
        i, s = np.broadcast_to(i, len(F)), np.broadcast_to(s, len(F)).astype(float)
        for k in np.unique(i):
            at, m = np.flatnonzero(i == k), self.members[k]
            first = int(np.searchsorted(self.ends[:, 2], k))
            e = np.clip(np.searchsorted(m.stations, s[at], "right") - 1, 0, len(m.stations) - 2)
            x = np.clip((s[at] - m.stations[e]) / (m.stations[e + 1] - m.stations[e]), 0, 1)
            e = e + first
            L, R = self.len[e], self.R[e]
            G, T = np.einsum("kij,kj->ki", R, F[at]), np.einsum("kij,kj->ki", R, M[at])
            y, z = m.sec.s
            T[:, 0] += z * G[:, 1] - y * G[:, 2]
            g = np.zeros((len(at), 12))
            for q, w in ((0, 1 - x), (6, x)):
                g[:, q], g[:, q + 3] = w * G[:, 0], w * T[:, 0]
            H = [1 - 3 * x ** 2 + 2 * x ** 3, L * (x - 2 * x ** 2 + x ** 3), 3 * x ** 2 - 2 * x ** 3, L * (x ** 3 - x ** 2)]
            D = [(-6 * x + 6 * x ** 2) / L, 1 - 4 * x + 3 * x ** 2, (6 * x - 6 * x ** 2) / L, 3 * x ** 2 - 2 * x]
            for v, t, sign, turn in ((1, 5, 1, T[:, 2]), (2, 4, -1, -T[:, 1])):
                for col, h, d, way in ((v, H[0], D[0], 1), (t, H[1], D[1], sign), (v + 6, H[2], D[2], 1), (t + 6, H[3], D[3], sign)):
                    g[:, col] += way * (h * G[:, v] + d * turn)
            knot = (x < 1e-9) | (x > 1 - 1e-9)  # right at a node: the pieces beside it carry it, it does not act on them
            np.add.at(f, e[~knot], g[~knot])
            np.add.at(self.knots, e[knot], g[knot])

    def middle(self, i, s):
        out = np.empty((len(i), 3))
        for k in np.unique(i):
            at = i == k
            m = self.members[k]
            out[at] = m.at(s[at], m.mid)
        return out

    def forces(self):
        """→ forces of the pieces in their own directions (pieces, 12)"""
        f, X = np.zeros((len(self.len), 12)), self.mesh.X
        self.knots = np.zeros_like(f)
        mine = [it for it in self.study.get("loads") or []]
        own = self.study
        try:
            self.study = {**own, "loads": [it for it in mine if it.get("kind") not in ("gravity", "spin", "temp", "mass")]}
            P, _ = super().loads()
        finally:
            self.study = own
        rho = self.density_of()
        for it in mine:
            kind = it.get("kind")
            if kind in ("gravity", "spin"):
                if kind == "gravity":
                    g = num(it, "v", 9.80665) * 1000 * self.direction(it)
                    field = lambda Q, g=g: np.broadcast_to(g, Q.shape)
                else:
                    p, d = self.axis(it)
                    w = (num(it, "v") * 2 * math.pi / 60) ** 2
                    field = lambda Q, p=p, d=d, w=w: w * (Q - p - ((Q - p) @ d)[..., None] * d)
                a, b, i = self.ends.T
                who = np.array([m.i for m in self.members])[i]
                mass = rho[who] * np.array([m.fill * m.sec.A for m in self.members])[i] * self.len
                S = np.concatenate([m.stations for m in self.members])
                for x, w in ((0.1127016653792583, 5 / 18), (0.5, 8 / 18), (0.8872983346207417, 5 / 18)):
                    F = field(self.C[a] * (1 - x) + self.C[b] * x) * (mass * w)[:, None]
                    self.put(f, i, S[a] * (1 - x) + S[b] * x, F, np.zeros_like(F))
                for k, i, s, c in self.plates:
                    F = field(c[None]) * rho[k] * self.volumes[k]
                    self.put(f, i, s, F, np.cross(c - self.members[i].at(s, self.members[i].mid), F))
                for tri, m in self.laid():
                    P = P + fem.spread(X, tri, m[..., None] * field(fem.on_faces(X, tri)[0]), len(X))
            elif kind == "temp":
                t = num(it, "v", 20) - num(self.opts, "t0", 20)
                for k, m in enumerate(self.members):
                    q = self.mats[m.i]
                    if not num(q, "alpha") > 0:
                        raise ValueError(f"{self.name(m.id)}: malzemesinin ısıl genleşme katsayısı değeri eksik")
                    at = self.ends[:, 2] == k
                    F = num(q, "E") * m.sec.A * num(q, "alpha") * 1e-6 * t
                    f[at, 0] -= F
                    f[at, 6] += F
        at = np.flatnonzero(np.abs(P).sum(1) > 0)
        lost = at[self.on_member[at] < 0]
        if len(lost):
            raise ValueError(f"{self.name(self.model.ids[self.of_node[lost[0]]])} bir profile bağlı değil; üzerine yük konamaz")
        i, s = self.on_member[at], self.along[at]
        self.put(f, i, s, P[at], np.cross(X[at] - self.middle(i, s), P[at]))
        return f

    # ---------- supports ----------

    def places(self, it):
        """What a support takes hold of: [(joint, point, direction the face looks to or None, share)]"""
        F, m, out = self.faces(it), self.mesh, []
        if any(r.get("e") for r in it.get("refs") or []):
            raise ValueError(f"{it.get('name', 'Mesnet')}: kiriş analizinde mesnet için profilin uç yüzünü veya bir yan yüzünü seçin")
        if not F:
            raise ValueError(f"{it.get('name', 'Mesnet')}: yüz seçilmemiş")
        for q in F:
            t = m.on([q])
            P, dA = fem.on_faces(m.X, m.tri[t])
            a = np.linalg.norm(dA, axis=2)
            c, n = np.einsum("tqi,tq->i", P, a) / a.sum(), dA.sum((0, 1)) / a.sum()
            body = int(m.body[t[0]])
            nodes = np.unique(m.tri[t])
            i = self.on_member[nodes[0]]
            if i < 0:
                raise ValueError(f"{self.name(self.model.ids[body])} bir profile bağlı değil; oradan tutulamaz")
            flat = n / np.linalg.norm(n) if np.linalg.norm(n) > 0.99 else None
            if body in self.home:
                out.append((self.joint[self.home[body]], c, flat, 1.0))
                continue
            b = self.members[i]
            lo, hi = self.along[nodes].min(), self.along[nodes].max()
            d = b.at(np.array(lo), b.mid) - b.at(np.array(max(lo - 1e-3 * b.L, 0) if lo > b.L / 2 else lo + 1e-3 * b.L), b.mid)
            end = flat is not None and abs(flat @ d) / np.linalg.norm(d) > 0.3
            if end or hi - lo < 1e-6 * b.L:
                s = 0.0 if lo + hi < b.L else b.L
                out.append((self.joint[self.start[i] + (0 if s == 0 else len(b.stations) - 1)], c, flat, 1.0))
            else:
                k = np.flatnonzero((b.stations >= lo - 1e-6) & (b.stations <= hi + 1e-6))
                out += [(self.joint[self.start[i] + j], self.C[self.start[i] + j], flat, 1 / len(k)) for j in k]
        return out

    def supports(self):
        """→ rows: joint, six factors, value, number of the support; springs: [(joint, stiffness, number, point)]"""
        rows, springs, items = [], [], self.study.get("fixtures") or []

        def move(j, P, d, v, k):  # the movement of point P along d
            rows.append((j, np.concatenate([d, np.cross(P - self.O[j], d)]), v, k))

        def turn(j, d, k):
            rows.append((j, np.concatenate([np.zeros(3), d]), 0.0, k))
        for k, it in enumerate(items):
            kind = it.get("kind")
            axis = self.axis(it) if kind == "hinge" else None
            for j, P, n, share in self.places(it):
                if kind == "fixed":
                    for d in np.eye(3):
                        move(j, P, d, 0.0, k)
                        turn(j, d, k)
                elif kind == "pin":
                    for d in np.eye(3):
                        move(j, P, d, 0.0, k)
                elif kind == "slider":
                    if n is None:
                        raise ValueError(f"{it.get('name')}: kızaklı mesnet için düz bir yüz seçin")
                    move(j, P, n, 0.0, k)
                    for d in np.linalg.svd(n[None])[2][1:]:
                        turn(j, d, k)
                elif kind == "hinge":
                    p, a = axis
                    for d in np.linalg.svd(a[None])[2][1:]:
                        move(j, p, d, 0.0, k)
                        turn(j, d, k)
                    if not it.get("slide"):
                        move(j, p, a, 0.0, k)
                elif kind == "disp":
                    if it.get("dir"):
                        move(j, P, self.direction(it), num(it, "v"), k)
                    else:
                        some = [(d, num(it, q)) for q, d in zip("xyz", np.eye(3)) if it.get(q) not in (None, "")]
                        if not some:
                            raise ValueError(f"{it.get('name')}: en az bir yönde değer verin")
                        for d, v in some:
                            move(j, P, d, v, k)
                elif kind == "spring":
                    if n is None:
                        raise ValueError(f"{it.get('name')}: yaylı mesnet için düz bir yüz seçin")
                    D = (num(it, "kn") * np.outer(n, n) + num(it, "kt") * (np.eye(3) - np.outer(n, n))) * share
                    r = P - self.O[j]
                    B = np.hstack([np.eye(3), np.array([[0, r[2], -r[1]], [-r[2], 0, r[0]], [r[1], -r[0], 0]])])
                    springs.append((j, B.T @ D @ B, k, D @ B))
                else:
                    raise ValueError(f"Bilinmeyen mesnet: {kind}")
        return rows, springs, items

    def free(self, rows):
        """→ T: movements of the joints from the free unknowns, q0: the given movements, size of the unknowns"""
        l = self.scale
        by = {}
        for j, a, v, _ in rows:
            by.setdefault(j, []).append((np.concatenate([a[:3], a[3:] / l]), v))
        r, c, w, n = [], [], [], 0
        q0 = np.zeros(6 * self.count)
        size = np.array([1, 1, 1, 1 / l, 1 / l, 1 / l])
        for j in range(self.count):
            N = np.eye(6)
            if j in by:
                A, v = np.array([q[0] for q in by[j]]), np.array([q[1] for q in by[j]])
                _, s, V = np.linalg.svd(A)
                rank = int((s > 1e-6 * s[0]).sum())
                N = V[rank:].T
                x = np.linalg.pinv(A, rcond=1e-6) @ v
                if np.abs(A @ x - v).max() > 1e-6 * max(1e-3, np.abs(v).max()):
                    raise ValueError("Aynı yere verilen yer değiştirmeler birbirini tutmuyor")
                q0[6 * j:6 * j + 6] = x * size
            for k in range(N.shape[1]):
                r += list(6 * j + np.arange(6))
                c += [n] * 6
                w += list(N[:, k] * size)
                n += 1
        return sp.csc_matrix((w, (r, c)), shape=(6 * self.count, n)), q0

    def loosely(self, rows, springs):
        """What can still move as a whole: [(joints, motions (6 joints, k))]"""
        a = self.joint[self.ends[:, :2]]
        count, piece = connected_components(sp.csr_matrix((np.ones(len(a)), a.T), shape=(self.count,) * 2), directed=False)
        out, l = [], self.scale
        for c in range(count):
            at = np.flatnonzero(piece == c)
            r = (self.O[at] - self.O[at].mean(0)) / l
            R = np.zeros((len(at), 6, 6))
            R[:, range(3), range(3)] = 1
            for k, d in enumerate(np.eye(3)):
                R[:, :3, 3 + k], R[:, 3 + k, 3 + k] = np.cross(d, r), 1 / l
            where = {j: i for i, j in enumerate(at)}
            H = [np.concatenate([a[:3], a[3:]]) @ R[where[j]] for j, a, *_ in rows if j in where]
            for j, K, *_ in springs:
                if j in where:
                    H += list(R[where[j]].T @ K @ R[where[j]] / max(np.abs(K[:3, :3]).max(), 1e-30))
            s, V = np.linalg.svd(np.array(H), full_matrices=True)[1:] if H else (np.zeros(0), np.eye(6))
            rank = int((s > 1e-6 * max(1.0, s.max(initial=0))).sum())
            if rank < 6:
                G = np.zeros((6 * self.count, 6 - rank))
                G[(6 * at[:, None] + np.arange(6)).ravel()] = (R @ V[rank:].T).reshape(-1, 6 - rank)
                out.append((at, G, V[rank:]))
        return out

    def says(self, at, V):
        e = np.flatnonzero(np.isin(self.joint[self.ends[:, 0]], at))[0]
        who = self.name(self.members[self.ends[e, 2]].id)
        if len(V) == 6:
            return f"{who} hiçbir yerden tutulmuyor"
        slide = [k for k, d in zip("XYZ", np.eye(6)[:3]) if np.linalg.norm(V @ d) > 0.98]
        return f"{who} {' ve '.join(slide)} yönünde kayabiliyor" if slide else f"{who} dönebiliyor veya kayabiliyor"

    # ---------- the kinds of study ----------

    def run(self):
        if self.type not in ("static", "modal", "buckling"):
            raise ValueError("Kiriş analizi statik, titreşim ve burkulma için yapılır")
        self.make_mesh()
        if self.study.get("only") == "mesh":
            return {**self.shown(None, {}), "type": "mesh", "summary": self.facts()}
        if self.meets:
            self.notes.append("Değen profiller birbirine rijit (tam kaynaklı) bağlı sayıldı")
        return {"static": self.run_static, "modal": self.run_modal, "buckling": self.run_buckling}[self.type]()

    def facts(self):
        rho = np.array([num(q, "rho") for q in self.mats])
        used = np.array([i in self.home or self.which[i] >= 0 for i in range(len(self.which))])
        return {"nodes": len(self.C), "elements": len(self.len), "size": round(float(self.len.mean()), 3), "quality": [1, 1], "poor": 0, "beam": len(self.members), "joints": self.meets, "touching": 0,
                "volume": float(self.volumes[used].sum()), "mass": float((rho * self.volumes)[used].sum() / 1e6)}

    def solved(self):
        rows, springs, items = self.supports()
        f = self.forces()
        if not np.any(f) and not np.any(self.knots) and not any(r[2] for r in rows):
            raise ValueError("Yük yok: kuvvet, basınç, ağırlık, sıcaklık veya verilen yer değiştirme ekleyin")
        self.tell(0.4, "Denklemler kuruluyor")
        K = self.total(np.swapaxes(self.B, 1, 2) @ np.swapaxes(self.Z, 1, 2) @ self.K @ self.Z @ self.B, [(j, S) for j, S, *_ in springs])
        soft = None
        loose = self.loosely(rows, springs)
        if loose:
            if not self.opts.get("soft"):
                raise Unsolved(f"Model yeterince tutulmuyor: {self.says(loose[0][0], loose[0][2])}. Mesnet ekleyin")
            soft = np.tile([1, 1, 1, self.scale ** 2, self.scale ** 2, self.scale ** 2], self.count) * 1e-9 * np.median(self.K[:, 0, 0])
            K = K + sp.diags(soft).tocsc()
            self.notes.append("Serbest kalan yönlerde çok yumuşak yaylar kullanıldı; yükler dengede değilse yer değiştirmeler gerçekçi olmaz")
        T, q0 = self.free(rows)
        g = np.zeros(6 * self.count)
        np.add.at(g, self.dof.ravel(), np.einsum("eji,ej->ei", self.Z @ self.B, f + self.knots).ravel())
        self.tell(0.5, "Çözülüyor")
        q = q0.copy()
        if T.shape[1]:
            lu = splu((T.T @ K @ T).tocsc())
            r = T.T @ (g - K @ q0)
            x = lu.solve(r)
            x += lu.solve(r - T.T @ (K @ (T @ x)))
            q = q0 + T @ x
        else:
            lu = None
        pull = (K @ q - g).reshape(-1, 6)
        return q, f, pull, rows, springs, items, T, K, lu

    def reacting(self, q, pull, rows, springs, items):
        """What each support gives: a force and a moment about the place that it holds."""
        F, M = np.zeros((len(items), 3)), np.zeros((len(items), 3))
        by, about = {}, {}
        for j, a, _, k in rows:
            by.setdefault(j, []).append((a, k))
        for k, it in enumerate(items):
            P = self.places(it)
            about[k] = np.mean([p for _, p, *_ in P], 0)
        l = np.array([1, 1, 1, self.scale, self.scale, self.scale])
        for j, L in by.items():
            A = np.array([a for a, _ in L]) / l
            lam = np.linalg.pinv(A.T, rcond=1e-6) @ (pull[j] / l)
            for (a, k), w in zip(L, lam):
                F[k] += w * a[:3]
                M[k] += w * a[3:] + np.cross(self.O[j] - about[k], w * a[:3])
        for j, _, k, D in springs:
            F[k] -= D @ q[6 * j:6 * j + 6]
        return [{"id": it.get("id"), "name": it.get("name"), "f": [round(float(v), 4) for v in f], "m": [round(float(v), 2) for v in m]} for it, f, m in zip(items, F, M)]

    def inner(self, q, f):
        """N, V2, V3, T, M2, M3 at both ends of every piece (pieces, 2, 6)"""
        d = np.einsum("eij,ejk,ek->ei", self.Z, self.B, q[self.dof])
        r = np.einsum("eij,ej->ei", self.K, d) - f
        return np.stack([-r[:, :6], r[:, 6:]], 1)

    def carried(self, q):
        """Movements of the nodes of the skin, following the bent lines."""
        X, out = self.mesh.X, np.zeros_like(self.mesh.X)
        d = np.einsum("eij,ej->ei", self.B, q[self.dof])
        for i, m in enumerate(self.members):
            at = np.flatnonzero(self.on_member == i)
            first = int(np.searchsorted(self.ends[:, 2], i))
            s = self.along[at]
            e = np.clip(np.searchsorted(m.stations, s, "right") - 1, 0, len(m.stations) - 2)
            x = np.clip((s - m.stations[e]) / (m.stations[e + 1] - m.stations[e]), 0, 1)
            e = e + first
            L, u, R = self.len[e], d[e], self.R[e]
            H = [1 - 3 * x ** 2 + 2 * x ** 3, L * (x - 2 * x ** 2 + x ** 3), 3 * x ** 2 - 2 * x ** 3, L * (x ** 3 - x ** 2)]
            w = np.stack([u[:, 0] * (1 - x) + u[:, 6] * x, H[0] * u[:, 1] + H[1] * u[:, 5] + H[2] * u[:, 7] + H[3] * u[:, 11], H[0] * u[:, 2] - H[1] * u[:, 4] + H[2] * u[:, 8] - H[3] * u[:, 10]], 1)
            t = u[:, 3:6] * (1 - x)[:, None] + u[:, 9:12] * x[:, None]
            r = np.einsum("kij,kj->ki", R, X[at] - m.at(s, m.mid))
            out[at] = np.einsum("kji,kj->ki", R, w + np.cross(t, r))
        return out

    def shown(self, u, fields):
        n = len(self.mesh.X)
        table = np.unique(self.mesh.body[:, None].astype(np.int64) * n + self.mesh.tri)
        self.table = table
        return self.picture(table, u, fields)

    def run_static(self):
        q, f, pull, rows, springs, items, *_ = self.solved()
        reactions = self.reacting(q, pull, rows, springs, items)
        self.tell(0.8, "Gerilmeler hesaplanıyor")
        I = self.inner(q, f)
        X, n = self.mesh.X, len(self.mesh.X)
        table = np.unique(self.mesh.body[:, None].astype(np.int64) * n + self.mesh.tri)
        body, node = table // n, table % n
        vals, lines = np.zeros((len(table), 6)), np.zeros((len(table), 4))
        list_, tops = [], []
        for i, m in enumerate(self.members):
            first = int(np.searchsorted(self.ends[:, 2], i))
            here = I[first:first + len(m.stations) - 1]
            at = np.flatnonzero(body == m.i)
            s = self.along[node[at]]
            e = np.clip(np.searchsorted(m.stations, s, "right") - 1, 0, len(m.stations) - 2)
            x = np.clip((s - m.stations[e]) / (m.stations[e + 1] - m.stations[e]), 0, 1)[:, None]
            F, R = here[e, 0] * (1 - x) + here[e, 1] * x, self.R[first + e]
            r = np.einsum("kij,kj->ki", R, X[node[at]] - m.at(s, m.mid))
            sig, tau = m.sec.stress(F, r[:, 1:])
            S = np.zeros((len(at), 3, 3))
            S[:, 0, 0], S[:, 0, 1], S[:, 1, 0], S[:, 0, 2], S[:, 2, 0] = sig, tau[:, 0], tau[:, 0], tau[:, 1], tau[:, 1]
            S = np.einsum("kji,kjl,klm->kim", R, S, R)
            vals[at] = S[:, [0, 1, 2, 0, 1, 0], [0, 1, 2, 1, 2, 2]]
            lines[at] = np.stack([F[:, 0], np.hypot(F[:, 1], F[:, 2]), np.hypot(F[:, 4], F[:, 5]) / 1000, np.abs(F[:, 3]) / 1000], 1)
            # the whole outline of the section at every place: the peaks of the member
            A = here.reshape(-1, 6)
            rim = m.sec.rim
            k = len(rim)
            sig, tau = m.sec.stress(np.repeat(A, k, 0), np.tile(m.sec.P[rim], (len(A), 1)), np.tile(rim, len(A)))
            v = np.zeros((len(sig), 6))
            v[:, 0], v[:, 3], v[:, 5] = sig, tau[:, 0], tau[:, 1]
            vm, _, fos, _ = self.judge(v, np.full(len(v), m.i))
            w = int(np.argmax(vm))
            S_ = np.stack([m.stations[:-1], m.stations[1:]], 1).ravel()
            big = lambda a: float(a[np.argmax(np.abs(a))])
            list_.append({"id": m.id, "name": self.name(m.id), "sec": m.name, "l": round(m.L, 3), "n": big(A[:, 0]), "v": float(np.hypot(A[:, 1], A[:, 2]).max()), "m": float(np.hypot(A[:, 4], A[:, 5]).max() / 1000), "t": float(np.abs(A[:, 3]).max() / 1000),
                          "vm": float(vm[w]), "at": round(float(S_[w // k]), 2), "fos": None if np.isnan(fos).all() else float(np.nanmin(fos))})
            tops.append((float(vm[w]), m.at(S_[w // k], m.mid) + (self.R[first + min(w // k // 2, len(here) - 1)][1:].T @ m.sec.P[rim[w % k]])))
        vm, pr, fos, fields = self.judge(vals, body)
        fos[self.which[body] < 0] = fields["fos"][self.which[body] < 0] = np.nan
        for k, name in enumerate(("bn", "bv", "bm", "bt")):
            fields[name] = lines[:, k]
        u = self.carried(q)
        out = self.shown(u, fields)
        top = max(tops, key=lambda t: t[0])
        safe = [b["fos"] for b in list_ if b["fos"] is not None]
        size = np.linalg.norm(u, axis=1)
        by = {b["id"]: b for b in list_}
        load = [float(v) for v in -np.array([r["f"] for r in reactions]).sum(0)] if reactions else [0, 0, 0]
        out["summary"] = {**self.facts(), "vm": top[0], "vm_at": top[1].round(4).tolist(), "disp": float(size.max()), "fos": min(safe) if safe else None, "error": 0.0, "reactions": reactions, "load": load,
                          "energy": float(0.5 * (np.einsum("eij,ejk,ek->ei", self.Z, self.B, q[self.dof]) * np.einsum("eij,ejk,ekl,el->ei", self.K, self.Z, self.B, q[self.dof])).sum()), "members": list_,
                          "bodies": [{"id": b, "vm": by[b]["vm"] if b in by else 0.0, "fos": by[b]["fos"] if b in by else None, "disp": float(size[self.of_node == i].max(initial=0))} for i, b in enumerate(self.model.ids)]}
        if size.max() > 0.1 * np.ptp(X, axis=0).max():
            self.notes.append("Yer değiştirme parçaya göre çok büyük. Doğrusal hesap burada geçerli değildir; yükü, malzemeyi ve mesnetleri denetleyin")
        return out

    def shaped(self, q):
        u = self.carried(q)
        return u / np.linalg.norm(u, axis=1).max()

    def run_modal(self):
        rows, springs, _ = self.supports()
        B = self.B
        K = self.total(np.swapaxes(B, 1, 2) @ np.swapaxes(self.Z, 1, 2) @ self.K @ self.Z @ B, [(j, S) for j, S, *_ in springs])
        rho, over, total = self.density_of(), [], 0.0
        if not all(rho[m.i] > 0 for m in self.members):
            raise ValueError("Malzemenin yoğunluk değeri eksik")

        def lump(j, P, m):
            r = P - self.O[j]
            W = np.hstack([np.eye(3), np.array([[0, r[2], -r[1]], [-r[2], 0, r[0]], [r[1], -r[0], 0]])])
            over.append((j, m * W.T @ W))
        for k, i, s, c in self.plates:
            lump(self.joint[self.home[k]], c, rho[k] * self.volumes[k])
        for tri, m in self.laid():
            w = fem.spread(self.mesh.X, tri, m[..., None], len(self.mesh.X)).ravel()
            for v in np.flatnonzero(np.abs(w) > 0):
                i = self.on_member[v]
                if i < 0:
                    raise ValueError("Kütle konan gövde bir profile bağlı değil")
                j = self.start[i] + int(np.argmin(np.abs(self.members[i].stations - self.along[v])))
                lump(self.joint[j], self.mesh.X[v], w[v])
        M = self.total(np.swapaxes(B, 1, 2) @ self.M @ B, over)
        T, _ = self.free(rows)
        loose = self.loosely(rows, springs)
        Kr, Mr = (T.T @ K @ T).tocsc(), (T.T @ M @ T).tocsc()
        count = int(max(1, min(30, num(self.opts, "modes", 6))))
        zero = sum(g.shape[1] for _, g, _ in loose)
        if zero:
            self.notes.append(f"Model tam tutulmadığı için {zero} serbest hareket (0 Hz) var; listede yalnızca titreşim biçimleri gösterilir")
        self.tell(0.5, "Titreşim biçimleri aranıyor")
        want = min(count + zero, Kr.shape[0] - 2)
        if want < 1:
            raise Unsolved("Model her yerinden tutuluyor; titreşecek yer kalmadı")
        shift = -1e-3 * abs(Kr.diagonal()).sum() / abs(Mr.diagonal()).sum() * 1e-6 if zero else 0.0
        w, V = eigsh(Kr, want, Mr, sigma=shift, which="LM", v0=np.random.default_rng(1).random(Kr.shape[0]))
        order = np.argsort(w)[zero:]
        w, V = np.maximum(w[order], 0), V[:, order]
        hz = np.sqrt(w) / 2 / math.pi
        R = np.zeros((6 * self.count, 3))
        for k in range(3):
            R[k::6, k] = 1
        total = float((R[:, 0] @ (M @ R[:, 0])))
        out, frames = self.shown(None, {}), []
        self.keep["frames"] = []
        for f, v in zip(hz, V.T):
            q = T @ v
            part = (R.T @ (M @ q)) ** 2 / total / float(q @ (M @ q))
            u = self.shaped(q)
            frames.append({"value": float(f), "part": [round(float(p), 5) for p in part], "disp": pack(u[self.node])})
            self.keep["frames"].append({"u": u})
        return {**out, "frames": frames, "summary": {**self.facts(), "hz": [float(f) for f in hz]}}

    def run_buckling(self):
        q, f, _, _, _, _, T, K, lu = self.solved()
        N = self.inner(q, f)[:, :, 0].mean(1)
        self.tell(0.6, "Burkulma biçimleri aranıyor")
        D = np.array([tensioned(a, L) for a, L in zip(N, self.len)])
        Kg = self.total(np.swapaxes(self.B, 1, 2) @ D @ self.B)
        Kr, Gr = (T.T @ K @ T).tocsc(), (T.T @ Kg @ T).tocsc()
        count = int(max(1, min(10, num(self.opts, "modes", 3))))
        if lu is None or not (N < -1e-9 * max(1e-9, np.abs(N).max())).any():
            raise Unsolved("Bu yükler altında burkulma yok: hiçbir eleman basılmıyor. Yükün yönünü denetleyin")
        w, V = eigsh(-Gr, min(count, Kr.shape[0] - 2), Kr, which="LA", Minv=LinearOperator(Kr.shape, lu.solve), v0=np.random.default_rng(1).random(Kr.shape[0]))
        order = [k for k in np.argsort(-w) if w[k] > 1e-9 * np.abs(w).max()]
        if not order:
            raise Unsolved("Bu yükler altında burkulma yok. Yükün yönünü denetleyin")
        out, F = self.shown(None, {}), []
        self.keep["frames"] = []
        for k in order:
            u = self.shaped(T @ V[:, k])
            F.append({"value": float(1 / w[k]), "disp": pack(u[self.node])})
            self.keep["frames"].append({"u": u})
        if F[0]["value"] < 1:
            self.notes.append("Burkulma katsayısı 1'in altında: model bu yükü taşıyamadan burkulur")
        self.notes.append("Elemanların eğilmeli burkulması hesaplandı; kirişin yana dönerek burkulması (yanal burulmalı) ve ince kesit duvarlarının yerel burkulması bunun dışındadır")
        return {**out, "frames": F, "summary": {**self.facts(), "factors": [q["value"] for q in F]}}
