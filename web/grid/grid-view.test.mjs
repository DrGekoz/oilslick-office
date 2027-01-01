import test from 'node:test';
import assert from 'node:assert/strict';
import {rectStyle,cellTitle,neighbour} from './grid-view.mjs';
import {reconcileSessions} from './cell-terminal.mjs';
import {layoutFor} from './layouts.mjs';
test('rectangles convert to percentage styles',()=>assert.deepEqual(rectStyle({x:.25,y:.5,w:.25,h:.5}),{left:'25%',top:'50%',width:'25%',height:'50%'}));
test('cell title fallback',()=>{assert.equal(cellTitle({label:'Shell',preset:'terminal'}),'Shell');assert.equal(cellTitle({preset:'codex'}),'codex');assert.equal(cellTitle({}),'Terminal');});
test('directional neighbour respects geometry',()=>{const r=layoutFor(4).cells;assert.equal(neighbour(r,0,'ArrowRight'),1);assert.equal(neighbour(r,0,'ArrowDown'),2);assert.equal(neighbour(r,0,'ArrowLeft'),-1);});
test('reconciliation marks missing and dead sessions without mutating input',()=>{const w=[{cells:[{token:'a',label:'old'},{token:'b'},{token:'c'}]}];const out=reconcileSessions(w,[{token:'a',alive:true,label:'new',provider:'codex'},{token:'b',alive:false}]);assert.deepEqual(out[0].cells.map(c=>c.ended),[false,true,true]);assert.equal(out[0].cells[0].label,'new');assert.equal(w[0].cells[0].label,'old');});
