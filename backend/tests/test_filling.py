"""The filling of a mould against formulas, a measured cavity and what must be true of any part."""
import math

import cad_engine
import filling
import numpy as np
import pytest
import simulate
from test_parametric import F, circle, rect, sketch

PLAIN = {"n": 0.5, "tau": 1e16, "D1": 1000.0, "D2": 300.0, "A1": 0.0, "A2": 51.6, "Tn": 0, "k": 0.2, "cp": 2000, "rho": 1.0}  # flows like oil of 1000 Pa s
ABS = {"n": 0.23, "tau": 99253, "D1": 1.37e11, "D2": 379.15, "A1": 24.81, "A2": 51.6, "Tn": 130, "k": 0.15, "cp": 1697, "rho": 0.935}


def box(l, w, t, nx, ny, nz):
    x, y, z = np.meshgrid(np.linspace(0, l, nx + 1), np.linspace(0, w, ny + 1), np.linspace(0, t, nz + 1), indexing="ij")
    at = np.arange(x.size).reshape(x.shape)
    c = [at[i:nx + i, j:ny + j, k:nz + k].ravel() for i in (0, 1) for j in (0, 1) for k in (0, 1)]  # corner i·4 + j·2 + k
    return np.stack([x.ravel(), y.ravel(), z.ravel()], 1), np.concatenate([np.stack([c[q] for q in t], 1) for t in ((0, 4, 6, 7), (0, 6, 2, 7), (0, 2, 3, 7), (0, 3, 1, 7), (0, 1, 5, 7), (0, 5, 4, 7))])


def strip(mat, Q, l=100, w=10, t=2, n=50, **p):
    X, T = box(l, w, t, n, 4, 1)
    return filling.Flow(X, T, np.full(len(X), float(t)), [np.flatnonzero(X[:, 0] == 0)], mat, p.pop("melt", 230), p.pop("wall", 40), Q, **p).run()


def test_strip_of_even_viscosity():
    f = strip(PLAIN, 1000, warm=False)
    want = 12 * 1000 * 1000 * 100 / 10 / 2 ** 3 / 1e6  # 12 η Q L / w h³
    assert f.log[-2][1] == pytest.approx(want, rel=0.06) and f.t == pytest.approx(2.0, rel=0.02)
    assert f.time == pytest.approx(f.X[:, 0] / 50, abs=0.06)  # the front runs evenly
    assert f.p[np.abs(f.X[:, 0] - 50) < 0.1].mean() == pytest.approx(f.p[0] / 2, rel=0.05)


def test_strip_of_shear_thinning_melt():
    n, K, Q, w, t, l = 0.4, 5000.0, 2000.0, 10, 2, 100
    f = strip({**PLAIN, "n": n, "tau": (K * 1e9 ** (n - 1)) ** (1 / n), "D1": 1e9}, Q, warm=False, most=1e9)
    f2 = 2 * K * l / t * ((2 * n + 1) / n * 2 * Q / w / t ** 2) ** n / 1e6
    # with so stiff a start the melt follows the power law: η = D1 (D1 g / tau)^(n-1)
    k = 1e9 ** n * f.mat["tau"] ** (1 - n)
    assert f.log[-2][1] == pytest.approx(f2 * k / K, rel=0.06)


def test_measured_cavity():
    """110 x 12.7 x 1.5 mm, polypropylene at 220 °C into a mould of 25 °C, 2.9 cm³/s: 23 MPa were measured 15 mm behind the gate.
    Source: Polymers 2020, PMC7077433; viscosity of the same grade: core.ac.uk 53751307"""
    pp = {"n": 0.34, "tau": 9915, "D1": 3.86e10, "D2": 263.15, "D3": 0.347, "A1": 19.62, "A2": 61.55, "Tn": 130, "k": 0.16, "cp": 2900, "rho": 0.75}
    X, T = box(110, 12.7, 1.5, 55, 4, 1)
    f = filling.Flow(X, T, np.full(len(X), 1.5), [np.flatnonzero(X[:, 0] == 0)], pp, 220, 25, 2900).run()
    there = np.interp(15, *(lambda o: (X[o, 0], f.p[o]))(np.flatnonzero((X[:, 1] == 0) & (X[:, 2] == 0))))
    assert there == pytest.approx(23, rel=0.1)
    assert 0 < f.frozen()[X[:, 0] == 16].mean() < 0.5  # a skin has frozen to the mould


def test_still_melt_cools_like_a_plate():
    f = strip({**PLAIN, "Tn": -300}, 1000, n=4)
    f.temp[:] = 230.0
    for _ in range(200):
        f.cool(np.arange(len(f.X)), 0.02, np.zeros((len(f.X), filling.LAYERS)))
    a, bi = 0.2 / 1000 / 2000 * 1e6, 5000 * 0.001 / 0.2  # mm²/s; the wall lets the heat through nearly freely
    z = 1.5
    for _ in range(50):
        z = math.atan(bi / z)
    middle = 40 + 190 * 4 * math.sin(z) / (2 * z + math.sin(2 * z)) * math.exp(-z * z * a * 4.0)
    assert f.temp[0, 0] == pytest.approx(middle, abs=3)


def plate(*more, h=2, hole=None):
    return [sketch("s", {"std": "XY"}, rect(0, 0, 80, 40) + ([circle(*hole, "h")] if hole else [])), F("b", "extrude", sketch="s", h=h, op="new"), *more]


def gate(x, y, z, d=2, name="Giriş"):
    return {"id": name, "name": name, "kind": "gate", "x": x, "y": y, "z": z, "d": d}


def fill(feats, *gates, **o):
    st = cad_engine.build_state(feats)
    assert not st.errors, st.errors
    return simulate.solve(st, {"type": "fill", "bodies": {b: {} for b in st.bodies}, "loads": list(gates), "mesh": {"level": "coarse"}, "opts": {"mat": ABS, "melt": 240, "wall": 60, "most": 120, **o}})


def test_two_gates_meet_in_the_middle():
    out, keep = fill(plate(), gate(0, 20, 1), gate(80, 20, 1))
    s = out["summary"]
    assert s["done"] and s["walls"][1] == pytest.approx(2, rel=0.03)
    X, n = keep["X"], out["nodes"]
    pos = np.frombuffer(__import__("base64").b64decode(out["pos"]), "f4").reshape(-1, 3)
    assert n == len(pos) and len(X) > 100
    line = pos[out["marks"]["welds"]]
    assert np.abs(line[:, 0] - 40).max() < 6 and s["welds"][0]["length"] > 25
    assert all(abs(q["at"][0] - 40) < 6 for q in s["traps"])
    assert out["frames"][-1]["value"] == pytest.approx(s["time"]) and out["curve"]["y"][-1] <= 120
    assert simulate.cut(keep, [40, 0, 0], [1, 0, 0], "fill", 3)["nodes"] > 0


def test_line_behind_a_hole():
    s = fill(plate(hole=(40, 20, 7)), gate(0, 20, 1))[0]
    line = np.frombuffer(__import__("base64").b64decode(s["pos"]), "f4").reshape(-1, 3)[s["marks"]["welds"]]
    assert len(line) and line[:, 0].min() > 44 and np.abs(line[:, 1] - 20).max() < 6


def test_too_little_pressure_leaves_it_short():
    out = fill(plate(h=0.8), gate(0, 20, 0.4, 1), most=10)[0]
    s = out["summary"]
    assert not s["done"] and 0.1 < s["share"] < 0.9 and s["pmax"] <= 10.001
    assert any("tam dolmuyor" in q for q in out["notes"])


def test_what_can_not_be_solved_is_said():
    for g, o, text in (([], {}, "Yolluk girişi yok"), ([gate(0, 0, 60)], {}, "parçanın üzerinde değil"), ([gate(0, 20, 1)], {"melt": 120}, "Erime sıcaklığı"), ([gate(0, 20, 1)], {"mat": {**ABS, "k": 0}}, "ısı iletkenliği")):
        with pytest.raises(ValueError, match=text):
            fill(plate(), *g, **o)


@pytest.mark.parametrize("h", [0.5, 2, 15])
def test_thickness_of_wide_and_thick_plates(h):
    import meshing
    st = cad_engine.build_state(plate(h=h))
    model = meshing.Model(st.bodies)
    m = meshing.build(model, {"size": 4})
    t = filling.thickness(m.X, filling.outside(m.tri), model.volume(), model.area())
    assert np.percentile(t, [20, 50, 95]) == pytest.approx(h, rel=0.05)


def test_runner_against_the_law_of_round_pipes():
    r = filling.Runner(100, 6, 1, PLAIN, 230, 229.9)
    assert r.flow(5000) == pytest.approx(128 * 1000 * 100 * 5000 / math.pi / 6 ** 4 / 1e6, rel=0.01)  # Hagen and Poiseuille
    n, K = 0.4, 5000.0
    m = {**PLAIN, "n": n, "tau": (K * 1e9 ** (n - 1)) ** (1 / n), "D1": 1e9}
    k = 1e9 ** n * m["tau"] ** (1 - n)
    assert filling.Runner(100, 6, 1, m, 230, 229).flow(5000) == pytest.approx(2 * k * ((3 * n + 1) / n * 5000 / math.pi / 27) ** n * 100 / 3 / 1e6, rel=0.02)
    assert filling.Runner(100, 6, 2, PLAIN, 230, 229.9).flow(5000) == pytest.approx(r.flow(5000) / 2, rel=0.01)


def test_melt_in_the_runner_cools_at_the_wall_only():
    r = filling.Runner(100, 6, 1, ABS, 240, 60)
    first = r.flow(20000)
    for _ in range(50):
        last = r.flow(20000)
        r.step(0.02)
    assert last > first and r.temp[-1, 0] >= 239 and r.temp[-1, -1] < ABS["Tn"] < r.temp[-1, 10]


def test_cooling_time_of_a_plate():
    """t = s² / (π² a) · ln(4/π · (Tm − Tw)/(Te − Tw)), with the heat transfer of the wall freed"""
    f = strip(ABS, 20000, n=4)
    f.temp[:], f.t, was, filling.WALL = 240.0, 0.0, filling.WALL, 1e6
    f.wall = 60.0
    try:
        t = f.rest(90)
    finally:
        filling.WALL = was
    a = 0.15 / (0.935 * 1697) * 1e3
    assert t[0] == pytest.approx(f.h[0] ** 2 / math.pi ** 2 / a * math.log(4 / math.pi * 180 / 30), rel=0.03)


def test_runner_takes_its_share_of_the_pressure():
    plain, _ = fill(plate(), gate(0, 20, 1))
    with_, _ = fill(plate(), gate(0, 20, 1), rlen=120, rdia=4)
    a, b = plain["summary"], with_["summary"]
    assert a["lost"] is None and 0 < b["lost"] < b["pmax"] and b["pmax"] > a["pmax"] + 0.5 * b["lost"]
    assert b["runner"] == pytest.approx(math.pi * 4 * 120)
    assert a["cool"] == pytest.approx(b["cool"], rel=0.1) and a["cool"] > a["time"]


def test_parts_full_of_detail_are_solved_on_the_corners(monkeypatch):
    fine, _ = fill(plate(), gate(0, 20, 1))
    monkeypatch.setattr(filling, "LARGE", 10)
    out, _ = fill(plate(), gate(0, 20, 1))
    a, b = fine["summary"], out["summary"]
    assert b["done"] and b["time"] == pytest.approx(a["time"], rel=0.05) and b["pmax"] == pytest.approx(a["pmax"], rel=0.15)
    assert b["cool"] == pytest.approx(a["cool"], rel=0.1)
    there = np.frombuffer(__import__("base64").b64decode(out["fields"]["fill"]), "f4")
    assert len(there) == out["nodes"] and np.isfinite(there).all()  # the nodes between the corners too


def test_small_roundings_do_not_stop_the_mesh():
    import cadquery as cq
    import meshing
    brep = cad_engine._brep_text(cq.Workplane().box(20, 20, 4).edges().fillet(0.5).val())
    model = meshing.Model(cad_engine.build_state([{"id": "b", "type": "imported", "params": {"brep": brep}}]).bodies)
    with pytest.raises(ValueError):
        meshing.build(model, {"size": 3})
    assert 100 < len(meshing.build(model, {"size": 3, "ease": True}).T) < 50000


def test_round_channel_drawn_in_the_part():
    out, _ = fill([sketch("s", {"std": "XY"}, [circle(0, 0, 2.5)]), F("b", "extrude", sketch="s", h=80, op="new")], gate(0, 0, 0, 3), time=80 * math.pi * 2.5 ** 2 / 50000)
    c = out["curve"]
    law = filling.Runner(72, 5, 1, ABS, 240, 60).flow(50000)
    assert np.interp(0.9 * c["x"][-1], c["x"], c["y"]) == pytest.approx(law, rel=0.2)


# Source: Jansen, Van Dijk, Husselman, Polym. Eng. Sci. 38 (1998) 838: solid below Ts (°C), al 1e-5/K, be 1e-5/MPa
SHRINKS = {**ABS, "Ts": 102, "al": 8.4, "be": 9}


def block(**o):
    import meshing
    m = meshing.build(meshing.Model(cad_engine.build_state(plate()).bodies), {"size": 6})
    return m.X, m.T, m.body


def test_even_shrinkage_bends_nothing():
    X, T, body = block()
    u, k = filling.warped(X, T, body, np.full(len(X), -0.005), 0.38)
    assert k == pytest.approx(-0.005, rel=1e-6)
    assert np.abs(u).max() < 1e-5


def test_plate_that_shrinks_more_on_one_side_bends_to_a_cap():
    X, T, body = block()
    bend = 1e-3  # 1/mm: a strain of bend * z makes a plate a cap of that curvature, whatever its stiffness
    u, _ = filling.warped(X, T, body, bend * (X[:, 2] - 1), 0.38)
    c = X - X.mean(0)
    sag = -bend / 2 * (c[:, 0] ** 2 + c[:, 1] ** 2)
    mid = np.abs(c[:, 2]) < 0.1
    M = np.column_stack([np.ones(mid.sum()), c[mid, 0], c[mid, 1]])
    w = u[mid, 2] - M @ np.linalg.lstsq(M, u[mid, 2], rcond=None)[0]
    s = sag[mid] - M @ np.linalg.lstsq(M, sag[mid], rcond=None)[0]
    assert np.ptp(w) == pytest.approx(np.ptp(s), rel=0.03)
    assert np.dot(w, s) > 0


def test_more_holding_pressure_makes_the_part_shrink_less():
    low, high, short = (fill(plate(), gate(0, 20, 1), mat=SHRINKS, **o)[0] for o in ({"hold": 10}, {"hold": 60}, {"hold": 60, "htime": 0.5}))
    a, b, c = (q["summary"] for q in (low, high, short))
    free = 8.4e-3 * (102 - 23)  # %: nothing left of the pressure
    assert free > a["smaller"] > b["smaller"] + 0.1 and free > c["smaller"] > b["smaller"] + 0.1
    assert 0.3 < b["smaller"] and a["smaller"] < 0.9  # amorphous plastics in the measurements: 0.4 to 0.9
    assert b["added"] > a["added"] > 0
    assert b["warp"] > a["warp"]
    assert any("donmadan bitiyor" in q for q in short["notes"]) and not any("donmadan bitiyor" in q for q in high["notes"])


def test_shrinkage_grows_away_from_the_gate():
    out, _ = fill(plate(), gate(0, 20, 1), mat=SHRINKS, hold=60)
    f = {k: np.frombuffer(__import__("base64").b64decode(v), np.float32) for k, v in {"pos": out["pos"], "s": out["fields"]["shrink"]}.items()}
    x = f["pos"].reshape(-1, 3)[:, 0]
    assert f["s"][x < 15].mean() < f["s"][x > 65].mean() - 0.05


def test_shrinkage_does_not_hang_on_the_mesh():
    """The pressure at the gate once hid what was still unsolved elsewhere: 0.31 to 0.55 % for the same plate."""
    st = cad_engine.build_state(plate())
    got = [simulate.solve(st, {"type": "fill", "bodies": {b: {} for b in st.bodies}, "loads": [gate(0, 20, 1)], "mesh": {"size": h}, "opts": {"mat": SHRINKS, "melt": 240, "wall": 60, "most": 120, "hold": 60}})[0]["summary"]["smaller"] for h in (4, 5, 8)]
    assert max(got) < 1.03 * min(got)


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_the_rim_of_a_plate_is_no_channel(seed, monkeypatch):
    """Whatever the rounding: a shift of a ten millionth of a mm made other places of the rim round each time, and the shrinkage uneven."""
    got = {}

    def look(X, *a, **k):
        got["h"], got["kind"] = was(X + np.random.default_rng(seed).normal(0, 1e-7, X.shape) * bool(seed), *a, **k)
        raise InterruptedError
    was = filling.thickness
    monkeypatch.setattr(filling, "thickness", look)
    with pytest.raises(InterruptedError):
        fill(plate(), gate(0, 20, 1), mat=SHRINKS)
    assert (got["kind"] > 0.3).mean() < 0.01  # only the corners
    assert (np.abs(got["h"] - 2) > 0.2).mean() < 0.01


def test_no_shrinkage_without_proven_values():
    out, _ = fill(plate(), gate(0, 20, 1))
    assert "shrink" not in out["summary"] and out["summary"]["kept"][1] > 0
    assert any("denenmiş çekme değerleri yok" in q for q in out["notes"])
