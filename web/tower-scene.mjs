// Procedural cutaway kit. Layout and live identities still come from layout.mjs.
export const LEVEL = 3.55;
export const SUN = [-.57, .47, .673]; // points toward the exterior key
export const M = { stone: 0, floor: 1, film: 2, metal: 3, cloth: 4, wood: 5,
  lamp: 6, screen: 7, city: 8, glass: 9, skin: 10, paving: 11 };
const palette = {
  penthouse: {stone:[.043,.029,.028], floor:[.033,.024,.028], fabric:[.088,.033,.025], wood:[.20,.077,.032], signature:[1,.42,.16], lamp:[1,.61,.34], screen:[.37,.83,.91], core:[.115,.063,.034]},
  middle: {stone:[.025,.042,.063], floor:[.020,.032,.053], fabric:[.026,.060,.091], wood:[.065,.097,.115], signature:[.22,.61,1], lamp:[.56,.74,1], screen:[.15,.66,1], core:[.037,.082,.105]},
  cron: {stone:[.020,.021,.034], floor:[.022,.025,.040], fabric:[.030,.034,.047], wood:[.060,.074,.095], signature:[.56,.29,1], lamp:[.68,.57,1], screen:[.15,1,.50], core:[.045,.045,.078]},
};
const black = [.023,.030,.044], bezel = [.006,.010,.018], trim = [.18,.20,.24];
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

export function buildTower(layout) {
  const shell=[], city=[], probes=[], desks=new Map();
  // Instance vec4s: centre + floor, half extents + material, linear RGB + emission,
  // bevel + variant + local facades ID + reserved.
  const box=(data,p,s,c,m,e=0,floor=-1,variant=0,b=.05,seed=0)=>data.push(...p,floor,...s,m,...c,e,b,variant,seed,0);
  const skyline=(p,s,c,m,v,b=.08,seed=0)=>box(city,p,s,c,m,0,-1,v,b,seed);
  // Multiple rings prevent the backdrop vanishing as the tower is orbited.
  for(let ring=0;ring<3;ring++) {
    const n=42+ring*12, r=31+ring*23;
    for(let i=0;i<n;i++){
      const seed=i+1+ring*173, a=(i+hash(seed)*.57)/n*Math.PI*2;
      const R=r+hash(seed+1)*10, x=Math.cos(a)*R, z=Math.sin(a)*R;
      const width=1.3+hash(seed+7)*2.5, deep=1.2+hash(seed+20)*2.3;
      const h=5+hash(seed+8)**1.2*(24+ring*10), base=-6-ring*1.2;
      const colour=mul([.023,.034,.069],.52+hash(seed+5)*1.1);
      skyline([x,base+h*.5,z],[width,h*.5,deep],colour,M.city,ring,.14,seed);
      if(hash(seed+10)>.47) {
        skyline([x,base+h+.65,z],[width*.76,.65,deep*.75],mul(colour,1.22),M.city,ring,.16,seed+1);
        if(hash(seed+12)>.56) {
          skyline([x,base+h+2.1,z],[.045,1.35,.045],colour,M.metal,0,.016);
          box(city,[x,base+h+3.43,z],[.10,.10,.10],[1,.055,.036],M.lamp,1.2);
        }
      }
    }
  }
  skyline([0,-6.65,0],[125,.35,125],[.013,.019,.033],M.paving,0,.10);
  box(shell,[0,-2.94,-.65],[5.83,2.72,2.94],[.013,.018,.029],M.glass,0,-1,1,.13);
  for(let i=0;i<11;i++) {
    const x=(i-5)*1.07;
    box(shell,[x,-2.98,2.32],[.026,2.66,.049],black,M.metal,0,-1,0,.017);
    box(shell,[x+.15,-1.33,2.365],[.145,.033,.014],[.28,.40,.48],M.lamp,.31,-1,0,.010);
  }
  box(shell,[0,-.41,0],[6.53,.17,3.82],black,M.film,0,-1,1,.075);
  for(const x of [-6.10,6.10]) box(shell,[x,-2.92,3.56],[.10,2.77,.10],black,M.metal,0,-1,0,.045);
  layout.floors.forEach(({tier,seats},i)=>{
    const y=i*LEVEL, top=i===layout.floors.length-1, p=palette[tier];
    const lights=[], blockers=[];
    const add=(x,dy,z,s,c,m,e=0,v=0,b=.045,seed=0)=>box(shell,[x,y+dy,z],s,c,m,e,i,v,b,seed);
    const wall=(x,dy,z,s,c,m=M.stone,v=0)=>{add(x,dy,z,s,c,m,0,v);blockers.push([[x,dy,z],s]);};
    const light=(x,dy,z,s,c,e,w=.28,v=0)=>{add(x,dy,z,s,c,M.lamp,e,v,.022);lights.push([[x,dy,z],c,w]);};
    // Ribbon laminated into a graphite structural slab, then inset black polished stone.
    add(0,0,0,[6.46,.19,3.78],p.stone,M.metal,0,0,.115);
    add(0,.205,0,[6.20,.039,3.56],p.floor,M.floor,0,0,.022);
    add(0,.07,3.772,[6.33,.075,.038],trim,M.film,0,i*.17,.018);
    add(0,.032,3.813,[6.24,.013,.016],p.signature,M.lamp,1.19,0,.008);
    add(0,-.218,3.52,[5.65,.031,.043],p.signature,M.lamp,.37,0,.015);
    // Back wall is alternately a dark mullioned curtainwall and an elevator core.
    wall(0,1.79,-3.58,[6.17,1.59,.10],mul(p.stone,.77),M.glass,1);
    for(let w=0;w<=12;w++) {
      const x=(w-6)*.99;
      add(x,1.78,-3.43,[.038,1.55,.062],black,M.metal);
      if(w<12) add(x+.49,1.78,-3.49,[.45,1.42,.019],mul(p.core,.58),M.glass,0,w%3);
    }
    for(const side of [-1,1]) {
      add(side*6.16,1.78,0,[.096,.043,3.55],black,M.metal);
      for(const z of [-3.53,-1.19,1.17,3.54]) {
        add(side*6.20,1.78,z,[.11,1.61,.09],trim,M.film,0,i*.19,.025);
        if(z>3) add(side*6.21,1.74,z+.096,[.03,1.48,.008],p.signature,M.lamp,.44,0,.006);
      }
      wall(side*6.19,.48,0,[.094,.26,3.52],p.stone);
      add(side*6.2,3.27,0,[.11,.09,3.53],trim,M.film,0,i*.19,.031);
    }
    wall(0,1.82,-3.10,[1.05,1.55,.34],p.core,M.metal);
    add(0,1.37,-2.737,[.67,1.10,.035],trim,M.film,0,.34,.034);
    for(const s of [-1,1]) add(s*.314,1.34,-2.692,[.303,1.02,.031],p.stone,M.metal);
    add(.81,1.46,-2.729,[.043,.14,.02],p.signature,M.lamp,1.6,0,.009);
    add(0,3.26,-3.29,[6.08,.10,.21],p.stone,M.metal);
    for(const x of [-4.47,-2.46,2.46,4.47]) {
      add(x,.83,-3.38,[.61,.19,.07],black,M.metal,0,0,.027);
      light(x,.89,-3.292,[.54,.026,.017],p.lamp,1.38,.18);
    }
    add(0,3.294,3.38,[6.16,.095,.122],black,M.metal);
    add(0,3.27,3.506,[6.03,.021,.025],trim,M.film,0,.50,.012);
    for(const x of [-4.68,-2.34,0,2.34,4.68]) {
      add(x,3.28,0,[.070,.10,3.46],black,M.metal);
      if(x!==0) {
        for(const z of [-1.52,1.52]) {
          add(x,3.14,z,[.135,.063,.57],black,M.metal);
          light(x,3.065,z,[.083,.017,.50],p.lamp,3.1,.63);
        }
      }
    }
    if(top) {
      add(0,3.54,-1.91,[6.43,.113,1.80],p.stone,M.metal,0,0,.125);
      add(0,3.58,-.105,[6.38,.038,.039],trim,M.film,0,.78,.025);
      add(0,3.557,-.068,[6.29,.012,.016],p.signature,M.lamp,.66,0,.007);
      add(-2.54,3.90,-1.78,[1.52,.24,.63],black,M.metal,0,0,.11);
      add(-2.54,4.17,-1.78,[1.57,.06,.66],trim,M.film,0,.64,.045);
      for(let f=0;f<8;f++) add(-3.87+f*.38,4.232,-1.78,[.067,.020,.49],black,M.metal);
      add(3.65,4.14,-2.30,[.55,.375,.59],p.stone,M.metal);
      add(3.65,4.95,-2.30,[.042,.52,.042],trim,M.metal,0,0,.018);
      add(3.65,5.49,-2.30,[.089,.085,.089],[1,.09,.045],M.lamp,1.25,0,.026);
    }
    for(let s=0;s<12;s++) {
      const agent=seats[s], x=(s%6-2.5)*1.835, back=s<6, z=back?-2.00:2.04, sign=back?1:-1;
      const d=(dy,off,sz,c,m,e=0,v=0,b=.033)=>add(x,dy,z+off*sign,sz,c,m,e,v,b,s);
      // Empty stations remain architectural furniture, never invented occupants.
      d(.83,0,[.695,.066,.49],p.wood,M.wood,0,s,.059);
      d(.784,-.443,[.691,.023,.033],trim,M.film,0,.1*s,.012);
      for(const dx of [-.56,.56]) {
        add(x+dx,.514,z,[.066,.30,.39],black,M.metal,0,0,.033);
        add(x+dx,.274,z,[.078,.029,.41],p.core,M.metal);
      }
      d(.92,-.26,[.15,.027,.122],trim,M.metal);
      d(1.03,-.29,[.043,.12,.037],black,M.metal);
      d(1.254,-.30,[.347,.222,.034],bezel,M.metal,0,0,.035);
      const sc=agent? (['working','thinking','active','running'].includes(agent.status)?p.screen:mul(p.screen,.63)):mul(p.screen,.73);
      d(1.263,-.261,[.315,.192,.010],sc,M.screen,agent?2.1:1.28,back?1:-1,.009);
      d(.915,.14,[.222,.018,.085],black,M.metal);
      add(x+.33,.923,z+.13*sign,[.049,.025,.073],bezel,M.metal,0,0,.020);
      if(s%3===0) {
        add(x-.49,1.04,z-.28*sign,[.056,.125,.056],trim,M.metal);
        add(x-.49,1.19,z-.27*sign,[.13,.042,.098],p.lamp,M.lamp,2.25,0,.040);
        lights.push([[x-.49,1.21,z-.27*sign],p.lamp,.115]);
      }
      lights.push([[x,1.28,z-.17*sign],p.screen,.053]);
      d(.54,.69,[.263,.055,.235],p.fabric,M.cloth,0,s,.075);
      d(.86,.88,[.247,.32,.079],p.fabric,M.cloth,0,s,.07);
      d(.385,.69,[.058,.12,.054],trim,M.metal);
      d(.261,.69,[.212,.023,.125],black,M.metal);
      if(agent) {
        const seed=idHash(agent.id), suit=shades[seed%shades.length];
        d(.74,.64,[.18,.19,.12],suit,M.cloth,0,seed%23,.06);
        d(1.035,.67,[.217,.185,.127],suit,M.cloth,0,seed%23,.083);
        d(1.328,.65,[.115,.139,.108],[.42,.25,.145],M.skin,0,0,.085);
        d(1.422,.68,[.117,.066,.105],mul(black,.85),M.cloth,0,0,.05);
        for(const side of [-1,1]) {
          add(x+.20*side,1.006,z+.45*sign,[.072,.103,.145],suit,M.cloth,0,0,.06);
          add(x+.18*side,.933,z+.30*sign,[.05,.042,.084],[.42,.25,.145],M.skin,0,0,.035);
        }
        desks.set(agent.id,[x,y+1.19,z+.16*sign]);
      }
    }
    // Tier-specific furniture is intentionally simple until the art pack lands.
    if(tier==='cron') for(const side of [-1,1]) for(const x of [2.08,3.04,4.00]) {
      wall(side*x,1.57,-2.97,[.39,1.27,.34],black,M.metal);
      for(let u=0;u<8;u++) {
        add(side*x,.52+u*.294,-2.59,[.342,.109,.042],p.core,M.metal);
        add(side*x-.17,.52+u*.294,-2.537,[.064,.022,.008],u%3?p.screen:p.signature,M.lamp,1.3,0,.005);
      }
    }
    if(tier==='penthouse') for(const side of [-1,1]) {
      add(4.88*side,.52,.00,[.435,.15,.67],p.fabric,M.cloth,0,0,.10);
      add(5.28*side,.79,.00,[.15,.30,.66],p.fabric,M.cloth,0,0,.11);
      add(3.89*side,.45,0,[.36,.066,.38],p.wood,M.wood,0,0,.063);
      add(3.89*side,.33,0,[.10,.094,.094],trim,M.film,0,0,.033);
    }
    if(tier==='middle') for(const side of [-1,1]) {
      add(side*4.55,.48,-3.07,[.69,.26,.34],p.core,M.metal,0,0,.056);
      add(side*4.55,.756,-3.07,[.71,.027,.35],p.wood,M.wood);
    }
    for(const side of [-1,1]) for (const z of [-2.72,2.9])
      lights.push([[side*5.1,.75,z],p.signature,.16]);
    lights.push([[-3,2.4,3.65],[.38,.57,1],.36]);
    probes.push(bakeIrradiance(tier,lights,blockers));
  });
  const coefficients=new Float32Array(probes.length*18*8);
  probes.forEach((p,i)=>coefficients.set(p,i*p.length));
  return {shell:new Float32Array(shell), city:new Float32Array(city), coefficients, desks};
}
