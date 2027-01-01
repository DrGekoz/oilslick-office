import assert from 'node:assert/strict';
import test from 'node:test';
import {layoutAgents} from './layout.mjs';
import {buildTower,chamferMesh,deskAnchor,MODEL_INSTANCE_FLOATS,LEVEL,M} from './tower-scene.mjs';
import {QUALITY,chooseAA,rasterSize,pickAvatar,TOUR_IDLE_MS,tourStep,floorBand} from './tower.mjs';

const rows = buffer => Array.from({length:buffer.length/16},(_,i)=>buffer.subarray(i*16,i*16+16));

test('tour motion has the prescribed speed and bounds',()=>{
  assert.equal(TOUR_IDLE_MS,22000);assert.equal(tourStep(1,0,1000).yaw,1.06);
  for(let t=0;t<200000;t+=1000){const s=tourStep(0,t,16);assert.ok(s.pitch>=.16-1e-10&&s.pitch<=.30+1e-10);assert.ok(s.zoom>=1&&s.zoom<=1.06);}
});
test('floor focus centres complete tier bands by physical index',()=>{
  const floors=[{tier:'cron'},{tier:'cron'},{tier:'middle'},{tier:'penthouse'}];
  assert.deepEqual(floorBand(floors,'cron'),{centre:[0,LEVEL*.5+1.22,0],height:LEVEL*2});
  assert.deepEqual(floorBand(floors,'penthouse'),{centre:[0,3*LEVEL+1.22,0],height:LEVEL});
  assert.equal(floorBand(floors,'missing'),null);
});

test('chamfer triangles have outward unit normals',()=>{
  const b=chamferMesh();assert.equal(b.length/27,44);
  for(let i=0;i<b.length;i+=27) {
    const p=[0,9,18].map(j=>[0,1,2].map(k=>b[i+j+k]+.25*b[i+j+k+3]));
    const [u,v]=p.slice(1).map(q=>q.map((x,k)=>x-p[0][k]));
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const normal=b.subarray(i+6,i+9);
    assert.ok(n.reduce((d,x,k)=>d+x*normal[k],0)>0);
    assert.ok(Math.abs(Math.hypot(...normal)-1)<1e-6);
  }
});

test('100 occupied desks have exact floor probes and autofocus points',()=>{
  const inputs=Array.from({length:100},(_,i)=>i<12?{id:`cron_${i}`}:
    i>=88?{id:`main_${i}`,kind:'main',platform:'cli'}:{id:`sub_${i}`,kind:'subagent'});
  const layout=layoutAgents(inputs);assert.equal(layout.floors.length,9);
  const scene=buildTower(layout);
  assert.equal(scene.desks.size,100);assert.equal(scene.coefficients.length,9*18*8);
  assert.ok(scene.coefficients.every(Number.isFinite));
  for(const [index,floor] of layout.floors.entries()) {
    const probe=scene.coefficients.subarray(index*18*8,(index+1)*18*8);
    assert.ok(probe.some(x=>x>.05));
    const forFloor=id=>rows(scene.models.get(id)??[]).filter(r=>r[3]===index);
    assert.equal(forFloor('floor-slab').filter(r=>r[7]===M.floor).length,1);
    const occupied=floor.seats.filter(Boolean).length;
    assert.equal(forFloor('monitor').filter(r=>r[7]===M.screen).length,occupied);
    assert.equal(forFloor('desk').length+forFloor('exec-desk').length,occupied);
    for(const [seat,agent] of floor.seats.entries()) if(agent) {
      const {x,z,sign}=deskAnchor(seat,floor.tier);
      assert.deepEqual(scene.desks.get(agent.id),[x,index*LEVEL+1.19,z+.16*sign]);
    }
  }
  assert.equal(scene.models.get('monitor').length/MODEL_INSTANCE_FLOATS,100);
  assert.equal(scene.desks.get('not-in-roster'),undefined);
});

test('occupied desks face the monitor in both rows and pick at the seated torso, not placeholder geometry',()=>{
  const agents=Array.from({length:12},(_,i)=>({id:`seat-${i}`,label:`Agent ${i}`,status:'working'}));
  agents[0].activity='tool_use';agents[1].status='gone';agents[2].status='done';
  const layout=layoutAgents(agents),scene=buildTower(layout);
  assert.equal(scene.avatars.size,10);assert.ok(rows(scene.shell).every(r=>r[7]!==M.skin));
  assert.equal(scene.avatars.get('seat-0').clip,'stir');
  for(const [seat,agent] of layout.floors[0].seats.entries()) {
    const a=scene.avatars.get(agent.id);
    if(['done','gone'].includes(agent.status)){assert.equal(a,undefined);continue;}
    const {x,z,sign}=deskAnchor(seat,'middle');
    assert.equal(a.facing,-sign);assert.equal(a.label,agent.label);assert.equal(a.floor,0);
    assert.equal(a.hips[0],x);assert.ok(Math.abs(a.hips[2]-z-.70*sign)<.1);
    assert.ok(a.hips[1]>.24+.42&&a.hips[1]<1);
    assert.equal(pickAvatar([x,a.focus[1],z+1.1*sign],[0,0,-sign],scene.avatars,scene.occluders),agent.id);
  }
});

test('empty roster retains an unfurnished penthouse and no fake focus point',()=>{
  const input=layoutAgents([]);const scene=buildTower(input);
  assert.deepEqual(input.floors.map(x=>x.tier),['penthouse']);
  assert.equal(scene.desks.size,0);assert.equal(scene.coefficients.length,18*8);
  assert.ok(rows(scene.shell).every(r=>r[7]!==M.skin));
  assert.ok(scene.models.has('floor-slab'));
  for(const id of ['desk','exec-desk','chair','monitor','keyboard','desk-lamp','papers','mug','sofa','planter','office-plant']) {
    assert.equal(scene.models.has(id),false,`${id} must not be placed on an empty floor`);
  }
});

test('each higher preset increases every quality budget and high starts at native scale',()=>{
  assert.equal(QUALITY.high[0],1);
  for(let i=0;i<QUALITY.high.length;i++)assert.ok(QUALITY.high[i]>QUALITY.medium[i]&&QUALITY.medium[i]>QUALITY.low[i]);
});

test('AA uses real supersampled targets and honours the adapter cap',()=>{
  assert.equal(chooseAA('high',undefined),4);
  assert.equal(chooseAA('medium',undefined),2);
  assert.equal(chooseAA('high',0),0);
  assert.equal(chooseAA('high',3),4);
  const sizes=[0,2,4].map(mode=>rasterSize(2560,1402,'high',mode));
  assert.deepEqual(sizes.map(({W,H})=>[W,H]),[[2560,1402],[3620,1982],[5120,2804]]);
  assert.equal(rasterSize(2560,1402,'high',4,4096).W,4096);
});

test('ray picking respects chamfered avatar silhouettes, nearest hit and occluders',()=>{
  const part=z=>({point:[0,0,z],half:[1,1,1],bevel:.5});
  const avatars=new Map([['rear',{parts:[part(0)]}],['front',{parts:[part(3)]}]]);
  assert.equal(pickAvatar([0,0,10],[0,0,-1],avatars),'front');
  assert.equal(pickAvatar([.97,.97,10],[0,0,-1],avatars),null);
  assert.equal(pickAvatar([0,0,10],[0,0,-1],avatars,[{point:[0,0,6],half:[1,1,.1]}]),null);
});

test('an empty penthouse above occupied floors has a world label, slab and no stations',()=>{
  const scene=buildTower(layoutAgents([{id:'cron_1'},{id:'worker',kind:'subagent'}]));
  assert.deepEqual(scene.labels.map(({name,occupied})=>[name,occupied]),[['CRON - FLOOR 1',1],['SUBAGENTS - FLOOR 2',1],['PENTHOUSE',0]]);
  assert.equal(scene.avatars.size,2);
  for(const id of ['desk','exec-desk','chair','monitor','sofa','planter'])assert.ok(rows(scene.models.get(id)??[]).every(r=>r[3]!==2));
  assert.ok(rows(scene.models.get('floor-slab')).some(r=>r[3]===2));
});
