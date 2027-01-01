"""Build the floor slab from its strict Forma source and export a runtime GLB."""
import json
import pathlib
import subprocess
import tempfile
import bpy
from mathutils import Vector

root = pathlib.Path(__file__).resolve().parents[1]
source = root / 'assets-src' / 'floor-slab.forma'
out = root / 'web' / 'assets' / 'models' / 'floor-slab.glb'
node = 'C:/Users/josep/AppData/Local/nvm/v24.15.0/node.exe'
forma = 'F:/BlenderStack/tools/forma/bin/forma.mjs'
out.parent.mkdir(parents=True, exist_ok=True)
# The configured scratch directory is local to this agent, not the system temp.
tmp = pathlib.Path('C:/Users/josep/AppData/Local/hermes/cache/scratch/oilslick-floor-slab.glb')
subprocess.run([node, forma, 'eval', '--strict', '--out', str(tmp), str(source)], check=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(tmp))
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        obj.name = 'SM_FloorSlab'
        mat = bpy.data.materials.new('MAT_Obsidian')
        mat.use_nodes = True
        p = mat.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = (0.018, 0.025, 0.035, 1)
        p.inputs['Metallic'].default_value = 0.55
        p.inputs['Roughness'].default_value = 0.22
        obj.data.materials.clear()
        obj.data.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB')
# Verify the delivered file, not just the pre-export scene.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(out))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB reimport produced no meshes')
points = [o.matrix_world @ Vector(v.co) for o in meshes for v in o.data.vertices]
triangles = 0
for obj in meshes:
    obj.data.calc_loop_triangles()
    triangles += len(obj.data.loop_triangles)
bounds = [[round(min(p[i] for p in points), 4) for i in range(3)],
          [round(max(p[i] for p in points), 4) for i in range(3)]]
print('ASSET_REPORT ' + json.dumps({'id': 'floor-slab', 'triangles': triangles, 'bounds_blender_z_up': bounds}))
