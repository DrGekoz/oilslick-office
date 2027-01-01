use serde_json::{json, Value};
use std::{collections::{HashMap, HashSet}, path::PathBuf, sync::Arc, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use tokio::sync::Mutex;

fn now() -> f64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64() }
fn text<'a>(v: &'a Value, k: &str) -> &'a str { v.get(k).and_then(Value::as_str).unwrap_or("") }
fn short(s: &str, max: usize) -> String { let s = s.split_whitespace().collect::<Vec<_>>().join(" "); if s.chars().count() > max { format!("{}…", s.chars().take(max-1).collect::<String>()) } else { s } }
fn vocab() -> Value { json!({"status":["working","thinking","waiting","idle","done","gone"],"status_default":"idle","activity":["typing","reading","browsing","running","delegating","working"],"voice":{"kind":"voice","platform":"voice","label":"hermes talk voice"}}) }
#[derive(Default, Clone)]
struct Annotation { title:String, source:String, tool:String, preview:String }
fn home() -> PathBuf { std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default() }
fn annotations() -> HashMap<String,Annotation> {
    let mut out = HashMap::new();
    let db = home().join("AppData/Local/hermes/state.db");
    let Ok(conn) = rusqlite::Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY) else { return out };
    let _ = conn.busy_timeout(Duration::from_secs(2));
    let Ok(mut stmt) = conn.prepare("SELECT id, title, source FROM sessions WHERE last_activity_at > ? ORDER BY last_activity_at DESC LIMIT 60") else { return out };
    let Ok(rows) = stmt.query_map([now()-86400.], |r| Ok((r.get::<_,String>(0)?, r.get::<_,Option<String>>(1)?.unwrap_or_default(), r.get::<_,Option<String>>(2)?.unwrap_or_default()))) else { return out };
    for (id,title,source) in rows.flatten() { out.insert(id, Annotation {title,source,..Default::default()}); }
    if out.is_empty() { return out; }
    let placeholders = std::iter::repeat("?").take(out.len()).collect::<Vec<_>>().join(",");
    let sql = format!("SELECT session_id, tool_calls FROM messages WHERE session_id IN ({placeholders}) AND role='assistant' AND tool_calls IS NOT NULL AND tool_calls != '[]' AND timestamp > ? ORDER BY id DESC LIMIT 500");
    let mut params: Vec<rusqlite::types::Value> = out.keys().map(|id| rusqlite::types::Value::Text(id.clone())).collect();
    params.push(rusqlite::types::Value::Real(now()-7200.));
    let Ok(mut stmt) = conn.prepare(&sql) else { return out };
    if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(params), |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))) {
        for (sid,calls) in rows.flatten() { if let Some(a)=out.get_mut(&sid) { if !a.tool.is_empty() {continue} if let Ok(Value::Array(calls))=serde_json::from_str::<Value>(&calls) { for c in calls { let f=&c["function"]; let name=text(f,"name"); if name.is_empty(){continue} a.tool=name.into(); let args:Value=serde_json::from_str(text(f,"arguments")).unwrap_or(Value::Null); for key in ["path","file_path","command","query","url","pattern","prompt","text","code","goal"] { if let Some(s)=args.get(key).and_then(Value::as_str).filter(|s|!s.is_empty()) {a.preview=s.into();break} } break; } } } }
    }
    if let Ok(mut stmt)=conn.prepare("SELECT content FROM messages WHERE session_id=? AND role='user' ORDER BY id LIMIT 1") { for (sid,a) in &mut out { if sid.starts_with("20") && a.title.is_empty() { if let Ok(s)=stmt.query_row([sid],|r|r.get::<_,String>(0)) { if !s.is_empty(){a.title=format!("Subagent: {}",short(&s,60));} } } } }
    out
}
fn masters() -> HashSet<String> { let mut ids=HashSet::new(); if let Ok(id)=std::env::var("OMNI_MASTER_ID") { if !id.trim().is_empty(){ids.insert(id.trim().to_owned());} } for name in [".oilslick-master-session",".oilslick-master-sessions"] { if let Ok(s)=std::fs::read_to_string(home().join(name)) { ids.extend(s.lines().map(str::trim).filter(|s|!s.is_empty()).map(str::to_owned)); } } ids }
fn reshape(raw:&Value, extra:&HashMap<String,Annotation>, ids:&HashSet<String>, timestamp:f64) -> Value {
 let mut agents=Vec::new();
 for a in raw["agents"].as_array().into_iter().flatten() {
  let id=text(a,"id"); let kind=if text(a,"kind").is_empty(){"main"}else{text(a,"kind")}; let meta=extra.get(id).cloned().unwrap_or_default(); let label=if !meta.title.is_empty(){meta.title.trim()}else{text(a,"label").trim()}; let label=if label.is_empty(){format!("{} {}",if kind=="subagent"||kind=="background"{"subagent"}else{"agent"},id.chars().rev().take(6).collect::<Vec<_>>().iter().rev().collect::<String>())}else{label.to_owned()};
  let updated=a.get("updated_at").and_then(Value::as_f64).filter(|x|*x!=0.).unwrap_or(timestamp); let status=if text(a,"status").is_empty(){"idle"}else{text(a,"status")};
  agents.push(json!({"master":!id.is_empty() && (ids.contains(id)||(kind=="voice"&&text(a,"platform")=="voice")),"id":id,"label":label,"title":meta.title,"kind":kind,"status":status,"tool":text(a,"tool"),"activity":text(a,"activity"),"detail":text(a,"detail"),"target":short(if meta.preview.is_empty(){text(a,"detail")}else{&meta.preview},110),"lastTool":meta.tool,"platform":text(a,"platform"),"source":meta.source,"parent":text(a,"parent"),"first_seen":a.get("first_seen"),"updated_at":a.get("updated_at"),"age":((timestamp-updated)*10.).round()/10.}));
 }
 let rows=raw["leaderboard"].as_array().cloned().unwrap_or_default(); let mine=rows.iter().find(|r|text(r,"id").eq_ignore_ascii_case("DrGekoz")).or_else(||rows.first());
 let mut stats=json!({"ops":0,"calls":0,"sessions":0,"ran_ms":0,"agents":agents.len()}); if let Some(m)=mine { for (out,key) in [("ops","ops"),("calls","tools"),("sessions","sessions"),("ran_ms","time_ms")] {stats[out]=m.get(key).cloned().filter(|v|!v.is_null()).unwrap_or(json!(0));} stats["name"]=json!(if text(m,"name").is_empty(){"DrGekoz"}else{text(m,"name")}); stats["tier"]=m["tier"].get("t").cloned().unwrap_or(Value::Null); stats["tierName"]=m["tier"].get("name").cloned().unwrap_or(if m["tier"].is_object(){Value::Null}else{json!("")}); }
 let mut counts=json!({"live":agents.len(),"working":0,"thinking":0,"waiting":0,"idle":0,"done":0,"subagents":0}); for a in &agents { let s=text(a,"status"); if ["working","thinking","waiting","idle","done"].contains(&s) {counts[s]=json!(counts[s].as_u64().unwrap_or(0)+1);} if ["subagent","background"].contains(&text(a,"kind")) {counts["subagents"]=json!(counts["subagents"].as_u64().unwrap_or(0)+1);} }
 let board:Vec<Value>=rows.iter().take(12).map(|r|{let mut o=serde_json::Map::new(); for k in ["id","name","ops","tools","sessions","time_ms"]{o.insert(k.into(),r.get(k).cloned().unwrap_or(Value::Null));} Value::Object(o)}).collect();
 json!({"ok":true,"agents":agents,"stats":stats,"counts":counts,"leaderboard":board,"vocab":vocab(),"ts":timestamp})
}
struct Cache { raw:Option<Value>, at:Option<Instant>, fetch:Value }
#[derive(Clone)] pub struct Bridge { url:String, ttl:f64, client:reqwest::Client, cache:Arc<Mutex<Cache>> }
impl Bridge {
 pub fn new(url:String, ttl:f64)->Self { Self{url:url.trim_end_matches('/').to_owned(),ttl,client:reqwest::Client::builder().timeout(Duration::from_secs(4)).build().expect("http client"),cache:Arc::new(Mutex::new(Cache{raw:None,at:None,fetch:json!({"ok":false,"at":0.0,"ms":0.0,"error":"never connected","events":0})}))} }
 pub fn configured()->Self { Self::new(std::env::var("OMNI_PIXEL_OFFICE_URL").unwrap_or_else(|_|"http://127.0.0.1:8113".into()),std::env::var("OMNI_OFFICE_TTL").ok().and_then(|s|s.parse::<f64>().ok()).filter(|n|n.is_finite()&&*n>=0.).unwrap_or(4.5)) }
 async fn fetch(&self, force:bool)->Result<Value,String> { let mut cache=self.cache.lock().await; if !force && cache.at.is_some_and(|t|t.elapsed().as_secs_f64()<self.ttl) { if let Some(raw)=&cache.raw { return Ok(raw.clone()) } } let start=Instant::now(); let result=async { self.client.get(format!("{}/state",self.url)).send().await.map_err(|e|e.to_string())?.error_for_status().map_err(|e|e.to_string())?.json::<Value>().await.map_err(|e|e.to_string()) }.await; let ms=(start.elapsed().as_secs_f64()*10000.).round()/10.; match result { Ok(raw)=>{let events=raw["agents"].as_array().map_or(0,Vec::len);cache.fetch=json!({"ok":true,"at":now(),"ms":ms,"error":"","events":events});cache.at=Some(Instant::now());cache.raw=Some(raw.clone());Ok(raw)},Err(err)=>{cache.fetch["ok"]=json!(false);cache.fetch["at"]=json!(now());cache.fetch["ms"]=json!(ms);cache.fetch["error"]=json!(err);cache.raw=None;cache.at=None;Err(err)} } }
 pub async fn state(&self)->Value { match self.fetch(false).await { Ok(raw)=>{let extra=tokio::task::spawn_blocking(annotations).await.unwrap_or_default();let mut ids=masters(); if ids.is_empty() { if let Some(first)=raw["agents"].as_array().into_iter().flatten().filter(|a|text(a,"id").starts_with("local-")).min_by(|a,b|a["first_seen"].as_f64().unwrap_or(0.).total_cmp(&b["first_seen"].as_f64().unwrap_or(0.))) { let id=text(first,"id"); if !id.is_empty() { let content=format!("{id}\n"); let _=std::fs::write(home().join(".oilslick-master-session"),&content); let _=std::fs::write(home().join(".oilslick-master-sessions"),&content); ids.insert(id.to_owned()); } } } reshape(&raw,&extra,&ids,now())},Err(e)=>json!({"ok":false,"error":format!("pixel office unreachable: {e}"),"agents":[],"stats":{},"leaderboard":[],"vocab":vocab()})} }
 pub async fn health(&self)->Value { if !self.cache.lock().await.fetch["ok"].as_bool().unwrap_or(false) {let _=self.fetch(true).await;} let fetch=self.cache.lock().await.fetch.clone();json!({"ok":fetch["ok"],"version":"1.3.1","url":self.url,"transport":"http-poll","websocket":null,"last_fetch":fetch,"cache_ttl_s":self.ttl}) }
}
#[cfg(test)] mod tests { use super::*;
 #[test] fn captured_state_has_v1_contract(){let raw:Value=serde_json::from_str(include_str!("../tests/fixtures/pixel-state.json")).unwrap();let out=reshape(&raw,&HashMap::new(),&HashSet::new(),1800000000.);let mut keys=out.as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>();keys.sort();assert_eq!(keys,vec!["agents","counts","leaderboard","ok","stats","ts","vocab"]);let mut agent=out["agents"][0].as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>();agent.sort();assert_eq!(agent,vec!["activity","age","detail","first_seen","id","kind","label","lastTool","master","parent","platform","source","status","target","title","tool","updated_at"]);assert_eq!(out["agents"].as_array().unwrap().len(),raw["agents"].as_array().unwrap().len());}
 #[tokio::test] async fn unreachable_never_invents_agents(){let b=Bridge::new("http://127.0.0.1:1".into(),4.5);let v=b.state().await;assert_eq!(v["ok"],false);assert_eq!(v["agents"],json!([]));assert!(v["error"].as_str().unwrap().contains("unreachable"));assert_eq!(b.health().await["ok"],false);}
}
