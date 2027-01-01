import {layoutAgents, floorDirectory} from './layout.mjs';

let agents = [], layout = layoutAgents([]), focusedTier=null;
const selection = {agentId:null, get layout(){return layout;}, select};
window.officeSelection = selection;
const roster = document.querySelector('#roster'), message = document.querySelector('#message');
const connection = document.querySelector('#connection'), count = document.querySelector('#count');
function select(agentId) {
  if (agentId!==null&&!agents.some(a=>a.id===agentId)) return;
  selection.agentId=agentId;
  if(agentId&&focusedTier!==null)window.dispatchEvent(new CustomEvent('office-floor-focus',{detail:{tier:null}}));
  for(const button of roster.querySelectorAll('[data-agent-id]')) {
    const active=button.dataset.agentId===agentId;
    button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));
  }
  window.dispatchEvent(new CustomEvent('office-selection-change',{detail:{agentId}}));
}
function row(a) {
  const button = document.createElement('button');button.type='button';button.className='agent';button.dataset.agentId=a.id;
  button.classList.toggle('selected',selection.agentId===a.id);button.setAttribute('aria-pressed',String(selection.agentId===a.id));
  const left=document.createElement('div'),right=document.createElement('div');right.className='right';
  const name=document.createElement('div');name.className='name';name.textContent=a.label||a.id;
  const meta=document.createElement('div');meta.className='meta';meta.textContent=[a.title!==a.label?a.title:'',a.provider,a.tool,a.activity].filter(Boolean).join(' · ')||'No current activity';
  const target=document.createElement('div');target.className='target';target.textContent=a.target||a.detail||'';
  const chip=document.createElement('span');chip.className='chip';if(/^(working|thinking|waiting|idle|done|gone)$/.test(a.status))chip.classList.add(a.status);chip.textContent=a.status||'idle';
  const age=document.createElement('span');age.className='age';age.textContent=Number.isFinite(a.age)?`${Math.max(0,Math.round(a.age))}s ago`:'Age unknown';
  left.append(name,meta,target);right.append(chip,age);button.append(left,right);button.addEventListener('click',()=>select(a.id));
  return button;
}
function render() {
  const focused=roster.contains(document.activeElement)?document.activeElement.dataset.agentId:null;
  const focusedFloor=roster.contains(document.activeElement)?document.activeElement.dataset.floorTier:null;
  const fragment=document.createDocumentFragment();let restore;
  for(const floor of floorDirectory(layout)) {
    const section=document.createElement('section');section.className='roster-floor';section.dataset.tier=floor.tier;
    const heading=document.createElement('h3'),floorButton=document.createElement('button');
    floorButton.type='button';floorButton.className='floor-focus';floorButton.dataset.floorTier=floor.tier;
    floorButton.setAttribute('aria-pressed',String(focusedTier===floor.tier));if(!restore&&focusedFloor===floor.tier)restore=floorButton;
    const name=document.createElement('span');name.textContent=floor.name;
    const capacity=document.createElement('span');capacity.textContent=floor.occupied?`${floor.occupied} assigned`:'Empty';
    floorButton.append(name,capacity);floorButton.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('office-floor-focus',{detail:{tier:focusedTier===floor.tier?null:floor.tier}})));
    heading.append(floorButton);section.append(heading);
    for(const a of layout.floors[floor.index].seats)if(a){const button=row(a);section.append(button);if(a.id===focused)restore=button;}
    if(!floor.occupied){const empty=document.createElement('p');empty.className='floor-empty';empty.textContent='No agents assigned.';section.append(empty);}
    fragment.append(section);
  }
  const scroll=roster.scrollTop;roster.replaceChildren(fragment);roster.scrollTop=scroll;restore?.focus({preventScroll:true});
}
window.addEventListener('office-floor-focus',e=>{
  focusedTier=e.detail?.tier??null;
  for(const button of roster.querySelectorAll('[data-floor-tier]'))button.setAttribute('aria-pressed',String(button.dataset.floorTier===focusedTier));
});
async function poll() {
  try {
    const response=await fetch('/api/office',{cache:'no-store',signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw new Error(`HTTP ${response.status}`);
    const data=await response.json();if(!data.ok)throw new Error(data.error||'Office unreachable');
    layout=layoutAgents(Array.isArray(data.agents)?data.agents:[],layout);agents=layout.floors.flatMap(f=>f.seats.filter(Boolean));
    connection.className='live online';connection.textContent='● Connected';count.textContent=`${agents.length} live`;message.textContent='';
    render();window.dispatchEvent(new CustomEvent('office-roster-change',{detail:{agents,layout}}));
    if(selection.agentId&&!agents.some(a=>a.id===selection.agentId))select(null);
  } catch(error) {
    connection.className='live offline';connection.textContent='● Offline';
    message.textContent=`Office feed unavailable: ${error.message}`;
  }
  setTimeout(poll,5000);
}
render();poll();
