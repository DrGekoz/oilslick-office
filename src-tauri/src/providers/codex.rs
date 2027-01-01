//! Codex rollout reader. A `session_meta.id` is the thread ID, not necessarily
//! `session_meta.session_id` (a child can share its parent's session ID).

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

const PROVIDER: &str = "codex";

/// Polls `rollout-*.jsonl` recursively below a Codex sessions directory.
pub struct CodexReader {
    logs: Logs<Rollout>,
}

impl Default for CodexReader {
    fn default() -> Self {
        Self::new(config_root("CODEX_HOME", ".codex", "sessions"))
    }
}

impl CodexReader {
    /// `sessions` is the sessions directory itself, not `CODEX_HOME`.
    pub fn new(sessions: impl Into<PathBuf>) -> Self {
        Self {
            logs: Logs::new(sessions.into()),
        }
    }

    pub fn poll(&mut self) -> ProviderSnapshot {
        ProviderReader::poll(self)
    }

    pub fn poll_at(&mut self, now: SystemTime) -> ProviderSnapshot {
        ProviderReader::poll_at(self, now)
    }

    #[cfg(test)]
    pub(super) fn offset(&self, path: &Path) -> u64 {
        self.logs.files[path].offset
    }
}

impl ProviderReader for CodexReader {
    fn poll_at(&mut self, now: SystemTime) -> ProviderSnapshot {
        let now = unix_seconds(now);
        let scan = self.logs.scan(
            |path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("rollout-") && name.ends_with(".jsonl"))
            },
            now,
        );
        let mut rows = BTreeMap::new();
        for file in self.logs.files.values() {
            if let Some(row) = &file.data.agent {
                put_record(&mut rows, row.clone());
            }
        }
        for file in self.logs.files.values() {
            for proxy in file.data.children.values() {
                super::put_proxy(&mut rows, proxy, "Codex agent");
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
struct Rollout {
    agent: Option<AgentRecord>,
    active_tools: ToolCalls,
    controls: BTreeMap<String, (Control, Value)>,
    children: BTreeMap<String, AgentRecord>,
}

#[derive(Clone, Copy)]
enum Control {
    Spawn,
    Wait,
    Send,
    Resume,
    Close,
}

impl Control {
    fn from_tool(name: &str) -> Option<Self> {
        let bare = name.rsplit('.').next().unwrap_or(name);
        let bare = bare.rsplit("__").next().unwrap_or(bare);
        Some(match bare.strip_prefix("collab_").unwrap_or(bare) {
            "spawn_agent" => Self::Spawn,
            "wait" | "wait_agent" => Self::Wait,
            "send_input" | "send_message" => Self::Send,
            "resume_agent" => Self::Resume,
            "close_agent" => Self::Close,
            _ => return None,
        })
    }
}

impl Transcript for Rollout {
    fn line(&mut self, _: &Path, row: Value, fallback: f64) {
        let p = &row["payload"];
        let envelope = text(&row, "type");
        let at = timestamp(&row["timestamp"]).unwrap_or(fallback);
        if envelope == "session_meta" {
            let id = first_text(&[text(p, "id"), text(p, "thread_id"), text(p, "session_id")]);
            if id.is_empty() || self.agent.is_some() {
                return;
            }
            let subagent = &p["source"]["subagent"];
            let spawn = &subagent["thread_spawn"];
            let parent =
                first_text(&[text(p, "parent_thread_id"), text(spawn, "parent_thread_id")]);
            let child =
                !parent.is_empty() || !subagent.is_null() || text(p, "source") == "subagent";
            let name = first_text(&[
                text(p, "agent_nickname"),
                text(spawn, "agent_nickname"),
                if child { "Codex agent" } else { "Codex" },
            ]);
            let mut agent = AgentRecord::new(
                PROVIDER,
                id,
                parent,
                &short(name, 80),
                timestamp(&p["timestamp"]).unwrap_or(at),
            );
            if child {
                agent.kind = "subagent";
            }
            agent.source =
                first_text(&[text(p, "source"), text(p, "thread_source"), PROVIDER]).into();
            agent.with_project(text(p, "cwd"));
            self.agent = Some(agent);
            return;
        }
        if self.agent.is_none() {
            return;
        }
        match envelope {
            "response_item" => self.response(p, at),
            "event_msg" => self.event(p, at),
            "turn_context" => self.agent.as_mut().unwrap().with_project(text(p, "cwd")),
            _ => {}
        }
    }
}

impl Rollout {
    fn state(&mut self, status: &'static str, at: f64) {
        self.active_tools
            .update(self.agent.as_mut().unwrap(), status, at);
    }

    fn turn(&mut self, status: &'static str, at: f64) {
        self.active_tools.clear();
        self.controls.clear();
        self.state(status, at);
    }

    fn response(&mut self, p: &Value, at: f64) {
        match text(p, "type") {
            "function_call" | "custom_tool_call" => {
                let id = first_text(&[text(p, "call_id"), text(p, "id")]);
                let name = text(p, "name");
                if id.is_empty() || name.is_empty() {
                    return;
                }
                self.active_tools.start(id, name);
                if let Some(control) = Control::from_tool(name) {
                    let args = nested_json(&p["arguments"]);
                    // `wait({cell_id: ...})` is a shell continuation, not a collab call.
                    if !matches!(control, Control::Wait) || args.get("cell_id").is_none() {
                        self.controls.insert(id.into(), (control, args));
                    }
                }
                self.state("working", at);
            }
            "function_call_output" | "custom_tool_call_output" => {
                let id = first_text(&[text(p, "call_id"), text(p, "id")]);
                if id.is_empty() {
                    return;
                }
                self.active_tools.end(id);
                if let Some((control, args)) = self.controls.remove(id) {
                    self.control_result(control, &args, &nested_json(&p["output"]), at);
                }
                self.state("working", at);
            }
            "reasoning" => self.state("thinking", at),
            "message" => match text(p, "role") {
                "user" | "assistant" => self.state("working", at),
                _ => {}
            },
            _ => {}
        }
    }

    fn event(&mut self, p: &Value, at: f64) {
        let kind = text(p, "type");
        match kind {
            "task_started" | "turn_started" => self.turn("working", at),
            "task_complete" | "turn_completed" | "turn_aborted" => self.turn("idle", at),
            "user_message" | "agent_message" => self.state("working", at),
            "agent_reasoning" | "agent_reasoning_delta" | "agent_reasoning_raw_content" => {
                self.state("thinking", at)
            }
            "exec_command_begin" => {
                let id = text(p, "call_id");
                if !id.is_empty() {
                    self.active_tools.start(id, "exec_command");
                }
                self.state("working", at);
            }
            "exec_command_end" => {
                self.active_tools.end(text(p, "call_id"));
                self.state("working", at);
            }
            "item_started" | "item_completed" => {
                let item = &p["item"];
                let name = match text(item, "type") {
                    "CommandExecution" | "command_execution" => "exec_command",
                    "McpToolCall" | "mcp_tool_call" => text(item, "tool"),
                    "Reasoning" | "reasoning" => {
                        self.state("thinking", at);
                        return;
                    }
                    _ => return,
                };
                let id = text(item, "id");
                if !id.is_empty() && !name.is_empty() {
                    if kind == "item_started" {
                        self.active_tools.start(id, name);
                    } else {
                        self.active_tools.end(id);
                    }
                    self.state("working", at);
                }
            }
            "collab_agent_spawn_end" | "collab_spawn_end" => {
                let id = first_text(&[
                    text(p, "new_thread_id"),
                    text(p, "receiver_thread_id"),
                    text(p, "agent_id"),
                ]);
                let nickname = first_text(&[
                    text(p, "new_agent_nickname"),
                    text(p, "receiver_agent_nickname"),
                    text(p, "nickname"),
                ]);
                self.child(
                    id,
                    nickname,
                    child_state(&p["status"]).unwrap_or("working"),
                    at,
                );
            }
            "collab_wait_end" | "collab_waiting_end" => {
                self.child_states(&p["statuses"], at);
                self.child_states(&p["agent_statuses"], at);
            }
            "collab_close_end"
            | "collab_agent_close_end"
            | "collab_agent_interaction_end"
            | "collab_resume_end" => {
                let id = first_text(&[text(p, "receiver_thread_id"), text(p, "agent_id")]);
                let status = child_state(&p["status"]).unwrap_or(if kind.contains("close") {
                    "idle"
                } else {
                    "working"
                });
                self.child(id, text(p, "receiver_agent_nickname"), status, at);
            }
            _ => {} // Metrics and housekeeping never keep a desk alive.
        }
    }

    fn control_result(&mut self, control: Control, args: &Value, output: &Value, at: f64) {
        let requested = first_text(&[
            text(args, "id"),
            text(args, "target"),
            text(args, "agent_id"),
            text(args, "receiver_thread_id"),
        ]);
        let returned = first_text(&[
            text(output, "agent_id"),
            text(output, "thread_id"),
            text(output, "id"),
        ]);
        let nickname = first_text(&[text(output, "nickname"), text(output, "agent_nickname")]);
        match control {
            Control::Spawn => self.child(returned, nickname, "working", at),
            Control::Wait => {
                self.child_states(&output["status"], at);
                self.child_states(&output["statuses"], at);
            }
            Control::Send if !text(output, "submission_id").is_empty() => {
                self.child(first_text(&[returned, requested]), nickname, "working", at);
            }
            Control::Resume | Control::Close => {
                let status = child_state(&output["status"]).or_else(|| {
                    output.is_object().then_some(())?;
                    (output.get("previous_status").is_some() || !returned.is_empty()).then_some(
                        if matches!(control, Control::Close) {
                            "idle"
                        } else {
                            "working"
                        },
                    )
                });
                if let Some(status) = status {
                    self.child(first_text(&[returned, requested]), nickname, status, at);
                }
            }
            _ => {}
        }
    }

    fn child_states(&mut self, statuses: &Value, at: f64) {
        if let Some(map) = statuses.as_object() {
            for (id, value) in map {
                if let Some(status) = child_state(value) {
                    self.child(id, "", status, at);
                }
            }
        } else if let Some(entries) = statuses.as_array() {
            for entry in entries {
                if let Some(status) = child_state(&entry["status"]) {
                    self.child(
                        first_text(&[text(entry, "thread_id"), text(entry, "agent_id")]),
                        text(entry, "nickname"),
                        status,
                        at,
                    );
                }
            }
        }
    }

    fn child(&mut self, id: &str, nickname: &str, status: &'static str, at: f64) {
        let parent = &self.agent.as_ref().unwrap().id;
        if id.is_empty() || id == parent {
            return;
        }
        let child = self
            .children
            .entry(id.into())
            .or_insert_with(|| AgentRecord::new(PROVIDER, id, parent, "Codex agent", at));
        if !nickname.is_empty() {
            child.label = short(nickname, 80);
        }
        if at >= child.updated_at {
            child.set(status, None, at);
        }
    }
}

// Codex versions store function outputs as a JSON string, an object, or a
// Responses content array whose first parseable text block carries the JSON.
fn nested_json(value: &Value) -> Value {
    if let Some(string) = value.as_str() {
        return serde_json::from_str(string).unwrap_or(Value::Null);
    }
    if let Some(blocks) = value.as_array() {
        return blocks
            .iter()
            .find_map(|block| serde_json::from_str(text(block, "text")).ok())
            .unwrap_or(Value::Null);
    }
    value.clone()
}

fn child_state(value: &Value) -> Option<&'static str> {
    let name = value
        .as_str()
        .or_else(|| value.as_object()?.keys().next().map(String::as_str))?;
    Some(match name.to_ascii_lowercase().as_str() {
        "pendinginit" | "pending_init" | "running" | "working" => "working",
        "completed" | "done" | "idle" | "errored" | "failed" | "shutdown" | "closed"
        | "notfound" | "not_found" | "interrupted" => "idle",
        _ => return None,
    })
}
