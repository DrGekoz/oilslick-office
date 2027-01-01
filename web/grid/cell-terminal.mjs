// Independent xterm client for one grid cell. Importing this module needs no DOM.
import {agentSettings, buildSpawnArgs, tokenizeArgs} from '../agent-settings.mjs';
const headers = {'Content-Type':'application/json','X-OilSlick-Terminal':'1'};
let assets;
function script(src) { return new Promise((resolve,reject) => { const s=document.createElement('script'); s.src=src; s.onload=resolve; s.onerror=()=>reject(new Error(`Could not load ${src}`)); document.head.append(s); }); }
export function loadTerminalAssets() {
  if (!assets) assets=(async()=>{
    if (!document.querySelector('#office-xterm-css')) { const link=document.createElement('link'); link.id='office-xterm-css'; link.rel='stylesheet'; link.href='/vendor/xterm/xterm.css'; document.head.append(link); }
    if (!window.Terminal) await script('/vendor/xterm/xterm.js');
    if (!window.FitAddon) await script('/vendor/xterm/addon-fit.js');
    if (!window.Unicode11Addon) await script('/vendor/xterm/addon-unicode11.js');
  })().catch(e=>{assets=null;throw e;});
  return assets;
}
export async function terminalApi(action, body, options={}) {
  const r=await fetch('/api/office/terminal/'+action,{method:'POST',headers,body:JSON.stringify(body),...options});
  const data=await r.json(); if(!r.ok || data.ok===false) throw Object.assign(new Error(data.error||'Terminal request failed'),{status:r.status}); return data;
}
export function reconcileSessions(workspaces, sessions) {
  const byToken=new Map((sessions||[]).map(s=>[s.token,s]));
  return workspaces.map(w=>({...w,cells:w.cells.map(c=>{const s=byToken.get(c.token);return {...c, ended:!s || s.alive===false, ...(s?{label:c.customLabel||s.label||c.label,preset:s.preset||c.preset,provider:s.provider||c.provider}: {})};})}));
}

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

export function createCellTerminal(host, {cell, workspace, getWorkspace=()=>workspace, onUpdate=()=>{}, onError=()=>{}}) {
  let term,fit,observer,token=cell.token||null,after=0,abort,gen=0,visible=false,disposed=false,timer,chain=Promise.resolve(),lastSize='';
  let state={...cell};
  function update(s) { state={...state,...s,...(state.customLabel?{label:state.customLabel}:{})}; onUpdate(state); }
  function fitNow() {
    if (!visible || !term || !host.clientWidth || !host.clientHeight) return;
    try { fit.fit(); const cols=Math.max(20,Math.min(500,term.cols)),rows=Math.max(5,Math.min(200,term.rows)); if(term.cols!==cols||term.rows!==rows) term.resize(cols,rows); const size=`${cols}:${rows}`; if(token && size!==lastSize){lastSize=size;terminalApi('resize',{token,cols,rows}).catch(onError);} } catch(e){onError(e);}
  }
  async function setup() {
    if(term)return; await loadTerminalAssets(); if(disposed)return;
    term=new window.Terminal({allowProposedApi:true,fontFamily:'"Cascadia Mono", Consolas, monospace',fontSize:12,scrollback:10000,cursorBlink:true,theme:{background:'#080c13',foreground:'#dce7f2'},...officeTerminalLook()});applyOfficeTerminalSettings(term,host);fitNow();
    fit=new window.FitAddon.FitAddon();term.loadAddon(fit);term.loadAddon(new window.Unicode11Addon.Unicode11Addon());term.unicode.activeVersion='11';term.open(host);
    term.onData(data=>{const current=token;if(!current)return;chain=chain.catch(()=>{}).then(()=>terminalApi('input',{token:current,data})).catch(onError);});
    observer=new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(fitNow,90);});observer.observe(host); fitNow();
  }
  async function stream(current,version) {
    let retry=0;
    while(!disposed && version===gen && token===current) {
      abort=new AbortController();
      try {
        const r=await fetch('/api/office/terminal/stream',{method:'POST',headers,body:JSON.stringify({token:current,after}),signal:abort.signal});
        if(!r.ok) {if(r.status===404){update({ended:true,alive:false});return;} throw new Error('Terminal stream unavailable');}
        const reader=r.body.getReader(),decoder=new TextDecoder();let pending='';retry=0;
        while(version===gen && !disposed) {const {value,done}=await reader.read(); if(done)break;pending+=decoder.decode(value,{stream:true});let n;
          while((n=pending.indexOf('\n'))>=0) {const line=pending.slice(0,n);pending=pending.slice(n+1);if(!line.trim())continue;const msg=JSON.parse(line);
            if(msg.type==='output' && msg.seq>after){term?.write(msg.data);after=msg.seq;}
            else if(msg.type==='state'){update(msg);if(msg.closed||msg.alive===false){update({ended:true});return;}}
            else if(msg.type==='error')throw new Error(msg.error||'Terminal stream error');
          }
        }
      } catch(e){if(e.name==='AbortError'||version!==gen||disposed)return;onError(e);retry++;}
      await new Promise(r=>setTimeout(r,Math.min(5000,500+retry*500)));
    }
  }
  async function connect({spawn=false}={}) {
    const version=++gen;abort?.abort();
    try { await setup();if(disposed||version!==gen)return;
      if(spawn){fitNow();const cols=Math.max(20,term.cols),rows=Math.max(5,term.rows),ws=getWorkspace(),preset=state.presetMeta||{id:state.preset},dangerous=agentSettings.dangerousFor(ws.id);const built=buildSpawnArgs(preset,{dangerous,model:agentSettings.modelFor(state.preset),customCommand:state.customCommand||[]});
        // The backend appends skip_flag when dangerous is true; avoid passing it twice.
        const skip=dangerous&&preset.skip_flag?(Array.isArray(preset.skip_flag)?preset.skip_flag:tokenizeArgs(preset.skip_flag)):[];
        const args=skip.length?built.args.slice(0,-skip.length):built.args;
        const result=await terminalApi('spawn',{preset:state.preset,cwd:state.customCwd||ws.folder||undefined,cols,rows,args,dangerous:built.dangerous,workspace:ws.id});
        if(disposed||version!==gen){terminalApi('close',{token:result.token}).catch(()=>{});return;}
        token=result.token;after=0;lastSize='';term.clear();update({...result,ended:false});
      }
      if(token&&!state.ended){fitNow();stream(token,version);}
    } catch(e){if(!disposed && version===gen){update({ended:true});onError(e);}}
  }
  function show(value){visible=value;if(value){requestAnimationFrame(fitNow);} }
  async function close(){disposed=true;gen++;abort?.abort();observer?.disconnect();clearTimeout(timer);term?.dispose();if(token)try{await terminalApi('close',{token});}catch(e){onError(e);} }
  function destroy(){disposed=true;gen++;abort?.abort();observer?.disconnect();clearTimeout(timer);term?.dispose();}
  return {connect,show,close,destroy,focus:()=>term?.focus(),get token(){return token;}};
}
