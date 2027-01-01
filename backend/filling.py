"""How molten plastic fills the cavity of an injection mould: the way of its front, pressure, temperature, frozen skin, weld lines, trapped air.

The walls of such parts are thin, so the melt runs along them with a profile across the gap (lubrication, Hele-Shaw). The pressure is worked
out on the solid mesh, each node with the conductance of the wall thickness there; across half that gap every node carries its own layers of
temperature and shear. Viscosity follows Cross and WLF. The front moves by the share of its volume that each node has filled (implicit, so
that a step may fill many nodes), melt behind it is carried along, cooled by the mould and warmed by shear."""
import math

import numpy as np
import pyamg
from scipy.sparse import coo_matrix, csr_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import cg
from scipy.spatial import cKDTree

SMALL = np.array([[0, 4, 6, 7], [1, 5, 4, 9], [2, 6, 5, 8], [3, 7, 9, 8], [4, 6, 7, 9], [4, 5, 6, 9], [6, 7, 9, 8], [5, 6, 9, 8]])  # a ten-node element as eight small ones
LAYERS = 14
STIFF = 1e6  # Pa s: a layer that no longer flows
WALL = 5000.0  # W/m²K from the plastic to the mould. Source: default of common filling programs


def viscosity(m, T, g, p=0.0):
    """Pa s at temperature T (°C), shear rate g (1/s) and pressure p (MPa), Cross-WLF: n, tau (Pa), D1 (Pa s), D2 (K), D3 (K/MPa), A1, A2 (K).
    Stiff below Tn (°C)."""
    x = np.maximum(T + 273.15 - m["D2"], 1e-3)
    e0 = np.exp(np.minimum(math.log(m["D1"]) - m["A1"] * (x - m.get("D3", 0) * p) / (m["A2"] + x), 60))
    e = e0 / (1 + (e0 * g / m["tau"]) ** (1 - m["n"]))
    return np.where(T < m["Tn"], STIFF, np.clip(e, 1e-3, STIFF))


def thickness(X, tri, V, A, most=300000, shape=False):
    """The wall thickness at each node: the widest ball inside the part that covers it. tri: outside, flat triangles seen from outside.
    shape: also how round the place is, 0 for a wall with two sides, 1 for a channel with skin all around"""
    P = X[tri]
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    size = np.linalg.norm(n, axis=1)
    P, n, size = P[size > 0], n[size > 0] / size[size > 0][:, None], size[size > 0] / 2
    guess = 2 * V / A
    step = max(0.3 * guess, math.sqrt(size.sum() / most))
    k = np.maximum(1, np.ceil(np.sqrt(2 * size) / step).astype(int))
    S, N = [], []
    for q in np.unique(k):  # places spread evenly over every triangle
        at = k == q
        i, j = np.meshgrid(np.arange(q), np.arange(q), indexing="ij")
        a = np.concatenate([np.stack([i, j], -1)[i + j < q] + 1 / 3, np.stack([i, j], -1)[i + j < q - 1] + 2 / 3]) / q
        a = np.c_[1 - a.sum(1), a]
        S.append(np.einsum("ka,tai->tki", a, P[at]).reshape(-1, 3))
        N.append(np.repeat(-n[at], len(a), 0))
    S, N = np.concatenate(S), np.concatenate(N)
    tree = cKDTree(S)
    pick = np.random.default_rng(1).permutation(len(S))[:40000]
    s, m = S[pick], N[pick]
    r = np.full(len(s), float(np.ptp(X, axis=0).max()))
    go = np.arange(len(s))
    for _ in range(25):  # each ball shrinks until nothing of the skin is left inside
        d, q = tree.query(s[go] + r[go, None] * m[go])
        way = S[q] - s[go]
        new = (way ** 2).sum(1) / np.maximum(2 * (way * m[go]).sum(1), 1e-12)
        less = (d < r[go] - np.minimum(0.015 * r[go], 0.03 * guess)) & (new < r[go])
        r[go[less]] = new[less]
        go = go[less]
        if not len(go):
            break
    c = s + r[:, None] * m
    cell = np.floor(c / (0.5 * guess)).astype(np.int64)
    order = np.lexsort((-r, cell[:, 2], cell[:, 1], cell[:, 0]))
    first = np.r_[True, (np.diff(cell[order], axis=0) != 0).any(1)]
    c, r = c[order[first]], r[order[first]]
    kind = np.zeros(len(c))
    if shape:  # which ways the skin that the ball touches looks: to and fro, or all around
        for i, q in enumerate(tree.query_ball_point(c, 1.15 * r)):
            if len(q) > 3:
                kind[i] = min(2 * np.linalg.eigvalsh(N[q].T @ N[q] / len(q))[1], 1)
    up = np.lexsort((-kind, np.floor(np.log(r) / 0.06)))  # the widest has the last word, among those alike the flattest: a wall is no channel at its rim
    c, r, kind = c[up], r[up], kind[up]
    out, own, nodes = np.zeros(len(X)), np.zeros(len(X)), cKDTree(X)
    for a in range(0, len(c), 4000):
        L = nodes.query_ball_point(c[a:a + 4000], 1.5 * r[a:a + 4000])  # far enough for the sharp edges beside it
        k = np.array([len(q) for q in L])
        if k.sum():
            at = np.concatenate([np.asarray(q, int) for q in L if q])
            np.maximum.at(out, at, np.repeat(r[a:a + 4000], k))
            own[at] = np.repeat(kind[a:a + 4000], k)
    bare = np.flatnonzero(out == 0)  # sharp corners lie outside every ball
    if len(bare):
        d, q = cKDTree(c).query(X[bare], k=min(60, len(c)))
        d, q = d.reshape(len(bare), -1), q.reshape(len(bare), -1)
        q = q[np.arange(len(bare)), np.where((d < 1.8 * r[q]).any(1), np.argmax(np.where(d < 1.8 * r[q], r[q], 0), 1), np.argmin(d - r[q], 1))]  # the widest whose box reaches there
        out[bare], own[bare] = r[q], kind[q]
    if shape:  # only few balls lie far enough out for the rim of a wall. Where they were missed it got a small one from its corner: the widest flat one beside it is right
        rim, flat = np.flatnonzero(own > 0.3), np.flatnonzero(kind < 0.3)
        if len(rim) and len(flat):
            for i, q in zip(rim, cKDTree(c[flat]).query_ball_point(X[rim], 4 * out[rim])):
                q = flat[q]
                q = q[(r[q] > 0.9 * out[i]) & (r[q] < 1.6 * out[i])]
                q = q[((c[q] - X[i]) ** 2).sum(1) < (3 * r[q]) ** 2]
                if len(q):
                    k = q[np.argmax(r[q])]
                    out[i], own[i] = max(out[i], r[k]), kind[k]
    if shape:  # the rim of a wall belongs to the wall: the flattest of the equally wide balls a little further in
        for a in range(0, len(c), 4000):
            L = nodes.query_ball_point(c[a:a + 4000], 2.5 * r[a:a + 4000])
            k = np.array([len(q) for q in L])
            if k.sum():
                at, q = np.concatenate([np.asarray(q, int) for q in L if q]), np.repeat(np.arange(a, a + len(k)), k)
                same = np.abs(r[q] / out[at] - 1) < 0.1
                np.minimum.at(own, at[same], kind[q[same]])
    return (2 * out, own) if shape else 2 * out


class Runner:
    """A round channel in front of the gates, full of melt: how much pressure it takes while its skin freezes and fresh melt comes through.
    L, d: mm; many: channels side by side, each to one gate. Cells along it and rings of equal area across, the wall ring the outermost."""
    ALONG, RINGS = 10, 20

    def __init__(self, L, d, many, mat, melt, wall):
        self.L, self.R, self.many, self.mat, self.melt, self.wall = L, d / 2, many, mat, melt, wall
        self.edge = self.R * np.sqrt(np.linspace(0, 1, self.RINGS + 1))
        self.mid = (self.edge[1:] + self.edge[:-1]) / 2
        self.area = math.pi * np.diff(self.edge ** 2)
        self.temp = np.full((self.ALONG, self.RINGS), float(melt))
        self.rate = np.zeros_like(self.temp)

    def flow(self, Q):
        """→ pressure (MPa) at the rate Q (mm³/s, all channels); sets the speed in every ring"""
        q, r = Q / self.many, self.mid
        g = np.where(self.rate > 0, self.rate, 4 * q / math.pi / self.R ** 3 * r / self.R)
        for _ in range(60):  # the slope of the pressure that carries q, by its viscosity: u(r) = ∫ G r / 2η dr
            eta = viscosity(self.mat, self.temp, g)
            part = r / (2 * eta) * np.diff(self.edge) * 1e6  # by G (MPa/mm): mm/s
            u = np.cumsum(part[:, ::-1], 1)[:, ::-1] - part / 2
            G = q / np.maximum((u * self.area).sum(1), 1e-30)
            new = G[:, None] * r / (2 * eta) * 1e6
            if np.abs(new - g).max() < 1e-3 * new.max():
                break
            g = np.sqrt(np.maximum(new, 1e-9) * np.maximum(g, 1e-9))
        self.rate, self.speed, self.heat = g, G[:, None] * u, (G[:, None] * r / 2) ** 2 / eta * 1e6  # W/cm³ · 1 = MPa/s
        return float(G.sum() * self.L / self.ALONG)

    def step(self, dt):
        m, dx = self.mat, self.L / self.ALONG
        k, cap = m["k"] * 1e-3, m["rho"] * m["cp"] * 1e-6  # W/mmK, J/mm³K
        ring, n = self.area / (2 * math.pi), self.RINGS
        a = np.zeros(n + 1)  # conductance between rings, by 2π and length
        a[1:-1] = k * self.edge[1:-1] / np.diff(self.mid)
        a[-1] = self.R / ((self.R - self.mid[-1]) / k + 1e6 / WALL)
        before = np.full(n, self.melt)
        for i in range(self.ALONG):  # each place gets what the one before it gives
            C, come = cap * ring / dt, cap * ring * self.speed[i] / dx
            M = np.diag(C + come + a[1:] + a[:-1]) - np.diag(a[1:-1], 1) - np.diag(a[1:-1], -1)
            rhs = C * self.temp[i] + come * before + self.heat[i] * 1e-3 * ring
            rhs[-1] += a[-1] * self.wall
            before = self.temp[i] = np.linalg.solve(M, rhs)


class Flow:
    """X (mm), T: elements of four nodes, h: gap at the nodes, gates: lists of nodes, mat: see viscosity(), further k (W/mK), cp (J/kgK),
    rho (g/cm³); melt, wall: °C; Q: mm³/s; most: the highest pressure at the gate (MPa)"""

    def __init__(self, X, T, h, gates, mat, melt, wall, Q, most=150.0, warm=True, runner=None, round=0.0):
        self.X, self.h, self.mat, self.melt, self.wall, self.Q, self.most, self.warm = X, h, mat, float(melt), float(wall), float(Q), float(most), warm
        # a round channel is reckoned as a gap with the same share of wall, and carries more than that gap by the law of pipes
        self.b = h / 2 * (1 - 0.5 * np.asarray(round))
        self.ease = 1 + np.asarray(round) * (2 * (2 * mat["n"] + 1) / (3 * mat["n"] + 1) - 1)
        self.slow = 1 + 0.306 * np.asarray(round)  # and its middle cools more slowly than that of the gap
        P = X[T]
        J = P[:, 1:] - P[:, :1]
        vol = np.linalg.det(J)
        flat = np.abs(vol) < 1e-9 * np.abs(vol).max()
        T, J, vol = T[~flat], J[~flat], vol[~flat]
        g = np.linalg.inv(J).swapaxes(1, 2)  # slopes of the last three shape functions
        self.g = np.concatenate([-g.sum(1, keepdims=True), g], 1)
        self.T, self.v = T, np.abs(vol) / 6
        n = len(X)
        self.V = np.bincount(T.ravel(), np.repeat(self.v / 4, 4), n)
        self.used = self.V > 0
        self.dof = np.arange(n)
        for q in gates:
            self.dof[q] = gates[0][0]
        self.gate = gates[0][0]
        self.K0 = np.einsum("eai,ebi,e->eab", self.g, self.g, self.v)
        self.row, self.col = np.repeat(T, 4, 1).ravel(), np.tile(T, 4).ravel()
        # layers across half the gap: thin at the wall. z: middles, w: widths, both as shares of half the gap
        e = 1 - (1 - np.linspace(0, 1, LAYERS + 1)) ** 1.6
        self.z, self.w = (e[1:] + e[:-1]) / 2, np.diff(e)
        self.temp = np.full((n, LAYERS), self.melt)
        self.rate = float(Q) / max(len(gates), 1) / np.maximum(2 * self.b, 1e-6)[:, None] ** 3 * self.z  # as it is beside a gate
        self.share = np.zeros(n)  # of each node's volume that is filled
        self.full = np.zeros(n, bool)
        for q in gates:
            self.full[q], self.share[q] = True, 1.0
        self.time, self.front, self.way = np.full(n, np.inf), np.full(n, np.nan), np.zeros((n, 3))
        self.time[self.full], self.front[self.full] = 0, self.melt
        self.p, self.t, self.now, self.top = np.zeros(n), 0.0, self.Q, np.zeros(n)
        self.shear = np.zeros(n)  # the highest shear rate at the wall so far
        self.held = False  # whether the highest pressure has been reached
        self.log = []
        self.ml = None
        self.Ts = float(mat.get("Ts") or mat["Tn"])  # solid below
        self.hard = np.full((n, LAYERS), np.nan)  # the pressure at which each layer became solid
        self.runner, self.lost = runner, runner.flow(self.Q) if runner else 0.0

    def conduct(self):
        self.eta = viscosity(self.mat, self.temp if self.warm else np.full_like(self.temp, self.melt), self.rate, self.p[:, None])
        self.S = (self.z ** 2 * self.w / self.eta).sum(1) * 1e6  # 1/(MPa s); by b² it is the conductance

    def matrix(self):
        b2, n = self.b ** 2 * self.ease, len(self.X)
        S, on = np.where(self.full, self.S, 0), self.full.copy()
        for _ in range(3):  # nodes ahead of the front know nothing of their own yet: they flow like those next to them
            have = on[self.T]
            some = have.any(1) & ~have.all(1)
            T, have = self.T[some], have[some]
            mean = (S[T] * have).sum(1) / have.sum(1)
            k = np.bincount(T.ravel(), minlength=n)
            new = ~on & (k > 0)
            S[new] = (np.bincount(T.ravel(), np.repeat(mean, 4), n) / np.maximum(k, 1))[new]
            on |= new
        edge = self.full & ~np.bincount(self.T.ravel(), np.repeat(self.full[self.T].all(1), 4), n).astype(bool)
        S[~on] = S[edge].mean() if edge.any() else S[self.full].mean()
        k = (S * b2)[self.T].mean(1)
        return csr_matrix(((self.K0 * k[:, None, None]).ravel(), (self.row, self.col)), (n, n))

    def solve(self, K, act, sink, press, guess=None, tol=1e-5):
        """Pressure in the filled nodes. sink: what the nodes that fill in this step still take in (mm³/s)."""
        dof, gate = self.dof, self.gate
        n = len(self.X)
        on = act & (dof == np.arange(n))
        at = np.full(n, -1)
        ids = np.flatnonzero(on)
        at[ids] = np.arange(len(ids))
        k = K.tocoo()
        i, j = at[dof[k.row]], at[dof[k.col]]
        ok = (i >= 0) & (j >= 0) & act[k.row] & act[k.col]
        A = csr_matrix((k.data[ok], (i[ok], j[ok])), (len(ids), len(ids)))
        f = np.bincount(at[dof[act]], -sink[act], len(ids))
        own, G = np.bincount(dof[k.row], np.where(k.row == k.col, k.data, 0), n)[ids], at[gate]
        if press is None:
            f[G] += self.Q
        else:
            f -= A[:, G].toarray().ravel() * press
            keep = np.ones(len(ids))
            keep[G] = 0
            A = diags(keep) @ A @ diags(keep) + diags(1 - keep)
            f[G] = press
        d = A.diagonal()
        bad = d <= 1e-14 * d.max()
        A = (A + diags(np.where(bad, d.max() * 1e-9, d * 1e-10))).tocsr()
        x0 = (self.p if guess is None else guess)[ids]
        if len(ids) < 400:
            from scipy.sparse.linalg import spsolve
            x = np.atleast_1d(spsolve(A.tocsc(), f))
        else:
            s = 1 / np.sqrt(A.diagonal())
            B = (diags(s) @ A @ diags(s)).tocsr()
            ml = pyamg.smoothed_aggregation_solver(B, max_coarse=200, symmetry="symmetric", smooth=("jacobi", {"degree": 1}),
                                                    presmoother=("gauss_seidel", {"sweep": "forward"}), postsmoother=("gauss_seidel", {"sweep": "backward"}))
            x, bad = cg(B, s * f, x0=x0 / s, rtol=tol, maxiter=300, M=ml.aspreconditioner())
            x = x * s
        p = np.zeros(n)
        p[ids] = x
        p[act] = p[dof[act]]
        return p

    def slope(self):
        """Slope of the pressure at the nodes, from the elements that are full."""
        e = self.full[self.T].all(1)
        q = np.einsum("eai,ea->ei", self.g[e], self.p[self.T[e]])
        out, w, n = np.zeros((len(self.X), 3)), np.zeros(len(self.X)), len(self.X)
        for i in range(3):
            out[:, i] = np.bincount(self.T[e].ravel(), np.repeat(q[:, i] * self.v[e], 4), n)
        w = np.bincount(self.T[e].ravel(), np.repeat(self.v[e], 4), n)
        some = w > 0
        out[some] /= w[some, None]
        return out, some

    def step(self, end):
        """Fills for one step of time. → whether anything still flows"""
        self.conduct()
        K = self.matrix()
        old, act = self.share.copy(), self.full.copy()
        left = np.where(self.full, 0, (1 - old) * self.V)
        zero = np.zeros(len(self.X))
        most = self.most
        if self.runner:  # what the channel takes at the present rate is missing at the gate
            self.lost = 0.5 * (self.lost + self.runner.flow(self.now))
            most = max(self.most - self.lost, 0.02 * self.most)
        press = most if self.held else None
        p = self.solve(K, act, zero, press)
        if press is None and p[self.gate] > most:
            self.held, press = True, most
            p = self.solve(K, act, zero, press)
        into = -(K @ p)
        inflow = -into[act].sum()  # what the filled part gives off, that is what comes in
        if press is not None and inflow > self.Q:  # the front has got easier: the rate rules again
            self.held, press = False, None
            p = self.solve(K, act, zero, None)
            into = -(K @ p)
            inflow = self.Q
        ahead = ~act & self.used
        room = left[ahead].sum()
        if inflow < 1e-4 * self.Q or not ahead.any():
            return False
        near = ahead & (into > 1e-3 * into[ahead].max())
        come = left[near] / into[near]
        dt = float(np.clip(np.quantile(come, 0.6), room / inflow / 400, None))
        dt = min(dt, max(self.V[self.used].sum() / self.Q / 40, 1e-9), room / inflow * 1.0001, end - self.t)
        first = np.where(near, 0, np.inf)
        first[near] = come
        seen = np.where(near & (first <= dt), first, np.inf)
        was, sink = act, zero
        for k in range(25):
            got = ~act & self.used & (old + np.where(act, 0, into) * dt / np.maximum(self.V, 1e-300) >= 1 - 1e-9)
            back = act & ~was & (p < 0)
            if not got.any() and (not back.any() or k > 12):
                break
            if not (self.used & ~(act | got)).any():  # the last of it: nothing is left for the melt to go to
                seen[got] = np.minimum(seen[got], dt)
                self.finish(act | got, was, seen, dt)
                return False
            act = (act | got) & ~back
            seen[got] = np.minimum(seen[got], dt * (1 - 0.5 ** (k + 1) * 0.5) if k else seen[got])
            sink = np.where(act & ~was, left / dt, 0)
            if sink.sum() >= inflow * 1.2 and press is None:
                sink *= inflow / sink.sum()
            p = self.solve(K, act, sink, press, p, 1e-4)
            into = -(K @ p)
        new = act & ~was
        self.share = np.where(act, 1.0, np.clip(old + np.where(ahead & ~act, into, 0) * dt / np.maximum(self.V, 1e-300), old, 1.0))
        self.full = act
        self.time[new] = self.t + np.minimum(seen[new], dt)
        if p[self.gate] > most:  # passed within the step; the next one begins at the limit
            p = p * most / p[self.gate]
        self.p = np.maximum(p, 0)
        self.now = inflow if press is not None else self.Q
        if self.runner:
            self.runner.step(dt)
        self.t += dt
        self.log.append((self.t, float(self.p[self.gate]) + self.lost, float((self.share * self.V).sum() / self.V.sum()), self.now))
        self.top = np.maximum(self.top, self.p)
        self.carry(K, new, dt)
        return True

    def finish(self, act, was, seen, dt):
        new = act & ~was
        self.time[new], self.share, self.full = self.t + np.minimum(seen[new], dt), np.where(self.used, 1.0, 0), act
        self.t += dt
        for i in range(3):
            self.way[new, i] = np.nan
        around = self.T[new[self.T].any(1)]
        for _ in range(6):  # they look like their neighbours
            bare = np.isnan(self.front) & self.used
            if not bare.any():
                break
            q = around[bare[around].any(1) & ~bare[around].all(1)]
            if not len(q):
                break
            ok, n = ~bare[q], len(self.X)
            k = np.bincount(q.ravel(), np.repeat(ok.sum(1), 4), n)
            at = np.flatnonzero(bare & (k > 0))
            mix = lambda v: (np.bincount(q.ravel(), np.repeat((np.where(ok, v[q], 0)).sum(1), 4), n) / np.maximum(k, 1))[at]  # noqa: E731, B023
            front, layers = mix(self.front), [mix(self.temp[:, i]) for i in range(LAYERS)]
            way = np.stack([mix(np.nan_to_num(self.way[:, i])) for i in range(3)], 1)
            size = np.linalg.norm(way, axis=1)
            self.front[at], self.temp[at], self.way[at] = front, np.stack(layers, 1), np.where(size > 1e-6, 1, np.nan)[:, None] * way / np.maximum(size, 1e-6)[:, None]
        self.log.append((self.t, float(self.p[self.gate]) + self.lost, 1.0, self.now))

    def carry(self, K, new, dt):
        """Shear rates and temperatures after a step."""
        n, b = len(self.X), self.b
        k = K.tocoo()
        ok = (k.row != k.col) & self.full[k.row] & self.full[k.col] & (self.dof[k.row] != self.dof[k.col])
        i, j, F = k.row[ok], k.col[ok], -k.data[ok] * (self.p[k.row[ok]] - self.p[k.col[ok]])  # from i to j
        on = F > 0
        W = csr_matrix((F[on], (j[on], i[on])), (n, n))  # what node j gets from node i
        got = np.asarray(W.sum(1)).ravel()
        G, some = self.slope()
        size = np.linalg.norm(G, axis=1)
        first = new & some
        self.way[first] = -G[first] / np.maximum(size[first, None], 1e-300)
        fresh = new & (got > 0)
        stress = size[:, None] * self.z * b[:, None] * 1e6  # Pa
        rate = stress / self.eta
        # a node just reached takes over what comes to it: the melt out of the middle spreads over the whole gap at the front
        speed = np.cumsum((stress / self.eta * self.w)[:, ::-1], 1)[:, ::-1]
        lean = speed * self.w
        total = lean.sum(1)
        shape = np.where(total[:, None] > 0, speed / np.maximum(total, 1e-300)[:, None], 1.0)  # speed of a layer to the mean speed
        if self.warm:
            mean = np.where(total > 0, (lean * self.temp).sum(1) / np.maximum(total, 1e-300), self.temp[:, 0])
            for _ in range(4):  # several nodes may follow each other in one step
                mean[fresh] = (W @ mean)[fresh] / got[fresh]
            self.temp[new] = np.where(new & ~fresh, self.melt, mean)[new, None]
            self.front[new] = self.temp[new, 0]
            at = np.flatnonzero(self.full & (got > 0) & ~new & (self.dof != self.gate))
            c = self.V[at, None] / dt / np.maximum(shape[at], 1e-6)
            w, was = W[at], self.temp[at]
            for _ in range(40):
                next_ = (c * was + w @ self.temp) / (c + got[at, None])
                far = np.abs(next_ - self.temp[at]).max(initial=0)
                self.temp[at] = next_
                if far < 0.05:
                    break
            self.temp[self.dof == self.gate] = self.melt
            self.cool(np.flatnonzero(self.full & (self.dof != self.gate)), dt, stress)
            self.seal()
        rate = np.where(self.eta < STIFF, rate, 0)
        self.rate[self.full & some] = np.maximum(rate[self.full & some], 1e-3)
        self.shear[self.full] = np.maximum(self.shear, rate.max(1))[self.full]
        for _ in range(4):  # sheared like the melt they come from
            self.rate[new] = np.where(got[new, None] > 0, (W @ self.rate)[new] / np.maximum(got[new, None], 1e-300), self.rate[new])

    def cool(self, at, dt, stress):
        """Heat goes to the mould across the gap, shear adds some: implicit, for all nodes at once."""
        m, b = self.mat, self.b[at, None]
        k, cap = m["k"] * 1e-3, m["rho"] * m["cp"] * 1e-6  # W/mmK, J/mm³K
        z, w = self.z, self.w
        d = np.diff(z)
        out = 1 / (b[:, 0] * (1 - z[-1]) / k + 1e6 / WALL)  # W/mm²K
        a = np.zeros((len(at), LAYERS + 1))
        a[:, 1:-1] = k / (b * d)
        a[:, -1] = out
        C = cap * b * w / dt
        diag = C + a[:, 1:] + a[:, :-1]
        rhs = C * self.temp[at] + stress[at] ** 2 / self.eta[at] * 1e-9 * b * w  # W/m³ → W/mm³
        rhs[:, -1] += out * self.wall
        for i in range(1, LAYERS):
            f = a[:, i] / diag[:, i - 1]
            diag[:, i] -= f * a[:, i]
            rhs[:, i] += f * rhs[:, i - 1]
        x = np.empty_like(rhs)
        x[:, -1] = rhs[:, -1] / diag[:, -1]
        for i in range(LAYERS - 2, -1, -1):
            x[:, i] = (rhs[:, i] + a[:, i + 1] * x[:, i + 1]) / diag[:, i]
        self.temp[at] = x

    def run(self, tell=lambda f: None, each=None, longest=None):
        end = longest or 20 * self.V.sum() / self.Q
        for _ in range(3000):
            if self.t >= end * (1 - 1e-9) or not self.step(end):
                break
            tell(self.log[-1][2])
            if each:
                each(self)
            if self.log[-1][2] > 1 - 1e-6:
                break
        return self

    def frozen(self):
        """The share of the gap that no longer flows."""
        return ((self.temp < self.mat["Tn"]) * self.w).sum(1)

    def seal(self):
        at = (self.temp < self.Ts) & np.isnan(self.hard) & self.full[:, None]
        self.hard[at] = np.broadcast_to(self.p[:, None], at.shape)[at]

    def pack(self, hold, long, shut, tell=lambda f: None, tol=1e-8):
        """After the filling: the pressure hold (MPa) at the gates for long seconds or until they freeze (shut, s after the filling) feeds what
        the cooling melt gives up; then each place lives on what it has. → [(s, pressure in the middle of the part, mm³ added)]
        Melt: compressibility km (1/MPa) and expansion am (1/K), both of the volume; solid: three times its expansion along a line."""
        m, V, n, log = self.mat, self.V, len(self.X), []
        km, am, solid = m.get("km", 8e-4), m.get("am", 6e-4), 3 * (m.get("al") or 7.5) * 1e-5
        start, still, old, shear = self.t, self.temp.copy(), self.p.copy(), self.rate.copy()
        a = m["k"] / (m["rho"] * m["cp"]) * 1e3
        dt, t, added = 1e-3 * float(np.percentile(2 * self.b[self.used], 5)) ** 2 / a, 0.0, 0.0
        ids = np.flatnonzero(self.used & (self.dof == np.arange(n)))
        at = np.full(n, -1)
        at[ids] = np.arange(len(ids))
        at = at[self.dof]
        weight, self.loose = V * km, np.zeros(n, bool)  # loose: no pressure left before the middle is solid
        quiet = np.zeros_like(self.temp)
        for _ in range(400):
            if (self.temp[self.used, 0] < self.Ts).all():
                break
            end = min(long, shut)
            if t < end < t + dt:
                dt = end - t
            fed = t + dt <= end * (1 + 1e-9)
            was = self.temp.copy()
            self.cool(np.flatnonzero(self.used), dt, quiet)
            fall = ((was - self.temp) * np.where(self.temp > self.Ts, am, solid) * self.w).sum(1)
            # how easily what is left of the melt moves
            self.conduct()
            self.S = (np.where(self.temp > self.Ts, 1 / self.eta, 0) * self.z ** 2 * self.w).sum(1) * 1e6
            K = self.matrix().tocoo()
            i, j = at[K.row], at[K.col]
            ok = (i >= 0) & (j >= 0)
            A = csr_matrix((K.data[ok], (i[ok], j[ok])), (len(ids), len(ids))) + diags(np.bincount(at[self.used], weight[self.used], len(ids)) / dt)
            f = np.bincount(at[self.used], ((weight * old - fall * V) / dt)[self.used], len(ids))
            g, x0 = np.unique(at[self.gate]), old[ids].copy()
            press = hold if fed else 0.0 if t < shut else None  # held, let go while still open, frozen
            if press is not None:
                known, free = np.zeros(len(ids)), np.ones(len(ids))  # taken out of the equations: a stiff spring there would hide what is still wrong elsewhere
                known[g], free[g] = press, 0
                own = A.diagonal()
                f = free * (f - A @ known) + (1 - free) * own * known
                A = (diags(free) @ A @ diags(free) + diags((1 - free) * own)).tocsr()
                x0[g] = press
            s = 1 / np.sqrt(A.diagonal())
            B = (diags(s) @ A @ diags(s)).tocsr()
            ml = pyamg.smoothed_aggregation_solver(B, max_coarse=200, symmetry="symmetric", smooth=("jacobi", {"degree": 1}),
                                                    presmoother=("gauss_seidel", {"sweep": "forward"}), postsmoother=("gauss_seidel", {"sweep": "backward"}))
            x, _ = cg(B, s * f, x0=x0 / s, rtol=tol, maxiter=300, M=ml.aspreconditioner())
            x = (x * s)[at]
            x[~self.used] = 0
            added += float((((x - old) * km + fall) * V).sum())
            new = np.maximum(x, 0)  # below nothing the plastic leaves the wall
            self.loose |= (x < 0) & (self.temp[:, 0] >= self.Ts)
            self.p = old = new
            G, some = self.slope()
            self.rate = np.maximum(np.linalg.norm(G, axis=1)[:, None] * self.z * self.b[:, None] * 1e6 / self.eta, 1e-3)
            self.seal()
            t += dt
            log.append((start + t, float((new * V).sum() / V.sum()), added, press))
            tell(float((self.temp[self.used, 0] < self.Ts).mean()))
            dt *= 1.06
        self.hard = np.where(np.isnan(self.hard), 0, self.hard)
        self.kept, self.temp, self.rate = self.hard @ self.w, still, shear
        return log

    def rest(self, eject, tell=lambda f: None):
        """The melt stands still and cools on. → s from the start until the middle of the wall is as cool as the part must be to come out"""
        out = np.where(self.used & (self.temp[:, 0] <= eject), self.t, np.nan)
        still, self.rate, own = self.temp.copy(), np.zeros_like(self.temp), self.b
        self.b = own * self.slow
        t, a = self.t, self.mat["k"] / (self.mat["rho"] * self.mat["cp"]) * 1e3  # mm²/s
        at = np.flatnonzero(self.used & np.isnan(out))
        whole, dt = len(at), 0.002 * float(np.percentile(2 * self.b[at], 5)) ** 2 / a if len(at) else 1
        self.eta, quiet = np.ones_like(self.temp), np.zeros_like(self.temp)
        for _ in range(900):
            if not len(at):
                break
            was = self.temp[at, 0].copy()
            self.cool(at, dt, quiet)
            now = self.temp[at, 0]
            hit = now <= eject
            out[at[hit]] = t + dt * ((was - eject) / np.maximum(was - now, 1e-9))[hit]
            t += dt
            at = at[~hit]
            dt *= 1.02
            tell(1 - len(at) / whole)
        self.temp, self.b = still, own
        return out


def warped(X, T, body, free, nu, tell=lambda i: None):
    """What a free strain at the nodes does to a part that nothing holds. X, T: the mesh of ten-node elements → (n, 3) the way each node
    leaves a part that would only have become smaller, and the strain of that smaller part"""
    import fem
    n = len(X)
    lam, mu = fem.lame(np.ones(len(T)), np.full(len(T), float(nu)))  # the stiffness itself does not matter: nothing pushes from outside
    Q, held = np.broadcast_to(np.eye(3), (n, 3, 3)).copy(), np.zeros((n, 3), bool)
    out = np.zeros((n, 3))
    i, j = np.r_[T[:, 0], T[:, 0]], np.r_[T[:, 1], T[:, 2]]
    _, group = connected_components(coo_matrix((np.ones(len(i) + len(T)), (np.r_[i, T[:, 0]], np.r_[j, T[:, 3]])), (n, n)), directed=False)
    corner = np.unique(T[:, :4])
    parts = [corner[group[corner] == g] for g in np.unique(group[corner])]
    for at in parts:  # three nodes far from each other hold each body just enough
        a = at[np.argmin(((X[at] - X[at].mean(0)) ** 2).sum(1))]
        b = at[np.argmax(((X[at] - X[a]) ** 2).sum(1))]
        x = (X[b] - X[a]) / np.linalg.norm(X[b] - X[a])
        off = X[at] - X[a] - np.outer((X[at] - X[a]) @ x, x)
        c = at[np.argmax((off ** 2).sum(1))]
        y = X[c] - X[a] - ((X[c] - X[a]) @ x) * x
        y /= np.linalg.norm(y)
        A = np.stack([x, y, np.cross(x, y)], 1)
        for node, which in ((a, (0, 1, 2)), (b, (1, 2)), (c, (2,))):
            Q[node], held[node, list(which)] = A, True
    pat = fem.Pattern(T, n, [])
    data = fem.stiffness(X, T, lam, mu, pat)
    f = fem.heat_force(X, T, np.einsum("ea,qa->eq", free[T], fem.AT_GAUSS), lam, mu, n)
    system = fem.System(pat, data, T, X, Q, held, fem.rigid(X))
    u = system.answer(pat.matrix(data), f, np.zeros((n, 3)), tell=tell)
    size = []
    for at in parts:  # without moving, turning and becoming smaller all over
        at = np.flatnonzero(group == group[at[0]]) if len(parts) > 1 else np.unique(T)
        c = X[at] - X[at].mean(0)
        L = max(float(np.abs(c).max()), 1e-12)
        M = np.zeros((len(at), 3, 7))
        M[:, range(3), range(3)] = 1
        M[:, :, 3] = c / L
        for k in range(3):
            M[:, :, 4 + k] = np.cross(np.eye(3)[k], c / L)
        fit = np.linalg.lstsq(M.reshape(-1, 7), u[at].ravel(), rcond=None)[0]
        out[at] = u[at] - (M @ fit)
        size.append(fit[3] / L)
    return out, float(np.mean(size))


# ---------- what the way of the front tells ----------

def links(T):
    """Pairs of nodes that share an element."""
    e = np.sort(T[:, [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]].reshape(-1, 2), 1)
    return np.unique(e, axis=0)


def welds(f, least=45.0):
    """Where two fronts run into each other → groups of (nodes, angle between the two ways in degrees, temperature of the fronts), longest first"""
    near = links(f.T)
    step = float(np.median(np.linalg.norm(f.X[near[:, 0]] - f.X[near[:, 1]], axis=1)))
    at, way, n = np.flatnonzero(f.used), np.nan_to_num(f.way), len(f.X)
    both = np.r_[near, near[:, ::-1]]
    for _ in range(2):  # without the chance of single nodes: the mean with those around that go much the same way
        i, j = both[(way[both[:, 0]] * way[both[:, 1]]).sum(1) > 0.7].T
        way = way + np.stack([np.bincount(i, way[j, k], n) for k in range(3)], 1)
        way /= np.maximum(np.linalg.norm(way, axis=1), 1e-12)[:, None]
    E = np.unique(np.r_[near, at[cKDTree(f.X[f.used]).query_pairs(1.3 * step, output_type="ndarray")]], axis=0)
    E = E[np.isfinite(f.time[E]).all(1) & np.isfinite(f.way[E]).all((1, 2))]
    a, b = E.T
    d = f.X[b] - f.X[a]
    size = np.linalg.norm(d, axis=1)
    d = d / size[:, None]
    u, v = way[a], way[b]
    turn = np.degrees(np.arccos(np.clip((u * v).sum(1), -1, 1)))
    meet = ((u * d).sum(1) > 0.25) & ((v * d).sum(1) < -0.25) & (turn > least)
    a, b, turn = a[meet], b[meet], turn[meet]
    if not len(a):
        return []
    used = np.unique(np.r_[a, b])
    pairs = cKDTree(f.X[used]).query_pairs(max(1.2 * float(np.median(f.h[used])), 2.2 * step), output_type="ndarray")
    i, j = np.r_[a, used[pairs[:, 0]]], np.r_[b, used[pairs[:, 1]]]
    _, group = connected_components(coo_matrix((np.ones(len(i)), (i, j)), (n, n)), directed=False)
    out = []
    for g in np.unique(group[used]):
        N, e = used[group[used] == g], group[a] == g
        long = float(np.linalg.norm(np.ptp(f.X[N], axis=0)))
        if len(N) > 3 and long > max(1.5 * np.median(f.h[N]), step) and turn[e].max() > 70:  # round a mere corner the front only bends
            out.append({"nodes": N, "length": long, "turn": float(np.median(turn[e])), "temp": float(np.nanmedian(f.front[N]))})
    return sorted(out, key=lambda q: -q["length"])


def traps(f, most=12, least=0.03):
    """Places that fill after everything around them: air can only leave there. → nodes, the last one first.
    A place counts when the front arrives by more than `least` of the whole time later than on the way to a later place."""
    t = np.where(f.used & np.isfinite(f.time), f.time, -1.0)
    E = links(f.T)
    E = E[(t[E] >= 0).all(1)]
    E = np.where((t[E[:, 0]] >= t[E[:, 1]])[:, None], E, E[:, ::-1])  # the later one first
    E = E[np.argsort(-t[E[:, 1]], kind="stable")]  # from the last places back to the gate: groups grow and meet
    root, far, out = np.arange(len(t)).tolist(), least * max(float(t.max()), 1e-12), []
    T = t.tolist()
    for a, b in E.tolist():
        while root[a] != a:
            root[a] = root[root[a]]
            a = root[a]
        low = T[b]
        while root[b] != b:
            root[b] = root[root[b]]
            b = root[b]
        if a != b:
            if T[a] < T[b] or (T[a] == T[b] and a > b):
                a, b = b, a
            if T[b] - low > far:
                out.append(b)
            root[b] = a
    out += [k for k in range(len(t)) if root[k] == k and T[k] >= 0]
    return sorted(out, key=lambda k: -T[k])[:most]


# ---------- as a study ----------

COUNT = {"coarse": 3500, "medium": 9000, "fine": 24000}  # elements aimed at; each becomes eight small ones
LARGE = 30000  # above this many elements (parts full of detail) each stays one
ROOM = 23.0  # °C: the part is measured at
SHOWN = 30  # pictures of the way of the front
MAT = {"n": "akma üssü n", "tau": "geçiş gerilmesi τ*", "D1": "D1", "D2": "D2", "A1": "A1", "A2": "A2", "k": "ısı iletkenliği", "cp": "özgül ısı", "rho": "erime yoğunluğu"}


def gates_of(case):
    return [it for it in case.study.get("loads") or [] if it.get("kind") == "gate"]


def sizes(case, want):
    """The mesh of a filling study: fewer elements than for strength, small ones at the gates."""
    import meshing
    if not (isinstance(want.get("size"), (int, float)) and want["size"] > 0):
        want["size"] = meshing.size_for(case.model, COUNT.get(want.get("level"), COUNT["medium"]))
    want["ease"] = True  # a part full of small roundings
    h = want["size"]
    near = [{"size": max(float(g["d"]) / 2, h / 6), "at": [float(g[k]) for k in "xyz"], "reach": float(g["d"])} for g in gates_of(case) if float(g.get("d") or 0) > 0]
    want["refine"] = [*(want.get("refine") or []), *[q for q in near if q["size"] < h]]
    return want


def entries(case, X, T, on):
    """The nodes of each gate, one list a gate; on: nodes of the outside. Every body needs one."""
    from simulate import num
    m = case.mesh
    gates = []
    for g in gates_of(case):
        at, d = np.array([num(g, k) for k in "xyz"]), num(g, "d", 2)
        name = g.get("name", "Yolluk girişi")
        if not d > 0:
            raise ValueError(f"{name}: çap sıfırdan büyük olmalı")
        far = np.linalg.norm(X[on] - at, axis=1)
        k = int(np.argmin(far))
        if far[k] > m.info["size"] + d:
            raise ValueError(f"{name} parçanın üzerinde değil. Yerini modelden yeniden seçin")
        near = np.linalg.norm(X[on] - X[on[k]], axis=1)
        gates.append(on[near <= max(d / 2, np.sort(near)[min(3, len(near) - 1)]) * 1.001])
    if not gates:
        raise ValueError("Yolluk girişi yok: eriyiğin parçaya girdiği yeri seçin")
    n = len(X)
    _, part = connected_components(coo_matrix((np.ones(3 * len(T)), (np.repeat(T[:, 0], 3), T[:, 1:].ravel())), (n, n)), directed=False)
    fed = np.isin(part, [part[g[0]] for g in gates])
    if not fed[np.unique(T)].all():
        raise ValueError("Yolluk girişi olmayan gövde var. Her gövdeye en az bir giriş verin veya gövdeyi analizden çıkarın")
    return gates


def outside(tri):
    return tri[:, [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5]].reshape(-1, 3)


def run(case):
    from simulate import num, pack
    o, m = case.opts, case.mesh
    mat = {k: float(v) for k, v in (o.get("mat") or {}).items()}
    for k, what in MAT.items():
        if not mat.get(k, 0) > 0:
            raise ValueError(f"Plastiğin {what} değeri eksik")
    if not mat["n"] < 1:
        raise ValueError("Plastiğin akma üssü n 0 ile 1 arasında olmalı")
    mat.setdefault("Tn", mat["D2"] - 273.15 + 25)
    melt, wall, most, want = num(o, "melt", 230), num(o, "wall", 50), num(o, "most", 120), num(o, "time", 0)
    if melt <= mat["Tn"] + 5:
        raise ValueError(f"Erime sıcaklığı, plastiğin akmaz olduğu {mat['Tn']:.0f} °C'nin belirgin üstünde olmalı")
    if wall >= mat["Tn"]:
        raise ValueError(f"Kalıp sıcaklığı, plastiğin akmaz olduğu {mat['Tn']:.0f} °C'nin altında olmalı")
    if not most > 0:
        raise ValueError("En yüksek basınç sıfırdan büyük olmalı")
    full, X, T, skin = len(m.X), m.X, m.T[:, SMALL].reshape(-1, 4), outside(m.tri)
    ids = up = None
    if len(m.T) > LARGE:  # the corners only; the nodes between them get the mean
        ids = np.unique(m.T[:, :4])
        at = np.full(full, -1)
        at[ids] = np.arange(len(ids))
        X, T, skin = X[ids], at[m.T[:, :4]], at[m.tri[:, :3]]
        ends = np.zeros((full, 2), int)
        for k, (a, b) in enumerate([(0, 1), (1, 2), (0, 2), (0, 3), (2, 3), (1, 3)]):
            ends[m.T[:, 4 + k]] = at[m.T[:, [a, b]]]
        ends[ids] = np.arange(len(ids))[:, None]
        up = lambda v: (v[ends[:, 0]] + v[ends[:, 1]]) / 2  # noqa: E731
    on = np.unique(skin)
    case.tell(0.12, "Et kalınlıkları okunuyor")
    P = X[skin]
    area = float(np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum() / 2)
    V = float(case.vol.sum())
    h, kind = thickness(X, skin, V, area, shape=True)
    gates = entries(case, X, T, on)
    n = len(X)
    thick = float(np.median(h[on]))
    if not want > 0:
        want = 0.02 * thick ** 2 / (mat["k"] / (mat["rho"] * mat["cp"]) * 1e3)  # a small share of the time the wall needs to cool
    eject = num(o, "eject", 0) or (mat["Tn"] + wall) / 2
    if not wall < eject < melt:
        raise ValueError("Kalıptan çıkarma sıcaklığı, kalıp ile eriyik sıcaklığı arasında olmalı")
    long, wide = num(o, "rlen", 0), num(o, "rdia", 0)
    if long < 0 or long > 0 and not wide > 0:
        raise ValueError("Yolluğun boyu ve çapı sıfırdan büyük olmalı")
    f = Flow(X, T, h, gates, mat, melt, wall, V / want, most, runner=Runner(long, wide, len(gates), mat, melt, wall) if long else None, round=kind)
    story = []

    def each(f):
        story.append((f.t, f.p.astype("f4"), f.log[-1][2]))
    f.run(lambda q: case.tell(0.15 + 0.75 * min(q, 1), f"Kalıp doluyor (%{100 * q:.0f})"), each)
    share, last = f.log[-1][2] if f.log else 0.0, f.p
    done = share > 0.9999
    if story and story[-1][0] < f.t:  # the last drop
        each(f)
    cool = None
    if done:
        cool = f.rest(eject, lambda q: case.tell(0.9 + 0.02 * q, "Parça soğuyor"))
    held = None
    if done:
        held = num(o, "hold", 0) or 0.8 * max(q[1] for q in f.log)
        span = num(o, "htime", 0) or math.inf
        if held < 0 or span < 0:
            raise ValueError("Ütüleme basıncı ve süresi sıfırdan küçük olamaz")
        if f.Ts <= wall:
            raise ValueError("Plastiğin katılaştığı sıcaklık kalıp sıcaklığının üstünde olmalı")
        # a gate is a short round neck: its middle sets by the law of cooling cylinders
        a = mat["k"] / (mat["rho"] * mat["cp"]) * 1e3
        neck = float(np.mean([min(num(g, "d", 2), 2 * float(f.b[q].max()) * (1 + float(np.max(kind[q])))) for g, q in zip(gates_of(case), gates)]))
        shut = neck ** 2 / (4 * 5.783 * a) * math.log(1.602 * (melt - wall) / (f.Ts - wall))
        kept = f.pack(held, span, shut, lambda q: case.tell(0.92, "Ütüleme hesaplanıyor"))
    case.tell(0.93, "Birleşme izleri ve hava sıkışan yerler aranıyor")
    seams, stuck = welds(f), traps(f) if done else []
    # the force that drives the halves of the mould apart
    way = "xyz".index(str(o.get("way") or "z"))
    a = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, way] / 2
    push = last[skin].mean(1) * np.abs(a) / 2  # both halves are pushed alike; the mean of the two sides
    force = float(push.sum())
    table = np.unique(m.body[:, None].astype(np.int64) * full + m.T)
    node = table % full
    reached = np.isfinite(f.time)
    bare = lambda v: np.where(reached, v, np.nan)  # noqa: E731
    w = f.w / f.w.sum()
    fields = {"fill": bare(f.time), "pin": bare(last), "front": bare(f.front), "bulk": bare(f.temp @ w), "skin": bare(100 * f.frozen()), "shear": bare(f.shear), "wallh": h}
    if done:
        fields["cool"], fields["kept"] = cool, f.kept
    shrinks = done and mat.get("al", 0) > 0 and mat.get("be", 0) > 0 and mat.get("Ts", 0) > 0
    if shrinks:  # Source: Jansen, Van Dijk, Husselman, Polym. Eng. Sci. 38 (1998) 838: free shrinkage along the wall from the pressure at which it became solid
        fields["shrink"] = 100 * (mat["al"] * 1e-5 * (mat["Ts"] - ROOM) - mat["be"] * 1e-5 * f.kept)
    if up:
        fields = {k: up(v) for k, v in fields.items()}
    u = None
    if shrinks:
        case.tell(0.95, "Çarpılma hesaplanıyor")
        u, mean = warped(m.X, m.T, m.body, -fields["shrink"] / 100, 0.38)
        fields["warp"] = np.linalg.norm(u, axis=1)
    out = case.picture(table, u, {k: v[node] for k, v in fields.items()})
    place = {int(v): i for i, v in enumerate(case.node.tolist())}
    tree, real = cKDTree(m.X[case.node]), lambda k: int(k if ids is None else ids[k])
    spot = lambda k: place[real(k)] if real(k) in place else int(tree.query(X[k])[1])  # noqa: E731
    end = f.t
    pick = sorted({int(np.argmin([abs(q[0] - end * i / SHOWN) for q in story])) for i in range(1, SHOWN + 1)}) if story else []
    frames, keep = [], []
    for i in pick:
        t, p, _ = story[i]
        v = {"fill": np.where(f.time <= t, f.time, np.nan), "pin": np.where(f.time <= t, p, np.nan)}
        if up:
            v = {k: up(q) for k, q in v.items()}
        frames.append({"value": float(t), "fields": {k: pack(q[case.node]) for k, q in v.items()}})
        keep.append({"fields": {k: q[node] for k, q in v.items()}})
    out["frames"], case.keep["frames"] = frames, keep
    out["curve"] = {"x": [float(q[0]) for q in f.log], "y": [float(q[1]) for q in f.log]}
    out["marks"] = {"welds": sorted({place[real(k)] for q in seams for k in q["nodes"] if real(k) in place}), "traps": [spot(k) for k in stuck], "gates": [spot(int(g[np.argmin(np.linalg.norm(X[g] - X[g].mean(0), axis=1))])) for g in gates]}
    cold = float(np.nanmin(f.front[on])) if reached.any() else melt
    top = float(max((q[1] for q in f.log), default=0))
    if not done:
        why = "basınç sınırına ulaşılıyor ve akış duruyor" if f.held else "plastik yolda donuyor"
        case.notes.append(f"Parça tam dolmuyor: {why}. Giriş sayısını veya yerini, et kalınlığını, sıcaklıkları ya da dolum süresini değiştirin")
    elif f.held or top > 0.99 * most:
        case.notes.append("Basınç sınırına ulaşıldığı için dolum istenen süreden uzun sürüyor")
    if done and melt - cold > 20:
        case.notes.append(f"Eriyik en son dolan yerlere {melt - cold:.0f} °C soğuyarak varıyor. Daha hızlı dolum veya daha yakın bir giriş birleşme izlerini güçlendirir")
    if float(np.percentile(h[on], 95)) > 3 * float(np.percentile(h[on], 5)):
        case.notes.append("Et kalınlığı yer yer çok farklı. Kalın yerler en son donar; çökme ve çarpılma önce burada görülür")
    lost = None if not f.runner else f.lost
    if lost and top and lost > 0.5 * top:
        case.notes.append("Basıncın yarısından çoğu yollukta kayboluyor. Yolluğu kısaltın veya kalınlaştırın")
    if done:
        if span < 0.98 * shut:
            case.notes.append(f"Ütüleme, giriş donmadan bitiyor: plastik geri akabilir. Süreyi en az {f'{shut:.1f}'.replace('.', ',')} s yapın")
        if f.loose[on].mean() > 0.05:
            case.notes.append("Bazı yerlerde basınç, duvarın ortası katılaşmadan bitiyor: çökme veya iç boşluk olabilir. Ütüleme basıncını artırın, girişi büyütün veya eti inceltin")
        if not shrinks:
            case.notes.append("Bu plastik için denenmiş çekme değerleri yok; çekme ve çarpılma hesaplanmadı")
    case.notes.append("Girişteki daralma ve memedeki kayıplar basınca eklenir. Kalıp imalatından önce deneme basımıyla doğrulayın" if f.runner else "Basınç, parçanın girişindeki basınçtır; yolluk, dağıtıcı ve memedeki kayıplar buna eklenir. Kalıp imalatından önce deneme basımıyla doğrulayın")
    out["summary"] = {**m.info, "volume": V, "mass": V * mat["rho"] / 1e6, "time": end, "want": want, "share": share, "done": bool(done), "pmax": top, "most": most, "clamp": force, "rate": V / want / 1000,
                      "cold": cold, "melt": melt, "eject": eject, "cool": float(np.nanmax(cool[on])) if done else None, "lost": lost, **({"hold": held, "held": min(span, shut), "shut": shut, "added": kept[-1][2] * mat["rho"] / 1e3 if kept else 0.0, "kept": [float(np.percentile(f.kept[on], q)) for q in (5, 50, 95)]} if done else {}),
                      **({"shrink": [float(np.percentile(fields["shrink"], q)) for q in (5, 50, 95)], "smaller": -100 * mean, "warp": float(fields["warp"].max())} if shrinks else {}), "runner": len(gates) * math.pi * wide ** 2 / 4 * long if f.runner else None, "walls": [float(np.percentile(h[on], q)) for q in (5, 50, 95)], "welds": [{"length": q["length"], "angle": 180 - q["turn"], "temp": q["temp"]} for q in seams[:20]],
                      "traps": [{"at": X[k].round(2).tolist(), "time": float(f.time[k])} for k in stuck]}
    return out
