import bpy,numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/tmp/w/in/tanuki_tripo.glb')
o=[o for o in bpy.data.objects if o.type=='MESH'][0]
v=np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',v); v=v.reshape(-1,3); np.save('/tmp/w/v0.npy',v)
print('tail slices')
for a in np.arange(-.12,.5,.03):
    s=v[(v[:,1]>=a)&(v[:,1]<a+.03)&(v[:,2]<.42)]
    if len(s): print('%.2f'%a,len(s),s.min(0).round(3),s.max(0).round(3))
print('body by z')
for z in np.arange(0,.8,.04):
    s=v[(v[:,2]>=z)&(v[:,2]<z+.04)&(v[:,1]<-.07)]
    print('%.2f'%z,len(s),s.min(0).round(3),s.max(0).round(3))
