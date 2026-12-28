# worst stretched triangles over all clips: stretch.py glb  (uses the baked clips, no rendering)
import json,struct,sys,numpy as np
b=open(sys.argv[1],'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); B=b[28+n:]
def acc(i):
    a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; t={5126:np.float32,5121:np.uint8,5123:np.uint16,5125:np.uint32}[a['componentType']]; k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]; return np.frombuffer(B,t,a['count']*k,v['byteOffset']).reshape(-1,k)
p=J['meshes'][0]['primitives'][0]; P=acc(p['attributes']['POSITION']); JN=acc(p['attributes']['JOINTS_0']); W=acc(p['attributes']['WEIGHTS_0'])/255.; T=acc(p['indices']).reshape(-1,3); sk=J['skins'][0]; I=acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1); N=J['nodes']; nb=len(sk['joints'])
par=[-1]*nb
for i in range(nb):
    for c in N[i].get('children',[]): par[c]=i
def rot(q): x,y,z,w=q; return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
E=lambda V:np.linalg.norm(V[T]-V[T[:,[1,2,0]]],axis=2); e0=E(P); worst=np.zeros(len(T)); who={}
for A in J['animations']:
    S=[(c['target']['node'],c['target']['path'],acc(A['samplers'][c['sampler']]['output'])) for c in A['channels']]; F=len(acc(A['samplers'][0]['input'])); mx=0
    for f in range(0,F,max(1,F//8)):
        q={i:[0,0,0,1] for i in range(nb)}; t={i:N[i]['translation'] for i in range(nb)}
        for i,k,v in S: (q if k=='rotation' else t)[i]=v[f]
        M=np.zeros((nb,4,4))
        for i in range(nb): m=np.eye(4); m[:3,:3]=rot(q[i]); m[:3,3]=t[i]; M[i]=m if par[i]<0 else M[par[i]]@m
        X=np.einsum('nk,nkij->nij',W,(M@I)[JN]); V=np.einsum('nij,nj->ni',X[:,:3,:3],P)+X[:,:3,3]; d=(E(V)-e0).max(1); worst=np.maximum(worst,d); mx=max(mx,d.max())
    who[A['name']]=round(float(mx),2)
print(who); o=np.argsort(-worst)[:12]; nm=[N[i]['name'] for i in range(nb)]
for i in o: print(round(worst[i],2),P[T[i]].mean(0).round(2),[nm[JN[v][0]] for v in T[i]])
