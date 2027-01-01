//! Provider feed wiring: polls the Codex + Claude transcript readers and
//! merges their records into the Hermes-shaped `/api/office` payload.

use crate::providers::{self, ClaudeReader, CodexReader, ProviderSnapshot, ProviderState};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

pub struct Feeds {
    codex: Mutex<CodexReader>,
    claude: Mutex<ClaudeReader>,
}

impl Default for Feeds {
    fn default() -> Self {
        Self {
            codex: Mutex::new(CodexReader::default()),
            claude: Mutex::new(ClaudeReader::default()),
        }
    }
}

impl Feeds {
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

pub async fn office_state(
    bridge: crate::bridge::Bridge,
    feeds: Arc<Feeds>,
) -> Value {
    let base = bridge.state().await;
    match tokio::task::spawn_blocking(move || feeds.poll()).await {
        Ok((codex, claude)) => merge_payload(base, codex, claude),
        Err(_) => base,
    }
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
}
