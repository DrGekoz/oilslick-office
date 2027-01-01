import {layoutAgents} from './layout.mjs';
import {createTower, QUALITY, DEFAULT_AA, chooseAA} from './tower.mjs';
import {createAgentCard} from './agent-card.mjs';
createAgentCard();

const defaults = {quality:'medium',antiAliasing:DEFAULT_AA.medium,motion:false,motionStrength:.45,dof:true,dofStrength:.34};
const storageKey = 'office.graphics.v1';
function loadGraphics() {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey));
    if (!v || typeof v !== 'object') return {...defaults};
    const unit=(n,fallback)=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):fallback;
    const quality=Object.hasOwn(QUALITY,v.quality)?v.quality:defaults.quality;
    return {
      quality,antiAliasing:chooseAA(quality,v.antiAliasing),
      motion:v.motion===true,motionStrength:unit(v.motionStrength,defaults.motionStrength),
      dof:v.dof!==false,dofStrength:unit(v.dofStrength,defaults.dofStrength),
    };
  } catch { return {...defaults}; }
}
const graphics = loadGraphics();
const office=document.querySelector('#office-view');
const stage=document.createElement('div');
stage.className='tower-stage';
stage.innerHTML=`<canvas aria-label="Cutaway tower showing live agents"></canvas>
  <div class="tower-labels" aria-hidden="true"><span class="agent-hover" hidden></span></div>
  <output class="fps-hud" aria-live="off" hidden></output><p class="tower-status" role="status">Starting WebGPU…</p>
  <button type="button" class="tower-overview" hidden>Back to tower</button>
  <p class="tower-hint">Drag to orbit · Scroll or pinch to zoom · Select an agent</p>`;
office.prepend(stage);
const panel=document.createElement('dialog');
panel.id='office-settings';panel.className='tower-settings';panel.setAttribute('aria-labelledby','graphics-title');
panel.innerHTML=`<header><div><p class="eyebrow">SETTINGS</p><h2 id="graphics-title">Graphics</h2></div>
  <form method="dialog"><button type="submit">Close</button></form></header>
    <div class="tower-options">
      <label>Quality <select class="quality-select"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label>Anti-aliasing <select class="aa-select"><option value="0">Off</option><option value="2">2×</option><option value="4">4×</option></select></label>
      <label><input type="checkbox" class="fps-toggle"> FPS HUD</label>
      <label><input type="checkbox" class="dof-toggle"> Depth of field</label>
      <label class="tower-range">Aperture strength <input type="range" class="dof-strength" min="0" max="1" step=".01"></label>
      <label><input type="checkbox" class="motion-toggle"> Motion blur</label>
      <label class="tower-range">Motion strength <input type="range" class="motion-strength" min="0" max="1" step=".01"></label>
      <p class="focus-note">Focus follows the selected agent’s desk. With no desk selected, it follows the tower centre.</p>
    </div>`;
document.body.append(panel);
const el = q => panel.querySelector(q);
const status=stage.querySelector('.tower-status'),canvas=stage.querySelector('canvas'),fpsHud=stage.querySelector('.fps-hud'),fpsToggle=el('.fps-toggle');
const quality=el('.quality-select'),aa=el('.aa-select');
const motion=el('.motion-toggle'), motionStrength=el('.motion-strength'), dof=el('.dof-toggle'), dofStrength=el('.dof-strength');
let renderer=null, layout=layoutAgents([]);

function syncSettings() {
  quality.value=graphics.quality;aa.value=String(graphics.antiAliasing);
  motion.checked=graphics.motion;motionStrength.value=graphics.motionStrength;motionStrength.disabled=!graphics.motion;
  dof.checked=graphics.dof;dofStrength.value=graphics.dofStrength;dofStrength.disabled=!graphics.dof;
}
function applySettings() {
  syncSettings();renderer?.setGraphics(graphics);
  try { localStorage.setItem(storageKey,JSON.stringify(graphics)); } catch {}
}
quality.addEventListener('change',()=>{graphics.quality=quality.value;graphics.antiAliasing=DEFAULT_AA[quality.value];applySettings();});
aa.addEventListener('change',()=>{graphics.antiAliasing=chooseAA(graphics.quality,Number(aa.value));applySettings();});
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
const overview=stage.querySelector('.tower-overview');
let floorTier=null,tourEnabled=true;
const syncOverview=()=>{overview.hidden=!window.officeSelection?.agentId&&!floorTier;};
overview.addEventListener('click',()=>{window.dispatchEvent(new CustomEvent('office-floor-focus',{detail:{tier:null}}));window.officeSelection?.select(null);});
window.addEventListener('office-view-change',e=>renderer?.setActive(e.detail.view==='office'));
window.addEventListener('office-selection-change',e=>{renderer?.setFocus(e.detail.agentId);syncOverview();});
window.addEventListener('office-floor-focus',e=>{
  floorTier=e.detail?.tier??null;
  if(floorTier&&window.officeSelection?.agentId)window.officeSelection.select(null);
  renderer?.focusFloor(floorTier);syncOverview();
});
// tray.rs dispatches this DOM event as well as its native event; listen once only.
window.addEventListener('pause-tour',()=>{tourEnabled=!tourEnabled;renderer?.setTour(tourEnabled);});
window.addEventListener('office-roster-change',e=>{
  layout=e.detail.layout;renderer?.update(layout);
});
function showFallback() {
  office.classList.add('office-fallback');
  const notice=document.createElement('div');
  notice.className='office-fallback-notice';notice.setAttribute('role','status');
  const message=document.createElement('p');
  message.textContent='WebGPU is not available in this browser — showing the plain roster and terminal.';
  const retry=document.createElement('button');retry.type='button';retry.textContent='Try the 3D office';
  retry.addEventListener('click',()=>location.reload());
  notice.append(message,retry);office.querySelector('.roster-shell').prepend(notice);
  if(!matchMedia('(max-width: 760px), (pointer: coarse)').matches) office.querySelector('.roster-disclosure').open=true;
}
try {
  if (!navigator.gpu) throw new Error('WebGPU unavailable');
  renderer=await createTower(canvas,text=>{status.textContent=text;status.hidden=false;},(fps,ms)=>{
    if(fpsToggle.checked) fpsHud.textContent=`${fps.toFixed(1)} FPS / ${ms.toFixed(1)} ms`;
  },id=>window.officeSelection?.select(id));
  renderer.update(window.officeSelection?.layout??layout);renderer.setGraphics(graphics);renderer.setFocus(window.officeSelection?.agentId);renderer.focusFloor(floorTier);renderer.setTour(tourEnabled);syncOverview();
  renderer.setActive(!office.hidden);
  status.hidden=true;
  window.addEventListener('pagehide',e=>{if(!e.persisted) renderer.destroy();});
} catch(e) { console.error('Tower:',e);showFallback(); }
