"""Reading a part for its powder pressing die."""
import math

import cad_engine
import cadquery as cq
import pytest
from test_parametric import F, circle, rect, sketch


def solid(shape):
    return [F("a", "imported", brep=cad_engine._brep_text(shape.val()), format="BREP")]


def hub(up=True, bore=6, deep=60):
    """A flange Ø50×8 with a hub Ø30×12 on one side and a bore"""
    q = cq.Workplane("XY").center(5, 3).circle(25).extrude(8).faces("<Z").workplane(origin=(5, 3, 0)).circle(15).extrude(12)
    q = q.cut(cq.Workplane("XY", origin=(5, 3, 8 - deep)).circle(bore).extrude(deep))
    return q if up else q.rotate((0, 0, 0), (1, 0, 0), 180)


def read(f):
    return cad_engine.flat_pattern(f, {"powder": 1})


@pytest.mark.parametrize("up", [True, False])
def test_a_hub_on_a_flange_either_way_up(up):
    q = read(solid(hub(up)))
    assert q["h"] == pytest.approx([8, 12]) and q["hub"] == pytest.approx(math.pi * 225, rel=1e-6)
    assert sorted(round(c["r"], 5) for c in q["curves"]) == [6, 15, 25]


def test_a_plate_with_holes_has_one_level():
    f = [sketch("a", {"std": "XZ"}, rect(0, 0, 40, 20), circle(10, 10, 4), circle(30, 10, 4, "d")), F("A", "extrude", sketch="a", op="new", h=9)]
    q = read(f)
    assert q["h"] == pytest.approx([9, 0]) and q["hub"] == 0 and len(q["curves"]) == 6


def test_what_powder_cannot_leave_is_refused():
    with pytest.raises(ValueError, match="boydan boya"):
        read(solid(hub(deep=8)))  # the bore ends where the hub begins
    for q in (hub().edges(">Z").chamfer(1), hub().cut(cq.Workplane("XZ").circle(2).extrude(100, both=True)), hub(deep=5)):
        with pytest.raises(ValueError):
            read(solid(q))
