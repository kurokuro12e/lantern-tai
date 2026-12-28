import numpy as np
D='/tmp/w/in/'
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
class Lantern:
    src=D+'lantern_tripo.glb'; pic=D+'lantern-yokai.png'; out='/tmp/w/out_lantern/'; tris=5200; res=1536; tex=1024; q=86; bev=.012
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.42); face=(Y<-.12)&(Z>.36)&(Z<.76); w[face]=.8
        limb=(A>.205)&(Z<.56)|(Z<.215)&(Y>-.09); w[limb]=.62; w[(Z<.07)|((A>.24)&(Z<.36))]=.72; w[(Y>.02)&(Z>.26)&(A<.2)]=.12; w[Z>.87]=.5; w[(Y<-.13)&(Z<.45)&(A<.1)]=.6; return w
    def uvk(c): return 1.45 if (c.y<-.12 and .4<c.z<.78) else .62 if (c.y>.03 and .25<c.z<.86) else 1.0
    def gray(P,C,N):
        V=C.max(-1); s=(V-C.min(-1))/np.maximum(V,1e-3); eye=(P[...,1]<-.15)&(P[...,2]>.5)&(P[...,2]<.75); return ss(.24,.14,s)*ss(.30,.38,V)*~eye
    def post(F,P,N,wt):
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); V=F.max(-1); f=1-wt
        body=(Z>.285)&(Z<.862)&(A<.19); red=np.array([.72,.21,.17])
        k=(body&(Y>-.09)&(V<.5))*ss(.50,.42,V)*f; F=F*(1-k[...,None])+red*k[...,None]
        rib=body*f*(.50*ss(.05,.55,-N[...,2])+.12*ss(.0,.5,N[...,2])*0); F=F*(1-rib[...,None]*np.array([.75,1,1]))
        limb=((Z<.225)&(Y>-.12))|((A>.2)&(Z<.55)&(Y>-.12)); gold=(F[...,0]-F[...,2]>.16)&(F[...,1]>.3); k=(limb&~gold)*f; b=np.array([.27,.215,.205])*(.75+.6*F.mean(-1,keepdims=True)); F=F*(1-k[...,None])+b*k[...,None]
        ring=((Z>.865)&(V<.42))*f; F=F*(1-ring[...,None])+np.array([.17,.16,.18])*ring[...,None]; return F
class Oni:
    src=D+'red-oni_tripo.glb'; pic=D+'red-oni.png'; out='/tmp/w/out_oni/'; tris=14500; res=2048; tex=1024; q=88; bev=.012
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.5); w[(Y<-.02)&(Z>.72)&(Z<.88)&(A<.09)]=.95; w[(A>.2)&(Z<.42)]=.72; w[Z<.09]=.65; w[Z>.86]=.6; w[(Y>.02)&(Z<.6)]=.3; return w
    def uvk(c): return 1.7 if (c.y<-.02 and .72<c.z<.86 and abs(c.x)<.09) else .75 if c.y>.04 else 1.0
    def gray(P,C,N):
        V=C.max(-1); s=(V-C.min(-1))/np.maximum(V,1e-3); return ss(.26,.15,s)*ss(.27,.34,V)
    def post(F,P,N,wt):
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); f=1-wt; R,G,B=F[...,0],F[...,1],F[...,2]
        def to(F,k,c): return F*(1-k[...,None])+c*k[...,None]
        lum=F.mean(-1,keepdims=True); redd=ss(.09,.16,R-G); dk=np.array([.108,.102,.145])
        hz=ss(.0,.075,Y)*ss(.585,.625,Z)*ss(.93,.89,Z)*(1-redd*ss(.72,.66,Z))*~((A>.16)&(X>0)&(Z<.80)&(Y<.10)); hair=hz*f; lk=.5+.5*np.sin(np.arctan2(X,Y+.02)*46+5*np.sin(Z*28)); F=to(F,hair,dk*(.75+.55*lk)[...,None]+.12*lum*np.array([.8,.85,1.2]))
        arm=((X>.165)&(Z>.60)&(Z<.77)&(Y>-.07)&(Y<.125)&(R-G>.13)&(G<.32))*f; F=to(F,arm*.9,np.array([.17,.155,.215])+.08*lum)
        sk=ss(-.01,.07,Y)*ss(.215,.30,Z)*ss(.49,.478,Z)*ss(.215,.195,A)*f; rope=(Z>.455)&(R>.42); th_=np.arctan2(X,Y); fd=.5+.25*np.sin(th_*11+2.5*np.sin(Z*23+th_*3))+.25*np.sin(th_*23+3*np.sin(Z*17+2)); F=to(F,sk*~rope*.9,np.array([.150,.140,.220])*(.80+.4*fd*ss(.24,.42,Z))[...,None])
        skin=ss(.10,.22,F[...,0]-F[...,1])*(F[...,1]<.30)*f; F=np.clip(F*(1+skin[...,None]*np.array([.30,.22,.18])),0,1); return F
class Yuki:
    src=D+'yuki-onna_tripo.glb'; pic=D+'yuki-onna.png'; out='/tmp/w/out_yuki/'; remesh=.0034; tris=13800; backing=(.011,.008,1500); res=2048; tex=1024; q=88; bev=.012
    def backwhere(c,n): return c.y>.03 and .17<c.z<.93 and n.y>-.35 and not (c.z<.36 and c.y<.10 and abs(c.x)<.13)
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.5); w[(Y<-.03)&(Z>.80)&(Z<.93)&(A<.08)]=.98; w[(Y<.0)&(Z>.17)]=.80; w[(A>.10)&(Z>.22)&(Z<.66)&(Y<.0)]=.90; w[(Z<.17)]=.55; w[(Y>.05)&(Z>.17)]=.22; w[(X>.085)&(Z>.86)&(Y<.04)]=.99; return w
    def uvk(c): return 1.8 if (c.y<-.03 and .8<c.z<.93 and abs(c.x)<.08) else .8 if c.y>.05 else 1.0
    def gray(P,C,N):
        V=C.max(-1); s=(V-C.min(-1))/np.maximum(V,1e-3); warm=C[...,0]-C[...,2]; return ss(.80,.68,V)*ss(-.05,.0,warm)*ss(.25,.12,s)*ss(.2,.3,V)*(P[...,2]>.2)
    def post(F,P,N,wt):
        import cv2
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); f=1-wt; R,G,B=F[...,0],F[...,1],F[...,2]; V=F.max(-1); s=(V-F.min(-1))/np.maximum(V,1e-3); g=F.mean(-1)
        def to(F,k,c): return F*(1-k[...,None])+c*k[...,None]
        hair=(Y>.03)&(Z>.17)&~((Y<.10)&(Z<.62)&(A<.10))|(Z>.80)&(Y>-.02)&~((X>.06)&(Z>.86)&(R-B>.1)); wh=np.array([.955,.965,.99]); sh=np.array([.60,.67,.85]); a=np.arctan2(X,Y+.12); st=.5+.5*np.sin(a*70+6*np.sin(Z*19)+3*np.sin(Z*47+a*5))
        t=np.clip(ss(.40,.80,g)*(.86+.20*st),0,1)[...,None]; hc=sh*(1-t)+wh*t; red=(R-B>.10)&(G<.6)
        F=to(F,(hair&((s<.42)|(red&(Z>.35)))&(B>.12))*f*.95,hc)
        cloth=(~hair&(s<.30)&(V>.36)&(B-R<.05))*f; F=to(F,cloth*.8,(g[...,None]*np.array([.955,.98,1.06])+.04)); ice=(Z<.13)*f*ss(.45,.60,V)*0; rock=((Z<.13)&(Y>.10)&(V<.62)&(s<.35))*f; F=to(F,rock*.9,np.array([.66,.78,.93]))
        ang=np.arctan2(X,Y+.06); fz=.5+.5*np.sin(ang*17+4*np.sin(Z*60+ang*5)); hem=ss(.27,.02,Z)*~hair*f*(V>.45); F=to(F,hem*(.45+.4*fz)*ss(.16,.0,Z)+hem*.25,np.array([.62,.78,.96]))
        hd=((A>.243)&(Z<.545)&(Z>.395)&(Y<-.055)&(Y>-.2)&(B>=R-.03))*1.; tip=ss(.480,.440,Z)[...,None]; F=to(F,hd*.72,np.array([.68,.81,.95])*(1-tip)+np.array([.24,.35,.66])*tip)
        twig=((X>.115)&(Z>.86)&(Y<.03)&(R-B>.18)&(G>.30))*1.; F=to(F,twig*f*.8,np.array([.86,.69,.27])); return F
def bk(L): return [np.array([-(x-700)/1296.,.5-(y-700)/1296.]) for x,y in L]   # points read off the back view -> model x,z
TAILS=dict(L1=bk([(655,395),(540,405),(440,340),(430,240),(390,150),(275,115)]),L2=bk([(650,490),(520,500),(370,500),(280,420),(210,330),(110,300),(65,375)]),L3=bk([(640,640),(520,630),(390,650),(270,640),(170,570),(90,590),(65,720)]),
 L4=bk([(605,690),(540,770),(430,830),(290,810),(190,770),(110,810),(95,890)]),R1=bk([(765,365),(850,380),(920,320),(920,200),(960,110),(1040,85),(1125,115)]),R2=bk([(890,420),(980,420),(1040,340),(1080,260),(1160,225),(1240,235),(1305,305)]),
 R3=bk([(735,475),(880,490),(1020,500),(1130,440),(1220,400),(1300,440),(1335,520)]),R4=bk([(770,600),(900,630),(1030,670),(1140,640),(1220,590),(1300,620),(1310,735)]),R5=bk([(780,680),(880,750),(1000,810),(1130,830),(1230,880),(1300,960),(1310,1040),(1260,1095)]))
def tailpos(X,Z):   # nearest tail, how far along it (0..1) and the distance to its centre line
    best=np.full(X.shape,9.); lab=np.full(X.shape,-1); u=np.zeros(X.shape); p=np.stack([X,Z],-1)
    for k,(n,L) in enumerate(TAILS.items()):
        L=np.array(L); sl=np.linalg.norm(np.diff(L,axis=0),axis=1); acc=np.r_[0,np.cumsum(sl)]/sl.sum()
        for i in range(len(L)-1):
            d=L[i+1]-L[i]; t=np.clip(((p-L[i])@d)/(d@d),0,1); q=np.linalg.norm(p-(L[i]+t[...,None]*d),axis=-1); m=q<best; best=np.where(m,q,best); lab=np.where(m,k,lab); u=np.where(m,acc[i]+t*(acc[i+1]-acc[i]),u)
    return lab,u,best
class Fox:
    src=D+'nine-tail-fox_tripo.glb'; pic=D+'nine-tail-fox.png'; out='/tmp/w/out_fox/'; tris=15000; res=2048; tex=1024; q=88
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.5); w[(Y<-.05)&(Z>.72)&(Z<.93)&(A<.10)]=.95; w[(A>.13)&(Y<.045)&(Z>.44)&(Z<.72)]=.72; w[(A>.23)&(Z<.46)&(Y<.045)&(Z>.22)]=.85; w[Z<.25]=.62; w[Z<.06]=.72; w[(Y>.05)&(A>.2)&(Z>.1)]=.25; w[(Y>.03)&(A<.15)&(Z<.8)&(Z>.3)]=.25; return w
    def uvk(c): return 1.8 if (c.y<-.05 and .73<c.z<.93 and abs(c.x)<.10) else .72 if c.y>.05 else 1.0
    def gray(P,C,N):
        V=C.max(-1); return ss(-.036,-.014,C[...,1]-.5*(C[...,0]+C[...,2]))*ss(.28,.35,V)*ss(.92,.86,V)*(Y_(P)>-.2)
    def post(F,P,N,wt):
        import cv2
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); f=(1-wt); lab,u,d=tailpos(X,Z); V=F.max(-1); pale=ss(.42,.60,V); g=F.mean(-1,keepdims=True)
        F=F*(1-(pale*f*.55)[...,None])+(g*np.array([1.0,.955,1.03])*1.03)*(pale*f*.55)[...,None]
        rng=np.random.default_rng(4); nz=cv2.GaussianBlur(rng.random((512,512)).astype(np.float32),(0,0),1.2); nz=(nz-nz.min())/(nz.max()-nz.min())
        L=list(TAILS.values()); ang=np.arctan2(Z-.55,X); r=np.hypot(X,Z-.55); tail=((Y>.045)|(A>.34))&(lab>=0)&(d<.11)
        lost=(tail&(u<.60)&(u>.05)&(A>.14))*ss(.52,.40,V)*np.where(wt>.9,0,1); F=F*(1-lost[...,None])+np.array([.70,.66,.715])*lost[...,None]
        sx=((d*2300*np.sign(Z-.55+.3*A)+lab*37+Y*700)%512).astype(np.float32); sy=((u*26+lab*11)%512).astype(np.float32); s_=cv2.remap(nz,sx,sy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP); st=ss(.58,.70,s_)*tail*f
        F=F*(1-st[...,None]*.34*np.array([1,1.05,.85])); k=(~tail&(V<.42)&(Z>.2))*f; F=np.clip(F+k[...,None]*np.array([.025,.02,.045]),0,1); return F
Y_=lambda P:P[...,1]
class Kappa:
    src=D+'kappa_tripo.glb'; pic=D+'kappa.png'; out='/tmp/w/out_kappa/'; tris=12500; res=2048; tex=1024; q=88
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.5); w[(Y<-.08)&(Z>.67)&(Z<.86)&(A<.13)]=.9; w[(A>.22)&(Z<.42)]=.8; w[Z<.12]=.75; w[(Y>.06)&(Z<.75)]=.15; w[(Y>.0)&(Z>.75)&(Z<.90)]=.25; w[Z>.92]=.6; w[(Y<-.12)&(Z>.28)&(Z<.5)]=.7; return w
    def uvk(c): return 1.7 if (c.y<-.08 and .68<c.z<.85 and abs(c.x)<.13) else 1.25 if c.z>.93 else .8 if c.y>.06 else 1.0
    def gray(P,C,N):
        V=C.max(-1); s=(V-C.min(-1))/np.maximum(V,1e-3); R,G,B=C[...,0],C[...,1],C[...,2]; ol=ss(.10,.05,abs(R-G-.055))*ss(.60,.52,V)*ss(.24,.30,V)*ss(.21,.16,B)*(R>.2)
        return np.maximum(ss(.20,.10,s)*ss(.33,.40,V)*ss(.80,.72,V),ol)
    def post(F,P,N,wt):
        import cv2
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); f=1-wt; R,G,B=F[...,0],F[...,1],F[...,2]; V=F.max(-1)
        def to(F,k,c): return F*(1-k[...,None])+c*k[...,None]
        rng=np.random.default_rng(2); nz=cv2.GaussianBlur(rng.random((512,512)).astype(np.float32),(0,0),1.5); nz=(nz-nz.min())/(nz.max()-nz.min())
        # smears of the bottle and the box on the coat
        sm=((Z>.25)&(Z<.385)&(A<.185)&(Y>-.165)&(Y<.06)&(V>.35)&((B-R>.06)|(G-R>.06)|(R-B>.22))&~((V<.55)&(G-R>.15)&(B-R>.1)))*f; F=to(F,sm*1.,np.array([.925,.885,.775]))
        dg=((A<.212)&(A>.09)&(Z>.262)&(Z<.36)&(Y>-.17)&(Y<.04)&(V<.52)&(G>R+.02))*f; F=to(F,dg,np.array([.90,.86,.75]))
        tl=((X>.103)&(X<.17)&(Y>-.216)&(Y<.0)&(Z>.26)&(Z<.40)&(B-R>.06)&(np.hypot(X-.078,Y+.228)>.032))*1.; F=to(F,tl,np.array([.925,.885,.775]))
        bx=((X>-.185)&(X<-.022)&((X<-.045)|(N[...,0]>.25))&(Y<-.172)&(Z>.29)&(Z<.425)&~((G>R)&(V>.3)))*f; F=to(F,bx*ss(.0,.3,abs(N[...,0])+np.clip(N[...,1],0,1)+abs(N[...,2])),np.array([.37,.215,.12])*(.86+.14*np.sin(Z*420))[...,None])
        bt=((X>-.07)&(X<-.012)&(Y<-.20)&(Z>.29)&(Z<.43)&(B>R+.02))*1.; F=to(F,bt,np.array([.36,.21,.12]))
        # shell: one middle plate, six around it, twelve on the rim, with rope between
        v=np.stack([X/.268,(Y-.09)/.20,(Z-.53)/.222],-1); r=np.linalg.norm(v,axis=-1); v=v/np.maximum(r,1e-6)[...,None]; navy=(B>R+.03)&(V<.40)
        sh=(Y>.03)&(r>.84)&(r<1.2)&(Z>.29)&~navy&~((Y<.065)&(V>.75)&(R-B<.3))
        S=[(0,0)]+[(50,60*i+30) for i in range(6)]+[(93,30*i+15) for i in range(12)]; S=np.radians(np.array(S,float)); q=np.c_[np.sin(S[:,0])*np.cos(S[:,1]),np.cos(S[:,0]),np.sin(S[:,0])*np.sin(S[:,1])]
        a=np.arccos(np.clip(v[sh]@q.T,-1,1)); o=np.argsort(a,1); d1=np.take_along_axis(a,o[:,:1],1)[:,0]; d2=np.take_along_axis(a,o[:,1:2],1)[:,0]; e=(d2-d1)/2; n0=o[:,0]; xs,ys,zs=X[sh],Y[sh],Z[sh]
        rn=nz[((zs*2600+ys*500+n0*31)%512).astype(int),((xs*900+n0*77)%512).astype(int)]
        g=np.array([.165,.305,.165])*(1+.30*ss(.35,.0,d1)+.07*np.sin(e*70)+.35*(rn-.5))[:,None]
        br=.5+.5*np.sin((xs+zs*1.3+ys)*330); rp=np.array([.70,.545,.31])*(.80+.24*br+.0*rn)[:,None]*(1-.35*ss(.02,.05,e))[:,None]
        w1=ss(.055,.045,e)[:,None]; w2=(ss(.085,.055,e)*(1-w1[:,0]))[:,None]; c=(g*(1-.6*w2))*(1-w1)+rp*w1
        T=F.copy(); T[sh]=c; m=(sh*np.where(Y>.085,1,f))[...,None]; F=F*(1-m)+T*m
        # dish: water with ripples, the gold mend, a leaf and the flower
        h=Z-(.952+.215*(Y+.13)); d=np.hypot(X+.002,Y+.13); top=(d<.163)&(N[...,2]>.35)&(h>-.030)&(Z>.88)&(N[...,1]<.6)
        wc=np.array([.33,.70,.735])*(1+.10*ss(.0,.15,d)[...,None]*-1); rr=np.hypot(X+.045,Y+.12); rip=ss(.86,.97,np.sin(rr*330))*ss(.13,.03,rr)*.5; W=wc*(1-rip[...,None])+np.array([.80,.95,.95])*rip[...,None]
        edge=ss(.143,.147,d); W=to(W,edge,np.array([.83,.88,.82])); W=to(W,ss(.136,.142,d)*(1-edge)*.6,np.array([.16,.42,.46]))
        t_=np.linspace(0,1,26); L=np.c_[-.018+.034*np.cos(t_*7.2)+.008*np.sin(t_*19),.032-.33*t_]; g2=np.full(X.shape,9.)
        for p_,q_ in zip(L[:-1],L[1:]): D_=q_-p_; t=np.clip(((X-p_[0])*D_[0]+(Y-p_[1])*D_[1])/(D_@D_),0,1); g2=np.minimum(g2,np.hypot(X-p_[0]-t*D_[0],Y-p_[1]-t*D_[1]))
        W=to(W,ss(.0085,.0068,g2),np.array([.30,.20,.05])); W=to(W,ss(.0062,.0045,g2),np.array([.90,.70,.26]))
        lx,ly=X-.082,Y+.200; lr=np.hypot(lx,ly); la=np.arctan2(ly,lx); leaf=ss(.050,.047,lr)*(abs(la-2.5)>.22); W=to(W,leaf*1.,np.array([.27,.50,.25])*(1+.18*np.cos(la*9)[...,None])); W=to(W,(ss(.050,.047,lr)*ss(.040,.044,lr)*(abs(la-2.5)>.22)),np.array([.17,.34,.17]))
        fl=(lr<.055)&(h>.0125); W=to(W,fl*1.,np.array([.98,.72,.77])*(1-.0*lr[...,None])+np.array([.0,.16,.14])*ss(.045,.01,lr)[...,None]); W=to(W,fl*ss(.015,.010,lr),np.array([.96,.78,.28]))
        F=to(F,top*1.,W); fs=(lr<.06)&(h>.0125)&~top; F=to(F,fs*1.,np.array([.97,.72,.78]))
        und=(~top)&(d<.175)&(h>-.045)&(Z>.86)&~(navy&((d<.150)|(h<-.026)))&~fs; F=to(F,und*f*.9,np.array([.74,.81,.76])*(.9+.1*np.sin(np.arctan2(Y+.13,X)*40))[...,None]); return F
class Tengu:
    src=D+'tengu_tripo.glb'; pic=D+'tengu.png'; out='/tmp/w/out_tengu/'; tris=15000; res=2048; tex=1024; q=88
    def keep(v):
        X,Y,Z=v.T; A=abs(X); w=np.full(len(v),.5); w[(Y<-.02)&(Z>.68)&(Z<.84)&(A<.14)]=.95; w[(X<-.15)&(Z>.66)]=.7; w[(A>.19)&(Z>.5)&(Z<.7)&(Y<-.03)]=.8; w[(Y>.08)&(Z>.45)&(Z<.9)]=.35; w[Z<.12]=.45; return w
    def uvk(c): return 1.7 if (c.y<-.02 and .69<c.z<.83 and abs(c.x)<.12) else .8 if c.y>.08 else 1.0
    def gray(P,C,N):
        V=C.max(-1); s=(V-C.min(-1))/np.maximum(V,1e-3); return ss(.13,.07,s)*ss(.33,.40,V)*ss(.76,.68,V)
    def post(F,P,N,wt):
        import cv2
        X,Y,Z=P[...,0],P[...,1],P[...,2]; A=abs(X); f=1-wt; R,G,B=F[...,0],F[...,1],F[...,2]; V=F.max(-1); mn=F.min(-1); s=(V-mn)/np.maximum(V,1e-3)
        def to(F,k,c): return F*(1-k[...,None])+c*k[...,None]
        rng=np.random.default_rng(6); nz=cv2.GaussianBlur(rng.random((512,512)).astype(np.float32),(0,0),1.1); nz=(nz-nz.min())/(nz.max()-nz.min()); sn=lambda a,b:nz[(b%512).astype(int),(a%512).astype(int)]
        red=np.array([.80,.125,.125]); lum=F.mean(-1,keepdims=True)
        nose=((X>-.17)&(X<-.0)&(Y<-.115)&(Z>.69)&(Z<.79)&(mn>.17)&(R>B+.0)&((X>-.135)|(R-B>.2)))*f; F=to(F,nose,red)
        hand=(((X>.19)&(Z>.52)&(Z<.68)&(Y<-.045))|((X<-.17)&(X>-.27)&(Z>.52)&(Z<.665)&(Y<-.09)))&(s<.66)&(V<.62)&(G<.55)&~((G>R+.02)|(B>R+.02)); F=to(F,hand*ss(.99,.85,wt),red)
        # hair behind: even white with fine strands, no stains
        tail=(Z>.845)&(X>.085)|(Z>.90)&(X>-.03); back=(Y>.045)&(Z>.44)&(mn>.40)&~((A>.16)&(Z<.60)&(R-B>.10)); hair=np.where(back|tail,1.,0.)*f*ss(1.,.8,wt)
        a=np.arctan2(X,Y+.05)*520; st=sn(a*1.6+9*np.sin(Z*30),Z*170)*.6+sn(a*.5,Z*90+100)*.4; col=np.array([.915,.895,.92])*(.80+.36*st)[...,None]*(.90+.14*ss(.45,.85,Z))[...,None]; F=to(F,hair*.92,col)
        cream=((R>.55)&(R-B>.10)&(G>.45)&(R-G<.20)&~(back|tail)&(Z<.66)&(Z>.14))*f; w_=sn(X*2600+Z*900,Z*2600-X*900); F=np.clip(F*(1+cream[...,None]*(np.array([.09,.12,.18])+(w_-.5)[...,None]*.10)),0,1)
        return F
CH=dict(kappa=Kappa,tengu=Tengu,fox=Fox,lantern=Lantern,oni=Oni,yuki=Yuki)
