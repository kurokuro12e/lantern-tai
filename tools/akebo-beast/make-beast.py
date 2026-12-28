import bpy, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, rgb, rough=0.65):
    m=bpy.data.materials.new(name); m.use_nodes=True
    bsdf=m.node_tree.nodes['Principled BSDF']; bsdf.inputs['Base Color'].default_value=(*rgb,1); bsdf.inputs['Roughness'].default_value=rough
    return m
CREAM=mat('cream',(0.88,0.76,0.55)); PALE=mat('pale',(0.95,0.87,0.68)); GOLD=mat('gold',(0.85,0.55,0.08),0.3)
ORANGE=mat('orange',(0.93,0.5,0.1)); RED=mat('red',(0.85,0.08,0.05),0.3); DARK=mat('dark',(0.25,0.16,0.1))
def finish(o, material, smooth=True):
    o.data.materials.append(material)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    sub=o.modifiers.new('smooth','SUBSURF'); sub.levels=1; sub.render_levels=1
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='smooth')
    dec=o.modifiers.new('light','DECIMATE'); dec.ratio=0.22; bpy.ops.object.modifier_apply(modifier='light'); o.select_set(False)
    return o
def ball(name, loc, scale, material):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale; bpy.ops.object.transform_apply(scale=True)
    return finish(o, material)
def cone(name, loc, r, depth, material, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=r, radius2=0.02, depth=depth, location=loc, rotation=rot)
    o=bpy.context.object; o.name=name; return finish(o, material)
def cyl(name, loc, r, depth, material, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r, depth=depth, location=loc, rotation=rot)
    o=bpy.context.object; o.name=name; return finish(o, material)
# Blender: -Y is front after glTF export (faces +Z in three.js)
ball('body',(0,0.35,1.8),(1.3,2.7,1.05),CREAM)
ball('chest',(0,-1.35,1.7),(1.25,1.35,1.05),PALE)
ball('head',(0,-2.45,1.6),(0.88,1.25,0.82),PALE)
ball('muzzle',(0,-3.45,1.3),(0.5,0.85,0.42),CREAM)
ball('nose',(0,-4.2,1.42),(0.22,0.16,0.16),DARK)
for sx in (-1,1):
    ball('eye',(sx*0.4,-3.25,1.95),(0.15,0.1,0.15),RED)
    cone('horn',(sx*0.68,-2.0,3.15),0.17,2.6,GOLD,(math.radians(-28),0,math.radians(sx*24)))
    cone('ear',(sx*0.95,-2.0,2.45),0.3,1.7,ORANGE,(math.radians(18),0,math.radians(sx*52)))
    for yy in (-1.45,1.8):
        cyl('leg',(sx*0.85,yy,0.9),0.3,1.85,CREAM)
        ball('paw',(sx*0.85,yy-0.25,0.22),(0.42,0.68,0.26),PALE)
        for k in (-1,0,1):
            cone('claw',(sx*0.85+k*0.24,yy-1.0,0.14),0.09,0.95,RED,(math.radians(-102),0,0))
for sx in (-1,1):
    for k in range(3):
        cone('fang',(sx*(0.18+k*0.16),-3.95+k*0.22,0.92),0.07,0.55,PALE,(math.radians(180),0,0))
for k in range(7):
    cone('mane',(0,-1.45+k*0.6,3.15-abs(k-3)*0.08),0.22,1.7,ORANGE,(math.radians(28),0,0))
bpy.ops.mesh.primitive_torus_add(major_radius=1.45, minor_radius=0.15, major_segments=40, minor_segments=12, location=(0,1.15,3.2), rotation=(math.radians(90),0,0))
finish(bpy.context.object,GOLD)
ball('sun',(0,1.15,3.2),(0.82,0.82,0.82),GOLD)
cone('tail',(0,3.25,2.05),0.36,2.9,CREAM,(math.radians(58),0,0))
ball('tailtip',(0,4.3,2.85),(0.44,0.44,0.44),ORANGE)
for o in bpy.context.scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath='/home/hatch/workspace/goals/goal-2/hidden_files/repo/models/akebo-beast.glb', export_format='GLB', export_apply=True)
print('EXPORTED')
