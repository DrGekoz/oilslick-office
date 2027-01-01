import {layoutAgents} from './layout.mjs';
import {createTower} from './tower.mjs';
const panel=document.createElement('section');panel.className='tower-panel panel';panel.setAttribute('aria-label','3D office tower');
panel.innerHTML='<div class="panel-head"><div><p class="eyebrow">LIVE TOWER / GREYBOX</p><h2>Office tower</h2></div><span class="tower-hint">Drag to orbit · Scroll to zoom</span></div><div class="tower-stage"><canvas aria-label="Cutaway tower showing live agents"></canvas><p class="tower-status" role="status">Starting WebGPU…</p></div>';
document.querySelector('main').insertBefore(panel,document.querySelector('main > .panel'));
const status=panel.querySelector('.tower-status'),canvas=panel.querySelector('canvas');
let layout=layoutAgents([]), renderer=null;
try { renderer=await createTower(canvas,text=>{status.textContent=text;status.hidden=false});renderer.update(layout);status.hidden=true; }
catch(e){console.error('Tower:',e);status.textContent=e.message;}
async function poll(){
 try{const r=await fetch('/api/office',{cache:'no-store',signal:AbortSignal.timeout(9000)});if(!r.ok)throw new Error(`HTTP ${r.status}`);const data=await r.json();if(!data.ok)throw new Error(data.error||'Pixel office unreachable');layout=layoutAgents(Array.isArray(data.agents)?data.agents:[],layout);}
 catch(e){layout=layoutAgents([],layout);}
 if(renderer)renderer.update(layout);
 setTimeout(poll,2000);
}
poll();
