"""The model as a scene for web pages, games and rendering programs: glTF (.glb) and OpenUSD (.usda).

The tree is that of the assembly: a component is a node with its name and place, and a part that is placed often has its
triangles in the file once. Points are shared where the surface goes on smoothly and doubled only at sharp edges; the normals
are those of the exact surfaces. looks: { body id: { name, color, metal, rough, coat, clear } } as frontend/src/cad/looks.js
has them, paint: [{ ref, look }] for single faces.
"""
import json
import math
import re
import struct

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import kernel

ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
PLAIN = {"name": "CADRUN", "color": "#9aa9bd", "metal": 0.25, "rough": 0.55}  # what the working view shows without a look
CREASE = math.cos(math.radians(30))  # triangles of a mesh body that meet at less than this go on smoothly


class Geo:
    """Points, their normals, the triangles and the face each of them lies on."""

    def __init__(self, P, N, T, F):
        self.P, self.N, self.T, self.F = P, N, T, F


class Node:
    def __init__(self, name, m=None, geo=None, skins=(), kids=()):
        self.name, self.m, self.geo, self.skins, self.kids = str(name), m, geo, tuple(skins), list(kids)  # skins: ((look, faces or None), …)
        self.placed, self.of = False, self.name  # whether it stands for a component, and what its shape is called


# ---------- triangles ----------

def _units(N, P, T):
    """Normals of length one; where the surface has none, as at the tip of a cone, that of the triangles there."""
    size = np.linalg.norm(N, axis=1)
    bad = ~(size > 1e-6)
    if bad.any():
        flat, sums = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), np.zeros_like(P)
        for k in range(3):
            np.add.at(sums, T[:, k], flat)
        N, size = np.where(bad[:, None], sums, N), np.where(bad, np.linalg.norm(sums, axis=1), size)
        N[~(size > 0)], size[~(size > 0)] = (0, 0, 1), 1
    return N / size[:, None]


def _shared(P, N, T, F):
    """Every pair of point and normal once; triangles without an area are left out."""
    key = np.hstack([np.round(P * 1e4), np.round(N * 500)]).astype(np.int64)
    _, first, at = np.unique(key, axis=0, return_index=True, return_inverse=True)
    T = at.reshape(-1)[T]
    ids = np.unique(np.round(P[first] * 1e4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)[T]
    ok = (ids[:, 0] != ids[:, 1]) & (ids[:, 1] != ids[:, 2]) & (ids[:, 0] != ids[:, 2])
    return Geo(P[first], N[first], T[ok], F[ok])


def of_body(body):
    """The triangles of a body, finer than on the screen."""
    copy = BRepBuilderAPI_Copy(body.shape, False, False)  # its picture on the screen stays as it is
    shape, box = copy.Shape(), Bnd_Box()
    BRepBndLib.Add_s(shape, box, False)
    size = 0 if box.IsVoid() else math.sqrt(box.SquareExtent())
    BRepMesh_IncrementalMesh(shape, max(size / 3000, 0.005), False, 0.15, True)
    own = [f for f, _ in body.faces()]
    faces = [TopoDS.Face_s(copy.ModifiedShape(f)) for f in own]
    P, N, T, F, base = [], [], [], [], 0
    for i, (f, tri) in enumerate(zip(own, kernel.triangles(faces)), 1):
        if tri is None or not len(tri[2]):
            continue
        V, D, C = tri
        if f.Orientation() == TopAbs_REVERSED:
            D, C = -D, C[:, [0, 2, 1]]
        P.append(V)
        N.append(_units(D, V, C))
        T.append(C + base)
        F.append(np.full(len(C), i))
        base += len(V)
    return _shared(np.vstack(P), np.vstack(N), np.vstack(T).astype(np.int64), np.concatenate(F)) if P else None


def of_mesh(positions):
    """A mesh body, given as corners of loose triangles: smooth where its triangles meet nearly flat."""
    Q = np.asarray(positions, float)
    Q = Q[:len(Q) // 9 * 9].reshape(-1, 3)
    if not len(Q):
        return None
    _, first, at = np.unique(np.round(Q * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    P, T = Q[first], at.reshape(-1, 3)
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    flat = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    size = np.linalg.norm(flat, axis=1)
    T, flat, size = T[size > 0], flat[size > 0], size[size > 0]
    if not len(T):
        return None
    n = flat / size[:, None]
    # the sides of all triangles, those between the same two points beside each other
    a, b, tri = T.reshape(-1), T[:, [1, 2, 0]].reshape(-1), np.repeat(np.arange(len(T)), 3)
    ca = np.arange(3 * len(T))
    cb = ca.reshape(-1, 3)[:, [1, 2, 0]].reshape(-1)
    side = np.minimum(a, b) * len(P) + np.maximum(a, b)
    order = np.argsort(side, kind="stable")
    i, j = order[:-1], order[1:]
    ok = (side[i] == side[j]) & (np.einsum("ij,ij->i", n[tri[i]], n[tri[j]]) > CREASE)
    i, j = i[ok], j[ok]
    turned = a[i] != a[j]  # neighbours run along their common side in opposite directions
    joins = np.concatenate([ca[i], cb[i]]), np.concatenate([np.where(turned, cb[j], ca[j]), np.where(turned, ca[j], cb[j])])
    count, group = connected_components(coo_matrix((np.ones(len(joins[0]), np.int8), joins), (len(ca), len(ca))), False)
    N, at = np.zeros((count, 3)), np.zeros(count, np.int64)
    np.add.at(N, group, np.repeat(flat, 3, 0))
    at[group] = a
    T = group.reshape(-1, 3)
    return Geo(P[at], _units(N, P[at], T), T, np.zeros(len(T), int))


# ---------- the tree ----------

def _full(m):
    return np.vstack([np.reshape(np.asarray(m, float), (3, 4)), [0, 0, 0, 1]])


class Tree:
    def __init__(self, st, feats, looks, paint):
        self.looks, self.paint, self.geos = looks or {}, {}, {}
        for q in paint or ():
            look = q.get("look") or q.get("color")
            if look and (q.get("ref") or {}).get("f"):
                self.paint.setdefault(q["ref"]["f"], []).append((q["ref"], _look(look)))
        self.kids = self.walk(st, feats, "", lambda bid: bid, np.eye(4))

    def geo(self, key, make):
        if key not in self.geos:
            self.geos[key] = make()
        return self.geos[key]

    def look(self, bid):
        return _look(self.looks.get(bid) or self.looks.get(bid.split("/")[0]) or PLAIN)

    def body(self, name, b, bid, pre, M):
        """One body: its triangles where it was made, and its place. pre: how names inside this part begin in the whole model."""
        own, m, inside = kernel.rooted(b)
        geo = self.geo(own.key, lambda: of_body(own))
        if geo is None or not len(geo.T):
            return None
        start, coat = pre + (f"{inside}/" if inside else ""), {}
        if self.paint:
            back, named = np.linalg.inv(M @ _full(m)), {}
            for f, names in own.faces():
                for n in names:
                    named.setdefault(n, []).append(f)
            for n, hits in named.items():
                for ref, look in self.paint.get(start + n, ()):
                    p = ref.get("p") and (back @ [*ref["p"], 1])[:3].tolist()
                    f = kernel.pick_one(kernel.ranked(hits, kernel.face_center) if len(hits) > 1 else [(hits[0], 0, 1)], {**ref, "p": p}, kernel.face_center)
                    coat[own.map.FindIndex(f)] = look
        base = self.look(bid)
        for f in [f for f, q in coat.items() if q == base]:
            del coat[f]
        skins = [(base, None)] if not coat else [(base, tuple(sorted(set(geo.F.tolist()) - set(coat))))] + [(q, tuple(sorted(f for f in coat if coat[f] == q))) for q in dict.fromkeys(coat.values())]
        return Node(name, None if np.allclose(m, np.eye(4)[:3], atol=1e-12) else m.ravel().tolist(), geo, [s for s in skins if s[1] is None or s[1]])

    def walk(self, st, feats, pre, bid_of, M):
        """The nodes of a model or of one part of it. bid_of: what a body of it is called in the whole model."""
        feats = [f for f in feats if not f.get("suppressed")]
        parts, names, out, done = {f["id"]: f for f in feats if f["type"] == "part"}, {f["id"]: f.get("name") or f["id"] for f in feats}, [], set()
        for f in feats:
            fid, p = f["id"], f.get("params") or {}
            if f["type"] == "mesh":
                geo = self.geo(id(p.get("positions")), lambda: of_mesh(p.get("positions") or []))
                if geo:
                    out.append(Node(names[fid], None, geo, [(self.look(pre + fid), None)]))
            if f["type"] != "component" or fid not in st.comps:
                continue
            part, first = st.parts[p["part"]], next(iter(st.parts[p["part"]].bodies), None)
            local = lambda b, fid=fid, first=first: fid if b == first else f"{fid}/{b}"
            mine = {local(b): x for b, x in part.bodies.items()}
            whole = all(k in st.bodies and st.bodies[k].base and st.bodies[k].base[2] == fid and st.bodies[k].base[0] in (x, getattr(x, "hand", None)) for k, x in mine.items())
            m = [float(v) for v in p.get("m") or ONE]
            if whole:
                kids = self.walk(part, parts[p["part"]]["params"].get("features") or [], f"{pre}{fid}/", lambda b, local=local: bid_of(local(b)), M @ _full(m))
                done.update(mine)
            else:  # something in the assembly has changed it: what is left stands where it is
                m, kids = ONE, [self.body(names[fid], st.bodies[k], bid_of(k), pre, M) for k in mine if k in st.bodies]
                done.update(k for k in mine if k in st.bodies)
            kids = [k for k in kids if k]
            if not kids:
                continue
            node = Node(names[fid], m, kids=kids)
            if len(kids) == 1 and not kids[0].placed:  # a part of one body needs no node of its own inside
                one = kids[0]
                node = Node(names[fid], (_full(m) @ _full(one.m or ONE))[:3].ravel().tolist(), one.geo, one.skins)
                node.of = str(parts[p["part"]].get("name") or one.name)
            node.placed = True
            out.append(node)
        used = {}
        for bid, b in st.bodies.items():
            if bid not in done:
                name = names.get(bid) or names.get(bid.split("/")[0]) or bid
                used[name] = used.get(name, 0) + 1
                n = self.body(name if used[name] == 1 else f"{name} {used[name]}", b, bid_of(bid), pre, M)
                if n:
                    out.append(n)
        for n in out:
            if n.m and np.allclose(n.m, ONE, atol=1e-12):
                n.m = None
        return out


def _look(q):
    q = {**PLAIN, "name": q, "color": q} if isinstance(q, str) else {**PLAIN, **q}
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(q["color"])):
        q["color"] = PLAIN["color"]
    part = lambda k: round(min(1.0, max(0.0, float(q.get(k) or 0))), 4)
    return str(q["name"]), q["color"].lower(), part("metal"), part("rough"), part("coat"), round(1 - 0.72 * part("clear"), 4)  # as clear as in the realistic view


class Called:
    """What a look is called in the file: paints of several colours share a name in the program, not there."""

    def __init__(self):
        self.of = {}

    def __call__(self, look):
        return look[0] if self.of.setdefault(look[0], look) == look else f"{look[0]} {look[1]}"


def _linear(color):
    """Files want the amount of light, not the number in the picture."""
    v = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [round(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4, 5) for c in v]


def write(st, feats, fmt, looks=None, paint=(), title=None):
    kids = Tree(st, feats, looks, paint).kids
    if not kids:
        raise ValueError("Dışa aktarılacak gövde yok")
    return {"glb": glb, "usda": usda}[fmt](kids, title or "CADRUN")


def _split(node):
    """[(look, faces, triangles)] of a node; looks that no triangle has are left out."""
    for look, faces in node.skins:
        T = node.geo.T if faces is None else node.geo.T[np.isin(node.geo.F, faces)]
        if len(T):
            yield look, faces, T


# ---------- glTF ----------

def glb(kids, title):
    """glTF is in metres with y upwards; the turn and the scale stand on the root node, so the points keep our mm."""
    buf, views, accessors, meshes, nodes, materials = bytearray(), [], [], [], [], []
    points, mesh_at, look_at, called = {}, {}, {}, Called()

    def add(A, target, **acc):
        raw = A.tobytes()
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(raw), "target": target})
        buf.extend(raw + b"\0" * (-len(raw) % 4))
        accessors.append({"bufferView": len(views) - 1, "count": len(A), **acc})
        return len(accessors) - 1

    def material(look):
        if look not in look_at:
            _, color, metal, rough, coat, alpha = look
            m = {"name": called(look), "pbrMetallicRoughness": {"baseColorFactor": [*_linear(color), alpha], "metallicFactor": metal, "roughnessFactor": rough}, "doubleSided": True}
            if coat:
                m["extensions"] = {"KHR_materials_clearcoat": {"clearcoatFactor": coat, "clearcoatRoughnessFactor": 0.08}}
            if alpha < 1:
                m["alphaMode"] = "BLEND"
            materials.append(m)
            look_at[look] = len(materials) - 1
        return look_at[look]

    def mesh(node):
        g, key = node.geo, (id(node.geo), node.skins)
        if key not in mesh_at:
            if id(g) not in points:
                P, N = g.P.astype("<f4"), g.N.astype("<f4")
                points[id(g)] = {"POSITION": add(P, 34962, componentType=5126, type="VEC3", min=P.min(0).tolist(), max=P.max(0).tolist()), "NORMAL": add(N, 34962, componentType=5126, type="VEC3")}, {}
            at, cut = points[id(g)]
            small, prims = len(g.P) < 65535, []
            for look, faces, T in _split(node):
                if faces not in cut:
                    cut[faces] = add(T.astype("<u2" if small else "<u4").reshape(-1), 34963, componentType=5123 if small else 5125, type="SCALAR")
                prims.append({"attributes": at, "indices": cut[faces], "material": material(look)})
            meshes.append({"name": node.of, "primitives": prims})
            mesh_at[key] = len(meshes) - 1
        return mesh_at[key]

    def put(node):
        n = {"name": node.name}
        if node.m:
            n["matrix"] = _full(node.m).T.ravel().round(12).tolist()
        if node.geo:
            n["mesh"] = mesh(node)
        if node.kids:
            n["children"] = [put(k) for k in node.kids]
        nodes.append(n)
        return len(nodes) - 1

    h = math.sqrt(0.5)
    nodes.append({"name": title, "children": [put(k) for k in kids], "rotation": [-h, 0, 0, h], "scale": [0.001] * 3})
    doc = {"asset": {"version": "2.0", "generator": "CADRUN"}, "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": meshes, "materials": materials,
           "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buf)}], **({"extensionsUsed": ["KHR_materials_clearcoat"]} if any("extensions" in m for m in materials) else {})}
    j = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    j += b" " * (-len(j) % 4)
    return b"".join([struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(buf)), struct.pack("<I4s", len(j), b"JSON"), j, struct.pack("<I4s", len(buf), b"BIN\0"), bytes(buf)])


# ---------- OpenUSD ----------

def _quoted(s):
    return '"' + re.sub(r"[\x00-\x1f]", " ", str(s)).replace("\\", "\\\\").replace('"', '\\"') + '"'


class Names:
    """Names as USD allows them, each once among its neighbours."""
    LATIN = str.maketrans("çğıöşüÇĞİÖŞÜ", "cgiosuCGIOSU")

    def __init__(self, *taken):
        self.used = {t.lower() for t in taken}

    def __call__(self, s):
        base = re.sub(r"[^A-Za-z0-9_]+", "_", str(s).translate(self.LATIN)).strip("_") or "Part"
        base = base if not base[0].isdigit() else f"_{base}"
        name, k = base, 2
        while name.lower() in self.used:
            name, k = f"{base}_{k}", k + 1
        self.used.add(name.lower())
        return name


def _tuples(A, form):
    return "[" + ", ".join(map(form.__mod__, map(tuple, A.tolist()))) + "]"


def usda(kids, title):
    """In mm with z upwards, as the model is. Shapes stand once under Shapes and are referred to where they are placed."""
    root, looks, look_name, shapes, tree = Names()(title), {}, Names(), {}, []
    shape_name, called = Names(), Called()

    def shape(node):
        """The name of the triangles with the way they are split by looks, and the names of the pieces."""
        g, split = node.geo, list(_split(node))
        key = id(g), tuple(f for _, f, _ in split)
        if key not in shapes:
            name, order = shape_name(node.of), [T for _, _, T in split]
            T, text = np.vstack(order), [f'        def Mesh "{name}"', "        {"]
            text += ["            uniform token subdivisionScheme = \"none\"", "            uniform bool doubleSided = 1",
                     "            float3[] extent = " + _tuples(np.array([g.P.min(0), g.P.max(0)]), "(%.7g, %.7g, %.7g)"),
                     "            int[] faceVertexCounts = [" + ", ".join(["3"] * len(T)) + "]",
                     "            int[] faceVertexIndices = [" + ", ".join(map(str, T.reshape(-1).tolist())) + "]",
                     "            point3f[] points = " + _tuples(g.P, "(%.7g, %.7g, %.7g)"),
                     "            normal3f[] normals = " + _tuples(g.N, "(%.4g, %.4g, %.4g)") + " (\n                interpolation = \"vertex\"\n            )"]
            pieces, at = [], 0
            for k, part in enumerate(order if len(order) > 1 else []):
                pieces.append(f"Look{k + 1}")
                text += [f'            def GeomSubset "{pieces[-1]}"', "            {", '                uniform token elementType = "face"', '                uniform token familyName = "materialBind"',
                         "                int[] indices = [" + ", ".join(map(str, range(at, at + len(part)))) + "]", "            }"]
                at += len(part)
            shapes[key] = name, pieces, [*text, "        }"]
        return shapes[key][:2]

    def material(look):
        if look not in looks:
            looks[look] = look_name(called(look)), called(look)
        return f"</{root}/Looks/{looks[look][0]}>"

    def put(node, names, pad):
        name, head, body = names(node.name), [], []
        if node.name != name:
            head.append(f"displayName = {_quoted(node.name)}")
        if node.geo:
            (ref, pieces), used = shape(node), [look for look, *_ in _split(node)]
            head += ['prepend apiSchemas = ["MaterialBindingAPI"]', f"prepend references = </{root}/Shapes/{ref}>"]
            if pieces:
                for piece, look in zip(pieces, used):
                    body += [f'over "{piece}" (', '    prepend apiSchemas = ["MaterialBindingAPI"]', ")", "{", f"    rel material:binding = {material(look)}", "}"]
            else:
                body.append(f"rel material:binding = {material(used[0])}")
        if node.m:  # a mirrored place turns the winding by itself: "leftHanded" on top of it would show the part inside out
            rows = ", ".join("(" + ", ".join("%.12g" % v for v in r) + ")" for r in _full(node.m).T.round(12) + 0.0)
            body = [f"matrix4d xformOp:transform = ( {rows} )", 'uniform token[] xformOpOrder = ["xformOp:transform"]', *body]
        tree.append(f'{pad}def {"Mesh" if node.geo else "Xform"} "{name}"' + (" (" if head else ""))
        tree.extend(f"{pad}    {h}" for h in head)
        if head:
            tree.append(f"{pad})")
        tree.append(pad + "{")
        tree.extend(f"{pad}    {b}" for b in body)
        inner = Names()
        for k in node.kids:
            put(k, inner, pad + "    ")
        tree.append(pad + "}")

    names = Names("Looks", "Shapes")
    for k in kids:
        put(k, names, "    ")
    out = ["#usda 1.0", "(", f'    defaultPrim = "{root}"', "    metersPerUnit = 0.001", '    upAxis = "Z"', '    doc = "CADRUN"', ")", "",
           f'def Xform "{root}" (', f"    displayName = {_quoted(title)}", '    kind = "assembly"' if len(kids) > 1 else '    kind = "component"', ")", "{", '    def Scope "Looks"', "    {"]
    for (_, color, metal, rough, coat, alpha), (at, name) in looks.items():
        out += [f'        def Material "{at}" (', f"            displayName = {_quoted(name)}", "        )", "        {", f"            token outputs:surface.connect = </{root}/Looks/{at}/Surface.outputs:surface>", '            def Shader "Surface"', "            {",
                '                uniform token info:id = "UsdPreviewSurface"', "                color3f inputs:diffuseColor = (%.5g, %.5g, %.5g)" % tuple(_linear(color)), f"                float inputs:metallic = {metal:g}", f"                float inputs:roughness = {rough:g}",
                *([f"                float inputs:clearcoat = {coat:g}", "                float inputs:clearcoatRoughness = 0.08"] if coat else []), *([f"                float inputs:opacity = {alpha:g}"] if alpha < 1 else []),
                "                token outputs:surface", "            }", "        }"]
    out += ["    }", '    class "Shapes"', "    {"]
    for _, _, text in shapes.values():
        out += text
    return "\n".join([*out, "    }", *tree, "}", ""]).encode()
