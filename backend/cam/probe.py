"""Measuring on the machine with a touch probe: where to touch, and the words of each control for it.

An operation touches the picked faces one after the other: a level face in Z, an upright one in X or Y, a hole or a boss in four places.
act "set" moves the zero of the clamping so that the faces lie where the model has them; "check" stops the program when one does not.
The tip of the tool is the lower end of the ball, as its length is set on the machine.

  Fanuc, Mazak EIA, ISO   the macros of Renishaw Inspection Plus (O9810, O9811, O9814, O9832, O9833), which have to be in the control
  Heidenhain              TCH PROBE 412, 413, 417, 419 (datum), 421, 422, 427 (measure)
  Siemens, LinuxCNC       written out with MEAS=1 and G38.2, no cycles needed"""
import math

import numpy as np
import shapely

from .geom import LineString, Point, grow, polys


def touches(mill):
    """[{k: "z" | "x" | "y" | "bore" | "boss", at: nominal, x, y, z: tip while touching, way: -1 | 1, d}] of the picked faces"""
    from .holes import rounds
    from .mill import num
    M, op, r, out = mill.mesh, mill.op, mill.r, []
    F, flat, near, extra = mill.faces(), dict(M.flats()), max(1.0, num(op, "near", 5)), num(op, "allow")
    if not F:
        raise ValueError("Ölçülecek yüzleri seçin")
    round_ = {q["k"]: q for q in rounds(mill.job) if abs(q["r0"] - q["r1"]) < 1e-3}
    seen = set()
    for k in F:
        lo, hi = M.span(k)
        if k in flat:
            z = flat[k]
            room = [q for q in polys(M.region([k]).difference(mill.blocked(z)).buffer(-0.2)) if not q.is_empty]
            if not room:
                raise ValueError("Prob ucu seçilen düz yüze sığmıyor; daha ince uç seçin")
            c = shapely.maximum_inscribed_circle(max(room, key=lambda q: q.area)).coords[0]
            out.append({"k": "z", "at": z + extra, "x": c[0], "y": c[1], "z": z + extra, "way": -1})
            continue
        deep = min(max(num(op, "dz", 5), r), hi[2] - lo[2])  # the ball below the edge of the face
        z = hi[2] - deep
        if k in round_:
            q = round_[k]
            key = (round(q["x"], 3), round(q["y"], 3), round(q["r0"], 3), round(z, 3))
            if key in seen:  # the other half of the same hole
                continue
            seen.add(key)
            R = q["r0"] + (-extra if q["hollow"] else extra)
            if q["hollow"] and R - r < 0.5:
                raise ValueError(f"Prob ucu Ø{2 * R:.4g} deliğe girmiyor; daha ince uç seçin")
            free = grow(mill.blocked(z), -0.02 - extra)
            for close in (near, near / 2, near / 4):  # a narrow place is entered nearer to the wall
                D = [np.array([math.cos(a), math.sin(a)]) for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2)]
                c = np.array([q["x"], q["y"]])
                L = [LineString([c, c + u * (R - r)] if q["hollow"] else [c + u * (R + r), c + u * (R + r + close)]) for u in D]
                if not any(grow(g, 1e-4).intersects(free) for g in L):
                    break
            else:
                raise ValueError(f"Ø{2 * R:.4g} dört yandan ölçülemiyor: yanında prob ucuna yer yok")
            out.append({"k": "bore" if q["hollow"] else "boss", "x": q["x"], "y": q["y"], "z": z, "d": 2 * R, "near": close})
            continue
        T, n = M.tris[M.own == k], M.n[M.own == k].mean(0)
        i = int(np.argmax(np.abs(n[:2])))
        if abs(abs(n[i]) - 1) > 1e-4:
            raise ValueError("Yan yüz X veya Y eksenine dik olmalı; eğik ve kavisli yüzler tek dokunuşla ölçülemez")
        way, at = -int(np.sign(n[i])), float(T[:, :, i].mean())
        at -= way * extra
        blocked, best = mill.blocked(z), None
        for t in np.linspace(lo[1 - i], hi[1 - i], 41)[1:-1]:  # nearest to the middle where the ball has room
            a, b = np.zeros(2), np.zeros(2)
            a[i], b[i], a[1 - i], b[1 - i] = at - way * r, at - way * (r + near), t, t
            if (best is None or abs(t - (lo[1 - i] + hi[1 - i]) / 2) < best[0]) and not LineString([a, b]).intersects(grow(blocked, -0.02 - extra)):
                best = abs(t - (lo[1 - i] + hi[1 - i]) / 2), a
        if best is None:
            raise ValueError("Yan yüzün önünde prob ucuna yer yok")
        out.append({"k": "xy"[i], "at": at, "x": float(best[1][0]), "y": float(best[1][1]), "z": z, "way": way})
    if op.get("act") != "check" and len({(q["k"]) for q in out}) < len(out):
        raise ValueError("Sıfır almak için her eksende yalnızca bir yüz seçin")
    if op.get("act") != "check" and sum(q["k"] in ("bore", "boss") for q in out) and any(q["k"] in "xy" for q in out):
        raise ValueError("Delik veya göbek X ve Y sıfırını birlikte verir; yanına ayrıca yan yüz seçmeyin")
    return out


def stands(q, r, near):
    """Where the tip waits before each touch, and where it touches: [((x, y, z), (x, y, z))]"""
    near = q.get("near", near)
    if q["k"] == "z":
        return [((q["x"], q["y"], q["at"] + near), (q["x"], q["y"], q["at"]))]
    if q["k"] in "xy":
        i, a = "xy".index(q["k"]), [q["x"], q["y"], q["z"]]
        b = list(a)
        b[i] -= q["way"] * near
        return [(tuple(b), tuple(a))]
    out = []
    for u in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        d = q["d"] / 2 + (-r if q["k"] == "bore" else r)
        far = 0.0 if q["k"] == "bore" else d + near
        out.append(tuple((q["x"] + u[0] * s, q["y"] + u[1] * s, q["z"]) for s in (far, d)))
    return out


def run(mill):
    """The path, for the picture and the time; the program is written from path.probe."""
    from .mill import num
    p, near = mill.path, max(1.0, num(mill.op, "near", 5))
    L, slow = touches(mill), num(mill.op, "f", 100)
    for q in L:
        S = stands(q, mill.r, near)
        for i, (a, b) in enumerate(S):
            if i == 0 or q["k"] != "bore":
                p.over(a[0], a[1])
                p.feed(*a, mill.fz)
            else:
                p.feed(*a, mill.fz)
            p.feed(*b, slow)
            p.feed(*a, mill.fz)
        p.up()
    p.probe = {"L": L, "near": near, "r": mill.r, "clear": p.clear, "act": mill.op.get("act") or "set", "tol": abs(num(mill.op, "tol", 0.1)), "f": slow, "fz": mill.fz}
    if mill.shape or mill.tool.get("k") != "probe":
        raise ValueError("Ölçme için takım olarak bir prob seçin")


class Probing:
    """The words of the controls; mixed into the classes of post.py"""

    probe_down = False

    def probing(self, op, t, r, change):
        b, self.probe_down = r["probe"], False
        if self.turn:
            raise ValueError(f"{op.get('name')}: prob çevrimleri yalnızca freze bağlamasında yazılır")
        self.home()
        self.probe_tool(t, change)
        self.index() if self.table else None
        self.note("Prob çevrimleri hiçbir tezgahta denenmedi. Probun boyunu ve uç çapını önce ayar halkasında kalibre edin, ilk çalıştırmayı parçadan yüksekte ve düşük hızda yapın")
        for q in b["L"]:
            self.probe_one(op, q, b)
        self.probe_end(b)
        self.at, self.mode, self.fnow = [None] * 3, None, None

    # ---------- Renishaw macros ----------
    def probe_tool(self, t, change):
        if change:
            self.line(f"T{self.toolno(t)} M6")
        self.line("G90", self.wcs())
        self.probe_h = self.toolno(t)

    def probe_one(self, op, q, b):
        n, S = self.num, stands(q, b["r"], b["near"])
        a = (q["x"], q["y"], q["z"]) if q["k"] in ("bore", "boss") else S[0][0]
        if not self.probe_down:
            self.line("G0", f"X{n(a[0])}", f"Y{n(a[1])}")
            self.line(f"G43 H{self.probe_h}", f"Z{n(b['clear'])}")
            self.line("G65 P9832")
            self.probe_down = True
        else:
            self.line(f"G65 P9810 X{n(a[0])} Y{n(a[1])}")
        self.line(f"G65 P9810 Z{n(b['clear'] if q['k'] == 'boss' else a[2])} F{n(b['fz'], 1)}")
        end = f"H{n(b['tol'])}" if b["act"] == "check" else f"S{int(self.setup.get('wcs') or 54) - 53}"
        self.line({"z": f"G65 P9811 Z{n(q.get('at', 0))}", "x": f"G65 P9811 X{n(q.get('at', 0))}", "y": f"G65 P9811 Y{n(q.get('at', 0))}", "bore": f"G65 P9814 D{n(q.get('d', 0))}", "boss": f"G65 P9814 D{n(q.get('d', 0))} Z{n(q['z'])} R{n(q.get('near', b['near']))}"}[q["k"]], end)
        self.line(f"G65 P9810 Z{n(b['clear'])}")
        self.note("Prob satırları Renishaw Inspection Plus makrolarını (O9810, O9811, O9814) çağırır; bu makrolar kumandanızda yüklü olmalı")

    def probe_end(self, b):
        self.line("G65 P9833")


class Touching(Probing):
    """For controls where each touch is written out: words(...) of the subclasses"""

    def probe_one(self, op, q, b):
        n, two = self.num, q["k"] in ("bore", "boss")
        for i, (a, c) in enumerate(stands(q, b["r"], b["near"])):
            if i == 0 or q["k"] != "bore":
                up, over = ("G0", f"Z{n(b['clear'])}"), ("G0", f"X{n(a[0])}", f"Y{n(a[1])}")
                for w in (up, over) if self.probe_down else (over, up):  # from the change of the tool: down only above the place
                    self.line(*w)
                self.probe_down = True
            axis = "Z" if q["k"] == "z" else q["k"].upper() if not two else "XXYY"[i]
            self.line("G1", f"X{n(a[0])}", f"Y{n(a[1])}", f"Z{n(a[2])}", f"F{n(b['fz'], 1)}")
            k = "XYZ".index(axis)
            goal = c[k] + (1 if c[k] > a[k] else -1) * q.get("near", b["near"])  # as far beyond the place as it began before it
            self.touch(axis, goal, b["f"], i + 1)
            self.line("G1", f"{axis}{n(a[k])}", f"F{n(b['fz'], 1)}")
        self.line("G0", f"Z{n(b['clear'])}")
        r = n(b["r"], 4)
        if q["k"] == "z":
            E = [("Z", f"{self.var(1)}-{self.minus(q['at'])}")]
        elif not two:
            E = [(q["k"].upper(), f"{self.var(1)}{'+' if q['way'] > 0 else '-'}{r}-{self.minus(q['at'])}")]
        else:
            E = [("X", f"{self.lp}{self.var(1)}+{self.var(2)}{self.rp}/2-{self.minus(q['x'])}"), ("Y", f"{self.lp}{self.var(3)}+{self.var(4)}{self.rp}/2-{self.minus(q['y'])}")]
            if b["act"] == "check":
                s = "+" if q["k"] == "bore" else "-"
                E.append(("D", f"{self.lp}{self.var(1)}-{self.var(2)}+{self.var(3)}-{self.var(4)}{self.rp}/2{s}{n(4 * b['r'] / 2, 4)}-{self.minus(q['d'])}"))
        for i, (axis, e) in enumerate(E):
            self.line(f"{self.var(5 + i)}={self.lp}{e}{self.rp}" if self.lp == "[" else f"{self.var(5 + i)}={e}")
        for i, (axis, _) in enumerate(E):
            self.verdict(axis, self.var(5 + i), b)
        if b["act"] != "check":
            self.line(self.wcs())

    def minus(self, v):
        return f"{self.lp}{self.num(v)}{self.rp}" if v < 0 else self.num(v)

    def probe_end(self, b):
        pass


__all__ = ["Probing", "Touching", "run", "touches"]
