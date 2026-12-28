# clean + tail reshape + reduce + unwrap + bake maps.  stage1.py -> /tmp/w/out/{low.npz,*.npy}
import bpy,bmesh,numpy as np,math,sys,os,time
SRC='/tmp/w/in/tanuki_tripo.glb'; OUT='/tmp/w/out'; os.makedirs(OUT,exist_ok=True); T0=time.time()
TRIS=int(sys.argv[-2]); RES=int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
hi=[o for o in bpy.data.objects if o.type=='MESH'][0]; hi.parent=None; hi.name='hi'
def act(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
act(hi); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
me=hi.data
if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
n=len(me.vertices); v=np.empty(n*3); me.vertices.foreach_get('co',v); v=v.reshape(-1,3)
# ---- tail: Tripo made it a long log; make it a plump tail that curves up
y0,y1=-0.062,0.5; m=(v[:,1]>y0)&(v[:,2]<.42); s=np.clip((v[:,1]-y0)/(y1-y0),0,1)
bins=np.linspace(0,1,24); cx=[];cz=[];rm=[]
for i,b in enumerate(bins):
    q=v[m&(abs(s-b)<.035)]; c=(q.min(0)+q.max(0))/2; cx.append(c[0]); cz.append(c[2]); rm.append(np.percentile(np.hypot(q[:,0]-c[0],q[:,2]-c[2]),80))
ker=np.array([1,2,3,2,1])/9.; sm=lambda a:np.convolve(np.pad(a,2,'edge'),ker,'valid')
cx,cz,rm=map(sm,(np.array(cx),np.array(cz),np.array(rm)))
C=np.interp(s,bins,cx),np.interp(s,bins,cz); dx=v[:,0]-C[0]; dz=v[:,2]-C[1]; r=np.hypot(dx,dz)+1e-9; rr=np.interp(s,bins,rm)
L=.30; fine=np.linspace(0,1,400); phi=-.15+1.45*fine**1.2; cy=np.concatenate([[0],np.cumsum(np.cos(phi[1:]))])*L/399; czz=np.concatenate([[0],np.cumsum(np.sin(phi[1:]))])*L/399
R=(.044+.05*np.sin(np.pi*np.clip(fine,0,1)**.95)**.9)*np.clip((1-fine)/.16,0,1)**.6
Rs=np.interp(s,fine,R); Ph=np.interp(s,fine,phi); w=np.clip(s/.12,0,1); w=w*w*(3-2*w)
rn=(1-w)*r+w*Rs*np.clip(r/rr,0,1.35)**.45
ux=dx/r; uz=dz/r; base=(cx[0],y0,cz[0])
px=(1-w)*C[0]+w*base[0]+ux*rn
py=y0+np.interp(s,fine,cy)-np.sin(Ph)*uz*rn*w; pz=(1-w)*C[1]+w*(base[2]+np.interp(s,fine,czz))+np.cos(Ph*w)*uz*rn
v2=v.copy(); v2[m]=np.stack([px,py,pz],1)[m]; me.vertices.foreach_set('co',v2.ravel()); me.update()
at=me.attributes.new('tail','FLOAT','POINT'); at.data.foreach_set('value',np.where(m,s,-1.).astype(np.float32))
for p in me.polygons: p.use_smooth=True
# ---- low poly
lo=hi.copy(); lo.data=hi.data.copy(); lo.name='lo'; bpy.context.scene.collection.objects.link(lo); act(lo)
# more triangles kept on the face
vg=lo.vertex_groups.new(name='keep'); d=v2; face=(d[:,1]<-.33)&(d[:,2]>.52)&(d[:,2]<.70)&(abs(d[:,0])<.14)
hand=(abs(d[:,0])>.2)&(d[:,2]<.34); feet=d[:,2]<.05; tl=m&(s>.05)
ear=(np.hypot(np.hypot(abs(d[:,0])-.106,d[:,1]+.30),d[:,2]-.735)<.05); wt=np.full(n,.55); wt[face]=.9; wt[hand]=.75; wt[feet]=.75; wt[tl]=.5; hat=(d[:,2]>.55)&~face; wt[hat]=.4; wt[ear]=.85
for val in np.unique(wt): vg.add(np.where(wt==val)[0].tolist(),float(val),'REPLACE')
mod=lo.modifiers.new('d','DECIMATE'); mod.ratio=TRIS/len(lo.data.polygons); mod.vertex_group='keep'; mod.invert_vertex_group=True; mod.vertex_group_factor=.35
bpy.ops.object.modifier_apply(modifier='d')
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
    k=1.0
    if c.y<-.33 and .5<c.z<.7 and abs(c.x)<.14: k=1.7
    elif c.y<-.3 and c.z>.3: k=1.2
    elif c.y>-.06: k=.8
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
geo=nt.nodes.new('ShaderNodeNewGeometry'); tc=nt.nodes.new('ShaderNodeAttribute'); tc.attribute_name='tail'
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
def bake(sock,name,ns=1):
    nt.links.new(sock,em.inputs[0]); S.cycles.samples=ns
    bpy.ops.object.bake(type='EMIT',use_selected_to_active=True,cage_extrusion=.012,max_ray_distance=.03,margin=0,use_clear=True)
    a=np.empty(RES*RES*4,np.float32); img.pixels.foreach_get(a); np.save(f'{OUT}/{name}.npy',a.reshape(RES,RES,4)); print(name,round(time.time()-T0,1))
bake(tex.outputs[0],'color',4); bake(geo.outputs['Position'],'pos'); bake(geo.outputs['Normal'],'nor'); bake(tc.outputs['Fac'],'tail')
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
