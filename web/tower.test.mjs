import assert from 'node:assert/strict';
import test from 'node:test';
import {layoutAgents} from './layout.mjs';
import {buildTower,chamferMesh,deskAnchor,DESKS_PER_FLOOR_PLACEHOLDER,LEVEL,M} from './tower-scene.mjs';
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
  const materialRows=rows(scene.shell);
  for(const [index,floor] of layout.floors.entries()) {
    const probe=scene.coefficients.subarray(index*18*8,(index+1)*18*8);
    assert.ok(probe.some(x=>x>.05));
    assert.equal(materialRows.filter(r=>r[3]===index && r[7]===M.floor).length,1);
    assert.equal(materialRows.filter(r=>r[3]===index && r[7]===M.screen).length,12);
    for(const [seat,agent] of floor.seats.entries()) if(agent) {
      assert.deepEqual(scene.desks.get(agent.id),[(seat%6-2.5)*1.835,index*LEVEL+1.19,seat<6?-2+.16:2.04-.16]);
    }
  }
  assert.ok(rows(scene.city).filter(r=>r[7]===M.city).length>130);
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
