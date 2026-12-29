"""The metal round a pressure die casting (gates, runners, overflows, the biscuit) or a forging (flash and gutter), and the halves of a die with several
castings side by side.

The shapes come from the calculation as simple pieces, in the place of the first casting: z = 0 is the parting plane."""
import math

import cadquery as cq

from kernel import Body, boolean


def _face(P, z):
    return cq.Face.makeFromWires(cq.Wire.makePolygon([cq.Vector(float(x), float(y), float(z)) for x, y in P], close=True))


def _arc(P, tol):
    """Whether the points lie on one arc of less than a full turn: they do when the circle through the ends and the middle meets them all
    and does not stand out between two of them: a long straight side is not part of an arc."""
    a, b, c = P[0], P[len(P) // 2], P[-1]
    d = 2 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    if abs(d) < 1e-9:
        return False
    B, C = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2
    m = (a[0] + ((c[1] - a[1]) * B - (b[1] - a[1]) * C) / d, a[1] + ((b[0] - a[0]) * C - (c[0] - a[0]) * B) / d)
    r = math.dist(a, m)
    far = max(math.dist(p, q) for p, q in zip(P, P[1:]))
    return r < 1e4 and all(abs(math.dist(p, m) - r) < tol for p in P) and far * far / (8 * r) < 0.03 + 0.009 * r and sum(math.dist(p, q) for p, q in zip(P, P[1:])) < 5 * r


def rounded(P, z, tol=0.02):
    """The face inside an outline of many points, with arcs drawn wherever at least five of them lie on one"""
    P = [tuple(map(float, p)) for p in P]
    k = max(range(len(P)), key=lambda i: math.dist(P[i - 1], P[i]))  # starts behind the longest side, so that no arc is cut there
    P = P[k:] + P[:k + 1]
    at, E, i = lambda p: cq.Vector(p[0], p[1], z), [], 0
    while i < len(P) - 1:
        j = i + 4
        while j < len(P) and _arc(P[i:j + 1], tol):
            j += 1
        j -= 1
        if j >= i + 4:
            E.append(cq.Edge.makeThreePointArc(at(P[i]), at(P[(i + j) // 2]), at(P[j])))
        else:
            j = i + 1
            E.append(cq.Edge.makeLine(at(P[i]), at(P[j])))
        i = j
    return cq.Face.makeFromWires(cq.Wire.assembleEdges(E))


def piece(q):
    """{t: "prism", P, z, h, taper, round} a drawn outline, h below 0: downwards, round: see rounded; {t: "cyl", c, r, z, h}; {t: "cone", c, r1, r2, z, h}; {t: "loft", A, B} between
    two outlines in space; {t: "post", c, r1, r2, y, h} a cone or cylinder that stands upright in a die that is filled standing, along Y from y: c = [x, z]. `inner`, another piece: what is left out of this one."""
    if q.get("inner"):
        return piece({**q, "inner": None}).cut(piece(q["inner"]))
    z = float(q.get("z") or 0)
    if q["t"] == "prism":
        return cq.Solid.extrudeLinear((rounded if q.get("round") else _face)(q["P"], z), cq.Vector(0, 0, float(q["h"])), float(q.get("taper") or 0))
    if q["t"] == "cyl":
        return cq.Solid.makeCylinder(float(q["r"]), float(q["h"]), cq.Vector(float(q["c"][0]), float(q["c"][1]), z))
    if q["t"] == "cone":
        return cq.Solid.makeCone(float(q["r1"]), float(q["r2"]), float(q["h"]), cq.Vector(float(q["c"][0]), float(q["c"][1]), z))
    if q["t"] == "post":
        o, (r1, r2) = cq.Vector(float(q["c"][0]), float(q["y"]), float(q["c"][1])), (float(q["r1"]), float(q["r2"]))
        return cq.Solid.makeCylinder(r1, float(q["h"]), o, cq.Vector(0, 1, 0)) if abs(r1 - r2) < 1e-6 else cq.Solid.makeCone(r1, r2, float(q["h"]), o, cq.Vector(0, 1, 0))
    if q["t"] == "loft":
        return cq.Solid.makeLoft([cq.Wire.makePolygon([cq.Vector(*map(float, p)) for p in P], close=True) for P in (q["A"], q["B"])], True)
    raise ValueError("Yolluk parçası anlaşılamadı")


def posed(shape, flip, z, turn=0):
    """The part turned over, turned round by `turn` degrees and moved up by z"""
    if flip:
        shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 180))
    if turn:
        shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), turn))
    return shape.moved(cq.Location(cq.Vector(0, 0, z)))


def system(L, fid):
    """All pieces as one body, without those marked `cut`: steel that stands in the metal"""
    B = [(Body(piece(q).wrapped, fid=f"{fid}/y{i}"), q.get("cut")) for i, q in enumerate(L)]
    metal, steel = [b for b, c in B if not c], [b for b, c in B if c]
    body = metal[0] if len(metal) == 1 else boolean("add", metal[0], metal[1:], fid)
    return boolean("cut", body, steel, fid) if steel else body


def beside(body, at, pitch, fid):
    """The body repeated `at` times along Y, joined"""
    if at < 2:
        return body
    more = [Body(body.cq().moved(cq.Location(cq.Vector(0, pitch * i, 0))).wrapped, fid=f"{fid}/n{i}") for i in range(1, at)]
    return boolean("add", body, more, fid)
