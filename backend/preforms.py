"""The shape of a blocker impression, made out of the finished forging: a little narrower, a little higher and with round edges."""
import math

import cadquery as cq
from OCP.BRepBuilderAPI import BRepBuilderAPI_GTransform
from OCP.BRepTools import BRepTools
from OCP.gp import gp_GTrsf, gp_Mat, gp_XYZ

import features
from kernel import Frame, carry, edges_of_face, solid
from shapes import divided
from surfaces import wide_plane

SHARP = math.cos(math.radians(20))
ONE_BY_ONE = 60  # edges that are tried alone when they cannot be rounded together


def sharp(body):
    """The edges where the skin turns by more than 20°, but those in the parting plane z = 0"""
    out, sides = [], [(f, edges_of_face(f)) for f, _ in body.faces()]
    for e, *_ in body.edges():
        E = cq.Edge(e)
        P = [E.positionAt(t) for t in (0.0, 0.5, 1.0)]
        two = [f for f, L in sides if any(q.IsSame(e) for q in L)]
        if len(two) == 2 and max(abs(p.z) for p in P) > 1e-3 and cq.Face(two[0]).normalAt(P[1]).dot(cq.Face(two[1]).normalAt(P[1])) < SHARP:
            out.append(e)
    return out


def eased(body, r, fid):
    """Sharp edges rounded by r, or by less where that much does not fit. Edges that take none stay as they are."""
    edges = sharp(body)
    for q in (r, 0.6 * r, 0.35 * r):
        if not edges:
            return body
        try:
            return features.filleted(body, edges, q, fid)
        except Exception:  # every error of the kernel is a class of its own
            continue
    for _ in range(min(len(edges), ONE_BY_ONE)):
        for e in sharp(body):
            try:
                body = features.filleted(body, [e], 0.35 * r, fid)
                break
            except Exception:
                continue
        else:
            break
    return body


def scaled(body, k, c, fid):
    """The body made k = [x, y, z] times as large about the point c of the parting plane"""
    t = gp_GTrsf(gp_Mat(k[0], 0, 0, 0, k[1], 0, 0, 0, k[2]), gp_XYZ(c[0] * (1 - k[0]), c[1] * (1 - k[1]), 0))
    BRepTools.Clean_s(body.shape)  # triangles left on it would be taken over for curves they do not fit: the kernel breaks down on them
    b = BRepBuilderAPI_GTransform(body.shape, t, True)
    return carry(b, [], solid(b.Shape()), fid, [(b.ModifiedShape(f), n[0]) for f, n in body.faces()])


class Early:
    """{k: [x, y, z], r, c: [x, y]}: the blocker die. The round edges come first and the scale last, on the finished blocks: scaled
    faces are free ones, and to look for the halves along those takes minutes. {split: 1}: the die of a turned bar."""

    def __init__(self, q, shrink=0):
        self.k = [float(v) for v in q.get("k") or (1, 1, 1)]
        if len(self.k) != 3 or not all(0.5 < v < 2 for v in self.k):
            raise ValueError("Ön dövme biçiminin katsayıları uygun değil")
        self.r, self.split = float(q.get("r") or 0), bool(q.get("split"))
        self.c = [float(v) * (1 + shrink / 100) for v in q.get("c") or (0, 0)]

    def ready(self, body, fid):
        body = eased(body, self.r, fid) if self.r > 0 else body
        return divided(body, [f for f, _ in body.faces()], [wide_plane(Frame((0, 0, 0), (0, 0, 1), (1, 0, 0)), body)], fid) if self.split else body

    def size(self, q):
        """The block that the scale will turn into the wanted one"""
        at = [*self.c, 0]
        return [at[i // 2] + (v - at[i // 2]) / self.k[i // 2] for i, v in enumerate(q)]

    def metal(self, L):
        """The pieces of gating.piece, likewise"""
        (kx, ky, kz), (x, y) = self.k, self.c
        at = lambda p: [x + (float(p[0]) - x) / kx, y + (float(p[1]) - y) / ky]  # noqa: E731
        ways = {"P": lambda P: [at(p) for p in P], "c": at, "inner": lambda q: self.metal([q])[0], **{n: lambda v: float(v) / kz for n in "zh"}, "r": lambda v: float(v) / math.sqrt(kx * ky)}
        return [{n: ways[n](v) if n in ways and v is not None else v for n, v in q.items()} for q in L]

    def done(self, bodies, fid):
        return bodies if self.k == [1, 1, 1] else [scaled(b, self.k, self.c, fid) for b in bodies]
