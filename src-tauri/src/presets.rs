//! Terminal preset metadata and Windows PATH resolution.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Clone, Serialize)]
pub struct Preset {
    pub id: &'static str, pub name: &'static str, pub command: &'static str,
    pub args: &'static [&'static str], pub skip_flag: Option<&'static str>,
    pub brand_color: &'static str, pub startup_delay_ms: u64, pub provider: &'static str,
}
macro_rules! p { ($id:expr,$name:expr,$cmd:expr,$args:expr,$flag:expr,$color:expr,$provider:expr) => { Preset{id:$id,name:$name,command:$cmd,args:$args,skip_flag:$flag,brand_color:$color,startup_delay_ms:300,provider:$provider} }; }
pub fn table() -> Vec<Preset> { vec![
 p!("claude","Claude Code","claude",&[],Some("--dangerously-skip-permissions"),"#D97757","claude"),
 p!("codex","Codex","codex",&[],Some("--dangerously-bypass-approvals-and-sandbox"),"#10A37F","codex"),
 p!("gemini","Gemini CLI","gemini",&[],Some("--yolo"),"#4285F4","gemini"),
 p!("grok","Grok Build","grok",&[],Some("--always-approve"),"#A0A0A0","grok"),
 p!("antigravity","Antigravity","agy",&[],None,"#8B5CF6","antigravity"),
 p!("muse","Muse Code","muse",&[],None,"#E879F9","muse"),
 p!("opencode","OpenCode","opencode",&[],None,"#F59E0B","opencode"),
 p!("copilot","GitHub Copilot","copilot",&[],Some("--allow-all"),"#6E40C9","copilot"),
 p!("cursor","Cursor Agent","agent",&[],Some("--force"),"#7C9CF5","cursor"),
 p!("droid","Droid","droid",&[],Some("--skip-permissions-unsafe"),"#F97316","droid"),
 p!("goose","Goose","goose",&[],None,"#A3E635","goose"),
 p!("aider","Aider","aider",&[],None,"#22C55E","aider"),
 p!("minimax","MiniMax","mmx",&["text","chat"],None,"#F43F5E","minimax"),
 p!("hermes","Hermes Agent","hermes",&[],None,"#F59E0B","hermes"),
 p!("kimi","Kimi","kimi",&[],None,"#6366F1","kimi"),
 p!("kilocode","Kilocode","kilo",&[],None,"#FACC15","kilocode"),
 p!("powershell","PowerShell","pwsh",&["-NoLogo"],None,"#5391FE","shell"),
 p!("cmd","Command Prompt","cmd",&["/K"],None,"#666666","shell"),
 p!("git-bash","Git Bash","bash",&["-i"],None,"#F05032","shell"),
 p!("custom","Custom","",&[],None,"#999999","custom"),
] }
// Semicolon-delimited Windows PATH, with a supplied file predicate for pure tests.
fn resolve_with(path: &str, command: &str, exists: impl Fn(&Path)->bool) -> Option<PathBuf> {
 if command.is_empty() || command.contains(['/', '\\', ':']) { return None; }
 for dir in path.split(';').map(|s|s.trim().trim_matches('"')).filter(|s|!s.is_empty()) {
  for suffix in ["", ".exe", ".cmd", ".bat", ".COM"] {
   let candidate=Path::new(dir).join(format!("{command}{suffix}"));
   if exists(&candidate) {return Some(candidate)}
   // Windows filesystems resolve casing; this also supports case-sensitive test filesystems.
   if let Ok(entries)=std::fs::read_dir(dir) { if let Some(e)=entries.flatten().find(|e| e.file_name().to_string_lossy().eq_ignore_ascii_case(&format!("{command}{suffix}")) && exists(&e.path())) {return Some(e.path())} }
  }
 }
 None
}
pub fn resolve_path(path:&str, command:&str)->Option<PathBuf> { resolve_with(path,command,Path::is_file) }
pub fn resolve(command:&str)->Option<PathBuf> { resolve_path(&std::env::var_os("PATH").unwrap_or_default().to_string_lossy(),command) }
#[cfg(test)] mod tests {
 use super::*;
 #[test] fn metadata() {let t=table();assert_eq!(t.len(),20);assert_eq!(t.iter().filter(|p|p.skip_flag.is_some()).count(),7);}
 #[test] fn detects_path_extensions() {let test=|p:&Path|p.to_string_lossy().replace('\\',"/").eq_ignore_ascii_case("C:/bin/CLAUDE.CMD");assert!(resolve_with("C:/other;C:/bin","claude",test).is_some());assert!(resolve_with("C:/other","claude",test).is_none());assert!(resolve_with("C:/bin","../claude",test).is_none());}
}
