"""Flow through a part against pipe laws, known loss coefficients and what must be true of any part."""
import base64
import math

import cad_engine
import cadquery as cq
import numpy as np
import pytest
import simulate

WATER, OIL = {"rho": 998, "mu": 1.002}, {"rho": 870, "mu": 40}


def state(shape):
    return cad_engine.build_state([{"id": "i", "type": "imported", "params": {"brep": cad_engine._brep_text(shape)}}])


def face(st, test):
    for f, names in next(iter(st.bodies.values())).faces():
        f = cq.Face(getattr(f, "wrapped", f))
        if test(f):
            return {"f": sorted(names)[0]}
    raise AssertionError("no such face")


def at(axis, v):
    return lambda f: f.geomType() == "PLANE" and abs(getattr(f.Center(), axis) - v) < 1e-6


def go(st, loads, level="coarse", mat=WATER, **o):
    return simulate.solve(st, {"type": "flow", "bodies": {k: {} for k in st.bodies}, "loads": loads, "mesh": {"level": level}, "opts": {"mat": mat, **o}}, tell=lambda f, t: None)


def way(a, b, **k):
    return [{"name": "Giriş", "kind": "inlet", "refs": [a], "how": "q", "q": 10, **k}, {"name": "Çıkış", "kind": "outlet", "refs": [b], "p": 0}]


def elbow():
    b = cq.Workplane().box(60, 40, 40, centered=False).faces(">X").workplane(origin=(60, 20, 20)).hole(10, 45)
    return b.faces(">Z").workplane(origin=(20, 20, 40)).hole(10, 25).val()


@pytest.fixture(scope="module")
def bent():
    st = state(elbow())
    return st, face(st, at("z", 40)), face(st, at("x", 60))


@pytest.mark.parametrize("tilt,full", [(0, False), (30, False), (0, True)])
def test_oil_in_a_pipe_follows_the_law(tilt, full):
    """A pipe, the same pipe standing askew, and its inside drawn as a body."""
    b = cq.Workplane("YZ").circle(5 if full else 8)
    p = (b if full else b.circle(5)).extrude(150).rotate((0, 0, 0), (0, 1, 0), -tilt).val()
    st = state(p)
    a = face(st, lambda f: f.geomType() == "PLANE" and f.Center().Length < 1e-3)
    b = face(st, lambda f: f.geomType() == "PLANE" and f.Center().Length > 100)
    s = go(st, way(a, b, q=5), "medium", OIL)[0]["summary"]
    v = 5 / 6e4 / (math.pi * 25e-6)
    law = 32 * 0.04 * 0.15 * v / 1e-4 + 1.33 * 0.5 * 870 * v ** 2  # with what the flow needs at the entrance to take its shape
    assert not s["turb"] and s["loss"] == pytest.approx(law, rel=0.12)
    assert s["Re"] == pytest.approx(870 * v * 0.01 / 0.04, rel=0.02) and s["volume"] == pytest.approx(math.pi * 25 * 150, rel=0.03)


def test_water_turns_a_corner(bent):
    st, a, b = bent
    out, keep = go(st, way(a, b))
    s = out["summary"]
    q = s["ports"]
    assert s["turb"] and s["through"] == pytest.approx(10, rel=1e-3) and q[0]["q"] == pytest.approx(-q[1]["q"], rel=0.01)
    assert 0.8 < s["zeta"] < 1.7  # sharp corner about 1.2, a little pipe friction
    assert s["kv"] == pytest.approx(0.6 * math.sqrt(0.998 / (s["loss"] / 1e5)), rel=0.01)
    for k in ("speed2", "vcut", "pcut", "pwall"):
        v = np.frombuffer(base64.b64decode(out["fields"][k]), "<f4")
        assert len(v) == out["nodes"] and np.isfinite(v).any()
    assert len(out["marks"]["gates"]) == len(out["marks"]["outs"]) == 1


def test_pressure_drives_the_flow(bent):
    st, a, b = bent
    want = go(st, way(a, b))[0]["summary"]
    out = want["ports"][1]["total"]  # the water leaves with its speed: that part of the pressure is not loss
    s = go(st, way(a, b, how="p", p=want["loss"] / 1e5 + out))[0]["summary"]
    assert s["loss"] == pytest.approx(want["loss"], rel=0.05) and s["through"] == pytest.approx(10, rel=0.03)


def test_flow_divides_between_two_outlets():
    b = cq.Workplane().box(60, 40, 40, centered=False).faces(">X").workplane(origin=(60, 20, 20)).hole(10)
    st = state(b.faces(">Z").workplane(origin=(30, 20, 40)).hole(10, 25).val())
    L = way(face(st, at("z", 40)), face(st, at("x", 60)))
    with pytest.raises(ValueError, match="Boşluk dışarıya açık"):
        go(st, L)
    s = go(st, [*L, {"name": "Çıkış 2", "kind": "outlet", "refs": [face(st, at("x", 0))], "p": 0}])[0]["summary"]
    assert [q["q"] for q in s["ports"]] == pytest.approx([10, -5, -5], rel=0.06)


def test_what_is_missing_is_said(bent):
    st, a, b = bent
    with pytest.raises(ValueError, match="En az bir giriş ve bir çıkış"):
        go(st, way(a, b)[:1])
    with pytest.raises(ValueError, match="aynı basınç"):
        go(st, way(a, b, how="p", p=0))
    with pytest.raises(ValueError, match="viskozitesi"):
        go(st, way(a, b), mat={"rho": 998, "mu": 0})
    with pytest.raises(ValueError, match="sıfırdan büyük"):
        go(st, way(a, b, q=0))
