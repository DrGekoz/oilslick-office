/* Native Hermes TUI in xterm.js. No transcript renderer or slash-command shim. */
import {terminalSessionId} from './layout.mjs';
let assets;
function script(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>reject(new Error('Could not load terminal renderer'));document.head.append(s);});}
function load(){return assets||= (async()=>{let css=document.querySelector('#office-xterm-css');if(!css){css=document.createElement('link');css.id='office-xterm-css';css.rel='stylesheet';css.href='/vendor/xterm/xterm.css';document.head.append(css);}await script('/vendor/xterm/xterm.js');await Promise.all([script('/vendor/xterm/addon-fit.js'),script('/vendor/xterm/addon-unicode11.js')]);})().catch(e=>{assets=null;throw e;});}
const headers={'Content-Type':'application/json','X-OilSlick-Terminal':'1'};
async function api(action,body,opts={}){const r=await fetch('/api/office/terminal/'+action,{method:'POST',headers,body:JSON.stringify(body),...opts});const v=await r.json();if(!r.ok)throw Object.assign(new Error(v.error||'Terminal request failed'),{status:r.status});return v;}

// Terminal appearance knobs from the Settings dialog (web/settings.mjs).
const OFFICE_THEMES={dark:{background:'#080c13',foreground:'#dce7f2',cursor:'#91dbed'},light:{background:'#f6f8fb',foreground:'#1b2432',cursor:'#1d6fa5'}};
function officeTerminalLook(){
  const s=window.officeTerminalSettings||{},o={};
  if(Number.isFinite(s.fontSize))o.fontSize=s.fontSize;
  if(Number.isFinite(s.lineHeight))o.lineHeight=s.lineHeight;
  if(s.cursorStyle)o.cursorStyle=s.cursorStyle;
  if(typeof s.cursorBlink==='boolean')o.cursorBlink=s.cursorBlink;
  if(s.theme&&OFFICE_THEMES[s.theme])o.theme=OFFICE_THEMES[s.theme];
  return o;
}
function applyOfficeTerminalSettings(term,host){
  if(term&&term.options)Object.assign(term.options,officeTerminalLook());
  const s=window.officeTerminalSettings||{};
  if(host&&host.style&&Number.isFinite(s.opacity))host.style.opacity=String(s.opacity);
}

export function createOfficeTerminal(modal,{onSelect,touch}={}){
 const body=modal?.querySelector('.office-body');if(!body)return null;
 const pane=document.createElement('aside');pane.className='office-terminal';pane.hidden=true;pane.setAttribute('aria-label','Selected agent native Hermes terminal');
 pane.innerHTML=`<header class="office-terminal-head"><div><h3>Hermes terminal</h3><select class="office-terminal-agent" aria-label="Terminal agent"></select></div><button type="button" class="ghost" data-terminal-reconnect title="Reattach this native view">reconnect</button><button type="button" class="ghost" data-terminal-close aria-label="Close terminal panel">close</button></header><p class="office-terminal-status" role="status"></p><code class="office-terminal-session"></code><div class="office-terminal-screen"></div><form class="office-terminal-form"><label class="office-terminal-label">Send to native Hermes input<textarea rows="2" spellcheck="false" aria-label="Message or slash command" placeholder="Message or /command — Enter sends, Shift+Enter adds a line" disabled></textarea></label><button type="submit" class="ghost" disabled>send</button></form><p class="office-terminal-hint">Click the terminal for native keyboard shortcuts, menus and prompts. Closing detaches this view only.</p>`;
 body.append(pane);
 const host=pane.querySelector('.office-terminal-screen'),status=pane.querySelector('.office-terminal-status'),identity=pane.querySelector('.office-terminal-session'),picker=pane.querySelector('select'),input=pane.querySelector('textarea'),send=pane.querySelector('[type=submit]');
 let term=null,fit=null,token=null,agent=null,state=null,generation=0,abort=null,ro=null,resizeTimer=0,after=0,inputChain=Promise.resolve(),agents=[],signature='',cols=80,rows=24,disposed=false;
 function paint(s){state=s;const ready=!!s.ready;input.disabled=send.disabled=!ready;identity.textContent=s.session_id||agent?.id||'';status.textContent=s.error||(!s.alive?'Native terminal view ended.':s.session_changed?'Native command changed this view’s session. Select an agent to attach again.':ready?'Attached to the selected live session.':'Attaching native Hermes…');pane.dataset.state=s.error?'error':ready?'ready':'loading';}
 function fail(e){status.textContent=e.message||String(e);pane.dataset.state='error';}
 function syncAgents(list){agents=(list||[]).filter(a=>terminalSessionId(a));const sig=JSON.stringify(agents.map(a=>[a.id,a.label]));if(sig===signature)return;signature=sig;const selected=agent?.id;picker.replaceChildren();for(const a of agents){const option=document.createElement('option');option.value=a.id;option.textContent=a.label||a.id;picker.append(option);}if(selected)picker.value=selected;}
 function fitNow(){if(!term||pane.hidden||host.clientWidth===0)return;fit.fit();const c=Math.max(20,Math.min(500,term.cols)),r=Math.max(5,Math.min(200,term.rows));if(c!==cols||r!==rows){cols=c;rows=r;if(token)api('resize',{token,cols,rows}).catch(fail);}}
 function inputData(data){const current=token,version=generation;if(!current)return;const report=/^\x1b\[[0-9;?]*[cRn]$/.test(data);if(!state?.ready&&!report)return;inputChain=inputChain.catch(()=>{}).then(()=>{if(version!==generation)return;return api('input',{token:current,data});}).catch(e=>{if(version===generation)fail(e);});}
 async function stream(current,version){
  let retry=0;
  while(version===generation&&token===current){
   abort=new AbortController();
   try{
    const r=await fetch('/api/office/terminal/stream',{method:'POST',headers,body:JSON.stringify({token:current,after}),signal:abort.signal});
    if(!r.ok){const e=await r.json();throw new Error(e.error||'Terminal stream unavailable');}
    const reader=r.body.getReader(),decoder=new TextDecoder();let pending='';retry=0;
    while(version===generation){const {value,done}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});let split;
     while((split=pending.indexOf('\n'))>=0){const line=pending.slice(0,split);pending=pending.slice(split+1);if(!line)continue;const msg=JSON.parse(line);if(version!==generation)break;
      if(msg.type==='output'&&msg.seq>after){term?.write(msg.data);after=msg.seq;}
      else if(msg.type==='state')paint(msg);
      else if(msg.type==='error')throw new Error(msg.error);
     }
    }
    if(version!==generation||state?.closed||state?.alive===false)return;
   }catch(e){if(version!==generation||e.name==='AbortError')return;retry++;fail(e);if(retry>=3)return;}
   await new Promise(resolve=>setTimeout(resolve,Math.min(2500,300+retry*500)));
  }
 }
 function release(){const old=token;token=null;abort?.abort();abort=null;ro?.disconnect();ro=null;clearTimeout(resizeTimer);term?.dispose();term=null;fit=null;host.replaceChildren();after=0;state=null;if(old)api('close',{token:old},{keepalive:true}).catch(()=>{});}
 function close(){generation++;release();pane.hidden=true;body.classList.remove('has-terminal');input.disabled=send.disabled=true;modal.dispatchEvent(new CustomEvent('office-terminal-closed'));}
 async function open(next,reattach=false){
  const sessionId=terminalSessionId(next);
  if(disposed||!sessionId)return;
  if(!reattach&&!pane.hidden&&agent?.id===next.id&&pane.dataset.state!=='error')return;
  const version=++generation;release();agent=next;pane.hidden=false;body.classList.add('has-terminal');picker.value=next.id;identity.textContent=sessionId;status.textContent='Loading native terminal…';pane.dataset.state='loading';input.disabled=send.disabled=true;
  modal.dispatchEvent(new CustomEvent('office-terminal-opened'));
  try{
   await load();if(version!==generation)return;
   // xterm's disableStdin also drops the DSR cursor reply needed for ConPTY to
   // start. Gate keyboard input here and all outgoing data in inputData instead.
   term=new window.Terminal({allowProposedApi:true,fontFamily:'"Cascadia Mono", Consolas, "Segoe UI Emoji", monospace',fontSize:12,lineHeight:1.15,scrollback:10000,cursorBlink:true,convertEol:false,screenReaderMode:true,theme:{background:'#080c13',foreground:'#dce7f2',cursor:'#91dbed'},linkHandler:{activate:(_e,uri)=>{try{const u=new URL(uri);if(['https:','http:'].includes(u.protocol))window.open(u.href,'_blank','noopener');}catch{}}},...officeTerminalLook()});applyOfficeTerminalSettings(term,host);
   fit=new window.FitAddon.FitAddon();term.loadAddon(fit);term.loadAddon(new window.Unicode11Addon.Unicode11Addon());term.unicode.activeVersion='11';term.open(host);term.attachCustomKeyEventHandler(()=>state?.ready===true);fitNow();term.onData(inputData);
   ro=new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(fitNow,90);});ro.observe(host);
   const result=await api('open',{agent_id:sessionId,cols,rows});if(version!==generation){api('close',{token:result.token}).catch(()=>{});return;}
   token=result.token;paint(result);stream(token,version);if(!touch)input.focus({preventScroll:true});
  }catch(e){if(version===generation){if(e.status===404)close();else fail(e);}}
 }
 // Native terminal keys must not open the main page's Ctrl+K palette or other
 // application shortcuts. Let xterm/textarea handle them before stopping bubbling.
 pane.addEventListener('keydown',e=>e.stopPropagation());
 pane.querySelector('[data-terminal-close]').addEventListener('click',close);
 pane.querySelector('[data-terminal-reconnect]').addEventListener('click',()=>{if(agent)open(agent,true);});
 picker.addEventListener('change',()=>onSelect?.(picker.value));
 pane.querySelector('form').addEventListener('submit',e=>{e.preventDefault();if(!state?.ready||!input.value)return;const text=input.value;input.value='';term.paste(text);term.input('\r',true);if(!touch)input.focus();});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();pane.querySelector('form').requestSubmit();}});
 window.addEventListener('pagehide',close);
 const onLook=()=>applyOfficeTerminalSettings(term,host);window.addEventListener('office-terminal-settings',onLook);
 return {open,close,syncAgents,get state(){return state;},get visible(){return !pane.hidden;},get terminal(){return term;},get selected(){return agent?.id;},destroy(){disposed=true;close();window.removeEventListener('pagehide',close);window.removeEventListener('office-terminal-settings',onLook);pane.remove();}};
}
