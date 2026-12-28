# frames.py glb out.png "clip:f1,f2,.. az el;clip:..."  each clip one row, 6 frames
import bpy,sys,math,mathutils
from PIL import Image
glb,out,spec,SC=sys.argv[-4:]; SC=float(SC)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glb)
S=bpy.context.scene; S.render.fps=30; S.render.engine='CYCLES'; S.cycles.samples=40; S.cycles.max_bounces=1; S.cycles.use_denoising=False; S.render.use_persistent_data=True
S.view_settings.view_transform='Standard'; w,h=400,430; S.render.resolution_x=w; S.render.resolution_y=h
# MIX: half painted colour, half lit, close to the game's soft toon shading
for m_ in list(bpy.data.materials):
    nt=m_.node_tree; t=[n for n in nt.nodes if n.type=='TEX_IMAGE'] if nt else []
    if not t: continue
    e=nt.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=.52; d_=nt.nodes.new('ShaderNodeBsdfDiffuse'); a_=nt.nodes.new('ShaderNodeAddShader'); mu=nt.nodes.new('ShaderNodeVectorMath'); mu.operation='SCALE'; mu.inputs[3].default_value=.55
    nt.links.new(t[0].outputs[0],e.inputs[0]); nt.links.new(t[0].outputs[0],mu.inputs[0]); nt.links.new(mu.outputs[0],d_.inputs[0]); nt.links.new(e.outputs[0],a_.inputs[0]); nt.links.new(d_.outputs[0],a_.inputs[1]); nt.links.new(a_.outputs[0],[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0].inputs[0])
wd=bpy.data.worlds.new('w'); S.world=wd; wd.use_nodes=True; bg=wd.node_tree.nodes['Background'].inputs; bg[0].default_value=(1,1,1,1); bg[1].default_value=.7
bpy.ops.mesh.primitive_plane_add(size=6); g=bpy.context.object; mt=bpy.data.materials.new('g'); mt.use_nodes=True; mt.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.35,.4,.45,1); g.data.materials.append(mt)
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN')); l.data.energy=1.8; S.collection.objects.link(l); l.rotation_euler=(.7,.3,-.5)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); c.data.type='ORTHO'; c.data.ortho_scale=SC; S.collection.objects.link(c); S.camera=c
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; rows=[]
for sp in spec.split(';'):
    clip,az,el=sp.split(' ')[:3]; nm,fr=clip.split(':'); a=math.radians(float(az)-90); e=math.radians(float(el))
    ac=[x for x in bpy.data.actions if x.name.split('_')[0]==nm][0]; ad=arm.animation_data; 
    for t in ad.nla_tracks: t.mute=True
    ad.action=ac
    for pb in arm.pose.bones: pb.rotation_mode='QUATERNION'; pb.rotation_quaternion=(1,0,0,0); pb.location=(0,0,0)   # reset pose
    try: ad.action_slot=ac.slots[0]
    except Exception: pass
    d=mathutils.Vector((math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e))); c.location=mathutils.Vector((0,0,SC*.39))+d*5; c.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    row=[]; n=ac.frame_range[1]
    fs=[float(x) for x in fr.split(',')] if fr!='*' else [n*i/6 for i in range(6)]
    for f in fs:
        S.frame_set(int(f),subframe=f-int(f)); S.render.filepath=out+'.t.png'; bpy.ops.render.render(write_still=True); row.append(Image.open(out+'.t.png').convert('RGB'))
    rows.append(row)
W=Image.new('RGB',(w*max(map(len,rows)),h*len(rows)))
for j,r in enumerate(rows):
    for i,im in enumerate(r): W.paste(im,(i*w,j*h))
W.save(out)
