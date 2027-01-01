import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {MODEL_VERTEX_FLOATS, packStaticMesh, parseGLB, TOWER_MODELS} from './assets-loader.mjs';
import {MODEL_INSTANCE_FLOATS, buildCity, buildTower, deskAnchor, LEVEL, M} from './tower-scene.mjs';
import {DESKS_PER_FLOOR, layoutAgents} from './layout.mjs';
import {pickLook,outfit,parseRig,sampleClip} from './avatar-rig.mjs';
import * as tower from './tower.mjs';

const cast=JSON.parse(readFileSync(new URL('../assets-src/cast/manifest.json',import.meta.url),'utf8'));

test('cast streaming loads just the chosen outfit, shares uploads and keeps separate pose cursors',async()=>{
  let manifestReads=0;
  const reads=[],uploads=[];
  const load=tower.createCastLoader({
    readManifest:async()=>{manifestReads++;return cast;},
    readModel:async file=>{reads.push(file);return glb(file.slice(0,-4));},
    upload:(file,mesh)=>{uploads.push(file);return mesh;},
  });
  assert.equal(manifestReads,0);
  const id='worker',look=pickLook(id),meta=cast.characters[look.character];
  const [first,second]=await Promise.all([load(id),load(id)]);
  assert.equal(manifestReads,1);
  assert.deepEqual(reads,[meta.glb,...outfit(look,cast).map(a=>a.glb)]);
  assert.equal(uploads.length,reads.length+2); // body, sclera and iris are separate primitives
  assert.notStrictEqual(first.pose,second.pose);assert.notStrictEqual(first.pose.skinMatrices,second.pose.skinMatrices);
  near(first.scale*meta.height_m,1.68);
  for(const [i,p] of first.parts.entries()) {
    assert.strictEqual(p.mesh,second.parts[i].mesh);
    assert.ok(p.baseRough.every(Number.isFinite)&&p.rimKind.every(Number.isFinite));
  }
  const cancelled=await load('another-agent',()=>false);
  assert.equal(cancelled,null);assert.equal(uploads.length,reads.length+2);
});

test('real seated streams use distinct palette offsets, batch shared geometry, freeze, leave and resume',async()=>{
  const reads=[],messages=[];
  const load=tower.createCastLoader({readManifest:async()=>cast,readModel:async file=>{
    reads.push(file);return glb(file.slice(0,-4));
  },upload:(_,mesh)=>mesh});
  const stage=tower.createCastStage(load,m=>messages.push(m));
  const roster=Array.from({length:100},(_,i)=>({id:`actor-${i}`,status:'working'}));
  const {avatars}=buildTower(layoutAgents(roster));stage.sync(avatars);
  const poses=new Map(),view={vp:[.1,0,0,0,0,.02,0,0,0,0,.1,0,0,0,.5,1],centreY:1,dt:.04,now:100};
  const frame=()=>stage.frame(view,(index,data)=>poses.set(index,data.slice()));
  assert.equal(reads.length,0);assert.equal(frame().count,0);assert.ok(stage.pending);
  let visible;
  for(let i=0;i<100;i++) {
    await stage.pending;visible=frame();assert.equal(visible.count,i+1);
  }
  assert.ok(messages[0].includes('0/100'));assert.equal(messages.at(-1),'');
  assert.equal(new Set(reads).size,reads.length);assert.equal(poses.size,100);
  assert.ok(visible.animated>0&&visible.animated<=24);
  assert.ok(visible.batches.length<=54); // at most 2 bodies x 3 materials, 48 accessories
  const instances=visible.instances;
  assert.equal(visible.batches.reduce((n,b)=>n+b.count,0)*16,instances.length);
  const seats=[...avatars.values()];
  const roots=new Map();
  for(const [character,meta] of Object.entries(cast.characters)) {
    const rig=parseRig(glb(character)),sit=rig.clips[meta.animations.sit.glb_clip];
    roots.set(meta,sampleClip(sit,meta.bones,sit.duration).world.Hips);
  }
  const seen=new Set();
  for(let i=0;i<instances.length;i+=16) {
    const offset=instances[i+6],index=offset/64,a=seats[index];seen.add(offset);
    assert.equal(instances[i+3],a.floor);assert.equal(instances[i+5],a.facing);
    const meta=cast.characters[pickLook(a.id).character];near(instances[i+4]*meta.height_m,1.68);
    // Apply the shader's instance transform to each real SIT root. Check all
    // body and garment rows on both sides of the aisle, not just a seat AABB.
    for(let axis=0;axis<3;axis++) {
      const yaw=axis===1?1:instances[i+5];
      near(instances[i+axis]+roots.get(meta)[12+axis]*instances[i+4]*yaw,a.hips[axis]);
    }
  }
  assert.equal(seen.size,100);assert.ok(instances.every(Number.isFinite));
  poses.clear();assert.equal(frame().instances,null);assert.ok(poses.size<=24);assert.ok(!poses.has(99));
  view.centreY=seats[99].focus[1];view.hover=seats[99].id;
  const hovered=frame();assert.ok(poses.has(99));assert.ok(hovered.instances.some((n,i)=>i%16===7&&n>0));
  stage.sync(new Map());assert.equal(frame().count,0);assert.equal(frame().batches.length,0);
  const files=reads.length;stage.sync(new Map([[seats[0].id,seats[0]]]));frame();await stage.pending;
  assert.equal(frame().count,1);assert.equal(reads.length,files);
  view.vp[12]=20;assert.equal(frame().count,0);
});

const manifest=JSON.parse(readFileSync(new URL('../assets-src/manifest.json',import.meta.url),'utf8'));
const glb=id=>parseGLB(Uint8Array.from(readFileSync(new URL(`./assets/models/${id}.glb`,import.meta.url))).buffer);
const makePack=()=>new Map(TOWER_MODELS.map(id=>[id,packStaticMesh(glb(id))]));
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,`${actual} != ${expected}`);
const instanceRows=data=>Array.from({length:(data?.length??0)/MODEL_INSTANCE_FLOATS},(_,i)=>data.subarray(i*MODEL_INSTANCE_FLOATS,(i+1)*MODEL_INSTANCE_FLOATS));

test('all manifest GLBs retain positions, normals, indices and authored material slots',()=>{
  assert.equal(TOWER_MODELS.length,18);
  assert.deepEqual(TOWER_MODELS,manifest.assets.map(a=>a.id));
  for(const {id,triangles,bounds,slots} of manifest.assets) {
    const source=glb(id),mesh=packStaticMesh(source), raw=source.meshes[0].primitives;
    assert.equal(mesh.indices.length,triangles*3);
    assert.deepEqual(mesh.slots.map(s=>s.name.slice(4)).sort(),slots);
    const [low,high]=bounds;
    [[low[0],low[2],-high[1]],[high[0],high[2],-low[1]]].forEach((v,i)=>v.forEach((x,k)=>near(mesh.bounds[i][k],x)));
    let vertexOffset=0,indexOffset=0;
    for(const [i,p] of raw.entries()) {
      const {POSITION,NORMAL}=p.attributes;
      for(const [j,v] of p.indices.data.entries()) assert.equal(mesh.indices[indexOffset+j],vertexOffset+v);
      const {firstIndex,indexCount}=mesh.slots[i];
      assert.equal(firstIndex,indexOffset);assert.equal(indexCount,p.indices.count);
      const a=mesh.vertices.subarray(vertexOffset*MODEL_VERTEX_FLOATS,(vertexOffset+1)*MODEL_VERTEX_FLOATS);
      assert.deepEqual(a.subarray(0,3),POSITION.data.subarray(0,3));
      assert.deepEqual(a.subarray(3,6),NORMAL.data.subarray(0,3));
      const mat=p.material, pbr=mat.pbrMetallicRoughness, ext=mat.extensions;
      [0,1,2].forEach(k=>near(a[6+k],pbr.baseColorFactor[k]));
      near(a[9],pbr.roughnessFactor);near(a[13],pbr.metallicFactor);
      [0,1,2].forEach(k=>near(a[10+k],(mat.emissiveFactor?.[k]??0)*(ext?.KHR_materials_emissive_strength?.emissiveStrength??1)));
      near(a[14],ext?.KHR_materials_iridescence?.iridescenceFactor??0);
      near(a[18],ext?.KHR_materials_clearcoat?.clearcoatFactor??0);
      vertexOffset+=POSITION.count;indexOffset+=p.indices.count;
    }
  }
  const bad=glb('monitor');bad.nodes[0].translation=[0,1,0];
  assert.throws(()=>packStaticMesh(bad),/transform-baked/);
});

test('every model is placed, with one batch per asset and aligned occupied desks',()=>{
  const roster=[{id:'cron_testing'},{id:'middle_testing',kind:'subagent'},...Array.from({length:4},(_,i)=>({id:`top_${i}`,kind:'main',platform:'cli'}))];
  const layout=layoutAgents(roster), office=buildTower(layout),city=buildCity(makePack());
  const placedIds=[...office.models.keys(),...city.models.keys()].sort();
  assert.deepEqual(placedIds,[...TOWER_MODELS].sort());
  assert.equal(office.coefficients.length,3*18*8);
  for(const [i,floor] of layout.floors.entries()) {
    const at=(id)=>instanceRows(office.models.get(id)).filter(r=>r[3]===i);
    const stations=[...at('desk'),...at('exec-desk')];
    const {tier}=floor, occupied=floor.seats.filter(Boolean).length;
    assert.equal(stations.length,occupied);
    assert.equal(at('chair').length,occupied);
    assert.equal(at('monitor').length,occupied);
    assert.equal(at('keyboard').length,occupied);
    assert.equal(at('wall-panel').length,6);
    assert.equal(at('elevator-core').length,1);
    assert.equal(at('floor-slab').length,tier==='penthouse'?2:1);
    assert.ok(at('floor-slab').some(r=>r[7]===M.floor),'SSR walking surface');
    for(let seat=0;seat<DESKS_PER_FLOOR;seat++) {
      const agent=floor.seats[seat];if(!agent)continue;
      const {x,z,sign}=deskAnchor(seat,tier);
      assert.ok(stations.some(r=>Math.abs(r[0]-x)<1e-5&&Math.abs(r[2]-z)<1e-5));
      const monitor=at('monitor').find(r=>r[11]===seat);
      near(monitor[0],x);near(monitor[2],z-.265*sign);near(monitor[8],sign);
      assert.deepEqual(office.desks.get(agent.id),[x,i*LEVEL+1.19,z+.16*sign]);
    }
    if(tier==='cron') {
      assert.equal(at('server-rack').length,8);assert.equal(at('ceiling-light').length,2);
      assert.equal(at('mug').length,0);
    } else {
      assert.equal(at('server-rack').length,0);assert.equal(at('mug').length,occupied);
      assert.equal(at('office-plant').length,2);assert.equal(at('desk-lamp').length,occupied);
      assert.ok(at('papers').length>0);
    }
    if(tier==='penthouse') {
      assert.equal(at('exec-desk').length,2);assert.equal(at('sofa').length,2);assert.equal(at('planter').length,2);
    }
  }
  assert.ok(instanceRows(office.models.get('ceiling-light')).find(r=>r[3]===0)[15]<instanceRows(office.models.get('ceiling-light')).find(r=>r[3]===1)[15]);
  assert.equal(city.models.size,2);
  assert.equal([...city.models.values()].reduce((n,b)=>n+instanceRows(b).length,0),21);
  assert.ok(city.boxes.length>0,'Procedural far LOD remains');
});
