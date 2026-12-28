import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *; from scipy.spatial import cKDTree
YC=-.098; O='/tmp/w/out_kappa/'; K=1.42
z=np.load(O+'low.npz'); c=z['co']; X,Y,Z=c.T; A=abs(X); L=X>0
hv=np.load(O+'hi_v.npy'); hc=np.median(np.load(O+'hi_c.npy')[cKDTree(hv).query(c,k=9)[1]],1); navy=(hc[:,2]>hc[:,0]+.03)&(hc.max(1)<.42)
r=np.sqrt((X/.268)**2+((Y-.09)/.2)**2+((Z-.53)/.222)**2); shell=(Y>.03)&(r>.80)&(r<1.25)&(Z>.29)&~(navy&(Z>.64)&(Y<.10))
J={'root':(0,YC,0),'hips':(0,YC,.285),'spine':(0,YC+.005,.36),'chest':(0,YC+.01,.455),'neck':(0,YC+.01,.635),'head':(0,YC,.665),'armL':(.098,-.085,.592),'foreL':(.178,-.088,.468),'handL':(.243,-.092,.352),
 'thighL':(.070,-.10,.280),'shinL':(.106,-.10,.168),'footL':(.130,-.092,.056),'toeL':(.150,-.165,.018),'tail':(0,.05,.3),'tailTip':(0,.1,.3),'earL':(.13,-.12,.76),
 'box':(-.110,-.205,.428),'flask':(.085,-.215,.445),'sash':(.0,-.205,.440),'hairL':(.165,-.10,.80),'hemL':(.09,-.15,.345),'hemB':(0,-.02,.345)}
ex=[('box','hips'),('flask','hips'),('sash','hips'),('hairL','head'),('hairR','head'),('hemL','hips'),('hemR','hips'),('hemB','hips')]
R=Rig(O,J,ex,K,YC)
R.take(shell*1.,{'chest':1.})
hd=R.harm(((Z>.72)&~shell)|(navy&(Z>.665)&~shell),(Z<.635)|shell); lock=ss(.150,.205,A)*ss(.90,.84,Z)*hd
hd=np.where(shell,0,hd)
for s,m in(('L',L),('R',~L)): R.take(lock*m*.9,{'hair'+s:1.})
R.take(hd,{'head':.94,'neck':.06})
AS=(A>.200)&(Z<.44)&(Y<.0)|(A>.215)&(Z<.50)&(Y<.0); AZ=shell|(A<.105)|(Y>.012)|(A<.158)&(Z<.44)|(Z>.655)|(Z<.24)
def segd(p,Q):
    o=np.full(len(p),9.)
    for a_,b_ in zip(Q[:-1],Q[1:]): a_=np.array(a_);b_=np.array(b_); t=np.clip((p-a_)@(b_-a_)/((b_-a_)@(b_-a_)),0,1); o=np.minimum(o,np.linalg.norm(p-(a_+t[:,None]*(b_-a_)),axis=1))
    return o
arm=R.harm(AS&~AZ,AZ); ad=segd(np.c_[A,Y,Z],[J['foreL'],J['handL'],(.262,-.095,.29)]); T=R.z['tri']; aa=arm[T]; zz=Z[T]; cream=((hc.min(1)>.45)&(Z<.42)&(A<.225))[T]
cut=(zz.max(1)<.44)&(aa.max(1)>.05)&((aa.min(1)<.5)|(ad[T].max(1)>.075)|cream.any(1)&(aa.max(1)>.2)); arm=np.where((Z<.42),((arm>.5)&(ad<.085))*1.,arm)
R.cut(cut)
el=ss(.525,.425,Z); wr=ss(.375,.335,Z)
for s,m in(('L',L),('R',~L)): R.take(arm*m,{'arm'+s:1-el,'fore'+s:el*(1-wr),'hand'+s:el*wr})
# things that hang from the belt: chosen by their colour and how far they stand out
br=(hc[:,0]>hc[:,2]*1.7)&(hc.max(1)<.62)
box=(X>-.185)&(X<-.045)&(Y<-.178)&(Z>.285)&(Z<.425)&((Y<-.205)|br); fl=(np.hypot(X-.085,(Y+.232))<.043)&(Z>.29)&(Z<.55); sas=(abs(X-.0)<.035)&(Y<-.196)&(Z<.435)&(Z>.33)&(hc[:,0]>hc[:,1]*1.35)
for b,m in (('box',box),('flask',fl),('sash',sas)):
    q=m.astype(float); D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G; q=np.where(m,1,(D@q)*.5); R.take(q,{b:1.})
leg=R.harm((Z<.20),(Z>.335)|(Y>.02)&(Z>.22)|box|fl|sas); kn=ss(.205,.135,Z); an=ss(.085,.045,Z); to=ss(-.125,-.165,Y)*ss(.055,.035,Z); side=ss(-.022,.022,X)
coat=(hc.max(1)>.62)&(hc[:,0]>hc[:,1]*.98)&(Z>.20)&(Z<.36)&(A<.20); D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G; coat=coat*1.
for _ in range(2): coat=.5*coat+.5*(D@coat)
hem=coat*ss(.345,.27,Z)*.30; S=leg*R.rest*(1-hem*.9)
for s,m in(('L',side),('R',1-side)):
    for b,f in {'thigh':1-kn,'shin':kn*(1-an),'foot':kn*an*(1-to),'toe':kn*an*to}.items(): R.put(b+s,S*m*f)
R.rest=R.rest-S; bk=ss(-.09,-.04,Y); R.take(hem,{'hemB':bk,'hemL':(1-bk)*side,'hemR':(1-bk)*(1-side)})
sp=ss(.29,.38,Z); ch=ss(.38,.49,Z); R.take(np.ones(R.n),{'hips':1-sp,'spine':sp*(1-ch),'chest':sp*ch})
R.scraps(); R.done(1)
W0=R.W; W0[shell]=0; W0[shell,3]=1; R.W=W0
R.repose({'armL':-6,'armR':6,'thighL':6,'footL':-6,'thighR':-6,'footR':6})
R.write(sys.argv[1],'kappa',O+'tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3:
    print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names)})
    import colorsys; pal=np.array([colorsys.hsv_to_rgb((i*.381)%1,.8 if i%2 else .5,.95) for i in range(len(R.names))]); np.save(O+'wcol.npy',R.W@pal); np.save(O+'wco.npy',R.c)
