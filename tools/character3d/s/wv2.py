import numpy as np,cv2,sys; C=sys.argv[1]
import os; z=np.load('/tmp/w/out_'+C+('/low_w.npz' if os.path.exists('/tmp/w/out_'+C+'/low_w.npz') else '/low.npz')); c=np.load('/tmp/w/out_'+C+'/wco.npy'); t=z['tri']; col=np.load('/tmp/w/out_'+C+'/wcol.npy')
o=[]
for a in(0,90,180,30):
    r=np.radians(a); R=np.array([[np.cos(r),np.sin(r)],[-np.sin(r),np.cos(r)]]); q=(c[:,:2]*1)@R.T; im=np.full((640,760,3),30,np.uint8)
    T=np.stack([380+q[:,0]*600,630-c[:,2]*600],1)[t]; d=q[:,1][t].mean(1)
    fc=col[t].mean(1)
    n=np.cross(c[t[:,1]]-c[t[:,0]],c[t[:,2]]-c[t[:,0]]); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; sh=.65+.35*np.abs(n[:,2]*.4+.6*n[:,0])
    for i in np.argsort(-d): cv2.fillConvexPoly(im,T[i].astype(np.int32),(fc[i][::-1]*255*sh[i]).tolist())
    o.append(im)
cv2.imwrite('/tmp/w/r/w_'+C+'.png',np.hstack(o))
