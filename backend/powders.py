"""Reads a part for its powder pressing die: straight walls along the press, one level or a hub on a flange, and holes that go right through."""
import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
from OCP.gp import gp_Pnt, gp_Vec

import drawing2d
from kernel import face_normal

WALLS = "Toz bu parçadan dik çıkmaz: bütün duvarlar pres yönüne paralel, alt ve üst yüzler düz olmalı. Pah, radyus, eğim ve yan delikleri modelden kaldırın"
LEVELS = "Bu parçada ikiden çok basamak var. Kalıp tek kalınlıkta ya da bir flanş ile bir göbekten oluşan parçalar içindir"
BLIND = "Delikler parçayı boydan boya geçmeli; kör ya da kademeli deliği modelden kaldırın"


def straight(face, n):
    """Whether a face runs along n everywhere."""
    a, p, u, v = BRepAdaptor_Surface(face), gp_Pnt(), gp_Vec(), gp_Vec()
    for i in range(7):
        for j in range(5):
            a.D1(a.FirstUParameter() + (a.LastUParameter() - a.FirstUParameter()) * (i + 0.5) / 7, a.FirstVParameter() + (a.LastVParameter() - a.FirstVParameter()) * (j + 0.5) / 5, p, u, v)
            w = u.Crossed(v)
            if w.Magnitude() > 1e-12 and abs(w.X() * n.x + w.Y() * n.y + w.Z() * n.z) > 1e-5 * w.Magnitude():
                return False
    return True


def section(shape, c, n, x):
    """The faces cut out of a body by a plane, laid flat in XY"""
    s = shape.BoundingBox().DiagonalLength * 3
    cut = shape.intersect(cq.Face.makePlane(s, s, c, n))
    flat = cq.Plane(c, x, n)
    return [flat.toLocalCoords(f) for f in cut.Faces()]


def read(st, p):
    """{curves: the wider section with the outline of the hub in it, h: [height of the flange, of the hub or 0], hub: area inside the outline of the hub or 0}"""
    solids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (solids[0] if len(solids) == 1 else None)
    if bid not in st.bodies:
        raise ValueError("Parça seçilmemiş")
    body = st.bodies[bid]
    F = [f for f, _ in body.faces()]
    flats = [(cq.Face(f).Area(), *face_normal(f)) for f in F if BRepAdaptor_Surface(f).GetType() == GeomAbs_Plane]
    best = None
    for n in _axes(flats):
        ends = [(c.dot(n), a, m.dot(n) > 0) for a, m, c in flats if abs(m.dot(n)) > 1 - 1e-9]
        if len(ends) < 2 or not all(straight(f, n) for f in F if not _across(f, n)):
            continue
        size = sum(a for _, a, _ in ends)
        if best is None or size > best[0]:  # the press works along the way in which the part is widest
            best = (size, n, ends)
    if best is None:
        raise ValueError(WALLS)
    _, n, ends = best
    Z = []
    for z, *_ in sorted(ends):
        if not Z or z - Z[-1] > 1e-4:
            Z.append(z)
    if len(Z) > 3:
        raise ValueError(LEVELS)
    shape = body.cq()
    lines = [e for e in shape.Edges() if e.geomType() == "LINE" and abs(e.tangentAt(0).dot(n)) < 1e-6]
    x = max(lines, key=lambda e: e.Length()).tangentAt(0) if lines else cq.Plane(cq.Vector(), None, n).xDir
    cuts = [section(shape, n * ((a + b) / 2), n, x) for a, b in zip(Z, Z[1:])]
    if any(len(f) != 1 for f in cuts):
        raise ValueError(LEVELS)
    H = [b - a for a, b in zip(Z, Z[1:])]
    area = [cq.Face.makeFromWires(f[0].outerWire()).Area() for f in cuts]
    if len(cuts) == 2 and area[1] < area[0]:  # the hub stands on the side of the lower punches
        return read_down(cuts[::-1], H[::-1], area[::-1], True)
    return read_down(cuts, H, area, False)


def read_down(cuts, H, area, over):
    """cuts: from the hub up to the flange; over: the part lies the other way round in the die"""
    def curves(wires):
        return [q for q in (drawing2d.flat(e.wrapped) for w in wires for e in w.Edges()) if q]
    if over:  # seen from the other side
        cuts = [[f[0].mirror("YZ")] for f in cuts]
    wide = cuts[-1][0]
    if len(cuts) == 1:
        return {"curves": curves(wide.Wires()), "h": [round(H[0], 5), 0], "hub": 0}
    low = cuts[0][0]
    holes = [sorted((round(cq.Face.makeFromWires(w).Area(), 3), round(w.Center().x, 2), round(w.Center().y, 2)) for w in f.innerWires()) for f in (low, wide)]
    if any(h not in holes[1] for h in holes[0]) or len(low.innerWires()) != sum(within(low, w) for w in wide.innerWires()):  # the flange may have holes of its own beside the hub
        raise ValueError(BLIND)
    return {"curves": curves([*wide.Wires(), low.outerWire()]), "h": [round(H[1], 5), round(H[0], 5)], "hub": round(area[0], 5)}


def within(low, w):
    """Whether a hole lies inside the outline of the hub."""
    return cq.Solid.extrudeLinear(low.outerWire(), [], cq.Vector(0, 0, 1)).isInside(w.Edges()[0].positionAt(0) + cq.Vector(0, 0, 0.5))


def _across(f, n):
    r = face_normal(f)
    return r is not None and abs(r[0].dot(n)) > 1 - 1e-9


def _axes(flats):
    out = []
    for _, m, _ in sorted(flats, key=lambda q: -q[0]):
        if not any(abs(m.dot(q)) > 1 - 1e-9 for q in out):
            out.append(m if max(m.toTuple(), key=abs) > 0 else -m)
    return out[:24]
