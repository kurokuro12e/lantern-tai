# line the picture up with the model's front view: flowg.py char   (needs hi_v,hi_f; renders the front from colour by point projection)
import cv2,numpy as np,sys
sys.path.insert(0,'/tmp/w/s'); from cfg import CH; CF=CH[sys.argv[1]]; O=CF.out
H=1500;W=1500;SC=1400.; m=cv2.imread(O+'front.png'); p=cv2.imread(CF.pic)
def bb(a):
    k=(np.abs(a.astype(int)-a[3,3].astype(int)).sum(2)>60).astype(np.uint8); k=cv2.morphologyEx(k,cv2.MORPH_OPEN,np.ones((3,3))); x=np.where(k.any(0))[0]; y=np.where(k.any(1))[0]; return x[0],x[-1],y[0],y[-1]
bm=bb(m); bp=bb(p); print('boxes',bm,bp)
sx=(bp[1]-bp[0])/(bm[1]-bm[0]); sy=(bp[3]-bp[2])/(bm[3]-bm[2]); X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
mx=(bp[0]+(X-bm[0])*sx).astype(np.float32); my=(bp[2]+(Y-bm[2])*sy).astype(np.float32); q=cv2.remap(p,mx,my,cv2.INTER_AREA,borderValue=(255,255,255))
def prep(a): g=cv2.GaussianBlur(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY),(0,0),2.2); return cv2.createCLAHE(3,(8,8)).apply(g)
bg=np.abs(m.astype(int)-m[2,2].astype(int)).sum(2)<14; mm=m.copy(); mm[bg]=255
fl=None
for fs in (3,2):
    dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(fs); dis.setVariationalRefinementAlpha(40.); dis.setVariationalRefinementIterations(10)
    fl=dis.calc(prep(mm),prep(q),fl)
g=lambda a:cv2.GaussianBlur(np.hypot(cv2.Sobel(prep(a),cv2.CV_32F,1,0),cv2.Sobel(prep(a),cv2.CV_32F,0,1)),(0,0),4)
conf=(np.clip(g(mm)/60,0,1)**2*(np.hypot(fl[...,0],fl[...,1])<60)+1e-4).astype(np.float32)
fl=cv2.GaussianBlur(fl*conf[...,None],(0,0),10)/cv2.GaussianBlur(conf,(0,0),10)[...,None]
print('flow px',np.percentile(np.hypot(*fl.transpose(2,0,1))[~bg],[50,90,99]).round(1))
f=lambda a:cv2.remap(a,X+fl[...,0],Y+fl[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
np.savez(O+'flow.npz',MX=f(mx),MY=f(my)); q2=f(q); o=np.hstack([m,q2,cv2.addWeighted(q2,.5,m,.5,0)]); cv2.imwrite(O+'ov.png',cv2.resize(o,None,fx=.42,fy=.42,interpolation=cv2.INTER_AREA))
