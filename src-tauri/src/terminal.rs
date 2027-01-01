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
struct Data {chunks:VecDeque<(u64,String)>,bytes:usize,seq:u64,closed:bool,confirmed:bool,seen:Instant,error:String}
struct View { id:String,label:String,pid:u32,active:PathBuf,created:Instant, master:Mutex<Box<dyn MasterPty+Send>>, writer:Mutex<Box<dyn Write+Send>>,child:Mutex<Box<dyn Child+Send+Sync>>, data:Mutex<Data> }
impl View {
 fn status(&self)->Value {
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
  let _=std::fs::remove_file(&self.active);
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
  let view=Arc::new(View{id:id.into(),label,pid,active,created:Instant::now(),master:Mutex::new(pair.master),writer:Mutex::new(writer),child:Mutex::new(child),data:Mutex::new(Data{chunks:VecDeque::new(),bytes:0,seq:0,closed:false,confirmed:false,seen:Instant::now(),error:String::new()})});
  let v=view.clone();std::thread::spawn(move||{let mut buf=[0;65536];let mut pending=Vec::new();loop {let n=match reader.read(&mut buf){Ok(0)|Err(_)=>break,Ok(n)=>n};pending.extend_from_slice(&buf[..n]);let split=match std::str::from_utf8(&pending){Ok(_)=>pending.len(),Err(e) if e.error_len().is_none()=>e.valid_up_to(),Err(_)=>pending.len()};if split==0{continue}let text=String::from_utf8_lossy(&pending[..split]).into_owned();pending.drain(..split);let mut d=v.data.lock().unwrap();if d.closed{break}d.seq+=1;let seq=d.seq;d.bytes+=text.len();d.chunks.push_back((seq,text));while d.bytes>MAX_BUFFER&&d.chunks.len()>1{if let Some((_,s))=d.chunks.pop_front(){d.bytes-=s.len();}}}});
  views.insert(token.clone(),view.clone());Ok((token,view))
 }
 fn get(&self,token:&str)->ErrResult<Arc<View>>{self.0.lock().unwrap().get(token).cloned().ok_or_else(||err(StatusCode::NOT_FOUND,"Unknown terminal view"))}
 fn close(&self,token:&str){if let Some(v)=self.0.lock().unwrap().remove(token){v.close()}}
}
fn error_response((code,message):(StatusCode,String))->Response{(code,Json(json!({"ok":false,"error":message}))).into_response()}
fn device_report(s:&str)->bool {let b=s.as_bytes(); b.len()>=3&&b[0]==27&&b[1]==b'['&&matches!(*b.last().unwrap(),b'c'|b'R'|b'n')&&b[2..b.len()-1].iter().all(|x|x.is_ascii_digit()||*x==b';'||*x==b'?')}
pub async fn handle(manager:Manager,action:String,headers:HeaderMap,body:Bytes)->Response {
 if headers.get("X-OilSlick-Terminal").and_then(|x|x.to_str().ok())!=Some("1"){return error_response(err(StatusCode::FORBIDDEN,"Use the same-origin terminal client."))}
 if body.is_empty()||body.len()>1048576{return error_response(err(StatusCode::PAYLOAD_TOO_LARGE,"Invalid terminal request size"))}
 let data:Value=match serde_json::from_slice(&body){Ok(v)=>v,Err(_)=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid JSON request"))};if !data.is_object(){return error_response(err(StatusCode::BAD_REQUEST,"Expected an object"))}
 if action=="open" {
  let (cols,rows)=match dimensions(&data,true){Ok(x)=>x,Err(e)=>return error_response(e)};
  let id=data["agent_id"].as_str().unwrap_or("").to_owned();let m=manager.clone();
  return match tokio::task::spawn_blocking(move||m.open(&id,cols,rows)).await {Ok(Ok((token,v)))=>{let mut s=v.status();s["ok"]=json!(true);s["token"]=json!(token);Json(s).into_response()},Ok(Err(e))=>error_response(e),Err(_)=>error_response(err(StatusCode::SERVICE_UNAVAILABLE,"Native terminal could not start. Check the local server log."))};
 }
 let token=data["token"].as_str().unwrap_or("");if action=="close"{manager.close(token);return Json(json!({"ok":true})).into_response()}
 let view=match manager.get(token){Ok(v)=>v,Err(e)=>return error_response(e)};
 match action.as_str() {
  "status"=>{view.data.lock().unwrap().seen=Instant::now();let mut s=view.status();s["ok"]=json!(true);Json(s).into_response()},
  "input"=>{let text=match data["data"].as_str().filter(|s|s.len()<=262144){Some(s)=>s,None=>return error_response(err(StatusCode::BAD_REQUEST,"Terminal input must be a string below 256 KiB"))};let s=view.status();if s["alive"]!=true{return error_response(err(StatusCode::GONE,"Terminal view has ended."))}if s["ready"]!=true&&!device_report(text){return error_response(err(StatusCode::CONFLICT,"Waiting for native Hermes to confirm the selected session."))}view.data.lock().unwrap().seen=Instant::now();if view.writer.lock().unwrap().write_all(text.as_bytes()).is_err(){return error_response(err(StatusCode::GONE,"Terminal view has ended."))}Json(json!({"ok":true})).into_response()},
  "resize"=>{let (cols,rows)=match dimensions(&data,false){Ok(x)=>x,Err(e)=>return error_response(e)};if view.data.lock().unwrap().closed{return error_response(err(StatusCode::GONE,"Terminal view has ended."))}view.data.lock().unwrap().seen=Instant::now();if view.master.lock().unwrap().resize(PtySize{cols,rows,pixel_width:0,pixel_height:0}).is_err(){return error_response(err(StatusCode::GONE,"Terminal view has ended."))}Json(json!({"ok":true})).into_response()},
  "stream"=>{let after=match data.get("after"){None=>0,Some(v)=>match v.as_u64(){Some(n)=>n,None=>return error_response(err(StatusCode::BAD_REQUEST,"Invalid stream cursor"))}};if let Err(e)=view.read_after(after){return error_response(e)}
   let stream=async_stream::stream!{let mut after=after;let mut last=String::new();let mut heartbeat=Instant::now();loop {let rows=match view.read_after(after){Ok(r)=>r,Err((_,e))=>{yield Ok::<_,std::convert::Infallible>(format!("{}\n",json!({"type":"error","error":e})));break}};for (seq,text) in rows {after=seq;yield Ok(format!("{}\n",json!({"type":"output","seq":seq,"data":text})));}let state=view.status();let encoded=state.to_string();if encoded!=last||heartbeat.elapsed()>Duration::from_secs(10){yield Ok(format!("{encoded}\n"));last=encoded;heartbeat=Instant::now();}if state["closed"]==true || (state["alive"]==false&&after>=state["seq"].as_u64().unwrap_or(0)){break}tokio::time::sleep(Duration::from_millis(200)).await;}};
   ([(header::CONTENT_TYPE,"application/x-ndjson; charset=utf-8"),(header::CACHE_CONTROL,"no-store"),(header::X_CONTENT_TYPE_OPTIONS,"nosniff")],Body::from_stream(stream)).into_response()},
  _=>error_response(err(StatusCode::NOT_FOUND,"Unknown terminal operation"))
 }
}
#[cfg(test)] mod tests {use super::*;#[test]fn validates_identifiers_and_reports(){assert!(valid_id("abc-123_xyz.test"));assert!(!valid_id("../test"));assert!(!valid_id(&"x".repeat(181)));assert!(device_report("\x1b[?1;2c"));assert!(!device_report("hello\r"));}#[test]fn bounds_size(){assert_eq!(dimensions(&json!({}),true).unwrap(),(80,24));assert!(dimensions(&json!({"cols":19,"rows":24}),false).is_err());}}
