"""Extrusion blow moulds: reading a bottle and cutting the blocks of its mould."""
import cad_engine
import cadquery as cq
import pytest


def feature(shape, k="b"):
    return [{"id": k, "type": "imported", "name": k, "params": {"brep": cad_engine._brep_text(shape), "format": "BREP"}}]


def bottle(a=60, b=40, h=100, r=12, neck=24, s=1.5, open_=True):
    """A flat bottle standing on XY with its mouth up"""
    z = h + neck
    o = cq.Workplane("XY").rect(a, b).extrude(h).union(cq.Workplane("XY").circle(r).extrude(z))
    i = cq.Workplane("XY").workplane(offset=s).rect(a - 2 * s, b - 2 * s).extrude(h - 2 * s).union(cq.Workplane("XY").workplane(offset=s).circle(r - s).extrude(z if open_ else z - 2 * s))
    return o.cut(i).val()


def test_a_bottle_stands_with_its_mouth_up_and_parts_across_its_wide_side():
    q = cad_engine.blow_part(feature(bottle()), {})
    assert q["way"] == "z" and q["box"] == pytest.approx([-30, 0, -20, 30, 124, 20], abs=1e-2)
    assert q["bore"] == pytest.approx(21, abs=0.02) and q["neck"] == pytest.approx(24, abs=0.02) and q["stuck"] == 0
    assert q["s"] == pytest.approx(1.5, abs=0.1) and q["proj"] == pytest.approx(60 * 100 + 24 * 24, rel=0.05)
    assert q["hold"] == pytest.approx(57 * 37 * 97 + 3.14159 * 10.5**2 * 25.5, rel=1e-3)
    mid = q["rows"][20]
    assert mid[1:5] == pytest.approx([-30, 30, -20, 20], abs=1e-2) and mid[6] == pytest.approx(200, rel=1e-3)


def test_parts_a_blow_mould_cannot_make_are_refused():
    with pytest.raises(ValueError, match="açık ağzı"):
        cad_engine.blow_part(feature(bottle(open_=False)), {})
    with pytest.raises(ValueError, match="iki ucu da açık"):
        cad_engine.blow_part(feature(cq.Workplane("XY").circle(20).circle(18).extrude(90).val()), {})
    # pockets in two neighbouring sides: whichever way the halves open, one of them holds
    grooves = cq.Workplane("XY").box(16, 10, 60).translate((30, 0, 50)).union(cq.Workplane("XY").box(10, 16, 60).translate((0, 20, 50)))
    with pytest.raises(ValueError, match="girinti"):
        cad_engine.blow_part(feature(bottle(s=10).cut(grooves.val())), {"dir": "z"})


def test_two_halves_and_the_part_fill_the_block():
    q = cad_engine.blow_part(feature(bottle()), {})
    part = feature(bottle())[0]
    part["params"]["brep"] = q["brep"]
    size, V = [-60, 60, -30, 124 * 1.02, 60], []
    for side in (1, -1):
        r = cad_engine.build([part, {"id": "m", "type": "blow", "name": "m", "params": {"target": "b", "shrink": 2, "size": size, "at": [0], "side": side, "pockets": [], "hide": 1}}])
        assert not r["errors"] and [b["id"] for b in r["bodies"]] == ["m"]
        V.append(r["bodies"][0]["volume"])
    block = 120 * (30 + 124 * 1.02) * 60
    assert V[0] == pytest.approx(V[1], rel=1e-6) and 2 * block - sum(V) == pytest.approx((q["V"] + q["hold"]) * 1.02**3, rel=1e-3)
    pinch = {"target": "b", "shrink": 2, "size": size, "at": [0], "side": 1, "pockets": [[-25, -31, 25, 5]], "land": 0.3, "deep": 2, "hide": 1}
    r = cad_engine.build([part, {"id": "m", "type": "blow", "name": "m", "params": pinch}])
    # the pocket below the bottom: 50 wide, 30 less the edge and half its slope, 2 deep
    assert not r["errors"] and V[0] - r["bodies"][0]["volume"] == pytest.approx(50 * (30 - 0.3 - 1) * 2, rel=2e-2)


def test_a_handle_is_found_and_its_opening_gets_room_for_flash():
    def made(a, b, r, z0, z1, h0, h1, w):
        """A bottle and a handle on its side: a square tube bent round an opening"""
        arm = cq.Workplane("XY").box(h1 - h0, w, 60 + w, centered=(False, True, False)).translate((h0, 0, 20 - w / 2)).cut(cq.Workplane("XY").box(h1 - h0 - w, 99, 60 - w, centered=(False, True, False)).translate((h0, 0, 20 + w / 2)))
        return cq.Workplane("XY").workplane(offset=z0).rect(a, b).extrude(100 - 2 * z0).union(cq.Workplane("XY").workplane(offset=z0).circle(r).extrude(z1)).union(arm)
    jug = made(60, 40, 12, 0, 124, 25, 60, 12).cut(made(57, 37, 10.5, 1.5, 125, 25, 58.5, 9))
    q = cad_engine.blow_part(feature(jug.val()), {})
    (hole,) = q["holes"]
    assert sorted((round(hole[2] - hole[0]), round(hole[3] - hole[1]))) == [18, 48] and hole[4] == pytest.approx(132, abs=0.1)
    part = feature(jug.val())[0]
    part["params"]["brep"] = q["brep"]
    V = []
    for pocket in ([], [[-70, 15, 70, 85]]):
        p = {"target": "b", "shrink": 0, "size": [-90, 90, -30, 124, 60], "at": [0], "side": 1, "pockets": pocket, "land": 1, "deep": 2, "hide": 1}
        r = cad_engine.build([part, {"id": "m", "type": "blow", "name": "m", "params": p}])
        assert not r["errors"] and len(r["bodies"]) == 1
        V.append(r["bodies"][0]["volume"])
    inside = (16 * 46 + 12 * 42 + 4 * 14 * 44) * 2 / 6  # narrows by 45° from 16 × 46
    beside = (140 * 70 - 60 * 70 - 35 * 60 - 0) * 2  # less the edges round the body and the handle
    assert inside + 0.8 * beside < V[0] - V[1] < inside + beside
