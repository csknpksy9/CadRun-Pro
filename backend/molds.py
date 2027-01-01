"""Mould halves round a part, and cores taken out of them.

A place of the block belongs to the half that can leave it: what lies over the part goes with the upper half, what lies under
it with the lower one. Beside the part the two meet at the parting height, and in a hole at the lower rim of that hole. What
can leave neither way is held by the part and becomes a slide of its own.
"""
import math

import cadquery as cq
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Defeaturing
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane, GeomAbs_Sphere, GeomAbs_Torus
from OCP.gp import gp_Vec
from OCP.TopoDS import TopoDS_Solid

import evaluate
import features
import gating
import preforms
import stepped
from kernel import Body, Frame, boolean, carry, face_center, listed, solid
from shapes import divided
from surfaces import wide_plane

FLAT = 1e-3  # sine of the angle below which a face counts as standing along the pull
WALL = 0.35  # and as a wall, whose openings are side holes: up to 20 degrees of draft


def leaning(face, d):
    """(least, greatest) of the slope of a face against the pull."""
    f, S = cq.Face(face), []
    pts, _ = f.tessellate(max(0.01, f.BoundingBox().DiagonalLength / 200), 0.1)
    for q in pts:
        try:
            S.append(f.normalAt(q).dot(d))
        except Exception:  # the tip of a cone has no normal
            continue
    return (min(S), max(S)) if S else (0, 0)


def crossing(face, d):
    """The plane that parts a round face into the side that looks up and the side that looks down, or None."""
    s = BRepAdaptor_Surface(face)
    t = s.GetType()
    if t == GeomAbs_Sphere:
        return Frame(cq.Vector(s.Sphere().Location()).toTuple(), d.toTuple())
    if t == GeomAbs_Torus:
        a = s.Torus().Axis()
        n = cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
        return Frame(cq.Vector(a.Location()).toTuple(), d.toTuple()) if abs(n.dot(d)) > 1 - 1e-6 else None
    if t == GeomAbs_Cylinder:
        a = s.Cylinder().Axis()
        n = cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
        m = d - n * d.dot(n)
        return Frame(cq.Vector(a.Location()).toTuple(), m.normalized().toTuple()) if m.Length > 1e-6 else None
    return None


def parted(body, d, fid):
    """The body with every round face cut where it turns away from the pull; (body, up faces, down faces)"""
    for f, _ in list(body.faces()):
        lo, hi = leaning(f, d)
        if lo < -FLAT and hi > FLAT:
            fr = crossing(f, d)
            if fr is None:
                raise ValueError("Bir yüz çekme yönünde hem yukarı hem aşağı bakıyor; önce AYIRMAÇİZGİSİ ile o yüzü bölün")
            here = next((g for g, _ in body.faces() if math.dist(face_center(g), face_center(f)) < 1e-6), None)
            if here is not None:
                body = divided(body, [here], [wide_plane(fr, body)], fid)
    up, down = [], []
    for f, _ in body.faces():
        lo, hi = leaning(f, d)
        if hi > FLAT and lo < -FLAT:
            raise ValueError("Bir yüz çekme yönünde hem yukarı hem aşağı bakıyor; önce AYIRMAÇİZGİSİ ile o yüzü bölün")
        if hi > FLAT:
            up.append(f)
        elif lo < -FLAT:
            down.append(f)
    return body, up, down


def swept(faces, v, fid):
    out = []
    for f in faces:
        b = BRepPrimAPI_MakePrism(f, gp_Vec(*v.toTuple()))
        out.append(Body(solid(b.Shape()), fid=fid, tag="w"))
    return out


def levels(body, fr):
    """The heights at which the part has level edges."""
    Z = set()
    for e, *_ in body.edges():
        q = [fr.local(cq.Vector(*p))[2] for p in evaluate.drawn(e, 12)]
        if max(q) - min(q) < 1e-5:
            Z.add(round(sum(q) / len(q), 5))
    return sorted(Z)


def shadow(faces):
    """The area inside the outer edges of faces in one plane; one that lies in the hollow of another does not count again."""
    own = sorted((cq.Face.makeFromWires(f.outerWire()) for f in faces), key=lambda f: -f.Area())
    out = []
    for f in own:
        p = f.outerWire().positionAt(0)
        if all(g.distance(cq.Vertex.makeVertex(*p.toTuple())) > 1e-6 for g in out):
            out.append(f)
    return sum(f.Area() for f in out)


def parting_height(body, fr):
    """The level edge around which the part is widest."""
    Z, best = levels(body, fr), None
    lo, hi = (f([fr.local(q)[2] for q in body.cq().tessellate(0.1)[0]]) for f in (min, max))
    for z in Z:
        area = 0
        for eps in (-1e-3, 1e-3):
            if lo < z + eps < hi:
                cut = body.cq().intersect(cq.Face.makePlane(1e5, 1e5, fr.at(0, 0, z + eps), fr.n))
                area = max(area, shadow(cut.Faces()))
        if best is None or area > best[1] * (1 + 1e-4):
            best = (z, area)
    return best[0] if best else (lo + hi) / 2


def solids(body, fid, tag):
    out = []
    for i, s in enumerate(body.cq().Solids() if body else []):
        b = Body(s.wrapped, fid=f"{fid}/{tag}{i}")
        for k, (f, _) in enumerate(list(b.faces())):
            b.names[k] = body.names_of(f) or b.names[k]
        out.append(b)
    return out


def box(fr, u0, u1, v0, v1, z0, z1, fid):
    f = cq.Face.makeFromWires(cq.Wire.makePolygon([fr.at(u, v, z0) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], close=True))
    b = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(fr.n * (z1 - z0)).toTuple()))
    return carry(b, [], solid(b.Shape()), fid, [(b.FirstShape(), f"{fid}/low"), (b.LastShape(), f"{fid}/high")])


def join(parts, fid):
    return parts[0] if len(parts) == 1 else boolean("add", parts[0], parts[1:], fid) if parts else None


def shrunk(body, percent, about, fid):
    """The part made larger by what the material loses when it cools, seen from a fixed point."""
    if not -20 < percent < 50:
        raise ValueError("Çekme payı yüzde -20 ile 50 arasında olmalı")
    t = body.cq().moved(cq.Location(about * -1)).scale(1 + percent / 100).moved(cq.Location(about))
    return Body(t.wrapped, dict(enumerate([n for _, n in body.faces()], 1)), fid)


def rims(face, d):
    """The closed openings inside a face: each a list of edges. On a tube the seam can run through one, which then has no wire of its own."""
    wire = face.outerWire()
    seams = {e.hashCode() for e in wire.Edges() if BRep_Tool.IsClosed_s(e.wrapped, face.wrapped)}
    out = [w.Edges() for w in face.innerWires()]
    if not seams or face.geomType() != "CYLINDER":
        return out
    axis = cq.Vector(BRepAdaptor_Surface(face.wrapped).Cylinder().Axis().Location())
    x = cq.Vector(1, 0, 0) if abs(d.x) < 0.9 else cq.Vector(0, 1, 0)
    x = (x - d * x.dot(d)).normalized()
    y = d.cross(x)
    loops = []
    for e in (e for e in wire.Edges() if e.hashCode() not in seams):  # edges that touch one another make a loop
        ends = {v.hashCode() for v in e.Vertices()}
        near = [q for q in loops if q[1] & ends]
        loops = [q for q in loops if not q[1] & ends] + [([e, *(k for q in near for k in q[0])], ends.union(*(q[1] for q in near)))]
    for L, _ in loops:
        A = [math.atan2((q - axis).dot(y), (q - axis).dot(x)) % (2 * math.pi) for e in L for q in e.positions([k / 12 for k in range(13)])]
        A.sort()
        if max((b - a for a, b in zip(A, [*A[1:], A[0] + 2 * math.pi])), default=0) > math.radians(40):  # it does not run round the tube
            out.append(L)
    return out


def openings(body, d):
    """Groups of faces behind the closed openings in walls that stand along the pull: side holes, windows and recesses."""
    edges, wires = {}, []
    faces = [cq.Face(f) for f, _ in body.faces()]
    for i, f in enumerate(faces):
        for e in f.Edges():
            edges.setdefault(e.hashCode(), set()).add(i)
    upright = {i for i, f in enumerate(faces) if max(abs(c) for c in leaning(f.wrapped, d)) < WALL}
    for i in upright:
        wires += [(i, w) for w in rims(faces[i], d)]
    out, seen = [], set()
    for i, w in wires:
        group, rim = set(), {i}
        todo = [j for e in w for j in edges[e.hashCode()] if j != i]
        while todo:  # as far as the faces reach, but not over the rim of another opening
            j = todo.pop()
            if j in group:
                continue
            group.add(j)
            for e in faces[j].Edges():
                for n in edges[e.hashCode()] - group:
                    if any(e.hashCode() == q.hashCode() for k, v in wires if k == n for q in v):
                        rim.add(n)
                    elif n not in rim:
                        todo.append(n)
        if group and not group & (seen | upright & rim) and len(group) < len(faces) / 2:
            out.append([faces[j].wrapped for j in sorted(group)])
        seen |= group
    return out


def bared(part, gone):
    """The part without some faces, where the openings they leave are inner outlines of other faces and only these outlines have to go;
    None where it is not so simple."""
    edge = {e.hashCode() for f in gone for e in cq.Face(f).Edges()}
    b, S = BRep_Builder(), cq.Shape.cast(part.shape).Solids()
    if len(S) != 1 or len(S[0].Shells()) != 1:
        return None
    shell = S[0].Shells()[0].wrapped
    new = shell.EmptyCopied()
    for f in cq.Shape.cast(shell).Faces():
        if any(f.wrapped.IsSame(g) for g in gone):
            continue
        keep = [w for w in f.innerWires() if not all(e.hashCode() in edge for e in w.Edges())]
        if any(e.hashCode() in edge for w in [f.outerWire(), *keep] for e in w.Edges()):
            return None
        if len(keep) < len(f.innerWires()):
            plain = f.wrapped.EmptyCopied()
            for w in [f.outerWire(), *keep]:
                b.Add(plain, w.wrapped)
            b.Add(new, plain)
        else:
            b.Add(new, f.wrapped)
    new.Closed(True)
    whole = TopoDS_Solid()
    b.MakeSolid(whole)
    b.Add(whole, new)
    return cq.Shape.cast(whole)


def healed(part, faces, fid):
    """The part without the given faces, closed over them, and what fills the place; None if that cannot be done."""
    whole = bared(part, faces)
    if whole is None or not whole.isValid() or whole.Volume() <= part.volume() + 1e-3:
        tool = BRepAlgoAPI_Defeaturing()
        tool.SetShape(part.shape)
        for f in faces:
            tool.AddFaceToRemove(f)
        tool.Build()
        S = cq.Shape.cast(tool.Shape()).Solids() if tool.IsDone() else []
        whole = S[0] if len(S) == 1 else None
    if whole is None or not whole.isValid() or whole.Volume() <= part.volume() + 1e-3:
        return None
    whole = Body(whole.wrapped, fid=fid)
    plug = boolean("cut", whole, [part], fid)
    lost = boolean("cut", part, [whole], fid)
    if plug is None or (lost and lost.volume() > 1e-3) or abs(whole.volume() - part.volume() - plug.volume()) > 1e-3:
        return None
    return whole, plug


def plugged(part, d, fid):
    """The part with the openings in its walls closed, and the plugs that close them."""
    groups = openings(part, d)
    if len(groups) > 1:  # a wall full of holes: all of them at once, where every one of them closes
        done = healed(part, [f for g in groups for f in g], fid)
        new = solids(done[1], fid, "g0") if done else []
        if len(new) == len(groups):
            return done[0], new
    plugs, plain = [], part
    for group in groups:
        done = healed(part, group, fid)
        if done:
            new = solids(done[1], fid, f"g{len(plugs)}")
            plugs += new
            plain = boolean("add", plain, new, fid)
    return plain, plugs


def halves(part, d, fid, block, level=None):
    """The block round a part cut into what leaves along d and what stays: (upper half, lower half, [pieces held by the part]).

    block: the function that gives (u0, u1, v0, v1, lo, hi) for the box (u0, v0, z0, u1, v1, z1) of the part."""
    x = cq.Vector(1, 0, 0) if abs(d.x) < 0.9 else cq.Vector(0, 1, 0)
    fr = Frame((0, 0, 0), d.toTuple(), (x - d * x.dot(d)).normalized().toTuple())
    part, plugs = plugged(part, d, fid)
    body, up, down = parted(part, d, fid)
    V = [fr.local(q) for q in body.cq().tessellate(0.05)[0]]
    (u0, v0, z0), (u1, v1, z1) = (tuple(f(q[k] for q in V) for k in range(3)) for f in (min, max))
    *U, lo, hi = block((u0, v0, z0, u1, v1, z1))
    if not (U[0] < u0 and u1 < U[1] and U[2] < v0 and v1 < U[3] and lo < z0 and z1 < hi):
        raise ValueError("Parça kalıp bloğuna sığmıyor; bloğu büyütün")
    if level is None:
        level = parting_height(body, fr)
    if not lo < level < hi:
        raise ValueError("Ayırma düzlemi kalıp bloğunun dışında")
    far = hi - lo + 1
    block = box(fr, *U, lo, hi, f"{fid}/b")
    inside = lambda b: boolean("common", b, [block], fid)  # noqa: E731
    above, below = (inside(join(swept(L, d * (far * s), fid), fid)) if L else None for L, s in ((up, 1), (down, -1)))
    # free to go up: over the part and not under any of it; the other way round for down; both at once: held
    top = solids(boolean("cut", above, [body, *([below] if below else [])], fid), fid, "a") if above else []
    low = solids(boolean("cut", below, [body, *([above] if above else [])], fid), fid, "c") if below else []
    both = boolean("common", above, [below], fid) if above and below else None
    held = [q for q in solids(boolean("cut", both, [body], fid), fid, "h") if q.volume() > 1e-3] if both else []
    column = join([q for q in (above, below) if q], fid)
    column = boolean("add", column, [body], fid)
    for q in solids(boolean("cut", block, [column], fid), fid, "o"):
        P = [fr.local(v.Center()) for v in q.cq().Vertices()]
        side = min(c[0] for c in P) < U[0] + 1e-6
        at = level if side else rim(body, q, fr, lo, hi, level)
        half = boolean("common", q, [box(fr, *U, max(at, lo), hi, f"{fid}/p")], fid) if at < hi else None
        rest = boolean("common", q, [box(fr, *U, lo, min(at, hi), f"{fid}/p")], fid) if at > lo else None
        top += [half] if half else []
        low += [rest] if rest else []
    if not top or not low:
        raise ValueError("Bu yönde kalıp ikiye ayrılamadı")
    cavity = join(top, fid)
    core = boolean("cut", block, [body, cavity, *held], fid)
    out = [max(solids(q, fid, t), key=lambda s: s.volume()) for q, t in ((cavity, "u"), (core, "l"))]
    loose = [s for q, k, t in ((cavity, 0, "v"), (core, 1, "k")) for s in solids(q, fid, t) if abs(s.volume() - out[k].volume()) > 1e-6 and s.volume() > 1e-3]
    return out[0], out[1], [*plugs, *held, *loose]


def box_of(shape):
    """The box of a shape measured on its surfaces; the box of its triangles is too small, the quick one of the kernel too large."""
    b = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape.wrapped, b, False, False)
    b.SetGap(0)
    return cq.BoundBox(b)


def bounds(b):
    q = box_of(b.cq())
    return q.xmin, q.ymin, q.zmin, q.xmax, q.ymax, q.zmax


def leaves(piece, others, move, far):
    """Whether a piece can be drawn out along a direction without touching the part or the core inside it."""
    least = 1e-4 * piece.volume() + 1e-3
    for go in sorted({min(1, far), min(4, far), *(far * t for t in (0.05, 0.2, 0.5, 1))}):  # the short ways find a thin wall right beside it
        hit = boolean("common", Body(piece.cq().moved(cq.Location(move * go)).wrapped, fid="q"), list(others), "q")
        if hit and hit.volume() > least:
            return False
    return True


def with_slides(part, up, side, slides, fid):
    """The upper half without what moves sideways, and the noses of the slides.

    slides: [way, v0, v1, top] each; way 1 or -1: it is drawn out along +X or -X, or along +Y or -Y with a fifth value 1. The nose is what the upper half has beside the part
    from the parting plane z = 0 up to `top` and between v0 and v1, together with the pieces that the part holds there."""
    a, noses, left = bounds(up), [], list(side)
    for i, (way, v0, v1, top, *along) in enumerate(slides):
        fr, name = Frame((0, 0, 0), (0, 0, 1), (1, 0, 0)), f"{fid}/s{i}"
        u = 1 if along and along[0] else 0  # the axis it moves along, and the other one
        v = 1 - u
        out = (0, a[u + 3] + 1) if way > 0 else (a[u] - 1, 0)
        window = box(fr, *((v0, v1, *out) if u else (*out, v0, v1)), 0, top, name)
        own = [q for q in left if (lambda b: b[v] > v0 - 1e-3 and b[v + 3] < v1 + 1e-3 and b[5] < top + 1e-3 and (b[u] + b[u + 3]) * way > 0)(bounds(q))]
        body = boolean("common", up, [window], name)
        if body is None or not own:
            raise ValueError("Yan maçanın yeri parçada bulunamadı; parçayı modelden yeniden okuyun")
        left = [q for q in left if q not in own]
        nose = max(solids(join([body, *own], name), fid, f"n{i}"), key=lambda q: q.volume())
        up = max(solids(boolean("cut", up, [window], fid), fid, "u"), key=lambda q: q.volume())
        noses.append(nose)
    return up, noses, left


PROUD = 0.5  # how far a lifter reaches into the wall that its hook stands on, before the part is taken away from it


def with_lifters(part, up, low, side, lifts, fid):
    """The lower half with slanted ways for its lifters, and the lifters.

    lifts: [way, v0, v1, root, thick, slope, top, foot] each; way 1 or -1: the wall with the hook stands at +X or -X, root: how far out its
    inner face is, thick: thickness along X, slope: how much it leans per unit of height, top and foot: heights of its ends. It moves up
    along its slope and thereby away from the wall."""
    made, left = [], list(side)
    for i, (way, v0, v1, root, thick, slope, top, foot) in enumerate(lifts):
        name = f"{fid}/t{i}"
        out = lambda z: root + PROUD + (top - z) * slope  # noqa: E731
        P = [(way * (out(z) - q), v0, z) for z, q in ((foot, 0), (top + 1, 0), (top + 1, thick), (foot, thick))]
        f = cq.Face.makeFromWires(cq.Wire.makePolygon([cq.Vector(*q) for q in P], close=True))
        b = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(0, v1 - v0, 0))
        bar = carry(b, [], solid(b.Shape()), name, [(b.FirstShape(), f"{name}/low"), (b.LastShape(), f"{name}/high")])
        own = [q for q in left if (lambda c: c[1] > v0 - 1e-3 and c[4] < v1 + 1e-3 and (c[0] + c[3]) * way > 0)(bounds(q))]
        rest = boolean("cut", join(own, name), [bar], name) if own else None
        if not own or (rest and rest.volume() > 1e-2):
            raise ValueError("Eğik iticinin yeri parçada bulunamadı; parçayı modelden yeniden okuyun")
        left = [q for q in left if q not in own]
        made.append(max(solids(boolean("cut", bar, [part, up], name), name, "l"), key=lambda q: q.volume()))
        whole = boolean("cut", low, [bar], fid)
        low = max(solids(whole, fid, "l"), key=lambda q: q.volume())
        if whole.volume() - low.volume() > 1:
            raise ValueError("Eğik itici erkek lokmayı bölüyor; daha küçük bir açı seçin")
    return low, made, left


CLEAR = 0.2  # the stripper stays this far off the moulding face of the core, so that it cannot score it
TAPER = 5  # degrees by which the core widens inside the stripper


def sections(low):
    """The sections of the core just over the plane z = 0, as faces without holes."""
    cut = low.cq().intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, 1e-3), (0, 0, 1)))
    return [cq.Face.makeFromWires(f.outerWire()) for f in cut.Faces()]


def with_stripper(low, deep, size, fid):
    """The core with its foot below a stripper of the thickness `deep`, and the insert of the stripper that surrounds it."""
    fr = Frame((0, 0, 0), (0, 0, 1), (1, 0, 0))
    feet = []
    for i, f in enumerate(sections(low)):
        rim = max(f.outerWire().offset2D(CLEAR, "intersection"), key=lambda w: cq.Face.makeFromWires(w).Area()).moved(cq.Location(cq.Vector(0, 0, -1e-3)))
        feet.append(Body(cq.Solid.extrudeLinear(rim, [], cq.Vector(0, 0, -deep), -TAPER).wrapped, fid=f"{fid}/f{i}"))
    if not feet:
        raise ValueError("Sıyırıcı plakanın çevreleyeceği bir erkek bulunamadı")
    slab = box(fr, *size[:4], -deep, 0, f"{fid}/p")
    ring = boolean("cut", slab, feet, fid)
    core = boolean("add", boolean("cut", low, [slab], fid), feet, fid)
    one = [max(solids(q, fid, t), key=lambda k: k.volume()) for q, t in ((core, "c"), (ring, "r"))]
    if abs(sum(q.volume() for q in one) - core.volume() - ring.volume()) > 1e-3:
        raise ValueError("Erkeğin parçaları sıyırıcı plakada birbirine çok yakın")
    return one


def beside(body, cells, fid):
    """The body in several places, joined"""
    at = [cq.Location(cq.Vector(float(x), float(y), 0), cq.Vector(0, 0, 1), 180 if t < 0 else 0) for x, y, t in cells]
    made = [Body(body.cq().moved(q).wrapped, fid=f"{fid}/n{i}" if i else fid) for i, q in enumerate(at)]
    return join(made, fid)


def make_mold(st, fid, p):
    """Parameters of the insert of an injection mould: size [u0, u1, v0, v1, lo, hi], level: where the halves meet, keep: "up", "low",
    "part", "strip" or "slide0", "slide1", "lift0"...; strip: thickness of a stripper plate below z = 0; slides: what is drawn out sideways, see with_slides; lifts: see with_lifters.
    pose: {flip, turn, z}: the part is turned over, turned round by degrees and moved first.
    cast: {n, pitch, metal, end} for a pressure die casting die: n parts side by side along Y in one insert, metal: see gating.piece;
    end: by how much the lower insert is longer at both ends.
    cells: [[x, y, t], ...] one insert for several cavities: the blocks round one part stand side by side in those places, t = -1: turned by 180°.
    pads: where the rim of the part lies off the plane z = 0, see stepped.py.
    early: for a blow before the finishing one of a forging, see preforms.Early."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Kalıbı yapılacak katı parça seçilmemiş")
    d = st.axis(p.get("dir") or {"axis": "Z"})[1].normalized() * (-1 if p.get("flip") else 1)
    part, shrink, size = st.bodies[bid], features.num(p, "shrink"), p.get("size")
    if p.get("pose"):
        part = Body(gating.posed(part.cq(), p["pose"].get("flip"), float(p["pose"].get("z") or 0), float(p["pose"].get("turn") or 0)).wrapped, fid=fid)
    early = preforms.Early(p["early"], shrink) if p.get("early") and size else None
    if early:
        part = early.ready(part, fid)
    if shrink:
        part = shrunk(part, shrink, cq.Vector(0, 0, 0) if size else part.cq().Center(), fid)
    level = float(p["level"]) if p.get("level") is not None else None
    if p.get("plane"):
        pl = st.frame(p["plane"])
        if abs(pl.n.dot(d)) < 1 - 1e-6:
            raise ValueError("Ayırma düzlemi çekme yönüne dik olmalı")
        level = pl.o.dot(d)
    if size:
        many = p.get("cast") or {"n": 1}

        def block(_):
            q = [float(q) for q in size]
            return [*q[:3], q[2] + float(many["pitch"]), *q[4:]] if many["n"] > 1 else q
    else:
        m, over, under = features.positive(p, "m", 25, "Kenar payı"), features.positive(p, "over", 25, "Üst pay"), features.positive(p, "under", 25, "Alt pay")

        def block(b):
            return b[0] - m, b[3] + m, b[1] - m, b[4] + m, b[2] - under, b[5] + over
    if early:
        up, low, side = halves(part, d, fid, lambda _: early.size(block(_)), level)
    else:
        up, low, side = halves(part, d, fid, block, level)
    if p.get("pads"):
        up, low = stepped.pads(up, low, part, p["pads"], fid)
    if p.get("cells") and size:
        up, low = (beside(b, p["cells"], fid) for b in (up, low))
    noses = []
    if p.get("cast") and size:
        c = p["cast"]
        metal = gating.system(early.metal(c["metal"]) if early else c["metal"], f"{fid}/m") if c.get("metal") else None
        up, low, part = (gating.beside(q, int(c["n"]), float(c.get("pitch") or 0), fid) for q in (up, low, part))
        if metal:
            up, low = (max(solids(boolean("cut", q, [metal], fid), fid, t), key=lambda s: s.volume()) for q, t in ((up, "u"), (low, "l")))
            part = boolean("add", part, [metal], fid)
        if c.get("end"):
            q = [float(v) for v in size]
            back = q[2] + int(c["n"]) * float(c["pitch"]) if int(c["n"]) > 1 else q[3]
            low = boolean("add", low, [box(Frame((0, 0, 0), (0, 0, 1), (1, 0, 0)), q[0], q[1], y, y + float(c["end"]), q[4], level or 0, f"{fid}/e{i}") for i, y in enumerate((q[2] - float(c["end"]), back))], fid)
    if early:
        up, low, part = early.done([up, low, part], fid)
    if p.get("slides"):
        up, noses, side = with_slides(part, up, side, p["slides"], fid)
    bars = []
    if p.get("lifts"):
        low, bars, side = with_lifters(part, up, low, side, p["lifts"], fid)
    keep, ring = str(p.get("keep") or ""), None
    if features.num(p, "strip") and size:
        low, ring = with_stripper(low, features.num(p, "strip"), block(None), fid)
    if keep.startswith("slide") and int(keep[5:]) >= len(noses):
        raise ValueError("Yan maça bulunamadı")
    if keep.startswith("lift") and int(keep[4:]) >= len(bars):
        raise ValueError("Eğik itici bulunamadı")
    made = [bars[int(keep[4:])]] if keep.startswith("lift") else [noses[int(keep[5:])]] if keep.startswith("slide") else [part] if keep == "part" else [ring] if keep == "strip" and ring else [up] if p.get("keep") == "up" else [low] if p.get("keep") == "low" else [up, low, *noses, *bars, *side]
    if keep.startswith("slide") and len(p["slides"][int(keep[5:])]) > 4 and p["slides"][int(keep[5:])][4]:  # alone it is given as if it moved along X
        made = [Body(q.cq().moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), -90)).wrapped, fid=fid) for q in made]
    for i, b in enumerate(made):
        st.bodies[fid if i == 0 else f"{fid}.{i}"] = b
    st.tools[fid] = (made, "new", None)
    if p.get("hide"):
        st.bodies.pop(bid, None)
    if side:
        st.errors.append({"id": fid, "message": f"Parçada çekme yönünde takılan {len(side)} yer var; bunlar ayrı yan maça gövdeleri olarak bırakıldı", "warn": True})


def rim(body, column, fr, lo, hi, level):
    """The height at which the halves meet inside a hole: its lower rim."""
    Z = []
    for f, _ in column.faces():
        for q in cq.Face(f).Vertices():
            c = q.Center()
            z = fr.local(c)[2]
            if lo + 1e-6 < z < hi - 1e-6:
                Z.append(z)
    probe = column.cq()
    for e, *_ in body.edges():
        P = evaluate.drawn(e, 8)
        if all(probe.distance(cq.Vertex.makeVertex(*q)) < 1e-4 for q in P[::max(1, len(P) // 4)]):
            Z += [fr.local(cq.Vector(*q))[2] for q in P]
    return min(Z) if Z else level


def make_core(st, fid, p):
    """A piece of a body inside an extruded sketch becomes a body of its own: a slide, an insert or a core pin."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Maçanın alınacağı kalıp gövdesi seçilmemiş")
    sk, body = st.sketch(p["sketch"]), st.bodies[bid]
    fr, a, b = sk["frame"], features.num(p, "a"), features.num(p, "b")
    if not a and not b:  # right through
        lo, hi = st.extent(fr)
        a, b = hi + 1, 1 - lo
    tools = features.prism(features.regions(sk, -b), fr.n * (a + b), fid)
    tools = tools if isinstance(tools, list) else [tools]
    core, rest = boolean("common", body, tools, fid), boolean("cut", body, tools, fid)
    if core is None or rest is None:
        raise ValueError("Taslak bu gövdenin içinden geçmiyor")
    st.bodies[bid], st.bodies[fid] = rest, core
    st.tools[fid] = ([core], "new", None)
