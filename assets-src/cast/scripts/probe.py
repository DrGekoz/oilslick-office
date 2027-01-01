import bpy, json, pathlib, traceback
from mathutils import Vector
SRC=pathlib.Path('F:/aaaaaGAMEDEV/Dungeon Diner/Dungeon Diner/Assets/_Project/Art/Characters/Cast')
OUT=pathlib.Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast/probe.json')
results={}
for path in sorted(SRC.rglob('*.fbx')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=True)
        armatures=[o for o in bpy.data.objects if o.type=='ARMATURE']
        meshes=[o for o in bpy.data.objects if o.type=='MESH']
        fps=bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
        info={'fps':fps,'armatures':[{'name':a.name,'bones':[b.name for b in a.data.bones]} for a in armatures], 'meshes':[{'name':m.name,'vertices':len(m.data.vertices),'armature':next((x.object.name for x in m.modifiers if x.type=='ARMATURE' and x.object),None),'groups':[g.name for g in m.vertex_groups],'materials':[x.name if x else None for x in m.data.materials], 'dimensions':[round(x,5) for x in m.dimensions]} for m in meshes], 'actions':[{'name':a.name,'frames':list(a.frame_range),'duration_s':round((a.frame_range[1]-a.frame_range[0])/fps,4)} for a in bpy.data.actions]}
        results[str(path.relative_to(SRC)).replace('\\','/')]=info
    except Exception as e: results[str(path)]={'error':str(e),'trace':traceback.format_exc()}
    OUT.write_text(json.dumps(results,indent=2),encoding='utf-8')
    print('PROBED',path,flush=True)
print('DONE',len(results),flush=True)
