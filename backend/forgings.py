"""What a forging die asks of its part beyond the mould's reading (mouldpart.py): how its metal is spread along it and how much of its skin stands too steep."""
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


def read(st, p):
    q, shape = mouldpart.read(st, p)
    body = Body(shape.wrapped, fid="p")
    outline = mouldpart.wires(shape, (q["gate"] or {"s": 1})["s"] * 1e-3, 49)  # the flash follows it, so it is taken finer
    return {**q, "outline": outline, "spread": spread(body), "steep": steep(body)}, shape
