"""Reading the section of a bar from a solid, for its extrusion die."""
import math

import cad_engine
import pytest
from test_parametric import F, circle, rect, sketch


def bar(curves, L, plane="XY"):
    return [sketch("s", {"std": plane}, curves), F("b", "extrude", sketch="s", op="new", h=L)]


def test_the_section_is_the_end_and_not_the_widest_side():
    q = cad_engine.flat_pattern(bar(rect(0, 0, 40, 5), 300, "XZ"), {"bar": 1})
    assert q["L"] == pytest.approx(300)
    X = [v[0] for c in q["curves"] for v in (c["p1"], c["p2"])]
    Y = [v[1] for c in q["curves"] for v in (c["p1"], c["p2"])]
    assert len(q["curves"]) == 4 and max(X) - min(X) == pytest.approx(40) and max(Y) - min(Y) == pytest.approx(5)


def test_a_round_tube_brings_both_its_circles():
    q = cad_engine.flat_pattern(bar([circle(3, 4, 10, "a"), circle(3, 4, 7, "b")], 100), {"bar": 1})
    assert sorted(round(c["r"], 6) for c in q["curves"]) == [7, 10] and q["L"] == pytest.approx(100)


def test_a_bar_that_changes_along_its_length_is_refused():
    f = bar(rect(0, 0, 40, 20), 200) + [sketch("h", {"std": "XY", "d": 0}, circle(20, 10, 6)), F("cut", "extrude", sketch="h", op="cut", h=50, flip=1, target="b")]
    with pytest.raises(ValueError, match="kesiti"):
        cad_engine.flat_pattern(f, {"bar": 1})
    assert math.isclose(cad_engine.flat_pattern(f[:2], {"bar": 1})["L"], 200)
