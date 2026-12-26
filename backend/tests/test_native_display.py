# CATIA parts of which cadmpeg gives the surfaces but not how they meet: native_display.py finds that out from the triangles that the
# file is drawn with. The plate with one rounded edge is written down here the way CATIA does it.
import os
import struct
import sys

import cadquery as cq
import numpy as np
import pytest
from OCP.BRep import BRep_Tool
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import native_cad  # noqa: E402
import native_display  # noqa: E402
from test_native_mend import BODY, R, rounded, set_surface, written, xyz  # noqa: E402


def drawn(body, packed=False):
    """→ (the triangles as they stand in a CATPart, the points)"""
    body = body.copy()
    body.tessellate(0.02, 0.1)
    points, packets = [], []
    for k, f in enumerate(body.Faces()):
        where = TopLoc_Location()
        t = BRep_Tool.Triangulation_s(TopoDS.Face_s(f.wrapped), where)
        first = len(points)
        points += [[t.Node(i).Transformed(where.Transformation()).Coord(c) for c in (1, 2, 3)] for i in range(1, t.NbNodes() + 1)]
        tris = [[first + i - 1 for i in t.Triangle(j).Get()] for j in range(1, t.NbTriangles() + 1)]
        if f.wrapped.Orientation() == TopAbs_REVERSED:
            tris = [[a, c, b] for a, b, c in tris]
        h = [i for x in tris for i in x]
        if k % 2:  # as fans of one triangle each
            head = bytes([1, 0x44, len(tris)]) + b"\xff" + struct.pack("<I", len(h)) + bytes([3] * len(tris))
        else:
            head = bytes([1, 0x41, len(tris)]) + b"\xff" + struct.pack("<I", len(h))
        packets.append(head + b"".join(i.to_bytes(2, "big") for i in h))
    points = np.array(points, "<f4")
    if packed:  # coordinates that are the same as in the point before are left out
        codes, numbers, last = bytearray((len(points) + 3) // 4), [], [0.0] * 3
        for i, p in enumerate(points.tolist()):
            same = next(n for n in (3, 2, 1, 0) if p[:n] == last[:n])
            codes[i // 4] |= {0: 0, 3: 1, 2: 2, 1: 3}[same] << 2 * (i % 4)
            numbers += p[same:]
            last = p
        table = bytes(codes) + b"\xff" + struct.pack(f"<I{len(numbers)}f", len(numbers), *numbers)
    else:
        table = points.tobytes()
    head = native_display.POINTS + struct.pack("<I", len(points)) + b"\xff" + struct.pack("<I", len(points)) + bytes([0, 0, 0, 0 if packed else 1])
    return b"V5_CFV2" + head + table + b"".join(packets) + b"\x30\x04\x04\xff\x01\x02\x03\xff" * len(packets) + b"\x01\x01\0"


def loose(body):
    """What cadmpeg says then: surfaces and corners, no faces"""
    g, faces = written(body)
    for i, s in enumerate(g["surfaces"]):
        s["id"] = f"catia:standard:surf#{i}"
    return {**g, **{k: [] for k in ("faces", "loops", "coedges", "edges", "curves")}}, faces


def sound(shape, body):
    assert shape is not None and shape.ShapeType() == "Solid" and shape.isValid() and len(shape.Faces()) == len(body.Faces())
    assert shape.Volume() == pytest.approx(body.Volume(), rel=1e-5)


@pytest.mark.parametrize("packed", [False, True])
def test_a_part_from_its_surfaces_and_triangles(packed):
    g, _ = loose(BODY.val())
    sound(native_display.rebuilt(drawn(BODY.val(), packed), g), BODY.val())


def test_a_bore_and_a_full_round():
    body = cq.Workplane("XY").box(30, 30, 10).faces(">Z").workplane().hole(8).val()
    g, faces = loose(body)
    sound(native_display.rebuilt(drawn(body), g), body)


def test_a_fillet_given_as_a_rolling_ball():
    g, faces = loose(BODY.val())
    zero = {"first_limit": xyz((0, 0, 0)), "second_limit": xyz((0, 0, 0)), "center": xyz((0, 0, 0)), "angle": 0}
    along = {**{k: xyz((0, 1, 0)) for k in ("first_limit", "second_limit", "center")}, "angle": 0}
    at = [{"knot": y, "multiplicity": 6, "site": {"first_limit": xyz((40, y, 10 - R)), "second_limit": xyz((40 - R, y, 10)), "center": xyz((40 - R, y, 10 - R)),
                                                  "angle": np.pi / 2, "first_derivative": along, "second_derivative": zero}} for y in (0.0, 12.0, 30.0)]
    set_surface(g, f"catia:standard:surf#{rounded(faces)[1:]}", {"kind": "rolling_ball_jet", "degree": 5, "stations": at})
    sound(native_display.rebuilt(drawn(BODY.val()), g), BODY.val())


def test_what_does_not_fit_is_left_alone():
    data = drawn(BODY.val())
    g, faces = loose(BODY.val())
    assert native_display.rebuilt(data[:-60], g) is None  # cut off
    assert native_display.rebuilt(b"V5_CFV2" + bytes(200), g) is None
    assert native_display.rebuilt(data, None) is None
    s = next(s for s in g["surfaces"] if s["geometry"]["value"]["kind"] == "cylinder")
    s["geometry"]["value"]["radius"] += 0.1
    assert native_display.rebuilt(data, g) is None


def test_a_part_that_cadmpeg_cannot_convert(monkeypatch):
    def fails(path, name):
        raise ValueError("okunamadı")
    g, _ = loose(BODY.val())
    monkeypatch.setattr(native_cad, "_step", fails)
    monkeypatch.setattr(native_cad, "_dump", lambda path: {"geometry": g})
    got = native_cad.read([("tava.CATPart", drawn(BODY.val()))])
    assert got["notes"] == [] and [len(p["features"]) for p in got["parts"].values()] == [1]
    monkeypatch.setattr(native_cad, "_dump", lambda path: {"geometry": {"surfaces": g["surfaces"][:2]}})
    with pytest.raises(ValueError, match="okunamadı"):
        native_cad.read([("tava.CATPart", drawn(BODY.val()))])
