// Minimal, dependency-free GLB 2.0 reader for static tower assets.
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
  const accessor = index => {
    const a=json.accessors?.[index];
    if (!a || a.sparse || a.bufferView===undefined) throw new Error('Missing or sparse accessor');
    const v=json.bufferViews?.[a.bufferView], info=types[a.componentType], n=arity[a.type];
    if (!v || v.buffer!==0 || !info || !n || !bin) throw new Error('Unsupported accessor');
    if (a.type.startsWith('MAT') && info[1]<4) throw new Error('Padded matrix accessor unsupported');
    const [ArrayType,bytes]=info, stride=v.byteStride || bytes*n;
    const start=(v.byteOffset||0)+(a.byteOffset||0);
    const end=start+(a.count ? (a.count-1)*stride+bytes*n : 0);
    if (stride<bytes*n || start<(v.byteOffset||0) || end>(v.byteOffset||0)+v.byteLength || end>bin.byteLength) throw new Error('Accessor outside bufferView');
    const data=new ArrayType(a.count*n), view=new DataView(bin);
    const getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
    for(let i=0;i<a.count;i++) for(let j=0;j<n;j++) data[i*n+j]=view[getters[a.componentType]](start+i*stride+j*bytes,true);
    return {data, count:a.count, components:n, componentType:a.componentType, normalized:!!a.normalized, min:a.min, max:a.max};
  };
  const meshes=(json.meshes||[]).map(m=>({name:m.name, primitives:m.primitives.map(p=>({
    mode:p.mode??4, attributes:Object.fromEntries(Object.entries(p.attributes).map(([key,index])=>[key,accessor(index)])),
    indices:p.indices===undefined?null:accessor(p.indices), material:p.material===undefined?null:(json.materials||[])[p.material]
  }))}));
  return {json, meshes, nodes:json.nodes||[], scenes:json.scenes||[], scene:json.scene??0, materials:json.materials||[]};
}
export async function loadGLB(url, options) {
  const response=await fetch(url, options);
  if (!response.ok) throw new Error(`GLB fetch failed: ${response.status} ${url}`);
  return parseGLB(await response.arrayBuffer());
}
