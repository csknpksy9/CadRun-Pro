"""Models as scenes: glTF and OpenUSD with shared points, smooth normals, looks and the tree of the assembly."""
import importlib
import json
import math
import os
import struct
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import cad_engine  # noqa: E402
import scenefile  # noqa: E402

F = lambda id, type, name=None, **params: {"id": id, "type": type, "name": name or id, "params": params}
AT = lambda x, y, z: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]
TURN = [0, -1, 0, 100, 1, 0, 0, 0, 0, 0, 1, 0]
RED, STEEL = {"name": "Boya", "color": "#ff0000", "metal": 0, "rough": 0.25, "coat": 1}, {"name": "Çelik", "color": "#808080", "metal": 1, "rough": 0.2}


def openusd():
    """OpenUSD itself (pip install usd-core). On GitHub it has to be there, elsewhere its tests are left out without it."""
    return importlib.import_module("pxr.Usd") if os.environ.get("CI") else pytest.importorskip("pxr.Usd")


class Glb:
    def __init__(self, raw):
        assert raw[:4] == b"glTF" and struct.unpack_from("<I", raw, 8)[0] == len(raw)
        n = struct.unpack_from("<I", raw, 12)[0]
        self.doc, self.bin = json.loads(raw[20:20 + n]), raw[28 + n:]

    def data(self, i):
        a = self.doc["accessors"][i]
        kind, w = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]], {"VEC3": 3, "SCALAR": 1}[a["type"]]
        return np.frombuffer(self.bin, kind, a["count"] * w, self.doc["bufferViews"][a["bufferView"]]["byteOffset"]).reshape(-1, w)

    def placed(self):
        """[(path of names, points in the model, triangles, material)]"""
        out = []

        def walk(i, M, path):
            n = self.doc["nodes"][i]
            M, path = M @ (np.reshape(n["matrix"], (4, 4)).T if "matrix" in n else np.eye(4)), [*path, n["name"]]
            for p in self.doc["meshes"][n["mesh"]]["primitives"] if "mesh" in n else []:
                P = self.data(p["attributes"]["POSITION"]) @ M[:3, :3].T + M[:3, 3]
                T = self.data(p["indices"]).reshape(-1, 3)
                out.append(("/".join(path[1:]), P, T[:, ::-1] if np.linalg.det(M[:3, :3]) < 0 else T, self.doc["materials"][p["material"]]))
            for k in n.get("children", ()):
                walk(k, M, path)
        walk(self.doc["scenes"][0]["nodes"][0], np.eye(4), [])
        return out


def volume(P, T):
    a, b, c = (P[T[:, k]].astype(float) for k in range(3))
    return np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6


def glb(feats, looks=None, paint=()):
    return Glb(cad_engine.export(feats, "glb", (), looks, paint, "Deneme")[0])


def test_points_are_shared_and_round_faces_are_smooth():
    g = glb([F("b", "box", l=10, w=20, h=30)])
    assert [a["count"] for a in g.doc["accessors"]] == [24, 24, 36]
    b = g.doc["meshes"][0]["primitives"][0]
    P, N, T = g.data(b["attributes"]["POSITION"]), g.data(b["attributes"]["NORMAL"]), g.data(b["indices"]).reshape(-1, 3)
    assert volume(P + 7, T) == pytest.approx(6000)  # away from the origin a face the wrong way round would show
    assert np.allclose(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]) * N[T[:, 0]] >= 0, True)
    p = glb([F("c", "cylinder", r=10, h=5)])
    prim = p.doc["meshes"][0]["primitives"][0]
    P, N, T = p.data(prim["attributes"]["POSITION"]), p.data(prim["attributes"]["NORMAL"]), p.data(prim["indices"]).reshape(-1, 3)
    assert len(P) < 1.2 * len(T)  # loose triangles would have three points each
    side = np.abs(N[:, 2]) < 0.5
    assert np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-5) and np.allclose(N[side, :2], P[side, :2] / 10, atol=1e-3)
    assert len(np.unique(P[side].round(3), axis=0)) == side.sum()  # the seam is no edge
    assert volume(P, T) == pytest.approx(math.pi * 500, rel=0.01)


def test_tip_of_a_cone_has_a_normal():
    g = glb([F("c", "cone", r1=10, r2=0, h=20), F("s", "sphere", r=5)])
    for m in g.doc["meshes"]:
        assert np.allclose(np.linalg.norm(g.data(m["primitives"][0]["attributes"]["NORMAL"]), axis=1), 1, atol=1e-5)


PARTS = [F("p", "part", "Pim", features=[F("x", "box", "Kutu", l=10, w=20, h=30)]),
         F("t", "part", "İkili", features=[F("u", "box", "Alt", l=5, w=5, h=5), F("v", "cylinder", "Üst", r=2, h=9)]),
         F("s", "part", "Grup", features=[F("p", "part", "Pim", features=[F("x", "box", "Kutu", l=10, w=20, h=30)]), F("k", "component", "Pim:7", part="p", m=AT(0, 0, 50))])]
PLACED = [F("c1", "component", "Pim:1", part="p", m=AT(0, 0, 0)), F("c2", "component", "Pim:2", part="p", m=TURN), F("c3", "component", "İkili:1", part="t", m=AT(200, 0, 0)), F("c4", "component", "Grup:1", part="s", m=TURN)]


def test_tree_of_an_assembly():
    g = glb([*PARTS, *PLACED], {"c1": RED, "c2": STEEL, "c3/v": RED, "c4": STEEL})
    got = {path: (P, T, m) for path, P, T, m in g.placed()}
    assert set(got) == {"Pim:1", "Pim:2", "İkili:1/Alt", "İkili:1/Üst", "Grup:1/Pim:7"}
    P, T, m = got["Grup:1/Pim:7"]
    assert P.min(0).tolist() == pytest.approx([80, 0, 50]) and P.max(0).tolist() == pytest.approx([100, 10, 80]) and volume(P, T) == pytest.approx(6000)
    assert m["name"] == "Çelik" and got["İkili:1/Üst"][2]["name"] == got["Pim:1"][2]["name"] == "Boya" and got["İkili:1/Alt"][2]["name"] == "CADRUN"
    assert [m["name"] for m in g.doc["meshes"]][:2] == ["Pim", "Pim"]
    # the box of the pin is in the file once, whatever it is made of
    assert len({p["attributes"]["POSITION"] for m in g.doc["meshes"] for p in m["primitives"]}) == 3 and len(g.doc["materials"]) == 3


def test_the_other_hand_of_a_part():
    m = [-1, 0, 0, 40, 0, 1, 0, 0, 0, 0, 1, 0]
    (_, P, T, _), = glb([PARTS[0], F("c", "component", "Sol", part="p", m=m)]).placed()
    assert P.min(0).tolist() == pytest.approx([30, 0, 0]) and volume(P, T) == pytest.approx(6000)


def test_what_the_assembly_cuts_is_shown_cut():
    feats = [PARTS[0], PLACED[0], PLACED[1], F("h", "cylinder", r=3, h=100)]
    cut = F("q", "boolean", op="subtract", target="c1", tools=["h"])
    st = cad_engine.build_state([*feats, cut])
    assert not st.errors, st.errors
    got = {path: volume(P, T) for path, P, T, _ in glb([*feats, cut]).placed()}
    assert got["Pim:2"] == pytest.approx(6000) and next(v for k, v in got.items() if k.startswith("Pim:1")) == pytest.approx(6000 - math.pi * 9 / 4 * 30, rel=0.005)


def test_looks_and_painted_faces():
    st = cad_engine.build_state([PARTS[0], PLACED[1]])
    own = st.parts["p"].bodies["x"]
    name = next(n[0] for f, n in own.faces() if (lambda q: q and q[0].z > 0.9)(cad_engine.kernel.face_normal(f)))
    paint = [{"ref": {"f": f"c2/{name}", "i": 0, "n": 1, "p": [90, 5, 30]}, "look": {"name": "Cam", "color": "#e6f4f1", "metal": 0, "rough": 0.03, "clear": 0.92}}]
    rows = glb([PARTS[0], PLACED[1]], {"c2": RED}, paint).placed()
    assert [len(T) for _, _, T, _ in rows] == [10, 2]
    red, clear = rows[0][3], rows[1][3]
    assert red["pbrMetallicRoughness"] == {"baseColorFactor": [1, 0, 0, 1], "metallicFactor": 0, "roughnessFactor": 0.25} and "KHR_materials_clearcoat" in red["extensions"]
    assert clear["alphaMode"] == "BLEND" and clear["pbrMetallicRoughness"]["baseColorFactor"][3] < 0.5
    P, T = rows[1][1:3]
    assert np.allclose(P[T.ravel()][:, 2], 30)
    grey = glb([PARTS[0], PLACED[1]], {"c2": STEEL}).doc["materials"][0]["pbrMetallicRoughness"]["baseColorFactor"][0]
    assert grey == pytest.approx(0.2159, abs=1e-3)  # light, not the number 0.502


def test_mesh_body():
    n, r = 24, 10
    at = lambda i, z: [r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z]
    tris = []
    for i in range(n):
        a, b, c, d = at(i, 0), at(i + 1, 0), at(i + 1, 5), at(i, 5)
        tris += [a, b, c, a, c, d, [0, 0, 0], b, a, [0, 0, 5], d, c]
    g = scenefile.of_mesh([v for p in tris for v in p])
    assert len(g.P) == 4 * n + 2  # the rim is sharp, the side is smooth
    side = np.abs(g.N[:, 2]) < 0.5
    assert side.sum() == 2 * n and np.allclose(g.N[side, :2], g.P[side, :2] / r, atol=0.05)
    (path, P, T, _), = glb([F("m", "mesh", "Ağ", positions=[v for p in tris for v in p])]).placed()
    assert path == "Ağ" and volume(P, T) == pytest.approx(n / 2 * r * r * math.sin(2 * math.pi / n) * 5, rel=1e-5)


def test_usd():
    feats = [*PARTS, *PLACED]
    raw = cad_engine.export(feats, "usda", (), {"c1": RED, "c3/v": RED}, (), 'Şase "1"')[0].decode()
    assert raw.startswith("#usda 1.0") and raw.count("{") == raw.count("}") and raw.count("point3f[] points") == 3
    assert 'defaultPrim = "Sase_1"' in raw and 'displayName = "Pim:1"' in raw and "references = </Sase_1/Shapes/Pim>" in raw
    Usd = openusd()
    from pxr import UsdGeom, UsdShade
    stage = Usd.Stage.CreateInMemory()
    assert stage.GetRootLayer().ImportFromString(raw)
    assert UsdGeom.GetStageUpAxis(stage) == "Z" and UsdGeom.GetStageMetersPerUnit(stage) == 0.001
    meshes = [p for p in stage.Traverse() if p.IsA(UsdGeom.Mesh)]
    assert len(meshes) == 5 and all(UsdShade.MaterialBindingAPI(p).ComputeBoundMaterial()[0] for p in meshes)
    box = UsdGeom.BBoxCache(Usd.TimeCode.Default(), ["default"]).ComputeWorldBound(stage.GetPrimAtPath("/Sase_1/Grup_1/Pim_7")).ComputeAlignedRange()
    assert list(box.GetMin()) == pytest.approx([80, 0, 50]) and list(box.GetMax()) == pytest.approx([100, 10, 80])


def test_looks_without_triangles_do_not_shift_the_others():
    geo = scenefile.of_mesh([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 5, 1, 0, 5, 0, 1, 5])
    geo.F = np.array([1, 2])
    a, b, c = (scenefile._look({"name": n, "color": q}) for n, q in (("A", "#111111"), ("B", "#222222"), ("C", "#333333")))
    all_painted = scenefile.Node("n", None, geo, [(a, (9,)), (b, (1,)), (c, (2,))])
    one_left = scenefile.Node("m", None, geo, [(a, (9,)), (c, (1, 2))])
    got = Glb(scenefile.glb([all_painted, one_left], "Deneme")).placed()
    assert [(path, m["name"], set(P[T.ravel()][:, 2])) for path, P, T, m in got] == [("n", "B", {0}), ("n", "C", {5}), ("m", "C", {0, 5})]
    raw = scenefile.usda([all_painted, one_left], "Deneme").decode()
    assert "/Looks/A>" not in raw and raw.count("def GeomSubset") == 2 and raw.split('def Mesh "m"')[-1].count("/Looks/C>") == 1


def test_every_face_painted():
    st = cad_engine.build_state([F("b", "box", l=10, w=20, h=30)])
    paint = [{"ref": {"f": n[0], "i": 0, "n": 1}, "look": RED} for _, n in st.bodies["b"].faces()]
    (_, P, T, m), = glb([F("b", "box", l=10, w=20, h=30)], {"b": STEEL}, paint).placed()
    assert m["name"] == "Boya" and len(T) == 12 and volume(P, T) == pytest.approx(6000)


def test_mirrored_part_in_usd():
    """The transform turns the winding by itself; the mesh stays right-handed (UsdGeomGprim, orientation)."""
    raw = cad_engine.export([PARTS[0], F("c", "component", "Sol", part="p", m=[-1, 0, 0, 40, 0, 1, 0, 0, 0, 0, 1, 0])], "usda")[0].decode()
    assert "leftHanded" not in raw
    Usd = openusd()
    from pxr import UsdGeom
    stage = Usd.Stage.CreateInMemory()
    stage.GetRootLayer().ImportFromString(raw)
    mesh, = (UsdGeom.Mesh(p) for p in stage.Traverse() if p.IsA(UsdGeom.Mesh))
    M = np.array(UsdGeom.Xformable(mesh).ComputeLocalToWorldTransform(0)).T
    P, N = (np.array(q.Get()) for q in (mesh.GetPointsAttr(), mesh.GetNormalsAttr()))
    T = np.array(mesh.GetFaceVertexIndicesAttr().Get()).reshape(-1, 3)
    P = P @ M[:3, :3].T + M[:3, 3]
    flips = (np.linalg.det(M[:3, :3]) < 0) != (mesh.GetOrientationAttr().Get() == "leftHanded")
    T = T[:, ::-1] if flips else T
    assert flips and volume(P, T) == pytest.approx(6000)  # outside is outside
    out = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert (np.einsum("ij,ij->i", out, N[T[:, 0]] @ np.linalg.inv(M[:3, :3])) > 0).all()


def test_nothing_to_write():
    with pytest.raises(ValueError):
        cad_engine.export([], "glb")
