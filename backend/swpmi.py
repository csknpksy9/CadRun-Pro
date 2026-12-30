"""Sizes, tolerances, datums and callouts that a SolidWorks part carries on its model (DimXpert and annotation views).

What they mean stands in the piece Contents/PMISemanticDataDB, an UnQLite database whose values are MessagePack; the letters
that SolidWorks draws, with their places, stand in Contents/DisplayLists; which faces they belong to is what cadmpeg reports
under the same names. Only what these say is taken over; an entry whose face is not found goes into the list without a place."""
import math
import re
import struct

import cadquery as cq
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface

import matdata
from embedded import SIGNS as NAMED
from embedded import num
from kernel import face_center

PAGE = 4096
WORDS = {"MOD-DIAM": "Ø", "MOD-DEG": "°", "MOD-PM": "±", "MOD-MC": " Ⓜ", "MOD-MMC": " Ⓜ", "MOD-LC": " Ⓛ", "MOD-LMC": " Ⓛ", "HOLE-DEPTH": "↧", "HOLE-SPOT": "⌴", "HOLE-SINK": "⌵"}
CODES = {"STRAIGHT": "⏤", "FLAT": "⏥", "CIRC": "○", "CYL": "⌭", "LPROF": "⌒", "SPROF": "⌓", "PARA": "∥", "PERP": "⊥", "ANGULAR": "∠", "ANG": "∠", "POSI": "⌖", "CONC": "◎", "SYMM": "⌯", "SRUN": "↗", "TRUN": "⌰"}


# ---------- the containers ----------

def unpacked(b, i=0, depth=0):
    """MessagePack → (value, where it ends)"""
    if depth > 40:
        raise ValueError("too deep")
    t = b[i]
    i += 1
    if t < 0x80:
        return t, i
    if t >= 0xE0:
        return t - 256, i
    if t in (0xC0, 0xC2, 0xC3):
        return {0xC0: None, 0xC2: False, 0xC3: True}[t], i

    def size(widths):
        w = widths[t]
        return int.from_bytes(b[i:i + w], "big"), i + w

    if t < 0xA0 or t in (0xDC, 0xDD, 0xDE, 0xDF):
        mapped = t < 0x90 or t >= 0xDE
        n, i = (t & 15, i) if t < 0xA0 else size({0xDC: 2, 0xDD: 4, 0xDE: 2, 0xDF: 4})
        out = []
        for _ in range(2 * n if mapped else n):
            v, i = unpacked(b, i, depth + 1)
            out.append(v)
        return (dict(zip(map(str, out[::2]), out[1::2])) if mapped else out), i
    if t < 0xC0 or t in (0xD9, 0xDA, 0xDB):
        n, i = (t & 31, i) if t < 0xC0 else size({0xD9: 1, 0xDA: 2, 0xDB: 4})
        return b[i:i + n].decode("utf-8", "replace"), i + n
    f = {0xCA: ">f", 0xCB: ">d", 0xCC: ">B", 0xCD: ">H", 0xCE: ">I", 0xCF: ">Q", 0xD0: ">b", 0xD1: ">h", 0xD2: ">i", 0xD3: ">q"}[t]
    return struct.unpack_from(f, b, i)[0], i + struct.calcsize(f)


def cells(b):
    """The values of an UnQLite file: its pages hold chains of cells, long ones go on in further pages"""
    if not b.startswith(b"unqlite"):
        return
    for p in range(PAGE, len(b) - PAGE + 1, PAGE):
        o, seen = struct.unpack_from(">H", b, p)[0], set()
        while 12 <= o < PAGE - 26 and o not in seen:
            seen.add(o)
            _, nk, nd, o2, more = struct.unpack_from(">IIQHQ", b, p + o)
            if not 0 < nk < 1000 or nd > len(b):
                break
            if not more:
                yield b[p + o + 26 + nk:p + o + 26 + nk + nd]
            else:
                raw, q, head = b"", more, 18
                while q and len(raw) < nk + nd and (q + 1) * PAGE <= len(b):
                    raw += b[q * PAGE + head:(q + 1) * PAGE]
                    q, head = struct.unpack_from(">Q", b, q * PAGE)[0], 8
                yield raw[nk:nk + nd]
            o = o2


def drawn(b):
    """What SolidWorks draws for each entry: { number: [(text, place in mm or None)] }"""
    out, now = {}, None
    for m in re.finditer(rb"\xff\xfe\xff([\x01-\xfe])", b):
        s = b[m.end():m.end() + 2 * m[1][0]].decode("utf-16-le", "replace")
        n = re.match(r"<objID=(\d+)>", s)
        if n:
            now = out.setdefault(int(n[1]), [])
        elif now is not None and m.start() >= 146:
            at, turn = struct.unpack_from("<3d", b, m.start() - 146), struct.unpack_from("<9d", b, m.start() - 117)
            fine = all(math.isfinite(v) and abs(v) < 1e4 for v in at) and all(math.isfinite(v) and abs(v) < 2 for v in turn) and all(
                abs(sum(turn[3 * i + k] ** 2 for k in range(3)) - 1) < 1e-6 for i in range(3))
            now.append((s, [round(v * 1000, 4) for v in at] if fine else None))
    return out


# ---------- what the entries say ----------

def _tol(q, turn):
    t, up, lo = q.get("tolType") or 0, q.get("maxVariation") or 0, q.get("minVariation") or 0
    up, lo = round(up * turn, 6), round(lo * turn, 6)
    if t == 1 or q.get("isBasic"):
        return {"t": "ted"}
    if q.get("isReferenceOnly"):
        return {"t": "ref"}
    if t == 4 and up:
        return {"t": "sym", "up": abs(up)}
    if t in (2, 3) and (up or lo):
        return {"t": "dev" if t == 2 else "lim", "up": up, "lo": lo}
    return None


def _said(v, tol, unit=""):
    t = (tol or {}).get("t")
    s = num(v) + unit
    if t == "sym":
        return f"{s} ±{num(tol['up'])}{unit}"
    if t in ("dev", "lim"):
        return s + " " + "/".join(("+" if x > 0 else "") + num(x) + unit for x in (tol["up"], tol["lo"]))
    return f"[{s}]" if t == "ted" else f"({s})" if t == "ref" else s


def _plain(s):
    s = re.sub(r"<COUNT=[^>]*>", "", s)
    return re.sub(r"<([^<>]+)>", lambda m: WORDS.get(m[1].strip(), ""), s)


def _size(r):
    """A dimension → { k, v, tol, pre, suf } where one number is shown, always with its words as text"""
    items = [q for q in r.get("dimItems") or [] if isinstance(q, dict) and isinstance(q.get("value"), (int, float))]
    if not items:
        return None
    text, first, slots = (r.get("dimText") or "<DIM>").replace("\r", ""), None, 0
    for q in items:
        sub = str(q.get("dimSubType") or "")
        angle = "angle" in sub.lower() or "angular" in sub.lower()
        turn, unit = (180 / math.pi, "°") if angle else (1000, "")
        v, tol = round(q["value"] * turn, 6), _tol(q, turn)
        slot = next((s for s in (f"<{q.get('callOutVarName') or 'DIM'}>", "<DIM>") if s in text), None)
        if not slot:
            continue
        slots += 1
        if first is None:
            a, b = text.split(slot, 1)
            first = {"k": "angle" if angle else "dia" if "Diameter" in sub else "rad" if "Radius" in sub else "dist", "v": v, "tol": tol, "a": a, "b": b}
        text = text.replace(slot, "\1" + _said(v, tol, unit) + "\2", 1)
    text = re.sub(r"(\d+)\s*[xX] (?=\S)", r"\1× ", re.sub("[\1\2]", "", _plain(text))).strip()
    out = {"text": text}
    if slots == 1 and first and not re.search(r"<(?!MOD-DIAM|COUNT)", first["a"] + first["b"]):
        a, b = _plain(first["a"].replace("<MOD-DIAM>", "")), _plain(first["b"])
        a = re.sub(r"^R$", "", re.sub(r"(\d+)\s*[xX]\s*$", r"\1× ", a)).lstrip()
        out.update({"k": first["k"], "v": first["v"], **({"tol": first["tol"]} if first["tol"] else {}), **({"pre": a} if a.strip() else {}), **({"suf": b.strip()} if b.strip() else {})})
        if first["k"] in ("dia", "rad") and "Ø" not in text and "R" not in text:
            out["text"] = text.replace(num(first["v"]), ("Ø" if first["k"] == "dia" else "R") + num(first["v"]), 1)
    return out


def _signs(words):
    """The parts of a drawn frame: symbols stand there as two words"""
    out, i, W = [], 0, [w.strip() for w, _ in words]
    while i < len(W):
        if W[i] in ("MOD", "HOLE", "IGTOL") and i + 1 < len(W):
            out.append(f"{W[i]}-{W[i + 1]}")
            i += 1
        else:
            out.append(W[i])
        i += 1
    return out


def _frame(r, words, kind):
    f = r.get("frameInfo") or {}
    f = f[0] if isinstance(f, list) and f else f
    if not isinstance(f, dict):
        return None
    v = str(((f.get("frameTol1info") or {}).get("ToleranceRangeInfo") or {}).get("PrimaryToleranceValue") or "").strip()
    D = [str(((f.get(k) or {}).get("DatumDetail") or {}).get("DatumLetter") or "").strip() for k in ("primaryDatum", "secondaryDatum", "tertiaryDatum")]
    D, S = [d for d in D if d], _signs(words)
    at = next((i for i, s in enumerate(S) if s.startswith("IGTOL-")), None)
    sign = CODES.get(S[at][6:]) if at is not None else None
    sign = sign or NAMED.get(kind)
    if not sign or not v:
        return None
    v = v.replace(".", ",")
    if at is not None:  # signs of the tolerance and of its datums, as they are drawn
        left, i = list(D), -1
        for s in S[at + 1:]:
            if s.startswith("IGTOL-"):
                break
            if left and s == left[0]:
                left.pop(0)
                i += 1
            elif s == "MOD-DIAM" and i < 0:
                v = "Ø" + v
            elif WORDS.get(s) in (" Ⓜ", " Ⓛ"):
                if i < 0:
                    v += WORDS[s]
                else:
                    D[i] += WORDS[s]
                if not left:
                    break
    return {"c": sign, "v": v, "d": D}


def read(data, whole):
    """The entries of a part, without their faces: [{ k, ..., text, name, at }]"""
    got = dict(matdata.streams(data, lambda n: n in ("Contents/PMISemanticDataDB", "Contents/DisplayLists")))
    if "Contents/PMISemanticDataDB" not in got:
        return []
    words = drawn(got.get("Contents/DisplayLists", b""))
    kinds = {p.get("name"): ((p.get("definition") or {}).get("tolerance") or {}).get("kind") for p in ((whole or {}).get("model") or {}).get("pmi") or []}
    out = {}
    for raw in cells(got["Contents/PMISemanticDataDB"]):
        try:
            r = unpacked(raw)[0]
        except (ValueError, IndexError, KeyError, struct.error):
            continue
        # what the features of the part are made with stands here too, without a name
        name = isinstance(r, dict) and next((r[k] for k in ("dimName", "datumName", "gtolName") if r.get(k)), None)
        if not name or r.get("supressState") or name in out:
            continue
        n = re.match(r"<objID=(\d+)>", str(r.get("iDString") or ""))
        mine = words.get(int(n[1]), []) if n else []
        if r.get("datumName"):
            e = {"k": "datum", "letter": str(r["label"]), "text": str(r["label"])} if r.get("label") else None
        elif r.get("gtolName"):
            row = _frame(r, mine, kinds.get(name))
            e = {"k": "gtol", "rows": [row], "text": " ".join([row["c"], row["v"], *row["d"]])} if row else None
        else:
            e = _size(r)
        if e:
            at = next((p for _, p in mine if p), None)
            out[name] = {**e, "name": name, **({"at": at} if at else {})}
    return list(out.values())


# ---------- on which faces ----------

class Faces:
    """The faces of the file, found again on the body that came from it"""

    def __init__(self, whole, body):
        g = (whole or {}).get("geometry") or {}
        self.by = {k: {x["id"]: x for x in g.get(k) or []} for k in ("faces", "loops", "coedges", "edges", "vertices", "points", "surfaces")}
        self.targets = {}
        for p in ((whole or {}).get("model") or {}).get("pmi") or []:
            ids = [f for t in p.get("targets") or [] if (f := (t.get("entity") or {}).get("face")) in self.by["faces"]]
            self.targets.setdefault(p.get("name"), list(dict.fromkeys(ids)))
        self.body, self.found, self.ours = body, {}, []
        for f in cq.Shape.cast(body.shape).Faces():
            names = body.names_of(f.wrapped)
            if names:
                self.ours.append((f, names[0], f.geomType(), [BRep_Tool.Pnt_s(v.wrapped) for v in f.Vertices()]))

    def corners(self, fid):
        by, out = self.by, {}
        l = by["faces"][fid].get("loops") or {}
        for i in l.get("loops") or [x for x in (l.get("outer"), *l.get("inner", [])) if x]:
            for c in ((by["loops"].get(i) or {}).get("boundary") or {}).get("coedges") or []:
                e = by["edges"].get((by["coedges"].get(c) or {}).get("edge")) or {}
                ends = e.get("ends") or e
                for v in (ends.values() if isinstance(ends, dict) else ends):
                    if isinstance(v, str) and v in by["vertices"]:
                        out[v] = by["points"][by["vertices"][v]["point"]]["position"]
        return [(p["x"], p["y"], p["z"]) for p in out.values()]

    def surface(self, fid):
        s = ((self.by["surfaces"].get(self.by["faces"][fid].get("surface")) or {}).get("geometry") or {})
        s = s.get("value") if s.get("kind") == "solved" else s
        return s or {}

    def find(self, fid):
        """→ (face, name) of the body; the corners tell it, its form and radius make sure"""
        if fid not in self.found:
            P, s, best = self.corners(fid), self.surface(fid), None
            form = str(s.get("kind", "")).upper()
            for f, name, kind, V in self.ours:
                if form in ("PLANE", "CYLINDER", "CONE", "SPHERE", "TORUS") and kind != form or form == "CYLINDER" and abs(_radius(f) - s.get("radius", 0)) > 1e-3:
                    continue
                far = [min((math.dist(p, (q.X(), q.Y(), q.Z())) for q in V), default=9e9) for p in P]
                if far and max(far) < 5e-3 and (best is None or abs(len(V) - len(P)) < best[0]):
                    best = (abs(len(V) - len(P)), f, name)
            self.found[fid] = best and best[1:]
        return self.found[fid]

    def of(self, name):
        got = [q for f in self.targets.get(name, []) if (q := self.find(f))]
        return list({n: (f, n) for f, n in got}.values())


def _radius(f):
    return BRepAdaptor_Surface(f.wrapped).Cylinder().Radius() if f.geomType() == "CYLINDER" else 0


def _agrees(e, F):
    """Whether the model has the size that the entry names, so that it can be shown as one"""
    if e.get("k") in ("dia", "rad"):
        return all(abs(_radius(f) * (2 if e["k"] == "dia" else 1) - e["v"]) < 2e-3 for f, _ in F)
    if len(F) != 2 or any(f.geomType() != "PLANE" for f, _ in F):
        return False
    a, b = (f.normalAt() for f, _ in F)
    if e.get("k") == "angle":
        t = math.degrees(a.getAngle(b))
        return min(abs(t - e["v"]), abs(180 - t - e["v"])) < 1e-2
    return e.get("k") == "dist" and a.cross(b).Length < 1e-6 and abs(abs((F[0][0].Center() - F[1][0].Center()).dot(a)) - e["v"]) < 2e-3


def attached(entries, whole, body):
    """→ (entries on faces of the body, as gdt.attached gives them; [(k, text)] of those without a face)"""
    out, rest = [], []
    if not entries:
        return out, rest
    faces, box = Faces(whole, body), cq.Shape.cast(body.shape).BoundingBox()
    far = 0.1 * box.DiagonalLength
    for i, e in enumerate(entries):
        F = faces.of(e["name"])
        round_ = [q for q in F if q[0].geomType() == "CYLINDER"]
        if e.get("k") in ("dia", "rad") or e.get("k") is None and round_:  # the flat faces beside a hole are named with it
            F = round_
        if not F:
            rest.append((e.get("k") or "dist", e["text"]))
            continue
        spots = [(n, [round(float(v), 4) for v in face_center(f.wrapped)]) for f, n in F]
        at = e.get("at") or [spots[0][1][0] + far, spots[0][1][1] - far, box.zmax + far * (1 + 0.5 * (i % 5))]
        size = e.get("k") in ("dia", "rad", "dist", "angle")
        if not size or e["k"] in ("dia", "rad"):
            spots.sort(key=lambda q: math.dist(q[1], at))  # the line goes to the nearest of equal holes
        refs = [{"f": n, "i": 0, "n": 1, "p": p} for n, p in spots]
        if e.get("k") in ("datum", "gtol") or size and _agrees(e, F):
            q = {k: v for k, v in e.items() if k not in ("text", "name")}
        else:
            q = {"k": "note", "text": e["text"]}
        out.append({"id": f"m{i}", **q, "refs": refs, "on": refs[0]["p"], "at": at})
    return out, rest
