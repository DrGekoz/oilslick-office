import bpy,json
from pathlib import Path
P=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast'); out={}
for char in ['brakk','lyra']:
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(P/(char+'.glb'))); a=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE'); out[char]={}
 for act in bpy.data.actions:
  a.animation_data_create(); a.animation_data.action=act; frames=act.frame_range[:]; poses=[]
  for frame in frames:
   bpy.context.scene.frame_set(int(frame),subframe=frame-int(frame)); bpy.context.view_layer.update(); poses.append({p.name:tuple(v for row in p.matrix for v in row) for p in a.pose.bones})
  out[char][act.name]={'frames':list(frames),'max_joint_matrix_difference':max(abs(x-y) for n in poses[0] for x,y in zip(poses[0][n],poses[1][n]))}
(P/'loop-seams.json').write_text(json.dumps(out,indent=2)); print(json.dumps(out,indent=2))
