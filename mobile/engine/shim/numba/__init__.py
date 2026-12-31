"""numba makes machine code while the program runs, which a phone does not allow. The two loops that need the speed are
compiled beforehand (drop.c); they take the place of the functions of cam/drop.py that carry their name."""
import ctypes
from pathlib import Path

import numpy as np

prange = range
_lib = None


def _c():
    global _lib
    if _lib is None:
        _lib = ctypes.CDLL(str(Path(__file__).with_name("drop.so")))
        _lib.drop.restype = _lib.cells_fill.restype = None
    return _lib


def _p(a):
    return ctypes.c_void_p(a.ctypes.data)


def _cells(T, x0, y0, c, nx, ny, R):
    f, m = ctypes.c_double, len(T)
    box, at = np.empty((m, 4), np.int64), np.empty(nx * ny + 1, np.int64)
    n = _c().cells_count(_p(T), m, f(x0), f(y0), f(c), nx, ny, f(R), _p(box), _p(at))
    lst, fill = np.empty(n, np.int64), at[:-1].copy()
    _c().cells_fill(m, ny, _p(box), _p(fill), _p(lst))
    return at, lst


def _drop(P, T, N, at, lst, x0, y0, c, nx, ny, R, rc, floor):
    f, out = ctypes.c_double, np.empty(len(P))
    _c().drop(_p(P), len(P), _p(T), _p(N), _p(at), _p(lst), f(x0), f(y0), f(c), nx, ny, f(R), f(rc), f(floor), _p(out))
    return out


FAST = {"_cells": _cells, "_drop": _drop}


def njit(f=None, **k):
    if f is None:
        return njit
    return FAST.get(f.__name__, f) if f.__module__ == "cam.drop" else f
