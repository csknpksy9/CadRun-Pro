"""Outlines of lines and arcs grown or made smaller by a constant distance, with sharp corners kept sharp.

Written out here because the kernel's own offset can bring the whole program down on small distances.
"""
import math

import cadquery as cq
from OCP.BRepTools import BRepTools_WireExplorer

EPS = 1e-7


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def _dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


class Line:
    def __init__(self, a, b, cid):
        self.a, self.b, self.cid = a, b, cid
        n = _dist(a, b)
        self.u = ((b[0] - a[0]) / n, (b[1] - a[1]) / n)

    def tangent(self, p):
        return self.u

    def shifted(self, d):
        n = (self.u[1] * d, -self.u[0] * d)
        return Line((self.a[0] + n[0], self.a[1] + n[1]), (self.b[0] + n[0], self.b[1] + n[1]), self.cid)

    def between(self, a, b):
        """The same line between other ends, None when it would run backwards."""
        v = _sub(b, a)
        return Line(a, b, self.cid) if v[0] * self.u[0] + v[1] * self.u[1] > EPS else None

    def edge(self, at):
        return cq.Edge.makeLine(at(self.a), at(self.b))


class Arc:
    def __init__(self, c, r, ccw, a, b, cid):
        self.c, self.r, self.ccw, self.a, self.b, self.cid = c, r, ccw, a, b, cid

    def sweep(self):
        w = math.atan2(*reversed(_sub(self.b, self.c))) - math.atan2(*reversed(_sub(self.a, self.c)))
        return (w if self.ccw else -w) % (2 * math.pi)

    def tangent(self, p):
        x, y = (p[0] - self.c[0]) / self.r, (p[1] - self.c[1]) / self.r
        return (-y, x) if self.ccw else (y, -x)

    def shifted(self, d):
        r = self.r + (d if self.ccw else -d)
        if r < 1e-4:
            return None

        def out(p):
            return (self.c[0] + (p[0] - self.c[0]) * r / self.r, self.c[1] + (p[1] - self.c[1]) * r / self.r)
        return Arc(self.c, r, self.ccw, out(self.a), out(self.b), self.cid)

    def between(self, a, b):
        q, old = Arc(self.c, self.r, self.ccw, a, b, self.cid), self.sweep()
        new = q.sweep()
        # an arc whose ends have passed each other comes out as almost a whole turn
        return q if EPS < new < 2 * math.pi - EPS and abs(new - old) < math.pi else None

    def edge(self, at):
        a0, w = math.atan2(*reversed(_sub(self.a, self.c))), self.sweep() / 2 * (1 if self.ccw else -1)
        m = (self.c[0] + self.r * math.cos(a0 + w), self.c[1] + self.r * math.sin(a0 + w))
        return cq.Edge.makeThreePointArc(at(self.a), at(m), at(self.b))


def _meet(s, t, near):
    """Where two lines or circles cross, the place closest to near."""
    if isinstance(s, Line) and isinstance(t, Line):
        k = s.u[0] * t.u[1] - s.u[1] * t.u[0]
        if abs(k) < 1e-9:
            return None
        v = _sub(t.a, s.a)
        x = (v[0] * t.u[1] - v[1] * t.u[0]) / k
        return (s.a[0] + s.u[0] * x, s.a[1] + s.u[1] * x)
    if isinstance(t, Line):
        s, t = t, s
    if isinstance(s, Line):
        v = _sub(t.c, s.a)
        x, h2 = v[0] * s.u[0] + v[1] * s.u[1], t.r ** 2 - (v[0] * s.u[1] - v[1] * s.u[0]) ** 2
        if h2 < 0:
            return None
        P = [(s.a[0] + s.u[0] * q, s.a[1] + s.u[1] * q) for q in (x - math.sqrt(h2), x + math.sqrt(h2))]
    else:
        v, d = _sub(t.c, s.c), _dist(s.c, t.c)
        if d < 1e-9:
            return None
        x = (d * d + s.r ** 2 - t.r ** 2) / (2 * d)
        h2 = s.r ** 2 - x * x
        if h2 < 0:
            return None
        h, u = math.sqrt(h2), (v[0] / d, v[1] / d)
        P = [(s.c[0] + u[0] * x - u[1] * q, s.c[1] + u[1] * x + u[0] * q) for q in (h, -h)]
    return min(P, key=lambda p: _dist(p, near))


def _bridge(s, t):
    """Straight pieces that carry two pieces on along their directions until they meet, where a small rounding no longer reaches."""
    a, b, u, v = s.b, t.a, s.tangent(s.b), t.tangent(t.a)
    p = _meet(Line(a, (a[0] + u[0], a[1] + u[1]), None), Line(b, (b[0] + v[0], b[1] + v[1]), None), a)
    if p is None or (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] < -EPS or (b[0] - p[0]) * v[0] + (b[1] - p[1]) * v[1] < -EPS:
        return None
    return [Line(q, w, None) for q, w in ((a, p), (p, b)) if _dist(q, w) > 1e-6]


def _joined(S):
    """The pieces cut to length at their common corners. A piece that has no length left goes, and its neighbours meet."""
    S = list(S)
    for i in reversed(range(len(S))):
        s, t = S[i - 1], S[i]
        if _dist(s.b, t.a) > 1e-6 and _meet(s, t, s.b) is None:
            S[i:i] = _bridge(s, t) or []
    while len(S) > 1:
        P = []
        for i, s in enumerate(S):
            prev, mid = S[i - 1], ((S[i - 1].b[0] + s.a[0]) / 2, (S[i - 1].b[1] + s.a[1]) / 2)
            p = s.a if _dist(prev.b, s.a) < 1e-6 else _meet(prev, s, mid)
            if p is None:
                return None
            P.append(p)
        out = [s.between(P[i], P[(i + 1) % len(S)]) for i, s in enumerate(S)]
        gone = [i for i, s in enumerate(out) if s is None]
        if not gone:
            return out
        S.pop(min(gone, key=lambda i: _dist(S[i].a, S[i].b)))
    return None


def _pieces(wire, name, to2):
    """Lines and arcs of a closed wire in walking order."""
    E, x = [], BRepTools_WireExplorer(wire.wrapped)
    while x.More():
        E.append(cq.Edge(x.Current()))
        x.Next()
    ends = [(to2(e.startPoint()), to2(e.endPoint())) for e in E]
    if len(E) == 1:
        return E, None
    out = []
    for i, e in enumerate(E):
        a, b = ends[i]
        if min(_dist(b, q) for q in ends[(i + 1) % len(E)]) > min(_dist(a, q) for q in ends[(i + 1) % len(E)]) or (len(E) == 2 and i and _dist(a, out[0].a) < _dist(b, out[0].a)):
            a, b = b, a
        kind = e.geomType()
        if kind == "LINE":
            out.append(Line(a, b, name(e)))
        elif kind == "CIRCLE":
            c, m = to2(e.arcCenter()), to2(e.positionAt(0.5))
            am, ab = _sub(m, a), _sub(b, a)
            out.append(Arc(c, e.radius(), am[0] * ab[1] - am[1] * ab[0] > 0, a, b, name(e)))
        else:
            raise ValueError("Kenardan pay yalnız çizgi ve yaylardan oluşan taslakta verilebilir")
    return E, out


def _area(S):
    """Signed area inside the pieces."""
    A = 0.0
    for s in S:
        A += (s.a[0] * s.b[1] - s.b[0] * s.a[1]) / 2
        if isinstance(s, Arc):
            w = s.sweep()
            A += (1 if s.ccw else -1) * s.r ** 2 * (w - math.sin(w)) / 2
    return A


def grown(wire, d, plane, name):
    """A closed wire in the plane moved outwards by d, inwards when it is negative: (wire, [(edge, name)])."""
    def to2(p):
        return plane.toLocalCoords(p).toTuple()[:2]

    def at(p):
        return plane.toWorldCoords((p[0], p[1], 0))
    E, S = _pieces(wire, name, to2)
    if S is None:
        e = E[0]
        if e.geomType() != "CIRCLE":
            raise ValueError("Kenardan pay yalnız çizgi ve yaylardan oluşan taslakta verilebilir")
        if e.radius() + d < 1e-4:
            raise ValueError("Kenardan pay taslağın boyutuna göre fazla; değeri küçültün")
        made = [(cq.Edge.makeCircle(e.radius() + d, e.arcCenter(), plane.zDir), name(e))]
    else:
        old = _area(S)
        moved = [s.shifted(d if old > 0 else -d) for s in S]
        S = _joined([s for s in moved if s]) if sum(s is not None for s in moved) > 1 else None
        if not S or old * _area(S) <= 0 or (abs(_area(S)) > abs(old)) != (d > 0):
            raise ValueError("Kenardan pay taslağın boyutuna göre fazla; değeri küçültün")
        made = [(s.edge(at), s.cid) for s in S]
    return cq.Wire.assembleEdges([e for e, _ in made]), made
