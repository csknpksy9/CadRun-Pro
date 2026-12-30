"""Sizes and tolerances of SolidWorks parts, from files made up here."""
import os
import struct
import sys

import cadquery as cq

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import kernel  # noqa: E402
import swpmi  # noqa: E402
from test_matdata import sldprt  # noqa: E402


def pack(v):
    if isinstance(v, bool):
        return b"\xc3" if v else b"\xc2"
    if isinstance(v, int):
        return bytes([v]) if v < 128 else b"\xce" + struct.pack(">I", v)
    if isinstance(v, float):
        return b"\xcb" + struct.pack(">d", v)
    if isinstance(v, str):
        s = v.encode()
        return b"\xda" + struct.pack(">H", len(s)) + s
    if isinstance(v, list):
        return bytes([0x90 | len(v)]) + b"".join(map(pack, v))
    return b"\xde" + struct.pack(">H", len(v)) + b"".join(pack(k) + pack(x) for k, x in v.items())


def unqlite(records):
    """Two on a page in one chain; one that is too long goes on in pages of its own"""
    pages = [b"unqlite".ljust(4096, b"\0")]
    for i in range(0, len(records), 2):
        page, o, more = bytearray(4096), 12, []
        struct.pack_into(">H", page, 0, 12)
        for j, r in enumerate(records[i:i + 2]):
            key, d, last = b"k%d" % (i + j), pack(r), j == 1 or i + j + 1 == len(records)
            if len(d) > 1500:
                raw, first = key + d, len(pages) + 1 + len(more)
                parts = [raw[:4096 - 18]] + [raw[k:k + 4088] for k in range(4096 - 18, len(raw), 4088)]
                more += [(struct.pack(">Q", first + n + 1 if n + 1 < len(parts) else 0) + (b"" if n else bytes(10)) + p).ljust(4096, b"\0") for n, p in enumerate(parts)]
                struct.pack_into(">IIQHQ", page, o, 0, len(key), len(d), 0 if last else o + 26, first)
                o += 26
            else:
                struct.pack_into(">IIQHQ", page, o, 0, len(key), len(d), 0 if last else o + 26 + len(key) + len(d), 0)
                page[o + 26:o + 26 + len(key) + len(d)] = key + d
                o += 26 + len(key) + len(d)
        pages += [bytes(page), *more]
    return b"".join(pages)


def word(s):
    return b"\xff\xfe\xff" + bytes([len(s)]) + s.encode("utf-16-le")


def shown(n, *words):
    """Texts as they are drawn: the first with its place"""
    at = lambda p: struct.pack("<3d", *p) + bytes(5) + struct.pack("<9d", 1, 0, 0, 0, 1, 0, 0, 0, 1) + bytes(45)
    return word(f"<objID={n}><config Name=x>") + b"".join((at(p) if p else b"") + word(s) for s, p in words)


def dim(name, n, text, *items):
    return {"annoType": 1, "dimName": name, "dimText": text, "iDString": f"<objID={n}>", "supressState": False, "dimItems": list(items)}


DIA = {"dimSubType": "Diameter", "value": 0.008, "tolType": 4, "maxVariation": 0.0001, "minVariation": 0.0001}
FILE = sldprt(
    Contents__PMISemanticDataDB=unqlite([
        {"annoType": 1, "cadText": "D1@Sketch1", "dimItems": [DIA]},  # what the part is drawn with
        dim("Hole", 5, "2x <MOD-DIAM><DIM> THRU", DIA),
        {**dim("Thread", 6, "M8 <HOLE-DEPTH><sft_holeDep>", {**DIA, "callOutVarName": "sft_holeDia", "tolType": 0},
               {"dimSubType": "Depth", "callOutVarName": "sft_holeDep", "value": 0.02, "tolType": 2, "maxVariation": 0.0002, "minVariation": -0.0001}), "filler": "x" * 9000},
        dim("Width", 7, "", {"dimSubType": "Linear", "value": 0.04, "isBasic": True}),
        {"annoType": 6, "datumName": "Dat", "label": "A", "iDString": "<objID=8>"},
        {"annoType": 3, "gtolName": "Pos", "iDString": "<objID=9>", "frameInfo": {"frameTol1info": {"ToleranceRangeInfo": {"PrimaryToleranceValue": "0.2"}}, "primaryDatum": {"DatumDetail": {"DatumLetter": "A"}}}},
        dim("Gone", 10, "<DIM>", DIA),
        {**dim("Off", 11, "<DIM>", DIA), "supressState": True}]),
    Contents__DisplayLists=shown(5, ("2x ", (0.05, 0.06, 0.07))) + shown(9, ("IGTOL", (0, 0, 0.09)), ("POSI", None), ("MOD", None), ("DIAM", None), ("0.2", None), ("MOD", None), ("MMC", None), ("A", None)))


def model():
    """A plate with two holes, and how cadmpeg tells of it"""
    s = cq.Workplane("XY").box(40, 20, 10).faces(">Z").workplane().pushPoints([(-10, 0), (10, 0)]).hole(8)
    faces, out, names = s.faces().vals(), {k: [] for k in ("faces", "loops", "coedges", "edges", "vertices", "points", "surfaces")}, {}
    for i, f in enumerate(faces):
        ids = []
        for j, v in enumerate(f.Vertices()):
            k = f"{i}.{j}"
            out["points"].append({"id": f"p{k}", "position": dict(zip("xyz", v.toTuple()))})
            out["vertices"].append({"id": f"v{k}", "point": f"p{k}"})
            out["edges"].append({"id": f"e{k}", "ends": {"start": f"v{k}", "end": f"v{k}"}})
            out["coedges"].append({"id": f"c{k}", "edge": f"e{k}"})
            ids.append(f"c{k}")
        out["loops"].append({"id": f"l{i}", "boundary": {"coedges": ids}})
        round_ = f.geomType() == "CYLINDER"
        out["surfaces"].append({"id": f"s{i}", "geometry": {"kind": "solved", "value": {"kind": f.geomType().lower(), **({"radius": 4} if round_ else {})}}})
        out["faces"].append({"id": f"f{i}", "surface": f"s{i}", "loops": {"loops": [f"l{i}"]}})
        c, n = f.Center(), f.normalAt()
        names[f"f{i}"] = "hole" if round_ else ("x" if abs(n.x) > 0.5 else "top" if n.z > 0.5 else "")
    of = lambda *k: [{"entity": {"face": f}} for f, n in names.items() if n in k]
    pmi = [{"name": "Hole", "targets": of("hole", "top")}, {"name": "Thread", "targets": of("hole")[:1]}, {"name": "Width", "targets": of("x")}, {"name": "Dat", "targets": of("top")}, {"name": "Pos", "targets": of("hole")}]
    return s.val().wrapped, {"geometry": out, "model": {"pmi": pmi}}


def test_read_and_attached():
    shape, whole = model()
    got = swpmi.read(FILE, whole)
    assert [e["name"] for e in got] == ["Hole", "Thread", "Width", "Dat", "Pos", "Gone"]
    out, rest = swpmi.attached(got, whole, kernel.Body(shape, fid="i1"))
    hole, thread, width, datum, frame = out
    assert (hole["k"], hole["v"], hole["tol"], hole["pre"], hole["suf"], hole["at"]) == ("dia", 8, {"t": "sym", "up": 0.1}, "2× ", "THRU", [50, 60, 70])
    assert len(hole["refs"]) == 2 and hole["refs"][0]["p"][0] > 0  # the plane beside is left out, the nearer hole comes first
    assert (thread["k"], thread["text"], len(thread["refs"])) == ("note", "M8 ↧20 +0,2/-0,1", 1)
    assert (width["k"], width["v"], width["tol"], len(width["refs"])) == ("dist", 40, {"t": "ted"}, 2)
    assert (datum["k"], datum["letter"]) == ("datum", "A") and frame["rows"] == [{"c": "⌖", "v": "Ø0,2 Ⓜ", "d": ["A"]}]
    assert rest == [("dia", "Ø8 ±0,1")]  # nothing says on which face


def test_a_size_that_the_model_does_not_have_stays_a_text():
    shape, whole = model()
    e = {"k": "dia", "v": 9, "text": "Ø9", "name": "Hole"}
    assert swpmi.attached([e], whole, kernel.Body(shape, fid="i1"))[0][0]["k"] == "note"


def test_other_files():
    assert swpmi.read(sldprt(docProps__x_xml=b"<a/>"), None) == []
    assert swpmi.read(sldprt(Contents__PMISemanticDataDB=b"unqlite" + bytes(9000)), None) == []
    assert swpmi.read(sldprt(Contents__PMISemanticDataDB=b"\xff" * 9000), None) == []
