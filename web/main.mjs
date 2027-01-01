import {layoutAgents} from './layout.mjs';
import {createTower} from './tower.mjs';
const panel=document.createElement('section');panel.className='tower-panel panel';panel.setAttribute('aria-label','3D office tower');
panel.innerHTML='<div class="panel-head"><div><p class="eyebrow">LIVE TOWER / GREYBOX</p><h2>Office tower</h2></div><span class="tower-hint">Drag to orbit · Scroll to zoom<br><label><input type="checkbox" class="fps-toggle"> FPS HUD</label></span></div><div class="tower-stage"><canvas aria-label="Cutaway tower showing live agents"></canvas><output class="fps-hud" hidden></output><p class="tower-status" role="status">Starting WebGPU…</p></div>';
document.querySelector('main').insertBefore(panel,document.querySelector('main > .panel'));
const status=panel.querySelector('.tower-status'),canvas=panel.querySelector('canvas');
const fpsToggle=panel.querySelector('.fps-toggle'),fpsHud=panel.querySelector('.fps-hud');
try { fpsToggle.checked=localStorage.getItem('office.fpsHud')==='true'; } catch (_) {}
fpsHud.hidden=!fpsToggle.checked;
fpsToggle.addEventListener('change',()=>{fpsHud.hidden=!fpsToggle.checked;try{localStorage.setItem('office.fpsHud',String(fpsToggle.checked));}catch(_) {}});
let layout=layoutAgents([]), renderer=null;
try { renderer=await createTower(canvas,text=>{status.textContent=text;status.hidden=false},(fps,ms)=>{fpsHud.textContent=`${fps.toFixed(1)} FPS / ${ms.toFixed(1)} ms`;});renderer.update(layout);status.hidden=true; }
catch(e){console.error('Tower:',e);status.textContent=e.message;}
async function poll(){
 try{const r=await fetch('/api/office',{cache:'no-store',signal:AbortSignal.timeout(9000)});if(!r.ok)throw new Error(`HTTP ${r.status}`);const data=await r.json();if(!data.ok)throw new Error(data.error||'Pixel office unreachable');layout=layoutAgents(Array.isArray(data.agents)?data.agents:[],layout);}
 catch(e){layout=layoutAgents([],layout);}
 if(renderer)renderer.update(layout);
 setTimeout(poll,2000);
}
poll();
