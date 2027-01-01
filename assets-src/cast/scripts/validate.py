import bpy,json
from pathlib import Path
OUT=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast'); records=[]; bases={}
for p in sorted(OUT.glob('*.glb'), key=lambda p:(p.stem not in ('brakk','lyra'),p.name)):
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(p))
 a=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE'); meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.parent==a]
 bones={b.name:[float(x) for row in (a.matrix_world @ b.matrix_local) for x in row] for b in a.data.bones}
 char='brakk' if p.stem.startswith('brakk') else 'lyra'
 if p.stem in ('brakk','lyra'): bases[char]=bones
 base=bases[char]; diffs=[abs(x-y) for n,m in bones.items() if n in base for x,y in zip(m,base[n])]
 weights=sum(1 for o in meshes for v in o.data.vertices if v.groups)
 records.append({'glb':p.name,'bytes':p.stat().st_size,'meshes':len(meshes),'vertices':sum(len(o.data.vertices) for o in meshes),'weighted_vertices':weights,'bones':len(bones),'missing_body_bones':sorted(set(base)-set(bones)),'extra_bones':sorted(set(bones)-set(base)),'max_bind_matrix_difference':max(diffs,default=0),'images':[i.name for i in bpy.data.images if i.packed_file], 'actions':[a.name for a in bpy.data.actions]})
(OUT/'validation.json').write_text(json.dumps(records,indent=2))
print('VALIDATED',len(records),flush=True)
