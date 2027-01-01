"""Screw threads that a model says about its holes and shafts: which cylinder carries which thread, from where and how far.
The table of standard sizes is in frontend/src/cad/threads.js; a feature brings its own row of it as th:
n name, d outer diameter, P pitch, drill, a angle of the profile, t taper, hi and ho depth of the inner and the outer thread,
g gauge length of a tapered one."""
import math
import re

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder
from OCP.gp import gp_Lin
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
from OCP.TopAbs import TopAbs_IN

# ISO 261 coarse pitches by diameter
COARSE = {1: 0.25, 1.2: 0.25, 1.6: 0.35, 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 22: 2.5, 24: 3, 27: 3, 30: 3.5, 33: 3.5, 36: 4, 39: 4, 42: 4.5, 45: 4.5, 48: 5, 52: 5, 56: 5.5, 60: 5.5, 64: 6}


def coarse(d):
    return COARSE[min(COARSE, key=lambda k: abs(k - d))]


def metric(d, pitch=0.0):
    """The row of a metric thread, for features that know no more than a diameter."""
    near = min(COARSE, key=lambda k: abs(k - d))
    d = float(near) if abs(near - d) < 0.3 else round(2 * d) / 2 if abs(round(2 * d) / 2 - d) < 0.2 else round(d, 2)
    P = pitch or coarse(d)
    return {"n": f"M{d:g}" if COARSE.get(near) == P and near == d else f"M{d:g}×{P:g}", "d": d, "P": P, "a": 60, "t": 0, "hi": 0.541266 * P, "ho": 0.613434 * P, "drill": d - P}


def said(p):
    """The thread that a feature names → row or None"""
    th = p.get("th")
    if isinstance(th, dict) and th.get("n"):
        try:
            q = {"n": str(th["n"])[:40], **{k: float(th.get(k) or 0) for k in ("d", "P", "a", "t", "hi", "ho", "drill", "g")}}
        except (TypeError, ValueError):
            return None
        return q if q["d"] > q["P"] > 0 and 0 < q["a"] < 120 and q["hi"] > 0 and q["ho"] > 0 and all(map(math.isfinite, list(q.values())[1:])) else None
    m = re.fullmatch(r"M(\d+(?:\.\d+)?)", str(p.get("size") or ""))
    return metric(float(m[1])) if m else None


def crest(th, inner):
    """The radius of the crests where a thread starts; a tapered outer one has its nominal size at the gauge plane"""
    return th["d"] / 2 - (th["hi"] if inner else th["t"] / 2 * (th.get("g") or 0.0))


def note(st, fid, th, r, inner, at, length=0.0, step=None, face=None, left=False, cone=None):
    """Remembers a thread. at: [(start, direction along the thread)]; step: the side of the turned section that has it (else all of them); face: the name of the one face it was put on."""
    find = re.compile(rf"(^|/){re.escape(fid)}/k\d+$" if cone else rf"(^|/){re.escape(face)}$" if face else rf"(^|/){re.escape(fid)}/" if step is None else rf"(^|/){re.escape(fid)}/.*\.{re.escape(step)}$")
    st.threads[fid if fid not in st.threads else f"{fid}+{len(st.threads)}"] = {"id": fid, "th": th, "r": r, "inner": inner, "at": list(at), "len": length, "find": find, "left": left, "cone": cone}


def repeated(st, x, moves):
    """Copies of a feature start where their copy starts."""
    for k, e in list(st.threads.items()):
        if e["id"] == x:
            at = [(cq.Vector(o.toPnt().Transformed(m)), cq.Vector(d.toDir().Transformed(m))) for m in moves for o, d in e["at"]]
            st.threads[k] = {**e, "at": e["at"] + at}


def plain(feats, cones=None):
    """The same model with its threads as plain cylinders, as drawings (ISO 6410) and machining want them.
    cones: a tapered thread leaves its cone behind: "all" or "outer", for machining, where a hole is drilled straight."""
    out = []
    for f in feats:
        p = f.get("params") or {}
        if f.get("type") == "part" and p.get("features"):
            f = {**f, "params": {**p, "features": plain(p["features"], cones)}}
        elif f.get("type") == "thread" and cones and (said(p) or {}).get("t"):
            f = {**f, "params": {**p, "real": "cone", "bored": cones == "outer"}}
        elif (f.get("type") == "thread" and not p.get("prof") and p.get("real", 1)) or (f.get("type") == "stud" and p.get("real")):
            f = {**f, "params": {**p, "real": 0}}
        out.append(f)
    return out


def entries(st, seen=None):
    """What features noted, also inside parts."""
    seen = set() if seen is None else seen
    if id(st) in seen:
        return []
    seen.add(id(st))
    return list(st.threads.values()) + [e for q in st.parts.values() for e in entries(q, seen)]


def _open(solid, p):
    c = BRepClass3d_SolidClassifier(solid)
    c.Perform(p.toPnt(), 1e-6)
    return c.State() != TopAbs_IN


def _row(e, face, o, way, whole, blind):
    th, size = e["th"], min(e["len"], whole) if e["len"] > 0 else whole
    small = th["d"] - (2 * th["hi"] if e["inner"] else 2 * th["ho"] + th["t"] * (th.get("g") or 0.0))  # where it starts
    return {"id": e["id"], "face": face, "n": th["n"], "inner": e["inner"], "o": o, "dir": way, "len": size, "deep": whole, "blind": blind, "r": e["r"], "major": th["d"], "minor": small, "P": th["P"], "a": th["a"], "t": th["t"], "g": th.get("g") or 0.0, "h": th["hi"] if e["inner"] else th["ho"], "left": e["left"]}


def _scan(body, known):
    """Threads on the cylinders of one body."""
    runs, coned = {}, []
    for f, names in body.faces():
        hit = [e for e in known if any(e["find"].search(n) for n in names)]
        if not hit:
            continue
        s = BRepAdaptor_Surface(f)
        if s.GetType() == GeomAbs_Cone:
            hit = [e for e in hit if e["cone"]]
            if hit and not any(cq.Vector(s.Cone().Apex()).sub(cq.Vector(q[1].Cone().Apex())).Length < 1e-3 and s.Cone().Axis().Direction().IsParallel(q[1].Cone().Axis().Direction(), 1e-6) for q in coned):
                coned.append((hit[-1], s, [n for n in names if hit[-1]["find"].search(n)][0]))
            continue
        hit = [e for e in hit if not e["cone"]]
        if s.GetType() != GeomAbs_Cylinder or not hit:
            continue
        c = s.Cylinder()
        hit = [e for e in hit if abs(c.Radius() - e["r"]) < 0.02]
        if not hit:
            continue
        e, d, o = hit[-1], cq.Vector(c.Axis().Direction()), cq.Vector(c.Axis().Location())
        if max(d.toTuple(), key=abs) < 0:
            d = d * -1
        o = o - d * o.dot(d)
        v = sorted((cq.Vector(s.Value(s.FirstUParameter(), t)) - o).dot(d) for t in (s.FirstVParameter(), s.LastVParameter()))
        key = tuple(round(x, 3) + 0.0 for x in (*o.toTuple(), *d.toTuple(), c.Radius()))
        runs.setdefault(key, []).append((v[0], v[1], e, o, d, [n for n in names if e["find"].search(n)][0]))
    out, mid = [], None
    for e, s, name in coned:
        c = s.Cone()
        d, o, ends = cq.Vector(c.Axis().Direction()), cq.Vector(c.Axis().Location()), []
        for v in (s.FirstVParameter(), s.LastVParameter()):
            p = cq.Vector(s.Value(s.FirstUParameter(), v)) - o
            ends.append(((p - d * p.dot(d)).Length, p.dot(d)))
        ends.sort(reverse=e["inner"])  # it starts at the thin end of a shaft, at the wide end of a hole
        way, (whole, shut) = d if ends[1][1] > ends[0][1] else d * -1, e["cone"]
        out.append(_row(e, name, o + d * ends[0][1], way, whole, shut))
    for L in runs.values():
        o, d, r = L[0][3], L[0][4], L[0][2]["r"]
        groups = {}
        for q in L:
            groups.setdefault(id(q[2]), []).append(q)
        # a thread put on a hole that already had one takes its place
        order = {id(e): i for i, e in enumerate(known)}
        done = []
        for g in sorted(groups.values(), key=lambda g: -order[id(g[0][2])]):
            e = g[0][2]
            lo, hi = min(q[0] for q in g), max(q[1] for q in g)
            if any(a < hi - 1e-3 and b > lo + 1e-3 for a, b in done):
                continue
            done.append((lo, hi))
            x = d.cross(cq.Vector(0, 0, 1) if abs(d.z) < 0.9 else cq.Vector(1, 0, 0)).normalized()
            if e["inner"]:  # closed: there is material below the wall
                shut = [all(not _open(body.shape, o + d * t + (x * math.cos(w) + d.cross(x) * math.sin(w)) * (0.95 * r)) for w in (0.3, 2.4, 4.5)) for t in (lo - 0.05 * r, hi + 0.05 * r)]
            else:
                shut = [any(not _open(body.shape, o + d * t + (x * math.cos(w) + d.cross(x) * math.sin(w)) * (0.97 * r)) for w in (0.3, 2.4, 4.5)) for t in (lo - 0.05 * r, hi + 0.05 * r)]
            turn = None
            for p, way in e["at"]:
                if ((p - o) - d * (p - o).dot(d)).Length < 0.02 and lo - 2 * r - 100 < (p - o).dot(d) < hi + 2 * r + 100 and abs(way.dot(d)) > 0.99:
                    t = (p - o).dot(d)
                    if turn is None or min(abs(t - lo), abs(t - hi)) < turn[0]:
                        turn = (min(abs(t - lo), abs(t - hi)), way.dot(d) < 0)
            if shut[0] != shut[1]:
                back = shut[0]
            elif turn:
                back = turn[1]
            else:
                mid = mid or body.cq().BoundingBox().center
                back = (mid - o).dot(d) < (lo + hi) / 2
            a, b = (hi, lo) if back else (lo, hi)
            whole, way = abs(b - a), d * -1 if back else d
            out.append(_row(e, g[0][5], o + d * a, way, whole, bool(shut[0] if back else shut[1])))
    return out


def _rows(body, known, done):
    if id(body) not in done:
        if body.base is not None:
            inside, loc, prefix = body.base
            t = loc.Transformation()
            rows = [{**q, "face": f"{prefix}/{q['face']}", "o": cq.Vector(q["o"].toPnt().Transformed(t)), "dir": cq.Vector(q["dir"].toDir().Transformed(t)), "placed": True} for q in _rows(inside, known, done)]
        else:
            rows = _scan(body, known)
        done[id(body)] = rows
    return done[id(body)]


def listed(st):
    """Every thread of the finished model: [{id, body, face, n, inner, o, dir, len, deep, blind, r, major, minor, P, a, t, g, left}]
    o: its start, dir: the way it goes; minor: the core of a hole, the root of a screw."""
    known, done = entries(st), {}
    if not known:
        return []
    return [{**q, "body": bid, "o": [round(c, 6) for c in q["o"].toTuple()], "dir": [round(c, 9) + 0.0 for c in q["dir"].toTuple()], **{k: round(q[k], 4) for k in ("len", "deep", "r", "major", "minor", "P", "g")}} for bid, b in st.bodies.items() for q in _rows(b, known, done)]


# ---------- how a view shows them: ISO 6410-1 ----------

def drawn(rows, shapes, n, x, y, cut=None, hidden=True, whole=()):
    """The lines of the threads in one view: [{i: which row, k: end | side | skew, p, d: its start and way on the paper, vis, curves}]
    curves: [{s: a line, arc or poly, vis, thick}]. shapes: what is left after cutting; whole: bodies that are not cut."""
    if not rows:
        return []
    ray = IntCurvesFace_ShapeIntersector()
    ray.Load(cq.Compound.makeCompound(shapes).wrapped, 1e-6)
    to, plane, out = n.toDir(), None if cut is None else cut.dot(n), []

    def free(p):
        ray.Perform(gp_Lin((p + n * 2e-3).toPnt(), to), 0.0, 1e6)
        return ray.NbPnt() == 0

    flat = lambda p: [round(p.dot(x), 5) + 0.0, round(p.dot(y), 5) + 0.0]  # noqa: E731

    def runs(place, test, N):
        """The parts of a curve that are seen and those that are not: [(from, to, seen)] with 0 … 1 along it"""
        T = [i / N for i in range(N + 1)]
        S = [free(test(min(max(t, 1e-3), 1 - 1e-3))) for t in T]
        L, a = [], 0.0
        for i in range(N):
            if S[i] != S[i + 1]:
                lo, hi = T[i], T[i + 1]
                for _ in range(10):
                    m = (lo + hi) / 2
                    lo, hi = (m, hi) if free(test(m)) == S[i] else (lo, m)
                L.append((a, lo, S[i]))
                a = lo
        return L + [(a, 1.0, S[-1])]

    for i, q in enumerate(rows):
        o, d, R, r = cq.Vector(*q["o"]), cq.Vector(*q["dir"]), (q["major"] if q["inner"] else q["minor"]) / 2, q["r"]
        L, big, along = q["len"], q["major"] / 2, d.dot(n)
        sl = q["t"] / 2 * (-L if q["inner"] else L)  # how much the radius of a tapered thread changes over its length
        part = plane is not None and q["body"].split("/")[0] not in whole  # cut open
        curves = []

        def add(s, vis, thick=False):
            if vis or hidden:
                curves.append({"s": s, "vis": bool(vis), **({"thick": True} if thick else {})})

        if abs(along) > 1 - 1e-6:
            lo, hi = sorted((o.dot(n), (o + d * L).dot(n)))
            if part:
                if lo > plane - 1e-6:
                    continue
                hi = min(hi, plane)
            k, c, u = "end", o + n * (hi - o.dot(n)), x * math.cos(0.7) + y * math.sin(0.7)
            vis = free(c + u * (0.99 * big if q["inner"] else r + 0.01))
            add({"t": "arc", "c": flat(c), "r": round(R, 5), "a0": round(math.pi / 2 + 0.12, 5), "a1": round(2 * math.pi - 0.12, 5)}, vis)
        elif abs(along) < 1e-6:
            u, off, k = d.cross(n), plane - o.dot(n) if part else None, "side"
            if part and off < -R + 1e-6:
                continue  # in front of the cut: gone
            wide = lambda t: math.sqrt(max((R + sl * t) ** 2 - off * off, 0.0)) if part and off < R - 1e-6 else R + sl * t  # noqa: E731, B023
            w = wide(0)
            up = 0.0 if q["inner"] else math.sqrt(max(r * r - w * w, 0.0))
            if part and off < up:
                up = off
            vis = False
            for s in (1, -1):
                at = lambda t, s=s: o + d * (L * t) + u * (s * wide(t) * (0.99 if q["inner"] else 1)) + n * up  # noqa: E731
                for a, b, v in runs(at, at, 6):
                    if (b - a) * L > 1e-3:
                        vis = vis or v
                        add({"t": "line", "p1": flat(o + d * (L * a) + u * (s * wide(a))), "p2": flat(o + d * (L * b) + u * (s * wide(b)))}, v)
            if L < q["deep"] - 1e-3 or q["inner"] and q["blind"]:  # where the thread ends
                e, half = o + d * L, wide(1) if q["inner"] else big
                add({"t": "line", "p1": flat(e - u * half), "p2": flat(e + u * half)}, free(e - d * min(0.02, L / 4) + u * (0.99 * half) + n * up), True)
        else:
            k, v = "skew", d.cross(x if abs(d.dot(x)) < 0.9 else y).normalized()
            c, u, rr = (o, d.cross(v), big) if q["inner"] else (o + d * L, d.cross(v), big)
            if part and c.dot(n) > plane or not q["inner"] and L > q["deep"] - 1e-3:
                continue
            at = lambda t, m=1.0: c + (v * math.cos(2 * math.pi * t) + u * math.sin(2 * math.pi * t)) * (rr * m)  # noqa: E731, B023
            vis = False
            for a, b, w in runs(at, lambda t: at(t, 0.995 if q["inner"] else 1.002), 12):  # noqa: B023
                b = min(b, 0.75) if q["inner"] else b
                if w and b - a > 0.02:
                    vis, N = True, max(3, round(48 * (b - a)))
                    curves.append({"s": {"t": "poly", "pts": [flat(at(a + (b - a) * j / N)) for j in range(N + 1)]}, "vis": True, **({} if q["inner"] else {"thick": True})})
        if curves:
            out.append({"i": i, "k": k, "p": flat(o), "d": flat(d), "vis": bool(vis), "curves": curves})
    return out
