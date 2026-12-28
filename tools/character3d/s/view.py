# view.py glb out.png flat|lit "az,el,cx,cy,cz,scale;..." w h  -> grid
import bpy,sys,math,mathutils
from PIL import Image
glb,out,mode,views,w,h=sys.argv[-6:]; w=int(w);h=int(h)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.samples=16 if mode=='flat' else 24; S.cycles.max_bounces=1; S.cycles.use_denoising=False
S.view_settings.view_transform='Standard'; S.render.resolution_x=w; S.render.resolution_y=h
wd=bpy.data.worlds.new('w'); S.world=wd; wd.use_nodes=True; bg=wd.node_tree.nodes['Background'].inputs; bg[0].default_value=(1,1,1,1); bg[1].default_value=.75
if mode=='flat':
    for m in bpy.data.materials:
        if not m.node_tree: continue
        nt=m.node_tree; t=[n for n in nt.nodes if n.type=='TEX_IMAGE']; 
        if not t: continue
        e=nt.nodes.new('ShaderNodeEmission'); nt.links.new(t[0].outputs[0],e.inputs[0]); o=[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0]; nt.links.new(e.outputs[0],o.inputs[0])
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN')); l.data.energy=1.3; S.collection.objects.link(l)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); c.data.type='ORTHO'; S.collection.objects.link(c); S.camera=c
ims=[]
for i,v in enumerate(views.split(';')):
    az,el,cx,cy,cz,sc=map(float,v.split(',')); a=math.radians(az-90); e=math.radians(el)
    d=mathutils.Vector((math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)))
    c.data.ortho_scale=sc; c.location=mathutils.Vector((cx,cy,cz))+d*4; c.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    l.rotation_euler=(d+mathutils.Vector((0,0,.8))+mathutils.Vector((-d.y,d.x,0))*-.5).to_track_quat('Z','Y').to_euler()
    S.render.filepath=f'{out}.{i}.png'; bpy.ops.render.render(write_still=True); ims.append(Image.open(f'{out}.{i}.png').convert('RGB'))
n=len(ims); cols=min(n,4 if w<450 else 2); W=Image.new('RGB',(cols*w,((n+cols-1)//cols)*h))
for i,im in enumerate(ims): W.paste(im,((i%cols)*w,(i//cols)*h))
W.save(out)
