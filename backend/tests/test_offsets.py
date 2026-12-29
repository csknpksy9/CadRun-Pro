"""An extrusion whose outline is moved in or out, and the sheet part a die is read from."""
import math

import cad_engine
import pytest
from test_parametric import F, one, rect, sketch


def body(curves, h=10, **p):
    return one([sketch("s", {"std": "XY"}, *curves), F("e", "extrude", sketch="s", op="new", h=h, **p)])


def ell():
    P = [(0, 0), (40, 0), (40, 15), (15, 15), (15, 30), (0, 30)]
    return [{"id": f"l{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % 6]} for i in range(6)]


@pytest.mark.parametrize("d", [0.0075, 0.3, -0.3, -0.0617])
def test_corners_stay_sharp_and_sides_keep_their_names(d):
    b = body(ell(), off=d)
    area = (40 + 2 * d) * (15 + 2 * d) + (15 + 2 * d) * 15
    assert b["volume"] == pytest.approx(area * 10, rel=1e-6)
    assert {f["f"] for f in b["faces"]} == {"e/start", "e/end", *(f"e/s/l{i}" for i in range(6))}


def test_holes_shrink_when_the_outline_grows():
    b = body([*rect(0, 0, 40, 30), {"id": "c", "t": "circle", "c": (20, 15), "r": 5}], off=0.5)
    assert b["volume"] == pytest.approx((41 * 31 - math.pi * 4.5 ** 2) * 10, rel=1e-6)


def test_small_roundings_on_both_sides():  # the kernel's own offset brought the program down here
    r, w, h = 1, 14, 8
    x, y, q = w / 2, h / 2, math.pi / 2
    L = [((-x + r, -y), (x - r, -y)), ((x, -y + r), (x, y - r)), ((x - r, y), (-x + r, y)), ((-x, y - r), (-x, -y + r))]
    A = [((x - r, -y + r), -q), ((x - r, y - r), 0), ((-x + r, y - r), q), ((-x + r, -y + r), 2 * q)]
    curves = [{"id": f"l{i}", "t": "line", "p1": a, "p2": b} for i, (a, b) in enumerate(L)] + [{"id": f"a{i}", "t": "arc", "c": c, "r": r, "a0": a, "a1": a + q} for i, (c, a) in enumerate(A)]
    for d in (0.016, -0.016, -0.0075, 1.5, -1, -1.4):  # the roundings vanish at the last two
        R = max(0, r + d)
        assert body(curves, off=d)["volume"] == pytest.approx(((w + 2 * d) * (h + 2 * d) - (4 - math.pi) * R * R) * 10, rel=1e-5)


def test_a_notch_closes_when_the_outline_grows():
    P = [(0, 0), (30, 0), (30, 20), (16, 20), (16, 12), (14, 12), (14, 20), (0, 20)]
    curves = [{"id": f"l{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % 8]} for i in range(8)]
    assert body(curves, off=0.5)["volume"] == pytest.approx((31 * 21 - 1 * 8) * 10, rel=1e-6)


def test_a_rounding_that_no_longer_reaches_its_corner_goes_on_straight():
    # the outline of a punch beside a rounded part: a square corner right after a hollow rounding of 2 mm
    curves = [{"id": f"l{i}", "t": "line", "p1": a, "p2": b} for i, (a, b) in enumerate([((0, 0), (0, 20)), ((-2, 22), (-2, 24)), ((-2, 24), (10, 24)), ((10, 24), (10, 0)), ((10, 0), (0, 0))])]
    curves.append({"id": "a", "t": "arc", "c": (-2, 20), "r": 2, "a0": 0, "a1": math.pi / 2})
    d = 1.2
    r, box, step = 2 - d, (12 + 2 * d) * (24 + 2 * d), 2 * 22  # the step under the head keeps its size, its rounding gets smaller
    assert body(curves, off=d)["volume"] == pytest.approx((box - step + (1 - math.pi / 4) * r * r) * 10, rel=1e-5)


def test_too_much_is_refused():
    r = cad_engine.build([sketch("s", {"std": "XY"}, *rect(0, 0, 10, 6)), F("e", "extrude", sketch="s", op="new", h=5, off=-4)])
    assert "Kenardan pay" in r["errors"][0]["message"]


def test_the_part_of_a_die_is_read_from_its_body():
    f = [sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("p", "smbase", sketch="s", t=2), F("f", "smflange", refs=[{"e": ["p/end", "p/s/l1"], "i": 0, "n": 1}], h=30, angle=90, r=3)]
    q = cad_engine.flat_pattern(f, {"body": "p", "k": 0.44, "sheet": 1})
    assert q["t"] == 2 and len(q["bends"]) == 1 and q["w"] > 125
    with pytest.raises(ValueError, match="sac değil"):
        cad_engine.flat_pattern([sketch("s", {"std": "XY"}, *rect(0, 0, 50, 50)), F("e", "extrude", sketch="s", op="new", h=20), F("c", "extrude", sketch="t", op="cut", h=20)][:2] + [sketch("t", {"std": "XY", "d": 20}, *rect(10, 10, 40, 49)), F("c", "extrude", sketch="t", op="cut", h=15)], {"body": "e", "sheet": 1})


def test_a_band_around_an_outline():  # the V ring of a fine blanking die: a ridge with leaning flanks beside the cut
    ring = body(rect(0, 0, 40, 30), band=[1.5, 2.5])
    assert ring["volume"] == pytest.approx((45 * 35 - 43 * 33) * 10, rel=1e-6)
    # leaning by 44° over a height of 0.5 it ends as a narrow edge
    low = body([{"id": "c", "t": "circle", "c": (0, 0), "r": 30}], band=[1.5, 2.5], h=0.5, taper=44)
    t = 0.5 * math.tan(math.radians(44))
    a, b = math.pi * (32.5 ** 2 - 31.5 ** 2), math.pi * ((32.5 - t) ** 2 - (31.5 + t) ** 2)
    assert b * 0.5 < low["volume"] < a * 0.5
    assert low["volume"] == pytest.approx(math.pi * 64 * 0.5 * (1 - t), rel=1e-3)
