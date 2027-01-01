import {agentSettings, openCustomDialog} from './agent-settings.mjs';
export {openCustomDialog};
// Desktop chrome is optional; the same shell serves ordinary browsers.
function initTopbar() {
const bar = document.querySelector('.office-topbar');
const office = document.querySelector('#office-view');
const grid = document.querySelector('#grid-view');
const switcher = [...bar.querySelectorAll('[data-view]')];
let activeView = 'office';
for (const button of switcher) button.addEventListener('click', () => {
  if (button.dataset.view === activeView) return;
  activeView = button.dataset.view;
  office.hidden = activeView !== 'office';
  grid.hidden = !office.hidden;
  for (const option of switcher) option.setAttribute('aria-pressed', String(option === button));
  window.dispatchEvent(new CustomEvent('office-view-change', {detail:{view:activeView}}));
});

bar.querySelector('[data-settings]').addEventListener('click', () => {
  const dialog = document.querySelector('#office-settings');
  if (dialog && !dialog.open) dialog.showModal();
});

const picker = bar.querySelector('.agent-picker');
const panel = picker.querySelector('.agent-picker-panel');
const heading=panel.querySelector('p'); heading.textContent='Agent presets';
const presetList = picker.querySelector('ul');
const dangerLabel=document.createElement('label');dangerLabel.className='agent-danger-toggle';
const dangerInput=document.createElement('input');dangerInput.type='checkbox';dangerInput.checked=agentSettings.dangerous;dangerInput.onchange=()=>agentSettings.setDangerous(dangerInput.checked);
dangerLabel.append(dangerInput,document.createTextNode(' Dangerous mode'));panel.insertBefore(dangerLabel,presetList);
window.addEventListener('office-agent-settings-change',()=>{dangerInput.checked=agentSettings.dangerous;});
picker.addEventListener('toggle',async()=>{if(!picker.open)return;presetList.textContent='Loading presets…';try{const response=await fetch('/api/office/terminal/presets',{headers:{'X-OilSlick-Terminal':'1'}});const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||'Could not load presets');presetList.replaceChildren();for(const p of data.presets){const item=document.createElement('li'),button=document.createElement('button'),dot=document.createElement('span'),name=document.createElement('span');button.type='button';button.disabled=!p.available;button.title=p.reason||p.name;dot.className='agent-preset-dot';dot.style.backgroundColor=p.brand_color||'#999';name.textContent=p.name;button.append(dot,name);if(!p.available){const status=document.createElement('small');status.textContent='not on PATH';button.append(status);}button.onclick=()=>{picker.open=false;if(p.id==='custom')openCustomDialog();else{window.officeGrid?.addAgent(p.id);document.querySelector('[data-view="grid"]')?.click();}};item.append(button);presetList.append(item);}}catch(error){presetList.textContent=error.message;}});
document.addEventListener('pointerdown', e => { if (!picker.contains(e.target)) picker.open = false; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && picker.open) { picker.open = false; picker.querySelector('summary').focus(); }
});

const native = window.__TAURI__?.window?.getCurrentWindow?.();
if (native) {
  const controls = bar.querySelector('.window-controls');
  const maximize = controls.querySelector('[data-window="toggleMaximize"]');
  const syncMaximized = async () => {
    const isMaximized = await native.isMaximized();
    const label = isMaximized ? 'Restore' : 'Maximize';
    maximize.title = label; maximize.setAttribute('aria-label', label);
    maximize.dataset.maximized = String(isMaximized);
  };
  const run = operation => { Promise.resolve().then(operation).catch(error => console.warn('Window controls:', error)); };
  controls.hidden = false;
  controls.addEventListener('click', e => {
    const action = e.target.closest('button')?.dataset.window;
    if (action) run(async () => { await native[action](); if (action === 'toggleMaximize') await syncMaximized(); });
  });
  // Tauri handles drag and double-click maximize on data-tauri-drag-region.
  // A second JS dblclick handler would toggle twice on Windows.
  window.addEventListener('resize', () => run(syncMaximized));
  run(syncMaximized);
}
}
if(typeof document!=='undefined' && document.querySelector('.office-topbar')) initTopbar();
