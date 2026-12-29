"""What is read from a thin tray for its vacuum forming tool, and the tool that is cut under it."""
import cad_engine
import cadquery as cq
import evaluate
import numpy as np
import pytest
from test_parametric import F


def tray(rim):
    body = cq.Workplane("XY").rect(80, 60).extrude(-20, taper=8)
    if rim:
        body = body.union(cq.Workplane("XY").rect(100, 80).extrude(2))
    hole = cq.Workplane("XY").rect(76, 56).extrude(-18, taper=8).union(cq.Workplane("XY").rect(76, 56).extrude(3))
    return cad_engine._brep_text(body.cut(hole).val())


@pytest.fixture(scope="module")
def read():
    return {rim: cad_engine.mould_part([F("i", "imported", brep=tray(rim), format="BREP")], {"form": 1, "dir": "z"}) for rim in (True, False)}


def tool(q, kind, **more):
    p = {"target": "i", "size": [-90, 90, -60, 60, -50, 40], "level": 0, "keep": "low", "hide": 1, "cast": {"n": 1, "pitch": 0}, **({"pose": q[kind]["pose"]} if "pose" in q[kind] else {}), **more}
    r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", **p)])
    assert not r["errors"] and r["bodies"][0]["solid"]
    return r["bodies"][0]["volume"]


@pytest.mark.parametrize("rim", [True, False])
def test_the_sheet_lies_at_zero_for_both_kinds_of_tool(read, rim):
    q = read[rim]
    assert q["side"] == 0 and q["s"] == pytest.approx(2, abs=0.1)
    f, m = q["female"], q["male"]
    assert f["box"][2] == pytest.approx(-20, abs=0.01) and f["box"][5] == pytest.approx(2 if rim else 0, abs=0.01)
    assert m["box"][2] == pytest.approx(0, abs=0.01) and m["box"][5] == pytest.approx(22 if rim else 20, abs=0.01)
    assert f["pockets"][0]["depth"] == pytest.approx(20, abs=0.05) and m["pockets"][0]["depth"] == pytest.approx(18 + (2 if rim else 0), abs=0.05) and "foot" in f["pockets"][0]
    assert f["steep"] < 0.05


def test_vents_lie_at_the_foot_of_the_walls(read):
    f, m = read[True]["female"], read[True]["male"]
    deep = np.array([q for q in f["feet"]])
    assert np.allclose(deep[:, 2], -20, atol=0.01)
    half = 40 - 20 * np.tan(np.radians(8)), 30 - 20 * np.tan(np.radians(8))
    off = np.minimum(half[0] - np.abs(deep[:, 0]), half[1] - np.abs(deep[:, 1]))
    assert off.min() > 0 and off.max() < 2.5
    foot = np.array([q for q in m["feet"]])
    assert np.allclose(foot[:, 2], 0, atol=0.01) and (np.maximum(np.abs(foot[:, 0]) - 38, np.abs(foot[:, 1]) - 28) > 0).all()


def test_the_tool_fills_what_the_part_leaves(read):
    q = read[True]
    a, b = 80 * 60, (80 - 40 * np.tan(np.radians(8))) * (60 - 40 * np.tan(np.radians(8)))
    k = 20 / 3 * (a + b + (a * b) ** 0.5)
    assert tool(q, "female") == pytest.approx(180 * 120 * 50 - k, rel=2e-3)
    assert tool(q, "male") > 180 * 120 * 50 + 0.8 * 18 * 56 * 76 * 0.8
    two = tool(q, "female", size=[-90, 90, -50, 50, -50, 40], cast={"n": 2, "pitch": 100, "end": 15})
    assert two == pytest.approx(180 * 230 * 50 - 2 * k, rel=2e-3)


def test_side_by_side_rays_meet_the_same_triangles_as_single_ones():
    from kernel import Body

    T = evaluate.triangles(Body(cq.Workplane().sphere(30).cut(cq.Workplane().sphere(20)).val().wrapped, fid="p"))
    O = np.random.default_rng(0).uniform(-35, 35, (200, 3))
    for d in ((0, 0, 1), (0.6, 0, -0.8)):
        D = np.tile(np.array(d, float), (200, 1))
        A, B = evaluate.first_hit(O, D, T, 1e-4, True), evaluate._hits(O, D, T, 1e-4, True)
        assert np.allclose(A[0], B[0], rtol=1e-12, atol=0) and np.array_equal(A[1], B[1])
