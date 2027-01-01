//! Guarded Hermes stop operations. Never infer a parent session to stop a child.
use serde_json::{json, Value};
use std::{collections::HashSet, path::PathBuf, time::{Duration, Instant}};

fn home() -> PathBuf { std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default() }
fn master_ids() -> HashSet<String> {
    let mut ids=HashSet::new();
    if let Ok(id)=std::env::var("OMNI_MASTER_ID") { if !id.trim().is_empty() { ids.insert(id.trim().to_owned()); } }
    for name in [".oilslick-master-session", ".oilslick-master-sessions"] {
        if let Ok(s)=std::fs::read_to_string(home().join(name)) { ids.extend(s.lines().map(str::trim).filter(|s|!s.is_empty()).map(str::to_owned)); }
    }
    ids
}
fn guarded(id:&str, keep:&[String], masters:&HashSet<String>, agent:Option<&Value>) -> Option<Value> {
    let error=if keep.iter().any(|k|k==id) { "this is the session running your conversation - it is protected" }
    else if masters.contains(id) || agent.is_some_and(|a|a["master"]==true || (a["kind"]=="voice" && a["platform"]=="voice")) { "the master voice session can never be killed from the office" }
    else { return None };
    Some(json!({"ok":false,"reason":"master","stopped":false,"id":id,"error":error}))
}
fn unknown(id:&str, why:impl AsRef<str>) -> Value { json!({"ok":false,"reason":"unknown-mapping","stopped":false,"id":id,"error":why.as_ref()}) }
fn valid_id(id:&str)->bool { id.len()>=4 && id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-'|b':')) }
fn database()->Result<rusqlite::Connection,rusqlite::Error> {
    let path=home().join("AppData/Local/hermes/state.db");
    let db=rusqlite::Connection::open_with_flags(path,rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(Duration::from_secs(2))?;
    // Test the sessions table before any stop, including for unknown IDs.
    db.query_row("SELECT count(*) FROM sessions",[],|r|r.get::<_,i64>(0))?;
    Ok(db)
}
fn short(s:&str,n:usize)->String { let s=s.split_whitespace().collect::<Vec<_>>().join(" "); if s.chars().count()>n {format!("{}…",s.chars().take(n.saturating_sub(1)).collect::<String>())} else {s} }
async fn gateway_cancel(id:&str)->Value {
    let base=std::env::var("OMNI_GATEWAY_URL").unwrap_or_else(|_|"http://127.0.0.1:8642".into());
    let url=format!("{}/v1/runs/{}",base.trim_end_matches('/'),id);
    let client=match reqwest::Client::builder().timeout(Duration::from_secs(4)).build() { Ok(c)=>c,Err(_)=>return json!({"ok":false,"reason":"gateway-unreachable","accepted":false,"error":"the gateway stop interface is unreachable — nothing was stopped"}) };
    let key=std::env::var("TALK_API_SERVER_KEY").ok().filter(|s|!s.is_empty()).or_else(||std::env::var("API_SERVER_KEY").ok()).unwrap_or_default();
    let auth=|req:reqwest::RequestBuilder| if key.is_empty() {req} else {req.bearer_auth(&key)};
    let response=match auth(client.post(format!("{url}/stop"))).json(&json!({})).send().await { Ok(r)=>r,Err(_)=>return json!({"ok":false,"reason":"gateway-unreachable","accepted":false,"error":"the gateway stop interface is unreachable — nothing was stopped"}) };
    let status=response.status(); let data=response.json::<Value>().await.unwrap_or(json!({}));
    if !status.is_success() {
        let code=data["error"]["code"].as_str().unwrap_or(""); let message=data["error"]["message"].as_str().unwrap_or("");
        let prefix=match code {"run_not_found"=>"the gateway has no run with that id","run_not_active"=>"the gateway knows the run but it is not active in this process",_=>""};
        let error=if prefix.is_empty(){format!("the gateway answered HTTP {}{}",status.as_u16(),if message.is_empty(){" — it did not stop this run".into()}else{format!(" — {message}")})}else{format!("{prefix}: {message}")};
        return json!({"ok":false,"reason":"gateway-refused","accepted":false,"error":short(&error,220)});
    }
    if let Some(echo)=data["run_id"].as_str().filter(|s|!s.is_empty()&&*s!=id) {return json!({"ok":false,"reason":"gateway-refused","accepted":false,"error":format!("the gateway answered for run {echo}, not {id} — nothing verified")});}
    let read=match auth(client.get(&url)).send().await { Ok(r)=>r.json::<Value>().await.unwrap_or(json!({})),Err(_)=>return json!({"ok":false,"reason":"gateway-unverified","accepted":true,"error":"the gateway accepted the stop but its status could not be read back — not claiming it stopped"}) };
    let state=read["status"].as_str().unwrap_or("").trim().to_lowercase();
    if ["completed","failed","cancelled","interrupted","stopping"].contains(&state.as_str()) { return json!({"ok":true,"stopped":true,"accepted":true,"via":"gateway POST /v1/runs/{run_id}/stop","state":state,"out":short(&json!({"stop":data,"status":read}).to_string(),200)}); }
    json!({"ok":false,"reason":"gateway-no-op","accepted":status.as_u16()==200,"error":format!("the gateway answered HTTP {} but the run still reports '{}' — nothing was stopped",status.as_u16(),if state.is_empty(){"unknown"}else{&state})})
}
fn discard(id:String)->(i32,String) {
    use std::{io::Read, process::{Command,Stdio}};
    let scripts=home().join("AppData/Roaming/uv/tools/hermes-agent/Scripts");
    let exe=scripts.join("hermes.exe");
    let mut cmd=Command::new(if exe.is_file(){exe}else{PathBuf::from("hermes")});
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let mut child=match cmd.args(["sessions","discard",&id]).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn(){Ok(p)=>p,Err(e)=>return (1,e.to_string())};
    // Drain pipes concurrently so a verbose CLI cannot block on a full pipe.
    let stdout=child.stdout.take(); let stderr=child.stderr.take();
    let reader=std::thread::spawn(move || {let mut out=String::new(); if let Some(mut r)=stdout {let _=r.read_to_string(&mut out);} out});
    let errors=std::thread::spawn(move || {let mut out=String::new(); if let Some(mut r)=stderr {let _=r.read_to_string(&mut out);} out});
    let started=Instant::now();
    let code=loop {match child.try_wait(){Ok(Some(s))=>break s.code().unwrap_or(1),Ok(None) if started.elapsed()<Duration::from_secs(30)=>std::thread::sleep(Duration::from_millis(50)),_=>{let _=child.kill();let _=child.wait();break 124}}};
    let out=format!("{}{}",reader.join().unwrap_or_default(),errors.join().unwrap_or_default());
    if code==124 {(124,"hermes timed out".into())}else{(code,out)}
}
pub async fn one(id:&str,keep:&[String],agent:Option<&Value>)->Value {
    let id=id.trim();
    if id.is_empty(){return unknown("","no agent id")}
    if let Some(v)=guarded(id,keep,&master_ids(),agent){return v}
    if !valid_id(id){return unknown(id,format!("unusable agent id: {id}"))}
    // Validate the store without keeping a non-Send SQLite handle across awaits.
    if tokio::task::spawn_blocking(||database().map(|_|())).await.ok().and_then(Result::ok).is_none(){return unknown(id,"Hermes' session store could not be read, so no stop can be mapped safely — nothing was stopped")}
    let gw=gateway_cancel(id).await;
    if gw["ok"]==true{return json!({"ok":true,"stopped":true,"id":id,"via":gw["via"],"state":gw["state"],"out":gw["out"]})}
    let query_id=id.to_owned();
    let row=tokio::task::spawn_blocking(move || database().and_then(|db|db.query_row("SELECT ended_at FROM sessions WHERE id=?",[query_id],|r|r.get::<_,Option<f64>>(0)))).await;
    let ended=match row {Ok(Ok(v))=>v, Ok(Err(rusqlite::Error::QueryReturnedNoRows))=>{
        if agent.is_some_and(|a|matches!(a["kind"].as_str(),Some("subagent"|"background"))) {return json!({"ok":false,"reason":"child","stopped":false,"id":id,"error":"this is a subagent of a live parent - stop the parent to end it"})}
        return unknown(id,format!("Hermes has no record of {id} and the gateway would not stop it ({}: {}) — nothing was stopped",gw["reason"].as_str().unwrap_or(""),gw["error"].as_str().unwrap_or("")));
    },_=>return unknown(id,"Hermes' session store could not be read, so no stop can be mapped safely — nothing was stopped")};
    if ended.is_some_and(|v|v!=0.0){return json!({"ok":false,"reason":"already-ended","stopped":false,"id":id,"error":"Hermes already recorded this session as ended — nothing to stop"})}
    let (code,out)=tokio::task::spawn_blocking({let id=id.to_owned();move||discard(id)}).await.unwrap_or((1,"hermes refused the stop".into()));
    let low=out.to_lowercase();
    if code==0&&!low.contains("no session found")&&!low.contains("nothing to discard") {return json!({"ok":true,"stopped":true,"id":id,"via":"hermes sessions discard","out":short(&out,160)})}
    if low.contains("nothing to discard"){return json!({"ok":false,"reason":"not-stoppable","stopped":false,"id":id,"error":"Hermes knows this session but holds no live admission for it, so there is nothing to stop from here"})}
    if low.contains("no session found"){return unknown(id,"Hermes has no record of this session — it has already ended")}
    json!({"ok":false,"reason":"failed","stopped":false,"id":id,"error":if out.trim().is_empty(){"hermes refused the stop".into()}else{short(&out,220)}})
}
#[cfg(test)] mod tests {
    use super::*;
    #[test] fn protects_exact_master_keep_and_native_voice() {
        let ids=HashSet::from(["master-id".to_owned()]);
        assert_eq!(guarded("master-id",&[],&ids,None).unwrap()["reason"],"master");
        assert!(guarded("kept-id",&["kept-id".into()],&ids,None).is_some());
        assert!(guarded("voice",&[],&ids,Some(&json!({"kind":"voice","platform":"voice"}))).is_some());
        assert!(guarded("ordinary",&[],&ids,Some(&json!({"kind":"subagent","platform":"voice"}))).is_none());
    }
    #[test] fn id_validation_is_fail_closed() { assert!(valid_id("abc_123-:x")); assert!(!valid_id("../abc")); assert!(!valid_id("abc")); }
}
