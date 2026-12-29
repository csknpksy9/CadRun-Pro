import sys; sys.path[:0]=["backend","backend/tests"]
import test_cam as T
job=T.J.job_of(T.shaft(),T.LATHE)[1]
for q in T.seats(job): print({k:(v if not hasattr(v,'shape') else v.tolist()) for k,v in q.items()})
S={(round(q["z1"]),q["hollow"]):(2*q["r0"],T.refs(job)[q["k"]]) for q in T.seats(job)}; print(S)
want={(-1,False):.00425,(-22,False):-.004,(-35,False):-.05,(-40,False):.003,(0,True):.0075}
sizes=[{"refs":[S[k][1]],"a":a} for k,a in want.items()]
ops=[{**o,**({"sizes":sizes} if o["k"] in ("tfinish","borefin","groove") else {})} for o in T.TURNING]
r=T.J.compute(T.shaft(),T.LATHE,ops,T.CUTTERS)["ops"]
for n,o in r.items():
  print(n,sorted({round(float(a[1]),4) for rapid,a,b in T.lathe_points(o["moves"]) if not rapid and abs(a[1]-b[1])<1e-6 and abs(a[0]-b[0])>1}))
print([(k,[round(float(c),7) for c in a],[round(float(c),7) for c in b]) for k,a,b in T.lathe_points(r["3"]["moves"])])
g,ok=T.sized(job,sizes); print(ok,list(g.exterior.coords)); print(list(job.turned()["g"].exterior.coords))
