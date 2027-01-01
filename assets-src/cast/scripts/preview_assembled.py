import bpy
from pathlib import Path
from mathutils import Vector
OUT=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast');
for char in ['brakk','lyra']:
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(OUT/(char+'.glb')))
 body=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 for item in ['field_top','field_lower','field_footwear','hair_01_short_crop']:
  old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(OUT/(char+'_'+item+'.glb')))
  new=set(bpy.data.objects)-old; arm=next(o for o in new if o.type=='ARMATURE')
  for obj in [o for o in new if o.type=='MESH' and o.parent==arm]:
   matrix=obj.matrix_world.copy(); obj.parent=body; obj.matrix_world=matrix
   for mod in obj.modifiers:
    if mod.type=='ARMATURE': mod.object=body
  bpy.data.objects.remove(arm,do_unlink=True)
 action=next(a for a in bpy.data.actions if a.name=='AC-PL2-IDLE'); body.animation_data_create(); body.animation_data.action=action; bpy.context.scene.frame_set(int(sum(action.frame_range)/2)); bpy.context.view_layer.update()
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.parent==body]; dg=bpy.context.evaluated_depsgraph_get(); pts=[]
 for obj in meshes:
  ev=obj.evaluated_get(dg); data=ev.to_mesh(); pts.extend(ev.matrix_world @ v.co for v in data.vertices); ev.to_mesh_clear()
 lo=Vector([min(p[i] for p in pts) for i in range(3)]); hi=Vector([max(p[i] for p in pts) for i in range(3)]); center=(lo+hi)/2; h=hi.z-lo.z
 bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,lo.z-0.01)); floor=bpy.context.object; mat=bpy.data.materials.new('floor'); mat.diffuse_color=(.35,.35,.35,1); floor.data.materials.append(mat)
 def point(o,t): o.rotation_euler=(t-o.location).to_track_quat('-Z','Y').to_euler()
 bpy.ops.object.camera_add(); cam=bpy.context.object; bpy.context.scene.camera=cam; cam.data.type='ORTHO'; cam.data.ortho_scale=h*1.3; cam.location=center+Vector((3,-6,2.4))*h/2; point(cam,center)
 for pos,power,size in [((3,-4,5),500,4),((-4,-2,3),300,4),((0,4,4),400,3)]:
  bpy.ops.object.light_add(type='AREA',location=pos); o=bpy.context.object; o.data.energy=power; o.data.size=size; point(o,center)
 sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=16; sc.render.resolution_x=700; sc.render.resolution_y=800; sc.render.resolution_percentage=100; sc.world=bpy.data.worlds.new('World'); sc.world.color=(.25,.25,.25); sc.render.filepath=str(OUT/'previews'/(char+'_field.png')); bpy.ops.render.render(write_still=True)
