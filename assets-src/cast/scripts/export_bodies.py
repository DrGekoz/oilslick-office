import bpy
from pathlib import Path
SRC=Path('F:/aaaaaGAMEDEV/Dungeon Diner/Dungeon Diner/Assets/_Project/Art/Characters/Cast')
OUT=Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast')
clips=['IDLE','BAR-IDLE','SIT','PATRON-HAPPY','TURNL','STIR']
for character,folder,fbx,tex,iris in [('brakk','CH-01','CH_01_Brakk.fbx','TEX_CHAR_BRAKK_BODY.png','TEX_CHAR_EYE_IRIS.png'),('lyra','CH-02','CH_02_Lyra.fbx','TEX_CHAR_LYRA_BODY.png','TEX_CHAR_LYRA_IRIS.png')]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(SRC/folder/fbx),use_anim=True)
    for a in list(bpy.data.actions):
        suffix=a.name.split('|')[-1]
        if not a.name.startswith('Armature|') or suffix not in ['AC-PL2-'+c for c in clips]: bpy.data.actions.remove(a,do_unlink=True)
        else: a.name=suffix
    for mat in bpy.data.materials:
        mat.use_nodes=True
        nodes=mat.node_tree.nodes
        principled=next((n for n in nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not principled: continue
        file=tex if mat.name.endswith('_Body') else iris if mat.name.endswith('_Iris') else None
        if file:
            image=bpy.data.images.load(str(SRC/folder/file),check_existing=True)
            image.pack()
            node=nodes.new('ShaderNodeTexImage'); node.image=image
            mat.node_tree.links.new(node.outputs['Color'],principled.inputs['Base Color'])
    arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    arm.animation_data_create(); arm.animation_data.action=None
    result=bpy.ops.export_scene.gltf(filepath=str(OUT/(character+'.glb')),export_format='GLB',export_animations=True,export_animation_mode='ACTIONS',export_nla_strips=True,export_morph=False)
    print('EXPORTED',character,result,flush=True)
