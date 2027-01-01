"""Steady flow of a liquid or of slow air through the inside of a part: speed, pressure and what the way through it costs.

The space is cut into cubes; those at the wall know how much of them and of their faces is open, so that a round bore keeps its size. Speed and
pressure of each cube are found together (SIMPLEC, collocated, pressure smoothing of Rhie and Chow), quick flow with the k-epsilon model and
the law of the wall. Lengths in m, kg, s, Pa inside this file's calculation; mm outside."""
import math

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

SUB = 4  # points along the side of a cube that tell how much of it is open
LEAST = 0.15  # cubes less open than this are left out
CMU, C1, C2, SK, SE, KAPPA, EW = 0.09, 1.44, 1.92, 1.0, 1.3, 0.41, 9.8  # Source: Launder, Spalding, Comput. Methods Appl. Mech. Eng. 3 (1974) 269
SIDES = np.eye(3, dtype=int)


def split(fine, s=SUB):
    """How open each cube and each face towards the next cube along x, y, z is. fine: the points, s along every side of a cube"""
    n = tuple(k // s for k in fine.shape)
    vol = fine.reshape(n[0], s, n[1], s, n[2], s).mean((1, 3, 5))
    face = []
    for ax in range(3):
        f = np.moveaxis(fine, ax, 0)
        both = f[s - 1:-1:s] & f[s::s]  # the last layer of one and the first of the next
        m = np.moveaxis(vol, ax, 0).shape
        face.append(np.moveaxis(both.reshape(m[0] - 1, m[1], s, m[2], s).mean((2, 4)), 0, ax))
    return vol, face


def joined(on, face):
    """Without the cubes that hang together with the largest group through no open face."""
    at = np.full(on.shape, -1)
    at[on] = np.arange(on.sum())
    a, b = [], []
    for i in range(3):
        m = np.moveaxis(at, i, 0)
        p, q, f = m[:-1].ravel(), m[1:].ravel(), np.moveaxis(face[i], i, 0).ravel()
        k = (p >= 0) & (q >= 0) & (f > 0.02)
        a.append(p[k]); b.append(q[k])
    a, b = np.concatenate(a), np.concatenate(b)
    _, kind = connected_components(csr_matrix((np.ones(len(a)), (a, b)), (on.sum(),) * 2), directed=False)
    out = on.copy()
    out[on] = kind == np.bincount(kind).argmax()
    return out


class Space:
    """The open cubes. vol, face: from split; dx: m"""

    def __init__(self, vol, face, dx, seed=None):
        on = vol >= LEAST
        if seed is not None:
            on &= seed
        on = joined(on, face)
        self.shape, self.dx, self.on = vol.shape, dx, on
        at = np.full(vol.shape, -1)
        self.ijk = np.argwhere(on)
        self.n = len(self.ijk)
        at[on] = np.arange(self.n)
        self.V = vol[on] * dx ** 3
        a, b, ax, A = [], [], [], []
        low, high = np.zeros((self.n, 3)), np.zeros((self.n, 3))  # how open the two sides of each cube are
        for i in range(3):
            lo, hi = [slice(None)] * 3, [slice(None)] * 3
            lo[i], hi[i] = slice(None, -1), slice(1, None)
            p, q = at[tuple(lo)], at[tuple(hi)]
            k = (p >= 0) & (q >= 0) & (face[i] > 0.02)
            a.append(p[k]); b.append(q[k]); ax.append(np.full(k.sum(), i)); A.append(face[i][k])
            high[p[k], i], low[q[k], i] = face[i][k], face[i][k]
        self.a, self.b, self.ax = np.concatenate(a), np.concatenate(b), np.concatenate(ax)
        A = np.concatenate(A)
        self.A = A * dx ** 2
        f = self.V / dx ** 3
        self.side = high - low  # the wall of a cube is what its open faces do not balance
        both = 2 * np.maximum(f[:, None] - np.maximum(high, low) - np.abs(self.side), 0)  # walls on both sides at once
        self.skin = np.sqrt(self.side ** 2 + both ** 2)
        self.open = high + low


class Stream:
    """rho kg/m³, mu Pa s. mouths: [{"cells", "way" (into the space), "area" m², "Q" m³/s in, or "p" Pa; "total": p is that of a still tank}]"""

    def __init__(self, space, rho, mu, mouths, rough=0.0, quick=True):
        s = self.s = space
        self.rho, self.mu, self.mouths, self.rough, self.quick = rho, mu, mouths, rough, quick
        n = s.n
        skin = s.skin.copy()
        self.into, self.push = np.zeros(n), np.zeros((n, 3))  # kg/s and its momentum
        self.fixed, self.want = np.zeros(n, bool), np.zeros(n)
        for m in mouths:
            c, way = m["cells"], np.asarray(m["way"], float)
            i = int(np.argmax(np.abs(way)))
            skin[c, i] = 0  # the mouth itself is no wall
            if "Q" in m:
                share = m.get("share", np.full(len(c), 1 / len(c)))
                np.add.at(self.into, c, rho * m["Q"] * share)
                np.add.at(self.push, c, rho * m["Q"] * share[:, None] * way * m["Q"] / m["area"])
            else:
                self.fixed[c], self.want[c] = True, m["p"]
        self.Aw = np.linalg.norm(skin, axis=1) * s.dx ** 2
        self.wall = self.Aw > 0.02 * s.dx ** 2
        self.nw = np.where(self.wall[:, None], skin / np.maximum(np.linalg.norm(skin, axis=1), 1e-12)[:, None], 0)
        signed = s.side * (skin > 0)
        size = np.linalg.norm(signed, axis=1)
        self.nw = np.where((size > 0.1)[:, None], signed / np.maximum(size, 1e-12)[:, None], self.nw)
        self.y = np.where(self.wall, s.V / np.maximum(self.Aw, 1e-30) / 2, s.dx)
        Q = sum(abs(m.get("Q", 0)) for m in mouths)
        small = min(m["area"] for m in mouths)
        if Q:
            self.U = Q / small
        else:
            p = [m["p"] for m in mouths]
            self.U = math.sqrt(2 * max(max(p) - min(p), 1e-9) / rho)
        self.D = math.sqrt(4 * small / math.pi)
        self.u = np.zeros((n, 3))
        self.p = np.full(n, float(np.mean([m["p"] for m in mouths if "p" in m])))
        self.F = np.zeros(len(s.a))
        self.k = np.full(n, 1.5 * (0.05 * self.U) ** 2)
        self.e = CMU ** 0.75 * self.k ** 1.5 / (0.07 * self.D)
        self.k0, self.e0 = self.k[0], self.e[0]
        self.log, self.amg, self.age, self.late = [], None, 0, [0.0, 0.0, 0.0]
        self.rows, self.cols = np.r_[s.a, s.b, np.arange(n)], np.r_[s.b, s.a, np.arange(n)]

    def add(self, va, vb):
        s = self.s
        return np.bincount(s.a, va, s.n) + np.bincount(s.b, vb, s.n)

    def slope(self, v):
        """The gradient in each cube from the sides that are open."""
        s = self.s
        out = np.zeros((s.n, 3))
        d = (v[s.b] - v[s.a]) * s.A
        for i in range(3):
            q = s.ax == i
            w = np.bincount(s.a[q], s.A[q], s.n) + np.bincount(s.b[q], s.A[q], s.n)
            out[:, i] = (np.bincount(s.a[q], d[q], s.n) + np.bincount(s.b[q], d[q], s.n)) / np.maximum(w, 1e-30) / s.dx
        return out

    def matrix(self, low, up, diag):
        return csr_matrix((np.r_[low, up, diag], (self.rows, self.cols)), (self.s.n, self.s.n))

    def carried(self, v, g):
        """What a second order scheme brings over each face more than the value of the cube upstream."""
        s = self.s
        up, dn = np.where(self.F > 0, s.a, s.b), np.where(self.F > 0, s.b, s.a)
        d = v[dn] - v[up]
        far = np.where(self.F > 0, 1, -1) * 2 * g[up, s.ax] * s.dx - d  # the step before
        same = d * far > 0
        return np.where(same, d * far / np.where(same, d + far, 1), 0)  # limiter of van Leer

    def relax(self, A, d, b, x, sweeps):
        for _ in range(sweeps):
            x = x + (b - A @ x) / d
        return x

    damp = 0.3  # the second order part follows slowly: it would swing with the limiter otherwise

    def step(self, au=0.8):
        s, rho, n = self.s, self.rho, self.s.n
        F, dx = self.F, s.dx
        mut = rho * CMU * self.k ** 2 / np.maximum(self.e, 1e-30) if self.quick else np.zeros(n)
        mut = np.minimum(mut, 1e5 * self.mu)
        mu = self.mu + mut
        D = 2 * mu[s.a] * mu[s.b] / (mu[s.a] + mu[s.b]) * s.A / dx
        low, up = -D + np.minimum(F, 0), -D - np.maximum(F, 0)  # neighbour b seen from a, neighbour a seen from b
        for m in self.mouths:
            if "p" in m and self.log:  # what comes in here comes straight, and out of a still tank part of the pressure has become speed
                v = max(self.at(m)[0], 0) / m["area"]
                m["v"] = 0.7 * m.get("v", 0) + 0.3 * v
                if m.get("total"):
                    self.want[m["cells"]] = m["p"] - 0.5 * rho * m["v"] ** 2
        net = self.add(-F, F) + self.into  # what is left over in the cube; at a mouth of given pressure it goes out there
        gone = np.where(self.fixed, net, 0)
        back = np.maximum(-gone, 0)  # comes in from outside
        push = self.push.copy()
        for m in self.mouths:
            if "p" in m:
                push[m["cells"]] += back[m["cells"], None] * np.asarray(m["way"], float) * m.get("v", 0)
        diag = -self.add(low, up)
        src = np.maximum(self.into, 0)
        # friction at the wall, along it
        drag = self.mu * np.ones(n) / self.y
        if self.quick:
            uk = CMU ** 0.25 * np.sqrt(np.maximum(self.k, 0))
            drag = rho * uk * KAPPA / self.law(uk)
        fw = np.where(self.wall, drag * self.Aw, 0)
        gp = self.slope(self.p)
        base = diag + src + back
        ap = base + fw
        ap = np.maximum(ap, 1e-30)
        new = np.empty_like(self.u)
        worst = 0.0
        scale = rho * self.U ** 2 * self.D ** 2
        M = self.matrix(low, up, ap / au)
        for i in range(3):
            v = self.u[:, i]
            g = self.slope(v)
            self.late[i] = more = self.carried(v, g) * F * self.damp + self.late[i] * (1 - self.damp)
            b = -gp[:, i] * s.V + push[:, i] + self.add(-more, more)
            res = b - (low_up(self, low, up, v) + ap * v)
            worst += float(np.abs(res).sum())
            new[:, i] = self.relax(M, ap / au, b + (1 - au) / au * ap * v, v, 5)
        self.u = new
        # pressure: the flow through each face with the part of the pressure that the cubes do not see
        d = s.V / (ap / au)
        H = np.maximum(ap / au - np.maximum(base, 0), 0.05 * ap)
        dc = s.V / H  # SIMPLEC: the neighbours move along
        df = 0.5 * (d[s.a] + d[s.b])
        old = 0.5 * (self.u[s.a, s.ax] + self.u[s.b, s.ax])
        gf = 0.5 * (gp[s.a, s.ax] + gp[s.b, s.ax])
        F = rho * s.A * (old - df * ((self.p[s.b] - self.p[s.a]) / dx - gf))
        G = rho * s.A * 0.5 * (dc[s.a] + dc[s.b]) / dx
        net = self.add(-F, F) + self.into
        goal = np.where(self.fixed, self.want - self.p, 0)
        big = self.add(G, G)
        rhs = np.where(self.fixed, goal, net)
        # cubes of given pressure leave the matrix symmetric: their part goes to the right side
        move = np.where(self.fixed, goal, 0)
        rhs = rhs + np.where(self.fixed, 0, self.add(G * move[s.b], G * move[s.a]))
        Ps = self.matrix(-G * (~self.fixed[s.a] & ~self.fixed[s.b]), -G * (~self.fixed[s.a] & ~self.fixed[s.b]), np.where(self.fixed, 1, np.maximum(big, 1e-30)))
        pc = self.press(Ps, rhs)
        F = F - G * (pc[s.b] - pc[s.a])
        self.F = F
        self.p = self.p + pc
        self.u = self.u - dc[:, None] * self.slope(pc)
        mass = float(np.abs(np.where(self.fixed, 0, self.add(-F, F) + self.into)).sum())
        if self.quick:
            self.stir()
        self.log.append((worst / scale, mass / (rho * self.U * self.D ** 2), self.loss()))
        return self.log[-1]

    def law(self, uk):
        """kappa times the speed beside the wall over the friction speed. Cubes thinner than the calm layer count as being at its edge:
        otherwise they jump to and fro between the two laws."""
        ys = np.maximum(self.rho * uk * self.y / self.mu, 11.06)
        return np.log(np.maximum(EW * ys / (1 + 0.3 * self.rho * uk * self.rough / self.mu), 2.0))

    def press(self, A, b):
        import pyamg
        from pyamg.krylov import cg
        if self.amg is None or self.age >= 15:
            self.amg = pyamg.ruge_stuben_solver(A, max_coarse=200, coarse_solver="splu")
            self.age = 0
        self.age += 1
        return cg(A, b, tol=1e-2, maxiter=12, M=self.amg.aspreconditioner(cycle="V"))[0]

    def stir(self, a=0.6):
        """Strength k of the eddies and how fast they die out, e."""
        s, rho = self.s, self.rho
        g = np.stack([self.slope(self.u[:, i]) for i in range(3)], 1)
        S2 = ((g + g.transpose(0, 2, 1)) ** 2).sum((1, 2)) / 2
        mut = rho * CMU * self.k ** 2 / np.maximum(self.e, 1e-30)
        net = self.add(-self.F, self.F) + self.into
        fresh = np.maximum(self.into, 0) + np.where(self.fixed, np.maximum(-net, 0), 0)
        uk = CMU ** 0.25 * np.sqrt(np.maximum(self.k, 0))
        ut = np.linalg.norm(self.u - (self.u * self.nw).sum(1)[:, None] * self.nw, axis=1)
        y = np.maximum(self.y, 11.06 * self.mu / rho / np.maximum(uk, 1e-12))
        tau = rho * uk * KAPPA * ut / self.law(uk)
        make = np.where(self.wall, tau ** 2 / (KAPPA * rho * np.maximum(uk, 1e-12) * y), np.minimum(mut * S2, 10 * rho * self.e))
        set_e = CMU ** 0.75 * np.maximum(self.k, 0) ** 1.5 / (KAPPA * y)
        rate = self.e / np.maximum(self.k, 1e-30)
        for name in ("k", "e"):
            v, mu = getattr(self, name), self.mu + mut / (SK if name == "k" else SE)
            D = 2 * mu[s.a] * mu[s.b] / (mu[s.a] + mu[s.b]) * s.A / s.dx
            low, up = -D + np.minimum(self.F, 0), -D - np.maximum(self.F, 0)
            diag = -self.add(low, up) + fresh
            if name == "k":
                b = make * s.V + fresh * self.k0
                diag = diag + rho * rate * s.V
            else:
                b = C1 * rate * make * s.V + fresh * self.e0
                diag = diag + C2 * rho * rate * s.V
            diag = np.maximum(diag, 1e-30)
            if name == "e":  # beside the wall the law of the wall gives it
                diag = np.where(self.wall, 1e30, diag)
                b = np.where(self.wall, 1e30 * set_e, b)
            M = self.matrix(low, up, diag / a)
            new = self.relax(M, diag / a, b + (1 - a) / a * diag * v, v, 4)
            setattr(self, name, np.maximum(new, 1e-9 * (self.k0 if name == "k" else self.e0)))

    def at(self, m):
        """What goes through a mouth: m³/s in, mean pressure, mean pressure with the energy of the speed."""
        c = m["cells"]
        net = (self.add(-self.F, self.F) + self.into)[c]
        flow = self.into[c] if "Q" in m else -net
        Q = float(flow.sum()) / self.rho
        p = float(self.p[c].mean())
        v = Q / m["area"]
        return Q, p, p + 0.5 * self.rho * v * v

    def loss(self):
        into = out = 0.0
        for m in self.mouths:
            Q, _, t = self.at(m)
            if Q > 0:
                into += Q * t
            else:
                out -= Q * t
        Q = sum(max(self.at(m)[0], 0) for m in self.mouths)
        return (into - out) / Q if Q > 0 else 0.0

    def run(self, most=500, tell=lambda f: None, span=40):
        """Until the loss stands still. Behind sharp corners the flow goes on swinging a little: what is shown is the mean of the last steps."""
        names, total = ("u", "p", "k", "e", "F"), None
        self.swing = math.inf
        for i in range(most):
            self.step()
            if not np.isfinite(self.log[-1][0]):
                raise ValueError("Akış hesabı kararsız oldu. Ağ inceliğini değiştirip yeniden deneyin")
            tell(i / most)
            if i % span == 0:
                total = [np.zeros_like(getattr(self, q)) for q in names]
            total = [t + getattr(self, q) for t, q in zip(total, names)]
            if i % span == span - 1 and i >= 2 * span:
                L = np.array([q[2] for q in self.log])
                new, old = L[-span:].mean(), L[-2 * span:-span].mean()
                self.swing = max(abs(new - old), np.ptp(L[-span:]) / 2) / max(abs(new), 1e-30)
                if abs(new - old) < 0.01 * abs(new):
                    break
        k = len(self.log) - (len(self.log) - 1) // span * span
        for q, t in zip(names, total):
            setattr(self, q, t / k)
        return self


def low_up(f, low, up, v):
    s = f.s
    return np.bincount(s.a, low * v[s.b], s.n) + np.bincount(s.b, up * v[s.a], s.n)
