import bpy,sys,mathutils
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/tmp/w/in/tanuki_tripo.glb')
for o in bpy.data.objects:
    print(o.name,o.type,o.dimensions[:],o.matrix_world)
    if o.type=='MESH':
        co=[o.matrix_world@v.co for v in o.data.vertices]
        print(len(co),len(o.data.polygons),[ (min(c[i] for c in co),max(c[i] for c in co)) for i in range(3)])
for m in bpy.data.materials: print(m.name,[(n.type,n.name) for n in m.node_tree.nodes])
for i in bpy.data.images: print(i.name,i.size[:])
