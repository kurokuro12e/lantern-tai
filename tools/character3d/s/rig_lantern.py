import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *
YC=.012
J={'root':(0,YC,0),'hips':(0,YC,.285),'spine':(0,YC,.42),'chest':(0,YC,.60),'neck':(0,YC,.80),'head':(0,YC,.865),'armL':(.178,.02,.545),'foreL':(.226,.012,.472),'handL':(.270,-.008,.362),
 'thighL':(.082,.014,.255),'shinL':(.100,.012,.172),'footL':(.112,.022,.052),'toeL':(.120,-.02,.016),'tail':(0,.10,.3),'tailTip':(0,.12,.3),'earL':(.08,YC,.9),
 'tongue1':(-.003,-.128,.470),'tongue2':(.004,-.165,.390),'tongue3':(-.052,-.182,.300),'tongue4':(-.030,-.190,.215),'handle':(0,YC,.915),'tassel1':(.137,0,.900),'tassel2':(.165,-.005,.82)}
R=Rig('/tmp/w/out_lantern/',J,[('tongue1','spine'),('tongue2','tongue1'),('tongue3','tongue2'),('tongue4','tongue3'),('handle','head'),('tassel1','head'),('tassel2','tassel1')],1.5,YC)
X,Y,Z=R.c.T; A=abs(X); L=X>0
tas=R.harm((X>.152)&(Z<.885)&(Z>.72)&(X<.22)&(np.hypot(X-.168,Y)<.05),(X<.125)|(Z<.70)&(X<.19)|(Y>.05)|(Y<-.1)|(Z>.94)) if ((X>.152)&(Z>.72)).any() else 0
han=R.harm(Z>.945,Z<.915); R.take(han,{'handle':1})
R.chain(tas,['tassel1','tassel2'],(.90-Z)/.08)
arm=R.harm((A>.215)&(Z<.52),(A<.178)|(Z>.60)); el=ss(.495,.45,Z); wr=ss(.375,.345,Z)
for s,m in(('L',L),('R',~L)): R.take(arm*m,{'arm'+s:1-el,'fore'+s:el*(1-wr),'hand'+s:el*wr})
tg=R.harm((Y<-.15)&(Z<.40)&(A<.13),(Y>-.118)|(Z>.485)|(Z<.38)&(Z>.21)&(Y>-.135)); R.chain(tg,['tongue1','tongue2','tongue3','tongue4'],(.475-Z)/.088)
leg=R.harm((Z<.215)&(Y>-.12),(Z>.262)); kn=ss(.195,.150,Z); an=ss(.068,.040,Z); to=ss(-.005,-.035,Y)*ss(.045,.03,Z)
for s,m in(('L',L),('R',~L)): R.take(leg*m,{'thigh'+s:1-kn,'shin'+s:kn*(1-an),'foot'+s:kn*an*(1-to),'toe'+s:kn*an*to})
hd=ss(.835,.875,Z); sp=ss(.30,.46,Z); ch=ss(.48,.70,Z); R.take(np.ones(R.n),{'head':hd,'hips':(1-hd)*(1-sp),'spine':(1-hd)*sp*(1-ch),'chest':(1-hd)*sp*ch})
R.done(1); wp=R.write(sys.argv[1],'lantern','/tmp/w/out_lantern/tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3: print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names) if R.W[:,i].sum()>0})
