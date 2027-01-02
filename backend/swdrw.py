"""Reads what a SolidWorks drawing (SLDDRW) shows on its sheet: the lines of its views, sizes, notes, symbols, frame and title block.

A drawing keeps what was last on the screen. Contents/VBLists holds the edges of each view as points of the model, in lists
(silhouettes, edges and smooth edges, seen and hidden); Contents/DisplayLists holds how each view is turned and where it stands, and everything
that lies on the sheet itself. Neither form is published; both were worked out from one file, so all is checked as it is read.
Lengths are in mm on the paper."""
import base64
import math
import re
import struct
from collections import Counter

import matdata

WANTED = ("Contents/VBLists", "Contents/DisplayLists")
MOST = 400000
SMALL, MARK = 1e-40, b"\xff\xfe\xff"
I1 = struct.pack("<I", 1)


def _numbers(b, i, n, most=50.0):
    """n numbers that can be lengths in metres, or None"""
    if i < 0 or i + 8 * n > len(b):
        return None
    v = struct.unpack_from(f"<{n}d", b, i)
    return v if all(math.isfinite(x) and abs(x) <= most and (x == 0 or abs(x) > SMALL) for x in v) else None


def _string(b, i):
    """The text at i and where it ends: a mark, its length in one byte or, for long ones, in two more, and UTF-16"""
    if b[i:i + 3] != MARK or i + 4 > len(b):
        return None
    n, i = b[i + 3], i + 4
    if n == 255:
        n, i = int.from_bytes(b[i:i + 2], "little"), i + 2
    return (b[i:i + 2 * n].decode("utf-16-le", "replace"), i + 2 * n) if i + 2 * n <= len(b) else None


# ---------- the views ----------

def _record(b, i):
    """Whether an edge can start at i"""
    if i + 16 > len(b):
        return False
    _, _, flags, n = struct.unpack_from("<4I", b, i)
    P = _numbers(b, i + 16, 6) if flags >> 8 == 3 and 2 <= n <= 100000 else None
    return P is not None and P[:3] != P[3:]


def _list(b, i, clear, gaps):
    """One list of edges, its length first → ([(seen, [points])], where it ends), or None"""
    if i + 4 > len(b):
        return None
    out, count, i = [], struct.unpack_from("<I", b, i)[0], i + 4
    if count > MOST:
        return None
    for _ in range(count):
        if i + 16 > len(b):
            return None
        _, _, flags, n = struct.unpack_from("<4I", b, i)
        P = _numbers(b, i + 16, 3 * n) if flags >> 8 == 3 and 2 <= n <= 100000 else None
        if P is None:
            return None
        i += 16 + 24 * n
        out.append((clear, [P[k:k + 3] for k in range(0, 3 * n, 3)]))
        i += gaps[b[i + 1:i + 2] == b"\1"]  # curves say more of themselves
    return out, i


def _edges(b, i, gaps):
    """The lists of a view that start at i → ([(seen, [points])], where they end), or None. Four always; where edges run smoothly
    from face to face, they stand in one of those behind"""
    out = []
    for part in range(14):
        got = _list(b, i, part % 2 == 0, gaps)
        if not got:
            if part < 4:
                return None
            break
        out, i = out + got[0], got[1]
    return out, i


GAPS = {False: 140, True: 240}  # what follows the points of a straight edge and of a curve


def _learnt(b):
    """Another version may say more or less behind the points; the most frequent distance to the next edge tells"""
    seen, end, i = {False: Counter(), True: Counter()}, None, 0
    for m in re.finditer(rb"(?=.{9}\x03\0\0)", b, re.S):
        i = m.start()
        if (end and i < end[0]) or not _record(b, i):
            continue
        if end and 40 <= i - end[0] <= 480:
            seen[end[1]][i - end[0]] += 1
        z = i + 16 + 24 * struct.unpack_from("<I", b, i + 12)[0]
        end = z, b[z + 1:z + 2] == b"\1"
    return {k: min(c, key=lambda g: (-c[g], g)) if c else GAPS[k] for k, c in seen.items()}


def edges(b):
    """The edges of each view that shows any"""
    out, i, gaps, head = [], b.find(b"uiViewBucket_c"), GAPS, 48
    if i < 0:
        return out
    i += 14
    while i > 0:
        got = _edges(b, i + head, gaps)
        if not out and not (got and got[0]):
            learnt = _learnt(b)
            for h in range(16, 200):
                if _record(b, i + h + 4) and (got := _edges(b, i + h, learnt)) and got[0]:
                    head, gaps = h, learnt
                    break
        if got and got[0]:
            out.append(got[0])
            i = got[1]
        i = b.find(b"\x01\x80", i)  # the next of its kind
        i = i + 2 if i >= 0 else -1
    return out


def _turn(v):
    R = [v[k:k + 3] for k in (0, 3, 6)]
    return all(abs(sum(a * b for a, b in zip(R[i], R[j])) - (i == j)) < 1e-6 for i in range(3) for j in range(i, 3))


def places(b):
    """How each view is turned and where it stands: [(3x3, x, y, scale)]"""
    out, i, back, one = [], 0, 410, struct.pack("<9d", 1, 0, 0, 0, 1, 0, 0, 0, 1)
    while (i := b.find(one, i)) >= 0:
        # turn, move and scale of the model stand 410 bytes before the place on the sheet, in another version perhaps elsewhere
        s = _numbers(b, i + 80, 4, 1e4)
        for g in (back, *range(104, 700)) if s and s[3] > 0 else ():
            a = _numbers(b, i - g, 13)
            if a and abs(a[12] - s[3]) < 1e-9 and _turn(a[:9]):
                back = g
                break
        else:
            a = None
        if a:
            out.append((a[:9], s[0] + a[9], s[1] + a[10], a[12], s[:2]))
        i += 72
    return out


def _round(P):
    """The circle through points that lie on one: (centre, radius), or None"""
    if len(P) < 5:
        return None
    a, b, c = P[0], P[len(P) // 3], P[2 * len(P) // 3]
    d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
    if abs(d) < 1e-9:
        return None
    A, B, C = (q[0] ** 2 + q[1] ** 2 for q in (a, b, c))
    m = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d
    r = math.dist(m, a)
    return (m, r) if r < 1e4 and all(abs(math.dist(m, q) - r) < 1e-3 + 1e-5 * r for q in P) else None


def _curve(P):
    """Points on the paper as a line, circle, arc or run of lines"""
    Q = [P[0]]
    for p in P[1:]:
        if math.dist(p, Q[-1]) > 1e-4:
            Q.append(p)
    if len(Q) < 2:
        return None
    a, b = Q[0], Q[-1]
    L = math.dist(a, b)
    if L > 1e-3 and all(abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L < 1e-3 for q in Q):
        ts = sorted(Q, key=lambda q: (q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1]))
        return {"t": "line", "p": [ts[0], ts[-1]]}
    got = _round(Q)
    if got:
        (x, y), r = got
        at = [math.atan2(q[1] - y, q[0] - x) for q in Q]
        way = sum((v - u + math.pi) % (2 * math.pi) - math.pi for u, v in zip(at, at[1:]))
        if abs(way) > 2 * math.pi - 1e-3:
            return {"t": "circle", "c": [x, y], "r": r}
        return {"t": "arc", "c": [x, y], "r": r, "a": [at[0], at[-1]] if way > 0 else [at[-1], at[0]]}
    return {"t": "poly", "p": Q}


def _key(e):
    P = e.get("p") or [[e["c"][0], e["c"][1]], [e["r"], 0], e.get("a", [0, 0])]
    P = [[round(v, 2) + 0.0 for v in p] for p in P]
    return e["t"], str(sorted(P) if e["t"] == "line" else P)


# ---------- the sheet ----------

SIGNS = {"PM": "±", "DEG": "°", "DIAM": "Ø"}


def sheet(b, pens=False):
    """What lies on the sheet: lines, arcs, arrow heads and texts, in the order they are drawn. pens: also how thick each line is, as its number in
    SolidWorks, and what its line type is called"""
    out, i, h, part, pen = [], 0, 0.0035, "frame", {}
    mm = lambda v: [x * 1000 for x in v]
    while i + 16 < len(b):
        size, kind = struct.unpack_from("<2I", b, i)
        if (size, kind) == (0x50, 4) and (v := _numbers(b, i + 8, 6)):
            out.append({"t": "line", "p": [mm(v[:2]), mm(v[3:5])], "l": part, **pen})
            i += 57
        elif (size, kind) == (0x80, 2) and (v := _numbers(b, i + 8, 12)):  # from, to, centre, axis
            a, z, c = mm(v[:2]), mm(v[3:5]), mm(v[6:8])
            if v[11] < 0:
                a, z = z, a
            r = math.dist(a, c)
            if r > 1e-6:
                e = {"t": "circle", "c": c, "r": r, "l": part} if math.dist(a, z) < 1e-6 else {
                    "t": "arc", "c": c, "r": r, "a": [math.atan2(q[1] - c[1], q[0] - c[0]) for q in (a, z)], "l": part}
                out.append({**e, **pen})
            i += 104
        elif kind == 6 and size < 5000 and (n := struct.unpack_from("<I", b, i + 12)[0]) > 2 and size == 48 + 24 * n and (v := _numbers(b, i + 16, 3 * n)):
            out.append({"t": "fill", "p": [mm(v[k:k + 2]) for k in range(0, 3 * n, 3)], "l": part})
            i += 16 + 24 * n
        elif kind == 10 and b[i + 40:i + 43] == MARK and (v := _numbers(b, i + 8, 1)):
            points = struct.unpack_from("<I", b, i + 16)[0]  # a height below zero: the letters are given in points
            h = v[0] if v[0] > 0 else 0.75 * points * 0.0254 / 72 if 0 < points < 2000 else h
            i += 40
        elif kind == 18 and b[i + 48:i + 51] == MARK and (v := _numbers(b, i + 8, 3)) and (turn := _numbers(b, i + 36, 1)):
            s, z = _string(b, i + 48) or ("", i + 52)
            n = struct.unpack_from("<I", b, z + 2)[0] if z + 6 <= len(b) else 0
            wide = struct.unpack_from(f"<{n}f", b, z + 6) if 0 < n < 5000 and z + 6 + 4 * n <= len(b) else ()  # the letters' widths
            if s.strip():
                out.append({"t": "text", "p": mm(v[:2]), "h": h * 1000, "turn": turn[0], "s": s.rstrip(), "l": part,
                            **({"w": sum(wide[:len(s.rstrip())]) * 1000} if n == len(s) and all(0 <= w < 1 for w in wide) and sum(wide) > 0 else {})})
            i = z
        elif kind == 19 and b[i + 52:i + 55] == MARK and (v := _numbers(b, i + 8, 3)):  # a sign of the library: its group and its name
            group, z = _string(b, i + 52) or ("", i + 56)
            name, z = _string(b, z) or ("", z)
            if group == "MOD" and name in SIGNS:
                out.append({"t": "text", "p": mm(v[:2]), "h": h * 1000, "turn": 0.0, "s": SIGNS[name], "l": part})
            i = z
        elif pens and kind == 12 and b[i + 26:i + 29] == MARK and (got := _string(b, i + 26)):
            pen = {"w": struct.unpack_from("<H", b, i + 12)[0], **({"lt": got[0]} if got[0] != "CONTINUOUS" else {})}
            i = got[1]
        elif b[i:i + 3] == MARK and (got := _string(b, i)):
            if got[0].endswith("-Active"):  # frame and title block end where the sheet begins
                part = "note"
            i = max(got[1], i + 1)
        else:
            i += 1
    return out


def read(data):
    """→ { items: [{ t: line | arc | circle | poly | fill | text, l: view | hidden | note | frame, ... }], views, left }"""
    got = dict(matdata.streams(data, lambda n: n in WANTED or n == "PreviewPNG"))
    shown = got.get(WANTED[1], b"")
    items, at, E = sheet(shown), places(shown), edges(got.get(WANTED[0], b""))
    year = matdata.saved_with(data)
    if len(at) != len(E):  # views kept beside the sheet, without edges
        at = [v for v in at if v[4][0] > 0 and v[4][1] > 0]
    fits = len(at) == len(E)
    seen, hidden = {}, {}
    for (M, x, y, k, _), L in zip(at, E) if fits else ():
        for clear, P in L:
            e = _curve([[1000 * (o + k * sum(p[j] * M[3 * j + c] for j in range(3))) for c, o in ((0, x), (1, y))] for p in P])
            if e:
                (seen if clear else hidden).setdefault(_key(e), e)
    items = [{**e, "l": "hidden"} for k, e in hidden.items() if k not in seen] + [{**e, "l": "view"} for e in seen.values()] + items
    if not items:
        small = got.get("PreviewPNG", b"")
        if small[:8] == b"\x89PNG\r\n\x1a\n" and len(small) > 33:  # better than nothing: the small picture that Windows shows of the file
            return {"items": [], "views": 0, "left": 0, "year": year, "picture": base64.b64encode(small).decode(), "size": struct.unpack(">2I", small[16:24])}
        if WANTED[1] not in got:
            raise ValueError("bu dosyada SolidWorks çiziminin görüntüsü yok")
        raise ValueError("çizimin görüntüsü boş ya da başka bir düzende yazılmış")
    return {"items": items[:MOST], "views": len(E) if fits else 0, "left": 0 if fits else max(len(at), len(E)), "year": year}


# ---------- sheet formats ----------

def _tidy(s):
    """The words of a note without what says how they look"""
    s = re.sub(r"<MOD-(\w+)>", lambda m: SIGNS.get(m[1], ""), s)
    return re.sub(r"</?(?:FONT|PARA|STACK|ALIGN|INDENT|HOLE|SUPER|SUB|BULLET|NUMBER)[^>]*>", "", s).replace("\r\n", "\n").strip()


def linked(b):
    """The notes that show a property of the part or of the sheet: [{ s, p: upper edge, h, size: height of a row, at: 0 left | 1 middle | 2 right, box }]"""
    out, i = [], 0
    while (i := b.find(MARK, i)) >= 0:
        got = _string(b, i)
        i += 3
        if not got or "$PRP" not in got[0] or not all(c.isprintable() or c in "\r\n\t" for c in got[0]):
            continue
        s, e = got
        v = _numbers(b, e, 3)
        if not v or abs(v[2]) > 1e-6 or e + 140 > len(b):
            continue
        # where it stands, then a one, the class of its first part and its own font with the height in metres or, below zero, in points;
        # a note in the font of the whole drawing has neither
        h, points, z = 0, 0, e - 34
        if b[e + 24:e + 28] == I1:
            f = b.find(MARK, e + 28, e + 64)
            name = _string(b, f) if f >= 0 else None
            if not name or name[1] + 132 > len(b):
                continue
            z = name[1]
            h, points = struct.unpack_from("<d", b, z)[0], struct.unpack_from("<I", b, z + 8)[0]
        at, box = struct.unpack_from("<I", b, z + 64)[0], _numbers(b, z + 116, 2, 5) or (0, 0)
        if font := re.search(r"<FONT[^>]*size=(\d+(?:\.\d+)?)PTS", s):
            h, points = 0, float(font[1])
        words, high = _tidy(s), max(0, box[1]) * 1000
        if 0 < h < 1:
            h, size = h * 1000, h * 1000 + 1
        else:
            size = points * 25.4 / 72 if 0 < points < 500 else high / (words.count("\n") + 1) if 0 < high < 100 else 3.5
            h = 0.75 * size
        out.append({"s": words, "p": [v[0] * 1000, v[1] * 1000], "h": h, "size": size, "at": at if at in (0, 1, 2) else 0, "box": [max(0, box[0]) * 1000, high]})
        i = max(i, z)
    return out


def template(data):
    """A sheet format (SLDDRT) → { W, H, items: as in sheet(), fields: as in linked(), year }, in mm from the lower left corner"""
    got = dict(matdata.streams(data, lambda n: n in (WANTED[1], "Contents/Definition", "docProps/custom.xml")))
    items = sheet(got.get(WANTED[1], b""), True)
    P = [q for e in items if e["t"] == "line" for q in e["p"]]
    if not P:
        raise ValueError("bu dosyada pafta çizgisi bulunamadı")
    x0, y0, x1, y1 = (f(q[k] for q in P) for f, k in ((min, 0), (min, 1), (max, 0), (max, 1)))
    size = re.search(rb'SWFormatSize"[^<]*<vt:lpstr>\s*([\d.]+)\s*(mm|in)\s*\*\s*([\d.]+)\s*(mm|in)', got.get("docProps/custom.xml", b""))
    W = H = 0
    if size:
        H, W = (float(size[k]) * (25.4 if size[k + 1] == b"in" else 1) for k in (1, 3))
        if (x1 > W + 1 or y1 > H + 1) and x1 <= H + 1 and y1 <= W + 1:
            W, H = H, W
    if not (x1 - 1 <= W <= 5000 and y1 - 1 <= H <= 5000):  # as much room behind the lines as before them
        W, H = x1 + max(0, x0), y1 + max(0, y0)
    fields = linked(got.get("Contents/Definition", b""))
    for f in fields:  # what such a note showed when the file was saved does not belong to the template
        (x, y), (w, h) = f["p"], f["box"]
        x -= w * f["at"] / 2
        items = [e for e in items if not (e["t"] == "text" and w > 0 and x - 0.3 <= e["p"][0] <= x + w + 0.3 and y - h - 0.3 <= e["p"][1] <= y)]
    return {"W": W, "H": H, "items": items[:MOST], "fields": fields, "year": matdata.saved_with(data)}
