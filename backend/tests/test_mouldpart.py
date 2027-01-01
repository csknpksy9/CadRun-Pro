"""The part of an injection mould: how it opens, where its halves meet, and the inserts that are cut from it."""
import cad_engine
import mouldpart
import numpy as np
import pytest
from test_parametric import F, circle, rect, sketch

COVER = [sketch("s", {"std": "XY"}, *rect(-30, -20, 30, 20)), F("b", "extrude", sketch="s", op="new", h=20), sketch("t", {"std": "XY"}, *rect(-28, -18, 28, 18)), F("c", "extrude", sketch="t", op="cut", h=18, flip=1, target="b")]


def test_a_cover_stands_on_its_core():
    q = cad_engine.mould_part(COVER, {})
    assert q["box"] == pytest.approx([-30, -20, 0, 30, 20, 20], abs=1e-3) and q["way"] == "z" and q["side"] == 0
    assert q["V"] == pytest.approx(60 * 40 * 20 - 56 * 36 * 18) and q["proj"] == pytest.approx(2400, rel=0.02)
    assert q["s"] == pytest.approx(2, abs=0.05) and q["cores"] == pytest.approx([18], abs=1e-2)
    assert q["gate"] == {"x": pytest.approx(-30, abs=1e-2), "s": 1} and q["top"][:3] == pytest.approx([0, 0, 20], abs=1e-3)
    assert q["pins"] and all(abs(x) + r < 28.7 and abs(y) + r < 18.7 and z == pytest.approx(18, abs=1e-2) for x, y, z, r in q["pins"])


def test_walls_without_draft_are_measured():
    assert cad_engine.mould_part(COVER, {})["steep"] == pytest.approx(2 * (60 + 40) * 20 + 2 * (56 + 36) * 18, rel=1e-3)
    cone = [sketch("s", {"std": "XY"}, circle(0, 0, 30)), F("b", "extrude", sketch="s", op="new", h=10, taper=1)]
    assert cad_engine.mould_part(cone, {})["steep"] == pytest.approx(0, abs=1)


def test_an_open_tray_is_turned_over_and_a_round_cup_parts_at_its_rim():
    tray = [sketch("s", {"std": "YZ"}, *rect(-50, -30, 50, 30)), F("b", "extrude", sketch="s", op="new", h=12), sketch("t", {"std": "YZ", "d": 2.5}, *rect(-47.5, -27.5, 47.5, 27.5)), F("c", "extrude", sketch="t", op="cut", h=20, flip=1, target="b")]
    q = cad_engine.mould_part(tray, {})
    assert q["way"] == "x" and q["box"][2] == pytest.approx(0, abs=1e-3) and q["cores"] == pytest.approx([9.5], abs=1e-2)
    cup = [sketch("s", {"std": "XY"}, circle(0, 0, 35)), F("b", "extrude", sketch="s", op="new", h=40), sketch("t", {"std": "XY"}, circle(0, 0, 33)), F("c", "extrude", sketch="t", op="cut", h=37.5, flip=1, target="b"), sketch("u", {"std": "XY", "d": 20}, circle(0, 0, 5)), F("d", "extrude", sketch="u", op="add", h=19, target="b")]
    q = cad_engine.mould_part(cup, {})  # the boss inside, half way up, does not draw the parting to its end
    assert q["box"] == pytest.approx([-35, -35, 0, 35, 35, 40], abs=1e-2) and q["side"] == 0


def test_a_hole_in_a_wall_asks_for_a_slide():
    side = COVER + [sketch("w", {"std": "YZ", "d": -40}, circle(0, 10, 3)), F("g", "extrude", sketch="w", op="cut", h=20, flip=1, target="b")]
    q = cad_engine.mould_part(side, {})
    assert q["side"] == 0 and q["slides"] == [{"way": 1, "y0": pytest.approx(-8), "y1": pytest.approx(8), "top": pytest.approx(18), "in": pytest.approx(28), "out": pytest.approx(30)}]
    assert q["gate"]["x"] == pytest.approx(-30, abs=1e-2)  # the slide moves away from the sprue
    assert q["across"] == {"y": pytest.approx(-20, abs=1e-2), "s": 1}  # a die casting is filled past the slides
    assert cad_engine.mould_part(COVER, {"dir": "-z"})["cores"] == []  # the other way up nothing stands on the lower half


def test_inserts_of_a_given_size():
    q = cad_engine.mould_part(COVER, {})
    size = [-50, 50, -40, 40, -26, 47]
    V = {}
    for keep in ("up", "low", "part"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", shrink=1, size=size, level=0, keep=keep, hide=1)])
        assert not r["errors"] and [b["id"] for b in r["bodies"]] == ["m"]
        V[keep] = r["bodies"][0]["volume"]
    assert V["part"] == pytest.approx(q["V"] * 1.01 ** 3, rel=1e-6) and sum(V.values()) == pytest.approx(100 * 80 * 73, rel=1e-6)
    assert V["up"] == pytest.approx(100 * 80 * 47 - 60 * 40 * 20 * 1.01 ** 3, rel=1e-6)
    r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=[-20, 50, -40, 40, -26, 47], level=0, keep="up")])
    assert "sığmıyor" in r["errors"][0]["message"]


HOOK = COVER + [sketch("w", {"std": "XY", "d": 5}, *rect(25, -6, 28.5, 6)), F("g", "extrude", sketch="w", op="add", h=3, target="b")]


def test_a_hook_inside_a_wall_asks_for_a_lifter():
    q = cad_engine.mould_part(HOOK, {"dir": "z"})
    assert q["side"] == 1 and not q["slides"] and q["gate"]["x"] == pytest.approx(-30, abs=1e-2)
    assert q["lifts"] == [{"way": 1, "y0": pytest.approx(-9), "y1": pytest.approx(9), "tip": pytest.approx(25), "root": pytest.approx(28), "low": pytest.approx(8), "top": pytest.approx(18)}]
    size, V, slope = [-50, 50, -40, 40, -26, 47], {}, 0.15
    for keep in ("up", "low", "part", "lift0"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, lifts=[[1, -9, 9, 28, 10, slope, 18, -26]])])
        assert not r["errors"] and len(r["bodies"]) == 1
        V[keep] = r["bodies"][0]["volume"]
    assert sum(V.values()) == pytest.approx(100 * 80 * 73, rel=1e-6)  # nothing is lost and nothing overlaps
    assert 0.9 * 18 * 10 * 44 < V["lift0"] < 18 * 10 * 44  # the bar without the hook and the wall
    r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep="low", lifts=[[1, -9, 9, 28, 2, 0, 18, -26]])])
    assert "yeniden okuyun" in r["errors"][0]["message"]  # too thin for the hook


def test_which_walls_hold_the_hooks():
    hook = lambda k, *q: [sketch(k, {"std": "XY", "d": 5}, *rect(*q)), F(f"{k}x", "extrude", sketch=k, op="add", h=3, target="b")]  # noqa: E731
    both = cad_engine.mould_part(COVER + hook("w", 25, -6, 28.5, 6) + hook("v", -28.5, -6, -25, 6), {"dir": "z"})
    assert sorted(s["way"] for s in both["lifts"]) == [-1, 1]
    turned = cad_engine.mould_part(COVER + hook("w", -6, 16, 6, 18.5), {"dir": "z"})
    assert [s["way"] for s in turned["lifts"]] == [1] and turned["box"][3:5] == pytest.approx([20, 30], abs=1e-2)
    apart = cad_engine.mould_part(COVER + hook("w", 25, -16, 28.5, -13) + hook("v", 25, 13, 28.5, 16), {"dir": "z"})
    assert len(apart["lifts"]) == 2
    assert cad_engine.mould_part(COVER + hook("w", 25, -6, 28.5, 6) + hook("v", -6, 16, 6, 18.5), {"dir": "z"})["lifts"] == []  # two axes
    big = [sketch("s", {"std": "XY"}, *rect(-60, -45, 60, 45)), F("b", "extrude", sketch="s", op="new", h=40), sketch("t", {"std": "XY"}, *rect(-57.5, -42.5, 57.5, 42.5)), F("c", "extrude", sketch="t", op="cut", h=37.5, flip=1, target="b")]
    behind = cad_engine.mould_part(big + hook("w", 54, -8, 58, 8), {"dir": "z"})
    assert len(behind["lifts"]) == 1 and not behind["slides"]  # no slide can reach it through the thin wall
    rib = cad_engine.mould_part(COVER + hook("w", 25, -6, 28.5, 6) + [sketch("r", {"std": "XY", "d": 1}, *rect(23.4, -18.5, 24.6, 18.5)), F("rx", "extrude", sketch="r", op="add", h=17.5, target="b")], {"dir": "z"})
    assert rib["side"] and rib["lifts"] == []  # the lifter has no room to move


def test_which_way_slides_go():
    hole = lambda k, std, flip: [sketch(k, {"std": std}, circle(0, 10, 3)), F(f"{k}x", "extrude", sketch=k, op="cut", h=40, flip=flip, target="b")]  # noqa: E731
    both = cad_engine.mould_part(COVER + hole("w", "YZ", 0) + hole("v", "YZ", 1), {"dir": "z"})
    assert [s["way"] for s in both["slides"]] == [1, -1] and both["side"] == 0
    turned = cad_engine.mould_part(COVER + hole("w", "XZ", 0), {"dir": "z"})  # along Y: the part is turned by a quarter
    assert turned["box"][3:5] == pytest.approx([20, 30], abs=1e-2) and [s["way"] for s in turned["slides"]] == [1]
    assert cad_engine.mould_part(COVER + hole("w", "YZ", 0) + hole("v", "XZ", 0), {"dir": "z"})["side"] == 2  # two axes


def test_the_nose_of_a_slide_fills_what_the_cavity_gives_up():
    cup = [sketch("s", {"std": "XY"}, circle(0, 0, 30)), F("b", "extrude", sketch="s", op="new", h=40), sketch("t", {"std": "XY"}, circle(0, 0, 28)), F("c", "extrude", sketch="t", op="cut", h=38, flip=1, target="b"), sketch("u", {"std": "YZ"}, circle(0, 20, 5)), F("d", "extrude", sketch="u", op="cut", h=60, target="b")]
    q = cad_engine.mould_part(cup, {"dir": "z"})  # the seam of the round wall runs through the hole
    assert q["side"] == 0 and len(q["slides"]) == 1 and q["cores"] == pytest.approx([38], abs=1e-2)
    s, size, V = q["slides"][0], [-50, 50, -50, 50, -26, 67], {}
    for keep in ("up", "low", "part", "slide0"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, slides=[[s["way"], s["y0"], s["y1"], s["top"]]])])
        assert not r["errors"] and len(r["bodies"]) == 1
        V[keep] = r["bodies"][0]["volume"]
    assert sum(V.values()) == pytest.approx(100 * 100 * 93, rel=1e-5) and V["slide0"] > 20 * 20 * 24


def test_a_part_thinner_than_the_grid_still_has_an_area():
    for t in (0.8, 0.3):  # a strip on its edge: 120 long
        q = cad_engine.mould_part([sketch("s", {"std": "XY"}, *rect(-60, -t / 2, 60, t / 2)), F("b", "extrude", sketch="s", op="new", h=20)], {"dir": "z"})
        assert q["proj"] == pytest.approx(120 * t, rel=0.02)


def test_an_outline_is_put_together_whatever_the_order_of_its_pieces():
    P = [[(0, 0), (4, 0)], [(0, 3), (0, 0)], [(4, 3), (4, 0)], [(4, 3), (2, 4), (0, 3)]]
    assert mouldpart.chained(P) == [(0, 0), (4, 0), (4, 3), (2, 4), (0, 3), (0, 0)]


def test_a_skin_without_area_has_no_wall(monkeypatch):
    monkeypatch.setattr(mouldpart.evaluate, "triangles", lambda body: np.zeros((3, 3, 3)))
    assert mouldpart.wall(None) is None


def test_a_stripper_surrounds_the_core():
    q = cad_engine.mould_part(COVER, {})
    assert q["rim"] == {"len": pytest.approx(2 * (56 + 36), abs=1e-2), "n": 1, "apart": None}
    size, V = [-50, 50, -40, 40, -60, 45], {}
    for keep in ("up", "low", "part", "strip"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, strip=26)])
        assert not r["errors"] and len(r["bodies"]) == 1
        V[keep] = r["bodies"][0]["volume"]
    assert sum(V.values()) == pytest.approx(100 * 80 * 105, rel=1e-6)
    assert V["strip"] < 26 * (100 * 80 - 56.4 * 36.4)  # the hole widens downwards


def test_a_casting_with_a_slide_and_its_metal_fill_the_block():
    side = COVER + [sketch("w", {"std": "YZ", "d": -40}, circle(0, 10, 3)), F("g", "extrude", sketch="w", op="cut", h=20, flip=1, target="b")]
    q = cad_engine.mould_part(side, {})
    s, size, V = q["slides"][0], [-50, 50, -80, 50, -26, 47], {}
    metal = [{"t": "prism", "P": [[-5, -60], [5, -60], [5, -19.9], [-5, -19.9]], "z": 0, "h": -4, "taper": 10}]
    for keep in ("up", "low", "part", "slide0"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, cast={"n": 1, "pitch": 0, "metal": metal}, slides=[[s["way"], s["y0"], s["y1"], s["top"]]])])
        assert not r["errors"] and len(r["bodies"]) == 1
        V[keep] = r["bodies"][0]["volume"]
    assert sum(V.values()) == pytest.approx(100 * 130 * 73, rel=1e-5) and V["part"] > q["V"] + 1000 and V["slide0"] > 16 * 18 * 20


def test_a_basket_full_of_side_holes_gets_two_slides():
    t = 0.1051  # 6 degrees
    wall = lambda z, e: rect(-30 - e - t * z, -20 - e - t * z, 30 + e + t * z, 20 + e + t * z)  # noqa: E731
    P = [sketch("s", {"std": "XY"}, *wall(0, 0)), F("b", "extrude", sketch="s", op="new", h=24, taper=-6), sketch("t", {"std": "XY", "d": 2}, *wall(2, -2)), F("c", "extrude", sketch="t", op="cut", h=30, flip=1, taper=-6, target="b")]
    P += [sketch("h", {"std": "XZ", "d": -50}, *[circle(8 * i - 20, 6 * j + 7, 2, f"c{i}{j}") for i in range(6) for j in range(2)]), F("g", "extrude", sketch="h", op="cut", h=100, flip=1, target="b")]
    q = cad_engine.mould_part(P, {})
    assert q["side"] == 0 and [s["way"] for s in q["slides"]] == [1, -1]


def test_a_long_part_lies_along_the_mould_and_is_filled_from_its_near_side():
    bow = [sketch("s", {"std": "XY"}, *rect(-60, -10, 60, 10)), F("b", "extrude", sketch="s", op="new", h=4), sketch("t", {"std": "XY"}, *rect(-50, -11, 50, 4)), F("c", "extrude", sketch="t", op="cut", h=4, flip=1, target="b")]
    q = cad_engine.mould_part(bow, {})
    assert q["box"][:2] == pytest.approx([-10, -60], abs=1e-2) and q["gate"]["x"] == pytest.approx(-10, abs=1e-2)


def test_holes_on_two_axes_get_slides_along_both():
    # a bigger cover: a hole in the wall at +X and one in the wall at +Y
    big = [sketch("s", {"std": "XY"}, *rect(-60, -50, 60, 50)), F("b", "extrude", sketch="s", op="new", h=30), sketch("t", {"std": "XY"}, *rect(-58, -48, 58, 48)), F("c", "extrude", sketch="t", op="cut", h=28, flip=1, target="b")]
    holed = big + [sketch("w", {"std": "YZ", "d": -70}, circle(0, 15, 4)), F("g", "extrude", sketch="w", op="cut", h=20, flip=1, target="b"), sketch("v", {"std": "XZ", "d": -70}, circle(20, 15, 4)), F("h", "extrude", sketch="v", op="cut", h=40, flip=1, target="b")]
    assert cad_engine.mould_part(holed, {})["side"] == 2  # the other kinds of dies cannot do it
    q = cad_engine.mould_part(holed, {"cross": 1})
    assert q["side"] == 0 and sorted(s.get("ax", 0) for s in q["slides"]) == [0, 1]
    size, V = [-90, 90, -80, 80, -26, 57], {}
    cuts = [[s["way"], s["y0"], s["y1"], s["top"], s.get("ax", 0)] for s in q["slides"]]
    for keep in ("up", "low", "part", "slide0", "slide1"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, slides=cuts)])
        assert not r["errors"] and len(r["bodies"]) == 1
        V[keep] = r["bodies"][0]["volume"]
        if keep.startswith("slide"):  # both are given as if they moved along X
            X = np.reshape(r["bodies"][0]["positions"], (-1, 3)) if "positions" in r["bodies"][0] else None
            way = q["slides"][int(keep[5:])]["way"]
            if X is not None:
                assert (X[:, 0] * way).max() == pytest.approx((90, 80)[q["slides"][int(keep[5:])].get("ax", 0)], abs=1e-3)
    assert sum(V.values()) == pytest.approx(180 * 160 * 83, rel=1e-6)
