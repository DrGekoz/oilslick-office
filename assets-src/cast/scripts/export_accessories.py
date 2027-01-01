import bpy,json
from pathlib import Path
SRC=Path('F:/aaaaaGAMEDEV/Dungeon Diner/Dungeon Diner/Assets/_Project/Art/Characters/Cast')
OUT=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast')
rigs=json.loads((OUT/'rig_comparison.json').read_text())
results=[]
for p in sorted(SRC.rglob('*.fbx')):
 if '/Hair/' not in p.as_posix() and '/Wardrobe/' not in p.as_posix(): continue
 folder=p.relative_to(SRC).parts[0]; character='brakk' if folder=='CH-01' else 'lyra'
 body=folder+'/CH_0'+folder[-1]+'_'+character.title()+'.fbx'
 bones=set(rigs[body]['bones']); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=str(p),use_anim=False)
 arm=next(o for o in bpy.data.objects if o.type=='ARMATURE'); meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
 extra=set(arm.data.bones.keys())-bones
 # Optional animated hair bones cannot be driven by a body-only palette. Bake their weights to the head.
 for obj in meshes:
  if extra:
   head=obj.vertex_groups.get('Head') or obj.vertex_groups.new(name='Head')
   indices={g.index for g in obj.vertex_groups if g.name in extra}
   for vert in obj.data.vertices:
    weight=sum(g.weight for g in vert.groups if g.group in indices)
    if weight: head.add([vert.index],weight,'ADD')
   for g in list(obj.vertex_groups):
    if g.name in extra: obj.vertex_groups.remove(g)
 if extra:
  bpy.context.view_layer.objects.active=arm; arm.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
  for n in extra:
   bone=arm.data.edit_bones.get(n)
   if bone: arm.data.edit_bones.remove(bone)
  bpy.ops.object.mode_set(mode='OBJECT')
 is_hair=p.parent.name=='Hair'; texture=(SRC/'Shared/TEX_CAST_HAIR.png') if is_hair else (p.parent/('TEX_'+p.stem+'.png'))
 for mat in bpy.data.materials:
  mat.use_nodes=True; node=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
  if node and texture.exists():
   im=bpy.data.images.load(str(texture),check_existing=True); im.pack(); img=mat.node_tree.nodes.new('ShaderNodeTexImage'); img.image=im; mat.node_tree.links.new(img.outputs['Color'],node.inputs['Base Color'])
 name=character+'_'+p.stem.lower().replace('cast-ch-01-','').replace('cast-ch-02-','').replace('cast-facial-hair-','beard-').replace('cast-hair-','hair-').replace('-','_')
 dest=OUT/(name+'.glb'); result=bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_animations=False,export_morph=False)
 if result!={'FINISHED'}: raise RuntimeError(str(result))
 results.append({'source':str(p.relative_to(SRC)).replace('\\','/'),'glb':dest.name,'bytes':dest.stat().st_size,'extra_bones_collapsed_to_head':sorted(extra)})
 (OUT/'accessory-export.json').write_text(json.dumps(results,indent=2))
 print('EXPORTED',name,dest.stat().st_size,flush=True)
