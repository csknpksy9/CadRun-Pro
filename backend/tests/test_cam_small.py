"""A small turned part: a hole no usual boring bar goes into, and threads that can not be cut where they are said to be."""
from test_cam import op
from test_parametric import F, sketch

import cam.job as J

SETUP = {"id": "t", "name": "Bağlama 1", "kind": "turn", "dir": {"std": "XY"}, "stock": {"k": "cyl", "side": 2, "top": 1, "low": 10}}


def line(i, a, b):
    return {"id": f"q{i}", "t": "line", "p1": list(a), "p2": list(b)}


def turned(*P):
    """A body turned around Z from its outline (radius, height)"""
    return [sketch("s1", {"std": "XZ"}, [line(i, a, b) for i, (a, b) in enumerate(zip(P, [*P[1:], P[0]]))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


PIN = turned((0, 0), (5, 0), (5, 22), (3.5, 22), (3.5, 22.9), (5, 22.9), (5, 32), (2.5, 32), (1.5, 31), (1.5, 24), (0, 24))


def row(k, feats=PIN):
    return next(r for r in J.recognise(feats, SETUP)["features"] if r["k"] == k)


def test_a_three_millimetre_hole_with_a_wide_mouth_is_drilled_to_size_and_bored_at_the_mouth():
    h = row("inside")
    assert abs(h["d"] - 3) < 0.01 and h["big"] > 4 and abs(h["l"] - h["slim"] - 1) < 0.1
    tools = [{"id": "d", "k": "drill", "d": 3, "l": 20, "ang": 118}, {"id": "b", "k": "tid", "ins": "D", "ang": 55, "lead": 3, "rc": 0.1, "d": 1.9, "out": 8}]
    ops = [op("1", "tdrill", "d", bot=h["z"]), op("2", "bore", "b", pilot=3, bot=h["z"], allow=0.1, ap=0.2, f=0.03), op("3", "borefin", "b", pilot=3, bot=h["z"], f=0.03)]
    r = J.compute(PIN, SETUP, ops, tools)["ops"]
    assert all("error" not in q for q in r.values()), r
    assert max(m[1] for m in r["3"]["moves"] if m[0] == 1) > 2.3  # out along the cone of the mouth


def test_a_thread_says_which_faces_it_is_on():
    q = row("thread", [*PIN, F("th", "thread", face={"f": "r/s/q3"}, size="M7", th={"n": "M7", "d": 7, "P": 1, "drill": 6, "a": 60, "t": 0, "hi": 0.541, "ho": 0.613}, pitch=0, len=0, flip=0, left=0, real=0)])
    assert q["refs"] and not q["clear"] and not q["rear"] and q["z1"] - q["z0"] < 1
