import numpy as np,json,sys,os
sys.path.insert(0,'/tmp/w/s'); from mkglb import build,split,conv
from scipy.sparse import coo_matrix,diags; from scipy.sparse.linalg import spsolve
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
NAMES=['root','hips','spine','chest','neck','head','armL','foreL','handL','armR','foreR','handR','thighL','shinL','footL','thighR','shinR','footR','tail','tailTip','earL','earR','toeL','toeR']
PAR=[-1,0,1,2,3,4,3,6,7,3,9,10,1,12,13,1,15,16,1,18,5,5,14,17]
class Rig:
    def __init__(s,O,J,extra,K,yc,low='low.npz'):  # extra: [(name,parent)]
        s.O=O; s.K=K; s.yc=yc; s.z=dict(np.load(O+low)); s.c=s.z['co']; s.t=s.z['tri']; s.n=len(s.c); s.names=NAMES+[e[0] for e in extra]
        s.par=PAR+[None]*len(extra)
        for i,(k,p) in enumerate(extra): s.par[24+i]=s.names.index(p)
        for k in list(J):
            if k[-1]=='L' and k[:-1]+'R' not in J: J[k[:-1]+'R']=(-J[k][0],)+tuple(J[k][1:])
        s.J=J; s.W=np.zeros((s.n,len(s.names))); s.rest=np.ones(s.n)
        c,t=s.c,s.t; e=np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; w=1/np.maximum(np.linalg.norm(c[e[:,0]]-c[e[:,1]],axis=1),1e-3)
        s.G=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(s.n,s.n)).tocsr(); s.Lp=diags(np.asarray(s.G.sum(1)).ravel()+1e-9)-s.G
    def harm(s,one,zero):
        one=one&~zero; fix=one|zero; fr=~fix; u=one.astype(float); u[fr]=spsolve(s.Lp[fr][:,fr].tocsc(),-(s.Lp[fr][:,fix]@u[fix])); return np.clip(np.nan_to_num(u),0,1)
    def put(s,b,w): s.W[:,s.names.index(b)]+=w
    def take(s,share,parts):   # parts: {bone: fraction 0..1}; share is taken out of what is left
        a=share*s.rest
        for b,f in parts.items(): s.put(b,a*f)
        s.rest=s.rest-a
    def chain(s,share,bones,u):  # u: position along the chain in links (0 = start of the first)
        d={}; 
        for i,b in enumerate(bones): d[b]=(np.clip(u-i+.5,0,1) if i else 1.)*(1-(np.clip(u-i-.5,0,1) if i<len(bones)-1 else 0.))
        T=sum(d.values()); s.take(share,{b:v/T for b,v in d.items()})
    def done(s,smooth=2):
        W=s.W; W/=np.maximum(W.sum(1,keepdims=True),1e-9); D=diags(1/np.maximum(np.asarray(s.G.sum(1)).ravel(),1e-9))@s.G
        for _ in range(smooth): W=.5*W+.5*(D@W)
        W/=W.sum(1,keepdims=True); s.W=W
    def repose(s,rot):   # bake a pose into the rest shape. rot: {bone: degrees about the front-back axis}, applied down the chain
        J={k:np.array(p,float) for k,p in s.J.items()}; M={}
        for i,k in enumerate(s.names):
            a=np.radians(rot.get(k,0)); R=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); A=np.eye(4); A[:3,:3]=R; A[:3,3]=J[k]-R@J[k]; M[k]=(M[s.names[s.par[i]]] if s.par[i]>=0 else np.eye(4))@A
        T=np.stack([M[k] for k in s.names]); B=np.einsum('nb,bij->nij',s.W,T); c=np.einsum('nij,nj->ni',B[:,:3,:3],s.c)+B[:,:3,3]; vn=np.einsum('nij,nj->ni',B[:,:3,:3],s.z['vn']); vn/=np.linalg.norm(vn,axis=1,keepdims=True)
        dz=c[:,2].min(); c[:,2]-=dz; s.J={k:tuple((M[k]@np.r_[J[k],1])[:3]-np.array([0,0,dz])) for k in J if k in M}; s.J['root']=(0,s.yc,0); s.z=dict(s.z); s.z['co']=c; s.z['vn']=vn; s.c=c; print('repose lift',round(-dz,3))
    def cut(s,bad):   # take faces out, close the holes with a fan in the colour next to them, then rebuild the mesh graph
        t=s.z['tri']; uv=s.z['uv']; dire=lambda t:np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; key=lambda e:e[:,0]*10**6+e[:,1]
        e0=dire(t); open0=set(key(e0)[~np.isin(key(e0),key(e0[:,::-1]))].tolist()); k=t[~bad]; ku=uv[~bad]; e=dire(k); ke=key(e); op=np.where(~np.isin(ke,key(e[:,::-1])))[0]; nx={}; 
        for i in op:
            if int(ke[i]) not in open0: nx.setdefault(int(e[i,0]),[]).append((int(e[i,1]),i%len(k)))
        T=[];U=[]; nl=0
        while nx:
            a=next(iter(nx)); L=[]; b=a
            while b in nx:
                q=nx[b].pop(); 
                if not nx[b]: del nx[b]
                L.append((b,q[1])); b=q[0]
                if b==a: break
            if b==a and len(L)>2:
                nl+=1
                for i in range(1,len(L)-1): T.append((L[0][0],L[i+1][0],L[i][0])); U.append(np.tile(ku[L[i][1]].mean(0),(3,1)))
        if T: k=np.r_[k,np.array(T)]; ku=np.r_[ku,np.array(U)]
        print('cut',int(bad.sum()),'closed',nl,'loops with',len(T)); s.z=dict(s.z); s.z['tri']=k; s.z['uv']=ku; s.graph()
    def graph(s):
        c,t=s.c,s.z['tri']; s.t=t; e=np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; w=1/np.maximum(np.linalg.norm(c[e[:,0]]-c[e[:,1]],axis=1),1e-3)
        s.G=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(s.n,s.n)).tocsr(); s.Lp=diags(np.asarray(s.G.sum(1)).ravel()+1e-9)-s.G
    def scraps(s,n=14):   # drop tiny loose bits left by the cuts
        from scipy.sparse.csgraph import connected_components as cc
        t=s.z['tri']; e=np.r_[t[:,:2],t[:,1:]]; k,l=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(s.n,s.n)),False); ok=np.bincount(l[t[:,0]],minlength=k)[l[t[:,0]]]>=n; print('scraps',int((~ok).sum())); s.z['tri']=t[ok]; s.z['uv']=s.z['uv'][ok]
    def write(s,out,name,tex,anims=None):
        W=s.W; ix=np.argsort(-W,1)[:,:4]; wv=np.take_along_axis(W,ix,1); wv/=wv.sum(1,keepdims=True); q=np.round(wv*255).astype(int); q[:,0]+=255-q.sum(1); nb=len(s.names)
        g=lambda p:np.array([p[0]*s.K,p[2]*s.K,-(p[1]-s.yc)*s.K]); wp=np.array([g(s.J[k]) for k in s.names]); nodes=[]
        for i,k in enumerate(s.names):
            o=wp[i]-(wp[s.par[i]] if s.par[i]>=0 else 0); d=dict(name=k,translation=[round(float(x),5) for x in o],rotation=[0,0,0,1]); ch=[j for j,p in enumerate(s.par) if p==i]
            if ch: d['children']=ch
            nodes.append(d)
        nodes+=[dict(name=name+'_body',mesh=0,skin=0),dict(name=name,children=[0,nb])]; ibm=np.tile(np.eye(4),(nb,1,1)); ibm[:,3,:3]=-wp; z=s.z
        p,nr,uv,idx,vi=split(z['co'],z['vn'],z['tri'],z['uv']); uv=np.c_[uv[:,0],1-uv[:,1]].astype(np.float32)
        at=dict(POSITION=(conv(p,s.K,s.yc),'VEC3',5126,False),NORMAL=(conv(nr),'VEC3',5126,False),TEXCOORD_0=(uv,'VEC2',5126,False),JOINTS_0=(ix[vi].astype(np.uint8),'VEC4',5121,False),WEIGHTS_0=(q[vi].astype(np.uint8),'VEC4',5121,True))
        A=None
        if anims and os.path.exists(anims):
            js=json.load(open(anims)); A=[(k,np.array(v['t']),[(s.names.index(c['b']),c['p'],np.array(c['v'])) for c in v['ch']]) for k,v in js.items()]
        build(out,at,idx,tex,nodes,dict(joints=list(range(nb)),ibm=ibm.reshape(nb,16)),A,root=nb+1,name=name)
        for k in ('thighL','shinL','armL','foreL'):
            i=s.names.index(k); ch=[j for j,p in enumerate(s.par) if p==i][0]; print(k,round(float(np.linalg.norm(wp[ch]-wp[i])),3),end='  ')
        print('tris',len(idx),'verts',len(p)); return wp
