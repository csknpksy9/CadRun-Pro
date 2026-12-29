"""What a forging die and its trimming die ask of its part beyond the mould's reading (mouldpart.py): how its metal is spread along it,
how much of its skin stands too steep, and how far the upper walls reach in from its rim."""
import numpy as np

import evaluate
import mouldpart
from kernel import Body

STEEP = 0.0174  # sine of 1°: a wall that stands steeper sticks in the die
STATIONS = 40


def spread(body):
    """The section of the part along its longer side: {way: "x" or "y", step, A: [mm²]}"""
    xs, ys, low, high, *_ = mouldpart.looks(body)
    b = body.cq().BoundingBox()
    H = np.nan_to_num(high - low)
    long = 0 if b.xlen >= b.ylen else 1
    cell = (b.ylen / len(ys)) if long == 0 else (b.xlen / len(xs))
    A = H.sum(axis=1 - long) * cell
    parts = np.array_split(A, min(STATIONS, len(A)))
    k = float(body.cq().Volume()) / max(1e-9, float(sum(p.sum() for p in parts)) * (b.xlen if long == 0 else b.ylen) / len(A))  # hollows inside count off evenly
    return {"way": "xy"[long], "step": round((b.xlen if long == 0 else b.ylen) / len(parts), 3), "A": [round(float(p.mean()) * k, 1) for p in parts]}


def steep(body):
    """The share of the skin that leans less than 1° from the pull"""
    tri = evaluate.triangles(body)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    lean = np.abs(n[:, 2]) / np.where(size > 0, size, 1)
    return round(float(size[lean < STEEP].sum() / max(size.sum(), 1e-9)), 4)


def skirt(body, outline):
    """How far the walls of the upper side reach in from the rim, mm: a trimming punch bears on what lies further in"""
    tri = evaluate.triangles(body)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    lean = n[:, 2] / np.where(size > 0, size, 1)
    wall = tri[(lean > 1e-3) & (lean < 0.5)]  # steeper than 60°
    if not len(wall):
        return 0.0
    a = np.array(max(outline, key=lambda P: abs(sum(q[0] * r[1] - q[1] * r[0] for q, r in zip(P, P[1:] + P[:1])))), float)
    d = np.roll(a, -1, axis=0) - a
    far = np.empty((len(wall), 3))
    for k in range(3):  # from each corner to the nearest side of the outline
        q = wall[:, k, None, :2] - a[None]
        t = np.clip((q * d).sum(axis=2) / np.maximum((d * d).sum(axis=1), 1e-12), 0, 1)
        far[:, k] = np.linalg.norm(q - t[..., None] * d, axis=2).min(axis=1)
    foot = far.min(axis=1) < 0.3  # those that begin at the rim
    if not foot.any():
        return 0.0
    reach, area = far[foot].max(axis=1), size[(lean > 1e-3) & (lean < 0.5)][foot]
    k = np.argsort(reach)  # a wall that crosses the part reaches far in at a few places only
    return round(float(reach[k][np.searchsorted(np.cumsum(area[k]), 0.9 * area.sum())]), 3)


def read(st, p):
    q, shape = mouldpart.read(st, p)
    body = Body(shape.wrapped, fid="p")
    outline = mouldpart.wires(shape, (q["gate"] or {"s": 1})["s"] * 1e-3, 49)  # the flash follows it, so it is taken finer
    return {**q, "outline": outline, "spread": spread(body), "steep": steep(body), "skirt": skirt(body, outline)}, shape
