import {terminalSessionId} from './layout.mjs';

export function createAgentCard() {
  const card=document.createElement('aside');
  card.className='agent-card';card.hidden=true;
  card.setAttribute('role','complementary');card.setAttribute('aria-label','Agent details');
  card.innerHTML=`<header><div><h2></h2><div class="agent-card-badges"><span class="agent-card-status"></span><span class="agent-card-provider"></span></div></div></header><dl></dl><div class="agent-card-actions"><button type="button" data-terminal>Open terminal</button><button type="button" data-close>Close</button></div>`;
  document.body.append(card);
  const title=card.querySelector('h2'),status=card.querySelector('.agent-card-status'),provider=card.querySelector('.agent-card-provider'),fields=card.querySelector('dl'),terminal=card.querySelector('[data-terminal]');
  let selected=window.officeSelection?.agentId??null,layout=window.officeSelection?.layout??null,officeActive=!document.querySelector('#office-view')?.hidden;
  function paint(){
    const floor=layout?.floors?.find(f=>f.seats.some(a=>a?.id===selected));
    const agent=floor?.seats.find(a=>a?.id===selected);
    card.hidden=!selected||!agent||!officeActive;
    if(!agent)return;
    title.textContent=agent.label||agent.id;status.textContent=agent.status||'unknown';provider.textContent=agent.provider||'hermes';
    fields.replaceChildren();
    const values=[['Kind / tier',[agent.kind,floor.tier].filter(Boolean).join(' / ')],['Tool',agent.tool],['Activity',agent.activity],['Detail',agent.detail],['Target',agent.target],['Platform',agent.platform],['Age',Number.isFinite(agent.age)?`${Math.max(0,Math.round(agent.age))}s ago`:null],['Parent',agent.parent]];
    for(const [label,value] of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value==null||value===''?'—':String(value);fields.append(dt,dd);}
    terminal.disabled=!terminalSessionId(agent);terminal.title=terminal.disabled?'No Hermes session':'';
  }
  terminal.addEventListener('click',()=>{if(selected&&!terminal.disabled)window.officeSelection?.select(selected);});
  card.querySelector('[data-close]').addEventListener('click',()=>window.officeSelection?.select(null));
  const listeners=new AbortController(),opts={signal:listeners.signal};
  window.addEventListener('office-selection-change',e=>{selected=e.detail.agentId;paint();},opts);
  window.addEventListener('office-roster-change',e=>{layout=e.detail.layout;paint();},opts);
  window.addEventListener('office-view-change',e=>{officeActive=e.detail.view==='office';paint();},opts);
  paint();
  return {element:card,destroy(){listeners.abort();card.remove();}};
}
