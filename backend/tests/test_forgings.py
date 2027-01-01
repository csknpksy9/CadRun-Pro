"""What is read from a forging, and the blocks that are cut round it with its flash."""
import math

import cad_engine
import cadquery as cq
import pytest
from test_parametric import F, circle, sketch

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


def test_the_walls_at_the_rim_are_measured_for_the_trimming_punch():
    b = cad_engine._brep_text(tapered(BAR, 8).val())
    q = cad_engine.mould_part([F("i", "imported", brep=b, format="BREP")], {"forge": 1, "dir": "z"})
    assert q["skirt"] == pytest.approx(8 * 0.12278, abs=0.02)  # 8·tan 7°


def test_a_trimming_punch_keeps_the_shape_of_the_part_inside_its_outline():
    b = cad_engine._brep_text(tapered(BAR, 8).val())
    ring = {"t": "prism", "P": [[-200, -200], [200, -200], [200, 200], [-200, 200]], "z": -20, "h": 50, "inner": {"t": "prism", "P": [[-48, -13], [48, -13], [48, 13], [-48, 13]], "z": -21, "h": 52}}
    p = {"target": "i", "size": [-60, 60, -25, 25, -20, 45], "level": 0, "keep": "up", "hide": 1, "cast": {"n": 1, "pitch": 0, "metal": [ring]}}
    r = cad_engine.build([F("i", "imported", brep=b, format="BREP"), F("m", "mold", **p)])
    assert not r["errors"] and r["bodies"][0]["solid"]
    assert r["bodies"][0]["volume"] == pytest.approx(120 * 50 * 15 + 96 * 26 * 22, rel=1e-3)


def test_a_straight_side_between_small_corners_stays_straight():
    import gating
    corner = lambda x, y, a0: [(x + math.cos(a0 + k * math.pi / 24), y + math.sin(a0 + k * math.pi / 24)) for k in range(1, 12, 2)]
    P = corner(40, 10, 0) + corner(-40, 10, math.pi / 2) + corner(-40, -10, math.pi) + corner(40, -10, 1.5 * math.pi)
    e = gating.rounded(P, 0).Edges()
    assert max(q.Length() for q in e if q.geomType() == "CIRCLE") < 2
    assert sum(q.geomType() == "LINE" and q.Length() > 15 for q in e) == 4


def test_the_lower_walls_of_a_hole_are_measured_for_the_piercing_die():
    ring = lambda r, t: cq.Workplane("XY").circle(r).extrude(9, taper=t).union(cq.Workplane("XY").circle(r).extrude(-9, taper=t))  # noqa: E731
    b = cad_engine._brep_text(ring(45, T).cut(ring(16, -T)).val())
    q = cad_engine.mould_part([F("i", "imported", brep=b, format="BREP")], {"forge": 1, "dir": "z"})
    assert len(q["outline"]) == 2
    assert q["under"] == [pytest.approx(9 * 0.12278, abs=0.03)]
    # the plate under the ring: its shape as far as the rim, and an opening under the hole
    size, cut = [-70, 70, -70, 70, -45, 10], {"t": "cyl", "c": [0, 0], "r": 18, "z": -46, "h": 80}
    p = {"target": "i", "size": size, "level": 5, "keep": "low", "hide": 1, "cast": {"n": 1, "pitch": 0, "metal": [cut]}}
    r = cad_engine.build([F("i", "imported", brep=b, format="BREP"), F("m", "mold", **p)])
    assert not r["errors"] and r["bodies"][0]["solid"]
    cone = math.pi * 9 / 3 * (45**2 + 45 * 43.895 + 43.895**2)
    full = 140 * 140 * 50 - cone - math.pi * 45**2 * 5 - math.pi * 18**2 * 36
    assert r["bodies"][0]["volume"] == pytest.approx(full, rel=1e-3)


def test_the_blocker_die_has_a_narrower_higher_and_rounder_impression():
    b = cad_engine._brep_text(tapered(BAR, 8).val())
    size, k = [-90, 90, -60, 60, -40, 40], [0.98, 0.95, 1.1]

    def die(keep, early):
        p = {"target": "i", "size": size, "level": 0, "keep": keep, "hide": 1, "shrink": 1, "cast": {"n": 1, "pitch": 0, "metal": [{"t": "cyl", "c": [70, 40], "r": 5, "z": -3, "h": 6}]}, **({"early": early} if early else {})}
        hole = [sketch("s", {"std": "XY", "d": -40}, circle(-80, -50, 5)), F("h", "extrude", sketch="s", target="m", op="cut", h=20, flip=1)]
        r = cad_engine.build([F("i", "imported", brep=b, format="BREP"), F("m", "mold", **p), *(hole if keep == "low" else [])])
        assert not r["errors"] and r["bodies"][0]["solid"]
        return r["bodies"][0]
    plain, part = die("part", None), die("part", {"k": k, "r": 2, "c": [0, 0]})
    pin = math.pi * 25 * 6
    assert part["volume"] - pin == pytest.approx((plain["volume"] - pin) * 0.98 * 0.95 * 1.1, rel=0.02)
    low = die("low", {"k": k, "r": 2, "c": [0, 0]})  # the hole behind meets the scaled block without harm
    assert low["volume"] == pytest.approx(180 * 120 * 40 - (part["volume"] - pin) / 2 - pin / 2 - math.pi * 25 * 20, rel=0.002)


def test_the_die_of_a_turned_bar_meets_along_its_axis():
    bar = cq.Workplane("XY").polyline([(-40, 0), (-40, 8), (-10, 14), (10, 9), (40, 9), (40, 0)]).close().revolve(360, (0, 0, 0), (1, 0, 0))
    p = {"target": "i", "size": [-70, 70, -40, 40, -35, 35], "level": 0, "keep": "up", "hide": 1, "early": {"split": 1}}
    r = cad_engine.build([F("i", "imported", brep=cad_engine._brep_text(bar.val()), format="BREP"), F("m", "mold", **p)])
    assert not r["errors"] and r["bodies"][0]["volume"] == pytest.approx(140 * 80 * 35 - bar.val().Volume() / 2, rel=1e-4)
