"""Parting surfaces that are not one plane: where a stretch of the rim lies higher or lower than the rest, the halves would meet there on an
upright wall right along the part. A pad beside that stretch moves the meeting place up or down with it, and its sides slope so that they close
without rubbing."""
import math

import cadquery as cq
import numpy as np

import evaluate
from kernel import Body, boolean

WIDE = 12  # how far a pad reaches out from the part
SLOPE = 7  # degrees of its sides: a common value for steel that shuts off against steel
LEAST, LOW = 8, 0.5  # a stretch shorter, or a step lower, than this stays as it is


def _resampled(P, step=1.0):
    """Points along a closed outline, about a millimetre apart, its corners kept"""
    out = []
    for a, b in zip(P, P[1:] + P[:1]):
        k = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k) if math.dist(a, b) > 1e-6]
    return np.array(out)


def _outward(Q):
    """At each point of a closed outline the way out of it"""
    d = np.roll(Q, -1, axis=0) - np.roll(Q, 1, axis=0)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    turn = (Q[:, 0] * np.roll(Q[:, 1], -1) - Q[:, 1] * np.roll(Q[:, 0], -1)).sum()
    return n if turn > 0 else -n


def _sides(Q, N, d):
    """The open line Q moved by d along N, each corner kept square"""
    return [(float(q[0] + n[0] * d), float(q[1] + n[1] * d)) for q, n in zip(Q, N)]


def steps(part, xs, ys, low, flat, outlines):
    """The stretches of the rim that lie off the plane z = 0: [{h, P}]; P: the foot of the pad beside it. outlines: a function that gives
    the outlines of the part at a height."""
    gone = ~np.isfinite(low)
    wide = np.pad(gone, 1, constant_values=True)
    beside = wide[:-2, 1:-1] | wide[2:, 1:-1] | wide[1:-1, :-2] | wide[1:-1, 2:]
    heights = sorted({round(float(z), 2) for z in low[beside & ~gone & flat] if abs(z) > LOW})
    tri, out = evaluate.triangles(part), []
    bottom = float(tri[:, :, 2].min()) - 1

    def under(P):  # the lowest skin over each place, inf beside the part
        o = np.column_stack([P, np.full(len(P), bottom)])
        return evaluate.first_hit(o, np.tile([0.0, 0.0, 1.0], (len(P), 1)), tri)[0] + bottom
    last = None
    for h in heights:
        if last is not None and h - last < 0.05:
            continue
        last = h
        loops = [P for P in outlines(h + 1e-2) if len(P) > 2]
        if not loops:
            continue
        for loop in loops:
            Q = _resampled([tuple(q) for q in loop])
            if len(Q) < 8:
                continue
            N = _outward(Q)
            on = (np.abs(under(Q - 0.15 * N) - h) < 0.03) & ~np.isfinite(under(Q + 0.3 * N))
            if on.all() or not on.any():
                continue
            k = int(np.argmin(on))  # starts where the rim is not at this height
            Q1, N1, on = np.roll(Q, -k, axis=0), np.roll(N, -k, axis=0), np.roll(on, -k)
            i = 0
            while i < len(on):
                if not on[i]:
                    i += 1
                    continue
                j = i
                while j + 1 < len(on) and on[j + 1]:
                    j += 1
                if np.linalg.norm(np.diff(Q1[i:j + 1], axis=0), axis=1).sum() >= LEAST:
                    a, n = Q1[i:j + 1], N1[i:j + 1].copy()
                    n[0], n[-1] = n[min(2, len(n) - 1)], n[max(-3, -len(n))]  # the last points lean round the corner of the step
                    keep = _few(a)
                    a, n = a[keep], n[keep]
                    inner = 0.5 + abs(h) * math.tan(math.radians(SLOPE))
                    P = _sides(a, n, WIDE) + _sides(a, n, -inner)[::-1]
                    if _simple(P):
                        out.append({"h": round(h, 4), "len": round(float(np.linalg.norm(np.diff(a, axis=0), axis=1).sum()), 2), "P": [[round(c, 3) for c in q] for q in P]})
                i = j + 1
    return out


def better(L, outline):
    """The height at which more than half of the rim lies, or 0: the halves should meet there"""
    sums = {}
    for q in L:
        sums[q["h"]] = sums.get(q["h"], 0) + q["len"]
    h = max(sums, key=sums.get, default=0)
    return h if h and sums[h] > 0.5 * sum(math.dist(a, b) for a, b in zip(outline, outline[1:] + outline[:1])) else 0


def _few(Q):
    """Of a row of points those that matter: its ends and where it bends"""
    keep = [0]
    for i in range(1, len(Q) - 1):
        a, b = Q[i] - Q[keep[-1]], Q[i + 1] - Q[i]
        if abs(a[0] * b[1] - a[1] * b[0]) > 0.02 * np.linalg.norm(a) * np.linalg.norm(b):
            keep.append(i)
    return [*keep, len(Q) - 1]


def _simple(P):
    """Whether an outline does not cross itself"""
    def side(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    E = list(zip(P, P[1:] + P[:1]))
    return not any(side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0 for i, (a, b) in enumerate(E) for c, d in E[i + 2:])


def pads(up, core, part, L, fid):
    """The halves with the pads [{h, P}] between them: a higher stretch stands on the lower half, a lower one hangs from the upper half"""
    for i, q in enumerate(L):
        h, P = float(q["h"]), q["P"]
        face = cq.Face.makeFromWires(cq.Wire.makePolygon([cq.Vector(float(x), float(y), 0) for x, y in P], close=True))
        pad = Body(cq.Solid.extrudeLinear(face, cq.Vector(0, 0, h), SLOPE).wrapped, fid=f"{fid}/d{i}")
        if h > 0:
            pad = boolean("cut", pad, [part], fid)
            more, less = core, up
        else:  # beside the part only: inside its outline the lower half keeps its steel
            pad = boolean("common", pad, [core], fid)
            slab = part.cq().intersect(cq.Face.makePlane(1e5, 1e5, (0, 0, h + 1e-3), (0, 0, 1)))
            inside = [Body(cq.Solid.extrudeLinear(f.outerWire(), [], cq.Vector(0, 0, -h + 1)).moved(cq.Location(cq.Vector(0, 0, -2e-3))).wrapped, fid=f"{fid}/w{i}{j}") for j, f in enumerate(slab.Faces())]
            pad = boolean("cut", pad, inside, fid) if pad and inside else pad
            more, less = up, core
        if pad is None:
            continue
        pad = max((Body(s.wrapped, fid=f"{fid}/d{i}") for s in pad.cq().Solids()), key=lambda s: s.volume())
        whole, rest = boolean("add", more, [pad], fid), boolean("cut", less, [pad], fid)
        if len(whole.cq().Solids()) != 1:
            continue  # it would not hang together with its half
        rest = max((s for s in rest.cq().Solids()), key=lambda s: s.Volume())
        rest = Body(rest.wrapped, fid=fid, tag="u" if h > 0 else "l")
        core, up = (whole, rest) if h > 0 else (rest, whole)
    return up, core
