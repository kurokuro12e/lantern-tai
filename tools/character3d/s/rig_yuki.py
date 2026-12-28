import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *
YC=-.065; O='/tmp/w/out_yuki/'; K=1.75
z=np.load(O+'low.npz'); c=z['co']; X,Y,Z=c.T; A=abs(X); L=X>0
J={'root':(0,YC,0),'hips':(0,-.085,.570),'spine':(0,-.085,.640),'chest':(0,-.085,.720),'neck':(0,-.080,.815),'head':(0,-.085,.845),'armL':(.082,-.075,.775),'foreL':(.168,-.075,.650),'handL':(.252,-.090,.535),
 'thighL':(.05,-.08,.50),'shinL':(.05,-.08,.28),'footL':(.05,-.08,.06),'toeL':(.05,-.14,.02),'tail':(0,.08,.4),'tailTip':(0,.12,.4),'earL':(.09,-.04,.9),
 'hairC1':(0,.01,.870),'hairC2':(0,.090,.700),'hairC3':(0,.150,.520),'hairC4':(0,.180,.350),'hairL1':(.095,.0,.800),'hairL2':(.185,.050,.640),'hairL3':(.250,.075,.460),'hairL4':(.262,.080,.310),
 'slvL1':(.212,-.080,.530),'slvL2':(.205,-.085,.400),'sash1':(0,-.175,.620),'sash2':(0,-.185,.555),'sk1':(0,-.080,.500),'sk2':(0,-.075,.340),'sk3':(0,-.070,.180)}
ex=[('hairC1','head'),('hairC2','hairC1'),('hairC3','hairC2'),('hairC4','hairC3'),('hairL1','head'),('hairL2','hairL1'),('hairL3','hairL2'),('hairL4','hairL3'),('hairR1','head'),('hairR2','hairR1'),('hairR3','hairR2'),('hairR4','hairR3'),
 ('slvL1','foreL'),('slvL2','slvL1'),('slvR1','foreR'),('slvR2','slvR1'),('sash1','hips'),('sash2','sash1'),('sk1','hips'),('sk2','sk1'),('sk3','sk2')]
for k in list(J):
    if k[-2]=='L' and k[-1].isdigit(): J[k.replace('L','R')]=(-J[k][0],)+J[k][1:]
R=Rig(O,J,ex,K,YC)
skb=np.interp(Z,[0,.1,.2,.3,.5,.7,.8,.9],[.21,.16,.105,.055,-.012,-.015,-.01,-.02]); hw=np.interp(Z,[0,.1,.2,.3,.4,.5,.6,.7,.8],[.30,.24,.19,.155,.125,.105,.085,.08,.075])
hair=(Y>skb+.030)&(Z>.17); trunk=(A<hw)&(Y<skb+.012)&(Z<.80); sleeve=(A>hw+.028)&(Y<-.012)&(Z<.62)&(Z>.22)
hands=(A>.245)&(Z<.55)&(Z>.40)&(Y<-.055)
def member():
    a=R.harm((sleeve|hands)&~hair,hair|trunk|(Z>.79)|(Z<.21)); h=R.harm(hair|(Z>.875),(trunk&(Z<.79))|(sleeve&(A<.27))|hands); return a,h
arm,hd=member(); T=R.z['tri']; aa=arm[T]; hh=hd[T]
R.cut(((aa.max(1)>.45)&(aa.min(1)<=.45)&(Z[T].max(1)<.625))|((aa.max(1)>.55)&(hh.max(1)>.5))|((hh.max(1)>.65)&(hh.min(1)<.35)&(Z[T].max(1)<.70))); arm,hd=member()
for _ in range(2):
    T=R.z['tri']; aa=arm[T]; R.cut((aa.max(1)>.5)&(aa.min(1)<=.5)&(Z[T].max(1)<.63)); arm,hd=member()
hair_u=np.clip((.87-Z)/.170,0,4); side=ss(.07,.17,A); back=hd*ss(-.045,.02,Y-.0*Z)*ss(.90,.80,Z+.25*np.clip(Y,0,.2)*0)
back=np.maximum(back,hd*ss(.80,.72,Z)*(Z<.80)); 
R.chain(back*(1-side),['hairC1','hairC2','hairC3','hairC4'],hair_u)
for s,m in(('L',L),('R',~L)): R.chain(np.where(m,back*side/np.maximum(1-back*(1-side),1e-6),0),['hair'+s+'1','hair'+s+'2','hair'+s+'3','hair'+s+'4'],np.clip((.80-Z)/.163,0,4))
R.take(np.clip(np.where(R.rest>1e-6,hd*(1-back)/np.maximum(1-back,1e-6),0),0,1),{'head':.95,'neck':.05})
el=ss(.120,.200,A); wr=np.maximum(ss(.235,.270,A)*ss(.56,.52,Z)*(Y<-.05),0); hand=wr*(hands|(A>.27)); hang=ss(.545,.47,Z)*(1-hand)*ss(.10,.16,A)
for s,m in(('L',L),('R',~L)):
    w=arm*m; R.take(w*hand,{'hand'+s:1.}); R.chain(w*hang,['slv'+s+'1','slv'+s+'2'],(.53-Z)/.13); R.take(w,{'arm'+s:1-el,'fore'+s:el})
sa=(abs(X)<.032)&(Y<-.168)&(Z<.628)&(Z>.49); D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G; q=np.where(sa,1,.5*(D@sa.astype(float))); R.chain(q*ss(.635,.60,Z),['sash1','sash2'],(.62-Z)/.065)
R.chain(ss(.56,.46,Z),['sk1','sk2','sk3'],(.50-Z)/.16)
sp=ss(.58,.66,Z); ch=ss(.66,.77,Z); R.take(np.ones(R.n),{'hips':1-sp,'spine':sp*(1-ch),'chest':sp*ch})
R.scraps(20); R.done(2); dz=.045; R.c=R.z['co']=R.c-np.array([0,0,dz]); R.J={k:(p if k=='root' else (p[0],p[1],p[2]-dz)) for k,p in R.J.items()}; R.write(sys.argv[1],'yuki',O+'tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3:
    print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names) if R.W[:,i].sum()>0})
    import colorsys; pal=np.array([colorsys.hsv_to_rgb((i*.381)%1,.8 if i%2 else .5,.95) for i in range(len(R.names))]); np.save(O+'wcol.npy',R.W@pal); np.save(O+'wco.npy',R.c); np.savez(O+'low_w.npz',tri=R.z['tri'])
