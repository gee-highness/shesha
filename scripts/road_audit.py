#!/usr/bin/env python3
"""Road / bridge geometry audit (civil plan gates). Usage: python3 -I scripts/road_audit.py [world_dir]
Reports per-road max grade of the drivable profile (terrain + lift + dz, sampled every 2 m) and height steps where ways meet."""
import json, struct, math, collections, sys
W = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else '/home/user/geehyness/public/assets/world'
m = json.load(open(W+'/meta.json')); R = json.load(open(W+'/roads.json'))['roads']
d = m['dem']; nx, nz, S, x0, z0 = d['nx'], d['nz'], d['step'], d['x0'], d['z0']
raw = open(W+'/height.bin','rb').read(); H = struct.unpack('<%dh' % (len(raw)//2), raw)
def th(x, z):  # bilinear-ish (the game bakes bicubic; close enough for grades)
    u = min(max((x-x0)/S,0),nx-1.0001); v = min(max((z-z0)/S,0),nz-1.0001); i=int(u); j=int(v); fu=u-i; fv=v-j
    a=H[j*nx+i]/10; b=H[j*nx+i+1]/10; c=H[(j+1)*nx+i]/10; dd=H[(j+1)*nx+i+1]/10
    return a+fu*(b-a)+fv*(c-a) if fu+fv<=1 else dd+(1-fu)*(c-dd)+(1-fv)*(b-dd)
def prof(r, step=2.0):
    p=r['p']; dz=r.get('dz'); y=r.get('y'); out=[]
    for i in range(0,len(p)-3,2):
        ax,az,bx,bz=p[i]/10,p[i+1]/10,p[i+2]/10,p[i+3]/10; L=math.hypot(bx-ax,bz-az); n=max(1,int(L/step))
        for k in range(n+(1 if i==len(p)-4 else 0)):
            t=k/n; x=ax+(bx-ax)*t; z=az+(bz-az)*t; dv=((dz[i//2]*(1-t)+dz[i//2+1]*t)/10) if dz else 0
            out.append((x,z,(y[i//2]*(1-t)+y[i//2+1]*t)/100 if y else th(x,z)+dv, dv))
    return out
worst=[]; ends=collections.defaultdict(list)
for wi,r in enumerate(R):
    if r['c']>=8: continue
    pr=prof(r); g=0; at=None
    for a,b in zip(pr,pr[1:]):
        L=math.hypot(b[0]-a[0],b[1]-a[1]) or 1e-3; gg=abs(b[2]-a[2])/L
        if gg>g: g, at = gg, a
    worst.append((g,wi,r['c'],r.get('n',''),bool(r.get('br')),bool(r.get('dz')),at))
    p=r['p']
    for k in (0,len(p)-2): ends[(p[k],p[k+1])].append((wi, pr[0][2] if k==0 else pr[-1][2]))
    # interior vertices too (junctions)
worst.sort(reverse=True)
print('roads',len(worst)); 
for lim in (0.08,0.12,0.18,0.3): print('grade >',lim, sum(1 for w in worst if w[0]>lim), ' bridges:', sum(1 for w in worst if w[0]>lim and w[4]))
print('worst bridges:'); [print(round(w[0],2), w[1:6], [round(v) for v in w[6][:3]]) for w in [x for x in worst if x[4]][:12]]
steps=[]
for k,l in ends.items():
    if len(l)>1:
        hs=[h for _,h in l]; s=max(hs)-min(hs)
        if s>0.5: steps.append((round(s,1),k[0]/10,k[1]/10,[R[w]['n'] for w,_ in l][:3]))
steps.sort(reverse=True); print('endpoint height steps >0.5 m:',len(steps)); [print(s) for s in steps[:12]]
# gates (docs/CIVIL_PLAN.md): every road within its class limit (mountainous maxima), bridge decks <= 8 %, no steps
GR = [0.08, 0.09, 0.10, 0.12, 0.14, 0.20, 0.20, 0.25]
over = [w for w in worst if w[0] > GR[w[2]] + 0.005]; bover = [w for w in worst if w[4] and R[w[1]].get('bk') and w[2] <= 6 and w[0] > 0.085]
print('GATE roads over class limit:', len(over), ' bridges over limit:', len(bover), ' steps:', len(steps))
if '--gate' in sys.argv and (over or steps): sys.exit(1)
