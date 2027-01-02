"""SolidWorks drawings, from a file made up here."""
import base64
import math
import os
import struct
import sys
import zlib

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import matdata  # noqa: E402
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


def old(streams, version=7000):
    """The container of versions up to 2014: every stream packed in pieces, small ones in small sectors"""
    names = [(k.replace("__", "/"), b"m" * 16 + b"".join(struct.pack("<2I", len(p), len(z)) + z for i in range(0, len(b), 5000) for p in [b[i:i + 5000]] for z in [zlib.compress(p)]))
             for k, b in streams.items()] + [(f"_MO_VERSION_{version}/History", b"m" * 16)]
    FREE, END, none = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFF
    table, body, short, small, entries = [], [], [], b"", []

    def put(b):
        at = len(table)
        body.extend(b[i:i + 512].ljust(512, b"\0") for i in range(0, len(b), 512))
        table.extend([*range(at + 1, len(body)), END])
        return at

    def entry(name, kind, left=none, right=none, child=none, at=0, size=0):
        n = name.encode("utf-16-le")
        entries.append(n.ljust(64, b"\0") + struct.pack("<HBB3I", len(n) + 2, kind, 1, left, right, child) + bytes(36) + struct.pack("<IQ", at, size))
    folders = {}
    for name, b in names:
        folders.setdefault(name.split("/")[0], []).append((name.split("/")[1], b))
    entry("Root Entry", 5, child=1)
    spot = 1
    for i, (f, files) in enumerate(folders.items()):
        after = spot + 1 + len(files)
        entry(f, 1, right=after if i + 1 < len(folders) else none, child=spot + 1)
        for j, (n, b) in enumerate(files):
            if len(b) < 4096:
                at, k = len(short), -(-len(b) // 64)
                short.extend([*range(at + 1, at + k), END])
                small += b.ljust(64 * k, b"\0")
            else:
                at = put(b)
            entry(n + "__ZLB" * (f[0] != "_"), 2, right=spot + 2 + j if j + 1 < len(files) else none, at=at, size=len(b))
        spot = after
    entries[0] = entries[0][:116] + struct.pack("<IQ", put(small), len(small))
    mini, dirs = put(struct.pack(f"<{len(short)}I", *short)), put(b"".join(entries))
    k = 1
    while (len(table) + k) * 4 > 512 * k:
        k += 1
    at = len(body)
    table.extend([0xFFFFFFFD] * k + [FREE] * (128 * k - len(table) - k))
    head = matdata.OLE + bytes(16) + struct.pack("<5H", 62, 3, 0xFFFE, 9, 6) + bytes(10) + struct.pack("<8I", k, dirs, 0, 4096, mini, 1, END, 0)
    return head + struct.pack("<109I", *range(at, at + k), *[FREE] * (109 - k)) + b"".join(body) + struct.pack(f"<{128 * k}I", *table)


def test_files_up_to_2014():
    want = swdrw.read(sldprt(Contents__VBLists=VIEWS, Contents__DisplayLists=LIST))["items"]
    noise = bytes((i * i // 7 + i // 3) % 251 for i in range(40000))  # so long that it stands in large sectors
    data = old({"Contents__VBLists": VIEWS, "Contents__DisplayLists": LIST, "Contents__Other": noise})
    assert dict(matdata.streams(data, lambda n: n == "Contents/Other")) == {"Contents/Other": noise}
    r = swdrw.read(data)
    assert (r["items"], r["views"], r["year"]) == (want, 2, 2014)
    for cut in (100, 600, 3000, len(data) // 2):  # broken files end in a message, not in a loop
        with pytest.raises(ValueError):
            swdrw.read(data[:cut])
    assert matdata.saved_with(b"") is None


@pytest.mark.parametrize("line,curve,head,back", [(8, -16, 0, 0), (-4, 20, 8, 12), (0, 0, -6, -40)])
def test_other_versions_with_other_gaps(line, curve, head, back):
    row = [[(0, 0, k / 100), (0.1, 0, k / 100)] for k in range(1, 6)]
    front, top = ([*FRONT[0], *row], *FRONT[1:]), ([*TOP[0], *row], *TOP[1:])
    def edge2(P):
        e = edge(P)
        more = curve if len(P) > 2 else line
        return e + bytes(more) if more >= 0 else e[:more]

    def bucket2(*lists):
        return bytes(48 + head) + b"".join(I(len(l)) + b"".join(map(edge2, l)) for l in lists) + bytes(56) + word("part")
    views = I(2) + b"\xff\xff\1\0\x0e\0uiViewBucket_c" + bucket2(*front) + b"\1\x80" + bucket2(*top)
    shown = b"".join(place(*p)[:104] + bytes(410 - 104 + back) + place(*p)[410:] + bytes(200) for p in (((1, 0, 0, 0, 0, -1, 0, 1, 0), 0.1, 0.2, 0.5), ((1, 0, 0, 0, 1, 0, 0, 0, 1), 0.3, 0.2, 0.5)))
    want = [e for e in swdrw.read(sldprt(Contents__VBLists=I(2) + b"\xff\xff\1\0\x0e\0uiViewBucket_c" + bucket(*front) + b"\1\x80" + bucket(*top), Contents__DisplayLists=LIST))["items"] if e["l"] in ("view", "hidden")]
    r = swdrw.read(sldprt(Contents__VBLists=views, Contents__DisplayLists=shown))
    assert r["views"] == 2 and r["items"] == want


def test_the_small_picture_where_nothing_can_be_read():
    png = b"\x89PNG\r\n\x1a\n" + struct.pack(">I4s2I", 13, b"IHDR", 640, 480) + bytes(20)
    r = swdrw.read(sldprt(Contents__DisplayLists=bytes(3000), PreviewPNG=png))
    assert r["items"] == [] and tuple(r["size"]) == (640, 480) and base64.b64decode(r["picture"]) == png


# ---------- sheet formats ----------

def note(s, x, y, h=0.002, points=0, at=0, box=(0, 0.003), own=True):
    """A note as a sheet format holds it: words, place, its own font or that of the drawing, height, side, size on the paper"""
    tail = bytes(20 if own else 0)
    if own:
        return word(s) + D(x, y, 0) + I(1) + b"\x88\x8f" + word("Font") + D(h) + I(points) + bytes(52) + I(at) + bytes(48) + D(*box) + tail + bytes(20)
    return word(s) + D(x, y, -1e-16) + I(0x15) + bytes(2) + I(at) + bytes(48) + D(*box) + bytes(60)


def pen(w, name):
    return I(0x4E, 12, 0xC0C0C0) + struct.pack("<H", w) + struct.pack("<f", -1) + b"\xff" * 4 + bytes(4) + word(name)


def sign(name, x, y):
    return I(0x8E, 19) + D(x, y, 0) + bytes(12) + D(0.0026) + word("MOD") + word(name)


def rule(*v):
    return I(0x50, 4) + D(v[0], v[1], 0, v[2], v[3], 0) + b"\0"


DRAWN = (b"head" + pen(3, "CONTINUOUS") + rule(0.01, 0.01, 0.41, 0.01) + rule(0.01, 0.01, 0.01, 0.28) + pen(1, "CENTER") + rule(0.2, 0.28, 0.41, 0.28)
         + font(0.002) + text("TOL", 0.3, 0.02) + sign("PM", 0.31, 0.02) + sign("NOSUCH", 0.32, 0.02) + text("0.1", 0.313, 0.02) + text("SCALE 2:1", 0.35, 0.0171) + bytes(20))
NOTES = (b"head" + word("plain") + note("plain words", 0.1, 0.1) + note('SCALE $PRP:"SW-Sheet Scale"', 0.35, 0.02, box=(0.015, 0.003))
         + note('<FONT size=8PTS>$PRPSHEET:"Part"', 0.3, 0.05, h=-1, points=12, at=1) + note('$PRPSHEET:"Rev"', 0.2, 0.05, at=2, box=(0, 0.004), own=False))


def test_a_sheet_format():
    size = b'<property name="SWFormatSize" pid="3"><vt:lpstr>297mm*420mm</vt:lpstr></property>'
    r = swdrw.template(pack(size))
    assert (r["W"], r["H"]) == (420, 297)
    assert [(e["w"], e.get("lt")) for e in r["items"] if e["t"] == "line"] == [(3, None), (3, None), (1, "CENTER")]
    assert [e["s"] for e in r["items"] if e["t"] == "text"] == ["TOL", "±", "0.1"]  # the scale of the day it was saved is gone
    scale, part, rev = r["fields"]
    assert (scale["s"], scale["h"], scale["size"], scale["at"]) == ('SCALE $PRP:"SW-Sheet Scale"', pytest.approx(2), pytest.approx(3), 0) and scale["p"] == pytest.approx([350, 20])
    assert (part["s"], part["size"], part["at"]) == ('$PRPSHEET:"Part"', pytest.approx(8 * 25.4 / 72), 1)
    assert (rev["s"], rev["h"], rev["size"], rev["at"]) == ('$PRPSHEET:"Rev"', pytest.approx(3), pytest.approx(4), 2)


def test_a_sheet_format_without_its_size():
    r = swdrw.template(pack(b""))
    assert (r["W"], r["H"]) == (pytest.approx(420), pytest.approx(290))
    with pytest.raises(ValueError):
        swdrw.template(sldprt(Contents__DisplayLists=bytes(5000)))


def pack(custom):
    return sldprt(Contents__DisplayLists=DRAWN, Contents__Definition=NOTES, **({"docProps__custom.xml": custom} if custom else {}))
