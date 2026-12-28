import cv2,numpy as np
m=cv2.imread('/tmp/w/r/front_hi.png'); H,W=m.shape[:2]
p=cv2.imread('/tmp/w/in/tanuki.png')
bm=[222,1056,6,1198]; bp=[10,1013,28,1509]
sx=(bp[1]-bp[0])/(bm[1]-bm[0]); sy=(bp[3]-bp[2])/(bm[3]-bm[2])
X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
mx=(bp[0]+(X-bm[0])*sx).astype(np.float32); my=(bp[2]+(Y-bm[2])*sy).astype(np.float32)
q=cv2.remap(p,mx,my,cv2.INTER_AREA,borderValue=(255,255,255))
def prep(a):
    g=cv2.GaussianBlur(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY),(0,0),2.0); return cv2.createCLAHE(3,(8,8)).apply(g)
# model background to white too
bg=np.abs(m.astype(int)-m[2,2].astype(int)).sum(2)<14; mm=m.copy(); mm[bg]=255
dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(2); dis.setVariationalRefinementAlpha(40.); dis.setVariationalRefinementIterations(10)
fl=dis.calc(prep(mm),prep(q),None); g=lambda a:cv2.GaussianBlur(np.hypot(cv2.Sobel(prep(a),cv2.CV_32F,1,0),cv2.Sobel(prep(a),cv2.CV_32F,0,1)),(0,0),4)
conf=np.clip(g(mm)/60,0,1)**2*(np.hypot(fl[...,0],fl[...,1])<48)+1e-4
# belly: hold the plain alignment, matched at the navel
Yb,Xb=np.mgrid[0:H,0:W]; belly=(((Xb-638)/215.)**2+((Yb-800)/190.)**2)<1; nav=np.hypot(Xb-(640-10),Yb-800)<60
conf[belly]=1e-3; fl[belly]=0
def nb(f,c,s): return cv2.GaussianBlur(f*c[...,None],(0,0),s)/cv2.GaussianBlur(c,(0,0),s)[...,None]
conf=conf.astype(np.float32); fl=nb(fl,conf,10)
print('flow px',np.percentile(np.hypot(*fl.transpose(2,0,1))[~bg],[50,90,99]))
q2=cv2.remap(q,X+fl[...,0],Y+fl[...,1],cv2.INTER_LINEAR,borderValue=(255,255,255))
MX=cv2.remap(mx,X+fl[...,0],Y+fl[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); MY=cv2.remap(my,X+fl[...,0],Y+fl[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
np.savez('/tmp/w/out/flow.npz',MX=MX,MY=MY)
cv2.imwrite('/tmp/w/r/q2.png',q2)
o=np.hstack([q2,cv2.addWeighted(q2,.5,m,.5,0)]); cv2.imwrite('/tmp/w/r/ov2.png',cv2.resize(o,None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA))
