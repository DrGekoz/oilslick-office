// Cutaway staging, procedural background accents and baked tier irradiance.
import {DESKS_PER_FLOOR, floorDirectory} from './layout.mjs';
export const LEVEL = 3.55;
export const SUN = [-.57, .47, .673]; // points toward the exterior key
export const M = { stone: 0, floor: 1, film: 2, metal: 3, cloth: 4, wood: 5,
  lamp: 6, screen: 7, city: 8, glass: 9, skin: 10, paving: 11, cityModel: 12 };
const palette = {
  penthouse: {stone:[.043,.029,.028], signature:[1,.42,.16], lamp:[1,.61,.34], screen:[.37,.83,.91]},
  middle: {signature:[.22,.61,1], lamp:[.56,.74,1], screen:[.15,.66,1]},
  cron: {signature:[.56,.29,1], lamp:[.68,.57,1], screen:[.15,1,.50]},
};
const black = [.023,.030,.044], trim = [.18,.20,.24];
const shades = [[.085,.31,.39],[.32,.10,.16],[.21,.18,.40],[.10,.28,.21],[.34,.24,.13],[.19,.28,.44]];
const mul = (x,s)=>x.map(v=>v*s);
const hash = n => {const x=Math.sin(n*127.1+9.123)*43758.5453;return x-Math.floor(x);};
const idHash = id => [...id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0, 0);

// Rounded corners use physical bevel offsets, not a bevel scaled along the whole box.
// Vertex = signed corner, inset direction, face normal (9 floats).
export function chamferMesh() {
  const out=[];
  const vec=(axis,sign=1)=>Array.from({length:3},(_,i)=>i===axis?sign:0);
  const add = (pts,n) => {
    const p = pts.map(([c,b])=>c.map((v,i)=>v+b[i]*.3));
    const a=p[1].map((v,i)=>v-p[0][i]), b=p[2].map((v,i)=>v-p[0][i]);
    const facing=(a[1]*b[2]-a[2]*b[1])*n[0]+(a[2]*b[0]-a[0]*b[2])*n[1]+(a[0]*b[1]-a[1]*b[0])*n[2];
    const order=pts.length===3?[0,1,2]:[0,1,2,0,2,3];
    const l=Math.hypot(...n);
    for(let i=0;i<order.length;i+=3) {
      const tri=order.slice(i,i+3); if(facing<0) [tri[1],tri[2]]=[tri[2],tri[1]];
      for(const idx of tri) out.push(...pts[idx][0],...pts[idx][1],...n.map(v=>v/l));
    }
  };
  for(let a=0;a<3;a++) for(const s of [-1,1]) {
    const b=(a+1)%3,c=(a+2)%3;
    add([[-1,-1],[1,-1],[1,1],[-1,1]].map(([t,u])=>{
      const p=vec(a,s);p[b]=t;p[c]=u;const d=p.map(v=>-v);d[a]=0;return [p,d];
    }),vec(a,s));
  }
  for(let a=0;a<3;a++) for(const s of [-1,1]) for(const t of [-1,1]) {
    const b=(a+1)%3,c=(a+2)%3,n=vec(a,s);n[b]=t;
    add([[-1,a],[1,a],[1,b],[-1,b]].map(([u,inset])=>{
      const p=n.slice();p[c]=u;const d=p.map(v=>-v);d[inset]=0;return [p,d];
    }),n);
  }
  for(const x of [-1,1]) for(const y of [-1,1]) for(const z of [-1,1]) {
    const p=[x,y,z];add([0,1,2].map(a=>[p,p.map((v,i)=>i===a?0:-v)]),p);
  }
  return new Float32Array(out);
}

// 3 x 2 x 3 probes/floor. Cache the deterministic bake across roster changes.
// Each sample stores RGB diffuse irradiance plus a dominant direction moment.
const grids = [[-4.8,0,4.8],[.48,2.48],[-2.55,0,2.55]];
const probeCache = new Map();
function rayBox(p,d,centre,size) {
  let from=.025,to=.96;
  for(let i=0;i<3;i++) {
    const o=p[i]-centre[i];
    if(Math.abs(d[i])<1e-6) {if(Math.abs(o)>size[i]) return false;continue;}
    const a=(-size[i]-o)/d[i],b=(size[i]-o)/d[i];
    from=Math.max(from,Math.min(a,b));to=Math.min(to,Math.max(a,b));
    if(from>to) return false;
  }
  return true;
}
function bakeIrradiance(tier,sources,occluders) {
  if(probeCache.has(tier)) return probeCache.get(tier);
  const data=[];
  for(const z of grids[2]) for(const y of grids[1]) for(const x of grids[0]) {
    const p=[x,y,z], rgb=mul(palette[tier].lamp,.055), dir=[0,0,0];let energy=0;
    for(const [l,c,w] of sources) {
      const d=l.map((v,i)=>v-p[i]), r=Math.hypot(...d);
      const visibility=occluders.some(([o,b])=>rayBox(p,d,o,b))?.16:1;
      const e=w*visibility/(1+r*r*.67);
      for(let i=0;i<3;i++){rgb[i]+=c[i]*e;dir[i]+=d[i]/Math.max(r,.01)*e;}
      energy+=e;
    }
    data.push(...rgb,0,...dir.map(v=>v/Math.max(.01,energy)),0);
  }
  const baked=new Float32Array(data);probeCache.set(tier,baked);return baked;
}

// Model instances are 4 vec4s: translation/level, scale/surface kind,
// cos(yaw)/sin(yaw)/variant/seed and linear RGB tint/emission multiplier.
export const MODEL_INSTANCE_FLOATS = 16;
const WHITE=[1,1,1];
const finish = {
  penthouse: {tint:[1.55,1.09,.75], light:1.75, bounce:1.18},
  middle: {tint:[.91,1.06,1.30], light:1.32, bounce:1},
  cron: {tint:[.89,.87,1.18], light:.46, bounce:.57},
};
const WALK=.24;
const modelsToArrays = models => new Map([...models].map(([id,data])=>[id,new Float32Array(data)]));
function instance(models,id,p,scale,yaw,floor,{kind=M.metal,tint=WHITE,emission=1,variant=0,seed=0}={}) {
  if(!models.has(id))models.set(id,[]);
  models.get(id).push(...p,floor,...scale,kind,Math.cos(yaw),Math.sin(yaw),variant,seed,...tint,emission);
}
const box=(data,p,s,c,m,e=0,floor=-1,variant=0,b=.05,seed=0)=>data.push(...p,floor,...s,m,...c,e,b,variant,seed,0);

export function buildCity(models) {
  const boxes=[], batches=new Map();
  // Two indexed GLBs add detailed silhouettes/windows in the near ring; far
  // buildings keep the cheap shader-window LOD and share the same distance fog.
  for(let ring=0;ring<3;ring++) {
    const n=42+ring*12, r=31+ring*23;
    for(let i=0;i<n;i++) {
      const seed=i+1+ring*173, a=(i+hash(seed)*.57)/n*Math.PI*2;
      const R=r+hash(seed+1)*10, x=Math.cos(a)*R, z=Math.sin(a)*R;
      const width=1.30+hash(seed+7)*2.5, deep=1.2+hash(seed+20)*2.3;
      const h=5+hash(seed+8)**1.2*(24+ring*10), base=-6-ring*1.2;
      const shade=.52+hash(seed+5)*1.1, colour=mul([.023,.034,.069],shade);
      if(ring===0 && i%2===0) {
        const id=i%4===0?'skyline-block-a':'skyline-block-b', {bounds}=models.get(id);
        const [w,y,d]=bounds[1].map((v,k)=>v-bounds[0][k]);
        instance(batches,id,[x,base,z],[2*width/w,(h+1.3)/y,2*deep/d],0,-1,
          {kind:M.cityModel,tint:mul([.63,.75,1.21],shade),emission:.72+hash(seed+4)*.55});
      } else {
        box(boxes,[x,base+h*.5,z],[width,h*.5,deep],colour,M.city,0,-1,ring,.14,seed);
        if(hash(seed+10)>.47) {
          box(boxes,[x,base+h+.65,z],[width*.76,.65,deep*.75],mul(colour,1.22),M.city,0,-1,ring,.16,seed+1);
          if(hash(seed+12)>.56) {
            box(boxes,[x,base+h+2.1,z],[.045,1.35,.045],colour,M.metal,0,-1,0,.016);
            box(boxes,[x,base+h+3.43,z],[.10,.10,.10],[1,.055,.036],M.lamp,1.2);
          }
        }
      }
    }
  }
  box(boxes,[0,-6.65,0],[125,.35,125],[.013,.019,.033],M.paving,0,-1,0,.10);
  return {boxes:new Float32Array(boxes),models:modelsToArrays(batches)};
}

// Exactly one pair of rows drives furniture and occupied-agent focus anchors.
// The server row shifts inward to leave a dedicated service aisle behind it.
export function deskAnchor(seat,tier) {
  const back=seat<DESKS_PER_FLOOR/2;
  return {x:(seat%6-2.5)*1.835,z:back?(tier==='cron'?-.82:-2):(tier==='cron'?2.26:2.04),sign:back?1:-1};
}

export function buildTower(layout) {
  const shell=[], models=new Map(), probes=[], desks=new Map(), avatars=new Map(), occluders=[];
  const labels=floorDirectory(layout).map(f=>({...f,anchor:[6.19,f.index*LEVEL+.21,3.79]}));
  box(shell,[0,-2.94,-.65],[5.83,2.72,2.94],[.013,.018,.029],M.glass,0,-1,1,.13);
  for(let i=0;i<11;i++) {
    const x=(i-5)*1.07;
    box(shell,[x,-2.98,2.32],[.026,2.66,.049],black,M.metal,0,-1,0,.017);
    box(shell,[x+.15,-1.33,2.365],[.145,.033,.014],[.28,.40,.48],M.lamp,.31,-1,0,.010);
  }
  box(shell,[0,-.41,0],[6.53,.17,3.82],black,M.film,0,-1,1,.075);
  for(const x of [-6.10,6.10]) box(shell,[x,-2.92,3.56],[.10,2.77,.10],black,M.metal,0,-1,0,.045);
  layout.floors.forEach(({tier,seats},i)=>{
    const y=i*LEVEL, top=i===layout.floors.length-1, p=palette[tier], mood=finish[tier], occupied=seats.some(Boolean);
    const lights=[], blockers=[];
    const blockPick=(point,half)=>occluders.push({point,half});
    blockPick([0,y+.04,0],[6.10,.15,3.70]);
    if(top)blockPick([0,y+3.59,-1.91],[6.10,.12,1.78]);
    const add=(x,dy,z,s,c,m,e=0,v=0,b=.045,seed=0)=>box(shell,[x,y+dy,z],s,c,m,e,i,v,b,seed);
    const place=(id,x,dy,z,scale=[1,1,1],yaw=0,params={})=>instance(models,id,[x,y+dy,z],scale,yaw,i,{
      tint:mood.tint,emission:mood.light,...params,
    });
    const light=(x,dy,z,c,power)=>lights.push([[x,dy,z],c,power*mood.bounce]);

    place('floor-slab',0,WALK,0,[1.076,1.12,1.076],0,{kind:M.floor,variant:i*.17});
    add(0,.024,3.77,[6.23,.012,.016],p.signature,M.lamp,tier==='cron'?.66:1.19,0,.008);
    for(const x of [-4.53,-1.51,1.51,4.53]) {
      place('wall-panel',x,WALK,-3.65,[1,1.105,1],0,{emission:tier==='cron'?.47:.63});
      // The probe bake blocks against the opaque sill/lintel, not the glazing gaps.
      blockers.push([[x,WALK+.32,-3.65],[1.5,.32,.12]],[[x,3.17,-3.65],[1.5,.17,.12]]);
    }
    // The front and forward side bays remain open for the camera/shafts.
    for(const side of [-1,1]) {
      place('wall-panel',side*6.2,WALK,-2.0,[1,1.105,1],-side*Math.PI/2,{emission:.54*mood.light});
      add(side*6.20,1.73,3.55,[.07,1.54,.072],trim,M.film,0,i*.19,.024);
      add(side*6.216,1.73,3.631,[.025,1.49,.009],p.signature,M.lamp,.44*mood.bounce,0,.006);
      add(side*6.20,3.29,.16,[.084,.063,3.57],trim,M.film,0,i*.19,.031);
    }
    place('elevator-core',0,WALK,-2.95,[.94,.99,.37]);
    blockers.push([[-.67,1.62,-3.00],[.77,1.36,.23]]);
    add(0,3.294,3.38,[6.16,.095,.122],black,M.metal);
    add(0,3.27,3.506,[6.03,.021,.025],trim,M.film,0,.50,.012);
    for(const x of [-4.68,-2.34,0,2.34,4.68]) {
      add(x,3.28,0,[.057,.075,3.46],black,M.metal);
      const front=tier==='cron'?[.35]:[-1.48,1.48];
      if(x!==0 && (tier!=='cron'||Math.abs(x)>3)) for(const z of front) {
        place('ceiling-light',x,3.28,z,[.89,1,1],Math.PI/2);
        light(x,2.97,z,p.lamp,tier==='penthouse'?.85:.65);
      }
    }
    if(occupied && tier==='cron') {
      // Visible side banks frame the cutaway, while the rear bank leaves an elevator aisle.
      for(const [x,z,yaw] of [[-3.3,-2.56,.1],[-2.24,-2.56,.1],[2.24,-2.56,-.1],[3.3,-2.56,-.1],
        [-5.55,0,.29],[-5.55,1.07,.29],[5.55,0,-.29],[5.55,1.07,-.29]]) {
        place('server-rack',x,WALK,z,[1.11,1.15,.98],yaw,{emission:1.30,tint:[.95,1.04,1.35]});
        blockers.push([[x,1.41,z],[.38,1.17,.41]]);light(x,1.22,z+.49,p.screen,.23);
      }
    }
    const plant=(x,z,size,yaw)=>{
      place('planter',x,WALK,z,[size,size,size],yaw);
      place('office-plant',x,WALK+.345*size,z,[size,size,size],yaw,{tint:[1.03,1.1,.92]});
    };
    if(occupied && tier==='middle') for(const x of [-5.52,5.52]) plant(x,.15,.95,x>0?1.2:0);
    if(top) {
      // Partial roof is the same slab, not a second greybox floor. The near
      // half stays open so the lounge and upper desk row read from above.
      place('floor-slab',0,3.62,-1.91,[1.073,.88,.53],0,{variant:.78});
      add(0,3.49,-.04,[6.30,.012,.016],p.signature,M.lamp,.68,0,.007);
      add(-2.54,3.90,-1.78,[1.52,.24,.63],black,M.metal,0,0,.11);
      add(-2.54,4.17,-1.78,[1.57,.06,.66],trim,M.film,0,.64,.045);
      for(let f=0;f<8;f++) add(-3.87+f*.38,4.232,-1.78,[.067,.020,.49],black,M.metal);
      add(3.65,4.14,-2.30,[.55,.375,.59],p.stone,M.metal);
      add(3.65,4.95,-2.30,[.042,.52,.042],trim,M.metal,0,0,.018);
      add(3.65,5.49,-2.30,[.089,.085,.089],[1,.09,.045],M.lamp,1.25,0,.026);
    }
    if(occupied && tier==='penthouse') {
      // Give the occupied lounge a clear silhouette at the cut edge.
      place('sofa',.89,WALK,3.14,[1.02,1.06,.71],.13,{kind:M.cloth,tint:[2.24,1.18,.91]});
      place('sofa',-4.18,WALK,-.01,[1.04,1.08,.99],1.12,{kind:M.cloth,tint:[2.24,1.18,.91]});
      light(1.05,1.60,3.38,p.lamp,.39);
      plant(-5.31,.48,1.38,.42);plant(5.31,-.48,1.38,-.75);
      place('ceiling-light',0,3.29,-.63,[1.35,.87,1.26],0,{emission:2.1});
      light(0,2.93,-.63,p.lamp,1.22);
    }
    for(let s=0;s<DESKS_PER_FLOOR;s++) {
      const agent=seats[s];if(!agent)continue;
      const {x,z,sign}=deskAnchor(s,tier), yaw=sign===1?0:Math.PI;
      const at=(id,dx,dy,dz,scale,turn=0,style)=>place(id,x+dx*sign,dy,z+dz*sign,scale,yaw+turn,{seed:s,...style});
      const parts=[];
      const avatar=(dx,dy,off,half,c,m,bevel=.06)=>{
        const point=[x+dx,y+dy,z+off*sign];
        add(point[0],dy,point[2],half,c,m,0,s,bevel,s);
        parts.push({point,half,bevel});
      };
      const exec=tier==='penthouse' && (s===2||s===3);
      const top=WALK+(exec?.80:.76);
      at(exec?'exec-desk':'desk',0,WALK,0,exec?[.765,1,.88]:[1.025,1,1.21]);
      at('chair',0,WALK,.70,[.94,.84,.92],0,{kind:M.cloth});
      blockPick([x,y+top-.025,z],[.66,.038,.385]);
      blockPick([x,y+top+.27,z-.265*sign],[.28,.17,.043]);
      const display=['working','thinking','active','running'].includes(agent.status)?2.45:1.77;
      at('monitor',0,top,-.265,[1.05,1.04,.91],0,{kind:M.screen,emission:display*(tier==='cron'?.72:1)});
      at('keyboard',0,top,.16,[1,1,1]);
      if(tier!=='cron') {
        at('desk-lamp',-.49,top,-.21,[.96,1,.93],0,{emission:tier==='penthouse'?1.42:.84});
        at('mug',.47,top,-.14,[1,1,1],(s%3-1)*.75);
        if(s%3!==2 || exec) at('papers',.43,top,.173,[1,1,1],(s%3-1)*.13);
        light(x-.49*sign,top+.36,z-.07*sign,p.lamp,.09);
      }
      light(x,top+.32,z-.17*sign,p.screen,.053);
      const seed=idHash(agent.id), suit=shades[seed%shades.length];
      avatar(0,.799,.59,[.16,.19,.11],suit,M.cloth);
      avatar(0,1.052,.59,[.191,.177,.104],suit,M.cloth,.074);
      avatar(0,1.324,.57,[.107,.138,.102],[.42,.25,.145],M.skin,.075);
      avatar(0,1.418,.59,[.110,.065,.100],mul(black,.85),M.cloth,.049);
      for(const side of [-1,1]) {
        avatar(.185*side,top+.09,.40,[.064,.094,.121],suit,M.cloth);
        avatar(.16*side,top+.039,.26,[.04,.037,.072],[.42,.25,.145],M.skin,.035);
      }
      desks.set(agent.id,[x,y+1.19,z+.16*sign]);
      avatars.set(agent.id,{parts,anchor:[x,y+1.54,z+.57*sign],focus:[x,y+1.11,z+.45*sign]});
    }
    for(const side of [-1,1]) for (const z of [-2.72,2.9]) light(side*5.1,.75,z,p.signature,.18);
    light(-3,2.4,3.65,[.38,.57,1],.36);
    probes.push(bakeIrradiance(tier,lights,blockers));
  });
  const coefficients=new Float32Array(probes.length*18*8);
  probes.forEach((p,i)=>coefficients.set(p,i*p.length));
  return {shell:new Float32Array(shell),models:modelsToArrays(models),coefficients,desks,avatars,occluders,labels};
}
