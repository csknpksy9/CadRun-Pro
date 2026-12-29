"""Reading a drawn part with a flat rim, and the lower punch that takes it in while the rim is trimmed."""
import math

import cad_engine
import cadquery as cq
import molds
import pytest
from test_cups import cup
from test_parametric import F


def part(s):
    return [F("i", "imported", brep=cad_engine._brep_text(s.val()), format="BREP")]


def tray():
    """An oblong tray 100 × 60 inside a rim 140 × 100 of 1.5 mm sheet, with two holes in the rim"""
    outer = cq.Workplane("XY").rect(103, 63).extrude(-20).edges("|Z").fillet(10).union(cq.Workplane("XY").rect(140, 100).extrude(-1.5).edges("|Z").fillet(15))
    return outer.cut(cq.Workplane("XY").rect(100, 60).extrude(-18.5).edges("|Z").fillet(8.5)).cut(cq.Workplane("XY").pushPoints([(60, 0), (-60, 0)]).circle(3).extrude(-1.5))


def test_a_cup_is_laid_with_its_rim_at_zero():
    q = cad_engine.mould_part(cup(60, 25, 1, 5, 100, 6), {"flange": 1})
    assert (q["S"], q["depth"]) == (1, 26)
    assert len(q["wells"]) == 1 and not q["holes"]
    assert max(math.hypot(*p) for p in q["outline"]) == pytest.approx(50, abs=1e-3)
    assert max(math.hypot(*p) for p in q["wells"][0]) == pytest.approx(37, abs=0.6)  # where the rounding below the rim begins
    r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP")])
    b = cad_engine.build_state([F("i", "imported", brep=q["brep"], format="BREP")]).bodies["i"]
    lo, hi = molds.bounds(b)[2::3]
    assert not r["errors"] and (lo, hi) == (pytest.approx(-26, abs=1e-3), pytest.approx(0, abs=1e-3))


def test_a_tray_that_lies_on_its_side_and_its_punch():
    s = cq.Workplane(obj=tray().val().rotate(cq.Vector(0, 0, 0), cq.Vector(1, 1, 0), 90))
    q = cad_engine.mould_part(part(s), {"flange": 1})
    assert (q["S"], q["depth"], len(q["wells"]), len(q["holes"])) == (1.5, 20, 1, 2)
    P = q["outline"]
    w, h = (max(p[i] for p in P) - min(p[i] for p in P) for i in (0, 1))
    assert sorted((w, h)) == [pytest.approx(100, abs=0.01), pytest.approx(140, abs=0.01)] or w * h > 14000  # it may lie turned round
    out = {"t": "prism", "P": P, "z": -31, "h": 40}
    ring = {"t": "prism", "P": [[-300, -300], [300, -300], [300, 300], [-300, 300]], "z": -30, "h": 35, "inner": out}
    p = {"target": "i", "size": [-160, 160, -160, 160, -30, 1], "level": -1.5, "keep": "low", "hide": 1, "cast": {"n": 1, "pitch": 0, "metal": [ring]}}
    r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", **p)])
    assert not r["errors"] and r["bodies"][0]["solid"]
    rim, body = 140 * 100 - (4 - math.pi) * 15**2, 103 * 63 - (4 - math.pi) * 10**2
    assert r["bodies"][0]["volume"] == pytest.approx(rim * 28.5 - body * 18.5, rel=2e-3)


@pytest.mark.parametrize("s, say", [
    (cq.Workplane("XY").box(80, 60, 2), "KESMEKALIBI"),
    (cq.Workplane("XY").circle(30).extrude(40).faces(">Z").shell(-1.5), "flanş"),
    (cq.Workplane("XY").circle(50).extrude(-2).union(cq.Workplane("XY").circle(20).extrude(-20)).union(cq.Workplane("XY").workplane(offset=-20).circle(30).extrude(-5)), "genişliyor"),
])
def test_parts_that_this_die_cannot_trim_are_refused(s, say):
    with pytest.raises(ValueError, match=say):
        cad_engine.mould_part(part(s), {"flange": 1})
