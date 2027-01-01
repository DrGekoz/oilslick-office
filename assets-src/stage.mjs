// Run strict Forma and write one batched staging GLB per requested asset for Blender.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseGLB } from '../web/assets-loader.mjs';
import { architecture } from './architecture.mjs';
import { furniture } from './furniture.mjs';
import { dressing } from './dressing.mjs';

const recipes={...architecture,...furniture,...dressing};
const catalog=JSON.parse(await readFile(new URL('./catalog.json',import.meta.url),'utf8'));
const palette=JSON.parse(await readFile(new URL('./materials.json',import.meta.url),'utf8'));
const [dir,...ids]=process.argv.slice(2);
assert(dir,'Usage: node stage.mjs <staging-directory> [asset-id ...]');
const formaHome=process.env.FORMA_HOME || 'F:/BlenderStack/tools/forma';
const {loadForma}=await import(pathToFileURL(path.join(formaHome,'lib','index.mjs')));
const engine=await loadForma();
await mkdir(dir,{recursive:true});
assert.deepEqual(Object.keys(recipes).sort(),Object.keys(catalog).sort(),'Missing asset recipe or catalog entry');

function smoothNormals(pos, normal) {
  const near=new Map();
  const key=i=>[0,1,2].map(j=>Math.round(pos[i+j]*1e7)).join(',');
  for(let i=0;i<pos.length;i+=3) {
    const k=key(i), list=near.get(k) || [];
    list.push(i);
    near.set(k,list);
  }
  let out=new Float32Array(normal.length);
  for(const group of near.values()) for(let i of group) {
    let ax=0, ay=0, az=0;
    for(let j of group) {
      if(normal[i]*normal[j]+normal[i+1]*normal[j+1]+normal[i+2]*normal[j+2]<.63) continue;
      ax+=normal[j]; ay+=normal[j+1]; az+=normal[j+2];
    }
    const len=Math.hypot(ax,ay,az);
    out.set(len ? [ax/len,ay/len,az/len] : normal.slice(i,i+3),i);
  }
  return out;
}

function pack(name,slots) {
  const gltf={asset:{version:'2.0',generator:'OilSlick Forma stage'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name,mesh:0}],meshes:[{name,primitives:[]}],materials:[],buffers:[],bufferViews:[],accessors:[]};
  const data=[];
  let bytes=0;
  function addBuffer(typed,type,componentType,range) {
    const body=Buffer.from(typed.buffer,typed.byteOffset,typed.byteLength), padded=(body.length+3)&~3;
    const view=gltf.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:body.length})-1;
    data.push(body,Buffer.alloc(padded-body.length)); bytes+=padded;
    return gltf.accessors.push({bufferView:view,componentType,count:typed.length/(type==='SCALAR'?1:type==='VEC2'?2:3),type,...range})-1;
  }
  for(const [slot,g] of slots) {
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<g.pos.length;i++) {
      min[i%3]=Math.min(min[i%3],g.pos[i]); max[i%3]=Math.max(max[i%3],g.pos[i]);
    }
    const material=gltf.materials.push({name:`MAT_${slot}`,pbrMetallicRoughness:{baseColorFactor:[...palette[slot].color,1]}})-1;
    const attrs={POSITION:addBuffer(Float32Array.from(g.pos),'VEC3',5126,{min,max}),NORMAL:addBuffer(Float32Array.from(g.norm),'VEC3',5126)};
    if(g.hasUV) attrs.TEXCOORD_0=addBuffer(Float32Array.from(g.uv),'VEC2',5126);
    gltf.meshes[0].primitives.push({attributes:attrs,indices:addBuffer(Uint32Array.from(g.idx),'SCALAR',5125),material});
  }
  gltf.buffers.push({byteLength:bytes});
  const json=Buffer.from(JSON.stringify(gltf)), jsonPadding=Buffer.alloc((4-json.length%4)%4,0x20);
  const header=Buffer.alloc(20), binHeader=Buffer.alloc(8);
  header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(28+bytes+json.length+jsonPadding.length,8);
  header.writeUInt32LE(json.length+jsonPadding.length,12); header.write('JSON',16);
  binHeader.writeUInt32LE(bytes,0); binHeader.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,json,jsonPadding,binHeader,...data]);
}

let failed=0;
for(const aid of ids.length ? ids : Object.keys(catalog)) {
  try {
    const {parts}=recipes[aid]();
    assert(parts.length>1,`Empty or placeholder: ${aid}`);
    const slots=new Map(), bounds=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]];
    let triangles=0;
    for(const [i,{slot,shape,smooth}] of parts.entries()) {
      assert(Object.hasOwn(palette,slot),`Unknown ${aid}/${slot}`);
      const s=engine.createSession();
      try {
        const out=s.eval(`p = ${shape}`,{strict:true}), inv=out.parts?.p;
        assert(out.ok && inv?.watertight && inv.consistent_winding && inv.components===1 &&
               !inv.non_manifold_edges && !inv.boundary_edges && !inv.degenerate_faces && inv.signed_volume>1e-13,
               `${aid}[${i}] ${slot}\n${shape}\n${out.text}`);
        for(let k=0;k<3;k++) {
          bounds[0][k]=Math.min(bounds[0][k],inv.bbox_min[k]);
          bounds[1][k]=Math.max(bounds[1][k],inv.bbox_max[k]);
        }
        const glb=parseGLB(s.exportBytes('glb',{part:'p'}).buffer);
        assert(glb.nodes.length===1 && glb.nodes[0].mesh===0 &&
          !['matrix','translation','rotation','scale'].some(k=>k in glb.nodes[0]),'Unexpected Forma staging transform');
        assert(glb.meshes.length===1,'Unexpected Forma mesh count');
        const g=slots.get(slot)||{pos:[],norm:[],uv:[],hasUV:true,idx:[]};
        slots.set(slot,g);
        for(const p of glb.meshes[0].primitives) {
          const {POSITION,NORMAL,TEXCOORD_0}=p.attributes;
          assert(POSITION?.components===3 && NORMAL?.components===3 && NORMAL.count===POSITION.count && p.mode===4);
          const offset=g.pos.length/3;
          for(const x of POSITION.data) g.pos.push(x);
          for(const x of smooth?smoothNormals(POSITION.data,NORMAL.data):NORMAL.data) g.norm.push(x);
          if(TEXCOORD_0?.count===POSITION.count) for(const x of TEXCOORD_0.data) g.uv.push(x);
          else g.hasUV=false;
          const indices=p.indices?.data||Array.from({length:POSITION.count},(_,i)=>i);
          assert.equal(indices.length%3,0);
          triangles+=indices.length/3;
          for(const index of indices) g.idx.push(offset+index);
        }
      } finally {
        s.free();
      }
    }
    assert(triangles>48 && triangles<=catalog[aid].budget,`${aid} triangles ${triangles}, budget ${catalog[aid].budget}`);
    const name=`SM_${aid.split('-').map(s=>s[0].toUpperCase()+s.slice(1)).join('')}`;
    await writeFile(path.join(dir,`${aid}.glb`),pack(name,slots));
    await writeFile(path.join(dir,`${aid}.json`),JSON.stringify({id:aid,parts:parts.length,triangles,bounds,slots:[...slots.keys()]}));
    console.log(`FORMA PASS ${aid} ${parts.length} solids ${triangles} tris / ${catalog[aid].budget} ${JSON.stringify(bounds)}`);
  } catch(error) {
    console.error(`FORMA FAIL ${aid}: ${error.message}`);
    failed++;
  }
}
process.exitCode=failed ? 1 : 0;
