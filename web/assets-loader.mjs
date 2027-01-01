// Dependency-free GLB 2.0 reader. Static packing stays deliberately strict;
// avatar-rig consumes the same accessor reader for skin and animation data.
// Coordinates/nodes remain glTF Y-up; apply each node's matrix or TRS and its
// ancestors in the renderer. Primitive attributes retain their original data
// type, normalization flag and component count. Materials remain glTF objects.
const types = {5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]};
const arity = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};

export function parseGLB(buffer) {
  if (!(buffer instanceof ArrayBuffer)) throw new TypeError('GLB must be an ArrayBuffer');
  const d = new DataView(buffer);
  if (buffer.byteLength < 20 || d.getUint32(0,true)!==0x46546c67 || d.getUint32(4,true)!==2 || d.getUint32(8,true)!==buffer.byteLength) throw new Error('Invalid GLB 2 header');
  let off=12, json=null, bin=null;
  while (off < buffer.byteLength) {
    if (off+8>buffer.byteLength) throw new Error('Truncated chunk header');
    const length=d.getUint32(off,true), kind=d.getUint32(off+4,true); off+=8;
    if (off+length>buffer.byteLength || length%4) throw new Error('Invalid GLB chunk');
    if (kind===0x4e4f534a) {
      if (json) throw new Error('Duplicate JSON chunk');
      json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,off,length)));
    } else if (kind===0x004e4942) {
      if (bin) throw new Error('Duplicate BIN chunk');
      bin=buffer.slice(off,off+length);
    }
    off+=length;
  }
  if (!json || json.asset?.version!=='2.0') throw new Error('Missing glTF 2.0 JSON');
  if ((json.buffers?.length||0)>1 || json.buffers?.[0]?.uri) throw new Error('External buffers unsupported');
  if (json.buffers?.[0] && (!bin || json.buffers[0].byteLength>bin.byteLength)) throw new Error('Missing or truncated BIN chunk');
  const cache=new Map();
  const accessor = index => {
    if(cache.has(index))return cache.get(index);
    const a=json.accessors?.[index];
    if (!a || a.sparse || a.bufferView===undefined) throw new Error('Missing or sparse accessor');
    const v=json.bufferViews?.[a.bufferView], info=types[a.componentType], n=arity[a.type];
    if (!v || v.buffer!==0 || !info || !n || !bin) throw new Error('Unsupported accessor');
    if (a.type.startsWith('MAT') && info[1]<4) throw new Error('Padded matrix accessor unsupported');
    const [ArrayType,bytes]=info, stride=v.byteStride || bytes*n;
    const start=(v.byteOffset||0)+(a.byteOffset||0);
    const end=start+(a.count ? (a.count-1)*stride+bytes*n : 0);
    if (stride<bytes*n || start<(v.byteOffset||0) || end>(v.byteOffset||0)+v.byteLength || end>bin.byteLength) throw new Error('Accessor outside bufferView');
    // Copy packed channels once; the retained rig needn't pin embedded images.
    let data;
    if(stride===bytes*n && start%bytes===0) data=new ArrayType(bin,start,a.count*n).slice();
    else {
      data=new ArrayType(a.count*n);
      const view=new DataView(bin),getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
      for(let i=0;i<a.count;i++) for(let j=0;j<n;j++) data[i*n+j]=view[getters[a.componentType]](start+i*stride+j*bytes,true);
    }
    const result={data, count:a.count, components:n, componentType:a.componentType, normalized:!!a.normalized, min:a.min, max:a.max};
    cache.set(index,result);return result;
  };
  const meshes=(json.meshes||[]).map(m=>({name:m.name, primitives:m.primitives.map(p=>({
    mode:p.mode??4, attributes:Object.fromEntries(Object.entries(p.attributes).map(([key,index])=>[key,accessor(index)])),
    indices:p.indices===undefined?null:accessor(p.indices), material:p.material===undefined?null:(json.materials||[])[p.material]
  }))}));
  return {json, accessor, meshes, nodes:json.nodes||[], scenes:json.scenes||[], scene:json.scene??0, materials:json.materials||[]};
}
export async function loadGLB(url, options) {
  const response=await fetch(url, options);
  if (!response.ok) throw new Error(`GLB fetch failed: ${response.status} ${url}`);
  return parseGLB(await response.arrayBuffer());
}

export const TOWER_MODELS = Object.freeze([
  'floor-slab','wall-panel','desk','chair','monitor','keyboard','desk-lamp','elevator-core','server-rack',
  'sofa','exec-desk','planter','office-plant','ceiling-light','skyline-block-a','skyline-block-b','mug','papers',
]);
// Bake the static pack's material slots into the vertices (no per-slot draw or bind).
// Each primitive owns its vertices, so flat-interpolated material values won't cross slots.
export const MODEL_VERTEX_FLOATS = 19;
export function packStaticMesh(glb) {
  const root=glb.scenes[glb.scene]?.nodes, node=glb.nodes[root?.[0]];
  // The pack exporter bakes transforms and emits one identity root; reject a future GLB
  // with a different contract instead of silently drawing it at the wrong orientation.
  const identity={translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]};
  if(root?.length!==1 || !node || node.children?.length || node.skin!==undefined ||
    Object.entries(identity).some(([key,v])=>node[key]?.some((n,i)=>Math.abs(n-v[i])>1e-6))) {
    throw new Error('Expected a static, transform-baked tower GLB');
  }
  const primitives=glb.meshes[node.mesh]?.primitives;
  if(!primitives?.length) throw new Error('No drawable tower GLB primitives');
  let vertexCount=0,indexCount=0;
  for(const p of primitives) {
    const {POSITION,NORMAL}=p.attributes;
    if(p.mode!==4 || POSITION?.componentType!==5126 || NORMAL?.componentType!==5126 ||
      POSITION.components!==3 || NORMAL.components!==3 || !POSITION.count || POSITION.count!==NORMAL.count ||
      !p.indices?.count || p.indices.components!==1 || ![5121,5123,5125].includes(p.indices.componentType) || p.indices.count%3) {
      throw new Error('Expected indexed triangles with float32 positions and normals');
    }
    vertexCount+=POSITION.count;indexCount+=p.indices.count;
  }
  const vertices=new Float32Array(vertexCount*MODEL_VERTEX_FLOATS),indices=new Uint32Array(indexCount);
  const bounds=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]],slots=[];
  let vertex=0,index=0;
  for(const {attributes,indices:source,material} of primitives) {
    const {POSITION,NORMAL}=attributes, pbr=material?.pbrMetallicRoughness, ext=material?.extensions;
    const base=pbr?.baseColorFactor??[1,1,1,1];
    const emissive=(material?.emissiveFactor??[0,0,0]).map(v=>v*(ext?.KHR_materials_emissive_strength?.emissiveStrength??1));
    const film=ext?.KHR_materials_iridescence, coat=ext?.KHR_materials_clearcoat?.clearcoatFactor??0;
    const surface=[...base.slice(0,3),pbr?.roughnessFactor??1,...emissive,pbr?.metallicFactor??1,
      film?.iridescenceFactor??0,film?.iridescenceThicknessMinimum??100,film?.iridescenceThicknessMaximum??400,film?.iridescenceIor??1.3,coat];
    slots.push({name:material?.name??'',firstIndex:index,indexCount:source.count});
    for(const j of source.data) {
      if(j>=POSITION.count) throw new Error('Triangle index outside its GLB primitive');
      indices[index++]=vertex+j;
    }
    for(let j=0;j<POSITION.count;j++,vertex++) {
      const pos=POSITION.data.subarray(j*3,j*3+3), norm=NORMAL.data.subarray(j*3,j*3+3), offset=vertex*MODEL_VERTEX_FLOATS;
      vertices.set(pos,offset);vertices.set(norm,offset+3);vertices.set(surface,offset+6);
      for(let axis=0;axis<3;axis++) {
        bounds[0][axis]=Math.min(bounds[0][axis],pos[axis]);bounds[1][axis]=Math.max(bounds[1][axis],pos[axis]);
      }
    }
  }
  return {vertices,indices,bounds,slots};
}

export async function loadTowerPack() {
  return new Map(await Promise.all(TOWER_MODELS.map(async id=>{
    try {
      return [id,packStaticMesh(await loadGLB(new URL(`./assets/models/${id}.glb`,import.meta.url)))];
    } catch(error) {
      throw new Error(`Tower asset ${id}: ${error.message}`,{cause:error});
    }
  })));
}
