"""Threads of every standard: what the model says about them, how drawings show them and how they are machined."""
import math
import re

import pytest

import cad_engine
import drawing
import threads
from cam import job as J

G = {"n": "G 3/8", "d": 16.662, "P": 1.3368, "drill": 15.25, "a": 55, "t": 0, "hi": 0.856, "ho": 0.856, "g": 0}
TR = {"n": "Tr 20×4", "d": 20, "P": 4, "drill": 16, "a": 30, "t": 0, "hi": 2, "ho": 2.25, "g": 0}
NPT = {"n": "NPT 1/2", "d": 21.223, "P": 1.8143, "drill": 18.25, "a": 60, "t": 1 / 16, "hi": 1.38, "ho": 1.38, "g": 8.128}


def F(i, kind_, **p):
    return {"id": i, "type": kind_, "params": p}


BOX = F("b", "box", l=100, w=60, h=30)


def face(feats, body, ok):
    st = cad_engine.build_state(feats)
    return next(n for f, names in st.bodies[body].faces() for n in names if ok(n, cad_engine.kernel.face_center(f)))


TOP = {"f": face([BOX], "b", lambda n, c: c[2] > 29.9)}
HOLE = F("h", "hole", face=TOP, u=20, v=20, kind="tap", size="G 3/8", th=G, d=15.25, depth=20, tdepth=12)
M8 = F("m", "hole", face=TOP, u=45, v=20, kind="tap", size="M8", d=6.8, depth=0)


def rows(feats):
    st = cad_engine.build_state(threads.plain(feats))  # as drawings and machining ask
    assert not st.errors, st.errors
    return threads.listed(st)


def test_a_tapped_hole_says_its_thread():
    g, m = sorted(rows([BOX, HOLE, M8]), key=lambda q: q["n"])
    assert (g["n"], g["inner"], g["len"], g["deep"], g["blind"], g["major"], g["P"]) == ("G 3/8", True, 12, 20, True, 16.662, 1.3368)
    assert g["dir"] == [0, 0, -1] and g["o"][2] == pytest.approx(30)
    # a hole from before, with no more than the size of a screw
    assert (m["n"], m["len"], m["blind"], m["major"], m["P"]) == ("M8", 30, False, 8, 1.25)


def test_copies_and_components_have_their_threads():
    L = rows([BOX, HOLE, M8, F("p", "linear", feats=["m"], dir={"axis": "X"}, step=20, count=3)])
    assert sorted(q["n"] for q in L) == ["G 3/8", "M8", "M8", "M8"]
    assert len({tuple(q["o"]) for q in L}) == 4 and all(q["dir"] == [0, 0, -1] for q in L)
    part = F("P", "part", features=[BOX, HOLE])
    L = rows([part, F("k", "component", part="P", m=[1, 0, 0, 200, 0, 0, -1, 0, 0, 1, 0, 0])])
    assert [q["n"] for q in L if q.get("placed")] == ["G 3/8"]
    assert [q["dir"] for q in L if q.get("placed")] == [[0, 1, 0]]


@pytest.mark.parametrize("th,d", [(G, 15.25), (TR, 16)])
def test_a_thread_on_a_bare_hole(th, d):
    hole = [BOX, F("h", "hole", face=TOP, u=30, v=30, kind="simple", d=d, depth=0)]
    wall = {"f": face(hole, "b", lambda n, c: n.startswith("h/"))}
    volume = lambda real: cad_engine.build_state([*hole, F("t", "thread", face=wall, th=th, len=0, real=real)]).bodies["b"].volume()  # noqa: E731
    assert volume(1) < volume(0) - 100  # cut into the wall
    (q,) = rows([*hole, F("t", "thread", face=wall, th=th, len=0, real=1)])
    assert (q["n"], q["inner"], q["len"]) == (th["n"], True, 30)


def test_a_thread_on_a_shaft_and_one_that_does_not_fit():
    rod = F("c", "cylinder", r=8.331, h=30)
    side = {"f": face([rod], "c", lambda n, c: abs(c[2] - 15) < 1)}
    (q,) = rows([rod, F("t", "thread", face=side, th=G, len=12, real=1)])
    assert (q["n"], q["inner"], q["len"], q["minor"]) == ("G 3/8", False, 12, pytest.approx(14.95, abs=1e-3))
    bad = cad_engine.build_state([rod, F("t", "thread", face=side, th=TR, len=12, real=1)])
    assert "Tr 20×4" in str(bad.errors)


VIEWS = [{"id": "front", "n": [0, -1, 0], "x": [1, 0, 0]}, {"id": "top", "n": [0, 0, 1], "x": [1, 0, 0]}, {"id": "low", "n": [0, 0, -1], "x": [1, 0, 0]}, {"id": "sec", "n": [0, -1, 0], "x": [1, 0, 0], "cut": [0, 20, 0], "hidden": False}]


def test_views_show_threads_as_iso_6410_says():
    D = {v["id"]: v["threads"] for v in drawing.drawing([BOX, HOLE], VIEWS)["views"]}
    (top,), (low,), (front,), (sec,) = D["top"], D["low"], D["front"], D["sec"]
    (arc,) = top["curves"]
    assert (top["k"], arc["vis"], arc["s"]["r"]) == ("end", True, pytest.approx(8.331))
    assert math.degrees(arc["s"]["a1"] - arc["s"]["a0"]) == pytest.approx(270, abs=20)  # three quarters of a circle
    assert not low["vis"] and not front["vis"]
    assert sec["vis"]
    long = [c["s"] for c in sec["curves"] if not c.get("thick")]
    assert sorted({round(abs(s["p1"][0] - sec["p"][0]), 3) for s in long}) == [8.331]
    (end,) = [c["s"] for c in sec["curves"] if c.get("thick")]
    assert end["p1"][1] == pytest.approx(18) and abs(end["p1"][0] - end["p2"][0]) == pytest.approx(16.662)


def test_a_real_thread_is_drawn_with_plain_lines():
    rod = F("c", "cylinder", r=10, h=40)
    side = {"f": face([rod], "c", lambda n, c: abs(c[2] - 20) < 1)}
    (v,) = drawing.drawing([rod, F("t", "thread", face=side, th=TR, len=0, real=1)], [VIEWS[0]])["views"]
    assert all(c["t"] == "line" for c in v["visible"]) and len(v["visible"]) < 8
    assert [q["k"] for q in v["threads"]] == ["side"]


MILL = {"id": "s", "name": "1", "kind": "mill", "org": {"x": -1, "y": -1, "z": "part"}}
LATHE = {"id": "t", "kind": "turn", "name": "2", "stock": {"side": 2.5, "top": 2, "low": 20}}


def test_machining_knows_the_thread_of_a_hole():
    holes = {h["th"]["n"]: h["th"] for h in J.recognise([BOX, HOLE, M8], MILL)["features"] if h["k"] == "hole"}
    assert (holes["G 3/8"]["pitch"], holes["G 3/8"]["a"], holes["G 3/8"]["part"], round(holes["G 3/8"]["z1"] - holes["G 3/8"]["z0"], 3)) == (1.3368, 55, True, 12)
    assert (holes["M8"]["d"], holes["M8"]["part"]) == (8, False)


def turned(th, d, r=None, tool=None, **o):
    rod = F("c", "cylinder", r=d / 2, h=40)
    t = {"id": "x", "n": 1, "k": "thread", "pitch": th["P"], "ang": th["a"], **(tool or {})}
    op = {"id": "a", "k": "thread", "tool": "x", "std": th["n"], "a": th["a"], "d": d, "pitch": th["P"], "h": th["ho"], "z1": 0, "z0": -15, "s": 500, **o}
    return J.compute([rod], LATHE, [op], [t])["ops"]["a"]


def test_threads_on_a_lathe_reach_their_root():
    for th in (G, TR):
        r = turned(th, th["d"])
        assert not r.get("error"), r
        P = [m for m in r["moves"] if m[0] == "thread"]
        assert P[-1][1] == pytest.approx(th["d"] / 2 - th["ho"], abs=1e-3) and P[-1][4] == th["P"]
    assert "55" in str(turned(G, 16.662, tool={"ang": 60}).get("notes") or turned(G, 16.662, tool={"ang": 60}))


def test_a_tapered_thread_grows_along_the_shaft():
    r = turned(NPT, 21.223, t=1 / 16, g=8.128)
    M = r["moves"]
    i = max(k for k, m in enumerate(M) if m[0] == "thread")
    (_, r1, _, z1, _), r0, z0 = M[i], M[i - 1][1], M[i - 1][3]
    assert (r1 - r0) / (z0 - z1) == pytest.approx(1 / 32, abs=1e-4)
    assert r1 + NPT["ho"] == pytest.approx(21.223 / 2 + (15 - 8.128) / 32, abs=1e-3)


def program(th, post, **o):
    rod = F("c", "cylinder", r=th["d"] / 2, h=40)
    op = {"id": "a", "k": "thread", "name": "dis", "tool": "x", "std": th["n"], "a": th["a"], "d": th["d"], "pitch": th["P"], "h": th["ho"], "z1": 0, "z0": -15, "s": 500, "ap": 0.25, **o}
    cam = {"post": post, "mat": "Çelik", "mach": {"kind": "t2"}, "tools": [{"id": "x", "n": 1, "k": "thread", "name": "uc", "pitch": th["P"], "ang": th["a"]}], "prog": {"no": 1, "cycles": 1}}
    return J.program([rod], cam, [{**LATHE, "ops": [op]}])["files"][0]["text"]


def test_programs_carry_the_angle_of_the_thread():
    assert "G76" in program(G, "fanuc") and re.search(r"G76 P\d{4}55 ", program(G, "fanuc"))
    assert re.search(r"G76 P\d{4}30 ", program(TR, "fanuc"))
    t = program(NPT, "fanuc", t=1 / 16, g=8.128)  # a tapered one pass by pass
    assert "G76" not in t and "G32" in t
    row = next(q for q in program(G, "mazatrol").splitlines() if "1.337" in q or "1.3368" in q)
    assert " 55" in row
    with pytest.raises(ValueError, match="konik diş"):
        program(NPT, "mazatrol", t=1 / 16)
