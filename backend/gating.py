"""The metal round a pressure die casting: gates, runners, overflows and the biscuit, and the halves of a die with several castings side by side.

The shapes come from the calculation as simple pieces, in the place of the first casting: z = 0 is the parting plane."""
import cadquery as cq

from kernel import Body, boolean


def _face(P, z):
    return cq.Face.makeFromWires(cq.Wire.makePolygon([cq.Vector(float(x), float(y), float(z)) for x, y in P], close=True))


def piece(q):
    """{t: "prism", P, z, h, taper} a drawn outline, h below 0: downwards; {t: "cyl", c, r, z, h}; {t: "cone", c, r1, r2, z, h}; {t: "loft", A, B} between two outlines in space."""
    if q["t"] == "prism":
        return cq.Solid.extrudeLinear(_face(q["P"], q.get("z") or 0), cq.Vector(0, 0, float(q["h"])), float(q.get("taper") or 0))
    if q["t"] == "cyl":
        return cq.Solid.makeCylinder(float(q["r"]), float(q["h"]), cq.Vector(float(q["c"][0]), float(q["c"][1]), float(q.get("z") or 0)))
    if q["t"] == "cone":
        return cq.Solid.makeCone(float(q["r1"]), float(q["r2"]), float(q["h"]), cq.Vector(float(q["c"][0]), float(q["c"][1]), float(q.get("z") or 0)))
    if q["t"] == "loft":
        return cq.Solid.makeLoft([cq.Wire.makePolygon([cq.Vector(*map(float, p)) for p in P], close=True) for P in (q["A"], q["B"])], True)
    raise ValueError("Yolluk parçası anlaşılamadı")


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
