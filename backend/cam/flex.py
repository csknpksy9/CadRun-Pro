"""How far a part gives way in a clamping: under the push of each operation at the weakest place it cuts, and under the jaws themselves.

The part is meshed in the shape it has at the end of the clamping (pockets that wait for the next clamping are still full), held where the
jaws, the table or the clamps touch it. Everything is linear, so one answer per place and direction serves every force."""
import math

import cadquery as cq
import numpy as np
import shapely
from OCP.BRep import BRep_Tool
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_IN
from OCP.TopExp import TopExp
from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape
from scipy.spatial import cKDTree

import cad_engine
import fem
import meshing
from kernel import face_map, find_face
from . import hold, quick
from .turn import Turn

SPOTS, MANY = 8, 20000  # places that are looked at, each needs three answers; fewer where the mesh has more nodes than this
FILL = 30  # faces of pockets that wait for the next clamping: closing more of them takes the kernel minutes, and everything else waits
SKIP = ("probe", "partoff", "engrave")
ROUND = ("chuck", "pie", "collet")


class Shape:
    """A body as the mesher wants it"""

    def __init__(self, s):
        self.shape, self.map = s.wrapped, face_map(s.wrapped)

    def cq(self):
        return cq.Shape.cast(self.shape)


def pocket(solid, start):
    """The faces of a pocket from its floor: on over every edge that is hollow or smooth"""
    at, inside, seen, todo = TopTools_IndexedDataMapOfShapeListOfShape(), BRepClass3d_SolidClassifier(solid.wrapped), list(start), list(start)
    TopExp.MapShapesAndAncestors_s(solid.wrapped, TopAbs_EDGE, TopAbs_FACE, at)
    while todo:
        f = todo.pop()
        for e in cq.Face(f).Edges():
            if not at.Contains(e.wrapped) or BRep_Tool.Degenerated_s(e.wrapped):
                continue
            for g in at.FindFromKey(e.wrapped):
                if any(g.IsSame(q) for q in seen):
                    continue
                p = e.positionAt(0.5)
                a, b = cq.Face(f).normalAt(p), cq.Face(g).normalAt(p)
                if a.dot(b) < 0.999:
                    w = p + (a - b).normalized() * 1e-3
                    inside.Perform(gp_Pnt(*w.toTuple()), 1e-7)
                    if inside.State() != TopAbs_IN:
                        continue
                seen.append(g)
                todo.append(g)
    return seen


def still_full(bodies, later):
    """The bodies with the pockets that are left to the next clamping not yet cut → (bodies, whether that worked)"""
    from prepare import without
    of, good, out = {}, True, dict(bodies)
    for r in later or []:
        try:
            bid, face = find_face(bodies, r)
            of.setdefault(bid, []).append(face)
        except (ValueError, KeyError):
            good = False
    for bid, F in of.items():
        b = bodies[bid]
        try:
            G = pocket(b.cq(), F)
            whole = b.cq().Area()
            new = without(b, G) if len(G) <= FILL and sum(cq.Face(f).Area() for f in G) < 0.5 * whole else None
        except Exception:  # every error of the kernel is a class of its own
            new = None
        if new is None:
            good = False
        else:
            out[bid] = Shape(new)
    return out, good


def touching(job, X, tri):
    """Where the part is held: (triangles that can not move, triangles that only stand on something), and of the first those the jaws press"""
    C, lo = X[tri[:, 3:]].mean(1), float(job.mesh.lo[2])
    none = np.zeros(len(tri), bool)
    if not job.held or (job.setup.get("hold") or {}).get("raw"):
        rest = C[:, 2] < lo + 0.05  # cut from a bar that goes on below, or standing on the table
        return rest, none, none
    fast, on, jaw, P = none.copy(), none.copy(), none.copy(), shapely.points(C[:, :2])
    whole = job.setup["hold"]["k"] in ("vac", "mag")
    for q in job.held:
        near = shapely.distance(P, q["P"]) < 0.6
        if q.get("up"):
            if q["name"] == "Pabuç":
                fast |= near & (np.abs(C[:, 2] - q["z0"]) < 0.3)
            continue
        side = near & (C[:, 2] > max(q["z0"], lo + 0.05)) & (C[:, 2] < q["z1"])
        fast |= side
        jaw |= side
        under = near & (np.abs(C[:, 2] - q["z1"]) < 0.05)
        if whole:
            fast |= under
        else:
            on |= under
    return fast, on & ~fast, jaw


def reached(leg, op, tool, r, X, back):
    """Places of the part that an operation comes to, as places of X"""
    moves = [m for m in r["moves"] if m[0] != "thread"]
    A, B, N = hold.pieces(moves, 1.0)
    if not len(A):
        return np.zeros(0, int)
    use = np.array([m[0] != 0 for m in moves])[N]
    A, B = A[use], B[use]
    if not len(A):
        return np.zeros(0, int)
    n = np.maximum(1, np.ceil(np.linalg.norm(B - A, axis=1) / 2)).astype(int)
    if n.sum() > 4000:
        n = np.maximum(1, (n * 4000 / n.sum()).astype(int))
    P = np.concatenate([a + (b - a) * (np.arange(1, k + 1)[:, None] / k) for a, b, k in zip(A, B, n)])
    if leg.kind == "turn" and op["k"] in Turn.KINDS:  # the part turns: every place of that radius
        Q = np.c_[np.hypot(X[:, 0], X[:, 1]), X[:, 2]]
        d = cKDTree(np.c_[np.abs(P[:, 0]), P[:, 2]]).query(Q)[0]
        return np.flatnonzero(d < 1.5)
    R = float(tool.get("d") or 10) / 2
    deep = float(op.get("ap") or 0) or 2 * R
    H = np.arange(0, deep + 1e-9, max(1.0, deep / 4))
    W = back(np.concatenate([P + (0, 0, h) for h in H]))
    return np.flatnonzero(cKDTree(W).query(X)[0] < R + 1.0)


def spots(field, L, X, size):
    """The two weakest places among L that lie apart"""
    out, L = [], L[np.argsort(-field[L])]
    for i in L:
        if all(np.linalg.norm(X[i] - X[j]) > 0.3 * size for j in out):
            out.append(int(i))
        if len(out) == 2:
            break
    return out


def bending(feats, legs, tools, mach, E, nu, N=0.0, level="coarse"):
    """legs: the clamping and its milling directions, [{setup, ops: [{..., F: push in N}]}]; N: what the jaws press with.
    → {ops: {id: {u: mm, at}}, squeeze: mm or None, full: whether pockets left for later could be counted as full, nodes}"""
    from .job import compute, job_of
    R = [compute(feats, g["setup"], g["ops"], tools, mach)["ops"] for g in legs]
    with cad_engine._lock:
        jobs = [job_of(feats, g["setup"])[1] for g in legs]
        job = jobs[0]
        if job.open:
            raise ValueError("Esneme hesabı katı gövde ister")
        bodies, full = still_full(job.bodies, legs[0]["setup"].get("later"))
        model = meshing.Model(bodies)
    m = meshing.build(model, {"level": level, "ease": True, "curved": False})
    T0 = job.mesh.T
    X, T, tri = m.X @ T0[:, :3].T + T0[:, 3], m.T, m.tri
    if np.linalg.det(T0[:, :3]) < 0:
        raise ValueError("Bağlama eksenleri ters")
    n, size = len(X), float(np.ptp(X, axis=0).max())
    lam, mu = (np.full(len(T), v) for v in fem.lame(E, nu))
    pat = fem.Pattern(T, n)
    data = fem.stiffness(X, T, lam, mu, pat)
    K = pat.matrix(data)
    fast, on, jaw = touching(job, X, tri)
    if fast.sum() < 3:
        raise ValueError("Parçanın bağlamaya değdiği yer bulunamadı; Bağlama Şekli ile tutma şeklini seçin")
    H = fem.Holds(n)
    a = np.unique(tri[fast])
    for d in np.eye(3):
        H.add(a, d)
    if on.any():
        H.add(np.setdiff1d(np.unique(tri[on]), a), (0, 0, 1))
    Q, held, val = H.close()
    S = quick.System(pat, data, T, X, Q, held, fem.rigid(X))
    skin = np.setdiff1d(np.unique(tri), np.flatnonzero(held.any(1)))
    # a push spread over the whole skin shows which places are weak
    weak = np.zeros(n)
    for u in S.each(K, [fem.spread(X, tri, np.broadcast_to(d, (len(tri), 7, 3)), n) for d in np.eye(3)], val, 1e-2):
        weak += np.linalg.norm(u, axis=1) ** 2
    found, places = [], []
    for g, leg, res in zip(legs, jobs, R):
        W = T0 @ np.vstack([np.c_[leg.mesh.T[:, :3].T, -leg.mesh.T[:, :3].T @ leg.mesh.T[:, 3]], [0, 0, 0, 1]])  # from this direction to the clamping
        back = lambda P, W=W: P @ W[:, :3].T + W[:, 3]  # noqa: E731
        by = {t["id"]: t for t in tools}
        for op in g["ops"]:
            r, tool = res.get(op["id"]), by.get(op.get("tool"))
            if op.get("off") or op["k"] in SKIP or not r or r.get("error") or not tool or not float(op.get("F") or 0) > 0:
                continue
            L = reached(leg, op, tool, r, X[skin], back)
            if len(L):
                found.append((op, W[:, 2], leg.kind == "turn" and op["k"] in Turn.KINDS, spots(weak, skin[L], X, size)))
    step, most = 0.06 * size, max(2, min(SPOTS, int(SPOTS * MANY / n)))
    for *_, L in sorted(found, key=lambda q: -max(weak[i] for i in q[3])):
        for i in L:
            if len(places) < most and all(np.linalg.norm(X[i] - X[j]) > step for j in places):
                places.append(i)
    give, pushed, patch = {}, [], max(2.0, 0.6 * m.info["size"])
    for i in places:
        C = X[tri[:, 3:]].mean(1)
        near = np.linalg.norm(C - X[i], axis=1) < patch
        near[(tri == i).any(1)] = True
        f0 = fem.spread(X, tri[near], np.ones((int(near.sum()), 7, 1)), n)[:, 0]
        f0 /= f0.sum()
        pushed.append(f0)
    U = S.each(K, [f0[:, None] * d for f0 in pushed for d in np.eye(3)], val, 1e-3)
    for m3, (i, f0) in enumerate(zip(places, pushed)):
        C = np.einsum("n,nij->ij", f0, np.stack(U[3 * m3:3 * m3 + 3], 2))
        give[i] = (C + C.T) / 2
    out = {}
    for op, ax, turns, L in found:
        best = (-1.0, None)
        for i in L:
            j = min(places, key=lambda j: np.linalg.norm(X[i] - X[j]))
            C, F = give[j] * math.sqrt(weak[i] / weak[j]), float(op["F"])  # a place that was not looked at itself: by how weak it is beside the nearest one
            if op["k"] in ("drill", "tdrill"):
                u = float(ax @ C @ ax) * F
            else:
                P = np.eye(3) if turns else np.eye(3) - np.outer(ax, ax)
                u = float(np.linalg.eigvalsh(P @ C @ P)[-1]) * F
            best = max(best, (u, [round(float(v), 2) for v in X[j]]), key=lambda q: q[0])
        out[op["id"]] = {"u": round(best[0], 5), "at": best[1]}
    k = (job.setup.get("hold") or {}).get("k")
    press = squeezed(job, X, T, tri, jaw, pat, data, K, N, k) if N > 0 and jaw.any() and k in (*ROUND, "vise", "soft") else None
    return {"ops": out, "squeeze": press, "full": full, "nodes": n}


def squeezed(job, X, T, tri, jaw, pat, data, K, N, k):
    """How far the jaws press the part out of shape, mm: N on both sides, or all around towards the axis"""
    n, t = len(X), tri[jaw]
    P, dA = fem.on_faces(X, t)
    if k in ROUND:
        c = hold.middle(job) + hold.turnback(job, job.setup["hold"]["c"]) if job.setup["hold"].get("c") else np.zeros(2)
        d = np.zeros_like(P)
        d[..., :2] = c - P[..., :2]
        d /= np.maximum(np.linalg.norm(d, axis=2, keepdims=True), 1e-9)
    else:
        a = math.radians(hold.val(job.setup["hold"], "a", 0) - hold.val(job.setup, "rot", 0))
        u = np.array((math.cos(a), math.sin(a), 0))
        d = -np.sign(dA @ u)[..., None] * u * (np.abs(dA @ u) > 0.7 * np.linalg.norm(dA, axis=2))[..., None]
        N = 2 * N
    w = np.linalg.norm(dA, axis=2)
    d *= np.maximum(-np.einsum("tqi,tqi->tq", d, dA) / np.maximum(w, 1e-12), 0)[..., None]  # only where the jaw faces the part
    f = fem.spread(X, t, d, n)
    total = float((np.linalg.norm(d, axis=2) * w).sum())
    if total <= 0:
        return None
    f *= N / total
    R = fem.rigid(X)
    at = np.unique(t)
    A = R[at].reshape(-1, 6)
    f[at] -= (A @ np.linalg.lstsq(A.T @ A, A.T @ f[at].ravel(), rcond=None)[0]).reshape(-1, 3)  # what is left of it holds itself
    a = int(np.argmin(X @ (1, 1, 1)))  # held at three places, so that it only stays where it is
    b = int(np.argmax(np.linalg.norm(X - X[a], axis=1)))
    e = (X[b] - X[a]) / np.linalg.norm(X[b] - X[a])
    far = np.linalg.norm(np.cross(X - X[a], e), axis=1)
    c = int(np.argmax(far))
    g = np.cross(e, X[c] - X[a])
    g /= np.linalg.norm(g)
    H = fem.Holds(n)
    for v in np.eye(3):
        H.add([a], v)
    H.add([b], g)
    H.add([b], np.cross(g, e))
    H.add([c], g)
    Q, held, val = H.close()
    U = quick.System(pat, data, T, X, Q, held, fem.rigid(X)).answer(K, f, val, tol=1e-4)
    B = R.reshape(-1, 6)
    U -= (B @ np.linalg.lstsq(B, U.ravel(), rcond=None)[0]).reshape(-1, 3)
    return round(float(np.linalg.norm(U[np.unique(tri)], axis=1).max()), 5)
