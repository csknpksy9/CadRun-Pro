"""What is read from a forging, and the blocks that are cut round it with its flash."""
import cad_engine
import cadquery as cq
import pytest
from test_parametric import F

T = 7


def tapered(points, h):
    sk = cq.Workplane("XY").polyline(points).close()
    return sk.extrude(h, taper=T).union(cq.Workplane("XY").polyline(points).close().extrude(-h, taper=T))


BAR = [(-50, -15), (50, -15), (50, 15), (-50, 15)]


def test_a_drafted_bar_is_read_and_its_blocks_leave_room_for_the_flash():
    b = cad_engine._brep_text(tapered(BAR, 8).val())
    q = cad_engine.mould_part([F("i", "imported", brep=b, format="BREP")], {"forge": 1, "dir": "z"})
    assert q["side"] == 0 and q["steep"] == 0 and q["spread"]["way"] == "x"
    assert q["box"][2] == pytest.approx(-8, abs=0.01)
    A, step = q["spread"]["A"], q["spread"]["step"]
    assert sum(A) * step == pytest.approx(q["V"], rel=0.03)
    slab = {"t": "prism", "P": [[-200, -200], [200, -200], [200, 200], [-200, 200]], "z": -1, "h": 2}
    land = {"t": "prism", "P": [[-56, -21], [56, -21], [56, 21], [-56, 21]], "z": -3, "h": 6}
    gutter = {"t": "prism", "P": [[-70, -35], [70, -35], [70, 35], [-70, 35]], "z": -2, "h": 4, "inner": land}
    size, V = [-90, 90, -60, 60, -40, 40], {}
    for keep, metal in (("up", [slab, gutter]), ("low", [slab, gutter]), ("part", [{**slab, "P": land["P"]}])):
        p = {"target": "i", "size": size, "level": 0, "keep": keep, "hide": 1, "cast": {"n": 1, "pitch": 0, "metal": metal}}
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", **p)])
        assert not r["errors"] and r["bodies"][0]["solid"]
        V[keep] = r["bodies"][0]["volume"]
    assert V["up"] == pytest.approx(V["low"], rel=1e-6)
    block, ring = 180 * 120, 140 * 70 - 112 * 42
    hollow = q["V"] / 2 - 97.5 * 1  # about: the impression above the flash
    assert V["up"] == pytest.approx(block * 39 - ring - hollow, rel=0.005)
    assert V["part"] > q["V"] + 1.5 * (112 * 42 - 100 * 30)


def test_upright_walls_are_noticed():
    b = cad_engine._brep_text(cq.Workplane("XY").box(60, 40, 20).val())
    q = cad_engine.mould_part([F("i", "imported", brep=b, format="BREP")], {"forge": 1, "dir": "z"})
    assert q["steep"] == pytest.approx(4000 / 8800, abs=0.01)
