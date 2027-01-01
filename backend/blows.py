"""Extrusion blow moulds: reads a hollow part (bottle, canister) and cuts the blocks of its mould.

The part is handed back standing in the mould: its axis is +Y with the mouth up, the halves meet at z = 0 and open along z, and the axis of the
mouth is at x = 0. The mould only sees the outer skin, so the hollow is filled first."""
import math

import cadquery as cq
import numpy as np

import evaluate
import kernel
import molds
from kernel import Body, boolean

def box_of(shape):
    return molds.box_of(shape)


LEVELS = 60  # heights at which the outline is measured


def _box(x0, y0, z0, x1, y1, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, cq.Vector(x0, y0, z0))


def filled(body, fid="f"):
    """The part without its hollow, and the hollow itself (None: the part is solid). The mouth, at the largest y, is closed flat."""
    b, m = box_of(body.cq()), 10
    room = Body(_box(b.xmin - m, b.ymin - m, b.zmin - m, b.xmax + m, b.ymax, b.zmax + m).wrapped, fid=f"{fid}/room")
    left = molds.solids(boolean("cut", room, [body], fid), fid, "r")
    inner = [q for q in left if box_of(q.cq()).xmin > b.xmin - m / 2]
    if not inner:
        return body, None
    whole = molds.join([body, *inner], fid)
    solid = max(whole.cq().Solids(), key=lambda s: s.Volume())
    return Body(solid.wrapped, fid=fid), molds.join(inner, fid) if len(inner) > 1 else inner[0]


def _turned(shape, a, d):
    """The shape turned so that a points to +Y and d to +Z."""
    x = a.cross(d)
    plane = cq.Plane(origin=(0, 0, 0), xDir=x.toTuple(), normal=d.toTuple())
    return shape.moved(plane.location.inverse)


def _mouth(shape, a):
    """The section of the part just under its end along a: (area of its hole, whole area). A hollow of the bottom that ends soon is no mouth."""
    s = _turned(shape, a, cq.Vector(0, 0, 1) if abs(a.z) < 0.9 else cq.Vector(1, 0, 0))
    b = box_of(s)
    y = b.ymax - max(0.05, 2e-3 * b.ylen)
    F = s.intersect(cq.Face.makePlane(1e5, 1e5, (0, y, 0), (0, 1, 0))).Faces()
    if len(F) != 1 or len(F[0].innerWires()) != 1:
        return 0, 0
    c = box_of(F[0].innerWires()[0]).center
    deep, _ = evaluate.first_hit(np.array([[c.x, y, c.z]]), np.array([[0, -1.0, 0]]), evaluate.triangles(Body(s.wrapped, fid="m")))
    area = [cq.Face.makeFromWires(w).Area() for w in (F[0].innerWires()[0], F[0].outerWire())]
    return (area[0] if deep[0] > 0.3 * b.ylen else 0), area[1]


def section(shape, y):
    """The section across the axis: [(outer box, inner box or None)]"""
    F = shape.intersect(cq.Face.makePlane(1e5, 1e5, (0, y, 0), (0, 1, 0))).Faces()
    return [(box_of(f.outerWire()), max((box_of(w) for w in f.innerWires()), key=lambda q: q.xlen, default=None), f) for f in F]


def locked(body):
    """The share of the outer skin that would hold the mould (faces that look towards the other half, or that lie behind something), and the share
    that also holds it once the part has yielded sideways by a twentieth of its length: a low dome or a thread springs out, a groove does not."""
    tri, pick = evaluate.triangles(body), np.random.default_rng(1)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    near = pick.choice(len(tri), 300, p=size / size.sum())  # places spread evenly over the skin
    P, N = tri[near].mean(axis=1), n[near] / size[near][:, None]
    diag = float(np.linalg.norm(np.ptp(tri.reshape(-1, 3), axis=0)))
    side = np.where(P[:, 2] >= 0, 1.0, -1.0)
    wrong = (np.abs(P[:, 2]) > 0.02 * diag) & (side * N[:, 2] < -0.02)
    far, _ = evaluate.first_hit(P + N * diag * 2e-3, np.stack([0 * side, 0 * side, side], 1), tri, diag * 1e-5)
    held = np.flatnonzero(wrong | np.isfinite(far))
    free = np.zeros(len(held), bool)
    for step in (0.0125, 0.025, 0.05):
        for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0)):
            if len(held):
                Q = P[held] + np.array(v) * step * float(np.ptp(tri[:, :, 1]))
                free |= ~np.isfinite(evaluate.first_hit(Q, np.stack([0 * side[held], 0 * side[held], side[held]], 1), tri, diag * 1e-5)[0])
    return len(held) / len(P), float((~free).sum()) / len(P)


def read(st, p):
    """What a blow mould needs to know about its part, and the part standing in the mould."""
    from mouldpart import looks  # it needs the feature list, which in turn holds make_blow

    ids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (ids[0] if len(ids) == 1 else None)
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Kalıbı yapılacak katı parça seçilmemiş")
    if len(st.bodies[bid].cq().Solids()) > 1:
        raise ValueError("Parça birden çok ayrı gövdeden oluşuyor; tek gövde seçin")
    whole = st.bodies[bid].cq().Solids()[0]
    ends = [(cq.Vector(*v), f"{s}{k}") for k, w in (("x", (1, 0, 0)), ("y", (0, 1, 0)), ("z", (0, 0, 1))) for s, v in (("", w), ("-", tuple(-c for c in w)))]
    want = str(p.get("dir") or "auto")
    if want != "auto":  # the way the mouth looks
        ends = [e for e in ends if e[1] == want.lstrip("+")]
        if not ends:
            raise ValueError("Ağız yönü anlaşılamadı")
    seen = [(*_mouth(whole, a), a, k) for a, k in ends]
    open_ = [q for q in seen if q[0] > 1]
    if not open_:
        raise ValueError("Parçanın açık ağzı bulunamadı; şişirme kalıbı için bir ucu açık, içi boş parça gerekir")
    hole, _, a, way = min(open_, key=lambda q: q[1])  # a tube is open at both ends: its narrower one is the neck
    if len(open_) > 1 and want == "auto" and any(q[3].strip("-") == way.strip("-") and q[3] != way for q in open_):
        raise ValueError("Parçanın iki ucu da açık; şişirme kalıbında dip kapalı olmalı")
    best = None
    for d in (cq.Vector(1, 0, 0), cq.Vector(0, 1, 0), cq.Vector(0, 0, 1)):
        if abs(d.dot(a)) > 0.5:
            continue
        s = _turned(whole, a, d)
        b = box_of(s)
        out, inside = filled(Body(s.wrapped, fid="p"))
        s = s.moved(cq.Location(cq.Vector(0, 0, -(b.zmin + b.zmax) / 2)))
        out = Body(out.cq().moved(cq.Location(cq.Vector(0, 0, -(b.zmin + b.zmax) / 2))).wrapped, fid="p")
        stuck, hard = locked(out)
        rank = (round(hard, 3), round(stuck, 2), b.zlen)  # the halves meet across the wider side
        if best is None or rank < best[0]:
            best = (rank, s, out, inside)
    (hard, stuck, _), s, out, inside = best
    if inside is None:
        raise ValueError("Parçanın içi boş değil")
    if stuck > 0.15 or hard >= 0.01:
        raise ValueError("Parçanın yanlarında iki yarım kalıbın da bırakmadığı girinti var; iki parçalı şişirme kalıbı kurulamaz")
    b = box_of(s)
    top = section(s, b.ymax - max(0.05, 2e-3 * b.ylen))[0]
    x = (top[1].xmin + top[1].xmax) / 2
    move = cq.Location(cq.Vector(-x, -b.ymin, 0))
    s, out = s.moved(move), out.cq().moved(move)
    b = box_of(s)
    if abs((top[1].zmin + top[1].zmax) / 2) > 0.02 * b.zlen:
        raise ValueError("Ağız, parçanın orta düzleminde değil; kalıp ortadan ikiye ayrılamıyor")
    rows = []
    for i in range(LEVELS + 1):
        y = min(max(b.ylen * i / LEVELS, 2e-3 * b.ylen), b.ylen * (1 - 1e-3))
        S = section(s, y)
        if not S:
            continue
        o = [min(q[0].xmin for q in S), max(q[0].xmax for q in S), min(q[0].zmin for q in S), max(q[0].zmax for q in S)]
        i1 = S[0][1] if len(S) == 1 else None
        round_ = max((cq.Face.makeFromWires(q[2].outerWire()).outerWire().Length() for q in S), default=0)
        rows.append([round(v, 3) for v in (y, *o, min(i1.xlen, i1.zlen) if i1 else 0, round_)])
    xs, ys, zl, zh, *_ = looks(Body(out.wrapped, fid="p"), 40)
    hollow = float(inside.cq().Volume())
    return {
        "box": [round(v, 4) for v in (b.xmin, b.ymin, b.zmin, b.xmax, b.ymax, b.zmax)], "V": round(s.Volume(), 3), "A": round(out.Area(), 3), "hold": round(hollow, 3),
        "s": round(s.Volume() / out.Area(), 3),
        "proj": round(float(np.isfinite(zh).sum()) * float((xs[1] - xs[0]) * (ys[1] - ys[0])), 1), "bore": round(min(top[1].xlen, top[1].zlen), 3), "neck": round(min(top[0].xlen, top[0].zlen), 3),
        "rows": rows, "holes": handles(out), "stuck": round(stuck, 3), "way": way,
    }, s


def _pocket(face, q, land, deep, fid):
    """The room for the flash: a rectangle in the parting plane without the part and the pinching edge round it. The edge falls away at 45°."""
    x0, y0, x1, y1 = q
    slab = Body(_box(x0, y0, -1e-3, x1, y1, deep).wrapped, fid=f"{fid}/p")
    keep = []
    # only the outline near the pocket matters: the sloped edge of a whole bottle takes ten times as long
    m = land + deep + 2
    near = cq.Face.makePlane(x1 - x0 + 2 * m, y1 - y0 + 2 * m, ((x0 + x1) / 2, (y0 + y1) / 2, 0), (0, 0, 1))
    for f in face.intersect(near).Faces():
        w = f.outerWire().offset2D(land, "arc")
        for k in w:
            up = cq.Face.makeFromWires(k)
            try:
                s = cq.Solid.extrudeLinear(up, cq.Vector(0, 0, deep + 1), -45)
                if not s.isValid() or s.Volume() < up.Area() * deep:
                    raise ValueError
            except Exception:  # an outline whose slope folds over itself keeps an upright edge
                s = cq.Solid.extrudeLinear(up, cq.Vector(0, 0, deep + 1))
            low = cq.Solid.extrudeLinear(up, cq.Vector(0, 0, -1))
            keep += [Body(c.wrapped, fid=f"{fid}/k{len(keep) + i}") for i, c in enumerate((s, low))]
    room, more = boolean("cut", slab, keep, fid), []
    for f in face.Faces():  # the flash inside a handle has room of its own
        for w in f.innerWires():
            b = w.BoundingBox()
            if not (x0 <= b.xmin and b.xmax <= x1 and y0 <= b.ymin and b.ymax <= y1):
                continue
            for k in _within(w, land):
                up = cq.Face.makeFromWires(k)
                t = min(45, 0.8 * math.degrees(math.atan(min(box_of(k).xlen, box_of(k).ylen) / 2 / deep)))
                try:
                    s = cq.Solid.extrudeLinear(up, cq.Vector(0, 0, deep), t)
                    if not s.isValid() or not 0 < s.Volume() < up.Area() * deep:
                        raise ValueError
                except Exception:
                    s = cq.Solid.extrudeLinear(up, cq.Vector(0, 0, deep))
                more.append(Body(s.moved(cq.Location(cq.Vector(0, 0, -1e-3))).wrapped, fid=f"{fid}/h{len(more)}"))
    return (boolean("add", room, more, fid) if room else molds.join(more, fid)) if more else room


def _within(wire, d):
    """The outline of a hole drawn in by d; nothing when no room is left"""
    try:
        return [w for w in wire.offset2D(-d, "arc") if cq.Face.makeFromWires(w).Area() < cq.Face.makeFromWires(wire).Area()]
    except Exception:  # every error of the kernel is a class of its own
        return []


def handles(shape):
    """The openings of handles in the parting plane z = 0: [[x0, y0, x1, y1, length of the rim]]"""
    face = shape.intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, 0), (0, 0, 1)))
    out = []
    for f in face.Faces():
        for w in f.innerWires():
            b = box_of(w)
            out.append([round(v, 3) for v in (b.xmin, b.ymin, b.xmax, b.ymax, w.Length())])
    return out


def make_blow(st, fid, p):
    """One block of a blow mould, lying with its parting face at z = 0. size: [x0, x1, y0, y1, thick]; at: the x of each cavity; side: 1 for the half
    at +z, -1 for the other one (turned over about the axis); keep: "part" for the part in its hot size; pockets: [x0, y0, x1, y1] about each cavity,
    deep and land: see _pocket."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Kalıbı yapılacak katı parça seçilmemiş")
    part = molds.shrunk(st.bodies[bid], float(p.get("shrink") or 0), cq.Vector(0, 0, 0), fid)
    if p.get("keep") == "part":
        made = part
    else:
        out, _ = filled(part, fid)
        shape = out.cq()
        if float(p.get("side") or 1) < 0:
            shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 1, 0), 180))
        x0, x1, y0, y1, t = (float(v) for v in p["size"])
        made = Body(_box(x0, y0, 0, x1, y1, t).wrapped, fid=fid)
        face = shape.intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, 0), (0, 0, 1)))
        land, deep = float(p.get("land") or 0.3), float(p.get("deep") or 1)
        rooms = [_pocket(face, [float(v) for v in q], land, deep, f"{fid}/q{j}") for j, q in enumerate(p.get("pockets") or [])]
        tools = []
        for i, x in enumerate(p.get("at") or [0]):
            go = cq.Location(cq.Vector(float(x), 0, 0))
            tools.append(Body(shape.moved(go).wrapped, fid=f"{fid}/c{i}"))
            for j, room in enumerate(rooms):
                tools += [Body(room.cq().moved(go).wrapped, fid=f"{fid}/r{i}{j}")] if room else []
        made = boolean("cut", made, tools, fid)
        if made is None:
            raise ValueError("Parça kalıp bloğunu bütünüyle kaplıyor; bloğu büyütün")
        S = molds.solids(made, fid, "s")
        made = max(S, key=lambda s: s.volume()) if len(S) > 1 else made
    st.bodies[fid] = made
    st.tools[fid] = ([made], "new", None)
    if p.get("hide"):
        st.bodies.pop(bid, None)
