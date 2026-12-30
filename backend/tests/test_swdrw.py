"""SolidWorks drawings, from a file made up here."""
import math
import os
import struct
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import swdrw  # noqa: E402
from test_matdata import sldprt  # noqa: E402
from test_swpmi import word  # noqa: E402

D = lambda *v: struct.pack(f"<{len(v)}d", *v)
I = lambda *v: struct.pack(f"<{len(v)}I", *v)


def edge(P):
    curve = len(P) > 2
    return I(7, 1, 0x321, len(P)) + D(*(x for p in P for x in p)) + (b"\0\1" + bytes(238) if curve else bytes(140))


def bucket(*lists):
    return bytes(48) + b"".join(I(len(l)) + b"".join(map(edge, l)) for l in lists) + bytes(56) + word("part")


RING = [(0.02 * math.cos(a), 0, 0.02 * math.sin(a)) for a in (i * math.pi / 8 for i in range(17))]
ARC = [(0.03 * math.cos(a), 0, 0.03 * math.sin(a)) for a in (i * math.pi / 16 for i in range(9))]
FRONT = ([[(0, 0, 0), (0.1, 0, 0)]], [], [[(0.1, 0, 0), (0.1, 0.05, 0.04)], RING, ARC], [[(0, 0, 0), (0.1, 0.02, 0)], [(0, 0, 0.01), (0.1, 0, 0.01)]])
TOP = ([[(0, 0, 0), (0, 0.06, 0)]], [], [], [], [], [], [[(0, 0, 0), (0.06, 0, 0)]])  # the last list: smooth edges
VIEWS = I(2) + b"\xff\xff\1\0\x0e\0uiViewBucket_c" + bucket(*FRONT) + b"\1\x80" + bucket(*TOP)


def place(M, x, y, k):
    return D(*M, 0, 0, 0, k) + bytes(410 - 104) + D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, x, y, 0, k)


def font(h, points=0):
    return I(0x7E, 10) + D(h) + I(points) + bytes(4) + bytes(8) + D(0.001)[:8] + word("Font")


def text(s, x, y, turn=0.0, wide=()):
    return I(0x99, 18) + D(x, y, 0) + bytes(4) + D(turn) + bytes(4) + word(s) + b"\1\0" + I(len(wide)) + struct.pack(f"<{len(wide)}f", *wide)


LIST = (b"head" + I(0x50, 4) + D(0, 0, 0, 0.4, 0, 0) + b"\0" + font(-1, 12) + text("TITLE ", 0.3, 0.01) + word("Sheet1-Active")
        + font(0.0035) + text("40", 0.1, 0.2, math.pi / 2, (0.002, 0.003)) + I(120, 6, 1, 3) + D(0, 0, 0, 0.01, 0, 0, 0.01, 0.002, 0)
        + I(0x80, 2) + D(0.01, 0, 0, 0, 0.01, 0, 0, 0, 0, 0, 0, 1) + bytes(8)
        + place((1, 0, 0, 0, 0, -1, 0, 1, 0), 0.1, 0.2, 0.5) + bytes(200) + place((1, 0, 0, 0, 1, 0, 0, 0, 1), 0.3, 0.2, 0.5) + bytes(200)
        + place((1, 0, 0, 0, 1, 0, 0, 0, 1), -0.4, 0, 0.1) + bytes(200))  # one that is kept beside the sheet


def near(a, b):
    return all(math.dist(p, q) < 1e-6 for p, q in zip(sorted(a), sorted(b)))


def test_views_and_sheet():
    r = swdrw.read(sldprt(Contents__VBLists=VIEWS, Contents__DisplayLists=LIST))
    of = lambda l, t: [e for e in r["items"] if e["l"] == l and e["t"] == t]
    assert (r["views"], r["left"]) == (2, 0)
    lines = [e["p"] for e in of("view", "line")]
    assert len(lines) == 4 and near(lines[0], [(100, 200), (150, 200)]) and near(lines[1], [(150, 200), (150, 220)])  # height of the model points up on the paper
    assert near(lines[2], [(300, 200), (300, 230)]) and near(lines[3], [(300, 200), (330, 200)])
    ring, arc = of("view", "circle")[0], of("view", "arc")[0]
    assert ring["r"] == pytest.approx(10) and ring["c"] == pytest.approx([100, 200]) and arc["r"] == pytest.approx(15) and arc["a"] == pytest.approx([0, math.pi / 2])
    assert len(of("hidden", "line")) == 1  # the other lies under a line that is seen
    title, size = of("frame", "text")[0], of("note", "text")[0]
    assert (title["s"], title["h"]) == ("TITLE", pytest.approx(12 * 25.4 / 72 * 0.75)) and (size["s"], size["h"], size["w"], size["turn"]) == ("40", 3.5, pytest.approx(5), pytest.approx(math.pi / 2))
    assert len(of("note", "fill")[0]["p"]) == 3 and of("note", "arc")[0]["r"] == pytest.approx(10) and near(of("frame", "line")[0]["p"], [(0, 0), (400, 0)])


def test_views_without_a_place_are_told():
    r = swdrw.read(sldprt(Contents__VBLists=VIEWS, Contents__DisplayLists=LIST[:LIST.index(place((1, 0, 0, 0, 1, 0, 0, 0, 1), 0.3, 0.2, 0.5))]))
    assert (r["views"], r["left"]) == (0, 2) and all(e["l"] in ("note", "frame") for e in r["items"])
    broken = bytearray(VIEWS)
    broken[90] ^= 0xFF
    assert swdrw.read(sldprt(Contents__VBLists=bytes(broken), Contents__DisplayLists=LIST))["left"] >= 0


def test_other_files():
    for data in (b"", b"no drawing", sldprt(Contents__DisplayLists=bytes(5000)), sldprt(Contents__VBLists=VIEWS)):
        with pytest.raises(ValueError):
            swdrw.read(data)
