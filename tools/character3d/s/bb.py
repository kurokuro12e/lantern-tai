import bpy,sys,numpy as np
for f in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f)
    o=[x for x in bpy.data.objects if x.type=='MESH'][0]; v=np.array([o.matrix_world@x.co for x in o.data.vertices]); print(f.split('/')[-1],v.min(0).round(3),v.max(0).round(3))
