# usage: turn.py glb outprefix [flat] ; renders front/left/back/right
import bpy,sys,math,time
glb,out=sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
S=bpy.context.scene
S.render.engine='CYCLES'; S.cycles.samples=12; S.cycles.use_denoising=False; S.cycles.max_bounces=1
S.view_settings.view_transform='Standard'
S.render.resolution_x=640; S.render.resolution_y=560
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=0.8
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN')); l.data.energy=1.2; S.collection.objects.link(l)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); c.data.type='ORTHO'; c.data.ortho_scale=1.15; S.collection.objects.link(c); S.camera=c
import mathutils
for n,a in (('front',0),('left',90),('back',180),('right',270)):
    r=math.radians(a); d=mathutils.Vector((math.cos(r),math.sin(r),0))
    c.location=mathutils.Vector((0,0,.4))+d*3; c.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    l.rotation_euler=(d+mathutils.Vector((0,0,.8))+mathutils.Vector((-d.y,d.x,0))*-.5).to_track_quat('Z','Y').to_euler()
    S.render.filepath=f'{out}_{n}.png'; bpy.ops.render.render(write_still=True)
