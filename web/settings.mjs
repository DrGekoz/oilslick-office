import {agentSettings} from './agent-settings.mjs';

export const APP_VERSION='0.2.0';
export const TERMINAL_SETTINGS_KEY='office.terminals.v1';
export const DEFAULT_TERMINAL_SETTINGS=Object.freeze({fontSize:13,lineHeight:1.2,cursorStyle:'block',cursorBlink:true,opacity:1,theme:'dark'});
const number=(v,min,max,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
export function sanitizeTerminalSettings(raw) {
  const d=DEFAULT_TERMINAL_SETTINGS, v=raw&&typeof raw==='object'?raw:{};
  return {fontSize:Math.round(number(v.fontSize,9,24,d.fontSize)),lineHeight:number(v.lineHeight,1,2,d.lineHeight),cursorStyle:['block','underline','bar'].includes(v.cursorStyle)?v.cursorStyle:d.cursorStyle,cursorBlink:typeof v.cursorBlink==='boolean'?v.cursorBlink:d.cursorBlink,opacity:number(v.opacity,.5,1,d.opacity),theme:['dark','light'].includes(v.theme)?v.theme:d.theme};
}
export function applyTheme(root,theme) { const value=theme==='light'?'light':'dark';root.classList.toggle('theme-light',value==='light');return value; }
function read(key,fallback){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}}
function write(key,value){try{localStorage.setItem(key,value);return true;}catch{return false;}}

export function mountSettings() {
  const panel=document.createElement('dialog');panel.id='office-settings';panel.className='tower-settings office-settings';panel.setAttribute('aria-labelledby','settings-title');
  panel.innerHTML=`<header><div><p class="eyebrow">OILSLICK OFFICE</p><h2 id="settings-title">Settings</h2></div><form method="dialog"><button>Close</button></form></header>
  <div class="settings-tabs" role="tablist" aria-label="Settings sections">
    <button type="button" role="tab" id="tab-graphics" aria-controls="settings-graphics" aria-selected="true">Graphics</button><button type="button" role="tab" id="tab-agents" aria-controls="settings-agents" aria-selected="false" tabindex="-1">Agents</button><button type="button" role="tab" id="tab-terminals" aria-controls="settings-terminals" aria-selected="false" tabindex="-1">Terminals</button><button type="button" role="tab" id="tab-workspaces" aria-controls="settings-workspaces" aria-selected="false" tabindex="-1">Workspaces</button>
  </div>
  <section id="settings-graphics" role="tabpanel" aria-labelledby="tab-graphics" class="settings-section tower-options">
    <label>Quality <select class="quality-select"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
    <label>Anti-aliasing <select class="aa-select"><option value="0">Off</option><option value="2">2×</option><option value="4">4×</option></select></label>
    <label><input type="checkbox" class="fps-toggle"> FPS HUD</label><label><input type="checkbox" class="dof-toggle"> Depth of field</label><label class="tower-range">Aperture strength <input type="range" class="dof-strength" min="0" max="1" step=".01"></label><label><input type="checkbox" class="motion-toggle"> Motion blur</label><label class="tower-range">Motion strength <input type="range" class="motion-strength" min="0" max="1" step=".01"></label><p class="focus-note">Focus follows the selected agent’s desk, or the tower centre.</p>
  </section>
  <section id="settings-agents" role="tabpanel" aria-labelledby="tab-agents" class="settings-section" hidden><label class="settings-check"><input type="checkbox" id="settings-dangerous"> Global dangerous mode</label><p class="settings-note">May bypass permission or sandbox checks when supported by a preset.</p><h3>Provider feeds</h3><p class="settings-note" id="provider-message" role="status">Loading…</p><div class="provider-list"></div><p class="settings-note">Claude Code feed should work - untested.</p></section>
  <section id="settings-terminals" role="tabpanel" aria-labelledby="tab-terminals" class="settings-section" hidden>
    <label>Font size <input type="number" data-terminal="fontSize" min="9" max="24" step="1"></label><label>Line height <input type="number" data-terminal="lineHeight" min="1" max="2" step="0.1"></label><label>Cursor style <select data-terminal="cursorStyle"><option>block</option><option>underline</option><option>bar</option></select></label><label class="settings-check"><input type="checkbox" data-terminal="cursorBlink"> Cursor blink</label><label>Opacity <input type="number" data-terminal="opacity" min="0.5" max="1" step="0.05"></label><label>Terminal theme <select data-terminal="theme"><option>dark</option><option>light</option></select></label><p class="settings-note">Applies to Hermes and grid terminals.</p>
  </section>
  <section id="settings-workspaces" role="tabpanel" aria-labelledby="tab-workspaces" class="settings-section" hidden><label>App theme <select id="settings-theme"><option value="dark">Dark</option><option value="light">Light</option></select></label><p class="settings-note">Each workspace has a hard cap of 16 terminal cells.</p><button type="button" id="settings-reset">Reset grid workspaces</button><p class="settings-note" id="settings-reset-status" role="status"></p></section>
  <footer><button type="button" class="settings-about">About OilSlick Office</button></footer>`;
  const about=document.createElement('dialog');about.id='office-about';about.className='tower-settings office-about';about.setAttribute('aria-labelledby','about-title');
  about.innerHTML=`<header><h2 id="about-title">About OilSlick Office</h2><form method="dialog"><button>Close</button></form></header><p>OilSlick Office ${APP_VERSION} supports Hermes Agent, Claude Code and Codex at once and includes a Lemonade-style grid.</p><p>Claude Code feed should work - untested.</p><h3>Credits</h3><ul><li>Hermes pixel-office plugin</li><li>Codex rollout transcript reader and Claude Code transcript reader (read-only)</li><li><a href="https://getlemonade.dev/">getlemonade.dev</a> for grid and workspace behaviour inspiration</li><li>graphics-list renderer checklist</li><li>Dungeon Diner cast models</li></ul>`;
  document.body.append(panel,about);
  const $=q=>panel.querySelector(q),tabs=[...panel.querySelectorAll('[role=tab]')];
  function selectTab(tab){for(const t of tabs){const selected=t===tab;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;document.getElementById(t.getAttribute('aria-controls')).hidden=!selected;}}
  tabs.forEach((t,i)=>{t.addEventListener('click',()=>selectTab(t));t.addEventListener('keydown',e=>{let n;if(e.key==='ArrowRight')n=(i+1)%tabs.length;else if(e.key==='ArrowLeft')n=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;else return;e.preventDefault();selectTab(tabs[n]);tabs[n].focus();});});
  const openAbout=()=>{if(panel.open)panel.close();if(!about.open)about.showModal();};
  $('.settings-about').addEventListener('click',openAbout);document.querySelector('[data-about-brand]')?.addEventListener('click',openAbout);
  const danger=$('#settings-dangerous');danger.checked=agentSettings.dangerous;danger.addEventListener('change',()=>agentSettings.setDangerous(danger.checked));window.addEventListener('office-agent-settings-change',()=>{danger.checked=agentSettings.dangerous;});
  const providers=[{id:'hermes',label:'Hermes Agent'},{id:'codex',label:'Codex'},{id:'claude',label:'Claude Code'}], list=$('.provider-list'),message=$('#provider-message');
  for(const p of providers){const row=document.createElement('label');row.className='provider-row';const input=document.createElement('input');input.type='checkbox';input.checked=true;input.dataset.provider=p.id;const name=document.createElement('span');name.textContent=p.label;const status=document.createElement('span');status.className='provider-status';status.textContent='Unavailable';row.append(input,name,status);list.append(row);
    input.addEventListener('change',async()=>{const previous=!input.checked,enabled=input.checked;input.disabled=true;try{const r=await fetch('/api/settings/providers',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:p.id,enabled})});const data=await r.json();if(!r.ok||!data.ok)throw new Error();message.textContent='Provider settings saved.';if(data.providers)updateProviders(data.providers);}catch{input.checked=previous;status.textContent='Unavailable';message.textContent='Unavailable — provider settings were not saved.';}finally{input.disabled=false;}});
  }
  function updateProviders(values){for(const p of providers){const item=values.find(x=>x.id===p.id),input=list.querySelector(`[data-provider="${p.id}"]`);if(item){input.checked=item.enabled===true;input.parentElement.querySelector('.provider-status').textContent=['ok','missing','stale'].includes(item.status)?item.status:'Unavailable';}}}
  async function loadProviders(){message.textContent='Loading…';try{const r=await fetch('/api/settings/providers');const data=await r.json();if(!r.ok||!data.ok||!Array.isArray(data.providers))throw new Error();updateProviders(data.providers);message.textContent='';}catch{message.textContent='Unavailable — showing default feed settings.';}}
  panel.addEventListener('toggle',()=>{if(panel.open)loadProviders();});
  let terminal;try{terminal=sanitizeTerminalSettings(JSON.parse(read(TERMINAL_SETTINGS_KEY,'null')));}catch{terminal=sanitizeTerminalSettings(null);}
  const inputs=[...panel.querySelectorAll('[data-terminal]')];function syncTerminal(){for(const input of inputs){const v=terminal[input.dataset.terminal];if(input.type==='checkbox')input.checked=v;else input.value=v;}window.officeTerminalSettings={...terminal};window.dispatchEvent(new CustomEvent('office-terminal-settings',{detail:{...terminal}}));}
  for(const input of inputs)input.addEventListener('change',()=>{const key=input.dataset.terminal,value=input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.value;terminal=sanitizeTerminalSettings({...terminal,[key]:value});write(TERMINAL_SETTINGS_KEY,JSON.stringify(terminal));syncTerminal();});syncTerminal();
  const theme=$('#settings-theme');theme.value=applyTheme(document.documentElement,read('office.theme.v1','dark'));theme.addEventListener('change',()=>{theme.value=applyTheme(document.documentElement,theme.value);write('office.theme.v1',theme.value);});
  $('#settings-reset').addEventListener('click',()=>{if(!window.confirm('Reset all grid workspaces? This removes the saved workspace layout and terminal references.'))return;try{localStorage.removeItem('office.workspaces.v1');location.reload();}catch{$('#settings-reset-status').textContent='Unable to reset workspace storage.';}});
  return panel;
}
