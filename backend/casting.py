"""How liquid metal fills a mould and freezes in it: the free surface under gravity, temperature, where the metal gets too cold, where air is
shut in, when each place is solid and where shrinkage is left.

Metal is thin and quick, so unlike plastic its weight and momentum rule. The cavity is cut into cubes; each knows how much of it is filled.
The speed on the faces of the cubes follows from momentum, gravity, friction at the wall and a pressure that keeps the metal's volume; heat
goes with the metal, through it and into the mould. Lengths in mm, time in s, temperature in °C."""
import math

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

G = 9810.0  # mm/s²
STOP = 0.5  # solid share at which the grains hold each other and the metal stands still: common value
ROUGH = 0.01  # friction of quick flow at the wall, common value
SIX = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]])


def settle(A, b, d, x, tol, most):
    """A x = b by conjugate gradients, d: the diagonal of A. Written out because the dot products of BLAS wake all processors for such short
    vectors, which takes many times longer on a busy computer."""
    def dot(p, q):
        return float(np.einsum("i,i->", p, q))
    r, end = b - A @ x, tol * tol * dot(b, b)
    z = r / d
    p, rz = z, dot(r, z)
    for _ in range(most):
        if dot(r, r) <= end or rz <= 0:
            break
        q = A @ p
        a = rz / dot(p, q)
        x, r = x + a * p, r - a * q
        z = r / d
        rz, was = dot(r, z), rz
        p = z + rz / was * p
    return x


def inside(X, T, o, dx, shape):
    """Which points o + dx·(i, j, k) lie in the elements of four nodes."""
    P = (X[T] - o) / dx
    lo = np.maximum(np.ceil(P.min(1) - 1e-9), 0).astype(int)
    hi = np.minimum(np.floor(P.max(1) + 1e-9), np.array(shape) - 1).astype(int)
    size = np.maximum(hi - lo + 1, 0)
    count = size.prod(1)
    out = np.zeros(shape, bool)
    M = P[:, 1:] - P[:, :1]
    ok = (count > 0) & (np.abs(np.linalg.det(M)) > 1e-12)
    rows = np.flatnonzero(ok)
    for s in np.array_split(rows, max(1, int(count[rows].sum() // 3_000_000) + 1)):
        if not len(s):
            continue
        e = np.repeat(s, count[s])
        n = np.arange(len(e)) - np.repeat(np.cumsum(count[s]) - count[s], count[s])
        b, c = size[e, 1], size[e, 2]
        at = lo[e] + np.stack([n // (b * c), n // c % b, n % c], 1)
        inv = np.linalg.inv(M[s])
        w = np.einsum("ni,nij->nj", at - P[e, 0], np.repeat(inv, count[s], 0))
        at = at[(w > -1e-6).all(1) & (w.sum(1) < 1 + 1e-6)]
        out[tuple(at.T)] = True
    return out


class Cells:
    """The cavity as cubes. X, T: elements of four nodes; skin: outside triangles seen from outside."""

    def __init__(self, X, T, skin, dx):
        self.dx = dx
        span = np.ptp(X, axis=0)
        count = np.maximum(np.round(span / dx), 1).astype(int)
        o = X.min(0) + (span - count * dx) / 2 - dx  # the cubes end where the cavity ends, with an empty row all around
        shape = tuple(count + 2)
        fine = inside(X, T, o + dx / 4, dx / 2, tuple(2 * k for k in shape))
        part = fine.reshape(shape[0], 2, shape[1], 2, shape[2], 2).sum((1, 3, 5)) / 8
        mask = part >= 0.5
        if not mask.any():
            mask = part >= part.max()
        at = np.full(shape, -1)
        at[mask] = np.arange(mask.sum())
        self.ijk = np.argwhere(mask)
        self.x = o + (self.ijk + 0.5) * dx
        self.n = len(self.x)
        # what lies in cubes that were left out is given to the nearest one: no volume is lost
        self.tree = cKDTree(self.x)
        V = part[mask].astype(float)
        rest = np.argwhere((part > 0) & ~mask)
        if len(rest):
            V += np.bincount(self.tree.query(o + (rest + 0.5) * dx)[1], part[tuple(rest.T)], self.n)
        P = X[skin]
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) / 2
        true = float(np.einsum("ti,ti->", P[:, 0] - X[0], n) / 3)
        self.V = V * true / V.sum()
        # the real skin, shared out to the nearest cubes: steps would make it too large
        size = np.linalg.norm(n, axis=1)
        k = np.maximum(1, np.ceil(np.sqrt(2 * size) / (0.5 * dx)).astype(int))
        S, W, N = [], [], []
        for q in np.unique(k):
            t = k == q
            i, j = np.meshgrid(np.arange(q), np.arange(q), indexing="ij")
            a = np.concatenate([np.stack([i, j], -1)[i + j < q] + 1 / 3, np.stack([i, j], -1)[i + j < q - 1] + 2 / 3]) / q
            a = np.c_[1 - a.sum(1), a]
            S.append(np.einsum("ka,tai->tki", a, P[t]).reshape(-1, 3))
            W.append(np.repeat(size[t] / len(a), len(a)))
            N.append(np.repeat(n[t], len(a), 0) / len(a))
        S, W, N = np.concatenate(S), np.concatenate(W), np.concatenate(N)
        own = self.tree.query(S)[1]
        self.A = np.bincount(own, W, self.n)
        self.out = np.stack([np.bincount(own, N[:, i], self.n) for i in range(3)], 1)  # its direction, outward
        a, b, ax = [], [], []
        for i in range(3):
            there = self.ijk + SIX[i]
            ok = there[:, i] < shape[i]
            k = np.full(self.n, -1)
            k[ok] = at[tuple(there[ok].T)]
            a.append(np.flatnonzero(k >= 0))
            b.append(k[k >= 0])
            ax.append(np.full((k >= 0).sum(), i))
        self.a, self.b, self.ax = np.concatenate(a), np.concatenate(b), np.concatenate(ax)

    def add(self, v_a, v_b):
        return np.bincount(self.a, v_a, self.n) + np.bincount(self.b, v_b, self.n)


class Metal:
    """Heat held by the metal against its temperature. m: Tl, Ts (°C), L (kJ/kg), cl, cs (J/kgK), kl, ks (W/mK), rho (liquid, g/cm³)"""

    def __init__(self, m):
        self.Tl, self.Ts = float(m["Tl"]), min(float(m["Ts"]), float(m["Tl"]) - 2.0)
        self.L, self.cl, self.cs = float(m["L"]), float(m["cl"]) / 1000, float(m["cs"]) / 1000  # J/g, J/gK
        self.kl, self.ks, self.rho = float(m["kl"]), float(m["ks"]), float(m["rho"])
        self.cm = (self.cl + self.cs) / 2 + self.L / (self.Tl - self.Ts)
        self.top = self.cm * (self.Tl - self.Ts)

    def heat(self, T):
        return np.where(T < self.Ts, self.cs * (T - self.Ts), np.where(T < self.Tl, self.cm * (T - self.Ts), self.top + self.cl * (T - self.Tl)))

    def temp(self, E):
        return np.where(E < 0, self.Ts + E / self.cs, np.where(E < self.top, self.Ts + E / self.cm, self.Tl + (E - self.top) / self.cl))

    def slope(self, E):
        return np.where(E < 0, self.cs, np.where(E < self.top, self.cm, self.cl))

    def solid(self, E):
        return np.clip(1 - E / self.top, 0, 1)

    def k(self, E):
        s = self.solid(E)
        return (self.ks * s + self.kl * (1 - s)) * 1e-3  # W/mmK


class Pour:
    """cells, metal; gates: [(cubes, direction inward)], Q: mm³/s, speed: at the gate (mm/s), down: the way of gravity.
    mould: h (W/m²K), b (W√s/m²K, how well it swallows heat; 0: it stays at its temperature), T (°C)"""

    def __init__(self, cells, metal, gates, Q, speed, start, mould, down):
        c = self.c = cells
        self.m, self.Q, self.start, self.mould = metal, float(Q), float(start), mould
        self.g = np.asarray(down, float) * G
        n = c.n
        self.F, self.u, self.E = np.zeros(n), np.zeros(len(c.a)), np.full(n, float(metal.heat(np.array(start))))
        self.give, self.push = np.zeros(n), np.zeros((n, 3))  # volume (mm³/s) and its speed
        for at, way in gates:
            self.give[at] += Q / len(gates) / len(at)
            self.push[at] = np.asarray(way) * speed
        self.hot = float(metal.heat(np.array(start)))
        self.t, self.time, self.front, self.fast = 0.0, np.full(n, np.nan), np.full(n, np.nan), np.zeros(n)
        self.met = np.full(n, np.nan)  # when the metal first touched the wall there
        self.p = np.zeros(n)
        self.air, self.log = [], []
        self.blocked = False  # no gate lets metal in any more
        self.A = c.A.copy()
        for at, _ in gates:
            self.A[at] = 0  # open to the metal that comes in

    def centre(self, u):
        c, out = self.c, np.zeros((self.c.n, 3))
        for i in range(3):
            f = c.ax == i
            out[:, i] = (np.bincount(c.a[f], u[f], c.n) + np.bincount(c.b[f], u[f], c.n)) / 2
        return out

    def lost(self, E, dt, wet, area=None):
        """Heat that goes to the mould in dt, J, never more than brings the metal down to the mould."""
        q = self.mould
        since = np.maximum(self.t - np.nan_to_num(self.met, nan=self.t), 0) + dt
        r = 1 / q["h"] + (np.sqrt(math.pi * since) / q["b"] if q.get("b") else 0)
        T = self.m.temp(E)
        mass = self.m.rho * 1e-3 * self.c.V * np.maximum(wet, 1e-9)  # g
        k = (self.A if area is None else area) * wet * 1e-6 / r  # W/K
        most = np.maximum(E - float(self.m.heat(np.array(q["T"]))), 0) * mass
        return np.minimum(k * (T - q["T"]) * dt / (1 + k * dt / (mass * self.m.slope(E))), most)

    def step(self, end):
        c, dx, F, V = self.c, self.c.dx, self.F, self.c.V
        a, b = c.a, c.b
        top = max(float(np.abs(self.u).max(initial=0)), float(np.linalg.norm(self.push, axis=1).max()) * 0.5, math.sqrt(G * dx) * 0.5)
        dt = min(0.7 * dx / top, V.sum() / self.Q / 60, end - self.t)
        uc = self.centre(self.u)
        # the metal that crosses each face: a sharp surface where it faces the way, smooth where it lies along it
        q = self.u * dx * dx * dt
        giver, taker = np.where(q > 0, a, b), np.where(q > 0, b, a)
        slope = np.zeros((c.n, 3))
        Fc = np.minimum(F, 1)
        for i in range(3):
            f = c.ax == i
            slope[:, i] = np.bincount(a[f], Fc[b[f]] - Fc[a[f]], c.n) + np.bincount(b[f], Fc[b[f]] - Fc[a[f]], c.n)
        size = np.linalg.norm(slope, axis=1)
        facing = np.abs(slope[giver, c.ax]) / np.maximum(size[giver], 1e-9)
        size, Fg, Ft = np.abs(q), Fc[giver], Fc[taker]
        sharp = np.minimum(Ft * size + np.maximum((1 - Ft) * size - (1 - Fg) * V[giver], 0), Fg * V[giver])
        go = facing * sharp + (1 - facing) * Fg * size
        leave = np.bincount(giver, go, c.n)
        go *= np.minimum(1, F[giver] * V[giver] / np.maximum(leave[giver], 1e-12))
        new_in = self.give * dt
        vol = F * V - np.bincount(giver, go, c.n) + np.bincount(taker, go, c.n) + new_in

        def carried(v, fresh):
            return F * V * v - np.bincount(giver, go * v[giver], c.n) + np.bincount(taker, go * v[giver], c.n) + new_in * fresh
        have = vol > 1e-6 * V
        E = np.where(have, carried(self.E, self.hot) / np.maximum(vol, 1e-12), self.E)
        star = np.stack([np.where(have, carried(uc[:, i], self.push[:, i]) / np.maximum(vol, 1e-12), 0) for i in range(3)], 1)
        new = np.maximum(vol / V, 0)
        new[~have] = 0
        self.met = np.where(np.isnan(self.met) & (new > 0.3), self.t, self.met)
        E = np.where(have, E - self.lost(E, dt, np.minimum(new, 1)) / (self.m.rho * 1e-3 * np.maximum(vol, 1e-9)), E)
        s = self.m.solid(E)
        size = np.linalg.norm(star, axis=1)
        star = star / (1 + ROUGH / 2 * size * c.A / V * dt)[:, None] * np.clip((STOP - s) / (STOP / 2), 0, 1)[:, None]
        star = star + self.g * dt * have[:, None]
        # back to the faces, keeping what the faces knew better than the middles
        i = c.ax
        wa, wb = np.minimum(new[a], 1), np.minimum(new[b], 1)
        w = np.maximum(wa + wb, 1e-9)
        even = (wa * star[a, i] + wb * star[b, i]) / w
        more = self.u + (wa * (star[a, i] - uc[a, i]) + wb * (star[b, i] - uc[b, i])) / w
        u = np.where((F[a] > 0.5) & (F[b] > 0.5), 0.95 * more + 0.05 * even, even) * (wa + wb > 1e-6)
        stiff = (s > STOP) & have
        u[stiff[a] | stiff[b]] = 0
        # the pressure that keeps the volume where the metal is closed
        wet = new > 0.5
        bare = np.bincount(a, ~wet[b], c.n) + np.bincount(b, ~wet[a], c.n)
        full = wet & ((new > 0.98) | (bare == 0))
        p = self.press(u, new, full, stiff, dt)
        u = u - dt / dx * np.where(full[a] | full[b], p[b] - p[a], 0) * ~(stiff[a] | stiff[b])
        u[(new[a] < 1e-6) & (new[b] < 1e-6)] = 0
        cap = 3 * top + 2 * dx / dt * 0.7
        self.u = np.clip(u, -cap, cap)
        self.p = np.maximum(p, 0) * self.m.rho * 1e-9  # mm²/s² · g/cm³ → MPa
        if not (np.isfinite(self.u).all() and np.isfinite(E).all()):
            raise ValueError("Dolum hesabı kararsız oldu. Ağ inceliğini veya dolum süresini değiştirip yeniden deneyin")
        was = self.F
        self.F, self.E = new, E
        self.t += dt
        up = (was <= 0.5) & (new > 0.5)
        self.time[up] = self.t
        T = self.m.temp(E)
        self.front[up] = T[up]
        speed = np.linalg.norm(self.centre(self.u), axis=1)
        self.fast = np.where(wet, np.maximum(self.fast, speed), self.fast)
        self.log.append((self.t, float(self.p[self.give > 0].mean()), float((np.minimum(new, 1) * V).sum() / V.sum()), self.Q))
        return dt

    def press(self, u, F, full, stiff, dt):
        c, dx = self.c, self.c.dx
        p = np.zeros(c.n)
        ids = np.flatnonzero(full & ~stiff)
        if not len(ids):
            return p
        at = np.full(c.n, -1)
        at[ids] = np.arange(len(ids))
        open_ = ~(stiff[c.a] | stiff[c.b])
        flow = u * dx * dx * open_
        want = np.where(F > 1, (F - 1) * 0.5, -(1 - F) * 0.2) * c.V / dt  # what is too much leaves, what is missing is drawn in
        rhs = (self.give + want - c.add(flow, -flow))[ids] / (dt * dx)
        i, j = at[c.a], at[c.b]
        both = open_ & (i >= 0) & (j >= 0)
        if stiff.any():  # melt that solid metal shuts in on all sides: nothing can leave or come, so no pressure can move it
            _, group = connected_components(csr_matrix((np.ones(both.sum()), (i[both], j[both])), (len(ids), len(ids))), directed=False)
            way = np.zeros(group.max() + 1, bool)
            way[group[np.r_[i[open_ & (i >= 0) & (j < 0)], j[open_ & (j >= 0) & (i < 0)]]]] = True
            if not way.all():
                shut = ~way[group]
                rhs[shut] -= (np.bincount(group, rhs) / np.bincount(group))[group[shut]]
                self.close(ids[shut])
        d = np.bincount(i[open_ & (i >= 0)], minlength=len(ids)) + np.bincount(j[open_ & (j >= 0)], minlength=len(ids)) + 1e-6
        A = csr_matrix((np.r_[np.full(2 * both.sum(), -1.0), d], (np.r_[i[both], j[both], np.arange(len(ids))], np.r_[j[both], i[both], np.arange(len(ids))])), (len(ids), len(ids)))
        x = settle(A, rhs, d, self.p[ids] / (self.m.rho * 1e-9), 1e-3, 250)
        p[ids] = x
        return p

    def close(self, at):
        """Gates behind which the metal has frozen all around take no more; the others take their share."""
        rest = self.give.copy()
        rest[at] = 0
        if rest.any():
            self.give = rest * self.give.sum() / rest.sum()
        else:
            self.blocked = True

    def pockets(self, vents=None):
        """Empty places that the metal has shut in: [(volume, middle)], without the largest, which is still open."""
        c, dry = self.c, self.F < 0.5
        on = dry[c.a] & dry[c.b]
        _, g = connected_components(csr_matrix((np.ones(on.sum()), (c.a[on], c.b[on])), (c.n, c.n)), directed=False)
        size = np.bincount(g[dry], ((1 - np.minimum(self.F, 1)) * c.V)[dry], g.max() + 1)
        cells = np.bincount(g[dry], minlength=g.max() + 1)
        main = int(np.argmax(size))
        return [(float(size[k]), c.x[dry & (g == k)].mean(0)) for k in np.flatnonzero(cells >= 4) if k != main]

    def run(self, tell=lambda f: None, each=None, longest=None):
        V, end, seen = self.c.V, longest or 3 * self.c.V.sum() / self.Q, -1.0
        for _ in range(20000):
            self.step(end)
            share = self.log[-1][2]
            if share - seen > 0.01:
                seen = share
                tell(share)
                self.air += [(*q, self.t) for q in self.pockets()] if share < 0.97 else []
                if each:
                    each(self)
            left = self.F < 0.5
            if share > 0.995 or not left.any() and share > 0.97:
                self.F = np.maximum(self.F, 1)
                new = np.isnan(self.time)
                self.time[new], self.front[new] = self.t, self.m.temp(self.E)[new]
                self.met = np.where(np.isnan(self.met), self.t, self.met)
                break
            if self.t >= end * (1 - 1e-9) or self.blocked or (self.m.solid(self.E)[self.give > 0] > STOP).all():
                break
        return self

    def freeze(self, tell=lambda f: None, each=None, steps=90):
        """After the filling: heat goes through the metal and into the mould until all is solid. → when each cube is solid (s, from the
        start of pouring), how steep the temperature is there then (K/mm) and how fast it falls (K/s)"""
        c, m, dx = self.c, self.m, self.c.dx
        on = self.F > 0.5
        mass = m.rho * 1e-3 * c.V * on
        link = on[c.a] & on[c.b]
        a, b = c.a[link], c.b[link]
        done, steep, rate = np.full(c.n, np.nan), np.full(c.n, np.nan), np.full(c.n, np.nan)
        done[on & (self.E <= 0)] = self.t
        mark = 0.1 * m.top  # the last tenth of the melt: there the grains shut the way of the feeding metal
        r0 = 1 / self.mould["h"]
        near = np.minimum(dx, c.V / np.maximum(c.A, 1e-9)) / 2
        dt = max(self.t / 50, 1e-4)
        E = self.E.copy()
        whole = (np.maximum(E, 0) * mass).sum()
        for _ in range(3000):
            left = (np.maximum(E, 0) * mass).sum()
            if left <= 1e-4 * whole or not (E[on] > 0).any():
                break
            since = np.maximum(self.t - np.nan_to_num(self.met, nan=self.t), 0) + dt / 2
            r = r0 + (np.sqrt(math.pi * since) / self.mould["b"] if self.mould.get("b") else 0)
            k = m.k(E)
            way = 2 * k[a] * k[b] / (k[a] + k[b]) * dx
            hold = self.A * on / (r * 1e6 + near / k)  # W/K, with the way from the middle of the cube to the wall
            new, met = E.copy(), False
            for _ in range(25):  # heat against temperature is bent: Newton, stopping at each bend
                T, slope = m.temp(new), m.slope(new)
                flow = way * (T[a] - T[b])
                res = mass * (new - E) / dt + np.bincount(a, flow, c.n) - np.bincount(b, flow, c.n) + hold * (T - self.mould["T"])
                if np.abs(res).max() * dt < 2e-3 * m.top * mass.max():
                    met = True
                    break
                d = mass * slope / dt + np.bincount(a, way, c.n) + np.bincount(b, way, c.n) + hold + ~on
                A = csr_matrix((np.r_[-way, -way, d], (np.r_[a, b, np.arange(c.n)], np.r_[b, a, np.arange(c.n)])), (c.n, c.n))
                x = settle(A, -res, d, np.zeros(c.n), 1e-4, 200)
                then, tiny = new + slope * x, 1e-6 * m.top
                for bend in (0.0, m.top):
                    then = np.where((new > bend + tiny / 2) & (then < bend), bend - tiny, np.where((new < bend - tiny / 2) & (then > bend), bend + tiny, then))
                new = then
            if not met and dt > 1e-5:
                dt /= 2
                continue
            T = m.temp(new)
            drop = left - (np.maximum(new, 0) * mass).sum()
            if drop > 2.5 * whole / steps and dt > 1e-5:
                dt /= 2
                continue
            cross = (E > 0) & (new <= 0) & on
            done[cross] = self.t + dt * (E / np.maximum(E - new, 1e-12))[cross]
            late = (E > mark) & (new <= mark) & on
            if late.any():
                grad = np.zeros((c.n, 3))
                for i in range(3):
                    f = c.ax[link] == i
                    cnt = np.bincount(a[f], minlength=c.n) + np.bincount(b[f], minlength=c.n)
                    grad[:, i] = (np.bincount(a[f], (T[b] - T[a])[f], c.n) + np.bincount(b[f], (T[b] - T[a])[f], c.n)) / np.maximum(cnt, 1) / dx
                steep[late] = np.linalg.norm(grad, axis=1)[late]
                rate[late] = ((m.temp(E) - T) / dt)[late]
            self.t += dt
            E = new
            tell(1 - left / whole)
            if each:
                each(self.t, T, m.solid(E))
            if drop < 0.7 * whole / steps:
                dt *= 1.5
        done[on & np.isnan(done)] = self.t
        self.E = E
        return done, steep, rate


# ---------- as a study ----------

COUNT = {"coarse": 6000, "medium": 18000, "fine": 50000}  # cubes aimed at
CALM = 500.0  # mm/s at the gate: above this the surface breaks up and its oxide is folded in; common value
MAT = {"Tl": "sıvılaşma sıcaklığı", "Ts": "katılaşma sıcaklığı", "L": "gizli ısısı", "cl": "sıvı özgül ısısı", "cs": "katı özgül ısısı", "kl": "sıvı ısı iletkenliği", "ks": "katı ısı iletkenliği", "rho": "sıvı yoğunluğu"}


def comma(t):
    return t.replace(".", ",")


def falls(h):
    """Speed of metal that fell h mm, without losses, mm/s"""
    return math.sqrt(2 * G * h)


def peaks(c, value, least):
    """Places whose value is higher than all around and by more than `least` than the way to a higher one. → [(cube, size around it, whether it
    is the highest of its body)], size: volume of the cubes above the way out, in mm³"""
    v = np.nan_to_num(value, nan=-1.0)
    a, b = np.where(v[c.a] >= v[c.b], c.a, c.b), np.where(v[c.a] >= v[c.b], c.b, c.a)
    order = np.argsort(-v[b], kind="stable")
    root, size, val, out = list(range(c.n)), c.V.tolist(), v.tolist(), []

    def top(k):
        while root[k] != k:
            root[k] = root[root[k]]
            k = root[k]
        return k
    for i, j in zip(a[order].tolist(), b[order].tolist()):
        low, i, j = val[j], top(i), top(j)
        if i == j or low < 0:
            continue
        if val[i] < val[j]:
            i, j = j, i
        if val[j] - low > least:
            out.append((j, size[j], False))
        root[j] = i
        size[i] += size[j]
    out += [(k, size[k], True) for k in range(c.n) if root[k] == k and val[k] >= 0]
    return sorted(out, key=lambda q: -val[q[0]])


def cut_off(c, hard, k, mouth):
    """When the last way from cube k to the metal at the mouths freezes. → (time, the cubes that are still liquid with k just after it)"""
    def region(least):
        on = hard >= least
        q = on[c.a] & on[c.b]
        _, part = connected_components(csr_matrix((np.ones(q.sum()), (c.a[q], c.b[q])), (c.n, c.n)), directed=False)
        return on & (part == part[k])
    times = np.unique(hard[hard <= hard[k]])
    lo, hi = 0, len(times)  # open at times[lo], if it ever is; shut at times[hi]
    if not region(times[0])[mouth].any():
        return float(times[0]), region(times[0])
    while hi - lo > 1:
        i = (lo + hi) // 2
        lo, hi = (i, hi) if region(times[i])[mouth].any() else (lo, i)
    return float(times[lo]), region(times[hi]) if hi < len(times) else np.arange(c.n) == k


def on_nodes(c, X):
    """Values of the cubes at the nodes: the mean of the near ones that hold a value."""
    d, k = c.tree.query(X, k=min(8, c.n))
    d, k = d.reshape(len(X), -1), k.reshape(len(X), -1)
    w = np.maximum(1.5 * c.dx - d, 0) ** 2
    w[:, 0] = np.maximum(w[:, 0], 1e-9)

    def give(v):
        q = v[k]
        ok = np.isfinite(q)
        s = (w * ok).sum(1)
        return np.where(s > 0.4 * w.sum(1), (w * np.where(ok, q, 0)).sum(1) / np.maximum(s, 1e-30), np.nan)
    return give


def run(case):
    import filling
    from simulate import num, pack
    o, m = case.opts, case.mesh
    mat = {k: float(v) for k, v in (o.get("mat") or {}).items()}
    for k, what in MAT.items():
        if not mat.get(k, 0) > 0:
            raise ValueError(f"Alaşımın {what} eksik")
    if mat["Ts"] > mat["Tl"]:
        raise ValueError("Katılaşma sıcaklığı sıvılaşma sıcaklığından yüksek olamaz")
    shot = o.get("process") == "die"
    pour, wall = num(o, "pour", mat["Tl"] + 80), num(o, "wall", 25)
    mould = {"h": num(o, "h", 1000), "b": num(o, "b", 1000), "T": wall}
    if pour <= mat["Tl"]:
        raise ValueError(f"Döküm sıcaklığı, alaşımın katılaşmaya başladığı {mat['Tl']:.0f} °C'nin üstünde olmalı")
    if wall >= mat["Ts"]:
        raise ValueError(f"Kalıp sıcaklığı, alaşımın katılaştığı {mat['Ts']:.0f} °C'nin altında olmalı")
    if not (mould["h"] > 0 and mould["b"] >= 0):
        raise ValueError("Kalıba ısı geçişi sıfırdan büyük olmalı")
    metal = Metal(mat)
    X, T = m.X, m.T[:, filling.SMALL].reshape(-1, 4)
    skin = filling.outside(m.tri)
    gates = filling.entries(case, X, T, np.unique(skin))
    case.tell(0.12, "Et kalınlıkları okunuyor")
    P = X[skin]
    area = float(np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum() / 2)
    V = float(case.vol.sum())
    thick = float(np.median(filling.thickness(X, skin, V, area)[np.unique(skin)]))
    want = case.study.get("mesh") or {}
    count = COUNT.get(want.get("level"), COUNT["medium"])
    dx = (V / count) ** (1 / 3)
    if dx > thick / 2:  # two cubes across a wall, as far as the count allows
        dx = max(thick / 2, (V / (2.5 * count)) ** (1 / 3))
    c = Cells(X, T, skin, dx)
    # how fast the metal comes
    kg, how = V * mat["rho"] / 1e6, o.get("flow") or "auto"
    head, base = num(o, "head", 0), num(o, "base", 0)
    if how == "sprue":
        if not (head > 0 and base > 0):
            raise ValueError("Yolluğun yüksekliği ve taban çapı sıfırdan büyük olmalı")
        t = V / (falls(head) * math.pi * base ** 2 / 4)
    elif how == "time":
        t = num(o, "time", 0)
        if not t > 0:
            raise ValueError("Dolum süresi sıfırdan büyük olmalı")
    elif shot:  # Source: NADCA, as in the die calculation: wall, heat over the flowing temperature and share of solid allowed
        q = o.get("rule") or {}
        flows, solid = (mat["Tl"] + mat["Ts"]) / 2, next((s for w, s in q.get("S") or [[99, 25]] if thick <= w), 25)
        t = float(q.get("K", 0.0346)) * thick * (pour - flows + solid * float(q.get("Z", 4.8))) / (flows - wall)
    else:
        t = float((o.get("rule") or {}).get("root", 2.0)) * math.sqrt(kg)
    Q = V / t
    listed = filling.gates_of(case)
    wide = [math.pi * num(g, "d", 2) ** 2 / 4 for g in listed]
    speeds = [Q / len(wide) / a for a in wide]
    edge = np.flatnonzero(c.A > 0)
    near = cKDTree(c.x[edge])
    into = []
    for g, nodes in zip(listed, gates):
        at = np.array([num(g, k) for k in "xyz"])
        k = edge[near.query(at)[1]]
        way = -c.out[k] / max(float(np.linalg.norm(c.out[k])), 1e-12)
        q = edge[near.query_ball_point(c.x[k], max(num(g, "d", 2) / 2, 0.1 * dx))]
        flat = q[np.abs((c.x[q] - c.x[k]) @ way) < 0.75 * dx]
        into.append((flat if len(flat) else np.array([k]), way))
    down = str(o.get("down") or "-z")
    g = np.zeros(3)
    g["xyz".index(down[-1])] = -1 if down[0] == "-" else 1
    f = Pour(c, metal, into, Q, 1.0, pour, mould, g)
    for (cubes, way), v in zip(into, speeds):
        f.push[cubes] = way * v
    story = []

    def each(f):
        speed = np.linalg.norm(f.centre(f.u), axis=1) / 1000
        wet = f.F > 0.5
        story.append((f.t, np.where(wet, metal.temp(f.E), np.nan), np.where(wet, 100 * metal.solid(f.E), np.nan), np.where(wet, speed, np.nan)))
    f.run(lambda q: case.tell(0.15 + 0.45 * min(q, 1), f"Kalıp doluyor (%{100 * min(q, 1):.0f})"), each)
    share = f.log[-1][2] if f.log else 0.0
    done, end = share > 0.97 and not np.isnan(f.time).any(), f.t
    if done and story:
        each(f)  # the last drop
    fills = len(story)
    curve = [(0.0, 0.0), (end, float((metal.solid(f.E) * c.V)[f.F > 0.5].sum() / max(float(c.V[f.F > 0.5].sum()), 1e-9) * 100))]

    def still(t, temp, solid):
        wet = f.F > 0.5
        curve.append((t, float((solid * c.V)[wet].sum() / c.V[wet].sum() * 100)))
        story.append((t, np.where(wet, temp, np.nan), np.where(wet, 100 * solid, np.nan), np.where(wet, 0.0, np.nan)))
    hard, steep, rate = f.freeze(lambda q: case.tell(0.62 + 0.3 * min(q, 1), f"Parça katılaşıyor (%{100 * min(q, 1):.0f})"), still)
    case.tell(0.94, "Sıcak noktalar ve hava kalan yerler aranıyor")
    last = float(np.nanmax(hard)) if np.isfinite(hard).any() else end
    hot, late, beta = [], [], mat.get("beta", 0) / 100
    if done:
        mouth = np.concatenate([q for q, _ in into])
        rest = np.ones(c.n, bool)
        for k, size, whole in sorted(peaks(c, hard, 0.04 * (last - end))[:12], key=lambda q: q[2]):  # the highest last: what belongs to the others is not counted again
            shuts, alone = cut_off(c, hard, k, mouth)
            fed = shuts >= 0.97 * hard[k]
            if whole:
                size = float(c.V[alone & rest].sum())
            elif not fed:
                rest &= ~alone
            hot.append({"at": c.x[k].round(2).tolist(), "time": float(hard[k]), "size": size, "void": 0.0 if fed else beta * size, "fed": bool(fed), "cube": k})
        hot.sort(key=lambda q: -q["time"])
        late = [k for k, _, _ in peaks(c, f.time, 0.05 * end)][:12]
    shut = []
    for size, at, when in sorted(f.air, key=lambda q: -q[2]):  # where a pocket was seen last
        if all(np.linalg.norm(at - q["p"]) > 5 * dx for q in shut):
            shut.append({"p": at, "at": at.round(2).tolist(), "size": size, "time": when})
    shut = [{k: v for k, v in q.items() if k != "p"} for q in sorted(shut, key=lambda q: -q["size"])[:8]]
    n = len(X)
    table = np.unique(m.body[:, None].astype(np.int64) * n + m.T)
    node = table % n
    give = on_nodes(c, X)
    fields = {"fill": f.time, "front": f.front, "vtop": np.where(f.fast > 0, f.fast / 1000, np.nan), "hard": hard, "feed": steep / np.sqrt(np.maximum(rate, 1e-9))}
    fields = {k: give(v) for k, v in fields.items()}
    out = case.picture(table, None, {k: v[node] for k, v in fields.items()})
    spots = cKDTree(X[case.node])
    spot = lambda p: int(spots.query(p)[1])  # noqa: E731
    pick = sorted({int(np.argmin([abs(q[0] - end * i / 24) for q in story[:fills]])) for i in range(1, 25)}) if fills else []
    solid = np.array([q[1] for q in curve[2:]])
    pick += sorted({fills + int(np.argmin(np.abs(solid - x))) for x in np.linspace(5, 100, 16)}) if len(solid) else []
    frames, keep = [], []
    for i in pick:
        q = story[i]
        v = {"metal": give(q[1]), "solid": give(q[2]), "speed": give(q[3]), "fill": np.where(fields["fill"] <= q[0], fields["fill"], np.nan)}
        frames.append({"value": float(q[0]), "fields": {k: pack(x[case.node]) for k, x in v.items()}})
        keep.append({"fields": {k: x[node] for k, x in v.items()}})
    out["frames"], case.keep["frames"] = frames, keep
    out["curve"] = {"x": [q[0] for q in curve], "y": [q[1] for q in curve]}
    out["marks"] = {"welds": [], "traps": [spot(c.x[k]) for k in late], "gates": [spot(X[q].mean(0)) for q in gates], "hot": [spot(q["at"]) for q in hot if not q["fed"]]}
    cold = float(np.nansum((f.front < metal.Tl) * c.V) / c.V.sum())
    fast, notes = max(speeds) / 1000, case.notes
    if not done:
        notes.append("Parça tam dolmuyor: metal yolda katılaşıyor. Daha kısa dolum süresi, daha sıcak metal veya kalıp, daha büyük ya da daha çok giriş deneyin")
    elif cold > 0.02:
        notes.append(f"Hacmin %{100 * cold:.0f} kadarına metal katılaşmaya başlamış olarak varıyor; buralarda soğuk birleşme veya eksik dolum beklenir. Dolumu kısaltın ya da metali ve kalıbı ısıtın")
    if not shot and fast > CALM / 1000 * 1.01:
        notes.append(f"Girişte metalin hızı {comma(f'{fast:.2f}')} m/s. 0,5 m/s üstünde metal sıçrar, oksit zarı ve hava içine karışır. Bu debide girişlerin toplam kesiti en az {Q / CALM:.0f} mm² olmalı")
    lost = sum(q["void"] for q in hot)
    if lost > 0:
        notes.append(f"Girişin besleyemediği {sum(not q['fed'] for q in hot)} sıcak nokta var; buralarda en çok {comma(f'{lost / 1000:.2g}')} cm³ çekinti boşluğu oluşabilir. Besleyici, soğutucu veya daha eşit et kalınlığı gerekir")
    if thick < 2 * dx * 0.95:
        notes.append("Et kalınlığında ikiden az küp var; ince duvarlardaki sıcaklık ve hız yaklaşıktır. Ağ sıklığını artırın")
    notes.append("Havanın karşı basıncı, yolluktaki kayıplar ve boşluk oluşurken metalin çekilmesi hesaba katılmaz. Kalıp imalatından önce deneme dökümüyle doğrulayın")
    heat = V * mat["rho"] * 1e-3 * (float(metal.heat(np.array(pour))) - float(metal.heat(np.array(20.0))))  # J
    sprue = None
    if not shot and head > 0:  # a falling stream gets thinner: the sprue has to follow it or it draws in air
        sprue = [{"h": head * i / 5, "v": falls(head * i / 5) / 1000, "d": math.sqrt(4 * Q / math.pi / falls(head * i / 5))} for i in range(1, 6)]
    out["summary"] = {**m.info, "volume": V, "mass": kg, "time": end, "want": t, "share": share, "done": bool(done), "rate": Q / 1000, "gate": fast, "need": Q / CALM, "pour": pour, "heat": heat / 1e6, "last": last, "hold": last - end,
                      "cold": cold, "vtop": float(np.percentile(f.fast, 99)) / 1000, "wall": thick, "cube": dx, "cubes": c.n, "hot": [{k: v for k, v in q.items() if k != "cube"} for q in hot], "air": shut, "void": lost, "sprue": sprue, "full": max(0, sum(i < fills for i in pick) - 1)}
    return out
