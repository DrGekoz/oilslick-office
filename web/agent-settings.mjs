export const AGENT_SETTINGS_KEY = 'office.agents.v1';
const modes = new Set(['inherit','on','off']);
const modelFlags = {claude:['--model'],gemini:['--model'],grok:['--model'],aider:['--model'],droid:['--model']};
const storage = () => { try { return globalThis.localStorage; } catch { return null; } };
export function sanitizeAgentSettings(raw) {
  const out={dangerous:raw?.dangerous===true,models:{},workspaceDangerous:{}};
  if(raw?.models && typeof raw.models==='object' && !Array.isArray(raw.models)) for(const [k,v] of Object.entries(raw.models)) if(k && typeof v==='string') Object.defineProperty(out.models,k,{value:v.slice(0,500),enumerable:true,writable:true,configurable:true});
  if(raw?.workspaceDangerous && typeof raw.workspaceDangerous==='object' && !Array.isArray(raw.workspaceDangerous)) for(const [k,v] of Object.entries(raw.workspaceDangerous)) if(k && modes.has(v)) Object.defineProperty(out.workspaceDangerous,k,{value:v,enumerable:true,writable:true,configurable:true});
  return out;
}
export function loadAgentSettings(store=storage()) { try { return sanitizeAgentSettings(JSON.parse(store?.getItem(AGENT_SETTINGS_KEY)||'null')); } catch { return sanitizeAgentSettings(null); } }
export function saveAgentSettings(s,store=storage()) { const clean=sanitizeAgentSettings(s); try { store?.setItem(AGENT_SETTINGS_KEY,JSON.stringify(clean)); } catch {} return clean; }
let settings=loadAgentSettings();
function change() { settings=saveAgentSettings(settings); if(typeof window!=='undefined') window.dispatchEvent(new Event('office-agent-settings-change')); }
export const agentSettings={
  get dangerous(){return settings.dangerous;},
  dangerousFor(id){const mode=settings.workspaceDangerous[id];return mode==='on'||(mode!=='off'&&settings.dangerous);},
  workspaceMode(id){return settings.workspaceDangerous[id]||'inherit';},
  modelFor(id){return settings.models[id]||'';},
  setDangerous(value){settings.dangerous=value===true;change();},
  setWorkspaceDangerous(id,mode){if(typeof id!=='string'||!id||!modes.has(mode))return;Object.defineProperty(settings.workspaceDangerous,id,{value:mode,enumerable:true,writable:true,configurable:true});change();},
  setModel(id,value){if(typeof id!=='string'||!id)return;Object.defineProperty(settings.models,id,{value:String(value||''),enumerable:true,writable:true,configurable:true});change();},
};
if(typeof window!=='undefined') window.officeAgentSettings=agentSettings;
// Shell-like argument quoting without invoking a shell; preserve Windows path backslashes.
export function tokenizeArgs(text='') { const result=[];let token='',quote='',started=false;for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c===quote){quote='';started=true;}else if(c==='\\'&&text[i+1]===quote){token+=quote;i++;}else token+=c;}else if(c==='"'||c==="'"){quote=c;started=true;}else if(/\s/.test(c)){if(started){result.push(token);token='';started=false;}}else{token+=c;started=true;}}if(quote)throw new Error('Unclosed quote in arguments');if(started)result.push(token);return result; }
export function buildSpawnArgs(preset,{dangerous=false,model='',customCommand=[]}={}) {
  const args=preset?.id==='custom'?(Array.isArray(customCommand)?customCommand.slice():tokenizeArgs(customCommand)):[];
  if(preset?.id!=='custom') {const flag=preset?.model_flag??modelFlags[preset?.id];if(model&&flag)args.push(...(Array.isArray(flag)?flag:tokenizeArgs(flag)),model);if(dangerous&&preset?.skip_flag)args.push(...(Array.isArray(preset.skip_flag)?preset.skip_flag:tokenizeArgs(preset.skip_flag)));}
  return {args,dangerous:!!dangerous};
}
export function openCustomDialog() {
  if(typeof document==='undefined')return;
  let dialog=document.querySelector('#office-custom-agent');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='office-custom-agent';dialog.className='agent-custom-dialog';dialog.innerHTML='<form method="dialog"><h2>Launch custom command</h2><label>Command<input name="command" required placeholder="Executable on PATH"></label><label>Arguments<input name="args" placeholder="Optional arguments"></label><label>Label<input name="label" placeholder="Custom"></label><label>Working directory<input name="cwd" placeholder="Workspace folder"></label><p class="agent-custom-error" role="alert"></p><div class="agent-custom-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Launch</button></div></form>';document.body.append(dialog);
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget, command=form.elements.command.value.trim();try{const args=tokenizeArgs(form.elements.args.value);if(!command)throw new Error('Enter a command.');if(!window.officeGrid?.addAgent)throw new Error('Grid is not ready.');const added=await window.officeGrid.addAgent('custom',{command,args,label:form.elements.label.value.trim(),cwd:form.elements.cwd.value.trim()});if(!added)throw new Error('Could not add terminal; see grid status.');document.querySelector('[data-view="grid"]')?.click();dialog.close();}catch(err){dialog.querySelector('.agent-custom-error').textContent=err.message;}};
  }
  dialog.querySelector('.agent-custom-error').textContent='';if(!dialog.open)dialog.showModal();
}
