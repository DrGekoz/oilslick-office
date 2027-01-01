// Greybox renderer. Each instance is three vec4s: position, size, colour.
const shader = `
struct Camera { vp: mat4x4f };
@group(0) @binding(0) var<uniform> camera: Camera;
struct In { @location(0) p: vec3f, @location(1) pos: vec4f, @location(2) size: vec4f, @location(3) colour: vec4f };
struct Out { @builtin(position) p: vec4f, @location(0) colour: vec4f, @location(1) world: vec3f };
@vertex fn vs(i: In) -> Out { var o: Out; o.world = i.p * i.size.xyz + i.pos.xyz; o.p = camera.vp * vec4f(o.world, 1); o.colour = i.colour; return o; }
fn aces(x: vec3f) -> vec3f { return clamp((x*(2.51*x+vec3f(0.03)))/(x*(2.43*x+vec3f(0.59))+vec3f(0.14)), vec3f(0.0), vec3f(1.0)); }
@fragment fn fs(i: Out, @builtin(front_facing) front: bool) -> @location(0) vec4f {
 var n = normalize(cross(dpdx(i.world), dpdy(i.world))); if (!front) { n = -n; }
 let diffuse = abs(dot(n, normalize(vec3f(-0.35, 0.8, 0.48))));
 let edge = pow(1.0 - abs(n.z), 3.0);
 let light = 0.37 + 0.75*diffuse;
 let color = i.colour.rgb * light + edge*vec3f(0.018,0.027,0.04);
 return vec4f(aces(color), 1.0);
}
`;
const cube = new Float32Array([
 -1,-1,1, 1,-1,1, 1,1,1, -1,-1,1, 1,1,1, -1,1,1,
 1,-1,-1, -1,-1,-1, -1,1,-1, 1,-1,-1, -1,1,-1, 1,1,-1,
 -1,-1,-1, -1,-1,1, -1,1,1, -1,-1,-1, -1,1,1, -1,1,-1,
 1,-1,1, 1,-1,-1, 1,1,-1, 1,-1,1, 1,1,-1, 1,1,1,
 -1,1,1, 1,1,1, 1,1,-1, -1,1,1, 1,1,-1, -1,1,-1,
 -1,-1,-1, 1,-1,-1, 1,-1,1, -1,-1,-1, 1,-1,1, -1,-1,1
]);
function norm(v){const d=Math.hypot(...v)||1;return v.map(x=>x/d)}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function dot(a,b){return a.reduce((s,x,i)=>s+x*b[i],0)}
function multiply(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
function cameraMatrix(aspect,yaw,pitch,distance,center){
 const eye=[center[0]+distance*Math.sin(yaw)*Math.cos(pitch),center[1]+distance*Math.sin(pitch),center[2]+distance*Math.cos(yaw)*Math.cos(pitch)];
 const z=norm(eye.map((v,i)=>v-center[i])),x=norm(cross([0,1,0],z)),y=cross(z,x);
 const view=new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
 const f=1/Math.tan(Math.PI/8), near=.1,far=10000;
 return multiply(new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,far/(near-far),-1,0,0,near*far/(near-far),0]),view);
}
function boxes(layout){
 const data=[];
 const add=(pos,size,color)=>data.push(...pos,0,...size,0,...color,1);
 const colors={cron:[.035,.045,.065],middle:[.065,.085,.13],penthouse:[.16,.105,.075]};
 // Static distant silhouettes and lit windows; purely decorative, never roster data.
 for(let b=0;b<26;b++){
   const x=(b-12.5)*2.5, h=3+(Math.sin(b*71.17)*.5+.5)*12;
   add([x,h/2-2,-18],[1.05,h/2,.5],[.018,.025,.05]);
   for(let row=0;row<Math.floor(h/1.15);row++) for(let col=0;col<3;col++) {
     if(Math.sin(b*143.7+row*24.1+col*65.3)>.15) add([x+(col-1)*.48,row*1.15-1.7,-17.48],[.11,.19,.025],(b+row)%3===0?[.35,.24,.13]:[.12,.24,.33]);
   }
 }
 layout.floors.forEach((floor,i)=>{
   const y=i*3.5,c=colors[floor.tier];
   add([0,y,0],[6,.16,3.5],c);
   add([0,y+.17,3.48],[6,.035,.035],floor.tier==='penthouse'?[.55,.28,.08]:[.05,.30,.42]);
   add([0,y+1.5,-3.4],[6,1.4,.1],c.map(v=>v*.7));
   add([-5.9,y+1.5,0],[.1,1.4,3.5],c.map(v=>v*.8));
   add([5.9,y+1.5,0],[.1,1.4,3.5],c.map(v=>v*.8));
   add([0,y+2.75,-3.25],[4.8,.035,.04],floor.tier==='penthouse'?[.6,.32,.12]:[.10,.35,.48]);
   for(let s=0;s<12;s++){
     const x=(s%6-2.5)*1.8,z=s<6?-1.6:1.4;
     add([x,y+.50,z],[.68,.12,.48],[.10,.12,.16]);
     add([x,y+.88,z-.25],[.32,.25,.035],[.025,.035,.05]);
     add([x,y+.89,z-.205],[.27,.19,.012],floor.tier==='penthouse'?[.65,.32,.12]:[.10,.42,.55]);
     if(floor.seats[s]) add([x,y+1.15,z+.14],[.25,.43,.25],[.78,.79,.80]);
   }
 });
 return new Float32Array(data);
}
export async function createTower(canvas, report, reportFrame = () => {}){
 if(!navigator.gpu) throw new Error('WebGPU is unavailable in this browser. The roster remains available.');
 const adapter=await navigator.gpu.requestAdapter(); if(!adapter)throw new Error('No WebGPU adapter available.');
 const device=await adapter.requestDevice(); const context=canvas.getContext('webgpu'); if(!context)throw new Error('WebGPU canvas unavailable.');
 device.addEventListener('uncapturederror',e=>{console.error('WebGPU:',e.error);report(`WebGPU error: ${e.error.message}`)});
 device.lost.then(info=>report(`WebGPU device lost: ${info.message || info.reason}`));
 const format=navigator.gpu.getPreferredCanvasFormat();context.configure({device,format,alphaMode:'opaque'});
 const module=device.createShaderModule({code:shader});
 const compilation=await module.getCompilationInfo(); const errors=compilation.messages.filter(m=>m.type==='error'); if(errors.length)throw new Error(errors.map(e=>e.message).join('; '));
 const pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs',buffers:[{arrayStride:12,attributes:[{shaderLocation:0,offset:0,format:'float32x3'}]},{arrayStride:48,stepMode:'instance',attributes:[{shaderLocation:1,offset:0,format:'float32x4'},{shaderLocation:2,offset:16,format:'float32x4'},{shaderLocation:3,offset:32,format:'float32x4'}]}]},fragment:{module,entryPoint:'fs',targets:[{format}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}});
 const vertices=device.createBuffer({size:cube.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});device.queue.writeBuffer(vertices,0,cube);
 const uniform=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
 let instances=null,count=0,depth=null,width=0,height=0,floorCount=1,yaw=.25,pitch=.22,zoom=1,drag=null;
 canvas.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-drag[0])*.008;pitch=Math.max(-.25,Math.min(1.25,pitch+(e.clientY-drag[1])*.008));drag=[e.clientX,e.clientY]});
 const end=()=>drag=null; canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.45,Math.min(3,zoom*Math.exp(e.deltaY*.001)))},{passive:false});
 function update(layout){const data=boxes(layout);const next=device.createBuffer({size:Math.max(4,data.byteLength),usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});if(data.length)device.queue.writeBuffer(next,0,data);if(instances)instances.destroy();instances=next;count=data.length/12;floorCount=layout.floors.length;}
 let frames=0, fpsStart=performance.now();
 function frame(now){
  frames++; if(now-fpsStart>=1000){const ms=(now-fpsStart)/frames;reportFrame(1000/ms,ms);frames=0;fpsStart=now;}
  const rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1,max=device.limits.maxTextureDimension2D;
  const w=Math.min(max,Math.max(1,Math.floor(rect.width*dpr))),h=Math.min(max,Math.max(1,Math.floor(rect.height*dpr)));
  if(w!==width||h!==height){width=canvas.width=w;height=canvas.height=h;if(depth)depth.destroy();depth=device.createTexture({size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});}
  const center=[0,(floorCount-1)*3.5/2+.8,0], distance=Math.max(19,floorCount*4.7)*zoom;
  device.queue.writeBuffer(uniform,0,cameraMatrix(w/h,yaw,pitch,distance,center));
  const encoder=device.createCommandEncoder();const pass=encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),clearValue:{r:.035,g:.043,b:.06,a:1},loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
  if(instances){pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.setVertexBuffer(0,vertices);pass.setVertexBuffer(1,instances);pass.draw(36,count);}pass.end();device.queue.submit([encoder.finish()]);requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);return {update};
}
