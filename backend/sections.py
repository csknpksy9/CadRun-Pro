"""What a section takes away from a model and which faces it leaves cut (ISO 128-3): full, half, stepped, aligned and local sections, and slices.

A section is a point (a full section seen along n) or an object in the frame of its view, n towards the viewer, x to the right, y = n × x:
  { kind, o: [x, y, z], along: "x" | "y", side: 1 | -1, line: [[a, w], ...], loop: [[u, v], ...], n, x }
a runs from o along `along`, w from o towards the viewer. n and x are needed only where the view does not look at the section straight on.
"""
import math

import cadquery as cq
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

from drawing2d import _r

KINDS = ("full", "half", "step", "aligned", "local", "slice")


def _v(p):
    return cq.Vector(*map(float, p))


class Section:
    """kept(shape) → what is left of a body, faces → where it was cut: [(plane face, how it is turned into the view)]."""

    def __init__(self, cut, n, x, shapes):
        self.kind = cut.get("kind", "full")
        if self.kind not in KINDS:
            raise ValueError("Bilinmeyen kesit türü")
        self.n = _v(cut["n"]).normalized() if cut.get("n") else n
        x = _v(cut["x"]) if cut.get("x") else x
        self.x = (x - self.n * x.dot(self.n)).normalized()
        self.y = self.n.cross(self.x)
        self.straight = (self.n - n).Length < 1e-9
        o = _v(cut["o"])
        box = cq.Compound.makeCompound(shapes).BoundingBox()
        self.D = 4 * (box.DiagonalLength + (box.center - o).Length + 1 + sum(abs(c) for p in cut.get("line") or cut.get("loop") or [] for c in p))
        self.a, self.b = (self.y, self.x) if cut.get("along") == "y" else (self.x, self.y)
        self.o, self.side = o, -1 if cut.get("side") == -1 else 1
        self.walls, self.edge, self.pieces = [], None, None  # places where the cut jumps; the edge of a local section
        getattr(self, "_" + self.kind)(cut)

    # a, b, w → point
    def at(self, a, b, w):
        return self.o + self.a * a + self.b * b + self.n * w

    def _face(self, P):
        return cq.Face.makeFromWires(cq.Wire.makePolygon([*P, P[0]]))

    def _prism(self, P, along):
        return cq.Solid.extrudeLinear(cq.Wire.makePolygon([*P, P[0]]), [], along)

    def _band(self, P):
        """What stands over the outline P, given in a and w, all along b."""
        D = self.D
        return self._prism([self.at(a, -D, w) for a, w in P], self.b * (2 * D))

    def _leg(self, p, q):
        D = self.D
        return self._face([self.at(p[0], -D, p[1]), self.at(q[0], -D, q[1]), self.at(q[0], D, q[1]), self.at(p[0], D, p[1])])

    def _full(self, cut):
        D = self.D
        self.tool = self._band([(-D, 0), (D, 0), (D, D), (-D, D)])
        self.legs = [self._leg((-D, 0), (D, 0))]

    def _slice(self, cut):
        D, e = self.D, 0.02
        self._full(cut)
        self.tool = self.tool.fuse(self._band([(-D, -D), (D, -D), (D, -e), (-D, -e)]))

    def _half(self, cut):
        D, s = self.D, self.side
        self.tool = self._band([(0, 0), (s * D, 0), (s * D, D), (0, D)])
        self.legs = [self._leg((0, 0), (s * D, 0))]
        if self.straight:
            self.walls = [0.0]
        else:
            self.legs.append(self._leg((0, 0), (0, D)))

    def _line(self, cut, least):
        L = [(float(a), float(w)) for a, w in cut.get("line") or []]
        if len(L) < least:
            raise ValueError("Kesit çizgisi eksik")
        if L[0][0] > L[-1][0]:
            L.reverse()
        return L

    def _step(self, cut):
        D, L = self.D, self._line(cut, 4)
        if any(q[0] < p[0] - 1e-6 for p, q in zip(L, L[1:])) or any(abs(p[1] - q[1]) > 1e-6 and abs(p[0] - q[0]) > 1e-6 for p, q in zip(L, L[1:])):
            raise ValueError("Kademeli kesitin çizgisi yalnız dik köşelerle ilerleyebilir, geri dönemez")
        L[0], L[-1] = (-D, L[0][1]), (D, L[-1][1])
        self.tool = self._band([*L, (D, D), (-D, D)])
        self.legs = [self._leg(p, q) for p, q in zip(L, L[1:]) if q[0] - p[0] > 1e-6]
        self.steps = [(p, q) for p, q in zip(L, L[1:]) if q[0] - p[0] > 1e-6]
        self.walls = [p[0] for p, q in zip(L, L[1:]) if abs(p[1] - q[1]) > 1e-6]

    def _aligned(self, cut):
        D, L = self.D, self._line(cut, 3)
        c = L[1]
        self.pieces, self.legs, self.walls, self.corner, self.turns = [], [], [c[0]], c, []
        for end, s in ((L[0], -1), (L[2], 1)):
            t = (end[0] - c[0], end[1] - c[1])
            k = math.hypot(*t)
            if k < 1e-6 or t[0] * s < 1e-6 * k:
                raise ValueError("Döndürülmüş kesitin iki kolu köşenin iki yanına uzanmalı")
            t = (t[0] / k, t[1] / k)
            m = (-s * t[1], s * t[0])  # towards the viewer
            far = (c[0] + D * t[0], c[1] + D * t[1])
            back = [(p[0] - 2 * D * m[0], p[1] - 2 * D * m[1]) for p in (far, c)]
            fore = [(p[0] + 2 * D * m[0], p[1] + 2 * D * m[1]) for p in (far, c)]
            turn = math.degrees(math.atan2(t[1] * s, t[0] * s))
            mid = self.at(c[0], 0, c[1])
            self.turns.append((s, math.radians(turn)))
            spin = (lambda q, g=turn, z=mid: q.rotate(z, z + self.n.cross(self.a), g)) if abs(turn) > 1e-9 else (lambda q: q)
            self.pieces.append((self._band([c, far, *back]), self._band([back[1], back[0], fore[0], fore[1]]), spin))
            self.legs.append(self._leg(c, far))

    def _local(self, cut):
        P = [(float(u), float(v)) for u, v in cut.get("loop") or []]
        P = [p for i, p in enumerate(P) if math.dist(p, P[i - 1]) > 1e-6]
        ring = Polygon(P) if len(P) > 2 else None
        if ring is None or not ring.is_valid or ring.area < 1e-6:
            raise ValueError("Kısmi kesitin sınırı kendini kesmeyen kapalı bir eğri olmalı")
        W = [self.o + self.x * u + self.y * v for u, v in P]
        self.tool, self.legs = self._prism(W, self.n * self.D), [self._face(W)]
        c = (self.o.dot(self.x), self.o.dot(self.y))
        self.edge = [{"t": "line", "p1": [p[0] + c[0], p[1] + c[1]], "p2": [q[0] + c[0], q[1] + c[1]]} for p, q in zip(P, [*P[1:], P[0]])]
        self.inside = Polygon([(u + c[0], v + c[1]) for u, v in P])

    def cut(self, s, whole=False):
        """→ (what is left of the body or None, [cut faces], as they lie in the view)."""
        if self.pieces:
            kept, faces = [], []
            for (own, side, spin), leg in zip(self.pieces, self.legs):
                r = s.intersect(side if whole else own)
                if r.Solids() or r.Faces():
                    kept.append(spin(r))
                if not whole:
                    faces.append([spin(f) for f in leg.intersect(s).Faces()])
            return (cq.Compound.makeCompound(kept) if kept else None), faces
        if whole:
            return s, []
        rest = s.cut(self.tool)
        return (rest if rest.Solids() or rest.Faces() else None), [leg.intersect(s).Faces() for leg in self.legs]

    def beyond(self, corners):
        """The body lies all in front of the section, given by the corners of its box: nothing of it is shown even when it is not to be cut."""
        return self.kind in ("full", "slice") and min((q - self.o).dot(self.n) for q in corners) >= 1e-6

    def zones(self, x, y):
        """The places of the view that are cut each in their own way: [(outline on the view or None for all, point of the plane or None, how a thread is turned there)]"""
        same, D = (lambda q: q), self.D
        if self.kind in ("full", "slice"):
            return [(None, self.o, same)]
        if not self.straight:
            return [(None, None, same)]
        way = lambda p: (p.dot(x), p.dot(y))  # noqa: E731
        strip = lambda p, q: Polygon([way(self.at(a, b, 0)) for a, b in ((p, -D), (q, -D), (q, D), (p, D))]).buffer(0)  # noqa: E731
        if self.kind == "half":
            s = self.side
            return [(strip(0, s * D), self.o, same), (strip(0, -s * D), None, same)]
        if self.kind == "step":
            return [(strip(p[0], q[0]), self.at(0, 0, p[1]), same) for p, q in self.steps]
        if self.kind == "local":
            return [(self.inside, self.o, same), (Polygon([(-D * 9, -D * 9), (D * 9, -D * 9), (D * 9, D * 9), (-D * 9, D * 9)]).difference(self.inside), None, same)]
        c, w = self.corner

        def turn(g):
            def spin(v):
                a, b, k = v.dot(self.a), v.dot(self.b), v.dot(self.n)
                return self.a * (a * math.cos(g) + k * math.sin(g)) + self.b * b + self.n * (k * math.cos(g) - a * math.sin(g))

            return lambda q: {**q, "o": (spin(_v(q["o"]) - self.at(c, 0, w)) + self.at(c, 0, w)).toTuple(), "dir": spin(_v(q["dir"])).toTuple()}

        return [(strip(c, c + s * D), self.at(c, 0, w), turn(g)) for s, g in self.turns]

    def loops(self, faces, x, y, outline):
        """The outlines to be hatched of one body; parts that meet at a jump of the cut become one."""
        by = [[[[_r(q.dot(x)), _r(q.dot(y))] for q in outline(w)] for w in (f.outerWire(), *f.innerWires())] for L in faces for f in L]
        if not self.walls or len(by) < 2:
            return [w for f in by for w in f]
        G = unary_union([Polygon(f[0], f[1:]).buffer(0) for f in by if len(f[0]) > 2])
        return [[list(p) for p in list(r.coords)[:-1]] for g in getattr(G, "geoms", [G]) if g.geom_type == "Polygon" for r in (g.exterior, *g.interiors)]

    def clean(self, lines, faces, x, y):
        """Lines without the ones that only the jump of the cut makes. Where material ends on one side of it, its end stays."""
        if not self.walls or not self.straight:
            return lines
        a, b = (0, 1) if abs(self.a.dot(x)) > 0.5 else (1, 0)
        way = 1 if self.a.dot(x if a == 0 else y) > 0 else -1  # the view may stand on its head
        out = lines
        for wall in self.walls:
            c, stay = way * (self.o.dot(self.a) + wall), []
            if self.kind == "step":
                sides = []
                for d in (-1, 1):
                    I = []
                    for P in faces:
                        g = P.intersection(LineString([(c + d * 1e-3, -1e6), (c + d * 1e-3, 1e6)] if a == 0 else [(-1e6, c + d * 1e-3), (1e6, c + d * 1e-3)]))
                        I += [(q.bounds[b], q.bounds[b + 2]) for q in getattr(g, "geoms", [g]) if not q.is_empty and q.length > 0]
                    sides.append(unary_union([LineString([(p, 0), (q, 0)]) for p, q in I]))
                d = sides[0].symmetric_difference(sides[1])
                stay = [(q.bounds[0], q.bounds[2]) for q in getattr(d, "geoms", [d]) if not q.is_empty and q.length > 0.01]
            L = []
            for s in out:
                if s["t"] != "line" or abs(s["p1"][a] - c) > 2e-3 or abs(s["p2"][a] - c) > 2e-3:
                    L.append(s)
                    continue
                lo, hi = sorted((s["p1"][b], s["p2"][b]))
                for p, q in stay:
                    p, q = max(p, lo), min(q, hi)
                    if q - p > 0.01:
                        L.append({"t": "line", "p1": [_r(c), _r(p)] if a == 0 else [_r(p), _r(c)], "p2": [_r(c), _r(q)] if a == 0 else [_r(q), _r(c)]})
            out = L
        return out
