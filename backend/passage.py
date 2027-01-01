"""The flow through a part as a study: the hollow between the chosen mouths is found in the model, cut into cubes, solved (stream.py) and shown
as threads of the flow, a cut through the middle and the pressure on the walls. Lengths in mm here."""
import math

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
from scipy.ndimage import label
from scipy.spatial import cKDTree

import stream
from kernel import find_face

ACROSS = {"coarse": 8, "medium": 12, "fine": 18}  # cubes across the narrowest mouth
COUNT = {"coarse": 20000, "medium": 60000, "fine": 160000}  # and how many there may be in all
POINTS = 40_000_000  # places looked at in one grid
ATM = 101325.0


def solid(tris, o, d, shape):
    """Which places o + d·(i, j, k) lie inside a closed skin of triangles: every line along x changes sides where it goes through the skin."""
    o = o + d * np.array([0.0, 1.37e-4, 2.11e-4])  # never exactly through an edge
    P = (tris - o) / d
    Y = P[:, :, 1:]
    lo = np.maximum(np.ceil(Y.min(1)), 0).astype(int)
    hi = np.minimum(np.floor(Y.max(1)), np.array(shape[1:]) - 1).astype(int)
    size = np.maximum(hi - lo + 1, 0)
    count = size.prod(1)
    u, v = Y[:, 1] - Y[:, 0], Y[:, 2] - Y[:, 0]
    det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    rows = np.flatnonzero((count > 0) & (np.abs(det) > 1e-14))
    flips = np.zeros(shape, bool)
    for s in np.array_split(rows, max(1, int(count[rows].sum() // 4_000_000) + 1)):
        if not len(s):
            continue
        e = np.repeat(s, count[s])
        n = np.arange(len(e)) - np.repeat(np.cumsum(count[s]) - count[s], count[s])
        at = lo[e] + np.stack([n // size[e, 1], n % size[e, 1]], 1)
        w = at - Y[e, 0]
        a = (w[:, 0] * v[e, 1] - w[:, 1] * v[e, 0]) / det[e]
        b = (u[e, 0] * w[:, 1] - u[e, 1] * w[:, 0]) / det[e]
        ok = (a >= 0) & (b >= 0) & (a + b < 1)
        e, at, a, b = e[ok], at[ok], a[ok], b[ok]
        x = P[e, 0, 0] + a * (P[e, 1, 0] - P[e, 0, 0]) + b * (P[e, 2, 0] - P[e, 0, 0])
        i = np.maximum(np.ceil(x), 0).astype(int)
        ok = i < shape[0]
        np.logical_xor.at(flips, (i[ok], at[ok, 0], at[ok, 1]), True)
    return np.logical_xor.accumulate(flips, axis=0)


def triangles(shape, tol):
    V, T = shape.tessellate(tol, 0.15)
    return np.array([v.toTuple() for v in V])[np.array(T)]


def round_line(wire, n=240):
    return np.array([p.toTuple() for p in wire.positions(np.linspace(0, 1, n, endpoint=False))])


def flat(P):
    """Middle, normal and area of a closed line that lies in a plane, or None"""
    c = P.mean(0)
    n = np.cross(P - c, np.roll(P, -1, 0) - c).sum(0) / 2
    A = float(np.linalg.norm(n))
    if A < 1e-9 or np.abs((P - c) @ (n / A)).max() > 0.02 * math.sqrt(A):
        return None
    d = np.roll(P, -1, 0) - P
    w = np.linalg.norm(d, axis=1)
    return ((P + d / 2) * w[:, None]).sum(0) / w.sum(), n / A, A


def crossings(tris, p, d):
    """How many times the way from p along d goes through the skin"""
    e, f = tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]
    h = np.cross(d, f)
    det = (e * h).sum(1)
    ok = np.abs(det) > 1e-12
    q = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = p - tris[:, 0]
    a = (s * h).sum(1) * q
    g = np.cross(s, e)
    b = (g @ d) * q
    t = (f * g).sum(1) * q
    return int((ok & (a >= 0) & (b >= 0) & (a + b <= 1) & (t > 1e-6)).sum())


class Mouth:
    """An opening: its rim, a point in its middle, the way out of the part, its area. full: the face itself is open, the body is the fluid."""

    def __init__(self, case, it, skins):
        self.it, self.name = it, it.get("name") or "Ağız"
        ref = next((r for r in it.get("refs") or [] if r.get("f")), None)
        if ref is None:
            raise ValueError(f"{self.name}: yüz seçilmemiş")
        bid, face = find_face(case.bodies, ref)
        face = cq.Face(getattr(face, "wrapped", face))
        skin = np.concatenate(list(skins.values()))
        surface = BRepAdaptor_Surface(face.wrapped)
        self.full = False
        if surface.GetType() == GeomAbs_Plane:
            n = np.array(face.normalAt().toTuple())
            inner = [(flat(P), P) for P in (round_line(w) for w in face.innerWires())]
            inner = [q for q in inner if q[0]]
            if inner:
                (c, _, A), P = max(inner, key=lambda q: q[0][2])
            else:
                P = round_line(face.outerWire())
                c, _, A = flat(P)
                self.full, A = True, face.Area()
        else:  # a bore: the end of it that looks into the open
            rings = [(flat(P), P) for P in (round_line(w) for e in face.Edges() if (e.startPoint() - e.endPoint()).Length < 1e-6 for w in [cq.Wire.assembleEdges([e])])]
            rings = [q for q in rings if q[0]]
            mid, free = np.array(face.Center().toTuple()), []
            for (c, n, A), P in rings:
                n = n if (c - mid) @ n > 0 else -n
                if crossings(skin, c, n) == 0:
                    free.append((c, n, A, P))
            if len(free) != 1:
                raise ValueError(f"{self.name}: bu yüzün hangi ucunun açık olduğu anlaşılamıyor. Ağzın çevresindeki düz yüzü seçin")
            c, n, A, P = free[0]
        self.c, self.n, self.A, self.P = np.asarray(c, float), np.asarray(n, float), float(A), P
        self.d = math.sqrt(4 * self.A / math.pi)
        x = np.cross(self.n, np.eye(3)[int(np.argmin(np.abs(self.n)))])
        self.ax = np.stack([x / np.linalg.norm(x), np.cross(self.n, x / np.linalg.norm(x))])
        self.rim = (P - self.c) @ self.ax.T
        self.reach = float(np.linalg.norm(self.rim, axis=1).max())

    def over(self, X, more):
        """Which points stand in front of or behind the opening, `more` beyond its rim"""
        q = (X - self.c) @ self.ax.T
        r = np.linalg.norm(q, axis=1)
        out = r < 0.3 * self.reach
        for i in np.flatnonzero((r < self.reach + more) & ~out):
            a, b = self.rim, np.roll(self.rim, -1, 0)
            cross = ((a[:, 1] > q[i, 1]) != (b[:, 1] > q[i, 1])) & (q[i, 0] < (b[:, 0] - a[:, 0]) * (q[i, 1] - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1, b[:, 1] - a[:, 1]) + a[:, 0])
            d = b - a
            t = np.clip(((q[i] - a) * d).sum(1) / np.maximum((d ** 2).sum(1), 1e-30), 0, 1)
            out[i] = cross.sum() % 2 == 1 or np.linalg.norm(a + t[:, None] * d - q[i], axis=1).min() < more
        return out


class Hollow:
    """The cubes between the mouths, mm."""

    def __init__(self, skins, mouths, lo, hi, dx, edge=True):
        """edge: reaching the border of the grid means that the hollow is open somewhere"""
        s = stream.SUB
        n = np.ceil((hi - lo) / dx - 1e-6).astype(int) + 6
        self.o, self.dx = lo - 3 * dx, dx
        shape, d = tuple(n * s), dx / s
        first = self.o + d / 2
        full = mouths[0].full
        fine = np.zeros(shape, bool)
        for t in skins.values():
            fine |= solid(t, first, d, shape)
        if not full:
            fine = ~fine
            for m in mouths:  # a lid, thick enough to fill whole cubes, before each mouth
                far = m.reach + dx
                box = [np.array([m.c + sx * far * m.ax[0] + sy * far * m.ax[1] + k * 2.2 * dx * m.n for sx in (-1, 1) for sy in (-1, 1) for k in (0, 1)])]
                a = np.maximum(np.floor((box[0].min(0) - first) / d), 0).astype(int)
                b = np.minimum(np.ceil((box[0].max(0) - first) / d) + 1, shape).astype(int)
                g = np.stack(np.meshgrid(*[np.arange(i, j) for i, j in zip(a, b)], indexing="ij"), -1).reshape(-1, 3)
                x = first + g * d
                h = (x - m.c) @ m.n
                k = (h > 0) & (h < 2.2 * dx) & (np.linalg.norm((x - m.c) @ m.ax.T, axis=1) < m.reach + 0.9 * dx)
                fine[tuple(g[k].T)] = False
        # the open places that hang together and lie just inside the mouths; looked at finely, so that thin walls part them
        kind, _ = label(fine)
        ids = []
        for m in mouths:
            p = np.round((m.c - m.n * d * np.array([[1.0], [2.0], [4.0], [6.0]]) - first) / d).astype(int)
            hit = [kind[tuple(q)] for q in p if (q >= 0).all() and (q < shape).all() and kind[tuple(q)]]
            if not hit:
                raise ValueError(f"{m.name}: bu ağzın arkasında boşluk bulunamadı")
            ids.append(hit[-1])
        for m, i in zip(mouths, ids):
            if i != ids[0]:
                raise ValueError(f"{m.name} ile {mouths[0].name} arasında açık bir yol yok")
        fine = kind == ids[0]
        del kind
        if edge and not full and any(np.take(fine, k, ax).any() for ax in range(3) for k in (0, -1)):
            raise ValueError("Boşluk dışarıya açık: seçilmemiş bir ağız ya da delik var. Akışkanın girip çıktığı bütün ağızları ekleyin, öbür delikleri modelde kapatın")
        vol, face = stream.split(fine)
        seed = vol >= stream.LEAST
        self.vol, self.face, self.seed = vol, face, seed

    def space(self, mouths):
        sp = self.sp = stream.Space(self.vol, self.face, self.dx / 1000, self.seed)
        sp.x = self.x = self.o + (sp.ijk + 0.5) * self.dx
        at = np.full(sp.on.shape, -1)
        at[sp.on] = np.arange(sp.n)
        self.at = at
        for m in mouths:
            i = int(np.argmax(np.abs(m.n)))
            step = np.zeros(3, int)
            step[i] = 1 if m.n[i] > 0 else -1
            h = (self.x - m.c) @ m.n
            k = np.flatnonzero((h > -2.2 * self.dx) & (h < self.dx) & (np.linalg.norm((self.x - m.c) @ m.ax.T, axis=1) < m.reach + self.dx))
            next_ = at[tuple((sp.ijk[k] + step).T)]
            k = k[next_ < 0]
            k = k[m.over(self.x[k], 0.5 * self.dx)]
            if len(k) < 4:
                raise ValueError(f"{m.name}: ağ bu ağız için çok kaba. Ağı inceltin")
            m.cells = k
            m.share = sp.V[k] / sp.V[k].sum()
        return sp


def near(tree, X, values, k=4):
    d, i = tree.query(X, k=k)
    w = 1 / np.maximum(d, 1e-9) ** 2
    return [(w[..., None] * v[i]).sum(1) / w.sum(1)[:, None] if v.ndim > 1 else (w * v[i]).sum(1) / w.sum(1) for v in values]


def threads(h, u, starts, turn, D):
    """Ways of small parts carried by the flow. turn: 1 with it, -1 against it → lists of points"""
    dx, at = h.dx, h.at
    U = np.zeros((*at.shape, 3))
    U[h.sp.on] = u
    W = h.sp.on.astype(float)
    shape = np.array(at.shape)

    def speed(p):
        q = (p - h.o) / dx - 0.5
        i = np.floor(q).astype(int)
        f = q - i
        v, w = np.zeros((len(p), 3)), np.zeros(len(p))
        for c in np.ndindex(2, 2, 2):
            j = np.clip(i + c, 0, shape - 1)
            g = np.prod(np.where(c, f, 1 - f), axis=1) * W[tuple(j.T)]
            v += g[:, None] * U[tuple(j.T)]
            w += g
        return v / np.maximum(w, 1e-9)[:, None], w
    p, alive, ways = starts.copy(), np.arange(len(starts)), [[q] for q in starts]
    slow = 1e-4 * np.linalg.norm(u, axis=1).max()
    most = int(6 * h.sp.n ** (1 / 3) * 12)
    for _ in range(min(most, 4000)):
        v, _ = speed(p)
        s = np.linalg.norm(v, axis=1)
        half = p + turn * 0.25 * dx * v / np.maximum(s, 1e-30)[:, None]
        v, w = speed(half)
        s = np.linalg.norm(v, axis=1)
        p = p + turn * 0.5 * dx * v / np.maximum(s, 1e-30)[:, None]
        ok = (s > slow) & (w > 0.25)
        p, alive = p[ok], alive[ok]
        if not len(alive):
            break
        for q, i in zip(p, alive):
            ways[i].append(q)
    return [np.array(w) for w in ways if len(w) > 6]


def tube(P, r, sides=6):
    """A thin round skin about a line → points, triangles"""
    t = np.gradient(P, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1), 1e-12)[:, None]
    a = np.cross(t[0], np.eye(3)[int(np.argmin(np.abs(t[0])))])
    A = np.empty_like(P)
    for i in range(len(P)):
        a = a - (a @ t[i]) * t[i]
        a = a / max(np.linalg.norm(a), 1e-12)
        A[i] = a
    B = np.cross(t, A)
    w = np.arange(sides) * 2 * math.pi / sides
    X = P[:, None] + r * (np.cos(w)[None, :, None] * A[:, None] + np.sin(w)[None, :, None] * B[:, None])
    i, j = np.meshgrid(np.arange(len(P) - 1), np.arange(sides), indexing="ij")
    k = (j + 1) % sides
    a, b, c, d = i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j
    return X.reshape(-1, 3), np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])


def pieces(tris, size, most=150000):
    """Triangles cut into smaller ones, none much longer than `size`"""
    L = np.linalg.norm(tris - np.roll(tris, 1, 1), axis=2).max(1)
    k = np.ceil(L / size)
    while (k ** 2).sum() > most:
        size *= 1.3
        k = np.ceil(L / size)
    X, T, at = [], [], 0
    for q in np.unique(k).astype(int):
        t = tris[k == q]
        ij = [(i, j) for i in range(q + 1) for j in range(q + 1 - i)]
        no = {c: n for n, c in enumerate(ij)}
        w = np.array([[1 - (i + j) / q, i / q, j / q] for i, j in ij])
        small = [[no[i, j], no[i + 1, j], no[i, j + 1]] for i, j in ij if i + j < q] + [[no[i + 1, j], no[i + 1, j + 1], no[i, j + 1]] for i, j in ij if i + j < q - 1]
        X.append(np.einsum("ka,tax->tkx", w, t).reshape(-1, 3))
        T.append((at + np.arange(len(t))[:, None, None] * len(ij) + np.array(small)[None]).reshape(-1, 3))
        at += len(t) * len(ij)
    return np.concatenate(X), np.concatenate(T)


class Passage:
    def __init__(self, st, study, names, tell):
        self.st, self.study, self.names, self.tell, self.opts, self.notes, self.keep = st, study, names, tell, study.get("opts") or {}, [], None
        want = study.get("bodies") or {}
        self.bodies = {k: b for k, b in st.bodies.items() if k in want and b.cq().Solids()}
        if not self.bodies:
            raise ValueError("Analiz için en az bir katı gövde gerekir")

    def fluid(self):
        from simulate import num
        m = self.opts.get("mat") or {}
        rho, mu = num(m, "rho"), num(m, "mu") / 1000  # kg/m³, mPa s
        if not (rho > 0 and mu > 0):
            raise ValueError("Akışkanın yoğunluğu ve viskozitesi sıfırdan büyük olmalı")
        return rho, mu

    def run(self):
        from simulate import num, pack
        o = self.opts
        rho, mu = self.fluid()
        self.tell(0.02, "Ağızlar bulunuyor")
        shapes = {k: cq.Shape.cast(b.shape) for k, b in self.bodies.items()}
        box = [s.BoundingBox() for s in shapes.values()]
        lo = np.min([[b.xmin, b.ymin, b.zmin] for b in box], 0)
        hi = np.max([[b.xmax, b.ymax, b.zmax] for b in box], 0)
        skins = {k: triangles(s, 0.002 * float((hi - lo).max())) for k, s in shapes.items()}
        items = [q for q in self.study.get("loads") or [] if q.get("kind") in ("inlet", "outlet")]
        mouths = [Mouth(self, q, skins) for q in items]
        if not any(m.it["kind"] == "inlet" for m in mouths) or not any(m.it["kind"] == "outlet" for m in mouths):
            raise ValueError("En az bir giriş ve bir çıkış gerekir")
        if len({m.full for m in mouths}) > 1:
            raise ValueError("Ağızların bir bölümü delik, bir bölümü dolu yüz. Hepsini aynı biçimde seçin: parçanın içinden akış için deliğin çevresindeki yüzü")
        small = min(m.d for m in mouths)
        skins = {k: triangles(s, min(0.01 * small, 0.002 * float((hi - lo).max()))) for k, s in shapes.items()}
        # first a rough look for where the hollow lies, then cubes that fit it
        self.tell(0.05, "Parçanın içindeki boşluk aranıyor")
        cells = lambda dx, a, b: float(np.prod((b - a) / dx + 6) * stream.SUB ** 3)
        dx = min(float((hi - lo).max()) / 60, small / 4)
        while cells(dx, lo, hi) > POINTS:
            dx *= 1.1
        h = Hollow(skins, mouths, lo, hi, dx)
        V = float(h.vol[h.seed].sum()) * dx ** 3
        k = np.argwhere(h.seed)
        a, b = h.o + k.min(0) * dx, h.o + (k.max(0) + 1) * dx
        want = self.study.get("mesh") or {}
        level = want.get("level") if want.get("level") in COUNT else "medium"
        dx = num(want, "size") if want.get("size") else max(small / ACROSS[level], (V / COUNT[level]) ** (1 / 3))
        if not dx > 0:
            raise ValueError("Eleman boyu sıfırdan büyük olmalı")
        if V / dx ** 3 > 400000:
            raise ValueError("Ağ çok büyük olur. Eleman boyunu büyütün")
        while cells(dx, a, b) > POINTS:
            dx *= 1.1
        # cubes end where the first mouth is, if it stands straight
        i = int(np.argmax(np.abs(mouths[0].n)))
        if abs(mouths[0].n[i]) > 0.9999:
            a[i] -= (a[i] - mouths[0].c[i]) % dx
        self.tell(0.1, "Boşluk küplere bölünüyor")
        h = Hollow(skins, mouths, a, b, dx)
        sp = h.space(mouths)
        if small / dx < 5:
            self.notes.append("En dar ağızda beşten az küp var; sonuç kaba bir tahmindir. Ağı inceltin")
        ports, Re = [], 0.0
        for m in mouths:
            it, q = m.it, {"cells": m.cells, "way": -m.n, "area": m.A * 1e-6, "share": m.share}
            how = it.get("how") or "q"
            if m.it["kind"] == "inlet" and how in ("q", "v"):
                v = num(it, "q") / 6e4 / q["area"] if how == "q" else num(it, "v")
                if not v > 0:
                    raise ValueError(f"{m.name}: debi ya da hız sıfırdan büyük olmalı")
                q["Q"] = v * q["area"]
            else:
                q.update(p=num(it, "p") * 1e5, total=m.it["kind"] == "inlet")
            ports.append(q)
        given = [q["p"] for q in ports if "p" in q]
        if not any("Q" in q for q in ports) and max(given) - min(given) < 1:
            raise ValueError("Girişte ve çıkışta aynı basınç var; akış olmaz. Giriş basıncını yükseltin")
        guess = stream.Stream(sp, rho, mu, ports, quick=False)
        Re = rho * guess.U * guess.D / mu
        mode = o.get("mode") or "auto"
        quick = Re > 2300 if mode == "auto" else mode == "turb"
        flow = stream.Stream(sp, rho, mu, ports, rough=num(o, "rough", 0) / 1e6, quick=quick)
        flow.run(tell=lambda q: self.tell(0.15 + 0.75 * min(1.6 * q, 1), "Akış hesaplanıyor"))
        self.tell(0.92, "Akış çizgileri çiziliyor")
        speed = np.linalg.norm(flow.u, axis=1)
        bar = flow.p / 1e5
        out = []
        for m, q in zip(mouths, ports):
            Q, p, total = flow.at(q)
            out.append({"name": m.name, "in": m.it["kind"] == "inlet", "q": Q * 6e4, "v": Q / q["area"], "p": p / 1e5, "total": total / 1e5, "d": m.d})
        through = sum(max(q["q"], 0) for q in out) / 6e4
        Re = max(rho * abs(q["v"]) * q["d"] / 1000 / mu for q in out)
        loss = flow.loss()
        fast = max(abs(q["v"]) for q in out)
        top = float(np.percentile(speed, 99.9))
        if mode == "auto" and 2000 < Re < 4000:
            self.notes.append("Akış, düzgün ile çalkantılı arasındaki geçiş bölgesinde; gerçek kayıp hesaplanandan belirgin farklı olabilir")
        if flow.swing > 0.03:
            self.notes.append(f"Akış yer yer salınıyor; basınç kaybı ±%{100 * flow.swing:.0f} kadar oynuyor. Gösterilen değer ortalamadır")
        gas = rho < 50
        low = float(flow.p.min())
        if not gas and low + ATM < 2340:
            self.notes.append("Basınç yer yer buharlaşma sınırının altına iniyor: sıvıda buhar kabarcıkları oluşur (kavitasyon) ve yüzeyi aşındırır. Geçişi genişletin veya çıkış basıncını yükseltin" )
        if gas and (top > 100 or abs(loss) > 0.1 * (ATM * rho / 1.2)):
            self.notes.append("Hava bu hızda sıkışır, hesap ise yoğunluğu sabit sayar. Sonuç yalnız kaba bir tahmindir")
        for q in out:
            if q["in"] and q["q"] < 0:
                self.notes.append(f"{q['name']}: akışkan buradan giriyor değil çıkıyor; basınçları denetleyin")
            elif not q["in"] and q["q"] > 0:
                self.notes.append(f"{q['name']}: akışkan buradan çıkıyor değil giriyor; basınçları denetleyin")
        self.notes.append("Basınç kaybı, yaygın dirsek ve geçişlerde %30 kadar sapabilir. Pompa ve vana seçimini buna göre paylı yapın")
        return self.show(h, flow, mouths, shapes, skins, speed, bar, pack, {
            "elements": sp.n, "nodes": sp.n, "size": dx, "volume": float(sp.V.sum() * 1e9), "mass": float(sp.V.sum() * rho), "ports": out, "loss": loss, "through": through * 6e4, "vmax": top, "Re": Re,
            "turb": bool(quick), "zeta": loss / (0.5 * rho * fast ** 2), "kv": through * 3600 * math.sqrt(rho / 1000 / max(loss / 1e5, 1e-12)) if loss > 0 else None, "power": loss * through, "swing": float(flow.swing), "pmin": low / 1e5})

    def show(self, h, flow, mouths, shapes, skins, speed, bar, pack, summary):
        X, T, F, lines, at = [], [], {k: [] for k in ("speed2", "vcut", "pcut", "pwall")}, [], 0
        tree, dx = cKDTree(h.x), h.dx

        def put(P, tri, **values):
            nonlocal at
            X.append(P)
            T.append(tri + at)
            for k in F:
                F[k].append(values.get(k, np.full(len(P), np.nan)))
            at += len(P)
            return at - len(P)
        small = min(m.d for m in mouths)
        for m, q in zip(mouths, summary["ports"]):  # from every inlet with the flow; from further outlets back against it
            into = q["q"] > 0
            if not into and len(mouths) < 3:
                continue
            k = m.cells[np.argsort(np.linalg.norm(h.x[m.cells] - m.c, axis=1))]
            k = k[np.linspace(0, len(k) - 1, min(len(k), 60 if into else 25)).astype(int)]
            for P in threads(h, flow.u, h.x[k] - m.n * 0.3 * dx, 1 if into else -1, small):
                P = P[np.unique(np.r_[np.arange(0, len(P), 2), len(P) - 1])][:1200]
                if len(P) > 3:
                    Y, tri = tube(P, 0.012 * small)
                    put(Y, tri, speed2=np.repeat(near(tree, P, [speed])[0], 6))
        # the cut through the middle of the first inlet that shows most of the hollow
        ijk, best = h.sp.ijk, None
        c = np.clip(np.floor((mouths[0].c - mouths[0].n * 0.5 * dx - h.o) / dx).astype(int), 0, np.array(h.sp.on.shape) - 1)
        for i in range(3):
            if abs(mouths[0].n[i]) < 0.8:
                k = np.flatnonzero(ijk[:, i] == c[i])
                if best is None or len(k) > len(best[1]):
                    best = i, k
        i, k = best
        a, b = [j for j in range(3) if j != i]
        corner = np.concatenate([ijk[k][:, [a, b]] + q for q in ((0, 0), (1, 0), (1, 1), (0, 1))])
        place, no = np.unique(corner, axis=0, return_inverse=True)
        P = np.zeros((len(place), 3))
        P[:, i], P[:, a], P[:, b] = h.o[i] + (c[i] + 0.5) * dx, h.o[a] + place[:, 0] * dx, h.o[b] + place[:, 1] * dx
        q = no.reshape(4, -1).T
        v, p = near(tree, P, [speed, bar])
        put(P, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), vcut=v, pcut=p)
        # the wall where the flow touches it
        t = np.concatenate(list(skins.values()))
        P, tri = pieces(t, 2.5 * dx)
        n = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-30)[:, None]
        side = P[tri].mean(1) + n * 0.7 * dx * (-1 if mouths[0].full else 1)
        g = np.floor((side - h.o) / dx).astype(int)
        ok = ((g >= 0) & (g < h.sp.on.shape)).all(1)
        ok[ok] = h.sp.on[tuple(g[ok].T)]
        used, no = np.unique(tri[ok], return_inverse=True)
        if len(used):
            put(P[used], no.reshape(-1, 3), pwall=near(tree, P[used], [bar])[0])
        none = np.zeros((0, 3), int)
        for s in shapes.values():
            for e in s.Edges():
                w = np.array([q.toTuple() for q in e.positions(np.linspace(0, 1, 2 if e.geomType() == "LINE" else 25))])
                k = put(w, none)
                lines.append(np.stack([np.arange(len(w) - 1), np.arange(1, len(w))], 1) + k)
        marks = {"welds": [], "traps": [], "gates": [], "outs": []}
        for m in mouths:
            marks["gates" if m.it["kind"] == "inlet" else "outs"].append(put(m.c[None], none))
        X, T = np.concatenate(X), np.concatenate(T)
        edges = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
        # cubes as elements of four nodes for cuts by any plane
        corner = np.concatenate([ijk + q for q in np.ndindex(2, 2, 2)])
        place, no = np.unique(corner, axis=0, return_inverse=True)
        q = no.reshape(8, -1).T
        tets = np.concatenate([q[:, w] for w in ([0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7])])
        Y = h.o + place * dx
        v, p = near(tree, Y, [speed, bar])
        self.keep = {"X": Y, "T": tets, "u": None, "fields": {"speed2": v, "vcut": v, "pcut": p, "pwall": p}, "table": None, "at": tets}
        return {"type": "flow", "nodes": len(X), "pos": pack(X), "tri": pack(T, "u4"), "rim": pack(edges, "u4"), "lines": pack(np.concatenate(lines), "u4"), "body": None, "bodies": list(self.bodies),
                "notes": self.notes, "fields": {k: pack(np.concatenate(v)) for k, v in F.items()}, "marks": marks, "summary": summary}
