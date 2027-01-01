// Mobile presentation only: the tower already owns orbit, pinch and picking.
const office=document.querySelector('#office-view');
const shell=office.querySelector('.roster-shell');
const disclosure=shell.querySelector('.roster-disclosure');
const summary=disclosure.querySelector('summary');
const connection=document.querySelector('#connection');
const mobile=matchMedia('(max-width: 760px), (pointer: coarse)');
const coarse=matchMedia('(pointer: coarse)');

const dot=document.createElement('span');
dot.className='mobile-connection-dot';dot.setAttribute('aria-hidden','true');
summary.prepend(dot);
const terminalButton=document.createElement('button');
terminalButton.type='button';terminalButton.className='mobile-terminal-button';
terminalButton.textContent='Terminal';terminalButton.disabled=true;
terminalButton.setAttribute('aria-label','Open selected agent terminal');
shell.append(terminalButton);
function syncConnection(){
  dot.classList.toggle('online',connection.classList.contains('online'));
  dot.classList.toggle('offline',connection.classList.contains('offline'));
  dot.title=connection.textContent;
}
new MutationObserver(syncConnection).observe(connection,{attributes:true,childList:true,characterData:true,subtree:true});
syncConnection();
function syncHint(){
  const hint=office.querySelector('.tower-hint');
  if(hint) hint.textContent=coarse.matches?'Drag to orbit · Pinch to zoom · Tap an agent':'Drag to orbit · Scroll or pinch to zoom · Select an agent';
}
new MutationObserver(syncHint).observe(office,{childList:true});
coarse.addEventListener('change',syncHint);syncHint();

let hasTerminal=false;
window.addEventListener('office-selection-change',()=>{
  // terminal-controls reacts to the same selection after this listener.
  queueMicrotask(()=>{hasTerminal=!!office.querySelector('.office-terminal:not([hidden])');terminalButton.disabled=!hasTerminal;});
});
office.addEventListener('office-terminal-opened',()=>{hasTerminal=true;terminalButton.disabled=false;},true);
office.addEventListener('office-terminal-closed',()=>{hasTerminal=false;terminalButton.disabled=!window.officeSelection?.agentId;office.classList.remove('mobile-terminal-open');},true);
terminalButton.addEventListener('click',()=>{
  if(!mobile.matches)return;
  if(!hasTerminal && window.officeSelection?.agentId) window.officeSelection.select(window.officeSelection.agentId);
  if(office.querySelector('.office-terminal:not([hidden])')) {
    disclosure.open=false;office.classList.add('mobile-terminal-open');
  }
});
// Selecting a roster row keeps the terminal attached but leaves it behind the
// explicit Terminal button, so the roster collapses rather than opening a panel.
office.querySelector('#roster').addEventListener('click',e=>{
  if(mobile.matches && e.target.closest('[data-agent-id]')) {
    disclosure.open=false;office.classList.remove('mobile-terminal-open');
  }
});
document.addEventListener('click',e=>{
  if(mobile.matches && e.target.closest('.agent-card [data-terminal]')) {
    if(office.querySelector('.office-terminal:not([hidden])')) office.classList.add('mobile-terminal-open');
  }
});
window.addEventListener('office-view-change',e=>{if(e.detail.view!=='office')office.classList.remove('mobile-terminal-open');});
mobile.addEventListener('change',()=>office.classList.remove('mobile-terminal-open'));

// Only the header is draggable; list scrolling and tower gestures stay native.
let startY=null,dragged=false;
summary.addEventListener('pointerdown',e=>{if(mobile.matches && e.pointerType!=='mouse'){startY=e.clientY;dragged=false;}});
summary.addEventListener('pointerup',e=>{
  if(startY===null)return;
  const delta=e.clientY-startY;startY=null;
  if(Math.abs(delta)>30){disclosure.open=delta<0;dragged=true;}
});
summary.addEventListener('pointercancel',()=>{startY=null;});
summary.addEventListener('click',e=>{if(dragged){e.preventDefault();dragged=false;}});
