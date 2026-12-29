import json,sys
h,b=open(sys.argv[1]).read().split("\n",1); b=json.loads(b)
print("IPS",h[:200]); print("IPS",b.get("exception"),b.get("termination"),b.get("asi"))
t=b["threads"][b.get("faultingThread",0)]
for f in t["frames"][:30]: print("IPS ",b["usedImages"][f["imageIndex"]].get("name"),f.get("symbol"),f.get("imageOffset"))
