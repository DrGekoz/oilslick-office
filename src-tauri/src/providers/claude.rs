//! Claude Code transcript reader. Main and sidechain JSONL share `sessionId`;
//! the sidechain filename or `agentId`, not `sessionId`, identifies a worker.

use super::{
    config_root, first_text, put_record, short, text, timestamp, unix_seconds, AgentRecord, Logs,
    ProviderReader, ProviderSnapshot, ToolCalls, Transcript,
};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    time::SystemTime,
};

const PROVIDER: &str = "claude";

/// Polls local Claude Code `projects/**/*.jsonl`, including `subagents/`.
/// It does not run Claude, read auth files, or write into the config directory.
pub struct ClaudeReader {
    logs: Logs<ProjectLog>,
}

impl Default for ClaudeReader {
    fn default() -> Self {
        Self::new(config_root("CLAUDE_CONFIG_DIR", ".claude", "projects"))
    }
}

impl ClaudeReader {
    /// `projects` is the projects directory itself, not `CLAUDE_CONFIG_DIR`.
    pub fn new(projects: impl Into<PathBuf>) -> Self {
        Self {
            logs: Logs::new(projects.into()),
        }
    }

    pub fn poll(&mut self) -> ProviderSnapshot {
        ProviderReader::poll(self)
    }

    pub fn poll_at(&mut self, now: SystemTime) -> ProviderSnapshot {
        ProviderReader::poll_at(self, now)
    }
}

impl ProviderReader for ClaudeReader {
    fn poll_at(&mut self, now: SystemTime) -> ProviderSnapshot {
        let now = unix_seconds(now);
        let scan = self.logs.scan(
            |path| path.extension().is_some_and(|ext| ext == "jsonl"),
            now,
        );
        let mut rows = BTreeMap::new();
        for file in self.logs.files.values() {
            for agent in file.data.agents.values() {
                put_record(&mut rows, agent.record.clone());
            }
        }
        for file in self.logs.files.values() {
            for proxy in file.data.children.values() {
                super::put_proxy(&mut rows, proxy, "Claude agent");
            }
        }
        scan.finish(
            rows.into_values()
                .filter(|r| r.live_at(now))
                .map(|r| r.with_age(now))
                .collect(),
        )
    }
}

#[derive(Default)]
struct ProjectLog {
    agents: BTreeMap<String, Agent>,
    // Inline sidechains sometimes lack agentId. Follow their own uuid chain
    // back to the first sidechain record, rather than minting an ID per line.
    sidechain_nodes: BTreeMap<String, String>,
    children: BTreeMap<String, AgentRecord>,
}

struct Agent {
    record: AgentRecord,
    calls: ToolCalls,
    delegation: BTreeMap<String, String>,
}

impl Transcript for ProjectLog {
    fn line(&mut self, path: &Path, row: Value, fallback: f64) {
        let kind = text(&row, "type");
        if !matches!(kind, "user" | "assistant") {
            return;
        }
        let message = &row["message"];
        let content = &message["content"];
        if !content.is_string() && !content.is_array() {
            return;
        }
        let file_stem = path
            .file_stem()
            .and_then(|part| part.to_str())
            .unwrap_or("");
        let (file_agent, parent_dir) = sidechain_path(path, file_stem);
        let session = first_text(&[
            parent_dir,
            text(&row, "sessionId"),
            if file_agent.is_empty() { file_stem } else { "" },
        ]);
        if session.is_empty() {
            return;
        }
        let child = !file_agent.is_empty() || row["isSidechain"] == true;
        let uuid = text(&row, "uuid");
        let ancestor = text(&row, "parentUuid");
        let id = if !child {
            session.into()
        } else {
            let agent_id = first_text(&[file_agent, text(&row, "agentId")]);
            let id = if !agent_id.is_empty() {
                child_id(session, agent_id)
            } else if let Some(id) = self.sidechain_nodes.get(ancestor) {
                id.clone()
            } else if !uuid.is_empty() {
                format!("{session}/sidechain-{uuid}")
            } else {
                return;
            };
            if !uuid.is_empty() {
                self.sidechain_nodes.insert(uuid.into(), id.clone());
            }
            id
        };
        let at = timestamp(&row["timestamp"]).unwrap_or(fallback);
        let agent = self.agents.entry(id.clone()).or_insert_with(|| {
            let explicit_name = first_text(&[text(&row, "agentName"), text(&row, "agentType")]);
            let name = first_text(&[
                explicit_name,
                if child { "Claude agent" } else { "Claude Code" },
            ]);
            Agent {
                record: AgentRecord::new(
                    PROVIDER,
                    &id,
                    if child { session } else { "" },
                    &short(name, 80),
                    at,
                ),
                calls: ToolCalls::default(),
                delegation: BTreeMap::new(),
            }
        });
        agent.record.with_project(text(&row, "cwd"));
        let blocks = content.as_array().map(Vec::as_slice).unwrap_or_default();
        if kind == "assistant" {
            let mut evidence = None;
            for block in blocks {
                match text(block, "type") {
                    "tool_use" => {
                        let call_id = text(block, "id");
                        let name = text(block, "name");
                        if !call_id.is_empty() && !name.is_empty() {
                            agent.calls.start(call_id, name);
                            if matches!(name, "Task" | "Agent") {
                                let input = &block["input"];
                                let label = first_text(&[
                                    text(input, "name"),
                                    text(input, "subagent_type"),
                                    "Claude agent",
                                ]);
                                agent.delegation.insert(call_id.into(), short(label, 80));
                            }
                            evidence = Some("working");
                        }
                    }
                    "thinking" | "redacted_thinking" => evidence = Some("thinking"),
                    "text" if !text(block, "text").is_empty() => evidence = Some("idle"),
                    _ => {}
                }
            }
            if content.as_str().is_some_and(|s| !s.is_empty()) {
                evidence = Some("idle");
            }
            match text(message, "stop_reason") {
                "end_turn" | "stop_sequence" | "max_tokens" | "refusal" => {
                    agent.calls.clear();
                    agent.delegation.clear();
                    evidence = Some("idle");
                }
                _ => {}
            }
            // A text-only assistant row with no outstanding tools represents
            // the latest written reply if the client omitted stop_reason.
            if let Some(status) = evidence {
                agent.calls.update(&mut agent.record, status, at);
            }
        } else {
            let mut result_seen = false;
            let mut prompt_seen = content.as_str().is_some_and(|s| !s.is_empty());
            for block in blocks {
                match text(block, "type") {
                    "tool_result" => {
                        let call_id = text(block, "tool_use_id");
                        if call_id.is_empty() {
                            continue;
                        }
                        result_seen = true;
                        agent.calls.end(call_id);
                        if let Some(label) = agent.delegation.remove(call_id) {
                            let result = &row["toolUseResult"];
                            let worker =
                                first_text(&[text(result, "agentId"), text(block, "agentId")]);
                            if !worker.is_empty() && block["is_error"] != true {
                                let worker_id = child_id(session, worker);
                                let proxy =
                                    self.children.entry(worker_id.clone()).or_insert_with(|| {
                                        AgentRecord::new(PROVIDER, &worker_id, &id, &label, at)
                                    });
                                let state = if matches!(
                                    text(result, "status"),
                                    "async_launched" | "running"
                                ) {
                                    "working"
                                } else {
                                    "idle"
                                };
                                if at >= proxy.updated_at {
                                    proxy.set(state, None, at);
                                }
                            }
                        }
                    }
                    "text" | "image" | "document" => prompt_seen = true,
                    _ => {}
                }
            }
            if !result_seen && prompt_seen {
                agent.calls.clear();
                agent.delegation.clear();
            }
            if result_seen || prompt_seen {
                agent.calls.update(&mut agent.record, "working", at);
            }
        }
    }
}

fn child_id(session: &str, agent: &str) -> String {
    format!(
        "{session}/agent-{}",
        agent.strip_prefix("agent-").unwrap_or(agent)
    )
}

fn sidechain_path<'a>(path: &'a Path, stem: &'a str) -> (&'a str, &'a str) {
    let dir = path.parent();
    let in_subagents = dir
        .and_then(Path::file_name)
        .is_some_and(|name| name == "subagents");
    let parent = if in_subagents {
        dir.and_then(Path::parent)
            .and_then(Path::file_name)
            .and_then(|name| name.to_str())
            .unwrap_or("")
    } else {
        ""
    };
    let agent_id = if stem.starts_with("agent-") || in_subagents {
        stem
    } else {
        ""
    };
    (agent_id, parent)
}
