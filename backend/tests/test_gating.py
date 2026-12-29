"""The inserts of a pressure die casting die: castings side by side with the metal that feeds them."""
import cad_engine
import gating
import pytest
from test_mouldpart import COVER
from test_parametric import F


def bar(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def test_two_castings_hang_on_one_runner_and_both_halves_let_them_go():
    q = cad_engine.mould_part(COVER, {})
    metal = [
        {"t": "cyl", "c": [-70, 35], "r": 15, "z": 0, "h": 20},
        {"t": "prism", "P": bar(-75, 31, -50, 39), "z": 0, "h": -4, "taper": 10},
        {"t": "prism", "P": bar(-54, -4, -46, 74), "z": 0, "h": -4, "taper": 10},
        *({"t": "loft", "A": [[-48, y - 4, 0], [-48, y + 4, 0], [-48, y + 3, -4], [-48, y - 3, -4]], "B": [[-32, y - 8, 0], [-32, y + 8, 0], [-32, y + 7.6, -2], [-32, y - 7.6, -2]]} for y in (0, 70)),
        *({"t": "prism", "P": bar(-36, y - 8, -29.7, y + 8), "z": 0, "h": 1} for y in (0, 70)),
    ]
    size, V = [-100, 50, -35, 105, -30, 40], {}
    for keep in ("up", "low", "part"):
        p = {"target": "i", "size": size, "level": 0, "keep": keep, "hide": 1, "cast": {"n": 2, "pitch": 70, "metal": metal}}
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", **p)])
        assert not r["errors"] and [b["id"] for b in r["bodies"]] == ["m"] and r["bodies"][0]["solid"]
        V[keep] = r["bodies"][0]["volume"]
    assert sum(V.values()) == pytest.approx(150 * 140 * 70, rel=1e-6)  # the metal fills what the halves leave, and all of it hangs together
    assert V["part"] > 2 * q["V"] + 3.14159 * 15**2 * 20


def test_the_spreader_stands_free_in_the_sprue():
    pieces = [{"t": "cone", "c": [5, 0], "r1": 11, "r2": 6, "z": 0, "h": 60}, {"t": "cone", "c": [5, 0], "r1": 8, "r2": 5, "z": 0, "h": 40, "cut": True}]
    V = gating.system(pieces, "f").cq().Volume()
    assert V == pytest.approx(3.14159265 / 3 * (60 * (121 + 66 + 36) - 40 * (64 + 40 + 25)), rel=1e-6)


def test_points_on_an_arc_become_one_arc():
    import math
    P = [(-30, -10), (30, -10), *((30 + 10 * math.sin(t), -10 * math.cos(t)) for t in [k * math.pi / 24 for k in range(1, 24)]), (30, 10), (-30, 10)]
    s = gating.piece({"t": "prism", "P": P, "z": 0, "h": 5, "round": 1})
    assert len(s.Faces()) <= 8  # three sides, one or two arcs, top and bottom
    assert s.Volume() == pytest.approx(5 * (60 * 20 + math.pi * 50), rel=1e-4)
