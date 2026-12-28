"""Published benchmark problems that commercial analysis programs are checked with too.

Targets: NAFEMS, The Standard NAFEMS Benchmarks (TNSB), Rev. 3, October 1990, tests LE1, LE10 and FV2. The definitions were read from
the public pages of other programs: https://www.seamplex.com/fino/cases/012-nafems-le10 (shape, supports and load of LE10; LE1 has the
same outline), https://cofea.readthedocs.io/en/latest/benchmarks/004-eliptic-membrane/model.html (LE1) and the Abaqus Benchmarks
Guide (FV2; the length and the section of the arms, 5 m and 125 mm square, follow from its frequencies)."""
import math

import cad_engine
import numpy as np
import pytest
import simulate
from kernel import face_normal
from test_beams import line
from test_parametric import PI, F, rect, sketch
from test_simulate import hold, load, values

STEEL = {"E": 210000, "nu": 0.3, "rho": 7.8}


def quarter(sid, plane, h, bid):
    """The first quarter between the ellipses 2 x 1 m and 3.25 x 2.75 m. Its faces are bid/s/in, out, x and y."""
    ellipse = lambda i, a, b: {"id": i, "t": "ellipse", "c": [0, 0], "rx": a, "ry": b, "rot": 0, "t0": 0, "t1": PI / 2}
    return [sketch(sid, plane, ellipse("in", 2000, 1000), line("y", (0, 1000), (0, 2750)), ellipse("out", 3250, 2750), line("x", (3250, 0), (2000, 0))), F(bid, "extrude", sketch=sid, h=h, op="new")]


def solve(f, study, mat=STEEL):
    st = cad_engine.build_state(f)
    assert not st.errors, st.errors
    return simulate.solve(st, {"type": "static", "mesh": {"level": "medium"}, "bodies": {b: mat for b in st.bodies}, **study})[0]


def value(o, p, field):
    pos = values({"fields": {"p": o["pos"]}}, "p").reshape(-1, 3)
    return float(values(o, field)[np.argmin(np.linalg.norm(pos - p, axis=1))])


def test_le1_elliptic_membrane():
    f = quarter("s", {"std": "XY"}, 100, "b")
    o = solve(f, {"fixtures": [hold({"f": "b/s/y"}, {"f": "b/s/x"}, {"f": "b/start"}, kind="slider")], "loads": [load("pressure", {"f": "b/s/out"}, v=-10)]})
    assert value(o, [2000, 0, 50], "sy") == pytest.approx(92.7, rel=0.015)


def test_le10_thick_plate():
    f = quarter("s", {"std": "XY"}, 300, "a") + quarter("t", {"f": "a/end"}, 300, "b")
    both = lambda k: [{"f": f"{b}/s/{k}"} for b in "ab"]
    o = solve(f, {"fixtures": [hold(*both("x"), *both("y"), kind="slider"), hold(*both("out"), kind="disp", x=0, y=0), hold({"e": ["a/s/out", "a/end"]}, kind="disp", z=0)], "loads": [load("pressure", {"f": "b/end"}, v=1)]})
    assert value(o, [2000, 0, 600], "sy") == pytest.approx(-5.38, rel=0.02)


def test_fv2_pin_ended_double_cross():
    arms = [line(f"a{i}", (0, 0), (5000 * math.cos(i * PI / 4), 5000 * math.sin(i * PI / 4))) for i in range(8)]
    f = [sketch("s", {"std": "XY"}, *arms), F("m", "member", paths=["s"], sec={"name": "125", "curves": rect(-62.5, -62.5, 62.5, 62.5)})]
    st, ends, flat = cad_engine.build_state(f), [], []
    for b in st.bodies.values():
        named = [(q, n[0]) for q, n in b.faces()]
        ends.append({"f": next(n for _, n in named if n.endswith(("/start", "/end")))})
        flat.append({"f": next(n for q, n in named if "/s/" in n and abs(face_normal(q)[0].z) > 0.99)})
    o = solve(f, {"type": "modal", "beam": True, "opts": {"modes": 16}, "fixtures": [hold(*ends, kind="pin"), hold(*flat, kind="slider")]}, {"E": 200000, "nu": 0.3, "rho": 8.0})  # the sliders keep it in its plane
    assert o["summary"]["hz"] == pytest.approx([11.336] + [17.709] * 7 + [45.345] + [57.390] * 7, rel=0.015)
