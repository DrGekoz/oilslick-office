//! Provider feed wiring: polls the Codex + Claude transcript readers and
//! merges their records into the Hermes-shaped `/api/office` payload.

use crate::providers::{self, ClaudeReader, CodexReader, ProviderSnapshot, ProviderState};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

/// Provider feed toggles, persisted as JSON in the app settings folder.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Toggles {
    #[serde(default = "yes")]
    pub hermes: bool,
    #[serde(default = "yes")]
    pub codex: bool,
    #[serde(default = "yes")]
    pub claude: bool,
}

fn yes() -> bool {
    true
}

impl Default for Toggles {
    fn default() -> Self {
        Self { hermes: true, codex: true, claude: true }
    }
}

impl Toggles {
    pub fn get(&self, id: &str) -> Option<bool> {
        match id {
            "hermes" => Some(self.hermes),
            "codex" => Some(self.codex),
            "claude" => Some(self.claude),
            _ => None,
        }
    }

    pub fn set(&mut self, id: &str, enabled: bool) -> bool {
        match id {
            "hermes" => self.hermes = enabled,
            "codex" => self.codex = enabled,
            "claude" => self.claude = enabled,
            _ => return false,
        }
        true
    }
}

/// `%LOCALAPPDATA%\hermes\oilslick-office\settings.json` (or the home fallback).
pub fn settings_path() -> std::path::PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join("AppData").join("Local")))
        .unwrap_or_else(std::env::temp_dir);
    base.join("hermes").join("oilslick-office").join("settings.json")
}

fn load_toggles(path: &std::path::Path) -> Toggles {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get("providers").cloned())
        .and_then(|p| serde_json::from_value::<Toggles>(p).ok())
        .unwrap_or_default()
}

fn save_toggles(path: &std::path::Path, toggles: &Toggles) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut doc = std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| json!({}));
    doc["providers"] = serde_json::to_value(toggles).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
    std::fs::write(path, serde_json::to_string_pretty(&doc).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?)
}

pub struct Feeds {
    codex: Mutex<CodexReader>,
    claude: Mutex<ClaudeReader>,
    toggles: Mutex<Toggles>,
    path: std::path::PathBuf,
}

impl Default for Feeds {
    fn default() -> Self {
        let path = settings_path();
        let toggles = load_toggles(&path);
        Self::with_toggles(path, toggles)
    }
}

impl Feeds {
    pub fn with_toggles(path: std::path::PathBuf, toggles: Toggles) -> Self {
        Self {
            codex: Mutex::new(CodexReader::default()),
            claude: Mutex::new(ClaudeReader::default()),
            toggles: Mutex::new(toggles),
            path,
        }
    }

    pub fn toggles(&self) -> Toggles {
        *self.toggles.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Flip one feed on/off and persist it. `None` for an unknown provider id.
    pub fn set_toggle(&self, id: &str, enabled: bool) -> Option<Toggles> {
        let mut guard = self.toggles.lock().unwrap_or_else(|e| e.into_inner());
        if !guard.set(id, enabled) {
            return None;
        }
        let next = *guard;
        if let Err(e) = save_toggles(&self.path, &next) {
            eprintln!("oilslick-office: could not persist provider toggles: {e}");
        }
        Some(next)
    }

    /// Blocking poll of both transcript feeds. Call from `spawn_blocking`.
    pub fn poll(&self) -> (ProviderSnapshot, ProviderSnapshot) {
        let codex = self
            .codex
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .poll();
        let claude = self
            .claude
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .poll();
        (codex, claude)
    }
}

fn recount(agents: &[Value]) -> Value {
    let mut counts = json!({"live": agents.len(), "working": 0, "thinking": 0, "waiting": 0, "idle": 0, "done": 0, "subagents": 0});
    for a in agents {
        let status = a["status"].as_str().unwrap_or("");
        let bucket = if status == "tool" { "working" } else { status };
        if ["working", "thinking", "waiting", "idle", "done"].contains(&bucket) {
            counts[bucket] = json!(counts[bucket].as_u64().unwrap_or(0) + 1);
        }
        let kind = a["kind"].as_str().unwrap_or("");
        if ["subagent", "background"].contains(&kind) {
            counts["subagents"] = json!(counts["subagents"].as_u64().unwrap_or(0) + 1);
        }
    }
    counts
}

/// Fold Codex + Claude records into the payload `bridge.state()` produced.
pub fn merge_payload(mut base: Value, codex: ProviderSnapshot, claude: ProviderSnapshot) -> Value {
    let hermes_ok = base["ok"].as_bool().unwrap_or(false);
    let hermes: Vec<Value> = base["agents"].as_array().cloned().unwrap_or_default();
    let merged = providers::merge(hermes, codex.agents, claude.agents);
    let status = providers::provider_status(
        if hermes_ok {
            ProviderState::Ok
        } else {
            ProviderState::Missing
        },
        codex.state,
        claude.state,
        &merged,
    );
    let provider_counts = providers::provider_counts(&merged);
    base["ok"] = json!(hermes_ok || !merged.is_empty());
    base["counts"] = recount(&merged);
    base["agents"] = json!(merged);
    base["providers"] = json!(status);
    base["provider_counts"] = json!(provider_counts);
    base
}

/// Remove a disabled provider's rows and mark its status `disabled`.
fn hide_provider(out: &mut Value, id: &str, prefix: &str) {
    if let Some(agents) = out["agents"].as_array_mut() {
        agents.retain(|a| !a["id"].as_str().unwrap_or("").starts_with(prefix));
    }
    let counts = recount(out["agents"].as_array().map(|v| v.as_slice()).unwrap_or(&[]));
    out["counts"] = counts;
    out["providers"][id] = json!({"state": "disabled", "count": 0});
}

pub async fn office_state(
    bridge: crate::bridge::Bridge,
    feeds: Arc<Feeds>,
) -> Value {
    let toggles = feeds.toggles();
    let base = bridge.state().await;
    let poll_feeds = feeds.clone();
    let polled = tokio::task::spawn_blocking(move || poll_feeds.poll()).await;
    let mut out = match polled {
        Ok((codex, claude)) => merge_payload(base, codex, claude),
        Err(_) => base,
    };
    if !toggles.codex {
        hide_provider(&mut out, "codex", "codex:");
    }
    if !toggles.claude {
        hide_provider(&mut out, "claude", "claude:");
    }
    if !toggles.hermes {
        hide_provider(&mut out, "hermes", "hermes:");
    }
    out["ok"] = json!(out["agents"].as_array().map(|a| !a.is_empty()).unwrap_or(false));
    out["provider_toggles"] = json!({
        "hermes": toggles.hermes,
        "codex": toggles.codex,
        "claude": toggles.claude,
    });
    out
}

/// `GET /api/settings/providers` body.
pub fn provider_settings(feeds: &Feeds, office: &Value) -> Value {
    let toggles = feeds.toggles();
    let list: Vec<Value> = ["hermes", "codex", "claude"]
        .iter()
        .map(|id| {
            json!({
                "id": id,
                "enabled": toggles.get(id).unwrap_or(true),
                "status": office["providers"][id]["state"].as_str().unwrap_or("missing"),
                "count": office["providers"][id]["count"].as_u64().unwrap_or(0),
            })
        })
        .collect();
    json!({"ok": true, "providers": list})
}

/// `PATCH /api/settings/providers` — accepts `{"id":"codex","enabled":false}` or
/// `{"providers":{"codex":false}}`.
pub fn patch_providers(feeds: &Feeds, body: &[u8]) -> Result<Toggles, (u16, String)> {
    let doc: Value = serde_json::from_slice(body).map_err(|e| (400, format!("Invalid JSON: {e}")))?;
    if let Some(id) = doc["id"].as_str() {
        let enabled = doc["enabled"].as_bool().ok_or((400, "enabled must be a boolean".to_string()))?;
        return feeds
            .set_toggle(id, enabled)
            .ok_or((400, format!("Unknown provider: {id}")));
    }
    if let Some(map) = doc["providers"].as_object() {
        for (id, v) in map {
            let enabled = v.as_bool().ok_or((400, format!("{id}: enabled must be a boolean")))?;
            if feeds.set_toggle(id, enabled).is_none() {
                return Err((400, format!("Unknown provider: {id}")));
            }
        }
        return Ok(feeds.toggles());
    }
    Err((400, "Send {id, enabled} or {providers:{...}}".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::providers::AgentRecord;

    fn snapshot(state: ProviderState, n: usize) -> ProviderSnapshot {
        ProviderSnapshot {
            state,
            agents: (0..n)
                .map(|i| AgentRecord {
                    id: format!("s{i}"),
                    provider: "codex",
                    kind: "main",
                    label: format!("Session {i}"),
                    status: "working",
                    tool: String::new(),
                    detail: String::new(),
                    target: String::new(),
                    title: String::new(),
                    activity: "working",
                    age: 0.,
                    master: false,
                    parent: String::new(),
                    platform: "cli",
                    source: "codex".into(),
                    first_seen: 0.,
                    last_tool: String::new(),
                    updated_at: 0.,
                })
                .collect(),
        }
    }

    #[test]
    fn merge_keeps_hermes_rows_and_namespaces_ids() {
        let base = json!({"ok": true, "agents": [{"id": "local-1", "status": "working", "kind": "main"}]});
        let out = merge_payload(base, snapshot(ProviderState::Ok, 1), snapshot(ProviderState::Missing, 0));
        let agents = out["agents"].as_array().unwrap();
        assert_eq!(agents.len(), 2);
        assert!(agents.iter().any(|a| a["id"] == "hermes:local-1"));
        assert!(agents.iter().any(|a| a["id"] == "codex:s0"));
        assert_eq!(out["counts"]["live"], 2);
        assert_eq!(out["providers"]["hermes"]["state"], "ok");
        assert_eq!(out["providers"]["codex"]["count"], 1);
        assert_eq!(out["providers"]["claude"]["state"], "missing");
        assert_eq!(out["ok"], true);
    }

    #[test]
    fn hermes_down_still_ok_when_a_feed_has_agents() {
        let base = json!({"ok": false, "error": "pixel office unreachable", "agents": []});
        let out = merge_payload(base, snapshot(ProviderState::Ok, 2), snapshot(ProviderState::Stale, 0));
        assert_eq!(out["ok"], true);
        assert_eq!(out["agents"].as_array().unwrap().len(), 2);
        assert_eq!(out["providers"]["hermes"]["state"], "missing");
    }

    #[test]
    fn nothing_anywhere_stays_not_ok() {
        let base = json!({"ok": false, "agents": []});
        let out = merge_payload(base, snapshot(ProviderState::Missing, 0), snapshot(ProviderState::Missing, 0));
        assert_eq!(out["ok"], false);
        assert_eq!(out["counts"]["live"], 0);
    }

    #[test]
    fn toggles_roundtrip_and_disabled_feed_is_hidden() {
        let dir = std::env::temp_dir().join(format!("oilslick-feeds-test-{}", std::process::id()));
        let path = dir.join("settings.json");
        let _ = std::fs::remove_file(&path);
        let feeds = Feeds::with_toggles(path.clone(), Toggles::default());
        assert_eq!(feeds.set_toggle("codex", false), Some(Toggles { hermes: true, codex: false, claude: true }));
        assert!(feeds.set_toggle("nope", false).is_none());
        let reloaded = Feeds::with_toggles(path.clone(), load_toggles(&path));
        assert_eq!(reloaded.toggles(), Toggles { hermes: true, codex: false, claude: true });

        let base = json!({"ok": true, "agents": [{"id": "local-1", "status": "working", "kind": "main"}]});
        let out = merge_payload(base, snapshot(ProviderState::Ok, 2), snapshot(ProviderState::Missing, 0));
        let mut out = out;
        hide_provider(&mut out, "codex", "codex:");
        assert_eq!(out["agents"].as_array().unwrap().len(), 1);
        assert_eq!(out["providers"]["codex"]["state"], "disabled");
        assert_eq!(out["counts"]["live"], 1);

        let unknown = patch_providers(&reloaded, br#"{"id":"gemini","enabled":false}"#);
        assert!(unknown.is_err());
        let ok = patch_providers(&reloaded, br#"{"providers":{"codex":true}}"#);
        assert_eq!(ok.unwrap().codex, true);
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
