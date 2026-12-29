"""Reads a bar with the same section all along, for its extrusion die: the curves of the section and the length."""
import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane

import drawing2d
from kernel import face_normal


def read(st, p):
    """{curves, L}: the section flat in XY, its longest straight side along X, and how long the bar is"""
    solids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (solids[0] if len(solids) == 1 else None)
    if bid not in st.bodies:
        raise ValueError("Profil seçilmemiş")
    body = st.bodies[bid]
    V, best = body.cq().Volume(), None
    corners = [q.Center() for q in body.cq().Vertices()]
    for f, _ in body.faces():
        if BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane:
            continue
        n, c = face_normal(f)
        L = max((abs((q - c).dot(n)) for q in corners), default=0)
        if L > 1e-3 and abs(cq.Face(f).Area() * L / V - 1) < 2e-3 and (best is None or L > best[0]):
            best = (L, cq.Face(f), n, c)
    if best is None:
        raise ValueError("Bu parçanın kesiti boyunca aynı değil. Ekstrüzyon kalıbı için profilin delinmemiş, düz kesilmiş hâlini kullanın")
    L, f, n, c = best
    lines = [e for e in f.Edges() if e.geomType() == "LINE"]
    x = max(lines, key=lambda e: e.Length()).tangentAt(0) if lines else None
    if x is not None and min(x.toTuple(), key=lambda v: -abs(v)) < 0:
        x = -x
    flat = cq.Plane(c, x, n).toLocalCoords(f)
    return {"curves": [q for q in (drawing2d.flat(e.wrapped) for e in flat.Edges()) if q], "L": round(L, 4)}
