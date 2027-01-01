"""Our own sample parts for the films v37 to v44, as .cadrun files."""
import re, os
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'parcalar.py')).read().split('# sheet parts')[0]; exec(src, globals())
# canister with a handle beside the body, 1.5 mm wall
def can(o):
    b = cq.Workplane("XY").box(90 - 2 * o, 60 - 2 * o, 150 - 2 * o, centered=(True, True, False)).translate((0, 0, o)).edges("|Z").fillet(12 - o)
    n = cq.Workplane("XY").circle(16 - o).extrude(185 if not o else 190)
    H = cq.Workplane("XZ", origin=(0, 10 - o, 0)).moveTo(30, 50 + o).lineTo(85 - o, 50 + o).lineTo(85 - o, 135 - o).lineTo(30, 135 - o).close().extrude(20 - 2 * o)
    w = cq.Workplane("XZ", origin=(0, 40, 0)).moveTo(45 - 1 if not o else 45 - 2 * 0 - 1, 70 - o).lineTo(65 + o, 70 - o).lineTo(65 + o, 115 + o).lineTo(44, 115 + o).close().extrude(80)
    return b.union(H.cut(w)).union(n) if not o else b.union(H.cut(w)).union(n.intersect(cq.Workplane("XY").workplane(offset=o).circle(50).extrude(300)))
put('bidon', 'Kulplu bidon', can(0).cut(can(1.5)))
# block with a bent water way and a side outlet
k = cq.Workplane("XY").box(100, 60, 40, centered=False)
way = cq.Workplane("YZ").center(30, 20).circle(5).extrude(80).union(cq.Workplane("XZ").center(75, 20).circle(5).extrude(-30)).union(cq.Workplane("XY", origin=(75, 30, 20)).circle(3).extrude(20))
put('kanal', 'Su bloğu', k.cut(way))
# box with a hole in each side wall, drafted
c = cq.Workplane("XY").rect(80, 60).extrude(30, taper=2).edges("|Z or >Z").fillet(3).cut(cq.Workplane("XY").rect(76, 56).extrude(28, taper=2))
c = c.cut(cq.Workplane("XZ", origin=(0, 50, 0)).center(0, 14).circle(5).extrude(100)).cut(cq.Workplane("YZ", origin=(-60, 0, 0)).center(0, 14).circle(5).extrude(120))
put('dortyan', 'Dört yanı delikli kutu', c, mat='ABS')
put('uc', 'Boru ucu', cq.Workplane("XY").polygon(6, 32).extrude(14).union(cq.Workplane("XY").workplane(offset=14).circle(21.223 / 2).extrude(22)).cut(cq.Workplane("XY").circle(7).extrude(40)))
