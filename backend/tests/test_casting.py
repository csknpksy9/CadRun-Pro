"""Filling and freezing of a casting against formulas, a measured flow and what must be true of any part."""
import math

import cad_engine
import casting
import numpy as np
import pytest
import simulate
from test_filling import box, gate, plate
from test_parametric import F, circle, sketch

AL = {"Tl": 614, "Ts": 567, "L": 425, "cl": 1160, "cs": 963, "kl": 66, "ks": 159, "rho": 2.4, "beta": 5}
PURE = {"Tl": 661, "Ts": 659, "L": 397, "cl": 1000, "cs": 1000, "kl": 200, "ks": 200, "rho": 2.5}  # freezes at one temperature


def cells(l, w, t, dx):
    X, T = box(l, w, t, 2, 2, 2)
    f = np.sort(T[:, [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]].reshape(-1, 3), 1)
    u, count = np.unique(f, axis=0, return_counts=True)
    S = u[count == 1]
    P = X[S]
    away = ((P.mean(1) - X.mean(0)) * np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])).sum(1)
    S[away < 0] = S[away < 0][:, ::-1]
    return casting.Cells(X, T, S, dx)


def full(c, metal, mould, start=661):
    """The mould already filled, the gate closed like any wall."""
    f = casting.Pour(c, casting.Metal(metal), [(np.array([0]), [1, 0, 0])], 1, 0, start, mould, [0, 0, -1])
    f.F[:], f.met[:], f.A = 1, 0, c.A.copy()
    return f


def test_cubes_keep_volume_and_skin():
    c = cells(50, 20, 7, 2)
    assert c.V.sum() == pytest.approx(7000) and c.A.sum() == pytest.approx(2 * (1000 + 350 + 140))
    assert np.abs(c.out.sum(0)).max() < 1e-6


def test_plate_in_sand_freezes_by_the_modulus():
    """t = (√π/2 · M · ρ L / (b (Tm − T0)))², M = V/A; the metal itself leads heat freely."""
    c = cells(160, 160, 20, 5)
    f = full(c, {**PURE, "kl": 5000, "ks": 5000}, {"h": 1e6, "b": 1000, "T": 25})
    hard = f.freeze()[0]
    want = (math.sqrt(math.pi) / 2 * c.V.sum() / c.A.sum() * 1e-3 * 2500 * 397e3 / 1000 / 635) ** 2
    assert hard.max() == pytest.approx(want, rel=0.08)


def test_plate_between_cold_faces_freezes_by_the_square_root_law():
    """Neumann: thickness frozen from a cold face s = 2 λ √(a t), √π λ exp(λ²) erf(λ) = c (Tm − T0)/L"""
    c = cells(60, 60, 20, 2.5)
    z = c.x[:, 2]
    c.A[:] = np.where((z > z.max() - 0.1) | (z < z.min() + 0.1), 2.5 ** 2, 0)
    hard = full(c, PURE, {"h": 1e6, "b": 0, "T": 100}).freeze()[0]
    lo, hi = 0.0, 3.0
    for _ in range(50):
        q = (lo + hi) / 2
        lo, hi = (q, hi) if math.sqrt(math.pi) * q * math.exp(q * q) * math.erf(q) < 560 / 397 else (lo, q)
    assert hard.max() == pytest.approx((10 / 2 / lo) ** 2 / 80, rel=0.06)


def test_column_of_liquid_collapses_as_measured():
    """A column a wide and 2a high falls over: its front against the experiment of Martin and Moyce (1952), values as commonly quoted."""
    a = 57.15
    dx = a / 12
    c = cells(5 * a, 3 * dx, 2.2 * a, dx)
    f = casting.Pour(c, casting.Metal(AL), [(np.array([0]), [1, 0, 0])], 1e-3, 0, 700, {"h": 1e-6, "b": 0, "T": 100}, [0, 0, -1])
    x, z = c.x[:, 0], c.x[:, 2]
    f.F = ((x < a) & (z < 2 * a)) * 1.0
    before, t, front = (f.F * c.V).sum(), [], []
    while f.t < 3.4 * math.sqrt(a / 2 / casting.G):
        f.Q = c.V.sum() / 0.2  # only for the length of the step
        f.step(9)
        t.append(f.t * math.sqrt(2 * casting.G / a))
        front.append((x[f.F > 0.3].max() + dx / 2) / a)
    assert (f.F * c.V).sum() == pytest.approx(before, rel=1e-4)
    assert np.interp([1.19, 1.98, 2.51, 2.97, 3.33], t, front) == pytest.approx([1.44, 2.33, 3.0, 3.67, 4.11], rel=0.12)


def test_heat_of_the_metal_and_speed_of_the_fall():
    m = casting.Metal({**AL, "cl": 1000, "cs": 900})
    got = float(m.heat(np.array(700.0)) - m.heat(np.array(20.0)))  # J/g: warming, melting, warming on
    assert got == pytest.approx(0.9 * 547 + 425 + 0.95 * 47 + 1.0 * 86)
    assert float(m.temp(m.heat(np.array(590.0)))) == pytest.approx(590)
    assert casting.falls(100) == pytest.approx(1400.7, rel=1e-3)


def pour(feats, *gates, level="coarse", **o):
    st = cad_engine.build_state(feats)
    assert not st.errors, st.errors
    return simulate.solve(st, {"type": "cast", "bodies": {b: {} for b in st.bodies}, "loads": list(gates), "mesh": {"level": level}, "opts": {"mat": AL, "pour": 710, "wall": 25, "h": 1000, "b": 1060, **o}})


def test_plate_with_bosses():
    """Two thick bosses on a plate freeze last and can not be fed through it."""
    boss = [sketch("t", {"std": "XY"}, [circle(20, 20, 11, "c"), circle(64, 20, 11, "d")]), F("c", "extrude", sketch="t", h=24, op="add")]
    out, keep = pour(plate(*boss, h=6), gate(0, 20, 3, 6), flow="sprue", head=150, base=8)
    s = out["summary"]
    assert s["done"] and s["time"] == pytest.approx(s["volume"] / (1715.5 * 50.27), rel=0.03)  # v = √(2gh), Q = v·A
    assert s["gate"] == pytest.approx(1.7155 * (8 / 6) ** 2, rel=0.01) and s["need"] == pytest.approx(1715.5 * 50.27 / 500, rel=0.01)
    assert any("0,5 m/s" in q for q in out["notes"])
    assert s["sprue"][-1]["d"] == pytest.approx(8) and s["sprue"][0]["d"] > 11.9
    hot = s["hot"]
    assert len(hot) == 2 and not any(q["fed"] for q in hot) and sorted(round(q["at"][0] / 44) for q in hot) == [0, 1]
    assert 0 < s["void"] <= 0.05 * 2 * s["volume"]
    assert out["frames"][s["full"]]["value"] == pytest.approx(s["time"], rel=0.05) and out["curve"]["y"][-1] == pytest.approx(100, abs=1)
    assert simulate.cut(keep, [40, 0, 0], [1, 0, 0], "metal", 3)["nodes"] > 0


def test_only_a_spot_with_an_open_way_to_the_gate_is_fed():
    """A boss behind a thin wall freezes last and alone; the other one carries the gate and is fed."""
    boss = [sketch("t", {"std": "XY"}, [circle(20, 20, 11, "c"), circle(64, 20, 9, "d")]), F("c", "extrude", sketch="t", h=24, op="add")]
    hot = pour(plate(*boss, h=5), gate(64, 20, 24, 14))[0]["summary"]["hot"]
    assert {round(q["at"][0] / 44): q["fed"] for q in hot} == {0: False, 1: True}
    far = next(q for q in hot if not q["fed"])
    assert far["time"] == max(q["time"] for q in hot) and 0 < far["size"] < 1.3 * math.pi * 121 * 24


@pytest.mark.parametrize("y", [20, 20 + 1e-7])  # with the second the metal round the gate froze first and the pressure behind it grew without end
def test_thin_plate_freezes_on_the_way(y):
    out = pour(plate(h=2), gate(0, y, 1, 4), flow="time", time=25)[0]
    s = out["summary"]
    assert not s["done"] and 0.3 < s["share"] < 0.6
    assert any("tam dolmuyor" in q for q in out["notes"])


def test_what_can_not_be_cast_is_said():
    g = gate(0, 20, 3, 6)
    for o, text in (({"pour": 600}, "Döküm sıcaklığı"), ({"wall": 600}, "Kalıp sıcaklığı"), ({"mat": {**AL, "L": 0}}, "gizli ısısı"), ({"flow": "sprue"}, "Yolluğun yüksekliği"), ({"flow": "time"}, "Dolum süresi")):
        with pytest.raises(ValueError, match=text):
            pour(plate(h=6), g, **o)
