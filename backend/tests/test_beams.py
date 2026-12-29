"""Members as beams, against the formulas of the textbooks and against solid elements."""
import math

import beams
import cad_engine
import numpy as np
import pytest
import simulate
from test_parametric import PI, F, circle, rect, sketch
from test_simulate import E, NU, RHO, STEEL, hold, load

SEC = {"name": "20x40", "curves": rect(-10, -20, 10, 20)}  # 40 high
BOX = {"name": "40x40", "curves": rect(-20, -20, 20, 20)}
DOWN = [0, 0, -1]


def line(i, a, b):
    return {"id": i, "t": "line", "p1": list(a), "p2": list(b)}


def poly(*P):
    return [line(f"e{i}", a, b) for i, (a, b) in enumerate(zip(P, P[1:] + P[:1]))]


def one(sec=SEC, l=1000, **p):
    return [sketch("s", {"std": "XY"}, line("a", (0, 0), (l, 0))), F("m", "member", paths=["s"], sec=sec, **p)]


def run(f, study, mat=STEEL):
    st = cad_engine.build_state(f)
    assert not st.errors, st.errors
    return simulate.solve(st, {"type": "static", "beam": True, "bodies": {b: mat for b in st.bodies}, **study})[0]


FOOT, TIP = {"f": "m/0/start"}, {"f": "m/0/end"}


def test_what_sections_are_worth():
    q = beams.section_of(SEC["curves"])
    assert (q.A, q.I2, q.I3) == pytest.approx((800, 40 * 20 ** 3 / 12, 20 * 40 ** 3 / 12)) or (q.A, q.I3, q.I2) == pytest.approx((800, 40 * 20 ** 3 / 12, 20 * 40 ** 3 / 12))
    assert q.J == pytest.approx(0.2287 * 40 * 20 ** 3, rel=2e-3)
    assert q.A2 == pytest.approx(5 / 6 * 800, rel=1e-3) and q.A3 == pytest.approx(5 / 6 * 800, rel=1e-3)
    assert np.linalg.norm(q.tau[0], axis=1).max() == pytest.approx(1 / (0.246 * 40 * 20 ** 2), rel=0.04)
    tube = beams.section_of([circle(0, 0, 30, "o"), circle(0, 0, 25, "i")])
    assert tube.J == pytest.approx(PI / 2 * (30 ** 4 - 25 ** 4), rel=1e-4) and tube.I2 == pytest.approx(tube.J / 2, rel=1e-4)


def test_the_shear_centre_of_a_channel():
    b, h, t = 60, 100, 2
    q = beams.section_of(poly((0, 0), (b, 0), (b, t), (t, t), (t, h - t), (b, h - t), (b, h), (0, h)))
    bm, hm = b - t / 2, h - t
    inertia = t * hm ** 3 / 12 + 2 * bm * t * (hm / 2) ** 2
    at = q.R.T @ q.s + q.c
    assert at == pytest.approx([t / 2 - bm ** 2 * hm ** 2 * t / 4 / inertia, h / 2], abs=0.1)


def test_a_cantilever():
    s = run(one(), {"fixtures": [hold(FOOT)], "loads": [load("force", TIP, v=1000, how="dir", dir=DOWN)]})["summary"]
    inertia, G = 20 * 40 ** 3 / 12, E / 2 / (1 + NU)
    assert s["disp"] == pytest.approx(1000 * 1e9 / 3 / E / inertia + 1e6 / (5 / 6 * 800 * G), rel=1e-3)
    assert s["vm"] == pytest.approx(1e6 * 20 / inertia, rel=1e-6) and s["vm_at"][0] == pytest.approx(0, abs=1e-6)
    assert s["reactions"][0]["f"] == pytest.approx([0, 0, 1000]) and s["reactions"][0]["m"] == pytest.approx([0, -1e6, 0])
    m = s["members"][0]
    assert (m["n"], m["v"], m["m"], m["t"]) == pytest.approx((0, 1000, 1000, 0), abs=1e-6)
    assert s["fos"] == pytest.approx(250 / s["vm"])


def test_own_weight_heat_and_pressure():
    q = RHO * 1e-9 * 800 * 9806.65
    s = run(one(), {"fixtures": [hold(FOOT)], "loads": [load("gravity", v=9.80665, dir=DOWN)]})["summary"]
    assert s["members"][0]["m"] == pytest.approx(q * 1e6 / 2 / 1000) and s["load"] == pytest.approx([0, 0, -q * 1000], abs=1e-3)
    s = run(one(), {"fixtures": [hold(FOOT, TIP)], "loads": [load("temp", v=120)]})["summary"]
    assert s["members"][0]["n"] == pytest.approx(-E * 800 * 12e-6 * 100)
    top = next(f"m/0/s/l{k}" for k in range(4) if run_pushes_down(f"m/0/s/l{k}"))
    s = run(one(), {"fixtures": [hold(FOOT, kind="pin"), hold(TIP, kind="disp", y=0, z=0), hold(FOOT, kind="hinge", axis={"axis": "Y"})], "loads": [load("pressure", {"f": top}, v=0.1)]})["summary"]
    assert s["members"][0]["m"] == pytest.approx(0.1 * 20 * 1e6 / 8 / 1000, rel=0.01)


def run_pushes_down(face):
    s = run(one(), {"fixtures": [hold(FOOT)], "loads": [load("pressure", {"f": face}, v=0.1)]})["summary"]
    return s["load"][2] < -100


def test_a_frame_with_welded_corners():
    H, W, P = 1000, 2000, 1000
    f = [sketch("s", {"std": "XZ"}, line("a", (0, 0), (0, H)), line("b", (0, H), (W, H)), line("c", (W, H), (W, 0))), F("m", "member", paths=["s"], sec=BOX)]
    k = H / W
    for corner in ("miter", "butt1"):
        f[1]["params"]["corner"] = corner
        s = run(f, {"fixtures": [hold(FOOT, {"f": "m/2/end"})], "loads": [load("force", {"f": "m/1/s/l0"}, v=P, how="dir", dir=[1, 0, 0])]})["summary"]
        assert s["joints"] == 2
        assert [m["m"] for m in s["members"]] == pytest.approx([P * H / 2 * (3 * k + 1) / (6 * k + 1) / 1000, P * H / 2 * 3 * k / (6 * k + 1) / 1000, P * H / 2 * (3 * k + 1) / (6 * k + 1) / 1000], rel=2e-3)


def test_vibration_and_buckling():
    weak, strong = 40 * 20 ** 3 / 12, 20 * 40 ** 3 / 12
    hz = lambda k, i: k * k / 2 / PI * math.sqrt(E * i / (RHO * 1e-9 * 800)) / 1e6
    o = run(one(), {"type": "modal", "fixtures": [hold(FOOT)], "opts": {"modes": 3}})
    assert o["summary"]["hz"] == pytest.approx([hz(1.8751, weak), hz(1.8751, strong), hz(4.6941, weak)], rel=5e-3)
    o = run(one(), {"type": "modal", "opts": {"modes": 1}})
    assert o["summary"]["hz"] == pytest.approx([hz(4.73004, weak)], rel=5e-3) and "6 serbest hareket" in " ".join(o["notes"])
    o = run(one(), {"type": "buckling", "fixtures": [hold(FOOT)], "loads": [load("force", TIP, v=1000)]})
    assert o["summary"]["factors"][:2] == pytest.approx([PI ** 2 * E * weak / 4e6 / 1000, PI ** 2 * E * strong / 4e6 / 1000], rel=2e-3)


def test_an_angle_and_its_copies_against_solid_elements():
    angle = {"name": "L", "curves": poly((0, 0), (60, 0), (60, 6), (6, 6), (6, 80), (0, 80))}
    f = [sketch("s", {"std": "XY"}, line("a", (100, 0), (1100, 300))), F("m", "member", paths=["s"], sec=angle, angle=20), F("k", "mirror", target="m", merge=0, about={"std": "YZ"})]
    st, got = cad_engine.build_state(f), []
    for b in st.bodies:
        names = [n for _, q in st.bodies[b].faces() for n in q]
        a, z = (next(n for n in names if n.endswith(e)) for e in ("start", "end"))
        study = {"type": "static", "bodies": {b: STEEL}, "mesh": {"level": "coarse"}, "fixtures": [hold({"f": a})], "loads": [load("force", {"f": z}, v=100, how="dir", dir=DOWN)]}
        got.append(simulate.solve(st, {**study, "beam": True})[0]["summary"]["disp"])
    assert got[0] == pytest.approx(got[1], rel=1e-6)
    study["bodies"], study["fixtures"], study["loads"][0]["refs"] = {"m": STEEL}, [hold(FOOT)], [TIP]
    assert simulate.solve(st, study)[0]["summary"]["disp"] == pytest.approx(got[0], rel=0.01)


def test_a_bent_member_and_a_foot_plate():
    R, inertia = 500, 20 ** 4 / 12
    arc = [sketch("s", {"std": "XZ"}, {"id": "a", "t": "arc", "c": [0, 0], "r": R, "a0": 0, "a1": PI / 2}), F("m", "member", paths=["s"], sec={"name": "20", "curves": rect(-10, -10, 10, 10)})]
    s = run(arc, {"fixtures": [hold(FOOT)], "loads": [load("force", TIP, v=100, how="dir", dir=DOWN)]})["summary"]
    assert s["members"][0]["m"] == pytest.approx(100 * R / 1000, rel=1e-6)
    assert s["disp"] == pytest.approx(100 * R ** 3 / E / inertia * math.hypot(PI / 4, 0.5), rel=0.02)
    post = [sketch("s", {"std": "XZ"}, line("a", (0, 0), (0, 1000))), F("m", "member", paths=["s"], sec=BOX), F("p", "baseplate", refs=[FOOT], t=10, w=100, h=100, d=10, ex=15, ey=15)]
    o = run(post, {"fixtures": [hold({"f": "p/0/end"})], "loads": [load("force", TIP, v=100, how="dir", dir=[1, 0, 0])]})
    assert o["summary"]["disp"] == pytest.approx(100 * 1e9 / 3 / E / (40 ** 4 / 12), rel=5e-3)
    assert any("rijit" in n for n in o["notes"])


def test_what_can_not_be_a_beam():
    block = [sketch("s", {"std": "XY"}, rect(0, 0, 10, 10)), F("b", "extrude", sketch="s", h=100, op="new")]
    with pytest.raises(ValueError, match="profil yok"):
        run(block, {})
    with pytest.raises(ValueError, match="hiçbir yerden tutulmuyor"):
        run(one(), {"loads": [load("force", TIP, v=1)]})
    with pytest.raises(ValueError, match="kayabiliyor"):
        run(one(), {"fixtures": [hold(FOOT, kind="hinge", axis={"axis": "X"}, slide=1)], "loads": [load("force", TIP, v=1)]})
    with pytest.raises(ValueError, match="statik"):
        run(one(), {"type": "fatigue"})


def test_the_mesher_outlives_the_thread_that_used_it():
    """Every analysis has a thread of its own. On macOS the second one brought the program down inside gmsh."""
    import threading
    import cadquery as cq
    import beams
    import meshing
    on, got = set(), []

    @meshing.meshes
    def look():
        on.add(threading.get_ident())

    for size in (10, 20):
        t = threading.Thread(target=lambda: (look(), got.append(len(beams._mesh(cq.Face.makePlane(size, size))[1]))))
        t.start()
        t.join()
    assert len(got) == 2 and min(got) > 0 and len(on) == 1
    with pytest.raises(ZeroDivisionError):
        meshing.meshes(lambda: 1 / 0)()
