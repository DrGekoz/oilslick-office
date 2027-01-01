import bpy,json
from pathlib import Path
from mathutils import Vector
src=Path('F:/aaaaaGAMEDEV/Dungeon Diner/Dungeon Diner/Assets/_Project/Art/Characters/Cast')
out=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast/rig_comparison.json')
d={}
for p in sorted(src.rglob('*.fbx')):
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=str(p),use_anim=False)
 a=next(o for o in bpy.data.objects if o.type=='ARMATURE')
 d[str(p.relative_to(src)).replace('\\','/')]={'armature_world':list(sum(([float(x) for x in row] for row in a.matrix_world),[])),'bones':{b.name:[float(x) for row in (a.matrix_world @ b.matrix_local) for x in row] for b in a.data.bones}}
out.write_text(json.dumps(d,indent=1))
