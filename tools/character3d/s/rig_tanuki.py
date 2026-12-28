import numpy as np,json,sys
sys.path.insert(0,'/tmp/w/s'); from mkglb import build,split,conv
from scipy.sparse import coo_matrix,diags; from scipy.sparse.linalg import spsolve
K=2.0; YC=-.255
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
z=np.load('/tmp/w/out/low.npz'); c=z['co']; t=z['tri']; n=len(c); X,Y,Z=c.T; A=np.abs(X); L=X>0
NAMES=['root','hips','spine','chest','neck','head','armL','foreL','handL','armR','foreR','handR','thighL','shinL','footL','thighR','shinR','footR','tail','tailTip','earL','earR','toeL','toeR','belly']
PAR=[-1,0,1,2,3,4,3,6,7,3,9,10,1,12,13,1,15,16,1,18,5,5,14,17,2]
J={ 'root':(0,YC,0),'hips':(0,YC,.205),'spine':(0,YC,.285),'chest':(0,YC,.37),'neck':(0,YC-.01,.475),'head':(0,YC-.02,.505),
 'armL':(.150,-.245,.462),'foreL':(.222,-.255,.368),'handL':(.247,-.262,.298),'thighL':(.095,-.240,.195),'shinL':(.106,-.235,.118),'footL':(.113,-.235,.046),
 'tail':(0,-.085,.235),'tailTip':(0,.075,.262),'earL':(.106,-.30,.70),'toeL':(.118,-.295,.018),'belly':(0,-.345,.275)}
for k in list(J):
    if k.endswith('L'): J[k[:-1]+'R']=(-J[k][0],)+J[k][1:]
Bi={k:i for i,k in enumerate(NAMES)}
# harmonic membership on the mesh
e=np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; w=1/np.maximum(np.linalg.norm(c[e[:,0]]-c[e[:,1]],axis=1),1e-3)
G=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); Lp=diags(np.asarray(G.sum(1)).ravel())-G
def harm(one,zero):
    fix=one|zero; fr=~fix; u=one.astype(float); u[fr]=spsolve(Lp[fr][:,fr].tocsc(),-(Lp[fr][:,fix]@u[fix])); return np.clip(u,0,1)
tail=(Y>-.062)&(Z<.42)
arm_seed=((A>.205)&(Z<.42)&(Y>-.33)&(Y<-.16))|((A>.225)&(Z<.44)&(Y<-.12)); arm_zero=(A<.13)|(Z>.50)|((A<.185)&(Z<.40))|(Z<.18)|tail|(Y<-.36)
arm=harm(arm_seed&~arm_zero,arm_zero)
belly_front=(Y<-.345)&(Z>.095)
leg_seed=(Z<.135)&~belly_front; leg_zero=(Z>.245)|((Y<-.38)&(Z>.1))|tail
leg=harm(leg_seed&~leg_zero,leg_zero)
head=harm(Z>.55,(Z<.465)|(A>.2)&(Z<.5))
W=np.zeros((n,25))
rest=np.ones(n)
def put(b,wv): W[:,Bi[b]]+=wv
# head / arms / legs take their share, the torso gets what is left
put('head',head*.92); put('neck',head*.08); rest=rest-head
a=arm*rest; el=ss(.392,.345,Z); wr=ss(.318,.282,Z)
for s,m in(('L',L),('R',~L)):
    put('arm'+s,a*m*(1-el)); put('fore'+s,a*m*el*(1-wr)); put('hand'+s,a*m*el*wr)
rest=rest-a; l=leg*rest; side=ss(-.028,.028,X); kn=ss(.142,.095,Z); an=ss(.066,.034,Z); to=ss(-.27,-.305,Y)*ss(.05,.03,Z)
for s,m in(('L',side),('R',1-side)):
    put('thigh'+s,l*m*(1-kn)); put('shin'+s,l*m*kn*(1-an)); put('foot'+s,l*m*kn*an*(1-to)); put('toe'+s,l*m*kn*an*to)
rest=rest-l
tb=ss(-.10,-.045,Y)*(Z<.42)*ss(.40,.36,Z)*np.exp(-(X/.075)**4); tb=np.where(tail,1,tb*(Y>-.10)*(np.hypot(X,Z-.235)<.07)); tt=ss(.0,.13,Y)*tb
put('tailTip',rest*tt); put('tail',rest*(tb-tt)); rest=rest*(1-tb)
by=np.exp(-(((X)/.165)**2+((Y+.47)/.115)**2+((Z-.235)/.125)**2)**1.3)*.85; put('belly',rest*by); rest=rest*(1-by)
sp=ss(.205,.285,Z); ch=ss(.31,.405,Z); put('hips',rest*(1-sp)); put('spine',rest*sp*(1-ch)); put('chest',rest*sp*ch)
W/=W.sum(1,keepdims=True)
# light smoothing over the surface, then the four strongest
D=diags(1/np.asarray(G.sum(1)).ravel())@G
for _ in range(2): W=.5*W+.5*(D@W)
ix=np.argsort(-W,1)[:,:4]; wv=np.take_along_axis(W,ix,1); wv/=wv.sum(1,keepdims=True); q=np.round(wv*255).astype(int); q[:,0]+=255-q.sum(1)
def g(p): p=np.array(p); return np.array([p[0]*K,p[2]*K,-(p[1]-YC)*K])
wp=np.array([g(J[k]) for k in NAMES]); nodes=[]
for i,k in enumerate(NAMES):
    o=wp[i]-(wp[PAR[i]] if PAR[i]>=0 else 0); d=dict(name=k,translation=[round(float(x),5) for x in o],rotation=[0,0,0,1]); ch_=[j for j,p in enumerate(PAR) if p==i]
    if ch_: d['children']=ch_
    nodes.append(d)
nodes+= [dict(name='tanuki_body',mesh=0,skin=0),dict(name='tanuki',children=[0,25])]
ibm=np.tile(np.eye(4),(25,1,1)); ibm[:,3,:3]=-wp   # column-major
p,nr,uv,idx,vi=split(z['co'],z['vn'],z['tri'],z['uv']); uv=np.c_[uv[:,0],1-uv[:,1]].astype(np.float32)
attrs=dict(POSITION=(conv(p,K,YC),'VEC3',5126,False),NORMAL=(conv(nr),'VEC3',5126,False),TEXCOORD_0=(uv,'VEC2',5126,False),
  JOINTS_0=(ix[vi].astype(np.uint8),'VEC4',5121,False),WEIGHTS_0=(q[vi].astype(np.uint8),'VEC4',5121,True))
anims=None
if len(sys.argv)>2:
    js=json.load(open(sys.argv[2])); anims=[(k,np.array(v['t']),[(NAMES.index(c['b']),c['p'],np.array(c['v'])) for c in v['ch']]) for k,v in js.items()]
build(sys.argv[1],attrs,idx,'/tmp/w/out/tex.jpg',nodes,dict(joints=list(range(25)),ibm=ibm.reshape(25,16)),anims,root=26,name='tanuki')
if not anims:
    json.dump(dict(names=NAMES,parent=PAR,world=wp.tolist()),open('/tmp/w/out/bones.json','w'))
    for k,i in Bi.items(): print(k,round(W[:,i].sum()),end=' ')
    # weight picture
    import colorsys; pal=np.array([colorsys.hsv_to_rgb((i*.381)%1,.75,.95) for i in range(25)]); np.save('/tmp/w/out/wcol.npy',W@pal)
