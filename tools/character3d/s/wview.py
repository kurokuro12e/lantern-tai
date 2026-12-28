import numpy as np,cv2
z=np.load('/tmp/w/out/low.npz'); c=z['co']; t=z['tri']; col=np.load('/tmp/w/out/wcol.npy')
o=[]
for a in(0,90,180,30):
    r=np.radians(a); R=np.array([[np.cos(r),np.sin(r)],[-np.sin(r),np.cos(r)]]); q=(c[:,:2]-[0,-.25])@R.T; im=np.full((600,480,3),30,np.uint8)
    T=np.stack([240+q[:,0]*700,590-c[:,2]*730],1)[t]; d=q[:,1][t].mean(1)
    fc=col[t].mean(1)
    n=np.cross(c[t[:,1]]-c[t[:,0]],c[t[:,2]]-c[t[:,0]]); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; sh=.65+.35*np.abs(n[:,2]*.4+.6*n[:,0])
    for i in np.argsort(-d): cv2.fillConvexPoly(im,T[i].astype(np.int32),(fc[i][::-1]*255*sh[i]).tolist())
    o.append(im)
cv2.imwrite('/tmp/w/r/w.png',np.hstack(o))
