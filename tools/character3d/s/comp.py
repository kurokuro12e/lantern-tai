import bpy,sys,numpy as np
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
for p in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=p); o=[x for x in bpy.data.objects if x.type=='MESH'][0]; bpy.context.view_layer.objects.active=o; o.select_set(True)
    for th in (1e-5,1e-4,5e-4):
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=th); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.mesh.select_non_manifold(); bpy.ops.object.mode_set(mode='OBJECT')
        me=o.data; n=len(me.vertices); e=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',e); e=e.reshape(-1,2); k,l=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False); print('RES',p.split('/')[-1],th,'v',n,'f',len(me.polygons),'parts',k,np.sort(np.bincount(l))[::-1][:6],'nonmanifold v',sum(v.select for v in me.vertices))
