"""Generate the desk from its strict Forma source and validate its GLB."""
import json
import pathlib
import subprocess
import bpy
from mathutils import Vector
root = pathlib.Path(__file__).resolve().parents[1]
tmp = pathlib.Path('C:/Users/josep/AppData/Local/hermes/cache/scratch/oilslick-desk.glb')
out = root / 'web/assets/models/desk.glb'
out.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['C:/Users/josep/AppData/Local/nvm/v24.15.0/node.exe', 'F:/BlenderStack/tools/forma/bin/forma.mjs', 'eval', '--strict', '--out', str(tmp), str(root / 'assets-src/desk.forma')], check=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(tmp))
for o in bpy.context.scene.objects:
    if o.type != 'MESH':
        continue
    o.name = 'SM_Desk'
    m = bpy.data.materials.new('MAT_DeskObsidian')
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (0.015, 0.024, 0.033, 1)
    p.inputs['Metallic'].default_value = 0.6
    p.inputs['Roughness'].default_value = 0.23
    o.data.materials.clear()
    o.data.materials.append(m)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(out))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB reimport produced no meshes')
points = [o.matrix_world @ Vector(v.co) for o in meshes for v in o.data.vertices]
for o in meshes:
    o.data.calc_loop_triangles()
bounds = [[round(min(p[i] for p in points), 4) for i in range(3)], [round(max(p[i] for p in points), 4) for i in range(3)]]
print('ASSET_REPORT ' + json.dumps({'id': 'desk', 'triangles': sum(len(o.data.loop_triangles) for o in meshes), 'bounds_blender_z_up': bounds}))
