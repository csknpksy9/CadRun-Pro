"""Reads a drawn or formed sheet part with a flat rim, for the die that trims this rim: the part is laid with the open side of the rim at z = 0
and everything that was formed below it."""
import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane

import mouldpart
from kernel import Body, face_normal
from molds import box_of

NOT = "Parçada çevreyi dolaşan düz bir flanş bulunamadı. Flanşsız kapların ağzı bu kalıpla kesilmez"


def inside(P, q):
    """Whether a point lies in a closed row of points"""
    odd = False
    for a, b in zip(P, P[1:] + P[:1]):
        if (a[1] > q[1]) != (b[1] > q[1]) and q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]:
            odd = not odd
    return odd


def apart(P, Q):
    """The least distance from the points of one closed row to the sides of another"""
    P, a = np.array(P, float), np.array(Q, float)
    d = np.roll(a, -1, axis=0) - a
    q = P[:, None] - a[None]
    t = np.clip((q * d).sum(axis=2) / np.maximum((d * d).sum(axis=1), 1e-12), 0, 1)
    return float(np.linalg.norm(q - t[..., None] * d, axis=2).min())


def box(P):
    return min(q[0] for q in P), min(q[1] for q in P), max(q[0] for q in P), max(q[1] for q in P)


def rim(body):
    """(face, normal) of the flat face that has all of the part behind it and the largest outline"""
    V, best = body.cq().tessellate(0.1)[0], None
    for f, _ in body.faces():
        if BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane:
            continue
        n, c = face_normal(f)
        if any((q - c).dot(n) > 1e-3 for q in V):
            continue
        area = cq.Face.makeFromWires(cq.Face(f).outerWire()).Area()
        if best is None or area > best[0] * (1 + 1e-6):
            best = area, f, n
    if best is None:
        raise ValueError(NOT)
    return best[1:]


def read(st, p):
    """{outline: of the rim, wells: outlines of what hangs under it, holes: in the rim, S: thickness, depth, V}, and the part in its place"""
    solids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (solids[0] if len(solids) == 1 else None)
    if bid not in st.bodies:
        raise ValueError("Flanşı kesilecek parça seçilmemiş")
    face, n = rim(st.bodies[bid])
    b = cq.Face(face).BoundingBox()
    x = cq.Vector(1, 0, 0) if abs(n.x) < 0.9 else cq.Vector(0, 1, 0)
    shape = st.bodies[bid].cq().moved(cq.Plane(origin=b.center.toTuple(), xDir=(x - n * x.dot(n)).normalized().toTuple(), normal=n.toTuple()).location.inverse)
    body = Body(shape.wrapped, fid="p")
    under = []  # the other side of the sheet
    for f, _ in body.faces():
        if BRepAdaptor_Surface(f).GetType() == GeomAbs_Plane:
            m, c = face_normal(f)
            if m.z < -1 + 1e-6 and c.z < -0.05:
                under.append(-c.z)
    if not under:
        raise ValueError(NOT)
    S, q = min(under), box_of(shape)
    if S > 6.01:
        raise ValueError(NOT)
    loops = sorted(mouldpart.wires(shape, -S / 2, 49), key=lambda P: -abs(sum(a[0] * c[1] - a[1] * c[0] for a, c in zip(P, P[1:] + P[:1]))))
    outline, flat = loops[0], box(loops[0])
    if q.xmin < flat[0] - 0.05 or q.ymin < flat[1] - 0.05 or q.xmax > flat[2] + 0.05 or q.ymax > flat[3] + 0.05:
        raise ValueError(NOT)
    depth = -q.zmin
    if depth < S + 0.2:
        raise ValueError("Parça düz; çevresi KESMEKALIBI ile kesilir")
    cuts = [mouldpart.wires(shape, -S - t * (depth - S), 25) for t in (min(0.02 / (depth - S), 0.1), 0.25, 0.5, 0.75, 0.95)]
    wells = [P for P in cuts[0] if not any(P is not o and inside(o, P[0]) for o in cuts[0])]
    if not wells or min(apart(P, outline) for P in wells) < 1:
        raise ValueError(NOT)
    for L in cuts[1:]:
        for P in L:
            if not any(all(a >= w - 0.1 for a, w in zip(box(P)[:2], box(o)[:2])) and all(a <= w + 0.1 for a, w in zip(box(P)[2:], box(o)[2:])) for o in wells):
                raise ValueError("Parça flanşın altında genişliyor; kesme çakısının yuvasına giremez")
    holes = [P for P in loops[1:] if not any(inside(o, P[0]) for o in wells)]
    return {"outline": outline, "wells": wells, "holes": holes, "S": round(S, 4), "depth": round(depth, 4), "V": round(shape.Volume(), 3)}, shape
