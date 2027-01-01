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
    at = lambda s: [float(q) for q in re.findall(r"\d+\.\d*", s)]  # noqa: E731
    row = next(at(q) for q in program(NPT, "mazatrol", t=1 / 16, g=8.128).splitlines() if "20.715" in q)  # starts small, ends large
    assert row[row.index(20.715) + 2] == pytest.approx(21.223 + (15 - 8.128) / 16, abs=2e-3)


RC2 = {"n": "Rc 2", "d": 59.614, "P": 2.309, "drill": 55.5, "a": 55, "t": 1 / 16, "hi": 1.479, "ho": 1.479, "g": 0}


def tapered(th, inner, real):
    if inner:
        L = [F("b", "box", l=100, w=90, h=30)]
        L.append(F("h", "hole", face={"f": face(L, "b", lambda n, c: c[2] > 29.9)}, u=50, v=45, kind="simple", d=th["drill"], depth=0))
        wall = {"f": face(L, "b", lambda n, c: n.startswith("h/"))}
    else:
        L = [F("c", "cylinder", r=th["d"] / 2, h=40)]
        wall = {"f": face(L, "c", lambda n, c: abs(c[2] - 20) < 1)}
    return [*L, F("t", "thread", face=wall, th=th, len=0, flip=0 if inner else 1, real=real)]


@pytest.mark.parametrize("th,inner", [(NPT, False), (NPT, True), (RC2, True)])
def test_tapered_threads_are_cut_on_a_cone(th, inner):
    V = []
    for real in (0, "cone", 1):
        st = cad_engine.build_state(tapered(th, inner, real))
        assert not st.errors
        V.append(next(iter(st.bodies.values())).volume())
    assert V[0] > V[1] + 5 and V[1] > V[2] + 100
    st = cad_engine.build_state(threads.plain(tapered(th, inner, 1), "all"))
    (q,) = threads.listed(st)
    assert (q["n"], q["inner"], q["o"][2]) == (th["n"], inner, pytest.approx(30 if inner else 40))
    assert q["len"] == pytest.approx((th["g"] or 4.5 * th["P"]) + 3 * th["P"])
    (v,) = drawing.drawing(tapered(th, inner, 1), [VIEWS[0]])["views"][0]["threads"]
    a = v["curves"][0]["s"]
    assert abs(a["p2"][0] - a["p1"][0]) / abs(a["p2"][1] - a["p1"][1]) == pytest.approx(1 / 32, abs=1e-4)


def test_a_lathe_turns_the_cone_of_a_tapered_thread():
    feats = tapered(NPT, False, 1)
    (q,) = [r for r in J.recognise(feats, LATHE)["features"] if r["k"] == "thread"]
    op = {"id": "a", "k": "thread", "tool": "x", "std": q["n"], "a": q["a"], "d": q["d"], "pitch": q["pitch"], "h": q["h"], "t": q["t"], "g": q["g"], "z1": q["z1"], "z0": q["z0"], "auto": 1, "s": 500}
    assert q["h"] == NPT["ho"]
    fin = {"id": "f", "k": "tfinish", "tool": "y", "s": 500}
    r = J.compute(feats, LATHE, [fin, op], [{"id": "x", "n": 1, "k": "thread", "pitch": 1.8143, "ang": 60}, {"id": "y", "n": 2, "k": "turn", "ang": 35, "lead": 93, "rc": 0}])["ops"]
    assert not r["a"].get("error") and not r["f"].get("error"), r
    assert "önce" not in str(r["a"].get("notes"))
    assert any(abs(m[1] - (NPT["d"] - NPT["g"] / 16) / 2) < 0.02 for m in r["f"]["moves"] if m[0] == 1)


@pytest.mark.parametrize("left", [0, 1])
def test_a_tapered_thread_is_milled_along_its_cone(left):
    feats = tapered(RC2, True, 1)
    wall = next(h for h in J.recognise(feats, MILL)["features"] if h["k"] == "hole")
    op = {"id": "a", "k": "threadmill", "tool": "x", "refs": wall["refs"], "std": "Rc 2", "a": 55, "d": RC2["d"], "pitch": RC2["P"], "t": 1 / 16, "depth": 17, "passes": 2, "left": left, "s": 2000, "f": 300}
    r = J.compute(feats, MILL, [op], [{"id": "x", "n": 1, "k": "tmill", "d": 16, "pitch": RC2["P"], "rows": 1, "ang": 55, "l": 40}])["ops"]["a"]
    assert not r.get("error"), r
    M, top = r["moves"], wall["top"]
    A = [(a, b) for a, b in zip(M, M[1:]) if b[0] in (2, 3) and abs(b[3] - a[3]) > 1e-6]
    half = A[len(A) // 2:]  # the last pass
    for a, b in half:
        R = [math.hypot(q[1] - wall["x"], q[2] - wall["y"]) for q in (a, b)]
        for q, w in zip((a, b), R):
            assert w == pytest.approx(RC2["d"] / 2 - max(top - q[3], 0) / 32 - 8, abs=2e-3)
        assert math.dist(a[1:3], b[4:6]) == pytest.approx(math.dist(b[1:3], b[4:6]), abs=1e-3)  # a true arc for the control
        assert (b[3] < a[3]) == bool(left)


NPT1 = {"n": "NPT 1", "d": 33.401, "P": 2.2087, "drill": 29, "a": 60, "t": 1 / 16, "hi": 1.767, "ho": 1.767, "g": 10.16}
R114 = {"n": "R 1 1/4", "d": 41.91, "P": 2.3091, "drill": 38.25, "a": 55, "t": 1 / 16, "hi": 1.4786, "ho": 1.4786, "g": 12.7}


@pytest.mark.parametrize("th,inner", [(NPT1, False), (NPT1, True), (R114, False), ({**G, "n": "G 3/8", "drill": 15.25}, False)])
def test_the_teeth_are_the_same_all_round(th, inner):
    """Over whole turns a cut along the axis takes away as much at every angle: no pieces left standing in the groove."""
    st = cad_engine.build_state(tapered(th, inner, 1))
    assert not st.errors
    body, V, P = next(iter(st.bodies.values())).cq(), cad_engine.cq.Vector, th["P"]
    c, top, R = V(50, 45, 0) if inner else V(0, 0, 0), (30 if inner else 40) - 2 * P, th["d"] / 2
    area = []
    for deg in (1, 10, 25, 50, 90, 135, 162, 182, 225, 342, 350):
        u = V(math.cos(math.radians(deg)), math.sin(math.radians(deg)), 0)
        box = [c + u * r + V(0, 0, z) for r, z in ((R - 1.9 * P, top - 2 * P), (R + 0.6 * P, top - 2 * P), (R + 0.6 * P, top), (R - 1.9 * P, top))]
        area.append(cad_engine.cq.Face.makeFromWires(cad_engine.cq.Wire.makePolygon(box, close=True)).intersect(body).Area())
    assert max(area) - min(area) < 0.01 * P * P, area
