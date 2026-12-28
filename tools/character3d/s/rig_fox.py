import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *; from cfg import TAILS,tailpos; from scipy.spatial import cKDTree
YC=.0; O='/tmp/w/out_fox/'; TN=list(TAILS); 
z=np.load(O+'low.npz'); c=z['co']; X,Y,Z=c.T; A=abs(X); hv=np.load(O+'hi_v.npy'); hc=np.load(O+'hi_c.npy').max(1); V=np.median(hc[cKDTree(hv).query(c,k=9)[1]],1)
lab,u,d=tailpos(X,Z)
seed=(A>.338)&(d<.13)&(Z>.05)|(A>.285)&(Z>.50)&(d<.13)|((A>.20)&(Y>.05)&(d<.105)&(Z>.12)&((Y>.085)|(V>.42)|(A>.33)))|((A<=.20)&(Y>.085)&(V>.44)&(d<.06)&(Z<.80))
seed&=~((Z<.30)&(A<.30)&(Y<.10)); 
J={'root':(0,YC,0),'hips':(0,YC,.44),'spine':(0,.0,.52),'chest':(0,.0,.62),'neck':(0,-.01,.725),'head':(0,-.035,.765),'armL':(.162,-.015,.690),'foreL':(.250,-.015,.515),'handL':(.282,-.048,.385),
 'thighL':(.078,.0,.425),'shinL':(.150,-.015,.255),'footL':(.208,.050,.075),'toeL':(.245,-.035,.022),'tail':(0,.12,.46),'tailTip':(0,.2,.46),'earL':(.075,-.03,.875),
 'coatL1':(.150,-.075,.45),'coatL2':(.178,-.095,.335),'coatB1':(0,.085,.46),'coatB2':(0,.095,.34)}
ex=[('coatL1','hips'),('coatL2','coatL1'),('coatR1','hips'),('coatR2','coatR1'),('coatB1','hips'),('coatB2','coatB1')]
for k in ('coatL1','coatL2'): J[k.replace('L','R')]=(-J[k][0],)+J[k][1:]
US=(.04,.27,.50,.74)
for k,n in enumerate(TN):
    L=np.array(TAILS[n]); sl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(L,axis=0),axis=1))]; sl/=sl[-1]; par='chest' if L[0][1]>.62 else 'spine'
    for i,q in enumerate(US):
        x,h=np.interp(q,sl,L[:,0]),np.interp(q,sl,L[:,1]); m=seed&(lab==k)&(abs(u-q)<.07); y=np.median(Y[m]) if m.any() else .1; J[f't{k+1}_{i+1}']=(x,float(y),h); ex.append((f't{k+1}_{i+1}',par if i==0 else f't{k+1}_{i}'))
R=Rig(O,J,ex,1.62,YC); L=X>0
dark=(V<.36)&(A<.20)&(Y<.115)|(Y<.035)&(A<.335)&~((d<.12)&(A>.262)&(Z>.50))|(A<.03)
def segd(p,Q):
    o=np.full(len(p),9.)
    for a_,b_ in zip(Q[:-1],Q[1:]): a_=np.array(a_);b_=np.array(b_); t=np.clip((p-a_)@(b_-a_)/((b_-a_)@(b_-a_)),0,1); o=np.minimum(o,np.linalg.norm(p-(a_+t[:,None]*(b_-a_)),axis=1))
    return o
ad=segd(np.c_[A,Y,Z],[J['armL'],J['foreL'],J['handL'],(.290,-.055,.262)]); T9=(A>.338)|(Y>.062)&(A>.2)
AS=(ad<np.interp(Z,[.25,.38,.5,.6],[.052,.046,.040,.036]))&(Z<.60)&(A>.18)&~T9&~((A<.247)&(Z<.36))
AZ=(ad>np.interp(Z,[.25,.38,.5,.7],[.074,.066,.075,.10]))|(A<.128)|(Z>.76)|T9|(A<.236)&(Z<.345)
if not globals().get('CUT'):   # cut the places where the scan glued a hand to the coat or two tails together, then start again on the opened mesh
    CUT=True; t0=R.harm(seed,dark&~seed); a0=R.harm(AS&~AZ,AZ); T=z['tri']; q=np.zeros_like(T); lowz=Z[T].min(1)<.47; aa=a0[T]; ap=lowz&(((aa.max(1)>.06)&(aa.min(1)<.90))|((aa.max(1)>.06)&(ad[T].max(1)>.062)&(Z[T].min(1)<.40)))
    tt=(q>=10).all(1)&((q[:,0]!=q[:,1])|(q[:,1]!=q[:,2])); ok=~ap; print('cut faces',int((~ok).sum())); np.savez(O+'low2.npz',co=z['co'],vn=z['vn'],tri=T[ok],uv=z['uv'][ok]); R=Rig(O,J,ex,1.62,YC,'low2.npz')
tl=R.harm(seed,dark&~seed); H=np.zeros((R.n,9)); H[np.arange(R.n),lab]=1; D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G
for _ in range(4): H=.5*H+.5*(D@H)
rest0=R.rest.copy(); used=np.zeros(R.n); uu=np.interp(u,US,(0,1,2,3))+np.where(u<US[0],(u-US[0])/.23,0)
for k in range(9):
    s=tl*H[:,k]; w=[np.clip(uu-i+.5,0,1) if i else np.ones(R.n) for i in range(4)]
    for i in range(4): R.put(f't{k+1}_{i+1}',s*(w[i]-(w[i+1] if i<3 else 0)))
    used+=s
R.rest=np.clip(1-used,0,1)
hd=R.harm((Z>.80)|(Y<-.125)&(Z>.735)&(A<.09),(Z<.70)|(Y>.045)&(Z<.79)|(A>.13)); ear=ss(.875,.915,Z)*ss(.02,.045,A); 
for s,m in(('L',L),('R',~L)): R.put('ear'+s,R.rest*hd*ear*m*.8)
R.put('head',R.rest*hd*(1-ear*.8)*.93); R.put('neck',R.rest*hd*(1-ear*.8)*.07); R.rest=R.rest*(1-hd)
arm=R.harm(AS&~AZ,AZ); arm=np.where(Z<.45,(arm>.5)*1.,arm); el=ss(.565,.475,Z); wr=ss(.415,.365,Z)
for s,m in(('L',L),('R',~L)): R.take(arm*m,{'arm'+s:1-el,'fore'+s:el*(1-wr),'hand'+s:el*wr})
leg=R.harm((Z<.27),(Z>.475)|(Y>.07)&(Z>.33)); kn=ss(.30,.215,Z); an=ss(.105,.065,Z); to=ss(-.015,-.045,Y)*ss(.055,.035,Z); side=ss(-.025,.025,X); S=leg*R.rest
fr=ss(-.055,-.085,Y)*ss(.45,.36,Z)*ss(.05,.10,A)*ss(.13,.18,Z)*.55; bk_=ss(.055,.085,Y)*ss(.46,.38,Z)*ss(.19,.14,Z*0+A)*ss(.12,.17,Z)*.7
for s,m in(('L',side),('R',1-side)):
    q=S*m*(1-np.clip(fr+bk_,0,1))
    for b,f in {'thigh':1-kn,'shin':kn*(1-an),'foot':kn*an*(1-to),'toe':kn*an*to}.items(): R.put(b+s,q*f)
R.rest=R.rest-S*(1-np.clip(fr+bk_,0,1))
for s,m in(('L',L),('R',~L)): R.chain(fr*m*ss(.47,.40,Z),['coat'+s+'1','coat'+s+'2'],(.45-Z)/.115)
R.chain(bk_*ss(.47,.40,Z),['coatB1','coatB2'],(.46-Z)/.12)
sp=ss(.45,.55,Z); ch=ss(.55,.67,Z); R.take(np.ones(R.n),{'hips':1-sp,'spine':sp*(1-ch),'chest':sp*ch})
w3=arm[R.t]; bad=(w3.max(1)-w3.min(1)>.4)&(Z[R.t].min(1)<.345)|(w3.max(1)>.3)&(ad[R.t].max(1)>.058)&(Z[R.t].min(1)<.33); print('cut again',int(bad.sum())); R.z['tri']=R.z['tri'][~bad]; R.z['uv']=R.z['uv'][~bad]

yc=np.zeros(R.n)
for k in range(9):
    for q in np.linspace(0,1,14):
        m=(tl>.5)&(lab==k)&(abs(u-q)<.06)
        if m.sum()>3: yc[(lab==k)&(abs(u-q)<=.04)]=(np.percentile(Y[m],8)+np.percentile(Y[m],92))/2
ax=np.zeros((R.n,2))
for k,n in enumerate(TN):
    L_=np.array(TAILS[n]); sl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(L_,axis=0),axis=1))]; sl/=sl[-1]; m=lab==k; ax[m]=np.c_[np.interp(u[m],sl,L_[:,0]),np.interp(u[m],sl,L_[:,1])]
rn=np.c_[X-ax[:,0],(Y-yc)*1.1,Z-ax[:,1]]; rn/=np.linalg.norm(rn,axis=1,keepdims=True)+1e-9; g=(ss(.6,.95,tl)*ss(.08,.2,u)*.75)[:,None]; vn=R.z['vn']*(1-g)+rn*g; R.z['vn']=vn/(np.linalg.norm(vn,axis=1,keepdims=True)+1e-9)
R.scraps(); R.done(2); R.repose({'thighL':15,'footL':-15,'thighR':-15,'footR':15})
R.write(sys.argv[1],'fox',O+'tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3:
    print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names) if R.W[:,i].sum()>0}); print('tail dirs',{n:(np.array(L[-3])-np.array(L[1])).round(2).tolist() for n,L in TAILS.items()})
    import colorsys; rng=np.random.default_rng(3); pal=np.array([colorsys.hsv_to_rgb((i*.381)%1,.8 if i%2 else .5,.95) for i in range(len(R.names))]); np.save(O+'wcol.npy',R.W@pal); np.save(O+'wco.npy',R.c)
