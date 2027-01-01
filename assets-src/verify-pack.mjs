// Cross-check production GLBs against the measured Blender manifest using the actual web parser.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { parseGLB } from '../web/assets-loader.mjs';

const root=new URL('../',import.meta.url);
const json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const pack=await json('assets-src/manifest.json');
const catalog=await json('assets-src/catalog.json');
const palette=await json('assets-src/materials.json');
const toBuffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const close=(a,b,msg)=>assert(Math.abs(a-b)<0.0001, `${msg}: measured ${a}, expected ${b}`);
const nearVec=(a,b,msg)=>{
  assert.equal(a.length,b.length,msg);
  a.forEach((x,i)=>close(x,b[i],`${msg}[${i}]`));
};
const requiredEmission={monitor:'Screen','desk-lamp':'Diffuser','ceiling-light':'Diffuser','server-rack':'SignalBlue',
  'skyline-block-a':'CityAmber','skyline-block-b':'CityBlue'};
const requiredFilm=new Set(['floor-slab','wall-panel','desk','desk-lamp','elevator-core','server-rack','sofa','exec-desk','planter','mug']);
assert.equal(pack.status,'asset-pack');
assert.deepEqual(pack.assets.map(a=>a.id),Object.keys(catalog),'Missing, reordered or duplicate asset IDs');
const models=new URL('web/assets/models/',root);
assert.deepEqual((await readdir(models)).filter(f=>f.endsWith('.glb')).sort(),pack.assets.map(x=>`${x.id}.glb`).sort());
let sum=0, triangles=0;
const hashes=new Set(), refs=new Set();
for(const e of pack.assets) {
  const m=`${e.id}: `;
  assert.deepEqual(e.glb,`web/assets/models/${e.id}.glb`);
  for(const p of [e.glb,e.reference,e.script,e.geometrySource,...(e.formaSource?[e.formaSource]:[])])
    assert((await stat(new URL(p,root))).size>0,`${m} missing source ${p}`);
  const ref=await readFile(new URL(e.reference,root));
  assert(ref.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),`${m} reference is not a PNG`);
  refs.add(createHash('sha256').update(ref).digest('hex'));
  const raw=await readFile(new URL(e.glb,root));
  const hash=createHash('sha256').update(raw).digest('hex');
  assert(!hashes.has(hash),`${m} duplicate model contents`);
  hashes.add(hash);
  sum+=raw.byteLength;
  assert.equal(raw.byteLength,e.bytes,`${m} byte count`);
  const g=parseGLB(toBuffer(raw));
  assert.deepEqual(g.scenes[g.scene].nodes,[0],`${m} invalid root`);
  assert.equal(g.nodes.length,1,`${m} expected one node`);
  assert.equal(g.nodes[0].mesh,0,`${m} expected root to be mesh 0`);
  assert.match(g.nodes[0].name,/^SM_/);
  assert(!g.nodes[0].children?.length && !g.json.animations?.length && !g.json.skins?.length,`${m} not a static asset`);
  for(const [k,def] of Object.entries({translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],matrix:[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]}))
    nearVec(g.nodes[0][k]||def,def,`${m} root ${k}`);
  assert.equal(g.meshes.length,1);
  assert(!g.json.extensionsRequired?.length,`${m} renderer cannot require non-core extensions`);
  const mm=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]];
  const materialNames=new Set(), emissive=new Set();
  let count=0, film=0;
  for(const p of g.meshes[0].primitives) {
    const {POSITION,NORMAL}=p.attributes;
    assert.equal(p.mode,4,`${m} not indexed triangles`);
    assert(POSITION?.components===3 && POSITION.count>0 && POSITION.componentType===5126 &&
           NORMAL?.components===3 && NORMAL.count===POSITION.count && NORMAL.componentType===5126,`${m} positions/normals`);
    const {data:pts}=POSITION;
    for(let i=0;i<pts.length;i+=3) {
      assert(Math.abs(Math.hypot(...NORMAL.data.subarray(i,i+3))-1)<.005,`${m} non-unit normal`);
      const v=[pts[i],-pts[i+2],pts[i+1]]; // glTF (X,Y,Z) to Blender (X,-Z,Y).
      for(let j=0;j<3;j++) {
        assert(Number.isFinite(v[j]),`${m} non-finite position`);
        mm[0][j]=Math.min(mm[0][j],v[j]); mm[1][j]=Math.max(mm[1][j],v[j]);
      }
    }
    assert(p.indices && p.indices.components===1 && [5121,5123,5125].includes(p.indices.componentType) && p.indices.count%3===0,`${m} invalid indices`);
    for(const i of p.indices.data) assert(i<POSITION.count,`${m} out-of-bounds index`);
    count+=p.indices.count/3;
    const mat=p.material;
    assert(mat?.name.startsWith('MAT_'),`${m} missing material`);
    const slot=mat.name.slice(4), expected=palette[slot], props=mat.pbrMetallicRoughness;
    materialNames.add(slot);
    assert(expected && props,`${m} missing authored PBR material ${slot}`);
    nearVec(props.baseColorFactor||[1,1,1,1],[...expected.color,1],`${m} ${slot} base color`);
    close(props.metallicFactor??1,expected.metallic,`${m} ${slot} metallic`);
    close(props.roughnessFactor??1,expected.roughness,`${m} ${slot} roughness`);
    const strength=mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1;
    const factor=(mat.emissiveFactor||[0,0,0]).map(x=>x*strength);
    nearVec(factor,(expected.emissive||[0,0,0]).map(x=>x*(expected.strength||0)),`${m} ${slot} emissive`);
    if (factor.some(x=>x>0)) emissive.add(slot);
    const coating=mat.extensions?.KHR_materials_iridescence;
    if (expected.film) {
      assert(coating?.iridescenceFactor>0 && g.json.extensionsUsed.includes('KHR_materials_iridescence'),`${m} no thin-film extension on ${slot}`);
      close(coating.iridescenceThicknessMaximum??400,expected.film[1],`${m} ${slot} coating thickness`);
      film++;
    }
  }
  if(requiredEmission[e.id]) assert(emissive.has(requiredEmission[e.id]),`${m} no working emissive material`);
  if(requiredFilm.has(e.id)) assert(film>0,`${m} no iridescent trim`);
  assert.deepEqual([...materialNames].sort(),e.slots,`${m} material slots`);
  assert.equal(count,e.triangles,`${m} triangle count`);
  assert(count>48 && count<=catalog[e.id].budget,`${m} triangle budget`);
  nearVec(mm[0],e.bounds[0],`${m} bounds minimum`);
  nearVec(mm[1],e.bounds[1],`${m} bounds maximum`);
  triangles+=count;
  if(e.id==='monitor') assert.throws(()=>parseGLB(toBuffer(raw.subarray(0,-8))),/Invalid GLB 2 header/,'Truncated negative control');
  console.log(`JS PASS ${e.id}: ${count} tris, ${materialNames.size} PBR slots, ${emissive.size} emissive, ${film} thin-film`);
}
assert.equal(refs.size,pack.assets.length,'Source references must not be byte-duplicates');
let allAssetBytes=0;
for(const entry of await readdir(new URL('web/assets/',root),{recursive:true,withFileTypes:true})) {
  if(entry.isFile()) allAssetBytes+=(await stat(`${entry.parentPath}/${entry.name}`)).size;
}
assert(allAssetBytes>=sum && allAssetBytes<60_000_000,'Runtime asset byte budget exceeded');
console.log(`PACK PASS ${hashes.size} models; ${triangles} triangles; ${sum} model bytes; ${allAssetBytes} runtime asset bytes`);
