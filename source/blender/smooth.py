# step 2 (Blender, headless): weld each body, round it with a subdivision surface, smooth the shading,
# keep the shared skeleton and weights, and export a .glb for the game.
import bpy, sys, os, glob
src, dst, level = sys.argv[sys.argv.index('--') + 1:][:3]
level = int(level)
os.makedirs(dst, exist_ok=True)
for path in sorted(glob.glob(os.path.join(src, '*.glb'))):
    kind = os.path.splitext(os.path.basename(path))[0]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    mesh = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh; mesh.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.object.mode_set(mode='OBJECT')
    if level > 0:
        mod = mesh.modifiers.new('round', 'SUBSURF'); mod.levels = level; mod.render_levels = level; mod.quality = 3
        # the subdivision must run before the skeleton deforms the mesh
        while mesh.modifiers[0].name != 'round': bpy.ops.object.modifier_move_up(modifier='round')
        bpy.ops.object.modifier_apply(modifier='round')
    # keep the file small: thin out flat areas while keeping the rounded outline
    # small foes appear in groups, so they are thinned more than heroes and bosses
    dec = mesh.modifiers.new('thin', 'DECIMATE'); dec.ratio = {'kemurin': 0.3, 'hitotsume': 0.3, 'dossun': 0.38, 'kage': 0.35}.get(kind, 0.45)
    while mesh.modifiers[0].name != 'thin': bpy.ops.object.modifier_move_up(modifier='thin')
    bpy.ops.object.modifier_apply(modifier='thin')
    bpy.ops.object.shade_smooth()
    v = len(mesh.data.vertices); f = len(mesh.data.polygons)
    out = os.path.join(dst, kind + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_skins=True, export_animations=False, export_morph=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='NONE', export_yup=True, export_apply=False)
    print('BLENDER', kind, 'verts', v, 'faces', f, os.path.getsize(out))
