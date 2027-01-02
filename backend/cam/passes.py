"""How deep each pass goes: equal passes, or the depths the user gave one by one."""
import math

MOST = 3000


def listed(op):
    """The depths given by hand, [] when there are none."""
    out = []
    for v in op.get("aps") or []:
        try:
            v = float(v)
        except (TypeError, ValueError):
            v = 0.0
        if not (math.isfinite(v) and v >= 0.001):
            raise ValueError("Paso listesindeki değerler sıfırdan büyük olmalı")
        out.append(v)
    return out


def depths(h, ap, L=()):
    """How deep the tool stands after each pass down to h. Equal passes of at most ap; or the listed ones: they end at h just as they were
    given, and where there is more to take away the first of them comes again and again before, where there is less it gets smaller."""
    if not L:
        n = max(1, math.ceil(h / ap - 1e-6))
        return [h * (i + 1) / n for i in range(n)]
    out, left = [h], h
    for v in reversed(L):
        left -= v
        if left < 2e-3:
            return out[::-1]
        out.append(left)
    n = math.ceil(left / L[0] - 1e-3) - 1
    if n > MOST:
        raise ValueError(f"İlk paso {L[0]:g} mm ile {n} paso çıkıyor; ilk pasoyu büyütün")
    return [left - L[0] * i for i in range(n, 0, -1)] + out[::-1]
