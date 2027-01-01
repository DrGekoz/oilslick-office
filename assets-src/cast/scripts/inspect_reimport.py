import bpy
from pathlib import Path
for c in ['brakk','lyra']:
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath='F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast/'+c+'.glb')
 for o in bpy.data.objects:
  if o.type=='MESH': print('MESHINFO',c,o.name,'parent',str(o.parent),'verts',len(o.data.vertices),'hidden',o.hide_get(),o.hide_render,'collections',[x.name for x in o.users_collection],flush=True)
