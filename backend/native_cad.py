"""Files of SolidWorks, CATIA, NX and other closed programs, read through the cadmpeg program (Apache-2.0,
https://crates.io/crates/cadmpeg), which turns them into STEP.

A part becomes the parts of its STEP file. An assembly file says which part files stand where. SolidWorks puts parts that
were never saved as files of their own inside the assembly; all other part files have to come along with it."""
import io
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import zlib
from pathlib import Path

import cadquery as cq
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.ShapeFix import ShapeFix_Shape

import catproduct
import embedded
import exchange
import kernel
import matdata
import native_display
import native_mend
import swpmi

PARTS = ("sldprt", "catpart", "prt", "ipt", "par", "psm", "3dm", "x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab", "skp", "shapr", "ad_prt", "ad_smp", "ics", "pvz")
ASSEMBLIES = ("sldasm", "iam", "asm", "catproduct")
EXT = PARTS + ASSEMBLIES
MAY_HOLD_PARTS = ASSEMBLIES + ("prt",)  # NX calls its parts and its assemblies the same
RENAMED = {"xmt_txt": "x_t", "xmt_bin": "x_b"}
SECONDS = 300
EXE = "cadmpeg.exe" if os.name == "nt" else "cadmpeg"


def program():
    at = os.environ.get("CADMPEG") or shutil.which(EXE)
    beside = Path(__file__).parent / "bin" / EXE
    return at or (str(beside) if beside.exists() else None)


VERSION = re.compile(r"(\.(?:prt|asm))\.(\d+)$", re.I)


def plain(name):
    """The name without the number that Creo puts behind it at every save: part.prt.3"""
    return VERSION.sub(r"\1", name)


def newest(files):
    """Of the saves of one Creo file only the last one, under its plain name; a file without a number is the newest"""
    out = {}
    for n, d in files:
        m = VERSION.search(n)
        at = (base(plain(n)).lower(), d[:5] == b"#UGC:") if m else n
        if at not in out or m and int(m[2]) > out[at][0]:
            out[at] = (int(m[2]) if m else 0, plain(n), d)
    return [(n, d) for _, n, d in out.values()]


def ext_of(name):
    return plain(name).rsplit(".", 1)[-1].lower()


def base(path):
    """The file name in a path of any system"""
    return path.replace("\\", "/").rsplit("/", 1)[-1]


def stem(name):
    return plain(base(name)).rsplit(".", 1)[0]


def inside(data):
    """The parts and sub-assemblies that a SolidWorks assembly carries in itself: [(name, bytes)]"""
    return list({base(n): body for n, body in matdata.streams(data, lambda n: ext_of(n) in ("sldprt", "sldasm"), exchange.UNPACKED)}.items())


def _run(*args):
    exe = program()
    if not exe:
        raise ValueError("bu dosyaları okuyan ek program (cadmpeg) kurulu değil")
    try:
        r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=SECONDS,
                           stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        raise ValueError(f"dosya {SECONDS // 60} dakikada okunamadı")
    return r


def _store(folder, name, data):
    ext = ext_of(name)
    path = os.path.join(folder, f"in{len(os.listdir(folder))}.{RENAMED.get(ext, ext)}")
    with open(path, "wb") as fh:
        fh.write(data)
    return path


XB = b"""**ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz**************************
**PARASOLID !"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789**************************
**PART1;
MC=unknown;
APPL=unknown;
FORMAT=binary;
GUISE=transmit;
**PART2;
SCH=%s;
USFLD_SIZE=0;
**PART3;
**END_OF_HEADER*****************************************************************
"""


def parasolid(data):
    """The shapes that a SolidWorks part keeps in the form of its geometry kernel, each as a Parasolid file: [[file, ...], ...], the
    most promising set first: the part as a whole (one for each configuration), then its bodies one by one"""
    sets, bodies = [], []
    for name, b in sorted(matdata.streams(data, lambda n: re.search(r"Config-\d+(-Partition|-FeatureBodies/LocalBodies)$", n), exchange.UNPACKED)):
        for m in re.finditer(rb"x[\x01\x5e\x9c\xda]", b) if b[:2] != b"PS" else [None]:
            try:
                x = b if m is None else zlib.decompressobj().decompress(b[m.start():], exchange.UNPACKED)
            except zlib.error:
                continue
            schema = re.search(rb"SCH_\w+", x[:200])
            if x[:2] != b"PS" or not schema or b"(deltas)" in x[:80]:
                continue
            if name.endswith("-Partition"):
                sets.append([XB.replace(b"%s", schema[0]) + x])
            else:
                bodies.append(XB.replace(b"%s", schema[0]) + x)
    return sets + ([bodies] if bodies else [])


def _kernel(folder, name, data):
    """The bodies of a SolidWorks part straight from its Parasolid data → ([{ name, brep }], whether something was left out), or None"""
    for files in parasolid(data):
        out, lost = [], False
        for x in files:
            try:
                step, some, _ = _step(_store(folder, "a.x_b", x), name)
                out += [{**b, "name": None} for b in exchange.flattened(exchange.import_assembly(step, "stp"))]
            except ValueError:
                lost = True
                continue
            lost = lost or some
        if out:
            return out, lost
    return None


def _year(data):
    v = matdata.saved_with(data)
    return f" SolidWorks {v} ile kaydedilmiş." if v else ""


def _step(path, name):
    """→ (STEP bytes, whether something of the shape was left out, what cadmpeg reports)"""
    out, report = path + ".stp", path + ".json"
    r = _run("convert", path, "-o", out, "--reject-empty", "--report", report)
    if r.returncode or not os.path.exists(out):
        raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
    with open(report, encoding="utf-8") as fh:
        rep = json.load(fh)
    lost = [l for k in ("decode_report", "export") for l in (rep.get(k) or {}).get("losses", []) if l.get("severity") in ("error", "blocking")
            # it says of every part of newer SolidWorks versions that a graphics body was left out, also where there is none
            and l["code"].get("kind", "").startswith(("geometry", "topology")) and "mesh-body" not in str(l["code"])]
    with open(out, "rb") as fh:
        return fh.read(), bool(lost or native_mend.omitted(rep)), rep


class Reader:
    def __init__(self, folder, files):
        self.folder = folder
        self.files = {base(n).lower(): (base(n), d) for n, d in files}
        self.given = set(self.files)
        for name, data in list(self.files.values()):
            if data[8:].find(matdata.BLOCK, 0, 64) >= 0 or data[:8] == matdata.OLE and ext_of(name) == "sldasm":
                for n, d in inside(data):
                    self.files.setdefault(n.lower(), (n, d))
        self.asm = exchange.Assembly("")
        self.trees, self.parts, self.used, self.said, self.guessed = {}, {}, set(), {}, {}
        self.missing, self.unread, self.partial, self.open, self.second, self.configs = set(), set(), set(), set(), set(), {}

    # ---------- part files ----------
    def part(self, key):
        """The part of our own for a part file; None if it cannot be read"""
        if key in self.parts:
            return self.parts[key]
        name, data = self.files[key]
        self.used.add(key)
        self.parts[key] = None
        self.asm.fmt = ext_of(name).upper()
        path = _store(self.folder, name, data)
        says, drawn = self.said.pop(key, None), None
        try:
            step, lost, rep = _step(path, name)
            try:
                got = exchange.import_assembly(step, "stp")
            except ValueError:  # read, but without a single surface
                raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
            bodies = exchange.flattened(got)
        except ValueError as e:
            if ext_of(name) not in ("catpart", "sldprt"):
                raise
            found = _kernel(self.folder, name, data) if ext_of(name) == "sldprt" else None
            says = _dump(path)
            drawn = _displayed(data, says) if ext_of(name) == "catpart" else None
            if found:
                self.second.add(name)
            elif ext_of(name) == "sldprt":
                raise e if not str(e).startswith(name) else ValueError(f"{name}: içindeki geometri okunamadı.{_year(data)} Kendi programında STEP olarak kaydedip onu açın")
            elif drawn is None:
                if _only_drawn(says):
                    raise ValueError(f"{name}: içinde okunabilen bir katı ya da yüzey yok. Dosyada yalnızca taslak varsa: CATIA taslakları henüz okunamıyor")
                raise
            bodies, lost = found or ([], False)
            got, rep = {"parts": {}, "components": []}, {}
        shapes, whole = [], True
        for b in bodies:
            s, sound = checked(b["brep"])
            whole = whole and sound
            shapes.append((b["name"], s))
        says = says or _dump(path)
        if ext_of(name) == "catpart" and drawn is None and (not whole or lost):
            drawn = _displayed(data, says)
        if drawn is not None:
            shapes, whole, lost = [(None, x.wrapped) for x in native_mend.pieces(drawn)], True, False
        elif ext_of(name) in ("prt", "catpart") and (not whole or native_mend.omitted(rep)):
            try:
                better = _mended((says or {}).get("geometry"), [cq.Shape.importBrep(io.BytesIO(b["brep"].encode())) for b in bodies], rep)
            except Exception:  # what the file says may not fit together; then the part stays as it was
                logging.getLogger(__name__).exception("mending %s", ext_of(name))
                better = None
            if better:
                shape, all_there, guessed = better
                if guessed:
                    self.guessed[name] = guessed
                shapes, whole, lost = [(None, x.wrapped) for x in native_mend.pieces(shape)], _whole(shape), lost and not all_there
        if lost:
            self.partial.add(name)
        if not whole:
            self.open.add(name)
        colors = {p.get("color") for p in got["parts"].values()} - {None}
        feats = []
        for n, s in shapes:
            self.asm.n += 1
            feats.append({"id": f"i{self.asm.n}", "type": "imported", "name": stem(name) if len(shapes) == 1 or not n or n.startswith("cadmpeg") else n,
                          "params": {"brep": exchange.brep_text(s), "format": self.asm.fmt}, "suppressed": False})
        self.parts[key] = pid = self.asm.part(stem(name), feats, colors.pop() if len(colors) == 1 else None)
        # sizes and tolerances that the file ties to faces come with the STEP; everything else that it says is read apart
        only = next(iter(got["parts"].values())) if len(got["parts"]) == 1 else {}
        pmi = _moved(only.get("pmi"), only["features"][0]["id"], feats[0]["id"], shapes[0][1]) if len(shapes) == 1 and only.get("pmi") else []
        rest, own = [], []
        if ext_of(name) == "sldprt":
            try:
                own = swpmi.read(data, says)
                if own and len(shapes) == 1:
                    pmi, rest = swpmi.attached(own, says, kernel.Body(shapes[0][1], fid=feats[0]["id"]))
                else:
                    rest = [(e.get("k") or "dist", e["text"]) for e in own]
            except Exception:  # the form of these pieces is not published
                logging.getLogger(__name__).exception("sizes and tolerances of a sldprt")
                own = []
        if pmi:
            self.asm.parts[pid]["pmi"] = pmi
        try:
            # what SolidWorks itself says of its sizes stands above what cadmpeg makes of them
            info = embedded.native(ext_of(name), data, {**says, "model": {**(says.get("model") or {}), "pmi": []}} if own and says else says, embedded.known(pmi))
            if rest:
                info["tols"] = [{"k": k, "t": t} for k, t in rest] + info.get("tols", [])
        except Exception:  # what stands beside the shape may be of any form; the shape counts
            logging.getLogger(__name__).exception("properties of %s", ext_of(name))
            info = {}
        if info:
            self.asm.parts[pid]["info"] = info
        return self.parts[key]

    # ---------- assembly files ----------
    def tree(self, key):
        """What an assembly file says: { root, defs, occs }; None where it places nothing"""
        if key not in self.trees:
            name, data = self.files[key]
            path = _store(self.folder, name, data)
            out = path + ".cadir.json"
            self.trees[key] = None
            if ext_of(name) == "catproduct":
                self.trees[key] = _catia(catproduct.read(data), catproduct.links(data))
                return self.trees[key]
            r = _run("dump", path, "-o", out)
            if r.returncode == 0 and os.path.exists(out):
                with open(out, encoding="utf-8") as fh:
                    whole = json.load(fh)
                model = whole.get("model") or {}
                if ext_of(name) == "prt":  # an NX file may be a part or an assembly; reading a part's shape needs the rest of this
                    self.said[key] = whole
                os.remove(out)
                defs, occs = ({x["id"]: x for x in model.get(k) or []} for k in ("product_definitions", "occurrences"))
                root = next((d for d in defs.values() if d["storage"]["kind"] == "file" and d.get("occurrences")), None)
                if occs and root:
                    self.trees[key] = {"root": root, "defs": defs, "occs": occs}
        return self.trees[key]

    def file_of(self, definition, occ):
        """The file name a definition stands for, and its key among the files that came along"""
        doc = definition["storage"]
        path = doc.get("path") or doc.get("document", {}).get("path")
        names = [base(path)] if path else [n for n in (definition.get("source_name"), definition.get("label"), occ.get("name"), *definition.get("also", [])) if n]
        for n in names:
            for k in (n.lower(), *(f"{n.lower()}.{x}" for x in ("prt", "asm", "catpart", "catproduct"))):
                if k in self.files:
                    return self.files[k][0], k
        plain = lambda k: re.sub(r"[ _+]+", "_", k.lower())  # on their way through the internet names lose their spaces
        for n in names:
            near = [k for k in self.files if plain(k) == plain(n)]
            if len(near) == 1:
                return self.files[near[0]][0], near[0]
        # Pack and Go gives the copies of library parts their configuration's name too: "M12x40_<configuration>.sldprt"
        for n in names:
            near = [k for k in self.files if ext_of(k) == ext_of(n) and k.startswith(stem(n).lower() + "_")]
            if len(near) > 1 and doc.get("object"):
                near = [k for k in near if doc["object"].lower() in k]
            if len(near) == 1:
                return self.files[near[0]][0], near[0]
        return names[0] if names else "?", None

    def named(self, key):
        """The other files this assembly names"""
        t = self.tree(key)
        return {k for o in t["occs"].values() if (k := self.file_of(t["defs"][o["prototype"]], o)[1])} - {key} if t else set()

    def components(self, key, busy=()):
        t = self.tree(key)
        self.used.add(key)
        return self._inside(t, t["root"], (*busy, key), {})

    def _inside(self, t, definition, busy, seen):
        out = []
        for oid in definition.get("occurrences") or []:
            occ = t["occs"][oid]
            if occ.get("suppressed"):
                continue
            d, name = t["defs"][occ["prototype"]], occ.get("name")
            if d["id"] not in seen:
                seen[d["id"]] = None
                seen[d["id"]] = self._entry(t, d, occ, busy, seen)
            if seen[d["id"]]:
                c = self.asm.component(seen[d["id"]], matrix(occ.get("transform")), name)
                if occ.get("visible") is False:
                    c["suppressed"] = True
                out.append(c)
        return out

    def _entry(self, t, d, occ, busy, seen):
        file, key = self.file_of(d, occ)
        if d.get("occurrences"):  # a sub-assembly whose contents stand in this same file
            if key:
                self.used.add(key)
            kids = self._inside(t, d, busy, seen)
            return self.asm.part(stem(file), kids) if kids else None
        if not key:
            self.missing.add(file)
            return None
        if key in busy:
            return None
        if ext_of(key) in MAY_HOLD_PARTS and self.tree(key):
            kids = self.components(key, busy)
            return self.asm.part(stem(file), kids) if kids else None
        config = d["storage"].get("object")
        if config:
            self.configs.setdefault(file, set()).add(config)
        try:
            return self.part(key)
        except ValueError:
            self.unread.add(file)
            return None

    def notes(self):
        def some(names):
            names = sorted(names)
            return ", ".join(names[:8]) + (f" ve {len(names) - 8} dosya daha" if len(names) > 8 else "")
        out = []
        if any(self.files[k][1][:5] == b"#UGC:" for k in self.used if k in self.files and (self.files[k][0] in self.partial or self.files[k][0] in self.open)):
            out.append("Creo dosyalarının okunması henüz eksik: gelen yüzeyler ölçüsünde ve yerindedir, eksikler olabilir. Tamamı için Creo'da STEP olarak kaydedip onu açın")
        if self.missing:
            out.append(f"{len(self.missing)} parçanın dosyası verilmedi: {some(self.missing)}. Montajla parça dosyalarını birlikte seçin ya da hepsini bir ZIP'e koyun")
        if self.unread:
            out.append(f"{len(self.unread)} parça okunamadı: {some(self.unread)}")
        if self.partial:
            out.append(f"Bazı yüzeyler eksik olabilir: {some(self.partial)}")
        for name, n in sorted(self.guessed.items()):
            out.append(f"{name}: dosyada okunamayan {n} yüzey, çevresindeki kenarlardan hesaplandı. Ölçü almadan önce kontrol edin")
        if self.second:
            out.append(f"Dosyanın sürümü tam tanınmadı, katı içindeki Parasolid verisinden okundu: {some(self.second)}. Son yapılan değişiklik eksik olabilir, ölçü almadan önce kontrol edin")
        if self.open:
            out.append(f"Kapalı bir katı olarak okunamadı: {some(self.open)}")
        several = [f for f, c in self.configs.items() if len(c) > 1]
        if several:
            out.append(f"Birden çok konfigürasyonla kullanılan parçalar tek biçimle geldi: {some(several)}")
        return out


def _catia(placed, links=()):
    """What a CATProduct says in the form cadmpeg gives other assemblies"""
    if not placed:
        return None
    files = catproduct.files(placed, list(links)) or [None] * len(placed)
    keys = [(p, f) for (p, _, _), f in zip(placed, files)]
    ids = {k: f"part{i}" for i, k in enumerate(dict.fromkeys(keys))}
    # one of two names is the part's: CATIA writes the part number, and people often name the instance after the file
    defs = {i: {"id": i, "storage": {"kind": "external"}, "source_name": f or f"{n}.CATPart", "label": n if keys.count((n, f)) == sum(p == n for p, _ in keys) else None,
                "also": [own for (p, own, _), k in zip(placed, keys) if k == (n, f)]} for (n, f), i in ids.items()}
    occs = {f"o{i}": {"id": f"o{i}", "prototype": ids[k], "name": own, "transform": [m[j:j + 4] for j in (0, 4, 8)]} for i, ((_, own, m), k) in enumerate(zip(placed, keys))}
    return {"root": {"id": "root", "occurrences": list(occs)}, "defs": defs, "occs": occs}


def matrix(t):
    """cadmpeg's placement as our 3x4 matrix, row by row, in mm"""
    if t is None:
        return exchange.IDENTITY
    return [float(v) for row in t for v in row]


def _dump(path):
    """All that cadmpeg reads of a file, in its own format"""
    out = path + ".cadir.json"
    if _run("dump", path, "-o", out).returncode or not os.path.exists(out):
        return None
    with open(out, encoding="utf-8") as fh:
        whole = json.load(fh)
    os.remove(out)
    return whole


def _only_drawn(whole):
    """Whether a file was read and has no surface in it"""
    return whole is not None and not (whole.get("geometry") or {}).get("surfaces")


def _displayed(data, whole):
    """A CATIA part put together from its surfaces and the triangles it is drawn with, where that gives a sound closed solid"""
    try:
        shape = native_display.rebuilt(data, (whole or {}).get("geometry"))
    except Exception:  # OpenCASCADE raises many kinds of its own; then the part stays as cadmpeg gives it
        logging.getLogger(__name__).exception("putting together a catpart")
        return None
    return shape if shape is not None and _whole(shape) else None


def _moved(pmi, old, new, shape):
    """Entries of a part under the name that its body has now, without those whose face is no longer there"""
    names = {n for q in kernel.Body(shape, fid=new).names for n in q}
    turn = lambda n: new + n[len(old):] if n.startswith(old + "/") else n
    out = []
    for e in pmi:
        refs = [{**r, "f": turn(r["f"])} if r.get("f") else {**r, "e": sorted(map(turn, r["e"]))} for r in e["refs"]]
        if all(n in names for r in refs for n in ([r["f"]] if r.get("f") else r["e"])):
            out.append({**e, "refs": refs})
    return out


def _mended(geometry, before, rep):
    """The part with the surfaces that did not get into the STEP file → (shape, whether all of it is there, how many
    surfaces were worked out from the ones around them), or None where that brings nothing"""
    if not geometry:
        return None
    shape, missing, guessed = native_mend.mend(cq.Compound.makeCompound(before), geometry, rep)
    left = sum(n for why, n in missing.items() if not why.startswith("written"))
    if left >= len(native_mend.omitted(rep)) and not _whole(shape):
        return None
    return shape, not left, guessed


def _whole(c):
    solids = c.Solids()
    return bool(solids) and len(c.Faces()) == sum(len(x.Faces()) for x in solids) and c.isValid() and all(x.Volume() > 0 for x in solids)


def checked(brep):
    """→ (shape, whether it is a sound closed solid); small faults are mended"""
    s = cq.Shape.importBrep(io.BytesIO(brep.encode())).wrapped
    if not BRepCheck_Analyzer(s).IsValid():
        fix = ShapeFix_Shape(s)
        fix.Perform()
        if exchange.has_faces(fix.Shape()):
            s = fix.Shape()
    c = cq.Shape.cast(s)
    return s, _whole(c)


def read(files):
    """files: [(name, bytes)], the one to open first → { parts, components, notes, used }.
    Of several files the assembly that no other one contains is opened; `used` names the files that went into it."""
    first = plain(base(files[0][0])).lower()
    saves = {}
    for n, _ in files:
        saves.setdefault(plain(base(n)).lower(), []).append(base(n))
    files = newest(files)
    with tempfile.TemporaryDirectory() as folder:
        r = Reader(folder, files)
        tops = [k for k in r.files if k in r.given and ext_of(k) in MAY_HOLD_PARTS and r.tree(k)]
        inner = {n for k in tops for n in r.named(k)}
        top = next((k for k in tops if k not in inner), None)
        if top is None:
            if ext_of(first) in ASSEMBLIES:
                try:  # some assemblies carry their shapes themselves
                    top = first
                    comps = [r.asm.component(r.part(first), exchange.IDENTITY)]
                except ValueError:
                    raise ValueError("montajın yapısı okunamadı. Kendi programında STEP olarak kaydedip onu açın")
            else:
                comps = [r.asm.component(r.part(first), exchange.IDENTITY)]
        else:
            comps = r.components(top)
        notes = r.notes()
        if not comps:
            raise ValueError(". ".join(notes) or "montajda açılacak parça yok")
        comps = exchange.made_rigid(r.asm.parts, comps)
        return {"parts": r.asm.parts, "components": comps, "notes": notes, "name": stem(r.files[top or first][0]), "used": [n for k in r.used & r.given for n in saves[k]]}
