"""Reads a part for its injection mould: which way the mould opens, where its halves meet, how thick the walls are, where the plastic
can come in and where pins can push the part out.

The part is handed back standing in the mould: the pull is +Z, the halves meet at z = 0 and the middle of its box is on the axis. Its hollow
side looks down, so that it shrinks onto the core of the half that carries the ejector."""
import math

import cadquery as cq
import numpy as np

import evaluate
import kernel
import molds
import stepped
from kernel import Body
from molds import box_of

GRID = 96  # rays along the longer side of the part
FLAT = 0.985  # how level a place must be for a pin or a sprue
WAYS = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}


def held(body, d):
    """The share of the surface that can leave the mould neither way."""
    q = evaluate.affordable(body, 1500)
    P, N, d = np.asarray(q.P), np.asarray(q.N), np.asarray(d, float)
    tri, away = evaluate.triangles(body), q.diag * 1e-5
    lean, D = N @ d, np.tile(d, (len(P), 1))
    start = P + N * q.diag * 2e-3  # outside the skin, also where flat facets stand for a hollow round one
    up, down = (np.isfinite(evaluate.first_hit(start, s * D, tri, away)[0]) for s in (1, -1))
    stuck = np.where(lean > 1e-3, up, np.where(lean < -1e-3, down, up & down))
    return float(stuck.mean())


def wall(body):
    """How thick the part is at most of its places: the largest ball that touches the skin there and stays inside."""
    tri, pick = evaluate.triangles(body), np.random.default_rng(1)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    if not size.sum() > 0:
        return None
    many = int(min(800, max(200, 800 * 5000 / len(tri))))
    near = pick.choice(len(tri), many, p=size / size.sum())  # places spread evenly over the skin
    u, v = pick.random((2, many, 1))
    u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
    P, N = tri[near, 0] + u * (tri[near, 1] - tri[near, 0]) + v * (tri[near, 2] - tri[near, 0]), -n[near] / size[near][:, None]
    away = float(np.ptp(tri.reshape(-1, 3), axis=0).max()) * 1e-6
    a = np.cross(N, np.where(np.abs(N[:, :1]) < 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]]))
    a /= np.linalg.norm(a, axis=1)[:, None]
    c, best = np.cross(N, a), np.full(len(N), np.inf)
    for lean in (0, 30, 55, 70):
        w = math.radians(lean)
        for k in range(8 if lean else 1):
            t = k * math.pi / 4
            D = N * math.cos(w) + (a * math.cos(t) + c * math.sin(t)) * math.sin(w)
            best = np.minimum(best, evaluate.first_hit(P, D, tri, away, True)[0] / math.cos(w))
    best = best[np.isfinite(best)]
    return float(np.percentile(best, 90)) if len(best) else None


def looks(body, n=GRID):
    """The lowest and the highest skin of the part over a grid in its plan: (xs, ys, low, high, flat below, flat above, step)."""
    b, tri = body.cq().BoundingBox(), evaluate.triangles(body)
    step = max(b.xlen, b.ylen) / n
    xs, ys = (np.arange(a + step / 2 + 1e-4 * step, e, step) if e - a > 1.5 * step else np.array([(a + e) / 2 + 1e-4 * (e - a)]) for a, e in ((b.xmin, b.xmax), (b.ymin, b.ymax)))  # a part thinner than a step is looked at along its middle
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    level = np.abs(n[:, 2]) / np.where(size > 0, size, 1) > FLAT
    low, high = np.full((len(xs), len(ys)), np.inf), np.full((len(xs), len(ys)), -np.inf)
    under, over = np.zeros(low.shape, bool), np.zeros(low.shape, bool)
    # each triangle is laid on the places of the grid that it covers; those that stand along the pull cover none
    a, c = np.searchsorted(xs, tri[:, :, 0].min(axis=1) - 1e-9), np.searchsorted(xs, tri[:, :, 0].max(axis=1) + 1e-9)
    e, g = np.searchsorted(ys, tri[:, :, 1].min(axis=1) - 1e-9), np.searchsorted(ys, tri[:, :, 1].max(axis=1) + 1e-9)
    for k in np.nonzero((c > a) & (g > e) & (np.abs(n[:, 2]) > 1e-9 * np.maximum(size, 1e-12)))[0]:
        (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = tri[k]
        x, y, d = xs[a[k]:c[k], None] - x0, ys[None, e[k]:g[k]] - y0, n[k, 2]
        u, v = (x * (y2 - y0) - y * (x2 - x0)) / d, (y * (x1 - x0) - x * (y1 - y0)) / d
        Z = np.where((u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9), z0 + u * (z1 - z0) + v * (z2 - z0), np.nan)
        at = np.s_[a[k]:c[k], e[k]:g[k]]
        for best, flat, new in ((low[at], under[at], Z < low[at]), (high[at], over[at], Z > high[at])):
            best[new], flat[new] = Z[new], level[k]
    low[~np.isfinite(low)] = high[~np.isfinite(high)] = np.nan
    return xs, ys, low, high, under, over, step


def places(xs, ys, Z, flat, step, least):
    """Level places of a skin and how large a circle fits there: [x, y, z, radius], largest first."""
    ok, out = flat & np.isfinite(Z), []
    n, m = Z.shape
    for i, j in zip(*np.nonzero(ok)):
        if (i + j) % 2:  # every other place is enough
            continue
        r, k, clear = 0, 0, True
        while clear and r < 12 / step:  # rings of cells round the place, until one of them is of another height or lies outside
            k += 1
            a, b, c, e = i - k, i + k, j - k, j + k
            if a < 0 or c < 0 or b >= n or e >= m:
                break
            ring = np.r_[Z[a:b + 1, c], Z[a:b + 1, e], Z[a, c:e + 1], Z[b, c:e + 1]]
            clear = bool(np.all(np.abs(ring - Z[i, j]) < 0.02))  # nan is not less either
            r = k if clear else r
        if r * step >= least:
            out.append([round(float(xs[i]), 3), round(float(ys[j]), 3), round(float(Z[i, j]), 4), round(float(r * step), 2)])
    return sorted(out, key=lambda q: -q[3])


def chained(P):
    """Pieces of a closed outline as one row of points; they may come in any order and run either way."""
    loop, rest = list(P[0]), list(P[1:])
    while rest:
        k, back = min(((k, back) for k in range(len(rest)) for back in (0, 1)), key=lambda c: math.dist(rest[c[0]][-c[1]], loop[-1]))
        q = rest.pop(k)
        loop += (q[::-1] if back else q)[1:]
    return loop


def wires(shape, z, fine=13):
    """The outlines of the part at a height; fine: points on each curve."""
    out = []
    for f in shape.intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, z), (0, 0, 1))).Faces():
        for w in [f.outerWire(), *f.innerWires()]:
            P = [[q.toTuple()[:2] for q in e.positions(np.linspace(0, 1, 2 if e.geomType() == "LINE" else fine))] for e in w.Edges()]
            if P:
                out.append([[round(c, 3) for c in q] for q in chained(P)])
    return out


ROOM = 5  # how far the window of a slide reaches beyond what it moulds


MANY = 6  # so many pieces are each tried as solids; more of them, the holes of a basket for one, by rays


def inner(piece, n=150):
    """Places just inside the skin of a piece, spread evenly."""
    T, pick = evaluate.triangles(piece), np.random.default_rng(1)
    w = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    size = np.linalg.norm(w, axis=1)
    near = pick.choice(len(T), n, p=size / size.sum())
    q = np.sort(pick.random((n, 2)), axis=1)
    q = np.stack([q[:, 0], q[:, 1] - q[:, 0], 1 - q[:, 1]], 1)
    deep = 0.03 * min(np.ptp(T.reshape(-1, 3), axis=0))  # more than the flat facets of a round wall miss
    return (T[near] * q[:, :, None]).sum(axis=1) - w[near] / size[near][:, None] * deep


def free_ways(side, others, ways):
    """The ways along which nothing stands before each piece, seen by rays."""
    tri, P = np.concatenate([evaluate.triangles(q) for q in others]), np.stack([inner(q) for q in side])
    out = [set() for _ in side]
    for k, v in ways.items():
        far, _ = evaluate.first_hit(P.reshape(-1, 3), np.tile(np.array(v, float), (P.size // 3, 1)), tri)
        for own, hit in zip(out, np.isfinite(far).reshape(P.shape[:2]).mean(axis=1)):
            if hit < 0.01:  # a ray along an edge may graze it
                own.add(k)
    return out


PAIRS = (["+x"], ["-x"], ["+y"], ["-y"], ["+x", "-x"], ["+y", "-y"])
CROSS = (["+x", "+y"], ["+x", "-y"], ["-x", "+y"], ["-x", "-y"], ["+x", "-x", "+y"], ["+x", "-x", "-y"], ["+x", "+y", "-y"], ["-x", "+y", "-y"], ["+x", "-x", "+y", "-y"])


def drawn(side, part, core, b, cross=False):
    """Which way the pieces that the part holds can be drawn out: ({way: pieces}, pieces that cannot leave). As few ways as will do;
    cross: ways along both axes will do too."""
    ways = {"+x": (1, 0, 0), "-x": (-1, 0, 0), "+y": (0, 1, 0), "-y": (0, -1, 0)}
    far = max(b.xlen, b.ylen)
    if len(side) > MANY:  # slides_of tries the slide itself as a solid
        can = free_ways(side, (part, core), ways)
    else:
        can = [{k for k, v in ways.items() if molds.leaves(q, (part, core), cq.Vector(*v), far)} for q in side]
    stay = [q for q, c in zip(side, can) if not c]
    free = [(q, c) for q, c in zip(side, can) if c]
    for use in (*PAIRS, *(CROSS if cross else ())):
        if free and all(set(use) & c for _, c in free):
            out = {k: [] for k in use}
            for q, c in free:  # a piece that can leave several ways goes to the side it is nearest to
                mid = q.cq().BoundingBox().center
                out[max((k for k in use if k in c), key=lambda k: mid.dot(cq.Vector(*ways[k])) + 1e-9 * (k == use[0]))].append(q)
            return {k: L for k, L in out.items() if L}, stay
    return {}, side


def slides_of(part, up, core, side, b, cross=False):
    """The slides along X that free the part: ([{way, y0, y1, top, in, out}], how many pieces are left). `in` and `out`: how deep the
    piece reaches and where the part ends, both along the way out. cross: also along Y, they carry ax = 1 and y0, y1 are measured along X."""
    found, stay = drawn(side, part, core, b, cross)
    slides = []
    for k, L in found.items():
        q, u = [molds.bounds(s) for s in L], "xy".index(k[1])
        v = 1 - u
        if (u and not cross) or min(c[2] for c in q) < -1e-3:  # it has to stand on the plane where the halves meet
            return [], len(side)
        way, y0, y1 = (1 if k[0] == "+" else -1), min(c[v] for c in q) - ROOM, max(c[v + 3] for c in q) + ROOM
        top, end = min(max(c[5] for c in q) + ROOM, b.zmax), ((b.xmax, b.ymax) if way > 0 else (-b.xmin, -b.ymin))[u]
        slides.append({"way": way, "y0": round(y0, 4), "y1": round(y1, 4), "top": round(top, 4), "in": round(min(c[u] if way > 0 else -c[u + 3] for c in q), 4), "out": round(end, 4), **({"ax": 1} if u else {})})
    if slides:
        try:
            _, noses, left = molds.with_slides(part, up, side, [[s["way"], s["y0"], s["y1"], s["top"], s.get("ax", 0)] for s in slides], "p")
        except ValueError:
            return [], len(side)
        if not all(molds.leaves(q, (part, core), cq.Vector(0, s["way"], 0) if s.get("ax") else cq.Vector(s["way"], 0, 0), b.ylen if s.get("ax") else b.xlen) for q, s in zip(noses, slides)):
            return [], len(side)
        stay = left
    return slides, len(stay)


INWARD = {"+x": (-1, 0, 0), "-x": (1, 0, 0), "+y": (0, -1, 0), "-y": (0, 1, 0)}  # the wall that a hook stands on: the way its lifter moves
SPARE = 1.5  # how far a lifter goes beyond the hook


def hooked(side, part):
    """The walls that hold the pieces with inward hooks: ({wall: pieces}, all of them found)."""
    out = {}
    for q in side:
        c = molds.bounds(q)
        for k in ("+x", "-x", "+y", "-y"):
            i = "xy".index(k[1])
            d, far = cq.Vector(*INWARD[k]), c[i + 3] - c[i] + SPARE
            if not molds.leaves(q, (part,), d * -1, far) and molds.leaves(q, (part,), d, far):  # it leans on the wall and is free inwards
                out.setdefault(k, []).append(q)
                break
        else:
            return {}
    return out


def lifts_of(part, core, side, b):
    """The lifters along X that free inward hooks: [{way, y0, y1, tip, root, low, top}], or none if one place cannot be freed that way.
    tip and root: how far out the hook ends and the wall begins; low, top: heights of what the hook holds."""
    found, lifts = hooked(side, part), []
    if not found or not set(found) <= {"+x", "-x"}:
        return []
    for k, L in found.items():
        way, rows = (1 if k[0] == "+" else -1), []
        for q in sorted(L, key=lambda q: molds.bounds(q)[1]):  # hooks close to one another share a lifter
            c = molds.bounds(q)
            if rows and c[1] - rows[-1][1] < 24:
                rows[-1][1] = max(rows[-1][1], c[4])
                rows[-1][2].append(q)
            else:
                rows.append([c[1], c[4], [q]])
        for y0, y1, own in rows:
            c = [molds.bounds(q) for q in own]
            tip, root = min(a[0] if way > 0 else -a[3] for a in c), max(a[3] if way > 0 else -a[0] for a in c)
            if tip < 1:  # a hook that reaches over the middle
                return []
            for over in (3, 0.5):
                ends = sorted((way * (tip - 4), way * (max(b.xmax, -b.xmin) + 1)))
                room = cq.Solid.makeBox(ends[1] - ends[0], y1 - y0 + 2 * over, b.zmax + 1, cq.Vector(ends[0], y0 - over, -1))
                bar = kernel.boolean("common", molds.join([core, *own], "p"), [Body(room.wrapped, fid="p")], "p")
                if bar and molds.leaves(bar, (part,), cq.Vector(-way, 0, 0), root - tip + SPARE):
                    break
            else:
                return []
            lifts.append({"way": way, "y0": round(y0 - over, 4), "y1": round(y1 + over, 4), "tip": round(tip, 4), "root": round(root, 4), "low": round(min(a[2] for a in c), 4), "top": round(max(a[5] for a in c), 4)})
    return lifts


def rim(part, core, b):
    """What a stripper plate needs to know: how long the rim on the parting plane is, how many cores there are and how far apart. None: the
    part does not end on that plane, so nothing can push it there."""
    S = molds.sections(core)
    if b.zmin < -1e-2 or not S:
        return None
    apart = min((f.distance(g) for i, f in enumerate(S) for g in S[i + 1:]), default=None)
    return {"len": round(sum(f.outerWire().Length() for f in S), 3), "n": len(S), "apart": None if apart is None else round(apart, 3)}


def steep(part):
    """How much of the skin stands along the pull with no draft: less than 1/8 of a degree."""
    q = evaluate.affordable(part, 1500)
    T = np.array(q.T)
    a, b, c = (q.P[T[:, i]] for i in range(3))
    bare = (np.abs(q.N[T][:, :, 2]) < math.sin(math.radians(0.124))).all(axis=1)
    return float(np.linalg.norm(np.cross(b - a, c - a), axis=1)[bare].sum() / 2)


def read(st, p):
    ids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (ids[0] if len(ids) == 1 else None)
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Kalıbı yapılacak katı parça seçilmemiş")
    if len(st.bodies[bid].cq().Solids()) > 1:
        raise ValueError("Parça birden çok ayrı gövdeden oluşuyor; tek gövde seçin")
    whole = Body(st.bodies[bid].cq().Solids()[0].wrapped, fid="p")
    want = str(p.get("dir") or "auto").lstrip("+-")
    stuck = {k: held(whole, v) for k, v in WAYS.items() if want in ("auto", k)}
    if not stuck:
        raise ValueError("Açılma yönü anlaşılamadı")
    box = whole.cq().BoundingBox()
    low = {"x": box.xlen, "y": box.ylen, "z": box.zlen}  # among ways that are as good, the one along which the part is shortest
    way = min(stuck, key=lambda k: (round(stuck[k], 2), low[k]))
    turn = {"z": [], "x": [((0, 1, 0), -90)], "y": [((1, 0, 0), 90)]}[way]
    shape = whole.cq()
    for a, w in turn:
        shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(*a), w))
    xs, ys, zl, zh, *_ = looks(Body(shape.wrapped, fid="p"), 32)
    b = shape.BoundingBox()
    hollow = float(np.nansum(zl - b.zmin) - np.nansum(b.zmax - zh))
    if (hollow < -1e-6 * b.zlen * zl.size) != str(p.get("dir") or "").startswith("-"):  # a minus asks for the other way round
        shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 180))
    b = box_of(shape)
    shape = shape.moved(cq.Location(cq.Vector(-(b.xmin + b.xmax) / 2, -(b.ymin + b.ymax) / 2, 0)))
    plain = molds.plugged(Body(shape.wrapped, fid="p"), cq.Vector(0, 0, 1), "p")[0]  # side holes do not say where the halves meet
    level = molds.parting_height(molds.parted(plain, cq.Vector(0, 0, 1), "p")[0], kernel.Frame((0, 0, 0), (0, 0, 1), (1, 0, 0)))
    shape = shape.moved(cq.Location(cq.Vector(0, 0, -level)))
    part = Body(shape.wrapped, fid="p")
    b = box_of(shape)
    m = 10

    def cut():
        return molds.halves(part, cq.Vector(0, 0, 1), "p", lambda q: (q[0] - m, q[3] + m, q[1] - m, q[4] + m, q[2] - m, q[5] + m), 0)

    up, core, side = cut()
    if side:  # slides move along X, and a single one away from the sprue: the part is turned until that fits
        ways = set(drawn(side, part, core, b, p.get("cross"))[0]) or set(hooked(side, part))
        turn = 180 if ways == {"-x"} else -90 if ways and ways <= {"+y", "-y"} and ways != {"-y"} else 90 if ways == {"-y"} else 0
        if turn:
            shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), turn))
            part, b = Body(shape.wrapped, fid="p"), box_of(shape)
            up, core, side = cut()
    elif b.xlen > 2 * b.ylen and not (p.get("forge") or p.get("form") or p.get("flange")):  # long parts lie side by side in a mould, each filled from its long side
        tri = evaluate.triangles(part)  # now it lies along X: how far from either long side a runner at its middle meets it
        o = np.array([[1e-3, s * 1e3, z] for s in (1, -1) for z in (0.05, -0.05)])
        far = evaluate.first_hit(o, np.array([[0, -s, 0.0] for s in (1, 1, -1, -1)]), tri)[0] - 1e3 + np.array([b.ymax] * 2 + [-b.ymin] * 2)
        shape = shape.moved(cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), 90 if far[:2].min() <= far[2:].min() + 1e-3 else -90))
        part, b = Body(shape.wrapped, fid="p"), box_of(shape)
        up, core, side = cut()
    offs = []
    if not side and p.get("cross"):  # an injection mould follows a rim that is not level
        for _ in range(2):
            xs, ys, zl, _, fl, *_ = looks(part)
            offs = stepped.steps(part, xs, ys, zl, fl, lambda z: wires(shape, z, 25))
            rims = wires(shape, offs[0]["h"] + 1e-2, 25) if offs else []
            down = stepped.better(offs, max(rims, key=lambda P: np.ptp(np.array(P), axis=0).sum())) if rims else 0
            if not down:
                break
            moved = shape.moved(cq.Location(cq.Vector(0, 0, -down)))
            before = (shape, part, b, up, core)
            shape, part = moved, Body(moved.wrapped, fid="p")
            b = box_of(shape)
            up, core, side = cut()
            if side:  # there the halves would hold the part
                (shape, part, b, up, core), side = before, []
                break
    slides, stuck_left = slides_of(part, up, core, side, b, p.get("cross")) if side else ([], 0)
    lifts = lifts_of(part, core, side, b) if side and not slides else []  # `side` still counts these places: only an injection mould has lifters
    slab = cq.Solid.makeBox(b.xlen + 4 * m, b.ylen + 4 * m, b.zlen + 2 * m, cq.Vector(b.xmin - 2 * m, b.ymin - 2 * m, 1e-3))
    heights = [round(box_of(s).zmax, 3) for s in core.cq().intersect(slab).Solids()]
    xs, ys, zl, zh, fl, fh, step = looks(part)
    tri = evaluate.triangles(part)

    def edge(way):  # where a gate along +X at y = 0, or along +Y at x = 0, meets the part, just over and just under the place where the halves meet
        lo, met = (b.xmin, b.ymin)[way], []
        for s in (1, -1):
            o, d = [1e-3, 1e-3, s * min(0.25, b.zlen / 20)], [0.0, 0.0, 0.0]
            o[way], d[way] = lo - 5, 1.0
            far, _ = evaluate.first_hit(np.array([o]), np.array([d]), tri)
            met.append(float(lo - 5 + far[0]) if np.isfinite(far[0]) else None)
        if met[0] is None and met[1] is None:
            return None
        s = 1 if met[1] is None or (met[0] is not None and met[0] <= met[1] + 1e-3) else -1
        return {"xy"[way]: round(met[0 if s > 0 else 1], 3), "s": s}

    gate = edge(0)
    across = edge(1) if slides else None  # a die casting with slides is filled along Y
    seen = np.isfinite(zh)
    if not seen.any():
        raise ValueError("Parça açılma yönünde okunamayacak kadar ince; açılma yönünü elle seçin")
    mid = np.stack(np.meshgrid(xs, ys, indexing="ij"), 2)[seen].mean(axis=0)
    cell = (step if len(xs) > 1 else b.xlen) * (step if len(ys) > 1 else b.ylen)
    tops = sorted(places(xs, ys, zh, fh, step, 2), key=lambda k: math.dist(k[:2], mid))
    if tops and math.dist(tops[0][:2], mid) < step:  # the middle itself, not the grid place beside it
        tops[0] = [*(0.0 if abs(c) < step / 2 else round(float(c), 3) for c in mid), tops[0][2], round(tops[0][3] - step, 2)]
    pins = places(xs, ys, zl, fl, step, 1.2)
    vol, area = shape.Volume(), shape.Area()
    outline = wires(shape, (gate or across or {"s": 1})["s"] * 1e-3)
    return {
        "box": [round(v, 4) for v in (b.xmin, b.ymin, b.zmin, b.xmax, b.ymax, b.zmax)], "V": round(vol, 3), "A": round(area, 3), "proj": round(float(seen.sum()) * cell, 2),
        "s": round(wall(part) or 2 * vol / area, 3), "sm": round(2 * vol / area, 3), "side": stuck_left, "slides": slides, "lifts": lifts, "cores": heights, "rim": rim(part, core, b), "steep": round(steep(part), 1), "gate": gate, "across": across, "top": tops[0] if tops else None,
        "pins": pins[:: max(1, len(pins) // 400)], "outline": outline, "steps": offs, "way": ("-" if str(p.get("dir") or "").startswith("-") else "") + way,
    }, shape
