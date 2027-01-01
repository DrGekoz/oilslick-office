import assert from 'node:assert/strict';
import test from 'node:test';
import {layoutAgents,DESKS_PER_FLOOR} from './layout.mjs';
import {buildTower,chamferMesh,deskAnchor,MODEL_INSTANCE_FLOATS,LEVEL,M} from './tower-scene.mjs';
import {QUALITY} from './tower.mjs';

const rows = buffer => Array.from({length:buffer.length/16},(_,i)=>buffer.subarray(i*16,i*16+16));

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
    assert.equal(forFloor('monitor').filter(r=>r[7]===M.screen).length,DESKS_PER_FLOOR);
    assert.equal(forFloor('desk').length+forFloor('exec-desk').length,DESKS_PER_FLOOR);
    for(const [seat,agent] of floor.seats.entries()) if(agent) {
      const {x,z,sign}=deskAnchor(seat,floor.tier);
      assert.deepEqual(scene.desks.get(agent.id),[x,index*LEVEL+1.19,z+.16*sign]);
    }
  }
  assert.equal(scene.models.get('monitor').length/MODEL_INSTANCE_FLOATS,9*DESKS_PER_FLOOR);
  assert.equal(scene.desks.get('not-in-roster'),undefined);
});

test('empty roster retains only the penthouse and no fake focus point',()=>{
  const input=layoutAgents([]);const scene=buildTower(input);
  assert.deepEqual(input.floors.map(x=>x.tier),['penthouse']);
  assert.equal(scene.desks.size,0);assert.equal(scene.coefficients.length,18*8);
  assert.ok(rows(scene.shell).every(r=>r[7]!==M.skin));
});

test('each higher preset increases every quality budget and high is native',()=>{
  assert.equal(QUALITY.high[0],1);
  for(let i=0;i<QUALITY.high.length;i++)assert.ok(QUALITY.high[i]>QUALITY.medium[i]&&QUALITY.medium[i]>QUALITY.low[i]);
});
