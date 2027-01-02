"""The equations of fem.py for many pushes on one part: the same answers, with the sweeps compiled so that several pushes run side by side."""
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from numba import njit

import fem


@njit(nogil=True, cache=False)
def _sweep(ptr, col, A, D, x, b, back):
    """One sweep of Gauss and Seidel over blocks of three"""
    n = len(ptr) - 1
    for m in range(n):
        i = n - 1 - m if back else m
        r0, r1, r2 = b[3 * i], b[3 * i + 1], b[3 * i + 2]
        for p in range(ptr[i], ptr[i + 1]):
            j = col[p]
            if j != i:
                x0, x1, x2 = x[3 * j], x[3 * j + 1], x[3 * j + 2]
                r0 -= A[p, 0, 0] * x0 + A[p, 0, 1] * x1 + A[p, 0, 2] * x2
                r1 -= A[p, 1, 0] * x0 + A[p, 1, 1] * x1 + A[p, 1, 2] * x2
                r2 -= A[p, 2, 0] * x0 + A[p, 2, 1] * x1 + A[p, 2, 2] * x2
        x[3 * i] = D[i, 0, 0] * r0 + D[i, 0, 1] * r1 + D[i, 0, 2] * r2
        x[3 * i + 1] = D[i, 1, 0] * r0 + D[i, 1, 1] * r1 + D[i, 1, 2] * r2
        x[3 * i + 2] = D[i, 2, 0] * r0 + D[i, 2, 1] * r1 + D[i, 2, 2] * r2


@njit(nogil=True, cache=False)
def _times(ptr, col, A, x):
    y = np.empty(len(x))
    for i in range(len(ptr) - 1):
        r0 = r1 = r2 = 0.0
        for p in range(ptr[i], ptr[i + 1]):
            j = col[p]
            x0, x1, x2 = x[3 * j], x[3 * j + 1], x[3 * j + 2]
            r0 += A[p, 0, 0] * x0 + A[p, 0, 1] * x1 + A[p, 0, 2] * x2
            r1 += A[p, 1, 0] * x0 + A[p, 1, 1] * x1 + A[p, 1, 2] * x2
            r2 += A[p, 2, 0] * x0 + A[p, 2, 1] * x1 + A[p, 2, 2] * x2
        y[3 * i], y[3 * i + 1], y[3 * i + 2] = r0, r1, r2
    return y


@njit(nogil=True, cache=False)
def _dot(a, b):  # the one of numpy wakes a crowd of threads each time
    s = 0.0
    for i in range(len(a)):
        s += a[i] * b[i]
    return s


REAL = hasattr(_sweep, "py_func")  # on a phone nothing is compiled there: the sweeps of fem.py serve


class System(fem.System):
    def __init__(self, *a):
        super().__init__(*a)
        if REAL:
            A = self.A.tobsr((3, 3))
            self.parts = A.indptr, A.indices, np.ascontiguousarray(A.data), np.ascontiguousarray(self.D)

    def solve(self, f, x0=None, tol=1e-3, most=1500):
        if not REAL:
            return super().solve(f, tol=tol, most=most)
        ptr, col, A, D = self.parts
        b = np.ascontiguousarray(f, float).ravel()
        end = tol * math.sqrt(_dot(b, b))
        x, r, p, was = np.zeros_like(b), b.copy(), None, 0.0
        if not end:
            return np.zeros_like(f)
        for _i in range(most):
            z = np.zeros_like(r)
            _sweep(ptr, col, A, D, z, r, False)
            z += self.I @ (self.M1 @ (self.It @ (r - _times(ptr, col, A, z))))
            _sweep(ptr, col, A, D, z, r, True)
            now = _dot(r, z)
            p = z if p is None else z + now / was * p
            was, q = now, _times(ptr, col, A, p)
            a = now / _dot(p, q)
            x += a * p
            r -= a * q
            if _dot(r, r) <= end * end:
                return x.reshape(f.shape)
        raise fem.Unsolved("Denklemler çözülemedi. Model tam tutulmamış veya ağda çok bozuk elemanlar olabilir")

    def each(self, K, F, val, tol):
        """The answers to several pushes [f]"""
        if not REAL:
            return [self.answer(K, f, val, tol=tol) for f in F]
        with ThreadPoolExecutor(3) as pool:
            return list(pool.map(lambda f: self.answer(K, f, val, tol=tol), F))
