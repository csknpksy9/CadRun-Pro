"""What a forging die and its trimming die ask of its part beyond the mould's reading (mouldpart.py): how its metal is spread along it,
how much of its skin stands too steep, how far the upper walls reach in from its rim and the lower walls of its holes out from them."""
import numpy as np

import evaluate
import kernel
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


def skirt(body, loop, way=1):
    """How far the walls of the upper side (way = 1) or the lower one (-1) reach away from a rim, mm. A trimming punch bears on what lies
    further in than the walls at the outer rim, a piercing die on what lies further out than those of a hole."""
    tri = evaluate.triangles(body)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    size = np.linalg.norm(n, axis=1)
    lean = way * n[:, 2] / np.where(size > 0, size, 1)
    steep = (lean > 1e-3) & (lean < 0.5)  # than 60°
    wall = tri[steep]
    if not len(wall):
        return 0.0
    a = np.array(loop, float)
    d = np.roll(a, -1, axis=0) - a
    far = np.empty((len(wall), 3))
    for k in range(3):  # from each corner to the nearest side of the outline
        q = wall[:, k, None, :2] - a[None]
        t = np.clip((q * d).sum(axis=2) / np.maximum((d * d).sum(axis=1), 1e-12), 0, 1)
        far[:, k] = np.linalg.norm(q - t[..., None] * d, axis=2).min(axis=1)
    face = np.concatenate([np.full(f["c"] // 3, i) for i, f in enumerate(kernel.mesh(body)["faces"])])[steep]
    foot = np.isin(face, face[far.min(axis=1) < 0.3])  # the faces that begin at the rim, with all their rows of triangles
    if not foot.any():
        return 0.0
    reach, area = far[foot].max(axis=1), size[steep][foot]
    k = np.argsort(reach)  # a wall that crosses the part reaches far in at a few places only
    return round(float(reach[k][np.searchsorted(np.cumsum(area[k]), 0.9 * area.sum())]), 3)


def read(st, p):
    q, shape = mouldpart.read(st, p)
    body = Body(shape.wrapped, fid="p")
    outline = mouldpart.wires(shape, (q["gate"] or {"s": 1})["s"] * 1e-3, 49)  # the flash follows it, so it is taken finer
    rim = max(outline, key=lambda P: abs(sum(q[0] * r[1] - q[1] * r[0] for q, r in zip(P, P[1:] + P[:1]))))
    under = [skirt(body, P, -1) for P in outline if P is not rim]  # one for each hole
    return {**q, "outline": outline, "spread": spread(body), "steep": steep(body), "skirt": skirt(body, rim), "under": under}, shape
