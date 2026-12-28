import numpy as np,cv2,sys
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
sys.path.insert(0,'/tmp/w/s'); from cfg import CH,ss; CF=CH[sys.argv[1]]; O=CF.out; ld=lambda n:np.load(O+n+'.npy')
col=ld('color'); cov=col[...,3]>.5; C=col[...,:3].copy(); P=ld('pos')[...,:3]; N=ld('nor')[...,:3]; ao=ld('ao')[...,0]
W=H=1500; SC=1400.; v=ld('hi_v'); f=ld('hi_f'); px=lambda x:W/2+x*SC; py=lambda z:H/2-(z-.5)*SC
T=v[f]; d=T[...,1].mean(1); nrm=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); keep=nrm[:,1]<0; T=T[keep]; d=d[keep]; o=np.argsort(-d)
Dm=np.full((H,W),9.,np.float32); q=np.round(np.stack([px(T[...,0]),py(T[...,2])],-1)*16).astype(np.int32)
for i in o: cv2.fillConvexPoly(Dm,q[i],float(d[i]),shift=4)
u=px(P[...,0]).astype(np.float32); w=py(P[...,2]).astype(np.float32)
near=cv2.remap(Dm,u,w,cv2.INTER_LINEAR,borderValue=9.); vis=ss(.016,.007,P[...,1]-near)
fl=np.load(O+'flow.npz'); pic=cv2.imread(CF.pic)[...,::-1].astype(np.float32)/255
bgc=pic.min(2)>.93; lab,n=ndi.label(bgc); area=np.bincount(lab.ravel()); edge=np.unique(np.r_[lab[0],lab[-1],lab[:,0],lab[:,-1]]); bgm=np.isin(lab,edge[edge>0])
if getattr(CF,'holes',True):  # enclosed background, like the ring of a handle
    flat=ndi.uniform_filter(pic.min(2),9)>.965; big=[i for i in np.unique(lab[flat]) if i>0 and area[i]>2500]; bgm|=np.isin(lab,big)
ins=ndi.distance_transform_edt(~bgm).astype(np.float32)
MX=cv2.remap(fl['MX'],u,w,cv2.INTER_LINEAR); MY=cv2.remap(fl['MY'],u,w,cv2.INTER_LINEAR)
Q=cv2.remap(pic,MX,MY,cv2.INTER_CUBIC,borderValue=(1,1,1)); I=cv2.remap(ins,MX,MY,cv2.INTER_LINEAR)
wt=cov*vis*ss(3,8,I)*ss(.24,.5,-N[...,1])
if hasattr(CF,'wt'): wt=wt*CF.wt(P,N,Q,C)
m=wt>.9; A=np.c_[C[m],C[m]**2,np.ones(m.sum())]; B=Q[m]; sel=np.random.default_rng(0).choice(len(A),60000)
X=np.linalg.lstsq(np.r_[A[sel],np.eye(7)*np.array([30,30,30,60,60,60,0])[:,None]],np.r_[B[sel],np.r_[np.eye(3)*30,np.zeros((4,3))]],rcond=None)[0]
C2=np.clip(np.concatenate([C,C**2,np.ones(C.shape[:2]+(1,))],-1)@X,0,1); print('tone',np.abs(C[m]-B).mean().round(3),'->',np.abs(C2[m]-B).mean().round(3))
gray=CF.gray(P,C,N)*cov; g=(gray>.02)&(wt<.95); good=cov&(gray<.005); gg=cv2.erode(good.astype(np.uint8),np.ones((5,5)))>0
idx=np.argwhere(gg)[::7]; S=C2*(1-wt[...,None])+Q*wt[...,None]; feat=lambda P,N:np.c_[P,N*.012]
gi=np.argwhere(g); dd,ii=cKDTree(feat(P[idx[:,0],idx[:,1]],N[idx[:,0],idx[:,1]])).query(feat(P[gi[:,0],gi[:,1]],N[gi[:,0],gi[:,1]]),k=24,workers=-1)
med=np.median(S[idx[:,0],idx[:,1]][ii],1); k=np.clip(gray[gi[:,0],gi[:,1]]*1.6,0,1)[:,None]; C3=C2.copy(); C3[gi[:,0],gi[:,1]]=C3[gi[:,0],gi[:,1]]*(1-k)+med*k; print('gray',round(g.sum()/cov.sum(),3))
F=C3*(1-wt[...,None])+Q*wt[...,None]
if hasattr(CF,'post'): F=CF.post(F,P,N,wt)
F=np.clip(F*(.80+.20*np.clip(ao*1.25,0,1))[...,None],0,1)
ind=ndi.distance_transform_edt(~cov,return_distances=False,return_indices=True); F=F[ind[0],ind[1]][::-1]
im=(F[...,::-1]*255+.5).astype(np.uint8); s1=cv2.resize(im,(CF.tex,CF.tex),interpolation=cv2.INTER_AREA); cv2.imwrite(O+'tex.jpg',s1,[cv2.IMWRITE_JPEG_QUALITY,CF.q]); print('coverage',cov.mean().round(3))
