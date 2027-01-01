import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutAgents,tierOf,floorDirectory,terminalSessionId} from './layout.mjs';
const agent=(id,kind='subagent',platform='cli')=>({id,kind,platform});
const tiers=l=>l.floors.map(f=>f.tier);
const places=l=>Object.fromEntries(l.floors.flatMap(f=>f.seats.map((a,seat)=>a&&[a.id,`${f.tier}/${f.level}/${seat}`]).filter(Boolean)));
test('empty keeps only penthouse',()=>assert.deepEqual(tiers(layoutAgents([])),['penthouse']));
test('cron precedence and lowest floor',()=>{const x=agent('cron_x','voice');assert.equal(tierOf(x),'cron');assert.deepEqual(tiers(layoutAgents([x])),['cron','penthouse']);});
test('13 subagents need two middle floors',()=>assert.deepEqual(tiers(layoutAgents(Array.from({length:13},(_,i)=>agent(`s${i}`)))),['middle','middle','penthouse']));
test('CLI overflow joins middle, penthouse capped',()=>{const l=layoutAgents(Array.from({length:14},(_,i)=>agent(`m${i}`,'main')));assert.deepEqual(tiers(l),['middle','penthouse']);assert.equal(l.floors[0].seats.filter(Boolean).length,2);assert.equal(l.floors[1].seats.filter(Boolean).length,12);});
test('mixed tiers including voice and remote main',()=>{const l=layoutAgents([agent('cron_a','main'),agent('s','background'),agent('t','main','telegram'),agent('v','voice'),agent('c','main')]);assert.deepEqual(tiers(l),['cron','middle','penthouse']);assert.deepEqual(l.floors.map(f=>f.seats.filter(Boolean).length),[1,2,2]);});
test('stable seats on reordered polls and additions',()=>{let a=Array.from({length:14},(_,i)=>agent(`s${i}`));let first=layoutAgents(a), second=layoutAgents([...a].reverse(),first);assert.deepEqual(places(second),places(first));let next=layoutAgents([agent('aaa'),...a.slice(1)],second);for(const x of a.slice(1)) assert.equal(places(next)[x.id],places(first)[x.id]);});
test('floor contraction preserves valid seats and never loses agents',()=>{let a=Array.from({length:13},(_,i)=>agent(`x${i}`));let first=layoutAgents(a);let next=layoutAgents(a.slice(1),first);assert.equal(next.floors.length,2);assert.equal(Object.keys(places(next)).length,12);});
test('penthouse remains stable when an earlier ID arrives',()=>{let a=Array.from({length:12},(_,i)=>agent(`z${i}`,'main'));let first=layoutAgents(a),next=layoutAgents([agent('a','main'),...a],first);for(const x of a)assert.equal(places(next)[x.id],places(first)[x.id]);assert.match(places(next).a,/^middle/);});
test('floor directory is stable across reordered polls and names the physical stack',()=>{
  const roster=[agent('hermes:cron_one','main'),agent('codex:worker'),agent('hermes:cli','main')];
  const first=layoutAgents(roster), second=layoutAgents([...roster].reverse(),first);
  assert.deepEqual(floorDirectory(second),floorDirectory(first));
  assert.deepEqual(floorDirectory(first).map(f=>[f.id,f.name,f.occupied]),[
    ['cron:0','CRON - FLOOR 1',1],['middle:0','SUBAGENTS - FLOOR 2',1],['penthouse:0','PENTHOUSE',1],
  ]);
  assert.deepEqual(floorDirectory(layoutAgents([],first)).map(f=>[f.id,f.name,f.occupied]),[['penthouse:0','PENTHOUSE',0]]);
});
test('terminal attach uses exact Hermes IDs and skips focus-only agents',()=>{
  assert.equal(terminalSessionId({id:'hermes:session_1',provider:'hermes'}),'session_1');
  assert.equal(terminalSessionId({id:'session_1'}),'session_1');
  assert.equal(terminalSessionId({id:'hermes:display',session_id:'actual-native-id'}),'actual-native-id');
  assert.equal(terminalSessionId({id:'codex:session_1',provider:'codex'}),null);
  assert.equal(terminalSessionId({id:'hermes:offline',terminal_available:false}),null);
  assert.equal(terminalSessionId({id:'hermes:bad/id'}),null);
});
