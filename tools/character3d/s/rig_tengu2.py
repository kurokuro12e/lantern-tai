D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G
def soft_(m,n=2):
    m=np.asarray(m,float)
    for _ in range(n): m=.5*m+.5*(D@m)
    return m
def segd(p,Q):
    o=np.full(len(p),9.)
    for a_,b_ in zip(Q[:-1],Q[1:]): a_=np.array(a_);b_=np.array(b_); t_=np.clip((p-a_)@(b_-a_)/((b_-a_)@(b_-a_)),0,1); o=np.minimum(o,np.linalg.norm(p-(a_+t_[:,None]*(b_-a_)),axis=1))
    return o
P3=np.c_[X,Y,Z]
# 1 fan and the hand that holds it, with its red tassel
fan=(X<-.128)&(Z>.652)&(Y<-.035)&~red&~white; tasR=(X<-.215)&(X>-.27)&(Z<.575)&(Z>.50)&red&(Y<-.06)
handR=((X<-.185)&(Z>.535)&(Z<.665)&(Y<-.055)&red)|fan|tasR; handL=(X>.205)&(Z>.52)&(Y<-.05)&(red)
slv=((A>.165)&(Z>.42)|(Z>.26)&(Y<-.01)&(A>np.where(L,.180,.205)))&(Z<.575)
hairz=white&(Z>.44)&(Y>-.02)
bodyz=(A<.085)&(Z<.67)|(Z<.24)|((Z<.42)&((A<np.where(L,.155,.18))|(Y>.035)))
armAx=[(.100,.005,.655),(.170,.0,.590),(.215,-.085,.590)]; dA=segd(np.c_[A,Y,Z],armAx)
AS=handR|handL|(slv&(A>.18)&~hairz)|((dA<.045)&(A>.150)&(Z<.62)&~hairz)
AZ=(bodyz|(hairz&(Z>.47))|(Z>.685)&~fan)&~handR&~handL
arm=R.harm(AS&~AZ,AZ)
if 'CUT2' not in globals():
    CUT2=True; T=R.z['tri']; aa=arm[T]; hz=hairz[T]; h01=(handR|fan)[T]
    bad=((aa.max(1)>.75)&(aa.min(1)<.25))|(hz.any(1)&~hz.all(1)&(aa.max(1)>.5)&(aa.min(1)<.6))|((Z[T].max(1)<.55)&(aa.max(1)>.4)&(aa.min(1)<.4))|(fan[T].any(1)&(red&(X>-.15)|white)[T].any(1)); pn=((X>.20)&(Z>.655)&~handL); hb=((X<.215)&(Z<.70)|(Z<.652)); po=(X>.215)&(Z>.64)&(Z<.72); q=R.harm(pn&(Z>.72),(Z<.655)|(X<.12)); w3=q[T];  bad|=((Y[T].min(1)>.03)&(Z[T].max(1)<.52)&(aa.max(1)>.2)&(aa.min(1)<.75)&(A[T].max(1)<.24)); R.cut(bad); arm=R.harm(AS&~AZ,AZ); T=R.z['tri']; aa=arm[T]; R.cut((Y[T].min(1)>.02)&(Z[T].max(1)<.565)&(aa.max(1)-aa.min(1)>.13)&(A[T].max(1)<.24)); D=diags(1/np.maximum(np.asarray(R.G.sum(1)).ravel(),1e-9))@R.G; arm=R.harm(AS&~AZ,AZ)
np.save(O+'armw.npy',arm)
# along the arm: upper, fore, hand; what hangs below the forearm is sleeve
def split(m,s):
    sx=1 if s=='L' else -1; x=X*sx; el=ss(.145,.190,x+.25*np.clip(-Y,0,.2)); hand=soft_(handL if s=='L' else (handR&~fan&~tasR),1); wr=np.maximum(hand,ss(-.075,-.105,Y)*ss(.205,.235,x)*ss(.545,.57,Z))
    hang=ss(.555,.500,Z)*ss(.125,.165,x)*(1-hand); w=arm*m
    if s=='R': R.take(w*soft_(fan,1),{'handR':.35,'fan':.65}); R.take(arm*m*soft_(tasR,1),{'fanT':1.})
    R.take(w*hand,{'hand'+s:1.}); R.chain(w*hang,['slv'+s+'1','slv'+s+'2'],(.555-Z)/.115)
    R.take(w,{'arm'+s:1-el,'fore'+s:el*(1-wr),'hand'+s:el*wr})
split(L*1.,'L'); split((~L)*1.,'R')
# 2 head, pony tail, cord, the long hair behind
stole=(X>.012)&(X<.150)&(Z<.72)&(Z>.33)&(Y<-.03)
hd=R.harm(((Z>.735)&~fan)|(hairz&(Z<.71)&((Y>.055)|(A>.13)))|(red&(Z>.70)&(X>-.15)),((Z<.685)&~hairz&~(red&(Z>.68)&(X>-.15)))|(Z<.42)); 
cord=soft_((b_>r_+.06)&(V<.62)&(X>.055)&(Z>.72)&(Z<.90)&(Y<.03)|((X>.12)&(X<.225)&(Z>.73)&(Z<.83)&(Y<.0)&~white),2)
R.chain(hd*cord,['cord1','cord2'],np.hypot(X-.075,Z-.865)/.09)
PL=np.array([J[k] for k in ('pony1','pony2','pony3','pony4')]+[(.285,.05,.70)]); u=np.zeros(R.n); best=np.full(R.n,9.)
for i in range(4):
    d_=PL[i+1]-PL[i]; t_=np.clip((P3-PL[i])@d_/(d_@d_),0,1); q=np.linalg.norm(P3-PL[i]-t_[:,None]*d_,axis=1); m=q<best; best=np.where(m,q,best); u=np.where(m,i+t_,u)
pony=soft_(((Z>.90)&(X>.0)|(X>.115)&(Z>.80)|(X>.195)&(Z>.690)|(X>.172)&(Z>.738)&(Y>-.03)),2)*ss(.0,.09,X); R.chain(hd*pony,['pony1','pony2','pony3','pony4'],u)
back=hd*ss(.02,.07,Y+.35*np.clip(.70-Z,0,.2))*ss(.80,.70,Z)*soft_(hairz,1); R.chain(back*.92,['hairB1','hairB2','hairB3'],(.79-Z)/.115)
R.take(hd,{'head':.95,'neck':.05})
# 3 things on the belt and the stole
tas=soft_(orange&(abs(X+.005)<.055)&(Z<.545)&(Z>.36)&(Y<-.07),1); R.chain(tas,['tas1','tas2'],(.545-Z)/.08)
bell=soft_((np.hypot(X+.072,Z-.488)<.034)&(Y<-.085)&(r_-b_>.15)&~orange,1); R.take(bell,{'bell':1.})
R.chain(soft_(stole&(Z<.55),2)*ss(.56,.50,Z)*.95,['stole1','stole2'],(.54-Z)/.10)
sb=(X>.03)&(X<.17)&(Y>.045)&(Z<.50)&(Z>.30)&((b_>r_+.02)|white); R.take(soft_(sb,2)*ss(.51,.45,Z)*.9,{'stoB':1.})
# 4 legs, skirts, trunk
leg=R.harm((Z<.255),(Z>.445)|((Y>.10)&(Z>.28))); kn=ss(.305,.225,Z); an=ss(.150,.105,Z); to=0*Z; side=ss(-.022,.022,X)
skirt=soft_(((g_>r_+.03)|((r_>.6)&(r_-b_>.10)))&(Z>.25)&(Z<.45)&(A<.20),1)*ss(.44,.35,Z); S=leg*R.rest*(1-skirt*.55)
for s,m in(('L',side),('R',1-side)):
    for b,f in {'thigh':1-kn,'shin':kn*(1-an),'foot':kn*an*(1-to),'toe':kn*an*to}.items(): R.put(b+s,S*m*f)
R.rest=R.rest-S; bk=ss(.02,.06,Y); R.take(skirt,{'hemB':bk,'hemL':(1-bk)*side,'hemR':(1-bk)*(1-side)})
sp=ss(.41,.52,Z); ch=ss(.52,.63,Z); R.take(np.ones(R.n),{'hips':1-sp,'spine':sp*(1-ch),'chest':sp*ch})
R.scraps(); R.done(1); R.repose({'thighL':0})
R.write(sys.argv[1],'tengu',O+'tex.jpg',sys.argv[2] if len(sys.argv)>2 else None)
if len(sys.argv)<3:
    print({k:int((R.W[:,i]>.5).sum()) for i,k in enumerate(R.names)})
    import colorsys; pal=np.array([colorsys.hsv_to_rgb((i*.381)%1,.8 if i%2 else .5,.95) for i in range(len(R.names))]); np.save(O+'wcol.npy',R.W@pal); np.save(O+'wco.npy',R.c); np.savez(O+'low_w.npz',tri=R.z['tri'])
