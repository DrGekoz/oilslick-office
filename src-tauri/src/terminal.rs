//! Native Hermes TUI frontend views. Never send signals or input to an agent worker.
use axum::{body::{Body,Bytes}, http::{HeaderMap,StatusCode,header}, response::{IntoResponse,Response}, Json};
use portable_pty::{native_pty_system, CommandBuilder, PtySize, MasterPty, Child};
use serde_json::{json,Value};
use std::{collections::{HashMap,VecDeque}, io::{Read,Write}, path::{Path,PathBuf}, sync::{Arc,Mutex}, time::{Duration,Instant}};

const MAX_BUFFER:usize=8*1024*1024;
type ErrResult<T>=Result<T,(StatusCode,String)>;
fn err(code:StatusCode,msg:&str)->(StatusCode,String){(code,msg.into())}
fn home()->PathBuf {std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default()}
fn hermes_home()->PathBuf {std::env::var_os("HERMES_HOME").map(PathBuf::from).unwrap_or_else(||home().join("AppData/Local/hermes"))}
fn valid_id(s:&str)->bool { !s.is_empty() && s.len()<=180 && s.as_bytes()[0].is_ascii_alphanumeric() && s.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'.'|b'-')) }
fn dimensions(body:&Value, default:bool)->ErrResult<(u16,u16)> {
 let col=match body.get("cols"){None if default=>Some(80),Some(v)=>v.as_u64(),_=>None};
 let row=match body.get("rows"){None if default=>Some(24),Some(v)=>v.as_u64(),_=>None};
 match (col,row) { (Some(c),Some(r)) if (20..=500).contains(&c)&&(5..=200).contains(&r)=>Ok((c as u16,r as u16)), _=>Err(err(StatusCode::BAD_REQUEST,"Terminal size is out of range")) }
}
fn node()->Option<PathBuf>{
 if let Some(path)=std::env::var_os("PATH") {for p in std::env::split_paths(&path){let n=p.join("node.exe");if n.is_file(){return Some(n)}}}
 let local=std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(home);
 let root=local.join("hermes/tools");let mut paths=std::fs::read_dir(root).ok()?.flatten().map(|e|e.path()).filter(|p|p.file_name().is_some_and(|n|n.to_string_lossy().starts_with("node-"))).collect::<Vec<_>>();paths.sort();
 paths.into_iter().rev().map(|p|p.join("node.exe")).find(|p|p.is_file())
}
fn bundle()->Option<PathBuf>{
 let mut roots=Vec::new();if let Ok(cwd)=std::env::current_dir(){roots.extend(cwd.ancestors().map(Path::to_path_buf));} if let Ok(exe)=std::env::current_exe(){roots.extend(exe.ancestors().map(Path::to_path_buf));}roots.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent()?.to_path_buf());
 roots.into_iter().map(|p|p.join("runtime/hermes-tui/dist/entry.js")).find(|p|p.is_file())
}
fn resolve(id:&str)->ErrResult<(String,String)> {
 if !valid_id(id){return Err(err(StatusCode::BAD_REQUEST,"Invalid agent session identifier"))}
 let db=rusqlite::Connection::open_with_flags(hermes_home().join("state.db"),rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
 let mut stmt=db.prepare("SELECT * FROM sessions WHERE id=?").map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
 let title=stmt.column_index("title").ok();let cwd=stmt.column_index("cwd").ok();
 let result=stmt.query_row([id],|r|Ok((title.and_then(|n|r.get::<_,Option<String>>(n).ok().flatten()).filter(|s|!s.is_empty()).unwrap_or_else(||id.to_owned()),cwd.and_then(|n|r.get::<_,Option<String>>(n).ok().flatten()).unwrap_or_default())));
 result.map_err(|e|match e {rusqlite::Error::QueryReturnedNoRows=>err(StatusCode::NOT_FOUND,"This agent has no exact resumable Hermes session; no terminal was started."),_=>err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log.")})
}
fn python()->PathBuf {home().join("AppData/Roaming/uv/tools/hermes-agent/Scripts/python.exe")}
fn gateway_available()->bool {
 use std::process::{Command,Stdio};
 let mut cmd=Command::new(python());cmd.args(["-c","from pathlib import Path; from hermes_constants import get_hermes_home; from hermes_cli.gateway_runtime_discovery import query_identify; query_identify(Path(get_hermes_home()),timeout=1.5)"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
 #[cfg(windows)] {use std::os::windows::process::CommandExt;cmd.creation_flags(0x08000000);}
 let Ok(mut child)=cmd.spawn() else{return false};let at=Instant::now();loop {match child.try_wait(){Ok(Some(s))=>return s.success(),Ok(None) if at.elapsed()<Duration::from_secs(4)=>std::thread::sleep(Duration::from_millis(30)),_=>{let _=child.kill();let _=child.wait();return false}}}
}
struct Data {chunks:VecDeque<(u64,String)>,bytes:usize,seq:u64,closed:bool,confirmed:bool,seen:Instant,error:String,attention_pattern:Option<String>}
struct View { preset:Option<crate::presets::Preset>, workspace:Option<String>, id:String,label:String,pid:u32,active:PathBuf,created:Instant, master:Mutex<Box<dyn MasterPty+Send>>, writer:Mutex<Box<dyn Write+Send>>,child:Mutex<Box<dyn Child+Send+Sync>>, data:Mutex<Data> }
impl View {
 fn status(&self)->Value {
  if let Some(p)=&self.preset {
   let d=self.data.lock().unwrap();let alive=!d.closed && self.child.lock().unwrap().try_wait().ok().flatten().is_none();
   return json!({"type":"state","token":self.id,"agent_id":self.id,"session_id":null,"label":self.label,"ready":alive,"alive":alive,"closed":d.closed,"session_changed":false,"error":d.error,"frontend_pid":self.pid,"seq":d.seq,"first_seq":d.chunks.front().map_or(d.seq+1,|c|c.0),"preset":p.id,"preset_name":p.name,"provider":p.provider,"workspace":self.workspace,"attention":d.attention_pattern.is_some(),"needs_you":d.attention_pattern.is_some(),"attention_pattern":d.attention_pattern});
  }
  let actual=std::fs::read(&self.active).ok().and_then(|b|serde_json::from_slice::<Value>(&b).ok()).and_then(|v|v["session_id"].as_str().map(str::to_owned));
  let mut d=self.data.lock().unwrap();if actual.as_deref()==Some(&self.id){d.confirmed=true;}
  let alive=!d.closed && self.child.lock().unwrap().try_wait().ok().flatten().is_none();
  let mut error=d.error.clone();if !d.confirmed && self.created.elapsed()>Duration::from_secs(40){error="Native Hermes has not confirmed this session yet. Input stays disabled; its native output is shown above. Reconnect if it remains unavailable.".into()}
  json!({"type":"state","agent_id":self.id,"session_id":actual,"label":self.label,"ready":alive&&d.confirmed&&actual.is_some(),"alive":alive,"closed":d.closed,"session_changed":d.confirmed&&actual.as_deref().is_some_and(|x|x!=self.id),"error":error,"frontend_pid":self.pid,"seq":d.seq,"first_seq":d.chunks.front().map_or(d.seq+1,|c|c.0)})
 }
 fn read_after(&self,after:u64)->ErrResult<Vec<(u64,String)>> {let mut d=self.data.lock().unwrap();d.seen=Instant::now();let first=d.chunks.front().map_or(d.seq+1,|c|c.0);if after<first-1{return Err(err(StatusCode::CONFLICT,"Terminal replay expired. Reconnect this native view."))}Ok(d.chunks.iter().filter(|c|c.0>after).cloned().collect())}
 fn close(&self){
  {let mut d=self.data.lock().unwrap();if d.closed{return}d.closed=true;}
  let mut child=self.child.lock().unwrap();
  // Only the exact child handle we spawned is terminated; no Ctrl+C is sent.
  if child.try_wait().ok().flatten().is_none(){
   // /T targets only descendants of the still-live frontend we created; the
   // shared gateway is discovered before launch and is never its child.
   #[cfg(windows)] {use std::os::windows::process::CommandExt;let _=std::process::Command::new("taskkill").args(["/PID",&self.pid.to_string(),"/T","/F"]).creation_flags(0x08000000).output();}
   let _=child.kill();let _=child.wait();
  }
  if self.preset.is_none(){let _=std::fs::remove_file(&self.active);}
 }
}
#[derive(Clone)] pub struct Manager(Arc<Mutex<HashMap<String,Arc<View>>>>);
impl Default for Manager {
 fn default()->Self {
  let views:Arc<Mutex<HashMap<String,Arc<View>>>>=Arc::new(Mutex::new(HashMap::new()));
  let weak=Arc::downgrade(&views);
  std::thread::spawn(move||loop {std::thread::sleep(Duration::from_secs(20));let Some(views)=weak.upgrade() else {break};let expired:Vec<_>={let mut map=views.lock().unwrap();let keys:Vec<_>=map.iter().filter(|(_,v)|v.data.lock().unwrap().seen.elapsed()>Duration::from_secs(120)).map(|(k,_)|k.clone()).collect();keys.into_iter().filter_map(|k|map.remove(&k)).collect()};for v in expired{v.close();}});
  Self(views)
 }
}
impl Drop for Manager {fn drop(&mut self){if Arc::strong_count(&self.0)==1 {let views:Vec<_>=self.0.lock().unwrap().drain().map(|(_,v)|v).collect();for v in views{v.close();}}}}
impl Manager {
 fn open(&self,id:&str,cols:u16,rows:u16)->ErrResult<(String,Arc<View>)> {
  let (label,cwd)=resolve(id)?;
  if !gateway_available(){return Err(err(StatusCode::SERVICE_UNAVAILABLE,"No running Hermes gateway is available; this view will not start one or create another agent."))}
  let runtime=bundle().ok_or_else(||err(StatusCode::SERVICE_UNAVAILABLE,"Native Hermes TUI bundle is missing. Run the documented native build."))?;
  let node=node().ok_or_else(||err(StatusCode::SERVICE_UNAVAILABLE,"Node is required for the native Hermes TUI."))?;
  let mut views=self.0.lock().unwrap();views.retain(|_,v|{let expired=v.data.lock().unwrap().seen.elapsed()>Duration::from_secs(120);if expired{v.close();} !expired});
  if views.len()>=6{return Err(err(StatusCode::TOO_MANY_REQUESTS,"Too many open native terminal views. Close an existing view first."))}
  let token=format!("{}{}",uuid::Uuid::new_v4().simple(),uuid::Uuid::new_v4().simple());
  let active=hermes_home().join("cache/scratch/office-terminal-state").join(format!("{token}.json"));
  std::fs::create_dir_all(active.parent().unwrap()).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
  let pair=native_pty_system().openpty(PtySize{rows,cols,pixel_width:0,pixel_height:0}).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
  let mut cmd=CommandBuilder::new(&node);cmd.arg("--expose-gc");cmd.arg(&runtime);
  for (k,_) in std::env::vars_os(){let k=k.to_string_lossy();if k.starts_with("HERMES_KANBAN_")||["HERMES_TUI_QUERY","HERMES_TUI_IMAGE","OSC7577_TOKEN","HERMES_TUI_OWNER_PID","HERMES_TUI_RESUME_ARGV","HERMES_TUI_RESUME_SESSION_ONLY","HERMES_SESSION_ID","HERMES_PARENT_SESSION_ID"].contains(&k.as_ref()){cmd.env_remove(k.as_ref());}}
  let scratch=hermes_home().join("cache/scratch");let _=std::fs::create_dir_all(&scratch);
  for (k,v) in [("TERM","xterm-256color"),("COLORTERM","truecolor"),("NODE_ENV","production"),("HERMES_TUI_NATIVE","0"),("HERMES_TUI_RESUME",id)] {cmd.env(k,v);}
  cmd.env("HERMES_TUI_ACTIVE_SESSION_FILE",&active);cmd.env("HERMES_PYTHON",python());cmd.env("HERMES_PYTHON_SRC_ROOT",hermes_home().join("hermes-agent"));
  for k in ["TMPDIR","TMP","TEMP"] {cmd.env(k,&scratch);}
  let mut paths=vec![node.parent().unwrap_or(Path::new(".")).to_path_buf()];if let Some(p)=std::env::var_os("PATH"){paths.extend(std::env::split_paths(&p));}if let Ok(p)=std::env::join_paths(paths){cmd.env("PATH",p);}
  let cwd=PathBuf::from(cwd);cmd.cwd(if cwd.is_dir(){cwd}else{home()});
  let child=pair.slave.spawn_command(cmd).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
  let pid=child.process_id().ok_or_else(||err(StatusCode::SERVICE_UNAVAILABLE,"Native PTY did not return a valid frontend process id."))?;drop(pair.slave);
  let mut reader=pair.master.try_clone_reader().map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
  let writer=pair.master.take_writer().map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))?;
  let view=Arc::new(View{preset:None,workspace:None,id:id.into(),label,pid,active,created:Instant::now(),master:Mutex::new(pair.master),writer:Mutex::new(writer),child:Mutex::new(child),data:Mutex::new(Data{chunks:VecDeque::new(),bytes:0,seq:0,closed:false,confirmed:false,seen:Instant::now(),error:String::new(),attention_pattern:None})});
  let v=view.clone();std::thread::spawn(move||{let mut buf=[0;65536];let mut pending=Vec::new();loop {let n=match reader.read(&mut buf){Ok(0)|Err(_)=>break,Ok(n)=>n};pending.extend_from_slice(&buf[..n]);let split=match std::str::from_utf8(&pending){Ok(_)=>pending.len(),Err(e) if e.error_len().is_none()=>e.valid_up_to(),Err(_)=>pending.len()};if split==0{continue}let text=String::from_utf8_lossy(&pending[..split]).into_owned();pending.drain(..split);let mut d=v.data.lock().unwrap();if d.closed{break}if let Some(p)=attention(&text){d.attention_pattern=Some(p.into())}d.seq+=1;let seq=d.seq;d.bytes+=text.len();d.chunks.push_back((seq,text));while d.bytes>MAX_BUFFER&&d.chunks.len()>1{if let Some((_,s))=d.chunks.pop_front(){d.bytes-=s.len();}}}});
  views.insert(token.clone(),view.clone());Ok((token,view))
 }
 fn spawn(&self, data:&Value)->ErrResult<(String,Arc<View>)> {
  let id=data["preset"].as_str().ok_or_else(||err(StatusCode::BAD_REQUEST,"Missing preset"))?;
  let preset=crate::presets::table().into_iter().find(|p|p.id==id).ok_or_else(||err(StatusCode::BAD_REQUEST,"Unknown preset"))?;
  let (cols,rows)=dimensions(data,true)?;
  let cwd=match data.get("cwd") {None=>None,Some(v)=>{let s=v.as_str().filter(|s|!s.is_empty()&&!s.contains('\0')).ok_or_else(||err(StatusCode::BAD_REQUEST,"Invalid working directory"))?;let p=PathBuf::from(s);if !p.is_dir(){return Err(err(StatusCode::BAD_REQUEST,"Working directory does not exist"))}Some(p)}};
  let workspace=match data.get("workspace"){None|Some(Value::Null)=>None,Some(v)=>Some(v.as_str().filter(|s|valid_id(s)).ok_or_else(||err(StatusCode::BAD_REQUEST,"Invalid workspace"))?.to_owned())};
  let dangerous=match data.get("dangerous"){None=>false,Some(v)=>v.as_bool().ok_or_else(||err(StatusCode::BAD_REQUEST,"Invalid dangerous flag"))?};
  let mut args=Vec::new();if let Some(a)=data.get("args"){for v in a.as_array().ok_or_else(||err(StatusCode::BAD_REQUEST,"args must be an array"))?{args.push(v.as_str().filter(|s|!s.contains('\0')).ok_or_else(||err(StatusCode::BAD_REQUEST,"Invalid argument"))?.to_string());}}
  // Custom uses the first argument as its executable, the remaining entries as arguments.
  let command=if id=="custom"{if args.is_empty(){return Err(err(StatusCode::BAD_REQUEST,"Custom requires its executable as the first args entry"))}args.remove(0)}else{preset.command.to_owned()};
  let executable=crate::presets::resolve(&command).ok_or_else(||err(StatusCode::SERVICE_UNAVAILABLE,&format!("{command} not found on PATH")))?;
  let mut views=self.0.lock().unwrap();
  if views.len()>=16{return Err(err(StatusCode::TOO_MANY_REQUESTS,"Too many terminal sessions"))}
  let token=format!("{}{}",uuid::Uuid::new_v4().simple(),uuid::Uuid::new_v4().simple());
  let pair=native_pty_system().openpty(PtySize{rows,cols,pixel_width:0,pixel_height:0}).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Could not open terminal"))?;
  let mut cmd=CommandBuilder::new(executable);for a in preset.args {cmd.arg(a);}if dangerous {if let Some(flag)=preset.skip_flag{cmd.arg(flag);}}for a in args{cmd.arg(a);}if let Some(cwd)=cwd{cmd.cwd(cwd);}cmd.env("TERM","xterm-256color");cmd.env("COLORTERM","truecolor");
  let mut child=pair.slave.spawn_command(cmd).map_err(|_|err(StatusCode::SERVICE_UNAVAILABLE,"Could not start terminal process"))?;drop(pair.slave);
  let pid=match child.process_id(){Some(p)=>p,None=>{let _=child.kill();return Err(err(StatusCode::SERVICE_UNAVAILABLE,"Terminal process has no PID"))}};
  let mut reader=match pair.master.try_clone_reader(){Ok(r)=>r,Err(_)=>{let _=child.kill();return Err(err(StatusCode::SERVICE_UNAVAILABLE,"Could not read terminal"))}};
  let writer=match pair.master.take_writer(){Ok(w)=>w,Err(_)=>{let _=child.kill();return Err(err(StatusCode::SERVICE_UNAVAILABLE,"Could not write terminal"))}};
  let label=preset.name.to_owned();let view=Arc::new(View{id:token.clone(),label,pid,active:PathBuf::new(),created:Instant::now(),master:Mutex::new(pair.master),writer:Mutex::new(writer),child:Mutex::new(child),data:Mutex::new(Data{chunks:VecDeque::new(),bytes:0,seq:0,closed:false,confirmed:true,seen:Instant::now(),error:String::new(),attention_pattern:None}),preset:Some(preset),workspace});
  let v=view.clone();std::thread::spawn(move||{let mut buf=[0;65536];let mut pending=Vec::new();loop{let n=match reader.read(&mut buf){Ok(0)|Err(_)=>break,Ok(n)=>n};pending.extend_from_slice(&buf[..n]);let split=match std::str::from_utf8(&pending){Ok(_)=>pending.len(),Err(e) if e.error_len().is_none()=>e.valid_up_to(),Err(_)=>pending.len()};if split==0{continue}let text=String::from_utf8_lossy(&pending[..split]).into_owned();pending.drain(..split);let mut d=v.data.lock().unwrap();if d.closed{break}if let Some(p)=attention(&text){d.attention_pattern=Some(p.into())}d.seq+=1;let seq=d.seq;d.bytes+=text.len();d.chunks.push_back((seq,text));while d.bytes>MAX_BUFFER&&d.chunks.len()>1{if let Some((_,s))=d.chunks.pop_front(){d.bytes-=s.len();}}}});
  views.insert(token.clone(),view.clone());Ok((token,view))
 }
 fn get(&self,token:&str)->ErrResult<Arc<View>>{self.0.lock().unwrap().get(token).cloned().ok_or_else(||err(StatusCode::NOT_FOUND,"Unknown terminal view"))}
 fn close(&self,token:&str){if let Some(v)=self.0.lock().unwrap().remove(token){v.close()}}
}
fn attention(text:&str)->Option<&'static str> {
 use std::sync::OnceLock;
 static PATTERNS:OnceLock<Vec<(&'static str,regex::Regex)>>=OnceLock::new();
 static ANSI:OnceLock<regex::Regex>=OnceLock::new();
 let ansi=ANSI.get_or_init(||regex::Regex::new(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))").unwrap());
 let clean=ansi.replace_all(text,"");
 PATTERNS.get_or_init(||[r"(?i)\b(?:y/n)\b",r"(?i)\[y/n\]",r"(?i)do you want to (?:proceed|continue)",r"(?i)allow .{0,40}\?\)?\s*\[",r"❯\s*1\.\s*Yes",r"(?i)\bapprove\b",r"(?i)\bpermission\b"].into_iter().map(|p|(p,regex::Regex::new(p).unwrap())).collect()).iter().find_map(|(p,r)|r.is_match(&clean).then_some(*p))
}
fn write_view(view:&View,text:&str)->ErrResult<()> {
 let status=view.status();if status["alive"]!=true{return Err(err(StatusCode::GONE,"Terminal view has ended."))}if status["ready"]!=true&&!device_report(text){return Err(err(StatusCode::CONFLICT,"Waiting for native Hermes to confirm the selected session."))}
 let mut d=view.data.lock().unwrap();if view.writer.lock().unwrap().write_all(text.as_bytes()).is_err(){return Err(err(StatusCode::GONE,"Terminal view has ended."))}d.seen=Instant::now();d.attention_pattern=None;Ok(())
}
pub async fn handle_get(manager:Manager,action:String,headers:HeaderMap)->Response {
 if headers.get("X-OilSlick-Terminal").and_then(|x|x.to_str().ok())!=Some("1"){return error_response(err(StatusCode::FORBIDDEN,"Use the same-origin terminal client."))}
 match action.as_str(){
 "presets"=>{let rows:Vec<_>=crate::presets::table().into_iter().map(|p|{let available=p.id=="custom"||crate::presets::resolve(p.command).is_some();let reason=if available{None}else{Some(format!("{} not found on PATH",p.command))};let mut row=serde_json::to_value(p).unwrap();row["available"]=json!(available);row["reason"]=json!(reason);row}).collect();Json(json!({"ok":true,"presets":rows})).into_response()},
 "sessions"=>{let views:Vec<_>=manager.0.lock().unwrap().iter().map(|(t,v)|(t.clone(),v.clone())).collect();let sessions:Vec<_>=views.into_iter().map(|(t,v)|{let s=v.status();let attention=v.data.lock().unwrap().attention_pattern.is_some();json!({"token":t,"label":v.label,"kind":if v.preset.is_some(){"preset"}else{"hermes"},"preset":v.preset.as_ref().map(|p|p.id),"provider":v.preset.as_ref().map_or("hermes",|p|p.provider),"workspace":v.workspace,"attention":attention,"needs_you":attention,"alive":s["alive"],"seq":s["seq"]})}).collect();Json(json!({"ok":true,"sessions":sessions})).into_response()},
 _=>error_response(err(StatusCode::NOT_FOUND,"Unknown terminal operation"))}
}
fn error_response((code,message):(StatusCode,String))->Response{(code,Json(json!({"ok":false,"error":message}))).into_response()}
fn device_report(s:&str)->bool {let b=s.as_bytes(); b.len()>=3&&b[0]==27&&b[1]==b'['&&matches!(*b.last().unwrap(),b'c'|b'R'|b'n')&&b[2..b.len()-1].iter().all(|x|x.is_ascii_digit()||*x==b';'||*x==b'?')}
pub async fn handle(manager:Manager,action:String,headers:HeaderMap,body:Bytes)->Response {
 if headers.get("X-OilSlick-Terminal").and_then(|x|x.to_str().ok())!=Some("1"){return error_response(err(StatusCode::FORBIDDEN,"Use the same-origin terminal client."))}
 if body.is_empty()||body.len()>1048576{return error_response(err(StatusCode::PAYLOAD_TOO_LARGE,"Invalid terminal request size"))}
 let data:Value=match serde_json::from_slice(&body){Ok(v)=>v,Err(_)=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid JSON request"))};if !data.is_object(){return error_response(err(StatusCode::BAD_REQUEST,"Expected an object"))}
 if action=="spawn" {let m=manager.clone();return match tokio::task::spawn_blocking(move||m.spawn(&data)).await {Ok(Ok((token,v)))=>{let mut s=v.status();s["ok"]=json!(true);s["token"]=json!(token);Json(s).into_response()},Ok(Err(e))=>error_response(e),Err(_)=>error_response(err(StatusCode::SERVICE_UNAVAILABLE,"Terminal could not start"))};}
 if action=="broadcast" {
  let text=match data["data"].as_str().filter(|s|!s.is_empty()&&s.len()<=262144){Some(t)=>t,None=>return error_response(err(StatusCode::BAD_REQUEST,"Broadcast data must be a nonempty string below 256 KiB"))};
  let tokens=match data.get("tokens"){None=>None,Some(v)=>match v.as_array(){Some(a)=>{let mut out=Vec::new();for v in a{match v.as_str().filter(|s|!s.is_empty()){Some(s)=>out.push(s.to_string()),None=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid target token"))}}Some(out)},None=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid target list"))}};
  let workspace=match data.get("workspace"){None=>None,Some(v)=>match v.as_str().filter(|s|valid_id(s)){Some(s)=>Some(s),None=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid workspace"))}};
  if tokens.as_ref().map_or(true,|v|v.is_empty())&&workspace.is_none(){return error_response(err(StatusCode::BAD_REQUEST,"No broadcast targets"))}
  let map=manager.0.lock().unwrap();let mut selected:Vec<String>=match &tokens{Some(t)=>t.clone(),None=>map.iter().filter(|(_,v)|v.workspace.as_deref()==workspace).map(|(t,_)|t.clone()).collect()};selected.sort();selected.dedup();let targets:Vec<_>=selected.into_iter().map(|t|{let v=map.get(&t).cloned();(t,v)}).collect();drop(map);
  if targets.is_empty(){return error_response(err(StatusCode::BAD_REQUEST,"No broadcast targets"))}let mut message=text.to_owned();if !message.ends_with('\r'){message.push('\r')}let(mut sent,mut skipped)=(Vec::new(),Vec::new());for (token,view) in targets {let result=match view{None=>Err(err(StatusCode::NOT_FOUND,"Unknown terminal view")),Some(v) if workspace.is_some()&&v.workspace.as_deref()!=workspace=>Err(err(StatusCode::BAD_REQUEST,"Workspace does not match")),Some(v)=>write_view(&v,&message)};match result{Ok(())=>sent.push(token),Err((_,reason))=>skipped.push(json!({"token":token,"reason":reason}))}}return Json(json!({"ok":true,"sent":sent,"skipped":skipped})).into_response();
 }
 if action=="open" {
  let (cols,rows)=match dimensions(&data,true){Ok(x)=>x,Err(e)=>return error_response(e)};
  let id=data["agent_id"].as_str().unwrap_or("").to_owned();let m=manager.clone();
  return match tokio::task::spawn_blocking(move||m.open(&id,cols,rows)).await {Ok(Ok((token,v)))=>{let mut s=v.status();s["ok"]=json!(true);s["token"]=json!(token);Json(s).into_response()},Ok(Err(e))=>error_response(e),Err(_)=>error_response(err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))};
 }
 let token=data["token"].as_str().unwrap_or("");if action=="close"{manager.close(token);return Json(json!({"ok":true})).into_response()}
 let view=match manager.get(token){Ok(v)=>v,Err(e)=>return error_response(e)};
 match action.as_str() {
  "status"=>{view.data.lock().unwrap().seen=Instant::now();let mut s=view.status();s["ok"]=json!(true);Json(s).into_response()},
  "input"=>{let text=match data["data"].as_str().filter(|s|s.len()<=262144){Some(s)=>s,None=>return error_response(err(StatusCode::BAD_REQUEST,"Terminal input must be a string below 256 KiB"))};if let Err(e)=write_view(&view,text){return error_response(e)}Json(json!({"ok":true})).into_response()},
  "resize"=>{let (cols,rows)=match dimensions(&data,false){Ok(x)=>x,Err(e)=>return error_response(e)};if view.data.lock().unwrap().closed{return error_response(err(StatusCode::GONE,"Terminal view has ended."))}view.data.lock().unwrap().seen=Instant::now();if view.master.lock().unwrap().resize(PtySize{cols,rows,pixel_width:0,pixel_height:0}).is_err(){return error_response(err(StatusCode::GONE,"Terminal view has ended."))}Json(json!({"ok":true})).into_response()},
  "stream"=>{let after=match data.get("after"){None=>0,Some(v)=>match v.as_u64(){Some(n)=>n,None=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid stream cursor"))}};if let Err(e)=view.read_after(after){return error_response(e)}
   let stream=async_stream::stream!{let mut after=after;let mut last=String::new();let mut heartbeat=Instant::now();loop {let rows=match view.read_after(after){Ok(r)=>r,Err((_,e))=>{yield Ok::<_,std::convert::Infallible>(format!("{}\n",json!({"type":"error","error":e})));break}};for (seq,text) in rows {after=seq;yield Ok(format!("{}\n",json!({"type":"output","seq":seq,"data":text})));}let state=view.status();let encoded=state.to_string();if encoded!=last||heartbeat.elapsed()>Duration::from_secs(10){yield Ok(format!("{encoded}\n"));last=encoded;heartbeat=Instant::now();}if state["closed"]==true || (state["alive"]==false&&after>=state["seq"].as_u64().unwrap_or(0)){break}tokio::time::sleep(Duration::from_millis(200)).await;}};
   ([(header::CONTENT_TYPE,"application/x-ndjson; charset=utf-8"),(header::CACHE_CONTROL,"no-store"),(header::X_CONTENT_TYPE_OPTIONS,"nosniff")],Body::from_stream(stream)).into_response()},
  _=>error_response(err(StatusCode::NOT_FOUND,"Unknown terminal operation"))
 }
}
#[cfg(test)] mod tests {use super::*;#[test]fn validates_identifiers_and_reports(){assert!(valid_id("abc-123_xyz.test"));assert!(!valid_id("../test"));assert!(!valid_id(&"x".repeat(181)));assert!(device_report("\x1b[?1;2c"));assert!(!device_report("hello\r"));}#[test]fn bounds_size(){assert_eq!(dimensions(&json!({}),true).unwrap(),(80,24));assert!(dimensions(&json!({"cols":19,"rows":24}),false).is_err());}}

#[cfg(test)] mod attention_tests {use super::*;#[test]fn matches_prompts(){for s in ["Proceed (y/n)","\x1b[32m[Y/n]\x1b[0m", "[y/N]", "Do you want to continue", "Allow access? [y]", "❯ 1. Yes", "Approve?", "Permission required"]{assert!(attention(s).is_some(),"{s}");}for s in ["Compilation complete", "hello world", "unapproved"]{assert!(attention(s).is_none(),"{s}");}}
 #[cfg(windows)]
 #[tokio::test] async fn real_pty_sessions_and_broadcast() {
  let m=Manager::default();let mut h=HeaderMap::new();h.insert("X-OilSlick-Terminal","1".parse().unwrap());
  let (a,va)=m.spawn(&json!({"preset":"cmd","workspace":"test"})).unwrap();let (b,vb)=m.spawn(&json!({"preset":"cmd","workspace":"test"})).unwrap();
  let r=handle_get(m.clone(),"sessions".into(),h.clone()).await;assert_eq!(r.status(),StatusCode::OK);
  // ConPTY asks the terminal emulator for cursor position during startup.
  write_view(&va,"\x1b[1;1R").unwrap();write_view(&vb,"\x1b[1;1R").unwrap();
  tokio::time::sleep(Duration::from_millis(500)).await;
  let r=handle(m.clone(),"broadcast".into(),h.clone(),Bytes::from(r#"{"workspace":"test","data":"echo OIL16_BROADCAST"}"#)).await;assert_eq!(r.status(),StatusCode::OK);
  let payload:Value=serde_json::from_slice(&axum::body::to_bytes(r.into_body(),65536).await.unwrap()).unwrap();assert_eq!(payload["sent"].as_array().unwrap().len(),2);
  for _ in 0..50 {if [&va,&vb].iter().all(|v|v.read_after(0).unwrap().iter().any(|(_,s)|s.contains("OIL16_BROADCAST"))){break}tokio::time::sleep(Duration::from_millis(100)).await;}
  assert!([&va,&vb].iter().all(|v|v.read_after(0).unwrap().iter().any(|(_,s)|s.contains("OIL16_BROADCAST"))),"a={:?} b={:?}",va.read_after(0).unwrap(),vb.read_after(0).unwrap());
  m.close(&a);m.close(&b);assert!(m.0.lock().unwrap().is_empty());
 }
}
