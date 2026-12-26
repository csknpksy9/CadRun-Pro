"""CATIA parts whose shape cadmpeg reads only in pieces: it has the surfaces, but not which of them meet where.

Such a file also holds the triangles CATIA draws the part with, face by face, in the same order as the surfaces. Where the triangles
of two faces touch, there is their common edge; so the faces can be cut out of the exact surfaces and sewn together again.
The layout of the triangles is the one cadmpeg describes (Apache-2.0)."""
import math
import re
import struct
from collections import defaultdict

import cadquery as cq
import numpy as np
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge
from OCP.Geom import Geom_Circle, Geom_Line
from OCP.GeomAPI import GeomAPI_PointsToBSplineSurface
from OCP.GeomAbs import GeomAbs_C2
from OCP.TColgp import TColgp_Array2OfPnt
from OCP.gp import gp_Ax2, gp_Dir

import native_mend
from native_mend import Side, _arr, _pnt, _v

EXACT = 1e-3  # mm; the triangles are written with 7 digits, so this is well above their own error
POINTS = bytes.fromhex("ffff020001ff")
FACES = re.compile(rb"(?:[\x30\xb0]\x04\x04\xff.{4})+", re.S)
PACKET = re.compile(rb"(?=\x01[\x41-\x47\x49-\x4f])")


# ---------- the triangles ----------

def _points(data):
    """The table of points; a point can take coordinates over from the one before it"""
    at = data.find(POINTS)
    if at < 0 or data.find(POINTS, at + 1) >= 0:
        return None
    n, mode, p = struct.unpack_from("<I", data, at + 6)[0], data[at + 18], at + 19
    if mode == 1:
        return np.frombuffer(data, "<f4", 3 * n, p).reshape(-1, 3).astype(float)
    q = p + (n + 3) // 4
    if mode or data[q] != 255:
        return None
    numbers = np.frombuffer(data, "<f4", struct.unpack_from("<I", data, q + 1)[0], q + 5).tolist()
    out, i, last = [], 0, [0.0, 0.0, 0.0]
    for k in range(n):
        same = {0: 0, 1: 3, 2: 2, 3: 1}[data[p + k // 4] >> 2 * (k % 4) & 3]
        last = last[:same] + numbers[i:i + 3 - same]
        i += 3 - same
        out.append(last)
    return np.array(out) if i == len(numbers) and len(out[-1]) == 3 else None


def _count(data, p):
    return (data[p], p + 1) if data[p] != 255 else (struct.unpack_from("<I", data, p + 1)[0], p + 5)


def _packet(data, p, width, wide):
    """The triangles of one face → (where they end, triangles as numbers of points), or None where there are none"""
    kind, p, n = data[p + 1], p + 2, [0, 0, 0]
    for k in range(3):  # single triangles, strips and fans
        if kind & 1 << k:
            n[k], p = _count(data, p)
    if data[p] != 255:
        return None
    total, p = struct.unpack_from("<I", data, p + 1)[0], p + 5
    if not 0 < total <= (len(data) - p) // width or n[1] + n[2] > total:
        return None
    if kind & 8:
        normal = struct.unpack_from("<3f", data, p)
        p += 12
        if not abs(sum(x * x for x in normal) - 1) < 1e-6:
            return None
    if kind == 0x42 and n[1] == 2 and data[p] + data[p + 1] == total:
        sizes, p = [data[p], data[p + 1]], p + 2
    else:
        sizes = []
        for _ in range(n[1] + n[2]):
            s, p = (data[p] << 8 | data[p + 1], p + 2) if wide else _count(data, p)
            sizes.append(s)
        if 3 * n[0] + sum(sizes) != total:
            return None
    end = p + total * width
    if end > len(data):
        return None
    h = [int.from_bytes(data[k:k + width], "big") for k in range(p, end, width)]
    out, h = [h[3 * k:3 * k + 3] for k in range(n[0])], h[3 * n[0]:]
    for k, s in enumerate(sizes):
        q, h = h[:s], h[s:]
        if k < n[1]:
            out += [[q[i + i % 2], q[i + 1 - i % 2], q[i + 2]] for i in range(s - 2)]
        else:
            out += [[q[0], q[i], q[i + 1]] for i in range(1, s - 1)]
    return end, out


def _chain(ending, end, n):
    """n packets, each ending where the next begins and the last one at end"""
    dead, way = set(), [(end, iter(ending.get(end, [])))]
    got = []
    while way:
        if len(got) == n:
            return got[::-1]
        for start, tris in way[-1][1]:
            if (start, len(got) + 1) not in dead:
                got.append(tris)
                way.append((start, iter(ending.get(start, []))))
                break
        else:
            dead.add((way.pop()[0], len(got)))
            if got:
                got.pop()
    return None


def triangles(data):
    """→ (points, [the triangles of each face]), or None where the file has none that can be read"""
    try:
        points = _points(data)
    except (IndexError, struct.error, ValueError):
        return None
    rows = max(FACES.finditer(data), key=lambda m: len(m.group()), default=None)
    if points is None or rows is None:
        return None
    before = data[:rows.start()]
    starts = [m.start() for m in PACKET.finditer(before)]
    for width, wide in ((2, False), (2, True), (1, False), (3, False)):
        ending = defaultdict(list)
        for s in starts:
            try:
                got = _packet(before, s, width, wide)
            except (IndexError, struct.error):
                continue
            if got:
                ending[got[0]].append((s, got[1]))
        faces = _chain(ending, len(before), len(rows.group()) // 8)
        if faces and max(i for f in faces for t in f for i in t) < len(points):
            return points, faces
    return None


# ---------- the shape ----------

def _rolled(d):
    """The surface of a ball that changes its size on the way: both ends of its arc, its centre and the angle, each with two
    derivatives at a few places, and polynomials of degree 5 between them"""
    s = [(x["knot"], *([np.concatenate([_v(q["first_limit"]), _v(q["second_limit"]), _v(q["center"]), [q["angle"]]])
                        for q in (x["site"], x["site"]["first_derivative"], x["site"]["second_derivative"])])) for x in d["stations"]]
    rows, m = [], 17
    for k, ((t0, p0, v0, a0), (t1, p1, v1, a1)) in enumerate(zip(s, s[1:])):
        w = t1 - t0
        ends = np.array([p0, v0 * w, a0 * w * w, p1, v1 * w, a1 * w * w])
        c = np.linalg.solve([[1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0], [0, 0, 2, 0, 0, 0], [1] * 6, [0, 1, 2, 3, 4, 5], [0, 0, 2, 6, 12, 20]], ends)
        steps = [i / 8 for i in range(8 if k < len(s) - 2 else 9)]
        steps = ([-0.1] if k == 0 else []) + steps + ([1.1] if k == len(s) - 2 else [])
        rows += [np.array([u ** i for i in range(6)]) @ c for u in steps]
    P = TColgp_Array2OfPnt(1, len(rows), 1, m)
    for i, q in enumerate(rows, 1):
        o, x, y, angle = q[6:9], q[:3] - q[6:9], q[3:6] - q[6:9], q[9]
        r = np.linalg.norm(x)
        x = x / r
        y = y - x * np.dot(x, y)
        y /= np.linalg.norm(y)
        for j in range(m):
            t = angle * (-0.05 + 1.1 * j / (m - 1))
            P.SetValue(i, j + 1, _pnt(o + r * (math.cos(t) * x + math.sin(t) * y)))
    f = GeomAPI_PointsToBSplineSurface(P, 3, 8, GeomAbs_C2, 1e-5)
    return f.Surface() if f.IsDone() else None


def _turned(g, at):
    """A round surface with its seam and its poles away from the points that are used of it"""
    if g.get("kind") not in ("cylinder", "cone", "sphere", "torus"):
        return g
    o = _v(g.get("origin") or g["center"])
    if g["kind"] == "sphere":
        m = (at - o).mean(axis=0)
        if np.linalg.norm(m) < 1e-3 * abs(g["radius"]):
            return g
        x = -m / np.linalg.norm(m)
        z = np.cross(x, np.eye(3)[np.argmin(np.abs(x))])
        return {**g, "axis": dict(zip("xyz", z / np.linalg.norm(z))), "ref_direction": dict(zip("xyz", x))}
    z, x = _v(g["axis"]), _v(g["ref_direction"])
    y = np.cross(z, x)
    t = np.sort(np.arctan2((at - o) @ y, (at - o) @ x))
    gap = np.append(t[1:], t[0] + 2 * math.pi) - t
    k = int(np.argmax(gap))
    a = t[k] + gap[k] / 2
    return {**g, "ref_direction": dict(zip("xyz", math.cos(a) * x + math.sin(a) * y))}


def _surfaces(geometry, points, faces):
    """The surface of each face: the one with the same number, or else another one that all its points lie on"""
    model = native_mend.Model(geometry)
    plain = {s["id"]: s["geometry"].get("value") or {} for s in geometry["surfaces"]}
    made = {}
    for p in geometry.get("procedural_surfaces") or []:
        if p["definition"]["kind"] == "rolling_ball_jet":
            made[p["surface"]] = _rolled(p["definition"])
    order = [s["id"] for s in geometry["surfaces"]]
    out = []
    for i, f in enumerate(faces):
        at = points[np.unique(f)]
        few = at[np.linspace(0, len(at) - 1, min(len(at), 60)).astype(int)]
        same = [s for s in order if s.endswith(f"surf#{i}")]
        for s in same + [s for s in order if s not in same]:
            shape = made.get(s) or model._plain(_turned(plain[s], at))
            if shape is None:
                continue
            side = Side(shape)
            if all(np.linalg.norm(side.foot(p)[0] - p) < EXACT for p in few):
                out.append(shape)
                break
        else:
            return None
    return out


def _curve(at, sides, closed):
    """The edge through a row of points: a line or an arc where they lie on one and it lies in both surfaces"""
    def fits(e):
        return all(np.linalg.norm(s.foot(p)[0] - p) < EXACT for s in sides for p in (_arr(e.positionAt((i + 0.5) / 12).toPnt()) for i in range(12)))
    a, b = at[0], at[-1]
    d = b - a
    if not closed and np.abs(np.cross(at - a, d / np.linalg.norm(d))).max() < EXACT / 10:
        e = cq.Edge(BRepBuilderAPI_MakeEdge(Geom_Line(_pnt(a), gp_Dir(*d)), _pnt(a), _pnt(b)).Edge())
        if fits(e):
            return e
    if len(at) > 3:
        o = at.mean(axis=0)
        x, y, z = np.linalg.svd(at - o)[2]
        u, v = (at - o) @ x, (at - o) @ y
        s = np.linalg.lstsq(np.array([u, v, np.ones(len(u))]).T, u * u + v * v, rcond=None)[0]
        c, r = o + s[0] / 2 * x + s[1] / 2 * y, math.sqrt(max(s[2] + (s[0] ** 2 + s[1] ** 2) / 4, 0))
        if r and np.abs((at - o) @ z).max() < EXACT / 5 and np.abs(np.linalg.norm(at - c, axis=1) - r).max() < EXACT / 5:
            turn = np.cross(a - c, at[1] - c)
            circle = Geom_Circle(gp_Ax2(_pnt(c), gp_Dir(*turn), gp_Dir(*(a - c))), r)
            w = np.cross(turn / np.linalg.norm(turn), (a - c) / r)
            end = 2 * math.pi if closed else math.atan2(np.dot(b - c, w), np.dot(b - c, a - c) / r) % (2 * math.pi)
            e = cq.Edge(BRepBuilderAPI_MakeEdge(circle, 0.0, end).Edge())
            if fits(e):
                return e
    return native_mend.laid(list(at), sides)


def _borders(points, faces, corners):
    """The rows of points along which two faces meet → [(points, face on the left, face on the right)]"""
    side = {}
    for i, f in enumerate(faces):
        for t in f:
            if len(set(t)) < 3:
                continue
            for a, b in zip(t, t[1:] + t[:1]):
                if (a, b) in side:
                    return None
                side[a, b] = i
    if any((b, a) not in side for a, b in side):  # the triangles do not close
        return None
    after = defaultdict(list)
    for (a, b), i in side.items():
        if side[b, a] != i:
            after[a].append(b)
    fixed = {p for p, n in after.items() if p in corners or len(n) != 2}
    rows, seen = [], set()
    for start in [*fixed, *(p for p in after if p not in fixed)]:
        for b in after[start]:
            if (start, b) in seen:
                continue
            row = [start, b]
            while row[-1] not in fixed and row[-1] != start:
                row.append(next(q for q in after[row[-1]] if q != row[-2]))
            seen.update(zip(row, row[1:]))
            seen.update(zip(row[::-1], row[-2::-1]))
            rows.append((row, side[row[0], row[1]], side[row[1], row[0]]))
    return rows


def _loops(rows):
    """The numbers of the edges round a face, loop by loop"""
    left, out = dict(rows), []
    while left:
        k, (a, b) = left.popitem()
        loop, first = [k], a
        while b != first:
            k = next((k for k, (p, _) in left.items() if p == b), None)
            if k is None:
                return None
            loop.append(k)
            b = left.pop(k)[1]
        out.append(loop)
    return out


def rebuilt(data, geometry):
    """The part as a closed solid, or None where that does not come out the way CATIA draws it"""
    got = triangles(data) if geometry and geometry.get("surfaces") else None
    if not got:
        return None
    points, faces = got
    _, first, weld = np.unique(points, axis=0, return_index=True, return_inverse=True)
    points, weld = points[first], weld.ravel()
    faces = [[[int(weld[i]) for i in t] for t in f] for f in faces]
    place = {tuple(p): i for i, p in enumerate(points.astype("<f4").tolist())}
    corners = {place.get(tuple(_v(p["position"]).astype("<f4").tolist())) for p in geometry.get("points") or []}
    rows = _borders(points, faces, corners)
    surfaces = _surfaces(geometry, points, faces) if rows else None
    if not surfaces:
        return None
    sides = [Side(s) for s in surfaces]
    edges = {f"e{k}": (_curve(points[r], [sides[a], sides[b]], r[0] == r[-1]), True) for k, (r, a, b) in enumerate(rows)}
    around = defaultdict(list)
    for k, (r, a, b) in enumerate(rows):
        around[a].append((f"e{k}", (r[0], r[-1])))
        around[b].append((f"e{k}", (r[-1], r[0])))
    model = {"faces": [], "loops": [], "coedges": [{"id": k, "edge": k} for k in edges], "edges": [{"id": k} for k in edges]}
    for i in range(len(faces)):
        loops = _loops(around[i])
        if not loops:
            return None
        model["faces"].append({"id": f"f{i}", "surface": f"s{i}", "loops": {"loops": [f"f{i}l{k}" for k in range(len(loops))]}})
        model["loops"] += [{"id": f"f{i}l{k}", "boundary": {"coedges": l}} for k, l in enumerate(loops)]
    model["surfaces"] = [{"id": f"s{i}", "geometry": {"kind": "solved"}} for i in range(len(faces))]
    m = native_mend.Mender(cq.Compound.makeCompound([]), model, {})
    m.model.done = {f"s{i}": s for i, s in enumerate(surfaces)}
    m.made = edges
    done = []
    for i, f in enumerate(faces):
        face = m.face(f"f{i}")[0]
        A = points[np.array(f)]
        size = np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1).sum() / 2
        if face is None or abs(face.Area() - size) > 0.05 * size + 0.01:
            return None
        done.append(face)
    A = points[np.array([t for f in faces for t in f])]
    volume = np.einsum("ij,ij->i", A[:, 0], np.cross(A[:, 1], A[:, 2])).sum() / 6
    out = native_mend.sewn(done)
    solids = out.Solids()
    if len(out.Faces()) != sum(len(s.Faces()) for s in solids) or abs(sum(s.Volume() for s in solids) - abs(volume)) > 0.02 * abs(volume):
        return None
    return out
