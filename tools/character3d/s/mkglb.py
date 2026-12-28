# plain (unrigged) preview glb: mkglb.py low.npz tex out
import numpy as np,struct,json,sys
def pack(js,bufs):
    pass
def build(path,attrs,idx,tex,nodes,skin=None,anims=None,root=0,name='body'):
    b=bytearray(); views=[]; acc=[]
    def add(a,typ,ct,target=None,mm=False,norm=False):
        a=np.ascontiguousarray(a); 
        while len(b)%4: b.append(0)
        views.append(dict(buffer=0,byteOffset=len(b),byteLength=a.nbytes,**({'target':target} if target else {}))); b.extend(a.tobytes())
        d=dict(bufferView=len(views)-1,componentType=ct,count=len(a),type=typ)
        if norm: d['normalized']=True
        if mm: d['min']=np.atleast_1d(a.min(0)).tolist(); d['max']=np.atleast_1d(a.max(0)).tolist()
        acc.append(d); return len(acc)-1
    at={}
    for k,(a,typ,ct,norm) in attrs.items(): at[k]=add(a,typ,ct,34962,k=='POSITION',norm)
    ii=add(idx.astype(np.uint16 if idx.max()<65535 else np.uint32).ravel(),'SCALAR',5123 if idx.max()<65535 else 5125,34963)
    js=dict(asset=dict(version='2.0',generator='lantern-tai character build'),scene=0,scenes=[dict(nodes=[root])],nodes=nodes,
      meshes=[dict(name=name,primitives=[dict(attributes=at,indices=ii,material=0)])],
      materials=[dict(name='toon',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,roughnessFactor=1))],
      textures=[dict(source=0,sampler=0)],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)])
    if skin: js['skins']=[dict(joints=skin['joints'],skeleton=skin['joints'][0],inverseBindMatrices=add(skin['ibm'].astype(np.float32),'MAT4',5126))]
    if anims:
        js['animations']=[]
        for an,t,ch in anims:
            ti=add(t.astype(np.float32),'SCALAR',5126,mm=True); sa=[];cs=[]
            for node,pth,val in ch:
                vi=add(val.astype(np.float32),'VEC4' if pth=='rotation' else 'VEC3',5126); sa.append(dict(input=ti,output=vi,interpolation='LINEAR')); cs.append(dict(sampler=len(sa)-1,target=dict(node=node,path=pth)))
            js['animations'].append(dict(name=an,samplers=sa,channels=cs))
    while len(b)%4: b.append(0)
    tb=open(tex,'rb').read(); views.append(dict(buffer=0,byteOffset=len(b),byteLength=len(tb))); b.extend(tb); js['images']=[dict(bufferView=len(views)-1,mimeType='image/jpeg')]
    while len(b)%4: b.append(0)
    js['buffers']=[dict(byteLength=len(b))]; js['bufferViews']=views; js['accessors']=acc
    j=json.dumps(js,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    open(path,'wb').write(struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(b),0x004E4942)+bytes(b))
def split(co,vn,tri,uv):
    key=np.c_[tri.ravel(),np.round(uv.reshape(-1,2)*65536)].astype(np.int64); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    vi=tri.ravel()[first]; return co[vi],vn[vi],uv.reshape(-1,2)[first],inv.reshape(-1,3),vi
def conv(p,k=1.,yo=0.): return np.stack([p[:,0]*k,p[:,2]*k,-(p[:,1]-yo)*k],1).astype(np.float32)
if __name__=='__main__':
    z=np.load(sys.argv[1]); p,n,uv,idx,vi=split(z['co'],z['vn'],z['tri'],z['uv']); print('verts',len(p),'tris',len(idx))
    uv=np.c_[uv[:,0],1-uv[:,1]].astype(np.float32)
    build(sys.argv[3],dict(POSITION=(conv(p),'VEC3',5126,False),NORMAL=(conv(n),'VEC3',5126,False),TEXCOORD_0=(uv,'VEC2',5126,False)),idx,sys.argv[2],[dict(name='m',mesh=0)])
