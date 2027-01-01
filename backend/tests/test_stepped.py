"""Parting surfaces with steps, and one insert for several cavities."""
import cad_engine
import cadquery as cq
import pytest
from test_parametric import F


def box(x0, y0, z0, x1, y1, z1):
    return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0, centered=False).translate((x0, y0, z0))


def tray():
    """80 × 50 × 20 and 2 thick, open below, its walls drafted by 2°"""
    return cq.Workplane("XY").rect(80, 50).extrude(20, taper=2).cut(cq.Workplane("XY").rect(76, 46).extrude(18, taper=2))


def read(s):
    return cad_engine.mould_part([F("i", "imported", brep=cad_engine._brep_text(s.val()), format="BREP")], {"cross": 1})


def halves(q, **more):
    V, size = {}, [-60, 60, -50, 50, -30, 40]
    for keep in ("up", "low", "part"):
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", target="i", size=size, level=0, keep=keep, hide=1, **more)])
        assert not r["errors"] and len(r["bodies"]) == 1 and r["bodies"][0]["solid"]
        V[keep] = r["bodies"][0]["volume"]
    return V


def test_a_notch_in_the_rim_is_met_by_a_pad_on_the_core():
    assert read(tray())["steps"] == []
    q = read(tray().cut(box(-15, 0, -1, 15, 40, 5)))
    (s,) = q["steps"]
    assert s["h"] == pytest.approx(5, abs=0.01) and s["len"] == pytest.approx(30, abs=1.1) and q["side"] == 0 and q["box"][2] == pytest.approx(0, abs=0.01)
    flat, V = halves(q), halves(q, pads=q["steps"])
    assert sum(V.values()) == pytest.approx(120 * 100 * 70, rel=1e-6)
    pad = V["low"] - flat["low"]  # 30 × 12 at its foot, its free sides lean by 7°
    assert 30 * 12 * 5 * 0.9 < pad < 30 * 12 * 5 and flat["up"] - V["up"] == pytest.approx(pad, rel=1e-6)


def test_the_halves_meet_where_most_of_the_rim_lies():
    q = read(tray().cut(box(10, -40, -1, 60, 40, 6)))
    assert q["box"][2] == pytest.approx(0, abs=0.01) and [s["h"] for s in q["steps"]] == [pytest.approx(6, abs=0.01)]


def test_a_tab_below_the_rim_is_closed_by_the_upper_half():
    q = read(tray().union(box(-12, 23.05, -7, 12, 24.9, 0.5)))
    (s,) = q["steps"]
    assert s["h"] == pytest.approx(-7, abs=0.01)
    flat, V = halves(q), halves(q, pads=q["steps"])
    assert V["up"] - flat["up"] == pytest.approx(flat["low"] - V["low"], rel=1e-6) and 24 * 12 * 7 * 0.85 < V["up"] - flat["up"] < 24 * 12 * 7


def test_one_insert_holds_several_cavities():
    q = read(tray())
    one = halves(q)
    two = {}
    for keep in ("up", "low"):
        p = {"target": "i", "size": [-60, 60, -50, 50, -30, 40], "level": 0, "keep": keep, "hide": 1, "cells": [[60, 0, 1], [-60, 0, -1]]}
        r = cad_engine.build([F("i", "imported", brep=q["brep"], format="BREP"), F("m", "mold", **p)])
        assert not r["errors"] and len(r["bodies"]) == 1
        two[keep] = r["bodies"][0]["volume"]
    assert two == {k: pytest.approx(2 * one[k], rel=1e-6) for k in two}
