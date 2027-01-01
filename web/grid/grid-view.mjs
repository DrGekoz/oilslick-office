import {layoutFor, resizeCell, swapCells, hitTest} from './layouts.mjs';
import {COLORS, MAX_CELLS, createWorkspace, addCell, removeCell, renameWorkspace, setWorkspaceColor, withRects, loadState, saveState} from './store.mjs';
import {createCellTerminal, reconcileSessions, terminalApi} from './cell-terminal.mjs';
import {agentSettings, openCustomDialog} from '../agent-settings.mjs';

export function rectStyle(r) { return {left:`${r.x*100}%`,top:`${r.y*100}%`,width:`${r.w*100}%`,height:`${r.h*100}%`}; }
export function cellTitle(cell) { return cell.label || cell.preset_name || cell.preset || 'Terminal'; }
export function neighbour(rects,index,key) {
  const a=rects[index]; if(!a)return -1;const x=a.x+a.w/2,y=a.y+a.h/2;
  const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},d=dirs[key];if(!d)return -1;
  let best=-1,score=Infinity;rects.forEach((r,i)=>{if(i===index)return;const dx=r.x+r.w/2-x,dy=r.y+r.h/2-y,forward=dx*d[0]+dy*d[1];if(forward<=1e-6)return;const s=forward+Math.abs(dx*d[1]-dy*d[0])*2;if(s<score){score=s;best=i;}});return best;
}
const element=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const button=(text,title)=>{const e=element('button','grid-button',text);e.type='button';if(title)e.title=title;return e;};

export function mountGridView(root) {
  if(!root)throw new Error('Grid root is required');
  let state=loadState(window.localStorage)||{version:1,active:0,workspaces:[createWorkspace()]};
  let presets=[],destroyed=false,serial=0; const views=new Map(),clients=new Map(),unread=new Set();
  const tabs=element('nav','grid-tabs'),toolbar=element('div','grid-toolbar'),stage=element('div','grid-stage'),message=element('div','grid-message');
  tabs.setAttribute('aria-label','Workspaces');message.setAttribute('role','status');root.replaceChildren(tabs,toolbar,message,stage);root.classList.add('grid-view');
  const persist=()=>{if(!saveState(window.localStorage,state))message.textContent='Unable to save workspaces in local storage.';};
  const active=()=>state.workspaces[state.active];
  const getWs=id=>state.workspaces.find(w=>w.id===id);
  function replaceWs(ws){const i=state.workspaces.findIndex(w=>w.id===ws.id);if(i>=0){state.workspaces[i]=ws;persist();}}
  function key(c){if(!c.gridId)c.gridId=`cell-${Date.now().toString(36)}-${++serial}-${Math.random().toString(36).slice(2)}`;return c.gridId;}
  function paintTabs(){tabs.replaceChildren();state.workspaces.forEach((w,i)=>{
    const wrap=element('div','grid-tab-wrap'),tab=button('',`Open ${w.name}`);tab.className='grid-tab';tab.setAttribute('aria-selected',String(i===state.active));tab.setAttribute('role','tab');
    const dot=element('span',`grid-color grid-color-${w.color}`),name=element('span','grid-tab-name',w.name),attention=element('span','grid-attention','');attention.hidden=!w.cells.some(c=>unread.has(key(c)));attention.title='Needs your attention';tab.append(dot,name,attention);if(!attention.hidden)tab.classList.add('grid-tab-attention');
    tab.onclick=()=>switchWorkspace(i);tab.ondblclick=()=>{const next=window.prompt('Workspace name',w.name);if(next!==null){replaceWs(renameWorkspace(getWs(w.id),next));paintTabs();}};
    const color=button('◌','Cycle workspace colour');color.className='grid-color-cycle';color.setAttribute('aria-label',`Change colour for ${w.name}`);color.onclick=()=>{const ws=getWs(w.id);replaceWs(setWorkspaceColor(ws,COLORS.indexOf(ws.color)+1));paintTabs();};wrap.append(tab,color);tabs.append(wrap);
  });const add=button('+ Workspace');add.onclick=()=>{if(state.workspaces.length>=24){message.textContent='Maximum 24 workspaces.';return;}state.workspaces.push(createWorkspace({name:`Workspace ${state.workspaces.length+1}`,colorIndex:state.workspaces.length}));switchWorkspace(state.workspaces.length-1);};tabs.append(add);}
  function paintToolbar(){toolbar.replaceChildren();const ws=active();
    const folder=element('input','grid-folder');folder.placeholder='Workspace folder';folder.value=ws.folder;folder.setAttribute('aria-label','Workspace folder');folder.onchange=()=>{replaceWs({...getWs(ws.id),folder:folder.value});};
    const select=element('select','grid-preset');select.setAttribute('aria-label','Agent preset');if(!presets.length){const o=element('option','','Loading presets…');o.disabled=true;select.append(o);}presets.forEach(p=>{const o=element('option','',p.available?p.name:`${p.name} — ${p.reason||'unavailable'}`);o.value=p.id;o.disabled=!p.available;select.append(o);});
    const add=button('+ Agent');add.disabled=ws.cells.length>=MAX_CELLS||!presets.some(p=>p.available);add.onclick=()=>select.value==='custom'?openCustomDialog():addAgent(select.value);
    const form=element('form','grid-broadcast');const input=element('input','grid-broadcast-input');input.placeholder='Broadcast to All';input.setAttribute('aria-label','Broadcast to All');const send=button('Send');send.type='submit';form.append(input,send);form.onsubmit=async e=>{e.preventDefault();if(!input.value)return;try{const result=await terminalApi('broadcast',{workspace:ws.id,data:input.value});input.value='';message.textContent=`Sent to ${result.sent?.length||0}; skipped ${result.skipped?.length||0}.`;}catch(err){message.textContent=err.message;}};
    const enabled=agentSettings.dangerousFor(ws.id);const danger=element('span','grid-danger',enabled?'Dangerous mode ON':'Dangerous mode off');danger.dataset.enabled=String(enabled);
    const dangerMode=element('select','grid-danger-mode');dangerMode.setAttribute('aria-label','Workspace dangerous mode');for(const mode of ['inherit','on','off']){const o=element('option','',`Dangerous: ${mode}`);o.value=mode;dangerMode.append(o);}dangerMode.value=agentSettings.workspaceMode(ws.id);dangerMode.onchange=()=>{replaceWs({...getWs(ws.id),workspaceDangerous:dangerMode.value});agentSettings.setWorkspaceDangerous(ws.id,dangerMode.value);};
    const template=element('span','grid-template',layoutFor(Math.max(1,ws.cells.length)).name);
    const remove=button('Remove workspace');remove.onclick=async()=>{if(!window.confirm(`Remove workspace "${ws.name}" and close its terminals?`))return;for(const cell of ws.cells){const id=key(cell);await clients.get(id)?.close();clients.delete(id);unread.delete(id);}views.get(ws.id)?.remove();views.delete(ws.id);const idx=state.workspaces.findIndex(w=>w.id===ws.id);state.workspaces.splice(idx,1);if(!state.workspaces.length)state.workspaces.push(createWorkspace());state.active=Math.min(idx,state.workspaces.length-1);persist();render();};
    toolbar.append(folder,select,add,form,dangerMode,danger,template,remove);
  }
  function refreshCell(wsId,id){const ws=getWs(wsId);if(!ws)return;const index=ws.cells.findIndex(c=>key(c)===id);if(index<0)return;const cell=ws.cells[index],v=views.get(wsId),node=v?.querySelector(`[data-cell-id="${id}"]`);if(!node)return;
    node.querySelector('.grid-cell-label').textContent=cellTitle(cell);node.querySelector('.grid-cell-preset').textContent=cell.preset_name||cell.preset||'';node.querySelector('.grid-provider').textContent=cell.provider||'';node.querySelector('.grid-cell-dot').hidden=!unread.has(id);node.querySelector('.grid-ended').hidden=!cell.ended;
  }
  function makeCell(ws,cell){const id=key(cell),node=element('article','grid-cell');node.dataset.cellId=id;node.tabIndex=0;node.setAttribute('aria-label',cellTitle(cell));
    const header=element('header','grid-cell-header'),label=element('span','grid-cell-label'),preset=element('span','grid-cell-preset'),provider=element('span','grid-provider'),dot=element('span','grid-attention grid-cell-dot'),close=button('×','Close terminal');close.classList.add('grid-close');close.setAttribute('aria-label','Close terminal');header.append(label,preset,provider,dot,close);
    const host=element('div','grid-terminal'),ended=element('div','grid-ended'),reconnect=button('Reconnect');ended.append(element('span','','Session ended'),reconnect);node.append(header,host,ended);
    const client=createCellTerminal(host,{cell,workspace:ws,getWorkspace:()=>getWs(ws.id)||ws,onUpdate:next=>{const current=getWs(ws.id);if(!current)return;const i=current.cells.findIndex(c=>key(c)===id);if(i<0)return;const old=current.cells[i];const merged={...old,...next,gridId:id};current.cells[i]=merged;if((next.attention||next.needs_you)&&document.activeElement!==node&&!node.contains(document.activeElement))unread.add(id);if(!next.attention&&!next.needs_you)unread.delete(id);persist();refreshCell(ws.id,id);paintTabs();},onError:e=>{message.textContent=e.message||String(e);}});clients.set(id,client);
    close.onclick=async e=>{e.stopPropagation();const current=getWs(ws.id),i=current?.cells.findIndex(c=>key(c)===id);if(i==null||i<0)return;await client.close();clients.delete(id);unread.delete(id);replaceWs(removeCell(getWs(ws.id),i));node.remove();render();};
    reconnect.onclick=()=>client.connect({spawn:true});node.addEventListener('pointerdown',()=>{unread.delete(id);refreshCell(ws.id,id);paintTabs();});
    node.addEventListener('keydown',e=>{if(!e.altKey||!e.key.startsWith('Arrow'))return;const current=getWs(ws.id),i=current.cells.findIndex(c=>key(c)===id),j=neighbour(current.rects,i,e.key);if(j>=0){e.preventDefault();replaceWs(withRects(current,swapCells(current.rects,i,j)));paintGrid(ws.id);node.focus();}});
    header.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button'))return;drag(e,ws.id,id,'move');});
    for(const edge of ['n','s','e','w','ne','nw','se','sw']){const handle=element('span',`grid-resize grid-resize-${edge}`);handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.stopPropagation();drag(e,ws.id,id,edge);});node.append(handle);}
    refreshCellLater();function refreshCellLater(){queueMicrotask(()=>refreshCell(ws.id,id));}return node;
  }
  function paintGrid(wsId){const ws=getWs(wsId);if(!ws)return;let v=views.get(wsId);if(!v){v=element('div','grid-workspace');v.dataset.workspace=wsId;views.set(wsId,v);stage.append(v);}v.hidden=active().id!==wsId;
    const existing=new Map([...v.querySelectorAll(':scope > .grid-cell')].map(n=>[n.dataset.cellId,n]));
    for(let i=0;i<ws.cells.length;i++){const c=ws.cells[i],id=key(c);let node=existing.get(id);if(!node){node=makeCell(ws,c);v.append(node);const client=clients.get(id);client.show(!v.hidden);if(!c.ended)client.connect();}existing.delete(id);Object.assign(node.style,rectStyle(ws.rects[i]||layoutFor(ws.cells.length).cells[i]));clients.get(id)?.show(!v.hidden);refreshCell(wsId,id);}
    for(const n of existing.values())n.remove();let hint=v.querySelector('.grid-empty');if(!ws.cells.length&&!hint){hint=element('p','grid-empty','Use + Agent to add a terminal');v.append(hint);}else if(ws.cells.length)hint?.remove();
  }
  function drag(e,wsId,id,mode){if(active().id!==wsId)return;e.preventDefault();const ws=getWs(wsId),i=ws.cells.findIndex(c=>key(c)===id),v=views.get(wsId),bounds=v.getBoundingClientRect(),startX=e.clientX,startY=e.clientY,original=ws.rects.map(r=>({...r}));if(!bounds.width||!bounds.height)return;let target=-1,latest=original;
    function move(ev){if(active().id!==wsId)return;if(mode==='move'){target=hitTest(original,(ev.clientX-bounds.left)/bounds.width,(ev.clientY-bounds.top)/bounds.height);v.querySelectorAll('.grid-drop-target').forEach(n=>n.classList.remove('grid-drop-target'));if(target>=0&&target!==i){const targetId=key(ws.cells[target]);v.querySelectorAll('.grid-cell').forEach(n=>{if(n.dataset.cellId===targetId)n.classList.add('grid-drop-target');});}}else{latest=resizeCell(original,i,mode,(ev.clientX-startX)/bounds.width,(ev.clientY-startY)/bounds.height);v.querySelectorAll('.grid-cell').forEach(n=>{const idx=ws.cells.findIndex(c=>key(c)===n.dataset.cellId);if(idx>=0)Object.assign(n.style,rectStyle(latest[idx]));});}}
    function end(ev){window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',cancel);v.querySelectorAll('.grid-drop-target').forEach(n=>n.classList.remove('grid-drop-target'));if(active().id!==wsId)return;const current=getWs(wsId);if(!current)return;if(mode==='move'&&target>=0&&target!==i)latest=swapCells(original,i,target);replaceWs(withRects(current,latest));paintGrid(wsId);}
    function cancel(){window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',cancel);v.querySelectorAll('.grid-drop-target').forEach(n=>n.classList.remove('grid-drop-target'));paintGrid(wsId);}
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',cancel);
  }
  function render(){paintTabs();paintToolbar();for(const w of state.workspaces)paintGrid(w.id);}
  function switchWorkspace(i){state.active=i;persist();render();}
  async function loadPresets(){const r=await fetch('/api/office/terminal/presets',{headers:{'X-OilSlick-Terminal':'1'}});const data=await r.json();if(!r.ok||!data.ok)throw new Error(data.error||'Could not load presets');presets=data.presets||[];return presets;}
  async function addAgent(preset,options={}){try{if(!presets.length)await loadPresets();const ws=active(),p=presets.find(p=>p.id===preset&&p.available);if(!p)throw new Error('Preset unavailable');if(ws.cells.length>=MAX_CELLS)throw new Error('Maximum 16 terminals per workspace');if(preset==='custom'&&!options.command){openCustomDialog();return false;}const c={preset:p.id,preset_name:p.name,provider:p.provider,label:options.label||p.name,presetMeta:p,customLabel:options.label||'',customCwd:options.cwd||'',customCommand:p.id==='custom'?[options.command,...(options.args||[])]:[],ended:true};key(c);replaceWs(addCell(ws,c));render();const client=clients.get(c.gridId);client?.connect({spawn:true});return true;}catch(e){message.textContent=e.message;return false;}}
  const settingsChanged=()=>{if(!destroyed)paintToolbar();};window.addEventListener('office-agent-settings-change',settingsChanged);
  persist();
  // Reconcile before attaching existing tokens; network failure must not mark them ended.
  (async()=>{try{const r=await fetch('/api/office/terminal/sessions',{headers:{'X-OilSlick-Terminal':'1'}});const data=await r.json();if(!r.ok||!data.ok)throw new Error(data.error||'Could not load sessions');state.workspaces=reconcileSessions(state.workspaces,data.sessions);persist();}catch(e){message.textContent=e.message;}if(destroyed)return;render();try{const r=await fetch('/api/office/terminal/presets',{headers:{'X-OilSlick-Terminal':'1'}});const data=await r.json();if(!r.ok||!data.ok)throw new Error(data.error||'Could not load presets');presets=data.presets||[];paintToolbar();}catch(e){message.textContent=e.message;}})();
  return {addAgent,refresh:render,destroy(){destroyed=true;window.removeEventListener('office-agent-settings-change',settingsChanged);for(const c of clients.values())c.destroy();clients.clear();root.replaceChildren();}};
}
