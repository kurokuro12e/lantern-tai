import numpy as np,cv2
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
O='/tmp/w/out/'; ld=lambda n:np.load(O+n+'.npy')
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
col=ld('color'); cov=col[...,3]>.5; C=col[...,:3].copy(); P=ld('pos')[...,:3]; N=ld('nor')[...,:3]; tail=ld('tail')[...,0]; ao=ld('ao')[...,0]
RES=C.shape[0]
# ---- front depth map (painter's order), camera looks along +y
W,H=1280,1200; SC=1280/.85
v=np.load('/tmp/w/out/hi_v.npy'); f=np.load(O+'hi_f.npy')
px=lambda x:W/2+x*SC; py=lambda z:H/2-(z-.4)*SC
T=v[f]; d=T[...,1].mean(1); keep=d<.0; T=T[keep]; d=d[keep]; o=np.argsort(-d)
D=np.full((H,W),9.,np.float32); pts=np.stack([px(T[...,0]),py(T[...,2])],-1); q=np.round(pts*16).astype(np.int32)
for i in o: cv2.fillConvexPoly(D,q[i],float(d[i]),shift=4)
u=px(P[...,0]).astype(np.float32); w=py(P[...,2]).astype(np.float32)
Dn=cv2.erode(D,np.ones((3,3))); Df=cv2.dilate(D,np.ones((3,3)))
near=cv2.remap(D,u,w,cv2.INTER_LINEAR,borderValue=9.); vis=ss(.022,.010,P[...,1]-near)
fl=np.load(O+'flow.npz'); pic=cv2.imread('/tmp/w/in/tanuki.png')[...,::-1].astype(np.float32)/255
bg=(pic.min(2)>.93).astype(np.uint8); lab,n=ndi.label(bg); bgm=np.isin(lab,np.unique(np.r_[lab[0],lab[-1],lab[:,0],lab[:,-1]])[1:]); 
ins=ndi.distance_transform_edt(~bgm).astype(np.float32)
MX=cv2.remap(fl['MX'],u,w,cv2.INTER_LINEAR); MY=cv2.remap(fl['MY'],u,w,cv2.INTER_LINEAR)
Q=cv2.remap(pic,MX,MY,cv2.INTER_CUBIC,borderValue=(1,1,1)); I=cv2.remap(ins,MX,MY,cv2.INTER_LINEAR)
fr=-N[...,1]
white=cv2.dilate(((Q.min(2)>.86)&cov).astype(np.uint8),np.ones((5,5)))>0
I=np.where(white,0,I)
wt=cov*vis*ss(5,11,I)*ss(.22,.5,fr)*(tail<0)
# ---- match the model's tone to the picture
m=wt>.9; A=np.c_[C[m],C[m]**2,np.ones(m.sum())]; B=Q[m]; sel=np.random.default_rng(0).choice(len(A),60000)
X=np.linalg.lstsq(np.r_[A[sel],1*np.eye(7)*np.array([30,30,30,60,60,60,0])[:,None]],np.r_[B[sel],np.r_[np.eye(3)*30,np.zeros((4,3))]],rcond=None)[0]
C2=np.clip(np.concatenate([C,C**2,np.ones(C.shape[:2]+(1,))],-1)@X,0,1)
print('tone',np.abs(C[m]-B).mean().round(3),'->',np.abs(C2[m]-B).mean().round(3))
# ---- gray patches: take the colour of the nearest good surface
V=C.max(2); warm=(C[...,0]-C[...,2])/np.maximum(V,1e-3)
ear=np.hypot(np.hypot(np.abs(P[...,0])-.106,P[...,1]+.30),P[...,2]-.735)<.052
face=(P[...,1]<-.32)&(P[...,2]<.69)&(np.abs(P[...,0])<.15)
hat=(P[...,2]>.55)&~ear&~face
gray=np.where(hat,ss(.44,.34,warm)*ss(.24,.33,V),ss(.20,.08,warm)*ss(.24,.33,V))*cov
g=(gray>.02)&(wt<.95); good=cov&(gray<.005)&(tail<0)
gg=cv2.erode(good.astype(np.uint8),np.ones((5,5)))>0
idx=np.argwhere(gg)[::7]; feat=lambda P,N:np.c_[P,N*.02]
# colour source: matched colour blended with the projected picture
S=C2*(1-wt[...,None])+Q*wt[...,None]
tr=cKDTree(feat(P[idx[:,0],idx[:,1]],N[idx[:,0],idx[:,1]])); gi=np.argwhere(g)
dd,ii=tr.query(feat(P[gi[:,0],gi[:,1]],N[gi[:,0],gi[:,1]]),k=24,workers=-1)
sc=S[idx[:,0],idx[:,1]][ii]; lum=sc.mean(2); med=np.median(sc,1)
k=gray[gi[:,0],gi[:,1]][:,None]; k=np.clip(k*1.6,0,1)
rel=(C2[gi[:,0],gi[:,1]].mean(1,keepdims=True)); C3=C2.copy(); C3[gi[:,0],gi[:,1]]=C3[gi[:,0],gi[:,1]]*(1-k)+med*k
print('gray texels',round(g.sum()/cov.sum(),3))
navy=ss(.30,.18,C3.max(2))*ss(.10,.14,P[...,2])*(P[...,2]<.55)*(warm<.25)*(tail<0)
C3=np.clip(C3+navy[...,None]*np.array([.03,.035,.08]),0,1)
F=C3*(1-wt[...,None])+Q*wt[...,None]
# ---- tail paint: brown fur with dark rings and tip
t=tail>=0; s=np.clip(tail,0,1); a=np.arctan2(N[...,0],N[...,2])
jag=.018*np.sin(a*9+1.3)+.012*np.sin(a*17+s*9)+.01*np.sin(a*31)
sj=s+jag; ring=np.zeros_like(s)
for c0,h in((.24,.045),(.45,.05),(.66,.05)): ring=np.maximum(ring,ss(h+.008,h-.008,np.abs(sj-c0)))
ring=np.maximum(ring,ss(.83,.85,sj))
fur=.5+.5*np.sin(a*23+7*np.sin(s*14)+np.sin(a*5)*3); streak=ss(.75,.97,fur)*.16
brown=np.array([.70,.45,.29]); dark=np.array([.27,.21,.20])
tc=(brown*(1-ring[...,None])+dark*ring[...,None])*(1-streak[...,None]); tb=ss(.0,.05,s)*t
F=F*(1-tb[...,None])+tc*tb[...,None]
eb=(ear&(N[...,1]>-.35))[...,None]*ss(-.35,-.1,N[...,1])[...,None]; F=F*(1-eb)+np.array([.25,.20,.19])*eb
F=np.clip(F*(.80+.20*np.clip(ao*1.25,0,1))[...,None],0,1)
# ---- fill outside the islands
ind=ndi.distance_transform_edt(~cov,return_distances=False,return_indices=True); F=F[ind[0],ind[1]]
F=F[::-1]   # image rows from the top
im=(F[...,::-1]*255+.5).astype(np.uint8); cv2.imwrite(O+'tex2k.png',im); s1=cv2.resize(im,(1024,1024),interpolation=cv2.INTER_AREA)
cv2.imwrite(O+'tex.jpg',s1,[cv2.IMWRITE_JPEG_QUALITY,90]); print('coverage',cov.mean().round(3))
