import {buildTower, buildCity, chamferMesh, LEVEL, SUN, MODEL_INSTANCE_FLOATS} from './tower-scene.mjs';
import {loadTowerPack, MODEL_VERTEX_FLOATS} from './assets-loader.mjs';
import {sceneWGSL, screenWGSL, volumeWGSL, finishWGSL, dustWGSL} from './tower-shaders.mjs';

// Quality changes the actual work, not the canvas's presentation resolution.
// [internal scale, shadow map, AO taps, SSR steps, volume taps, bokeh taps, dust/floor]
export const QUALITY = Object.freeze({
  low: Object.freeze([.62, 768, 6, 12, 8, 9, 80]),
  medium: Object.freeze([.82, 1280, 9, 19, 13, 15, 176]),
  high: Object.freeze([1, 2048, 13, 27, 20, 23, 320]),
});
export const DEFAULT_AA = Object.freeze({low:0,medium:2,high:4});
export const chooseAA = (quality,value) => [0,2,4].includes(value)?value:(DEFAULT_AA[quality]??DEFAULT_AA.medium);
export function rasterSize(w,h,quality,aa,max=8192) {
  const [scale]=QUALITY[quality];
  const baseW=Math.max(1,Math.round(w*scale)),baseH=Math.max(1,Math.round(h*scale));
  const multiplier=Math.min(Math.sqrt(chooseAA(quality,aa)||1),max/baseW,max/baseH,Math.sqrt((4096**2)/(baseW*baseH)));
  return {baseW,baseH,W:Math.max(1,Math.floor(baseW*multiplier)),H:Math.max(1,Math.floor(baseH*multiplier))};
}
const HDR = 'rgba16float', DEPTH = 'depth24plus';
const VERTEX = [
  {arrayStride:36,attributes:[0,1,2].map(i=>({shaderLocation:i,offset:i*12,format:'float32x3'}))},
  {arrayStride:64,stepMode:'instance',attributes:[3,4,5,6].map((i,j)=>({shaderLocation:i,offset:j*16,format:'float32x4'}))},
];
const MESH_VERTEX = [
  {arrayStride:MODEL_VERTEX_FLOATS*4,attributes:[
    {shaderLocation:0,offset:0,format:'float32x3'}, {shaderLocation:1,offset:12,format:'float32x3'},
    {shaderLocation:2,offset:24,format:'float32x4'}, {shaderLocation:3,offset:40,format:'float32x4'},
    {shaderLocation:4,offset:56,format:'float32x4'}, {shaderLocation:5,offset:72,format:'float32'},
  ]},
  {arrayStride:MODEL_INSTANCE_FLOATS*4,stepMode:'instance',attributes:[6,7,8,9].map((shaderLocation,i)=>({shaderLocation,offset:i*16,format:'float32x4'}))},
];
const norm = v => {const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
const sub = (a,b) => a.map((x,i)=>x-b[i]);
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const mix = (x,y,w) => x+(y-x)*w;
const PICK_NORMALS=[];
for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])if(x||y||z)PICK_NORMALS.push([x,y,z]);
// Clip against the same face/edge/corner planes as chamferMesh + shellPosition.
function rayChamfer(origin,dir,{point,half,bevel=0},limit) {
  const offset=sub(origin,point), inset=Math.min(bevel,Math.min(...half)*.75);
  let near=0,far=limit;
  for(let k=0;k<(inset?PICK_NORMALS.length:6);k++) {
    const n=inset?PICK_NORMALS[k]:[0,1,2].map(a=>a===k%3?(k<3?-1:1):0);
    const axes=n.map(Math.abs);
    const gap=dot(axes,half)-(axes[0]+axes[1]+axes[2]-1)*inset-dot(n,offset), speed=dot(n,dir);
    if(Math.abs(speed)<1e-8){if(gap<0)return Infinity;continue;}
    if(speed<0) near=Math.max(near,gap/speed);else far=Math.min(far,gap/speed);
    if(near>far)return Infinity;
  }
  return near;
}
export function pickAvatar(origin,dir,avatars,occluders=[]) {
  let best=Infinity,hit=null;
  for(const block of occluders)best=Math.min(best,rayChamfer(origin,dir,block,best));
  for(const [id,avatar] of avatars)for(const part of avatar.parts) {
    if(rayChamfer(origin,dir,{point:part.point,half:part.half},best)===Infinity)continue;
    const distance=rayChamfer(origin,dir,part,best);
    if(distance<best){best=distance;hit=id;}
  }
  return hit;
}
function homogeneous(m,x,y,z) {
  const p=[0,1,2,3].map(r=>m[r]*x+m[4+r]*y+m[8+r]*z+m[12+r]);
  return p;
}
function project(vp,p) {
  const [x,y,z,w]=homogeneous(vp,...p);
  if(w<=0||z<0||z>w||Math.abs(x)>w||Math.abs(y)>w)return null;
  return [(x/w+1)*50,(1-y/w)*50];
}
function mul(a,b) {
  const o=new Float32Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++) for(let k=0;k<4;k++) o[c*4+r]+=a[k*4+r]*b[c*4+k];
  return o;
}
function inverse(m) {
  // Four-column Gauss-Jordan; guards homogeneous reconstruction after resize.
  const a=Array.from({length:4},(_,r)=>Array.from({length:8},(_,c)=>c<4?m[c*4+r]:Number(r===c-4)));
  for(let p=0;p<4;p++) {
    let r=p;
    for(let i=p+1;i<4;i++) if(Math.abs(a[i][p])>Math.abs(a[r][p])) r=i;
    [a[p],a[r]]=[a[r],a[p]];
    const d=a[p][p]; for(let c=0;c<8;c++) a[p][c]/=d;
    for(let y=0;y<4;y++) if(y!==p){const s=a[y][p];for(let c=0;c<8;c++)a[y][c]-=s*a[p][c];}
  }
  return Float32Array.from({length:16},(_,i)=>a[i%4][4+Math.floor(i/4)]);
}
function look(eye,centre) {
  const z=norm(sub(eye,centre)), x=norm(cross([0,1,0],z)), y=cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
function camera(aspect,yaw,pitch,distance,centre) {
  const orbit=[Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
  const eye=centre.map((c,i)=>c+orbit[i]*distance);
  const lens=1/Math.tan(Math.PI/8.9), near=.45, far=260;
  const vp=mul(new Float32Array([lens/aspect,0,0,0,0,lens,0,0,0,0,far/(near-far),-1,0,0,near*far/(near-far),0]),look(eye,centre));
  return {eye, vp, direction:orbit.map(v=>-v)};
}
function sunMatrix(floors) {
  const centre=[0,((floors-1)*LEVEL+3.55)/2-.55,0];
  const eye=centre.map((c,i)=>c+SUN[i]*50);
  const xx=8.9,yy=Math.max(7.6,.53*floors*LEVEL+5.2),near=7,far=93;
  return mul(new Float32Array([1/xx,0,0,0,0,1/yy,0,0,0,0,1/(near-far),0,0,0,near/(near-far),1]),look(eye,centre));
}

export async function createTower(canvas, report, reportFrame = () => {}, onSelect = () => {}) {
  if(!navigator.gpu) throw new Error('WebGPU is unavailable in this browser. The roster remains available.');
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter) throw new Error('No WebGPU adapter available. The roster remains available.');
  const pack=await loadTowerPack();
  const device=await adapter.requestDevice(); const context=canvas.getContext('webgpu');
  if(!context){device.destroy();throw new Error('WebGPU canvas unavailable.');}
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:'opaque'});
  const module = async (label,code) => {
    const m=device.createShaderModule({label,code});
    const errors=(await m.getCompilationInfo()).messages.filter(x=>x.type==='error');
    if(errors.length) throw new Error(`${label}: ${errors.map(x=>`${x.lineNum}:${x.linePos} ${x.message}`).join('; ')}`);
    return m;
  };
  const depthState={format:DEPTH,depthWriteEnabled:true,depthCompare:'less'};
  const render=(label,mod,entryPoint,targets,options={})=>device.createRenderPipelineAsync({
    label,layout:'auto',vertex:{module:mod,entryPoint:options.vertex||'triangle',buffers:options.buffers||[]},
    fragment:{module:mod,entryPoint,targets},primitive:{cullMode:options.buffers?'back':'none'},
    ...(options.depth?{depthStencil:options.depth}:{}),
  });
  const target = {format:HDR};
  const additive={operation:'add',srcFactor:'one',dstFactor:'one'};
  let pipes;
  try {
    const [scene,screen,volume,finish,dust]=await Promise.all([
      module('Geometry, sky & sun',sceneWGSL),module('Screen-space lighting',screenWGSL),
      module('Shafts',volumeWGSL),module('Optics & presentation',finishWGSL),module('GPU dust',dustWGSL),
    ]);
    const defs={
      shadow:device.createRenderPipelineAsync({label:'Sun depth',layout:'auto',
        vertex:{module:scene,entryPoint:'shadowVS',buffers:VERTEX},primitive:{cullMode:'back'},
        depthStencil:{...depthState,depthBias:2,depthBiasSlopeScale:1.65}}),
      meshShadow:device.createRenderPipelineAsync({label:'Sun depth / GLB instances',layout:'auto',
        vertex:{module:scene,entryPoint:'meshShadowVS',buffers:MESH_VERTEX},primitive:{cullMode:'back'},
        depthStencil:{...depthState,depthBias:2,depthBiasSlopeScale:1.65}}),
      sky:render('Night sky',scene,'skyFS',[target,target],{depth:{...depthState,depthCompare:'always',depthWriteEnabled:false}}),
      scene:render('Forward PBR + normals/roughness',scene,'sceneFS',[target,target],{vertex:'sceneVS',buffers:VERTEX,depth:depthState}),
      meshScene:render('Forward PBR / GLB instances',scene,'sceneFS',[target,target],{vertex:'meshSceneVS',buffers:MESH_VERTEX,depth:depthState}),
      indirect:render('SSAO + SSGI + SSR',screen,'indirectFS',[target,target]),
      volume:render('Shadow-marched volume',volume,'volumeFS',[target]),
      compose:render('HDR / bilateral lighting composite',finish,'composeFS',[target]),
      advect:device.createComputePipelineAsync({label:'GPU dust advection',layout:'auto',compute:{module:dust,entryPoint:'advect'}}),
      dust:render('Depth-occluded dust',dust,'dustFS',[{format:HDR,blend:{color:additive,alpha:additive}}],{vertex:'dustVS'}),
      extract:render('Bloom extraction',finish,'bloomExtractFS',[target]),
      blurX:render('Bloom horizontal',finish,'bloomX',[target]), blurY:render('Bloom vertical',finish,'bloomY',[target]),
      bokeh:render('Bokeh/CoC',finish,'bokehFS',[target]), film:render('Velocity blur / SSAA / ACES',finish,'filmFS',[{format}]),
    };
    pipes=Object.fromEntries(await Promise.all(Object.entries(defs).map(async ([key,p])=>[key,await p])));
  } catch(error) {context.unconfigure();device.destroy();throw error;}

  const buffer=(label,size,usage)=>device.createBuffer({label,size,usage:usage|GPUBufferUsage.COPY_DST});
  const upload=(label,arr,usage)=>{const b=buffer(label,Math.max(4,arr.byteLength),usage);if(arr.length)device.queue.writeBuffer(b,0,arr);return b;};
  const attachment=(label,w,h,format)=>device.createTexture({label,size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const liner=device.createSampler({label:'Linear clamp',minFilter:'linear',magFilter:'linear'});
  const comparison=device.createSampler({label:'Depth comparison PCF', compare:'less-equal', minFilter:'linear',magFilter:'linear'});
  const mesh=chamferMesh(), vertices=upload('Chamfered unit box',mesh,GPUBufferUsage.VERTEX), vertexCount=mesh.length/9;
  const uniform=buffer('352 byte frame uniform',352,GPUBufferUsage.UNIFORM), uniformData=new Float32Array(88);
  const buf=buffer=>({buffer}); const u=buf(uniform);
  const bind=(name,entries)=>device.createBindGroup({label:name,layout:pipes[name].getBindGroupLayout(0),entries:entries.map(([binding,resource])=>({binding,resource}))});
  const fixed={sky:bind('sky',[[0,u]]),shadow:bind('shadow',[[0,u]]),meshShadow:bind('meshShadow',[[0,u]])};
  const cAttachment=(view,loadOp='clear')=>({view,clearValue:[0,0,0,0],loadOp,storeOp:'store'});
  const dAttachment=view=>({view,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'});
  let raf=0, alive=true, active=true;
  const listeners=new AbortController();
  function fail(message) {if(!alive)return;alive=false;cancelAnimationFrame(raf);report(message);}
  device.addEventListener('uncapturederror',e=>{console.error('Tower WebGPU:',e.error);fail(`WebGPU error: ${e.error.message}`);},{signal:listeners.signal});
  device.lost.then(info=>{if(info.reason!=='destroyed')fail(`WebGPU device lost: ${info.message || info.reason}`);});
  const modelGeometry=new Map([...pack].map(([id,{vertices,indices}])=>[id,{
    vertices:upload(`${id} vertices`,vertices,GPUBufferUsage.VERTEX),
    indices:upload(`${id} triangles`,indices,GPUBufferUsage.INDEX), indexCount:indices.length,
  }]));
  const uploadBatches=batches=>[...batches].map(([id,data])=>({id,...modelGeometry.get(id),
    instances:upload(`${id} placements`,data,GPUBufferUsage.VERTEX),count:data.length/MODEL_INSTANCE_FLOATS,
  }));
  const cityPlan=buildCity(pack);
  const city={buffer:upload('Distant city instances',cityPlan.boxes,GPUBufferUsage.VERTEX),count:cityPlan.boxes.length/16,
    models:uploadBatches(cityPlan.models)};
  pack.clear(); // CPU copies are no longer needed after the immutable geometry upload.
  let content=null, rt=null, shadowDirty=true, lightVP=sunMatrix(1), floorCount=1, currentLayout='';
  let avatars=new Map(),occluders=[],floorLabels=[],view=null,hover=null,hoverPoint=null;
  const overlay=canvas.parentElement.querySelector('.tower-labels');
  const hoverTag=canvas.parentElement.querySelector('.agent-hover');
  let settings={quality:'medium',motion:false,motionStrength:.45,dof:true,dofStrength:.34};
  let selected=null, focus=0, yaw=.35,pitch=.225,zoom=1, previous=null, previousTime=0, cameraCentre=null, cameraDistance=0;
  const pointers=new Map();
  let gesture=false;
  const on=(event,handler,opts)=>canvas.addEventListener(event,handler,{signal:listeners.signal,...opts});
  function hit(x,y){
    if(!view||!active)return null;
    const rect=canvas.getBoundingClientRect();
    if(x<rect.left||y<rect.top||x>=rect.right||y>=rect.bottom)return null;
    const p=homogeneous(view.inv,2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height,1);
    const ray=norm(sub(p.slice(0,3).map(v=>v/p[3]),view.eye));
    return pickAvatar(view.eye,ray,avatars,occluders);
  }
  function positionTag(tag,point){
    const xy=point&&project(view.vp,point);
    tag.hidden=!xy;
    if(xy){tag.style.left=`${xy[0]}%`;tag.style.top=`${xy[1]}%`;}
  }
  function updateHover(){
    hover=!pointers.size&&hoverPoint?hit(...hoverPoint):null;
    canvas.classList.toggle('is-pickable',hover!==null);
    if(hoverTag&&view){
      const a=avatars.get(hover);hoverTag.textContent=a?.label??'';positionTag(hoverTag,a?.anchor);
    }
  }
  on('pointerdown',e=>{
    if(e.button!==0&&e.pointerType!=='touch')return;
    if(!pointers.size)gesture=false;else gesture=true;
    const p=[e.clientX,e.clientY];pointers.set(e.pointerId,{start:p,last:p});
    canvas.setPointerCapture(e.pointerId);updateHover();
  });
  on('pointermove',e=>{
    const old=pointers.get(e.pointerId),point=[e.clientX,e.clientY];
    if(e.pointerType!=='touch')hoverPoint=point;
    if(!old){updateHover();return;}
    if(pointers.size===1){
      const wasDrag=gesture;
      if(Math.hypot(...sub(point,old.start))>=5)gesture=true;
      if(gesture){const delta=sub(point,wasDrag?old.last:old.start);yaw-=delta[0]*.007;pitch=clamp(pitch+delta[1]*.006,-.29,1.18);}
    }
    if(pointers.size===2){
      const other=[...pointers].find(([id])=>id!==e.pointerId)[1].last;
      const oldDist=Math.hypot(...sub(old.last,other)),newDist=Math.hypot(...sub(point,other));
      if(newDist>7)zoom=clamp(zoom*oldDist/newDist,.37,2.9);
    }
    old.last=point;canvas.classList.toggle('is-orbiting',gesture);
  });
  on('pointerup',e=>{
    const old=pointers.get(e.pointerId);
    const id=old&&!gesture&&Math.hypot(e.clientX-old.start[0],e.clientY-old.start[1])<5?hit(e.clientX,e.clientY):null;
    pointers.delete(e.pointerId);canvas.classList.toggle('is-orbiting',pointers.size>0&&gesture);
    if(id!==null)onSelect(id);updateHover();
  });
  for(const type of ['pointercancel','lostpointercapture'])on(type,e=>{
    pointers.delete(e.pointerId);if(!pointers.size)canvas.classList.remove('is-orbiting');updateHover();
  });
  on('pointerleave',()=>{hoverPoint=null;updateHover();});
  on('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*.00092),.37,2.9);},{passive:false});
  let visible=true;
  const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;});observer.observe(canvas);
  let cssSize;
  const resizeObserver=new ResizeObserver(([entry])=>{cssSize=entry.contentRect;});
  resizeObserver.observe(canvas);

  function releaseRT(){if(rt) for(const t of rt.textures) t.destroy();rt=null;}
  function rebuildTargets(w,h,quality,aa) {
    releaseRT();
    const [,shadowSize]=QUALITY[quality];
    const {W,H,baseW,baseH}=rasterSize(w,h,quality,aa,device.limits.maxTextureDimension2D);
    const postW=Math.min(baseW,W),postH=Math.min(baseH,H);
    const S=Math.ceil(postW/2),T=Math.ceil(postH/2);
    const Q=Math.ceil(postW/4),R=Math.ceil(postH/4);
    const textures=[];
    const tex=(label,x,y,fmt=HDR)=>{const t=attachment(label,x,y,fmt);textures.push(t);return t.createView();};
    const d=tex('Scene depth',W,H,DEPTH),sh=tex('Sun shadow map',shadowSize,shadowSize,DEPTH);
    const raw=tex('Linear scene',W,H),g=tex('Normal + signed roughness',W,H);
    const gi=tex('Screen-space bounce + visibility',S,T),ssr=tex('Screen-space reflection',S,T);
    const air=tex('Volumetric scattering',Q,R),hdr=tex('HDR lighting + dust',W,H),lens=tex('Lens color',W,H);
    const blo=tex('Bloom / y',Q,R),blx=tex('Bloom / x',Q,R);
    const s=liner, binds={
      indirect:bind('indirect',[[0,u],[1,s],[2,d],[3,g],[4,raw]]),
      volume:bind('volume',[[0,u],[2,d],[3,sh],[4,comparison]]),
      compose:bind('compose',[[0,u],[1,s],[2,d],[3,raw],[4,gi],[5,ssr],[6,air],[7,g]]),
      extract:bind('extract',[[1,s],[3,hdr]]),blurX:bind('blurX',[[1,s],[3,blo]]),blurY:bind('blurY',[[1,s],[3,blx]]),
      bokeh:bind('bokeh',[[0,u],[1,s],[2,d],[3,hdr],[4,blo]]),film:bind('film',[[0,u],[1,s],[2,d],[3,lens]]),
    };
    rt={w,h,W,H,quality,aa,textures,d,sh,raw,g,gi,ssr,air,hdr,lens,blo,blx,binds};
    canvas.width=w;canvas.height=h;shadowDirty=true;previous=null;
    canvas.dataset.renderSize=`${W}x${H}`;canvas.dataset.quality=quality;canvas.dataset.antiAliasing=String(aa);
    bindContent();
  }
  function bindContent() {
    if(!rt||!content)return;
    const inputs=[[0,u],[1,rt.sh],[2,comparison],[3,buf(content.irradiance)]];
    rt.binds.scene=bind('scene',inputs);
    rt.binds.meshScene=bind('meshScene',inputs);
    rt.binds.dust=bind('dust',[[0,u],[2,rt.d],[3,rt.sh],[4,comparison],[5,buf(content.particles)]]);
  }
  function update(layout) {
    const fingerprint=JSON.stringify(layout.floors.map(f=>[f.tier,...f.seats.map(a=>a?[a.id,a.status,a.label]:null)]));
    if(currentLayout===fingerprint)return;
    const scene=buildTower(layout);
    floorCount=Math.max(1,layout.floors.length);avatars=scene.avatars;occluders=scene.occluders;lightVP=sunMatrix(floorCount);
    for(const floor of layout.floors)for(const a of floor.seats)if(a)avatars.get(a.id).label=a.label||a.id;
    const oldLabels=new Map(floorLabels.map(l=>[l.id,l.tag]));
    floorLabels=overlay?scene.labels.map(label=>{
      const tag=oldLabels.get(label.id)||document.createElement('span');
      if(!tag.isConnected){tag.hidden=true;tag.className='floor-tag';overlay.append(tag);}
      tag.textContent=label.name;tag.dataset.tier=label.tier;tag.dataset.occupied=label.occupied;
      oldLabels.delete(label.id);
      return {...label,tag};
    }):[];
    for(const tag of oldLabels.values())tag.remove();
    const shell=upload('Cutaway accents and occupants',scene.shell,GPUBufferUsage.VERTEX);
    const models=uploadBatches(scene.models);
    const irradiance=upload('Baked floors, 18 probes each',scene.coefficients,GPUBufferUsage.STORAGE);
    const particles=buffer('512 possible dust motes per floor',floorCount*512*16,GPUBufferUsage.STORAGE);
    if(content) for(const b of [content.shell,content.irradiance,content.particles,...content.models.map(m=>m.instances)]) b.destroy();
    content={shell,models,irradiance,particles,count:scene.shell.length/16,advect:bind('advect',[[0,u],[1,buf(particles)]])};
    currentLayout=fingerprint; shadowDirty=true;bindContent();
  }
  function boxDraw(pass,source,count) {pass.setVertexBuffer(0,vertices);pass.setVertexBuffer(1,source);pass.draw(vertexCount,count);}
  function modelDraw(pass,batches) {
    for(const mesh of batches) {
      pass.setVertexBuffer(0,mesh.vertices);pass.setVertexBuffer(1,mesh.instances);
      pass.setIndexBuffer(mesh.indices,'uint32');pass.drawIndexed(mesh.indexCount,mesh.count);
    }
  }
  function post(encoder,name,outputs) {
    const pass=encoder.beginRenderPass({label:name,colorAttachments:outputs.map(v=>cAttachment(v))});
    pass.setPipeline(pipes[name]);pass.setBindGroup(0,rt.binds[name]);pass.draw(3);pass.end();
  }
  let completed=0, statStart=0, pending=0;
  function tick(now) {
    if(!alive||!active)return;
    raf=requestAnimationFrame(tick);
    if(!visible||document.hidden||!content){previous=null;statStart=0;completed=0;return;}
    if(!statStart)statStart=now;
    if(now-statStart>=1000) {
      const fps=completed*1000/(now-statStart);if(completed)reportFrame(fps,1000/fps);
      completed=0;statStart=now;
    }
    // Bound queue latency: HUD counts completed GPU submissions, not attempted rAFs.
    if(pending>=2)return;
    const q=settings.quality, aa=settings.antiAliasing, max=device.limits.maxTextureDimension2D,dpr=devicePixelRatio||1;
    const cssW=Math.round((cssSize?.width??canvas.clientWidth)*dpr),cssH=Math.round((cssSize?.height??canvas.clientHeight)*dpr);
    if(cssW<1||cssH<1)return;
    const fit=Math.min(1,max/cssW,max/cssH);
    const w=Math.max(1,Math.floor(cssW*fit)),h=Math.max(1,Math.floor(cssH*fit));
    if(!rt||rt.w!==w||rt.h!==h||rt.quality!==q||rt.aa!==aa)rebuildTargets(w,h,q,aa);
    const [, ,ao,reflection,volume,bokeh,dust]=QUALITY[q];
    const aspect=w/h, targetAvatar=avatars.get(selected), focusPoint=targetAvatar?.focus;
    const dt=clamp(now-previousTime,0,100), ease=1-Math.exp(-dt*.009);
    const centre=focusPoint||[0,(floorCount-1)*LEVEL*.5+1.22,0];
    const overview=Math.max(11.15+10.5/Math.max(.47,aspect),floorCount*4.83+5.5);
    const dist=(targetAvatar?Math.max(7.8,5.5/Math.max(.55,aspect)):overview)*zoom;
    cameraCentre=cameraCentre?cameraCentre.map((v,i)=>mix(v,centre[i],ease)):centre;
    cameraDistance=cameraDistance?mix(cameraDistance,dist,ease):dist;
    const {eye,vp,direction}=camera(aspect,yaw,pitch,cameraDistance,cameraCentre);
    const inv=inverse(vp);view={eye,vp,inv};
    for(const label of floorLabels)positionTag(label.tag,label.anchor);
    if(hoverPoint)updateHover();
    const requestedFocus=Math.max(.8,dot(sub(focusPoint||centre,eye),direction));
    focus=focus?mix(focus,requestedFocus,1-Math.exp(-dt*.011)):requestedFocus;
    canvas.dataset.focusTarget=focusPoint?'desk':'tower';
    canvas.dataset.focusDistance=focus.toFixed(2);
    uniformData.set(vp,0);uniformData.set(inv,16);
    uniformData.set((dt>=100?null:previous)||vp,32);uniformData.set(lightVP,48);
    uniformData.set([...eye,now*.001],64);uniformData.set([...SUN,floorCount],68);
    uniformData.set([focus,settings.dof?Math.max(2,rt.H*.017)*settings.dofStrength:0,
      settings.motion?settings.motionStrength*.98:0,1.42],72);
    uniformData.set([rt.W,rt.H,q==='low'?0:q==='medium'?1:2,aspect],76);
    uniformData.set([ao,reflection,volume,bokeh],80);
    uniformData.set([1/w,1/h,aa,0],84);device.queue.writeBuffer(uniform,0,uniformData);
    const encoder=device.createCommandEncoder({label:'OilSlick frame'});
    if(shadowDirty){
      const pass=encoder.beginRenderPass({label:'Static sunlight map',colorAttachments:[],depthStencilAttachment:dAttachment(rt.sh)});
      pass.setPipeline(pipes.shadow);pass.setBindGroup(0,fixed.shadow);boxDraw(pass,content.shell,content.count);
      pass.setPipeline(pipes.meshShadow);pass.setBindGroup(0,fixed.meshShadow);modelDraw(pass,content.models);
      pass.end();shadowDirty=false;
    }
    {
      const pass=encoder.beginRenderPass({label:'HDR and material geometry',colorAttachments:[cAttachment(rt.raw),cAttachment(rt.g)],depthStencilAttachment:dAttachment(rt.d)});
      pass.setPipeline(pipes.sky);pass.setBindGroup(0,fixed.sky);pass.draw(3);
      pass.setPipeline(pipes.meshScene);pass.setBindGroup(0,rt.binds.meshScene);modelDraw(pass,content.models);
      pass.setPipeline(pipes.scene);pass.setBindGroup(0,rt.binds.scene);boxDraw(pass,content.shell,content.count);boxDraw(pass,city.buffer,city.count);
      pass.setPipeline(pipes.meshScene);pass.setBindGroup(0,rt.binds.meshScene);modelDraw(pass,city.models);pass.end();
    }
    post(encoder,'indirect',[rt.gi,rt.ssr]);post(encoder,'volume',[rt.air]);post(encoder,'compose',[rt.hdr]);
    {
      const cs=encoder.beginComputePass({label:'Advection'});cs.setPipeline(pipes.advect);cs.setBindGroup(0,content.advect);cs.dispatchWorkgroups(floorCount*8);cs.end();
      const ds=encoder.beginRenderPass({label:'Light shaft dust',colorAttachments:[cAttachment(rt.hdr,'load')]});
      ds.setPipeline(pipes.dust);ds.setBindGroup(0,rt.binds.dust);
      for(let floor=0;floor<floorCount;floor++)ds.draw(6,dust,0,floor*512);
      ds.end();
    }
    post(encoder,'extract',[rt.blo]);post(encoder,'blurX',[rt.blx]);post(encoder,'blurY',[rt.blo]);
    post(encoder,'bokeh',[rt.lens]);post(encoder,'film',[context.getCurrentTexture().createView()]);
    pending++;device.queue.submit([encoder.finish()]);
    device.queue.onSubmittedWorkDone().then(()=>{pending--;completed++;},()=>{pending--;});
    previous=vp;previousTime=now;
  }
  raf=requestAnimationFrame(tick);
  return {
    update, setGraphics(next) {
      const unit=(n,fallback)=>Number.isFinite(n)?clamp(n,0,1):fallback;
      const quality=Object.hasOwn(QUALITY,next.quality)?next.quality:'medium';
      settings={quality,antiAliasing:chooseAA(quality,next.antiAliasing),motion:next.motion===true,
        motionStrength:unit(next.motionStrength,.45),dof:next.dof!==false,dofStrength:unit(next.dofStrength,.34)};
    },
    setActive(next) {
      if(!alive||active===next)return;
      active=next;previous=null;statStart=0;completed=0;
      if(active) {cssSize=null;raf=requestAnimationFrame(tick);}
      else {cancelAnimationFrame(raf);pointers.clear();hoverPoint=null;canvas.classList.remove('is-orbiting');updateHover();view=null;}
    },
    setFocus(agentId) {if(selected!==agentId){selected=agentId;zoom=1;}},
    destroy() {
      alive=false;cancelAnimationFrame(raf);listeners.abort();observer.disconnect();resizeObserver.disconnect();
      releaseRT();context.unconfigure();device.destroy();
    },
  };
}
