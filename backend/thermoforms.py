"""What a vacuum forming tool asks of its part beyond the mould's reading (mouldpart.py). The tool stands under the part and touches its lower skin;
the flat sheet lies at z = 0. "female": the part hangs into the tool, its opening looks up; "male": it is drawn over the tool."""
import math

import cadquery as cq
import numpy as np

import evaluate
import mouldpart
from gating import posed
from kernel import Body
from molds import box_of

FINE = 128  # places along the longer side of the part
EDGE = 10  # how far round the part the tool is looked at
DRAFT = {"female": 3, "male": 5}  # degrees


def level_of(low, high, under, s, b, tool):
    """The height of the flat sheet: the underside of the rim, or the end of the wall where there is no rim"""
    on = np.pad(np.isfinite(low), 1)
    edge = on[1:-1, 1:-1] & ~(on[:-2, 1:-1] & on[2:, 1:-1] & on[1:-1, :-2] & on[1:-1, 2:])
    end = b.zmax if tool == "female" else b.zmin
    far = high if tool == "female" else low
    rim = edge & under & (high - low < 1.6 * s + 0.1) & (np.abs(far - end) < 0.5 * s)
    if rim.sum() > 0.6 * edge.sum():
        z = float(np.median(low[rim]))
        return (end - s if abs(end - s - z) < 0.2 * s else z) if tool == "female" else end
    return end


def feet(xs, ys, low, flat, step):
    """Where the sheet arrives last: [places at the foot of a wall or in a trough], [other level places]; each [x, y, z of the tool]"""
    k = max(2, math.ceil(EDGE / step))
    Z, F = np.pad(low, k), np.pad(flat, k, constant_values=True)  # round the part the tool is level at z = 0
    out = np.pad(np.isfinite(low), k)
    seen = np.isfinite(Z)
    if len(xs) > 2 and len(ys) > 2:  # gaps in the grid that belong to the outside
        todo, free = [(0, 0)], np.zeros(Z.shape, bool)
        free[0, 0] = True
        while todo:
            i, j = todo.pop()
            for a, c in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= a < Z.shape[0] and 0 <= c < Z.shape[1] and not free[a, c] and not out[a, c]:
                    free[a, c] = True
                    todo.append((a, c))
        Z, F, seen = np.where(free, 0, Z), F | free, seen | free
    X, Y = xs[0] + step * (np.arange(Z.shape[0]) - k), ys[0] + step * (np.arange(Z.shape[1]) - k)
    feet_, level = [], []
    for i in range(1, Z.shape[0] - 1):
        for j in range(1, Z.shape[1] - 1):
            if not seen[i, j]:
                continue
            N = Z[i - 1:i + 2, j - 1:j + 2] - Z[i, j]
            up = np.nan_to_num(N, nan=0) > 0.05
            if F[i, j] and up.any():
                a, c = np.nonzero(up)
                d = np.array([a.mean() - 1, c.mean() - 1])
                size = float(np.hypot(*d))
                push = max(0.5 * step, 0.6) / size if size > 0.1 else 0
                feet_.append([X[i] - d[0] * push, Y[j] - d[1] * push, Z[i, j]])
            elif not F[i, j] and ((N[0, 1] > 1e-3 and N[2, 1] > 1e-3) or (N[1, 0] > 1e-3 and N[1, 2] > 1e-3)):
                feet_.append([X[i], Y[j], Z[i, j]])
            elif F[i, j] and out[i, j] and (i + j) % 2 == 0:
                level.append([X[i], Y[j], Z[i, j]])
    return tuple([[round(float(c), 3) for c in q] for q in L[:: max(1, math.ceil(len(L) / 700))]] for L in (feet_, level))


def curves(w):
    """A closed outline as lines and arcs; other curves become short lines"""
    out = []
    for e in w.Edges():
        a, b, m = (e.positionAt(t).toTuple()[:2] for t in (0, 1, 0.5))
        if e.geomType() == "CIRCLE":
            c, r = e.arcCenter().toTuple()[:2], e.radius()
            if e.IsClosed():
                return [{"t": "circle", "c": [round(v, 4) for v in c], "r": round(r, 4)}]
            t = [math.atan2(p[1] - c[1], p[0] - c[0]) for p in (a, m, b)]
            t = t if (t[1] - t[0]) % (2 * math.pi) < (t[2] - t[0]) % (2 * math.pi) else t[::-1]
            out.append({"t": "arc", "c": [round(v, 4) for v in c], "r": round(r, 4), "a0": round(t[0], 6), "a1": round(t[0] + (t[2] - t[0]) % (2 * math.pi), 6), "ends": [a, b]})
        else:
            P = [q.toTuple()[:2] for q in e.positions(np.linspace(0, 1, 2 if e.geomType() == "LINE" else 13))]
            out += [{"t": "line", "p1": [round(v, 4) for v in p], "p2": [round(v, 4) for v in q], "ends": [p, q]} for p, q in zip(P, P[1:])]
    return [{k: v for k, v in c.items() if k != "ends"} for c in out]


def hollows(shape, z):
    """The openings in the section of the part at a height: [(outline as points, wire)]"""
    out = []
    for f in shape.intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, z), (0, 0, 1))).Faces():
        for w in f.innerWires():
            P = [[q.toTuple()[:2] for q in e.positions(np.linspace(0, 1, 2 if e.geomType() == "LINE" else 25))] for e in w.Edges()]
            out.append((np.array(mouldpart.chained(P)[:-1]), w))
    return out


def within(P, X, Y):
    """Which places lie inside an outline"""
    odd = np.zeros(X.shape, bool)
    for (x0, y0), (x1, y1) in zip(P, np.roll(P, -1, axis=0)):
        if y0 != y1:
            odd ^= ((y0 > Y) != (y1 > Y)) & (X < (x1 - x0) * (Y - y0) / (y1 - y0) + x0)
    return odd


def pockets(shape, s, b, xs, ys, low, high, tool):
    """The hollows of the part: outline at the rim, depth, narrowest width and, for a plug, the outline of the hollow near its floor"""
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    z = 1e-2 if tool == "male" else min(0.5 * s, 0.5 * b.zmax) if b.zmax > 1e-3 else -1e-2  # a male tool is widest at the sheet
    out = []
    for P, _ in hollows(shape, z):
        at = within(P, X, Y) & np.isfinite(low)
        if at.sum() < 4:
            continue
        depth = -float(low[at].min()) if tool == "female" else float(low[at].max())
        if depth < 2 * s:
            continue  # a hole or a shallow mark
        A, B = P, np.roll(P, -1, axis=0)
        q = np.stack([X[at], Y[at]], 1)[:, None]
        d = B - A
        t = np.clip(((q - A) * d).sum(2) / np.maximum((d * d).sum(1), 1e-12), 0, 1)
        wide = 2 * float(np.linalg.norm(q - A - t[..., None] * d, axis=2).min(axis=1).max())
        one = {"P": [[round(float(c), 3) for c in p] for p in P], "depth": round(depth, 3), "wide": round(wide, 2)}
        if tool == "female":
            deep = [(abs(Q[:, 0] @ np.roll(Q[:, 1], -1) - Q[:, 1] @ np.roll(Q[:, 0], -1)) / 2, Q, w) for Q, w in hollows(shape, -0.8 * depth) if within(P, *Q.mean(axis=0).reshape(2, 1)).all()]
            if deep:
                _, Q, w = max(deep, key=lambda k: k[0])
                one["foot"] = {"loop": curves(w), "mid": [round(float((Q[:, k].min() + Q[:, k].max()) / 2), 3) for k in (0, 1)], "size": [round(float(np.ptp(Q[:, k])), 3) for k in (0, 1)]}
        out.append(one)
    return out


def look(shape, s, tool):
    """The part over or in its tool, moved so that the sheet lies at z = 0: (what the tool needs to know, by how much it was moved)"""
    b = box_of(shape)
    _, _, low, high, under, *_ = mouldpart.looks(Body(shape.wrapped, fid="p"), FINE)
    z = level_of(low, high, under, s, b, tool)
    shape = shape.moved(cq.Location(cq.Vector(0, 0, -z)))
    part, b = Body(shape.wrapped, fid="p"), box_of(shape)
    xs, ys, low, high, under, _, step = mouldpart.looks(part, FINE)
    F, L = feet(xs, ys, low, under, step)
    if tool == "female":  # the rim lies on the tool from the beginning
        F, L = ([q for q in k if q[2] < -0.5 * s] for k in (F, L))
    tri = evaluate.triangles(part)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    lean = np.abs(n[:, 2]) / np.where(size > 0, size, 1)
    on = np.isfinite(low)
    return {
        "box": [round(v, 4) for v in (b.xmin, b.ymin, b.zmin, b.xmax, b.ymax, b.zmax)], "feet": F, "flats": L, "pockets": pockets(shape, s, b, xs, ys, low, high, tool),
        "air": round(float(np.abs(low[on]).sum()) * step * step, 1), "steep": round(float(size[lean < math.sin(math.radians(DRAFT[tool] - 0.1))].sum() / size.sum()), 4),
    }, -z


def read(st, p):
    q, shape = mouldpart.read(st, p)
    keep = {k: q[k] for k in ("V", "A", "proj", "side", "slides", "way")}
    s = round(q["s"], 3)
    female, z = look(posed(shape, True, 0), s, "female")
    shape = posed(shape, True, z)
    male, up = look(posed(shape, True, 0), s, "male")
    return {**keep, "s": s, "box": female["box"], "female": female, "male": {**male, "pose": {"flip": 1, "z": round(up, 4)}}}, shape
