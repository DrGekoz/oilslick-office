import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseGLB,packStaticMesh} from './assets-loader.mjs';
import * as cast from './avatar-rig.mjs';

const manifest=JSON.parse(readFileSync(new URL('../assets-src/cast/manifest.json',import.meta.url),'utf8'));
const read=filename=>parseGLB(Uint8Array.from(readFileSync(new URL(`./assets/models/${filename}`,import.meta.url))).buffer);
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const bodies={};
const body=name=>bodies[name]??=cast.parseRig(read(manifest.characters[name].glb));

for(const [name,meta] of Object.entries(manifest.characters)) {
  test(`${name}: runtime GLB joint palette, primitives and animation times match cast manifest`,()=>{
    const glb=read(meta.glb);
    assert.throws(()=>packStaticMesh(glb),/transform-baked/);
    const rig=body(name);
    assert.equal(rig.skin.joints.length,52);
    assert.deepEqual([...rig.boneNames].sort(),[...meta.bones].sort());
    assert.equal(rig.skin.inverseBindMatrices.length,16*meta.bones.length);
    assert.deepEqual(rig.boneNames,glb.json.skins[0].joints.map(j=>glb.nodes[j].name));
    assert.deepEqual(Object.keys(rig.clips).sort(),Object.values(meta.animations).map(a=>a.glb_clip).sort());
    for(const {glb_clip,start_s,duration_s} of Object.values(meta.animations)) {
      const clip=rig.clips[glb_clip];near(clip.start,start_s);near(clip.duration,duration_s);
      assert.ok(clip.channels.length>=meta.bones.length);
    }
    assert.equal(rig.primitives.length,3);
    for(const {attributes:a,material,indices} of rig.primitives) {
      for(const semantic of ['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0'])assert.equal(a[semantic].count,a.POSITION.count);
      assert.ok(indices.count>0);assert.ok(material.name.startsWith('MAT_'));
    }
  });

  test(`${name}: real joint matrices move weighted body vertices at metre scale`,t=>{
    const rig=body(name),clip=rig.clips[meta.animations.idle.glb_clip];
    const first=cast.sampleClip(clip,meta.bones,0),mid=cast.sampleClip(clip,meta.bones,clip.duration/2);
    assert.equal(mid.skinMatrices.length,rig.skin.joints.length*16);
    assert.equal(Object.keys(mid.local).length,meta.bones.length);
    for(const a of Object.values(rig.clips))for(const time of [0,a.duration/2,a.duration]) {
      const pose=cast.sampleClip(a,rig.boneNames,time);
      assert.ok(pose.skinMatrices.every(Number.isFinite));
      for(const name of rig.boneNames)near(Math.hypot(...pose.local[name].rotation),1);
    }
    const start=posed(rig.primitives[0],first.skinMatrices),end=posed(rig.primitives[0],mid.skinMatrices);
    const height=end.max[1]-end.min[1];
    assert.ok(height>1.5&&height<2.2);near(height,meta.height_m,.025);
    let moved=0;
    for(let i=0;i<end.vertices.length;i+=3)if(Math.hypot(...[0,1,2].map(j=>end.vertices[i+j]-start.vertices[i+j]))>.001)moved++;
    assert.ok(moved>end.vertices.length/12);
    t.diagnostic(`${name}: ${rig.boneNames.length} joints, ${Object.keys(rig.clips).length} clips, mid-idle bounds ${JSON.stringify([end.min,end.max].map(v=>v.map(n=>+n.toFixed(4))))}, height ${height.toFixed(4)} m, ${moved} vertices moved >1 mm`);
  });
}

// Independent CPU oracle for the four-weight WGSL vertex path.
function posed({attributes:a},matrices) {
  const p=a.POSITION.data,w=a.WEIGHTS_0.data,j=a.JOINTS_0.data;
  const vertices=new Float32Array(p.length),min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
  for(let i=0;i<p.length/3;i++)for(let axis=0;axis<3;axis++) {
    let v=0;
    for(let k=4*i;k<4*i+4;k++) {
      const m=16*j[k]+axis;
      v+=w[k]*(matrices[m]*p[3*i]+matrices[m+4]*p[3*i+1]+matrices[m+8]*p[3*i+2]+matrices[m+12]);
    }
    vertices[3*i+axis]=v;min[axis]=Math.min(min[axis],v);max[axis]=Math.max(max[axis],v);
  }
  return {vertices,min,max};
}

test('STEP holds until the key, linear rotations take the short arc, cubic tangents scale with seconds',()=>{
  const at=(interpolation,values,t,components=1)=>cast.sampleTrack({interpolation,times:[1,3],values,components},t);
  assert.equal(at('STEP',[3,7],2.99)[0],3);assert.equal(at('STEP',[3,7],3)[0],7);
  near(at('LINEAR',[3,7],1.5)[0],4);
  near(at('LINEAR',[0,0,0,1,0,0,0,-1],2,4)[3],1);
  near(at('CUBICSPLINE',[0,2,4, 0,6,0],2)[0],5);
  near(at('CUBICSPLINE',[0,2,4, 0,6,0],0)[0],2);
  near(at('CUBICSPLINE',[0,2,4, 0,6,0],4)[0],6);
  const zero=[0,0,0,0];
  near(Math.hypot(...at('CUBICSPLINE',[...zero,0,1,0,0,...zero,...zero,0,0,0,1,...zero],2,4)),1);
});

test('200 stable agent ids cover the full scheme set and compatible hair, beards and outfits',()=>{
  const seen=new Set(),characters=new Set(),garments=new Set();
  for(let i=0;i<200;i++) {
    const id=`agent-${i}`,look=cast.pickLook(id);
    assert.deepEqual(look,cast.pickLook(id,manifest));
    const scheme=manifest.schemes.find(s=>s.id===look.schemeId);
    assert.ok(scheme);assert.deepEqual(look.colours,scheme.colours);
    seen.add(look.schemeId);characters.add(look.character);garments.add(look.wardrobe);
    const parts=cast.outfit(look,manifest);
    assert.ok(parts.every(p=>p.for===look.character&&manifest.accessories.includes(p)));
    assert.equal(parts.find(p=>p.slot==='hair').id,look.hair);
    assert.equal(parts.find(p=>p.slot==='facial_hair')?.id??null,look.facialHair);
    assert.equal(!!look.facialHair,look.character==='brakk');
    for(const slot of ['footwear','top','lower'])assert.equal(parts.find(p=>p.slot===slot).id,`${look.character}_${look.wardrobe}_${slot}`);
  }
  assert.equal(seen.size,20);assert.deepEqual([...characters].sort(),['brakk','lyra']);
  assert.deepEqual([...garments].sort(),['field','noble','tavern']);
});

test('terminal statuses hide even with stale tools; activity changes override working pose',()=>{
  for(const [status,clip] of Object.entries({working:'sit',thinking:'idle',idle:'bar_idle',waiting:'patron_happy',needs_you:'patron_happy',done:null,gone:null})) {
    assert.equal(cast.statusClip({status}),clip);
  }
  for(const activity of ['tool','tool_use'])assert.equal(cast.statusClip({status:'working',activity}),'stir');
  assert.equal(cast.statusClip({status:'working',lastTool:'terminal'}),'stir');
  assert.equal(cast.statusClip({status:'gone',lastTool:'terminal'}),null);
});

for(const [name,meta] of Object.entries(manifest.characters))test(`${name}: pose cursor reuses palette, holds seated legs and respects loop flags`,()=>{
  const rig=body(name),cursor=cast.createSeatedPose(rig,meta),sit=rig.clips[meta.animations.sit.glb_clip];
  const seated=cast.sampleClip(sit,meta.bones,sit.duration),palette=cursor.advance('sit',0),snapshot=palette.slice();
  assert.strictEqual(cursor.advance('sit',.16),palette);assert.notDeepEqual(palette,snapshot);
  for(const clip of ['idle','stir','patron_happy','bar_idle']) {
    cursor.advance(clip,.2);assert.ok(palette.every(Number.isFinite));
    for(const fixed of ['Hips','Foot.L','Shin.R'])assert.deepEqual(cursor.world[fixed],seated.world[fixed]);
  }
  cursor.advance('bar_idle',4);near(cursor.time,meta.animations.bar_idle.loop?.2:4);
  cursor.advance('idle',meta.animations.idle.duration_s+.5);near(cursor.time,.5);
});

test('all 48 accessories use the matching body palette; GPU streams preserve indices and normalized weights',()=>{
  assert.equal(manifest.accessories.length,48);
  for(const asset of manifest.accessories) {
    const rig=cast.parseRig(read(asset.glb)),base=body(asset.for);
    const packed=cast.packSkin(rig,base);
    assert.equal(packed.length,rig.primitives.length);
    for(const [i,{vertices,indices,material}] of packed.entries()) {
      const {attributes:a,indices:src}=rig.primitives[i];
      assert.equal(vertices.byteLength,a.POSITION.count*48);assert.equal(material.name,rig.primitives[i].material.name);
      assert.deepEqual(indices,Uint32Array.from(src.data));
      const joints=new Uint16Array(vertices.buffer);
      for(let j=0;j<a.POSITION.count;j++) {
        let sum=0;
        for(let k=0;k<4;k++) {
          const index=joints[j*24+12+k];
          assert.equal(base.boneNames[index],rig.boneNames[a.JOINTS_0.data[j*4+k]]);
          sum+=vertices[j*12+8+k];
        }
        near(sum,1);
      }
    }
  }
  const incompatible=cast.parseRig(read(manifest.accessories[0].glb));
  incompatible.skin.inverseBindMatrices[0]+=1;
  assert.throws(()=>cast.packSkin(incompatible,body('brakk')),/bind/i);
});
