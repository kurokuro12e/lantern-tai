# clean + tail reshape + reduce + unwrap + bake maps.  stage1.py -> /tmp/w/out/{low.npz,*.npy}
import bpy,bmesh,numpy as np,math,sys,os,time
sys.path.insert(0,'/tmp/w/s'); from cfg import CH; CF=CH[sys.argv[-1]]; SRC=CF.src; OUT=CF.out; os.makedirs(OUT,exist_ok=True); T0=time.time()
TRIS=CF.tris; RES=CF.res
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
hi=[o for o in bpy.data.objects if o.type=='MESH'][0]; hi.parent=None; hi.name='hi'
def act(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
act(hi); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
me=hi.data
if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
n=len(me.vertices); v=np.empty(n*3); me.vertices.foreach_get('co',v); v=v.reshape(-1,3)
v2=v; m=np.zeros(n,bool)
im_=[x for x in hi.data.materials[0].node_tree.nodes if x.type=='TEX_IMAGE'][0].image; wI,hI=im_.size; px_=np.empty(wI*hI*4,np.float32); im_.pixels.foreach_get(px_); px_=px_.reshape(hI,wI,4)[...,:3]
li_=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li_); uv_=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',uv_); uv_=uv_.reshape(-1,2); hc=np.zeros((n,3),np.float32); hc[li_]=px_[np.clip((uv_[:,1]*hI).astype(int),0,hI-1),np.clip((uv_[:,0]*wI).astype(int),0,wI-1)]; np.save(OUT+'/hi_c.npy',hc)
if hasattr(CF,"pre"): v2=CF.pre(v); me.vertices.foreach_set("co",v2.ravel()); me.update()
for p in me.polygons: p.use_smooth=True
# ---- low poly
lo=hi.copy(); lo.data=hi.data.copy(); lo.name='lo'; bpy.context.scene.collection.objects.link(lo); act(lo)
# broken or doubled surfaces: rebuild one clean skin first
kv=v2
if getattr(CF,'remesh',0):
    md=lo.modifiers.new('r','REMESH'); md.mode='VOXEL'; md.voxel_size=CF.remesh; md.use_smooth_shade=True; bpy.ops.object.modifier_apply(modifier='r'); ms=lo.modifiers.new('s','SMOOTH'); ms.factor=.5; ms.iterations=6; bpy.ops.object.modifier_apply(modifier='s'); nn=len(lo.data.vertices); kv=np.empty(nn*3); lo.data.vertices.foreach_get('co',kv); kv=kv.reshape(-1,3); print('remesh',len(lo.data.polygons),kv.min(0).round(3),kv.max(0).round(3),v2.min(0).round(3),v2.max(0).round(3))
if getattr(CF,'remesh',0):   # throw away the hidden inner walls: keep only what some outside view can see
    me=lo.data; nf=len(me.polygons); fc=np.empty(nf*3); me.polygons.foreach_get('center',fc); fc=fc.reshape(-1,3); fn=np.empty(nf*3); me.polygons.foreach_get('normal',fn); fn=fn.reshape(-1,3); seen_=np.zeros(nf,int); h=CF.remesh*1.25; ga=np.pi*(3-5**.5); NV=90
    for i in range(NV):
        z_=1-2*(i+.5)/NV; 
        if z_<-.55: continue
        r_=(1-z_*z_)**.5; d=np.array([r_*np.cos(i*ga),r_*np.sin(i*ga),z_]); a=np.cross(d,[0,0,1] if abs(z_)<.95 else [1,0,0]); a/=np.linalg.norm(a); b=np.cross(d,a); u=((fc@a+1)/h).astype(int); w=((fc@b+1)/h).astype(int); k=u*1000+w; dp=fc@d; best=np.full(1000*1000,-9.); np.maximum.at(best,k,dp); B=best.reshape(1000,1000); B=np.maximum(B,np.maximum(np.minimum(np.roll(B,1,0),np.roll(B,-1,0)),np.minimum(np.roll(B,1,1),np.roll(B,-1,1)))); seen_+=((dp>B.ravel()[k]-CF.remesh*1.1)&(fn@d>.12))
    keep_=seen_>=2; lp=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',lp); lt=np.empty(nf,int); me.polygons.foreach_get('loop_total',lt); fi_=np.repeat(np.arange(nf),lt); nv_=len(me.vertices)
    def grow(k,n):
        for _ in range(n): q=np.zeros(nv_,bool); q[lp[k[fi_]]]=True; o=np.zeros(nf,bool); np.logical_or.at(o,fi_,q[lp]); k=o
        return k
    keep_=~grow(~grow(keep_,8),3); bad_=~keep_; print('hidden',int(bad_.sum()),'of',nf); bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.faces[i] for i in np.where(bad_)[0]],context='FACES'); 
    left=[v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm,geom=left,context='VERTS'); 
    seenv=set(); drop=[]; bm.verts.index_update(); bm.verts.ensure_lookup_table()
    for v0 in bm.verts:
        if v0.index in seenv: continue
        st=[v0]; seenv.add(v0.index); g=[]
        while st:
            q=st.pop(); g.append(q)
            for e_ in q.link_edges:
                o_=e_.other_vert(q)
                if o_.index not in seenv: seenv.add(o_.index); st.append(o_)
        if len(g)<260: drop+=g
    print('loose bits',len(drop)); bmesh.ops.delete(bm,geom=drop,context='VERTS'); bm.to_mesh(me); bm.free(); nn=len(me.vertices); kv=np.empty(nn*3); me.vertices.foreach_get('co',kv); kv=kv.reshape(-1,3)
# more triangles kept on the face
vg=lo.vertex_groups.new(name='keep'); wt=np.round(CF.keep(kv),2)
for val in np.unique(wt): vg.add(np.where(wt==val)[0].tolist(),float(val),'REPLACE')
mod=lo.modifiers.new('d','DECIMATE'); mod.ratio=TRIS/sum(len(p.vertices)-2 for p in lo.data.polygons); mod.vertex_group='keep'; mod.invert_vertex_group=True; mod.vertex_group_factor=.35
bpy.ops.object.modifier_apply(modifier='d')
if hasattr(CF,'backing'):   # a coarse closed skin just inside the hair, so gaps between strands show hair and not the background
    bk=hi.copy(); bk.data=hi.data.copy(); bpy.context.scene.collection.objects.link(bk); act(bk); md=bk.modifiers.new('r','REMESH'); md.mode='VOXEL'; md.voxel_size=CF.backing[0]; bpy.ops.object.modifier_apply(modifier='r'); ms=bk.modifiers.new('s','SMOOTH'); ms.factor=.5; ms.iterations=8; bpy.ops.object.modifier_apply(modifier='s')
    bm=bmesh.new(); bm.from_mesh(bk.data); bm.normal_update()
    for v_ in bm.verts: v_.co-=v_.normal*CF.backing[1]
    bmesh.ops.delete(bm,geom=[q for q in bm.faces if not CF.backwhere(q.calc_center_median(),q.normal)],context='FACES'); bm.to_mesh(bk.data); bm.free(); md=bk.modifiers.new('d','DECIMATE'); md.ratio=CF.backing[2]/max(1,sum(len(p.vertices)-2 for p in bk.data.polygons)); bpy.ops.object.modifier_apply(modifier='d'); print('backing',len(bk.data.polygons))
    for p in bk.data.polygons: p.use_smooth=True
    bpy.ops.object.select_all(action='DESELECT'); bk.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo; bpy.ops.object.join(); lo=bpy.context.view_layer.objects.active
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.delete_loose(); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
print('LOW tris',len(lo.data.polygons),'verts',len(lo.data.vertices))
# ---- unwrap: face gets more pixels
while lo.data.uv_layers: lo.data.uv_layers.remove(lo.data.uv_layers[0])
lo.data.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT')
bm=bmesh.from_edit_mesh(lo.data); bm.faces.ensure_lookup_table()
bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(80),island_margin=.003,area_weight=.2)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
bm=bmesh.from_edit_mesh(lo.data); uvl=bm.loops.layers.uv.active
# scale islands whose centre lies on the face
seen=set(); 
def uvkey(l): return (l.vert.index,round(l[uvl].uv.x,6),round(l[uvl].uv.y,6))
key2f={}
for f in bm.faces:
    for l in f.loops: key2f.setdefault(uvkey(l),[]).append(f)
isl=[]
for f in bm.faces:
    if f.index in seen: continue
    st=[f]; seen.add(f.index); g=[]
    while st:
        a=st.pop(); g.append(a)
        for l in a.loops:
            for b in key2f[uvkey(l)]:
                if b.index not in seen: seen.add(b.index); st.append(b)
    isl.append(g)
print('islands',len(isl))
for g in isl:
    A=sum(f.calc_area() for f in g); c=sum((f.calc_center_median()*f.calc_area() for f in g),start=g[0].calc_center_median()*0)/max(A,1e-12)
    k=CF.uvk(c)
    if k!=1:
        for f in g:
            for l in f.loops: l[uvl].uv*=k
bmesh.update_edit_mesh(lo.data)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0011,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
# ---- bakes
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.samples=1; S.cycles.device='CPU'
img=bpy.data.images.new('bake',RES,RES,float_buffer=True,alpha=True); img.colorspace_settings.name='Non-Color'
ml=bpy.data.materials.new('lo'); ml.use_nodes=True; tn=ml.node_tree.nodes.new('ShaderNodeTexImage'); tn.image=img; ml.node_tree.nodes.active=tn
lo.data.materials.clear(); lo.data.materials.append(ml)
mh=hi.data.materials[0]; nt=mh.node_tree; tex=[x for x in nt.nodes if x.type=='TEX_IMAGE'][0]; outn=[x for x in nt.nodes if x.type=='OUTPUT_MATERIAL'][0]
tex.image.colorspace_settings.name='Non-Color'   # keep display values
em=nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0],outn.inputs[0])
geo=nt.nodes.new('ShaderNodeNewGeometry')
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
def bake(sock,name,ns=1):
    nt.links.new(sock,em.inputs[0]); S.cycles.samples=ns
    bpy.ops.object.bake(type='EMIT',use_selected_to_active=True,cage_extrusion=.012,max_ray_distance=.03,margin=0,use_clear=True)
    a=np.empty(RES*RES*4,np.float32); img.pixels.foreach_get(a); np.save(f'{OUT}/{name}.npy',a.reshape(RES,RES,4)); print(name,round(time.time()-T0,1))
bake(tex.outputs[0],'color',4); bake(geo.outputs['Position'],'pos'); bake(geo.outputs['Normal'],'nor')
S.cycles.samples=24; 
w0=bpy.data.worlds.new('w'); S.world=w0; w0.light_settings.distance=.12
hi.hide_render=True
bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True)
bpy.ops.object.bake(type='AO',use_selected_to_active=False,margin=0,use_clear=True)
a=np.empty(RES*RES*4,np.float32); img.pixels.foreach_get(a); np.save(f'{OUT}/ao.npy',a.reshape(RES,RES,4)); print('ao',round(time.time()-T0,1))
# ---- save low mesh
me=lo.data; nv=len(me.vertices); co=np.empty(nv*3); me.vertices.foreach_get('co',co); vn=np.empty(nv*3); me.vertices.foreach_get('normal',vn)
li=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li); uv=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',uv)
np.savez(f'{OUT}/low.npz',co=co.reshape(-1,3),vn=vn.reshape(-1,3),tri=li.reshape(-1,3),uv=uv.reshape(-1,3,2))
hi.hide_render=False
np.save(f'{OUT}/hi_v.npy',v2); fi=np.empty(len(hi.data.loops),int); hi.data.loops.foreach_get('vertex_index',fi); np.save(f'{OUT}/hi_f.npy',fi.reshape(-1,3))
print('done',round(time.time()-T0,1))
