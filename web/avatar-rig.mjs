// Pure glTF animation and cast selection. No DOM, GPU or network dependencies.
import {parseGLB} from './assets-loader.mjs';

const IDENTITY=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const TRS={translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]};

function hierarchy(nodes,skin) {
  // The export lists descendants before their parents. Include non-joint nodes
  // (notably the animated Armature) when evaluating the world transforms.
  const parent=new Int32Array(nodes.length).fill(-1),order=[];
  nodes.forEach((node,i)=>{
    for(const child of node.children??[]) {
      if(!nodes[child]||parent[child]!==-1)throw new Error('Invalid glTF node hierarchy');
      parent[child]=i;
    }
  });
  const visit=i=>{order.push(i);for(const child of nodes[i].children??[])visit(child);};
  parent.forEach((p,i)=>{if(p===-1)visit(i);});
  if(order.length!==nodes.length)throw new Error('Cycle in glTF node hierarchy');
  const boneNames=skin.joints.map(j=>nodes[j]?.name??`joint_${j}`);
  if(new Set(boneNames).size!==boneNames.length)throw new Error('Duplicate joint names');
  return {nodes,skin,parent,order,boneNames};
}

function animation(a,skeleton,accessor) {
  let start=Infinity,end=-Infinity;
  const samplers=a.samplers.map(s=>{
    const input=accessor(s.input),output=accessor(s.output),interpolation=s.interpolation??'LINEAR';
    if(!['LINEAR','STEP','CUBICSPLINE'].includes(interpolation)||input.components!==1||!input.count||
        output.count!==input.count*(interpolation==='CUBICSPLINE'?3:1))throw new Error(`Bad sampler in ${a.name}`);
    const times=input.data;
    start=Math.min(start,times[0]);end=Math.max(end,times[times.length-1]);
    return {times,values:output.data,components:output.components,interpolation};
  });
  const channels=[];
  for(const {sampler,target:{node,path}} of a.channels) {
    if(path==='weights')continue; // no shape keys in the cast
    if(!skeleton.nodes[node]||!Object.hasOwn(TRS,path)||samplers[sampler]?.components!==TRS[path].length) {
      throw new Error(`Invalid ${path} channel in ${a.name}`);
    }
    channels.push({node,path,sampler:samplers[sampler]});
  }
  return {name:a.name,start,duration:end-start,channels,samplers,skeleton};
}

// Cast GLBs contain one rig shared by all their meshes. Keep skin.joints order,
// never the FBX/manifest bone list order: JOINTS_0 indexes the GLB palette.
export function parseRig(source) {
  const glb=source?.json?source:parseGLB(ArrayBuffer.isView(source)
    ?source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength):source);
  const {json,nodes,accessor,meshes}=glb;
  const skins=(json.skins??[]).map(s=>{
    if(!s.joints.length||s.joints.some(j=>!nodes[j]))throw new Error('Invalid skin joints');
    const bind=s.inverseBindMatrices===undefined?null:accessor(s.inverseBindMatrices);
    if(bind&&(bind.components!==16||bind.count!==s.joints.length))throw new Error('Invalid inverse bind palette');
    const inverseBindMatrices=bind?.data??Float32Array.from(s.joints.flatMap(()=>IDENTITY));
    return {...s,inverseBindMatrices};
  });
  const primitives=[];
  let skin;
  for(const node of nodes)if(node.mesh!==undefined&&node.skin!==undefined) {
    if(!skins[node.skin]||(skin&&skins[node.skin]!==skin))throw new Error('Expected one shared cast skin');
    skin=skins[node.skin];
    for(const primitive of meshes[node.mesh].primitives) {
      const {mode,attributes:a,indices}=primitive;
      if(mode!==4||!indices?.count||indices.count%3||indices.components!==1||!a.POSITION?.count||
         ['POSITION','NORMAL','JOINTS_0','WEIGHTS_0'].some((key,i)=>a[key]?.components!==(i<2?3:4)||a[key].count!==a.POSITION.count)) {
        throw new Error('Expected indexed, four-influence cast triangles');
      }
      primitives.push(primitive);
    }
  }
  if(!primitives.length)throw new Error('No skinned primitives');
  const skeleton=hierarchy(nodes,skin);
  const clips=Object.fromEntries((json.animations??[]).map(a=>[a.name,animation(a,skeleton,accessor)]));
  return {...skeleton,skins,primitives,clips};
}

// glTF sampler time is absolute, but clip cursors start at zero. VEC4 TRS
// tracks are unit quaternions; only LINEAR uses shortest-arc slerp.
export function sampleTrack({times,values:v,components:n,interpolation:mode},time,out=new Float32Array(n)) {
  let lo=0,hi=times.length-1;
  if(time>=times[hi])lo=hi;
  else if(time<=times[0])hi=0;
  else while(hi-lo>1) {
    const m=(lo+hi)>>>1;
    if(time<times[m])hi=m;else lo=m;
  }
  const cubic=mode==='CUBICSPLINE',a=cubic?(3*lo+1)*n:lo*n,b=cubic?(3*hi+1)*n:hi*n;
  const span=times[hi]-times[lo],u=span?(time-times[lo])/span:0;
  if(!span||mode==='STEP') {
    for(let i=0;i<n;i++)out[i]=v[a+i];
  } else if(cubic) {
    // Each cubic key stores in-tangent, value, out-tangent (per second).
    const u2=u*u,u3=u2*u;
    for(let i=0;i<n;i++)out[i]=(2*u3-3*u2+1)*v[a+i]+(u3-2*u2+u)*span*v[a+n+i]
      +(-2*u3+3*u2)*v[b+i]+(u3-u2)*span*v[b-n+i];
  } else {
    let x=1-u,y=u;
    if(n===4) {
      const dot=v[a]*v[b]+v[a+1]*v[b+1]+v[a+2]*v[b+2]+v[a+3]*v[b+3];
      if(Math.abs(dot)<.9995) {
        const theta=Math.acos(Math.abs(dot)),s=Math.sin(theta);
        x=Math.sin(x*theta)/s;y=Math.sin(y*theta)/s;
      }
      if(dot<0)y=-y;
    }
    for(let i=0;i<n;i++)out[i]=x*v[a+i]+y*v[b+i];
  }
  if(n===4) {
    const length=Math.hypot(out[0],out[1],out[2],out[3]);
    if(!length)out[3]=1;
    else for(let j=0;j<4;j++)out[j]/=length;
  }
  return out;
}

// Column major throughout, including the single contiguous WebGPU palette.
function multiply(a,b,out,bi=0,oi=0) {
  for(let c=0;c<4;c++,bi+=4,oi+=4) {
    const x=b[bi],y=b[bi+1],z=b[bi+2],w=b[bi+3];
    for(let r=0;r<4;r++)out[oi+r]=a[r]*x+a[4+r]*y+a[8+r]*z+a[12+r]*w;
  }
}
function compose({translation:t,rotation:q,scale:s},m) {
  const x=q[0],y=q[1],z=q[2],w=q[3];
  m[0]=s[0]*(1-2*(y*y+z*z));m[1]=s[0]*2*(x*y+z*w);m[2]=s[0]*2*(x*z-y*w);m[3]=0;
  m[4]=s[1]*2*(x*y-z*w);m[5]=s[1]*(1-2*(x*x+z*z));m[6]=s[1]*2*(y*z+x*w);m[7]=0;
  m[8]=s[2]*2*(x*z+y*w);m[9]=s[2]*2*(y*z-x*w);m[10]=s[2]*(1-2*(x*x+y*y));m[11]=0;
  m[12]=t[0];m[13]=t[1];m[14]=t[2];m[15]=1;
  return m;
}
function newPose(rig,names=rig.boneNames) {
  const trs=rig.nodes.map(n=>({
    translation:Float32Array.from(n.translation??TRS.translation),
    rotation:Float32Array.from(n.rotation??TRS.rotation),scale:Float32Array.from(n.scale??TRS.scale),
  }));
  const matrices=rig.nodes.map(()=>new Float32Array(16));
  const local=Object.create(null),world=Object.create(null);
  for(const name of names) {
    const node=rig.skin.joints[rig.boneNames.indexOf(name)];
    if(node===undefined)throw new Error(`Missing bone ${name}`);
    local[name]=trs[node];world[name]=matrices[node];
  }
  return {trs,matrices,local,world,scratch:new Float32Array(16),skinMatrices:new Float32Array(16*rig.skin.joints.length)};
}
function evaluate({nodes,order,parent,skin},pose) {
  const {trs,matrices,skinMatrices,scratch}=pose;
  for(const i of order) {
    const m=nodes[i].matrix??compose(trs[i],scratch);
    if(parent[i]<0)matrices[i].set(m);else multiply(matrices[parent[i]],m,matrices[i]);
  }
  for(let i=0;i<skin.joints.length;i++) {
    multiply(matrices[skin.joints[i]],skin.inverseBindMatrices,skinMatrices,i*16,i*16);
  }
  return pose;
}
function sampleLocals(pose,channels,time) {
  for(const {node,path,sampler} of channels)sampleTrack(sampler,time,pose.trs[node][path]);
}
export function sampleClip(clip,boneNames,t) {
  const pose=newPose(clip.skeleton,boneNames);
  sampleLocals(pose,clip.channels,clip.start+t);
  const {local,world,skinMatrices}=evaluate(clip.skeleton,pose);
  return {local,world,skinMatrices};
}

// Interleaved vertex: position.xyz, normal.xyz, uint16x4 joints, float32x4 weights.
// Retain UVs in the parsed data, not in this untextured shader's input stream.
export const SKIN_VERTEX_BYTES=48;
export function packSkin(rig,body=rig) {
  const remap=rig.boneNames.map((name,i)=>{
    const j=body.boneNames.indexOf(name);
    if(j<0)throw new Error(`Unknown attachment joint ${name}`);
    for(let k=0;k<16;k++) {
      if(Math.abs(rig.skin.inverseBindMatrices[i*16+k]-body.skin.inverseBindMatrices[j*16+k])>1e-5) {
        throw new Error(`Mismatched inverse bind for ${name}`);
      }
    }
    return j;
  });
  return rig.primitives.map(({attributes:a,indices,material})=>{
    const count=a.POSITION.count,vertices=new Float32Array(count*SKIN_VERTEX_BYTES/4),jointView=new Uint16Array(vertices.buffer);
    const p=a.POSITION.data,n=a.NORMAL.data,w=a.WEIGHTS_0.data,j=a.JOINTS_0.data;
    for(let i=0;i<count;i++) {
      const base=i*12,offset=i*4;
      for(let k=0;k<3;k++){vertices[base+k]=p[i*3+k];vertices[base+3+k]=n[i*3+k];}
      // glTF permits normalized integer weights too; divide by their own sum.
      const sum=w[offset]+w[offset+1]+w[offset+2]+w[offset+3];
      if(!(sum>0))throw new Error('Zero skin weights');
      for(let k=0;k<4;k++) {
        const index=remap[j[offset+k]];
        if(index===undefined)throw new Error('Invalid joint index');
        jointView[base*2+12+k]=index;
        vertices[base+8+k]=w[offset+k]/sum;
      }
    }
    if(indices.data.some(index=>index>=count))throw new Error('Invalid cast triangle index');
    return {vertices,indices:Uint32Array.from(indices.data),material};
  });
}

// The browser passes the lazily fetched manifest. Local ESM tools can use the
// same data by default without duplicating the palette or accessory catalogue.
const localManifest=import.meta.url.startsWith('file:')
  ?(await import('../assets-src/cast/manifest.json',{with:{type:'json'}})).default:null;
function hashId(id) {
  let n=2166136261;
  for(let i=0;i<id.length;i++)n=Math.imul(n^id.charCodeAt(i),16777619);
  n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
export function pickLook(agentId,manifest=localManifest) {
  const seed=hashId(String(agentId)),character=(seed>>>31)?'lyra':'brakk';
  const scheme=manifest.schemes[seed%manifest.schemes.length];
  const choose=(slot,bits)=>{
    const choices=manifest.accessories.filter(a=>a.for===character&&a.slot===slot);
    return choices[(seed>>>bits)%choices.length].id;
  };
  return {character,schemeId:scheme.id,colours:{...scheme.colours},hair:choose('hair',9),
    facialHair:character==='brakk'?choose('facial_hair',14):null,
    wardrobe:['field','noble','tavern'][(seed>>>19)%3]};
}
export function outfit(look,manifest=localManifest) {
  const slots=['top','lower','footwear'];
  // Tall styles poke through hats. Keep headwear for the two short cuts.
  if(/_(short_crop|swept_undercut)$/.test(look.hair))slots.push('headwear');
  const ids=[look.hair,look.facialHair,...slots.map(s=>`${look.character}_${look.wardrobe}_${s}`)];
  return ids.filter(Boolean).map(id=>{
    const part=manifest.accessories.find(a=>a.for===look.character&&a.id===id);
    if(!part)throw new Error(`Missing cast accessory: ${id}`);
    return part;
  });
}

// A completed agent vacates its chair even if the poll carries a stale tool.
// Waiting asks for attention; tool activity is the STIR gesture, not typing.
export function statusClip({status,activity,lastTool,tool}) {
  if(status==='done'||status==='gone')return null;
  if(status==='waiting'||status==='needs_you')return 'patron_happy';
  if(activity==='tool'||activity==='tool_use'||lastTool||status==='tool'||status==='tool_use'||
     (status==='working'&&tool))return 'stir';
  if(status==='thinking')return 'idle';
  if(status==='working'||status==='active'||status==='running')return 'sit';
  return 'bar_idle';
}

// SIT is a one-shot stand-to-sit transition. Lock the armature, pelvis and
// legs at the last frame. Only the Spine subtree performs status gestures.
// In particular, never replay STIR's standing lower body or Lyra's BAR-IDLE
// seam: all non-looping actions clamp. A small breath keeps held poses alive.
export function createSeatedPose(rig,meta,agentId='') {
  const pose=newPose(rig),sit=rig.clips[meta.animations.sit.glb_clip];
  sampleLocals(pose,sit.channels,sit.start+sit.duration);evaluate(rig,pose);
  const upper=new Set();
  for(const i of rig.order)if(rig.nodes[i].name==='Spine'||upper.has(rig.parent[i]))upper.add(i);
  const phase=agentId?hashId(String(agentId))/4294967296:0;
  let current=null,clip,tracks,loop,time=0,clock=phase*6;
  return {
    world:pose.world,skinMatrices:pose.skinMatrices,
    get time(){return time;},
    get clip(){return current;},
    advance(name,dt) {
      if(name!==current) {
        const key=name==='patron_happy'?'cheer':name==='stir'?'work_gesture':name;
        const action=meta.animations[key]??meta.animations[name];
        clip=rig.clips[action.glb_clip];loop=action.loop;
        tracks=clip.channels.filter(ch=>upper.has(ch.node));
        time=name==='sit'?Math.max(0,clip.duration-.3):loop?phase*clip.duration:0;
        current=name;
      }
      clock+=dt;time+=dt;
      time=loop&&clip.duration>0?time%clip.duration:Math.min(time,clip.duration);
      sampleLocals(pose,tracks,clip.start+time);
      const chest=pose.local.Chest.translation,rest=chest[1];
      chest[1]=rest+.006*Math.sin(clock*1.65);
      evaluate(rig,pose);
      chest[1]=rest; // don't accumulate the additive offset on sparse tracks
      return pose.skinMatrices;
    },
  };
}
