import {layoutAgents} from './layout.mjs';
import {createTower, QUALITY} from './tower.mjs';

const defaults = {quality:'medium',motion:false,motionStrength:.45,dof:true,dofStrength:.34};
const storageKey = 'office.graphics.v1';
function loadGraphics() {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey));
    if (!v || typeof v !== 'object') return {...defaults};
    const unit=(n,fallback)=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):fallback;
    return {
      quality:Object.hasOwn(QUALITY,v.quality)?v.quality:defaults.quality,
      motion:v.motion===true,motionStrength:unit(v.motionStrength,defaults.motionStrength),
      dof:v.dof!==false,dofStrength:unit(v.dofStrength,defaults.dofStrength),
    };
  } catch { return {...defaults}; }
}
const graphics = loadGraphics();
const panel = document.createElement('section');
panel.className = 'tower-panel panel';
panel.setAttribute('aria-labelledby','tower-title');
panel.innerHTML = `
  <div class="panel-head tower-head">
    <div><p class="eyebrow">HERMES / LIVE CUTAWAY</p><h2 id="tower-title">Office tower</h2></div>
    <span class="tower-hint">Drag to orbit <span aria-hidden="true">·</span> Scroll or pinch to zoom</span>
  </div>
  <div class="tower-stage"><canvas aria-label="Cutaway tower showing live agents"></canvas>
    <output class="fps-hud" aria-live="off" hidden></output><p class="tower-status" role="status">Starting WebGPU…</p>
  </div>
  <details class="tower-settings"><summary>Graphics <span class="quality-label"></span></summary>
    <div class="tower-options">
      <label>Quality <select class="quality-select"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label><input type="checkbox" class="fps-toggle"> FPS HUD</label>
      <label><input type="checkbox" class="dof-toggle"> Depth of field</label>
      <label class="tower-range">Aperture strength <input type="range" class="dof-strength" min="0" max="1" step=".01"></label>
      <label><input type="checkbox" class="motion-toggle"> Motion blur</label>
      <label class="tower-range">Motion strength <input type="range" class="motion-strength" min="0" max="1" step=".01"></label>
      <p class="focus-note">Focus follows the selected agent’s desk. With no desk selected, it follows the tower centre.</p>
    </div>
  </details>`;
const main=document.querySelector('main');
main.insertBefore(panel,main.querySelector(':scope > .panel'));
const el = q => panel.querySelector(q);
const status=el('.tower-status'),canvas=el('canvas'),fpsHud=el('.fps-hud'),fpsToggle=el('.fps-toggle');
const quality=el('.quality-select'), qualityLabel=el('.quality-label');
const motion=el('.motion-toggle'), motionStrength=el('.motion-strength'), dof=el('.dof-toggle'), dofStrength=el('.dof-strength');
let renderer=null, layout=layoutAgents([]);

function syncSettings() {
  quality.value=graphics.quality;qualityLabel.textContent=quality.selectedOptions[0].text;
  motion.checked=graphics.motion;motionStrength.value=graphics.motionStrength;motionStrength.disabled=!graphics.motion;
  dof.checked=graphics.dof;dofStrength.value=graphics.dofStrength;dofStrength.disabled=!graphics.dof;
}
function applySettings() {
  syncSettings();renderer?.setGraphics(graphics);
  try { localStorage.setItem(storageKey,JSON.stringify(graphics)); } catch {}
}
quality.addEventListener('change',()=>{graphics.quality=quality.value;applySettings();});
motion.addEventListener('change',()=>{graphics.motion=motion.checked;applySettings();});
motionStrength.addEventListener('input',()=>{graphics.motionStrength=motionStrength.valueAsNumber;applySettings();});
dof.addEventListener('change',()=>{graphics.dof=dof.checked;applySettings();});
dofStrength.addEventListener('input',()=>{graphics.dofStrength=dofStrength.valueAsNumber;applySettings();});
syncSettings();
try { fpsToggle.checked=localStorage.getItem('office.fpsHud')==='true'; } catch {}
fpsHud.hidden=!fpsToggle.checked;
fpsToggle.addEventListener('change',()=>{
  fpsHud.hidden=!fpsToggle.checked;
  try {localStorage.setItem('office.fpsHud',String(fpsToggle.checked));} catch {}
});
window.addEventListener('office-selection-change',e=>renderer?.setFocus(e.detail.agentId));
window.addEventListener('office-roster-change',e=>{
  layout=layoutAgents(e.detail.agents,layout);renderer?.update(layout);
});
try {
  renderer=await createTower(canvas,text=>{status.textContent=text;status.hidden=false;},(fps,ms)=>{
    if(fpsToggle.checked) fpsHud.textContent=`${fps.toFixed(1)} FPS / ${ms.toFixed(1)} ms`;
  });
  renderer.update(layout);renderer.setGraphics(graphics);renderer.setFocus(window.officeSelection?.agentId);
  status.hidden=true;
  window.addEventListener('pagehide',e=>{if(!e.persisted) renderer.destroy();});
} catch(e) { console.error('Tower:',e);status.textContent=e.message; }
