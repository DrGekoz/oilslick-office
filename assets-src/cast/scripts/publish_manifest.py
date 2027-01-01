import json, struct, pathlib, shutil
P=pathlib.Path('F:/aaaaaVIBECODING/oilslick-office-v2/assets-src/cast'); ROOT=P.parent.parent
probe=json.loads((P/'probe.json').read_text()); validated=json.loads((P/'validation.json').read_text()); accessories=json.loads((P/'accessory-export.json').read_text())
keys=['primary','secondary','accent','skin_tint','hair_tint','clothing_tint','emissive_accent']
palettes=[
('oil-teal','Oil Teal',['#10141B','#303742','#39CFBE','#D4A07C','#594131','#375F62','#4DEBDD']),
('violet-flare','Violet Flare',['#11121B','#33303D','#A884F3','#BF896B','#352C3E','#57516B','#BE94FF']),
('copper-tide','Copper Tide',['#171518','#493831','#D79260','#E3B390','#5A3728','#614E45','#FFA86A']),
('aurora','Aurora',['#10171B','#243C41','#65D8C5','#C68F6E','#353331','#425A51','#80FFE5']),
('blue-hour','Blue Hour',['#111622','#293B58','#70B8F4','#D8A889','#2C2A31','#445777','#75CFFF']),
('rose-film','Rose Film',['#1D151E','#533A4D','#E59BC6','#D5A48B','#5D3B42','#7A596D','#FFB2D7']),
('amethyst-ash','Amethyst Ash',['#1A1722','#3E364F','#AB92D9','#AB755C','#272632','#5B5369','#CDB4FF']),
('verdigris','Verdigris',['#101A1A','#34514B','#8ECCA9','#DAAA86','#493526','#61765E','#A9F1C5']),
('golden-signal','Golden Signal',['#1D1A16','#504637','#E8C576','#BD8565','#3B2A22','#756449','#FFE095']),
('midnight-plum','Midnight Plum',['#16131F','#3E304C','#C888D5','#D1A189','#302435','#66516F','#E5A4F2']),
('peacock','Peacock',['#10181D','#23444B','#56B8C3','#AC745B','#292D2D','#396270','#79E4E8']),
('ember','Ember',['#1C1517','#513332','#DB7C69','#DAAA85','#493024','#775248','#FFA18D']),
('moonstone','Moonstone',['#181B22','#414650','#A7BAD2','#DAB39A','#51473E','#6F7886','#D0E4FF']),
('moss-circuit','Moss Circuit',['#141B17','#394A3C','#A7C67C','#BA886D','#443827','#617352','#C8EF91']),
('ink-sapphire','Ink Sapphire',['#111622','#2B3653','#638DDF','#D6A37D','#252B3A','#46587B','#87B4FF']),
('sunset-alloy','Sunset Alloy',['#21171A','#55373F','#E49A86','#A96F58','#3A2521','#805C58','#FFB09D']),
('orchid-shift','Orchid Shift',['#1B1620','#483A50','#D1A1E3','#D8AB8D','#4E3546','#765F79','#EEC3FF']),
('glacier','Glacier',['#121B20','#33515A','#9CD8DC','#C59478','#403735','#5D8386','#B9FAF7']),
('brass-obsidian','Brass Obsidian',['#181716','#4F4635','#CFAE6A','#B77D60','#322720','#74644A','#F3D38A']),
('petrol-sheen','Petrol Sheen',['#11171B','#30434E','#82B6B6','#DCAD90','#49382E','#536F76','#A3E8E0'])]
manifest={'version':1,'status':'experimental','coordinate_system':'glTF +Y up, meters','notes':['Accessory extra hair and beard bone weights are collapsed to Head; secondary motion is not exported.','The source supplies no typing-seated clip; STIR is not a seated typing animation.','Loop suitability of non-idle clips has not been verified.'],'characters':{},'accessories':[],'schemes':[{'id':i,'name':n,'colours':dict(zip(keys,c))} for i,n,c in palettes]}
clipmap={'idle':('IDLE',True),'bar_idle':('BAR-IDLE',True),'sit':('SIT',False),'cheer':('PATRON-HAPPY',False),'turn':('TURNL',False),'work_gesture':('STIR',False)}
for character,src in [('brakk','CH-01/CH_01_Brakk.fbx'),('lyra','CH-02/CH_02_Lyra.fbx')]:
 d=probe[src]; arms=d['armatures'][0]; acts={a['name'].split('|')[-1]:a for a in d['actions'] if a['name'].startswith('Armature|')}
 manifest['characters'][character]={'glb':character+'.glb','runtime_glb':'../../web/assets/models/'+character+'.glb','height_m':1.6675 if character=='brakk' else 1.6958,'height_note':'idle mid-frame evaluated mesh bounds','forward_axis':'+Z','up_axis':'+Y','scale_to_meters':1,'bones':arms['bones'],'animations':{k:{'glb_clip':'AC-PL2-'+clip,'start_s':0.02,'duration_s':acts['AC-PL2-'+clip]['duration_s'],'loop':(loop and not (character=='lyra' and k=='bar_idle')),'source_clip':acts['AC-PL2-'+clip]['name']} for k,(clip,loop) in clipmap.items()},'attach_bones':{'hair':'Head','facial_hair':'Head','headwear':'Head'}}
for a in accessories:
 name=a['glb'][:-4]; char=name.split('_')[0]; src=a['source']; stem=pathlib.Path(src).stem
 slot=('facial_hair' if 'FACIAL-HAIR' in stem else 'hair' if '/Hair/' in src else stem.split('-')[-1].lower())
 manifest['accessories'].append({'id':name,'name':stem.replace('CAST-','').replace('-',' ').title(),'glb':a['glb'],'runtime_glb':'../../web/assets/models/'+a['glb'],'slot':slot,'for':char,'scheme_slot':True,'skinning':'body joint palette by bone name; identical bind matrices','secondary_bones_collapsed_to_head':bool(a['extra_bones_collapsed_to_head'])})
(P/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
# Follow build_pack.py's explicit destination, without changing its catalog or web scripts.
models=ROOT/'web/assets/models'; models.mkdir(parents=True,exist_ok=True)
for v in validated:
 src=P/v['glb']; dst=models/src.name; shutil.copy2(src,dst)
 if src.read_bytes()!=dst.read_bytes(): raise RuntimeError('copy mismatch '+str(dst))
lines=['# Cast asset conversion (experimental)','', 'Source: Dungeon Diner cast FBX files; never write to the Unity project. Blender 5.2.5 headless. Full machine-readable FBX inspection: `probe.json`; bind-pose comparison: `rig_comparison.json`; GLB re-import: `validation.json`.','', 'Both characters and all 48 accessories were imported from the actual source. Lyra now has a CH-02/Wardrobe directory containing all 12 pieces, so her own pieces were used. Every FBX mesh had an armature modifier. The 52 common bone world rest matrices in every accessory match its own body at source precision; extra hair/beard bones are collapsed into Head at export, so secondary motion is lost. Re-imported GLB bind matrices match their body within 0.000001. Matching binds does not prove clipping-free fit or animated behavior in the WebGPU renderer.','', 'Character body GLBs preserve six armature actions. Idle loops are marked for both characters and bar idle only for Brakk: Lyra bar idle has a measured seam. Other gestures are one-shot, not seated typing. No true seated work clip was identified. Shape-key animations are not exported. GLB is glTF Y-up in meters; preview renders show idle mid-frame.','', '## Source clips','']
for character,src in [('Brakk','CH-01/CH_01_Brakk.fbx'),('Lyra','CH-02/CH_02_Lyra.fbx')]:
 d=probe[src]; lines += [f'### {character}: {len(d["armatures"][0]["bones"])} bones; {len(d["actions"])} Blender actions; {len([x for x in d["actions"] if x["name"].startswith("Armature|")])} armature clips plus same-count shape-key actions', '', 'Bone names: '+', '.join(d['armatures'][0]['bones']), '', '| Armature clip | Duration (s) | Exported |','|---|---:|---|']
 for a in d['actions']:
  if a['name'].startswith('Armature|'): lines.append('| '+a['name']+' | '+str(a['duration_s'])+' | '+('yes' if a['name'].split('|')[-1] in ['AC-PL2-'+x[0] for x in clipmap.values()] else '')+' |')
 lines += ['', 'Shape-key actions have the same clip names prefixed `Key|Armature|`; durations are recorded individually in `probe.json`.','']
lines += ['## FBX mesh inventory','', '| Source | Mesh vertices | Rig bones | Extra bones |', '|---|---:|---:|---:|']
for path,d in probe.items():
 ch='brakk' if path.startswith('CH-01') else 'lyra'; base=set(manifest['characters'][ch]['bones']); bones=set(d['armatures'][0]['bones']); lines.append('| '+path+' | '+', '.join(str(m['vertices']) for m in d['meshes'])+' | '+str(len(bones))+' | '+str(len(bones-base))+' |')
lines+=['','## Runtime GLBs','', '| GLB | bytes | re-imported vertices | weighted |', '|---|---:|---:|---:|']
for v in validated: lines.append(f"| {v['glb']} | {v['bytes']} | {v['vertices']} | {v['weighted_vertices']} |")
lines+=['','Preview files: `previews/brakk.png`, `previews/lyra.png`, `previews/brakk_other.png`, `previews/lyra_other.png`; field examples: `previews/brakk_field.png`, `previews/lyra_field.png`. Field examples were visually checked in an idle pose, not every combination or animation.','', 'Build scripts: `scripts/probe.py`, `rig_comparison.py`, `export_bodies.py`, `export_accessories.py`, `validate.py`, `preview.py`, `preview_assembled.py`, and `publish_manifest.py`. The existing pack writes to `web/assets/models`; copies were byte-verified there. The cast manifest remains separate from the static asset manifest.','']
(P/'README.md').write_text('\n'.join(lines),encoding='utf8')
print('wrote manifest with',len(manifest['characters']),'characters',len(manifest['accessories']),'accessories',len(manifest['schemes']),'schemes; copied',len(validated),'models')
