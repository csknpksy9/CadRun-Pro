X=/Applications/CADRUN.app/Contents/MacOS/CADRUN
one() { # name, env...
  n=$1; shift; echo "### $n $(date +%T)"
  env "$@" $X > $n.log 2>&1 & p=$!
  python3 - $p $n <<'P'
import subprocess,sys,time,re
p,n=sys.argv[1:]; t=time.time(); up=None; done=False; k=0
while time.time()-t<75:
    s=open(n+".log").read()
    if up is None and "startup complete" in s: up=time.time()-t; print("SERVER",round(up,1),flush=True)
    if "GET /?build" in s: print("PAGE",round(time.time()-t,1),flush=True); break
    if up and k<3 and time.time()-t>up+3+6*k:
        k+=1; r=subprocess.run(["sample",p,"1","-mayDie"],capture_output=True,text=True).stdout
        i=r.find("Call graph"); print("SAMPLE",k); print("\n".join(l[:170] for l in r[i:].splitlines()[:75]),flush=True)
        print(subprocess.run("ps axo pid,etime,%cpu,command | grep -iE 'webkit|syspolicyd|xprotect|trustd|CADRUN' | grep -v grep | cut -c1-150",shell=True,capture_output=True,text=True).stdout)
    time.sleep(.3)
P
  kill -9 $p; sleep 2
}
one plain A=1
one debug CADRUN_DEBUG_PORT=9222
one again A=1
/usr/bin/log show --last 2m --style compact --predicate 'process == "CADRUN" OR process CONTAINS "WebKit"' | grep -viE "signpost" | awk 'NR%1==0' | cut -c1-260 | head -400
