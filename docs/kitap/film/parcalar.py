"""Our own sample parts for the die and mould chapters, as .cadrun files."""
import json, math, sys, os
B = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../backend'); sys.path[:0] = [B, B + '/tests']
import cadquery as cq, cad_engine
D = os.path.dirname(os.path.abspath(__file__)) + '/dosya/'
def put(name, title, shape=None, feats=None, mat=None):
    F = feats or [{"id": "fgovde", "type": "imported", "name": title, "params": {"brep": cad_engine._brep_text(shape.val() if hasattr(shape, 'val') else shape), "format": "BREP"}, "suppressed": False}]
    r = {'errors': [], 'bodies': [{'bbox': [0], 'id': ''}]} if feats else cad_engine.build(F); b = r['bodies'][0]
    j = json.load(open(D + 'govde.cadrun')); j.update(name=title, entities=[], blocks={}, features=F); j.pop('mats', None)
    if mat: j['mats'] = {F[-1]['id']: mat}
    json.dump(j, open(D + name + '.cadrun', 'w'), ensure_ascii=False); print(name, [e['message'] for e in r['errors']], [round(v, 1) for v in b['bbox']], b['id'])
# sheet parts
p = cq.Workplane("XY").rect(60, 40).extrude(2).edges("|Z").fillet(8).cut(cq.Workplane("XY").pushPoints([(-20, 0), (20, 0)]).circle(4).extrude(2)).cut(cq.Workplane("XY").rect(12, 12).extrude(2))
put('levha', 'Levha', p)
def sk(i, P, plane): return {"id": i, "type": "sketch", "name": "Taslak", "params": {"plane": plane, "ents": [{"id": f"{i}{k}", "layer": "0", "color": "BYLAYER", "type": "line", "p1": P[k], "p2": P[k + 1]} for k in range(len(P) - 1)]}, "suppressed": False}
put('ubraket', 'U braket', feats=[sk('s1', [[0, 25], [0, 0], [50, 0], [50, 25]], {"std": "XZ"}), {"id": "u1", "type": "smbase", "name": "Sac1", "params": {"sketch": "s1", "t": 1.5, "r": 2, "op": "new", "w": 30}, "suppressed": False}])
s = 1.0; cup = cq.Workplane("XY").circle(30 + s).extrude(35).edges("<Z").fillet(6 + s).cut(cq.Workplane("XY").workplane(offset=s).circle(30).extrude(40).edges("<Z").fillet(6)); put('kap', 'Kap', cup)
# plastic cover with a boss
c = cq.Workplane("XY").rect(80, 50).extrude(20, taper=1.5).edges("|Z or >Z").fillet(3)
i = cq.Workplane("XY").rect(76, 46).extrude(18, taper=1.5)
boss = cq.Workplane("XY").workplane(offset=6).pushPoints([(-25, 0), (25, 0)]).circle(4).extrude(13).cut(cq.Workplane("XY").pushPoints([(-25, 0), (25, 0)]).circle(2).extrude(16))
put('kutukapak', 'Kutu kapağı', c.cut(i).union(boss), mat='ABS')
# bottle
def bottle(a=70, b=45, h=130, r=13, neck=26, s=1.5):
    o = cq.Workplane("XY").rect(a, b).extrude(h).edges().fillet(10).union(cq.Workplane("XY").circle(r).extrude(h + neck))
    n = cq.Workplane("XY").workplane(offset=s).rect(a - 2 * s, b - 2 * s).extrude(h - 2 * s).edges().fillet(10 - s).union(cq.Workplane("XY").workplane(offset=h - 20).circle(r - s).extrude(neck + 21))
    return o.cut(n)
put('sise', 'Şişe', bottle())
b = cq.Workplane("XY").rect(120, 80).extrude(-25, taper=8).union(cq.Workplane("XY").rect(140, 100).extrude(1.5))
put('tepsi', 'Tepsi', b.cut(cq.Workplane("XY").rect(117, 77).extrude(-23.5, taper=8).union(cq.Workplane("XY").rect(117, 77).extrude(3))))
# aluminium casting: a cover with ribs and a hub
a = cq.Workplane("XY").rect(120, 80).extrude(25, taper=2).edges("|Z or >Z").fillet(5).cut(cq.Workplane("XY").rect(112, 72).extrude(21, taper=2))
a = a.union(cq.Workplane("XY").workplane(offset=2).circle(12).extrude(20)).cut(cq.Workplane("XY").circle(6).extrude(30)); put('dokum', 'Döküm kapak', a)
# forging: a drafted lever
def lob(h, T=7):
    q = cq.Workplane("XY").circle(24).extrude(h, taper=T).union(cq.Workplane("XY").center(90, 0).circle(17).extrude(h, taper=T)).union(cq.Workplane("XY").center(45, 0).rect(90, 18).extrude(h * 0.6, taper=T)); return q
put('kolt', 'Dövme kol', lob(14).union(lob(-14)))
# aluminium bar and tube, powder part
put('profil', 'Kanal profil', cq.Workplane("XY").polyline([(0, 0), (40, 0), (40, 25), (37, 25), (37, 3), (3, 3), (3, 25), (0, 25)]).close().extrude(200))
put('kutuprofil', 'Kutu profil', cq.Workplane("XY").rect(50, 30).rect(45, 25).extrude(200))
put('toz', 'Flanşlı burç', cq.Workplane("XY").circle(25).extrude(8).union(cq.Workplane("XY").circle(15).extrude(20)).cut(cq.Workplane("XY").circle(6).extrude(20)))
