import bpy, math
from pathlib import Path
from mathutils import Vector
OUT=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast'); (OUT/'previews').mkdir(exist_ok=True)
for character in ['brakk','lyra']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(OUT/(character+'.glb')))
    arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    action=next((a for a in bpy.data.actions if 'AC-PL2-IDLE' in a.name),None)
    if action:
        arm.animation_data_create(); arm.animation_data.action=action
        bpy.context.scene.frame_set(int(sum(action.frame_range)/2))
    bpy.context.view_layer.update()
    mesh=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.parent==arm]
    dg=bpy.context.evaluated_depsgraph_get()
    pts=[]
    for obj in mesh:
        ev=obj.evaluated_get(dg); data=ev.to_mesh()
        pts.extend(ev.matrix_world @ v.co for v in data.vertices)
        ev.to_mesh_clear()
    lo=Vector([min(p[i] for p in pts) for i in range(3)]); hi=Vector([max(p[i] for p in pts) for i in range(3)]); center=(lo+hi)/2; height=hi.z-lo.z
    print('BOUNDS',character,list(lo),list(hi),'action',action.name if action else None,flush=True)
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,lo.z-0.01))
    floor=bpy.context.object; mat=bpy.data.materials.new('floor'); mat.diffuse_color=(0.35,0.35,0.35,1); floor.data.materials.append(mat)
    def point(obj, target): obj.rotation_euler=(target-obj.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(); cam=bpy.context.object; bpy.context.scene.camera=cam; cam.data.type='ORTHO'; cam.data.ortho_scale=height*1.3
    for pos,power,size in [((3,-4,5),500,4),((-4,-2,3),300,4),((0,4,4),400,3)]:
        bpy.ops.object.light_add(type='AREA',location=pos); light=bpy.context.object; light.data.energy=power; light.data.shape='DISK'; light.data.size=size; point(light,center)
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=16; sc.render.resolution_x=700; sc.render.resolution_y=800; sc.render.resolution_percentage=100
    sc.world=bpy.data.worlds.new('World'); sc.world.color=(0.25,0.25,0.25)
    for suffix,pos in [('',(3,-6,2.4)),('_other',(-3,6,2.4))]:
        cam.location=center+Vector(pos)*height/2; point(cam,center); sc.render.filepath=str(OUT/'previews'/(character+suffix+'.png')); bpy.ops.render.render(write_still=True)
