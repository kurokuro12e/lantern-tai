import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *
YC=.0
J={'root':(0,YC,0),'hips':(0,YC,.43),'spine':(0,.0,.50),'chest':(0,.01,.60),'neck':(0,.01,.735),'head':(0,-.01,.775),'armL':(.198,.01,.695),'foreL':(.262,-.018,.490),'handL':(.282,-.075,.365),
 'thighL':(.085,-.01,.365),'shinL':(.112,-.022,.205),'footL':(.135,-.005,.062),'toeL':(.145,-.105,.020),'tail':(0,.12,.4),'tailTip':(0,.14,.35),'earL':(.09,0,.84),
 'mane1':(0,.075,.80),'mane2':(0,.135,.70),'flap1':(0,-.150,.455),'flap2':(0,-.165,.350)}
R=Rig('/tmp/w/out_oni/',J,[('mane1','head'),('mane2','mane1'),('flap1','hips'),('flap2','flap1')],1.75,YC)
X,Y,Z=R.c.T; A=abs(X); L=X>0
fl=R.harm((A<.055)&(Y<-.12)&(Z<.41),(A>.125)|(Z>.475)|(Y>-.075)); R.chain(fl,['flap1','flap2'],(.455-Z)/.105)
face=(Y<-.05)&(Z>.765)&(A<.08); hd=R.harm((Z>.865)|face,(Z<.70)&(Y<.05)|(Z<.60)|(A>.15)&(Z<.78)&(Y<.10)); mane=ss(.05,.11,Y)*ss(.86,.78,Z)*ss(.17,.13,A*.8)
u=np.clip((.82-Z)/.12,0,2); mw=np.clip(mane,0,1)
R.take(hd,{'neck':(1-mw)*.10,'head':(1-mw)*.90,'mane1':mw*np.clip(1.35-u,0,1),'mane2':mw*(1-np.clip(1.35-u,0,1))})
arm=R.harm((A>.232)&(Z<.64)|(A>.21)&(Z<.40)&(Y<-.09),(A<.150)|(Z>.80)|(Z<.17)|(A<.208)&(Z<.44)&(Y>-.07)|(A<.175)&(Z<.62)); el=ss(.525,.455,Z); wr=ss(.385,.340,Z)
for s,m in(('L',L),('R',~L)): R.take(arm*m,{'arm'+s:1-el,'fore'+s:el*(1-wr),'hand'+s:el*wr})
leg=R.harm((Z<.255)&(Y>-.2),(Z>.455)); side=ss(-.03,.03,X); kn=ss(.24,.17,Z); an=ss(.085,.05,Z); to=ss(-.075,-.115,Y)*ss(.06,.035,Z)
for s,m in(('L',side),('R',1-side)):
    pass
S=leg*R.rest
for s,m in(('L',side),('R',1-side)):
    for b,f in {'thigh':1-kn,'shin':kn*(1-an),'foot':kn*an*(1-to),'toe':kn*an*to}.items(): R.put(b+s,S*m*f)
R.rest=R.rest-S
sp=ss(.44,.53,Z); ch=ss(.53,.65,Z); R.take(np.ones(R.n),{'hips':1-sp,'spine':sp*(1-ch),'chest':sp*ch})
R.done(2); R.write(sys.argv[1],'oni','/tmp/w/out_oni/tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3: print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names) if R.W[:,i].sum()>0})
