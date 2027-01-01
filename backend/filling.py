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


def thickness(X, tri, V, A, most=300000):
    """The wall thickness at each node: the widest ball inside the part that covers it. tri: outside, flat triangles seen from outside."""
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
        less = (d < 0.985 * r[go]) & (new < r[go])
        r[go[less]] = new[less]
        go = go[less]
        if not len(go):
            break
    c = s + r[:, None] * m
    cell = np.floor(c / (0.5 * guess)).astype(np.int64)
    order = np.lexsort((-r, cell[:, 2], cell[:, 1], cell[:, 0]))
    first = np.r_[True, (np.diff(cell[order], axis=0) != 0).any(1)]
    c, r = c[order[first]], r[order[first]]
    out, nodes = np.zeros(len(X)), cKDTree(X)
    for a in range(0, len(c), 4000):
        L = nodes.query_ball_point(c[a:a + 4000], 1.03 * r[a:a + 4000])
        k = np.array([len(q) for q in L])
        if k.sum():
            np.maximum.at(out, np.concatenate([np.asarray(q, int) for q in L if q]), np.repeat(r[a:a + 4000], k))
    bare = np.flatnonzero(out == 0)  # sharp corners lie outside every ball
    if len(bare):
        d, q = cKDTree(c).query(X[bare], k=min(12, len(c)))
        d, q = d.reshape(len(bare), -1), q.reshape(len(bare), -1)
        out[bare] = r[q[np.arange(len(bare)), np.argmin(d - r[q], 1)]]
    return 2 * out


class Flow:
    """X (mm), T: elements of four nodes, h: gap at the nodes, gates: lists of nodes, mat: see viscosity(), further k (W/mK), cp (J/kgK),
    rho (g/cm³); melt, wall: °C; Q: mm³/s; most: the highest pressure at the gate (MPa)"""

    def __init__(self, X, T, h, gates, mat, melt, wall, Q, most=150.0, warm=True):
        self.X, self.h, self.mat, self.melt, self.wall, self.Q, self.most, self.warm = X, h, mat, float(melt), float(wall), float(Q), float(most), warm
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
        self.rate = np.full((n, LAYERS), 1.0)
        self.share = np.zeros(n)  # of each node's volume that is filled
        self.full = np.zeros(n, bool)
        for q in gates:
            self.full[q], self.share[q] = True, 1.0
        self.time, self.front, self.way = np.full(n, np.inf), np.full(n, np.nan), np.zeros((n, 3))
        self.time[self.full], self.front[self.full] = 0, self.melt
        self.p, self.t, self.now, self.top = np.zeros(n), 0.0, self.Q, np.zeros(n)
        self.held = False  # whether the highest pressure has been reached
        self.log = []
        self.ml = None

    def conduct(self):
        self.eta = viscosity(self.mat, self.temp if self.warm else np.full_like(self.temp, self.melt), self.rate, self.p[:, None])
        self.S = (self.z ** 2 * self.w / self.eta).sum(1) * 1e6  # 1/(MPa s); by b² it is the conductance

    def matrix(self):
        b2, n = (self.h / 2) ** 2, len(self.X)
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

    def solve(self, K, act, sink, press):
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
        x0 = self.p[ids]
        if len(ids) < 400:
            from scipy.sparse.linalg import spsolve
            x = np.atleast_1d(spsolve(A.tocsc(), f))
        else:
            s = 1 / np.sqrt(A.diagonal())
            B = (diags(s) @ A @ diags(s)).tocsr()
            ml = pyamg.smoothed_aggregation_solver(B, max_coarse=200, symmetry="symmetric")
            x, bad = cg(B, s * f, x0=x0 / s, rtol=1e-6, maxiter=300, M=ml.aspreconditioner())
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
        press = self.most if self.held else None
        p = self.solve(K, act, zero, press)
        if press is None and p[self.gate] > self.most:
            self.held, press = True, self.most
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
            p = self.solve(K, act, sink, press)
            into = -(K @ p)
        new = act & ~was
        self.share = np.where(act, 1.0, np.clip(old + np.where(ahead & ~act, into, 0) * dt / np.maximum(self.V, 1e-300), old, 1.0))
        self.full = act
        self.time[new] = self.t + np.minimum(seen[new], dt)
        self.p = np.maximum(p, 0)
        self.now = inflow if press is not None else self.Q
        self.t += dt
        self.log.append((self.t, float(self.p[self.gate]), float((self.share * self.V).sum() / self.V.sum()), self.now))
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
            self.front[at], self.temp[at] = front, np.stack(layers, 1)
        self.log.append((self.t, float(self.p[self.gate]), 1.0, self.now))

    def carry(self, K, new, dt):
        """Shear rates and temperatures after a step."""
        n, b = len(self.X), self.h / 2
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
        rate = np.where(self.eta < STIFF, rate, 0)
        self.rate[self.full & some] = np.maximum(rate[self.full & some], 1e-3)
        for _ in range(4):  # sheared like the melt they come from
            self.rate[new] = np.where(got[new, None] > 0, (W @ self.rate)[new] / np.maximum(got[new, None], 1e-300), self.rate[new])

    def cool(self, at, dt, stress):
        """Heat goes to the mould across the gap, shear adds some: implicit, for all nodes at once."""
        m, b = self.mat, self.h[at, None] / 2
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
