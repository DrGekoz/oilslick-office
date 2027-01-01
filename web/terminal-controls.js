import {createOfficeTerminal} from './terminal.js';
import {hermesSessionId, terminalSessionId} from './layout.mjs';

const section=document.createElement('section');
section.className='panel office-controls';section.hidden=true;section.innerHTML='<div class="office-body"></div>';
document.querySelector('#office-view').append(section);
section.addEventListener('office-terminal-opened',()=>{section.hidden=false;});
section.addEventListener('office-terminal-closed',()=>{section.hidden=true;});

const actions=document.createElement('div');actions.className='office-control-buttons';
actions.innerHTML='<button type="button" data-stop disabled>Stop</button><button type="button" data-kill-all disabled>Kill all</button>';
document.querySelector('.roster-bar').append(actions);
const result=document.createElement('p');result.className='office-control-result';result.role='status';result.hidden=true;
document.querySelector('.roster-bar').after(result);
const stop=actions.querySelector('[data-stop]'),all=actions.querySelector('[data-kill-all]');
let agents=[],selected=null;
const canStop=a=>!!a&&!a.master&&!!hermesSessionId(a);
const keep=()=>agents.filter(a=>a.master).map(hermesSessionId).filter(Boolean);
const terminal=createOfficeTerminal(section,{onSelect:id=>window.officeSelection.select(id),touch:false});
function showResult(text){result.textContent=text;result.hidden=!text;}
function select(id) {
  selected=agents.find(a=>a.id===id)||null;stop.disabled=!canStop(selected);showResult('');
  if(terminalSessionId(selected))terminal.open(selected);else terminal.close();
}
window.addEventListener('office-roster-change',e=>{
  agents=e.detail.agents;selected=agents.find(a=>a.id===selected?.id)||null;
  stop.disabled=!canStop(selected);all.disabled=!agents.some(canStop);terminal.syncAgents(agents);
  if(terminal.visible&&!terminalSessionId(selected))terminal.close();
});
window.addEventListener('office-selection-change',e=>select(e.detail.agentId));

function confirmAction(title,lines,label){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='office-confirm';
    const h=document.createElement('h3');h.textContent=title;dialog.append(h);
    for(const line of lines){const p=document.createElement('p');p.textContent=line;dialog.append(p);}
    const buttons=document.createElement('div');buttons.className='confirm-actions';
    const cancel=document.createElement('button');cancel.textContent='Cancel';
    const yes=document.createElement('button');yes.textContent=label;yes.className='danger';
    buttons.append(cancel,yes);dialog.append(buttons);document.body.append(dialog);
    function done(value){dialog.close();dialog.remove();resolve(value);}
    cancel.addEventListener('click',()=>done(false));yes.addEventListener('click',()=>done(true));
    dialog.addEventListener('cancel',e=>{e.preventDefault();done(false);});dialog.showModal();cancel.focus();
  });
}
async function post(path,body){
  const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||`HTTP ${r.status}`);return data;
}
stop.addEventListener('click',async()=>{
  const a=selected;if(!canStop(a))return;
  if(!await confirmAction('Stop this agent?',[a.label||a.id,a.id,a.target||a.detail||'no live detail'],'Stop agent'))return;
  try{const v=await post('/api/agent/kill',{id:hermesSessionId(a),keep:keep()});showResult(v.ok?'Agent stopped':`Not stopped: ${v.error||'unknown reason'}`);}
  catch(e){showResult(`Not stopped: ${e.message}`);}
});
all.addEventListener('click',async()=>{
  const killable=agents.filter(canStop);if(!killable.length)return;
  const lines=['Stops Hermes agents except the master voice session.',...killable.slice(0,14).map(a=>`${a.label||a.id} (${a.status||''})`)];
  if(killable.length>14)lines.push(`…and ${killable.length-14} more`);
  if(!await confirmAction(`Stop ${killable.length} Hermes agent${killable.length===1?'':'s'}?`,lines,'Kill all'))return;
  try{const v=await post('/api/agent/kill_all',{keep:keep()});showResult(v.ok?`Stopped ${v.stopped_count}; ${v.failed_count} refused`:`Not stopped: ${v.error||'unknown reason'}`);}
  catch(e){showResult(`Not stopped: ${e.message}`);}
});
