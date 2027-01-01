"""Strict Forma -> Blender PBR GLB -> clean Blender re-import.

Blender flags: --background --factory-startup --python-exit-code 1 --python
assets-src/build_pack.py -- [--verify-only] [--preview-dir DIR] [id ...]
"""
import argparse
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector
from io_scene_gltf2.blender.com.material_helpers import create_settings_group, get_gltf_node_name

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parent
MODELS = ROOT / 'web/assets/models'
CATALOG = json.loads((SOURCE / 'catalog.json').read_text(encoding='utf8'))
PALETTE = json.loads((SOURCE / 'materials.json').read_text(encoding='utf8'))
MANIFEST = SOURCE / 'manifest.json'
SCRATCH = Path(os.environ.get('OILSLICK_ASSET_SCRATCH', Path.home() / 'AppData/Local/hermes/cache/scratch'))
NODE = os.environ.get('NODE_EXE', str(Path.home() / 'AppData/Local/nvm/v24.15.0/node.exe'))


def clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def import_glb(path):
    clean_scene()
    if bpy.ops.import_scene.gltf(filepath=str(path), merge_vertices=False) != {'FINISHED'}:
        raise RuntimeError(f'Import failed: {path}')
    bpy.context.view_layer.update()
    objects = list(bpy.context.scene.objects)
    if len(objects) != 1 or objects[0].type != 'MESH' or not objects[0].name.startswith('SM_'):
        raise RuntimeError(f'{path}: expected a single named mesh, found {objects}')
    obj = objects[0]
    if obj.matrix_world.translation.length > 1e-5 or any(abs(v-1) > 1e-5 for v in obj.scale):
        raise RuntimeError(f'{path}: non-unit scale or non-zero pivot')
    return obj


def measure(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    pts = [obj.matrix_world @ v.co for v in mesh.vertices]
    if not pts or not all(math.isfinite(v) for p in pts for v in p):
        raise RuntimeError(f'{obj.name}: empty or non-finite geometry')
    count = len(mesh.loop_triangles)
    if not all(p.area > 1e-13 for p in mesh.polygons):
        raise RuntimeError(f'{obj.name}: degenerate triangle')
    bounds = [[round(f(p[i] for p in pts), 6) for i in range(3)] for f in [min, max]]
    return count, bounds, {m.name.removeprefix('MAT_') for m in mesh.materials}


def apply_pbr(obj):
    parents = list(obj.users_collection)
    group = bpy.data.collections.new('COL_' + obj.name.removeprefix('SM_'))
    bpy.context.scene.collection.children.link(group)
    group.objects.link(obj)
    for parent in parents:
        parent.objects.unlink(obj)
    for mat in obj.data.materials:
        key = mat.name.removeprefix('MAT_')
        values = PALETTE[key]
        mat.use_nodes = True
        mat.diffuse_color = (*values['color'], 1)
        p = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        p.inputs['Base Color'].default_value = mat.diffuse_color
        p.inputs['Roughness'].default_value = values['roughness']
        p.inputs['Metallic'].default_value = values['metallic']
        if 'coat' in values:
            p.inputs['Coat Weight'].default_value = values['coat']
            p.inputs['Coat Roughness'].default_value = .23
        if 'emissive' in values:
            p.inputs['Emission Color'].default_value = (*values['emissive'], 1)
            p.inputs['Emission Strength'].default_value = values['strength']
        if 'film' in values:
            p.inputs['Thin Film IOR'].default_value = 1.42
            p.inputs['Thin Film Thickness'].default_value = values['film'][1]
            name = get_gltf_node_name()
            group = bpy.data.node_groups.get(name) or create_settings_group(name)
            settings = mat.node_tree.nodes.new('ShaderNodeGroup')
            settings.node_tree = group
            settings.inputs['Iridescence Factor'].default_value = .62


def verify_mesh(path, expected):
    obj = import_glb(path)
    count, bounds, slots = measure(obj)
    if (count != expected['triangles'] or not 48 < count <= CATALOG[expected['id']]['budget']
            or any(abs(a-b) > .0001 for aa, bb in zip(bounds, expected['bounds']) for a,b in zip(aa,bb))
            or slots != set(expected['slots'])):
        raise RuntimeError(f'{path}: unexpected Blender triangle count, bounds or slots: {count}, {bounds}, {slots}; expected {expected}')
    return obj, count, bounds


def preview(path, obj, aid, bounds):
    scene = bpy.context.scene
    low, high = map(Vector, bounds)
    span = high-low
    center = (low+high)*.5
    d = max(span)
    view = Vector((1.17,-1.76,1.16)).normalized()
    if aid == 'chair':
        view.y *= -1
    if aid == 'ceiling-light':
        view.z *= -1
    camera = bpy.data.objects.new('CAM_Review', bpy.data.cameras.new('CAM_Review'))
    scene.collection.objects.link(camera)
    camera.location = center+view*d*3
    camera.rotation_euler = (center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = d*1.32
    scene.camera = camera
    scene.world = bpy.data.worlds.new('ReviewWorld')
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (.16,.20,.29,1)
    bg.inputs['Strength'].default_value = .4
    for name, origin, color, energy, size in [
        ('Key',(-.6,-2,2.2),(.87,.94,1),155,1.5), ('Rim',(1.8,.55,1.14),(.62,.72,1),310,1.4),
        ('Strip',(-1.3,1.0,.5),(.95,.74,1),130,1.2), ('Fill',(1.8,-1.4,-.76),(1,.89,.78),54,1.7),
    ]:
        light = bpy.data.lights.new(f'LGT_{name}',type='AREA')
        light.energy = d*d*energy
        light.color = color
        light.shape = 'DISK'
        light.size = d*size
        o = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(o)
        o.location = center+Vector(origin)*d
        o.rotation_euler = (center-o.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = 560
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = str(path)
    if bpy.ops.render.render(write_still=True) != {'FINISHED'} or not path.is_file():
        raise RuntimeError(f'Render failed: {path}')


def build_entry(aid, tmp):
    stage = json.loads((tmp / f'{aid}.json').read_text())
    obj, _, _ = verify_mesh(tmp / f'{aid}.glb', stage)
    apply_pbr(obj)
    output = tmp / 'native' / f'{aid}.glb'
    output.parent.mkdir(exist_ok=True)
    if bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_yup=True,
             export_normals=True, export_texcoords=True, export_animations=False, export_cameras=False,
             export_lights=False) != {'FINISHED'}:
        raise RuntimeError(f'Export failed: {output}')
    _, count, bounds = verify_mesh(output, stage)
    blueprint = ('architecture.mjs' if aid in {'floor-slab','wall-panel','elevator-core','server-rack','ceiling-light','skyline-block-a','skyline-block-b'}
                 else 'dressing.mjs' if aid in {'planter','office-plant','mug','papers'} else 'furniture.mjs')
    legacy = aid in {'floor-slab', 'desk'}
    ref = CATALOG[aid].get('refFile',f'{aid}.png')
    entry = dict(id=aid, glb=f'web/assets/models/{aid}.glb',reference=f'assets-src/references/{ref}',
                 script=f'assets-src/{aid}.py' if legacy else 'assets-src/build_pack.py',
                 scriptArgs=[] if legacy else [aid], geometrySource=f'assets-src/{blueprint}',
                 triangles=count,bounds=bounds,slots=sorted(stage['slots']),mount=CATALOG[aid]['mount'],
                 bytes=output.stat().st_size)
    if legacy:
        entry['formaSource']=f'assets-src/{aid}.forma'
    if not (ROOT / entry['reference']).is_file():
        raise FileNotFoundError(entry['reference'])
    return entry, output


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--verify-only',action='store_true')
    p.add_argument('--preview-dir',type=Path)
    p.add_argument('ids',nargs='*')
    args = p.parse_args(argv)
    ids = args.ids or list(CATALOG)
    if len(ids) != len(set(ids)) or set(ids)-set(CATALOG):
        p.error(f'Expected unique IDs from {", ".join(CATALOG)}')
    pack = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {'version':1,'assets':[]}
    by_id = {e['id']:e for e in pack['assets']}
    if not args.verify_only:
        SCRATCH.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='oilslick-forma-',dir=SCRATCH) as tmp:
            tmp = Path(tmp)
            subprocess.run([NODE,str(SOURCE / 'stage.mjs'),str(tmp),*ids],check=True)
            staged = [build_entry(aid,tmp) for aid in ids]
            MODELS.mkdir(parents=True,exist_ok=True)
            for entry, native in staged:
                target = ROOT / entry['glb']
                with tempfile.NamedTemporaryFile(dir=MODELS,suffix='.tmp',delete=False) as f, native.open('rb') as src:
                    shutil.copyfileobj(src,f)
                Path(f.name).replace(target)
                by_id[entry['id']] = entry
            pack.update(version=1,status='asset-pack' if set(by_id)==set(CATALOG) else 'partial-asset-pack',
                        boundsConvention='Blender Z-up meters, min then max; exported GLB is glTF Y-up',
                        assets=[by_id[aid] for aid in CATALOG if aid in by_id])
            MANIFEST.write_text(json.dumps(pack,indent=2)+'\n',encoding='utf8')
    if args.preview_dir:
        args.preview_dir.mkdir(parents=True,exist_ok=True)
    for aid in ids:
        entry = by_id[aid]
        actual = ROOT / entry['glb']
        if entry['bytes'] != actual.stat().st_size:
            raise RuntimeError(f'{aid}: byte count differs from manifest')
        obj, count, bounds = verify_mesh(actual,entry)
        print(f'BLENDER PASS {aid}: {count} tris {bounds} {entry["bytes"]} bytes',flush=True)
        if args.preview_dir:
            preview(args.preview_dir / f'{aid}.png', obj, aid, bounds)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
