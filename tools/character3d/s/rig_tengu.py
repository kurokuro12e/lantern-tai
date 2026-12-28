import sys; sys.path.insert(0,'/tmp/w/s'); from riglib import *; from scipy.spatial import cKDTree; from scipy.sparse.csgraph import connected_components as cc
YC=.0; O='/tmp/w/out_tengu/'; K=1.72
z=np.load(O+'low.npz'); c=z['co']; X,Y,Z=c.T; A=abs(X); L=X>0
hv=np.load(O+'hi_v.npy'); hc=np.median(np.load(O+'hi_c.npy')[cKDTree(hv).query(c,k=9)[1]],1); r_,g_,b_=hc.T; V=hc.max(1); mn=hc.min(1)
red=(r_>.5)&(r_-g_>.35)&(g_<.32)&(b_<.32); white=(mn>.60)&(r_-b_<.10); orange=(r_>.55)&(r_-g_>.25)&(g_>.2)&(b_<.25)&(g_-b_>.08)
J={'root':(0,YC,0),'hips':(0,.01,.405),'spine':(0,.015,.485),'chest':(0,.015,.575),'neck':(0,.0,.700),'head':(0,-.01,.725),
 'armL':(.100,.005,.655),'foreL':(.170,.000,.590),'handL':(.215,-.085,.590),'armR':(-.100,.005,.655),'foreR':(-.170,.000,.590),'handR':(-.212,-.085,.595),
 'thighL':(.070,.005,.395),'shinL':(.092,-.005,.265),'footL':(.100,.000,.125),'toeL':(.108,-.075,.075),'thighR':(-.070,.005,.395),'shinR':(-.096,-.005,.265),'footR':(-.108,.000,.125),'toeR':(-.112,-.075,.075),
 'tail':(0,.08,.4),'tailTip':(0,.12,.4),'earL':(.09,-.04,.77),
 'pony1':(.035,.02,.890),'pony2':(.115,.045,.905),'pony3':(.200,.055,.870),'pony4':(.262,.055,.800),'cord1':(.075,-.02,.865),'cord2':(.150,-.03,.815),
 'hairB1':(.0,.055,.790),'hairB2':(.02,.105,.665),'hairB3':(.03,.140,.560),
 'slvL1':(.195,-.02,.555),'slvL2':(.215,-.05,.440),'slvR1':(-.195,-.02,.555),'slvR2':(-.225,-.05,.440),
 'stole1':(.075,-.085,.540),'stole2':(.090,-.095,.440),'tas1':(-.005,-.110,.545),'tas2':(-.005,-.120,.465),'bell':(-.072,-.105,.525),'stoB':(.095,.085,.500),
 'hemL':(.09,-.06,.44),'hemR':(-.09,-.06,.44),'hemB':(0,.07,.45),'fan':(-.225,-.095,.655),'fanT':(-.236,-.10,.580)}
ex=[('pony1','head'),('pony2','pony1'),('pony3','pony2'),('pony4','pony3'),('cord1','head'),('cord2','cord1'),('hairB1','head'),('hairB2','hairB1'),('hairB3','hairB2'),('slvL1','foreL'),('slvL2','slvL1'),('slvR1','foreR'),('slvR2','slvR1'),
 ('stole1','spine'),('stole2','stole1'),('tas1','hips'),('tas2','tas1'),('bell','hips'),('stoB','spine'),('hemL','hips'),('hemR','hips'),('hemB','hips'),('fan','handR'),('fanT','handR')]
R=Rig(O,J,ex,K,YC)
k,l=cc(coo_matrix((np.ones(R.t.shape[0]*2),(np.r_[R.t[:,0],R.t[:,1]],np.r_[R.t[:,1],R.t[:,2]])),(R.n,R.n)),False); s_=np.argsort(-np.bincount(l))[:12]
if len(sys.argv)<3:
    for i in s_: m=l==i; print(int(m.sum()),'min',c[m].min(0).round(2),'max',c[m].max(0).round(2),'col',np.median(hc[m],0).round(2))
exec(open('/tmp/w/s/rig_tengu2.py').read())
