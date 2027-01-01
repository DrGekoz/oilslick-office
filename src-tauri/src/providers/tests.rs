use super::*;
use serde_json::json;
use std::{fs::OpenOptions, io::Write};

const START: u64 = 1_798_718_400; // 2026-12-31T12:00:00Z
const MAIN: &str = "019bf000-0000-7000-8000-000000000001";
const CHILD: &str = "019bf000-0000-7000-8000-000000000002";
const CLAUDE: &str = "11111111-1111-4111-8111-111111111111";
const CODEX_FIXTURE: &str = include_str!("../../tests/fixtures/codex-rollout.jsonl");
const CHILD_FIXTURE: &str = include_str!("../../tests/fixtures/codex-rollout-child.jsonl");
const CLAUDE_FIXTURE: &str = include_str!("../../tests/fixtures/claude-main.jsonl");
const SIDECHAIN_FIXTURE: &str = include_str!("../../tests/fixtures/claude-sidechain.jsonl");
const EXEC_RESULT: &str = r#"{"timestamp":"2026-12-31T12:00:08Z","type":"response_item","payload":{"type":"function_call_output","call_id":"fixture-call-exec","output":"redacted"}}"#;
const COMPLETE: &str = r#"{"timestamp":"2026-12-31T12:00:09.125Z","type":"event_msg","payload":{"type":"task_complete","turn_id":"fixture-turn"}}"#;

struct Sandbox(PathBuf);
impl Sandbox {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("oilslick-providers-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn write(&self, relative: &str, contents: &str) -> PathBuf {
        let path = self.0.join(relative);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, contents).unwrap();
        path
    }
    fn codex(&self) -> (CodexReader, PathBuf) {
        let path = self.write("2026/12/31/rollout-main.jsonl", CODEX_FIXTURE);
        (CodexReader::new(&self.0), path)
    }
}
impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn at(delta: u64) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(START + delta)
}

fn row<'a>(snapshot: &'a ProviderSnapshot, id: &str) -> &'a AgentRecord {
    snapshot.agents.iter().find(|a| a.id == id).unwrap()
}

fn append(path: &Path, text: &str) {
    OpenOptions::new()
        .append(true)
        .open(path)
        .unwrap()
        .write_all(text.as_bytes())
        .unwrap();
}

fn codex_event(t: u64, kind: &str, payload: Value) -> String {
    format!(
        "{}\n",
        json!({"timestamp":START + t,"type":kind,"payload":payload})
    )
}

#[test]
fn codex_fixture_has_main_and_confirmed_spawn() {
    let dir = Sandbox::new();
    let (mut reader, _) = dir.codex();
    dir.write("2026/12/31/unrelated.jsonl", CODEX_FIXTURE);
    let result = reader.poll_at(at(10));
    assert_eq!(result.state, ProviderState::Ok);
    assert_eq!(result.agents.len(), 2);
    let main = row(&result, MAIN);
    assert_eq!(
        (main.kind, main.status, main.tool.as_str()),
        ("main", "tool", "exec_command")
    );
    assert_eq!(main.title, "office-demo");
    assert_eq!(main.age, 5.);
    assert!(!json!(main)
        .to_string()
        .contains("fixture-command-must-not-leak"));
    let child = row(&result, CHILD);
    assert_eq!(
        (
            child.parent.as_str(),
            child.kind,
            child.status,
            child.label.as_str()
        ),
        (MAIN, "subagent", "working", "Scout")
    );
}

#[test]
fn codex_separate_child_uses_thread_id_and_deduplicates_spawn() {
    let dir = Sandbox::new();
    let (mut reader, _) = dir.codex();
    dir.write("2026/12/31/rollout-child.jsonl", CHILD_FIXTURE);
    let result = reader.poll_at(at(10));
    assert_eq!(result.agents.len(), 2);
    let child = row(&result, CHILD);
    assert_eq!(child.parent, MAIN);
    assert_eq!(child.status, "idle");
    assert_eq!(child.source, "guardian_review");
    assert_eq!(child.label, "Scout");
    assert_eq!(child.first_seen, START as f64 + 4.);
}

#[test]
fn codex_rollout_child_identity_does_not_require_parent_log() {
    let dir = Sandbox::new();
    dir.write("2026/12/31/rollout-child.jsonl", CHILD_FIXTURE);
    let result = CodexReader::new(&dir.0).poll_at(at(10));
    assert_eq!(result.agents.len(), 1);
    assert_eq!(row(&result, CHILD).parent, MAIN);
    assert_eq!(row(&result, CHILD).kind, "subagent");
}

#[test]
fn codex_append_is_incremental_and_ignores_incomplete_line() {
    let dir = Sandbox::new();
    let (mut reader, path) = dir.codex();
    let start = reader.poll_at(at(10));
    assert_eq!(reader.offset(&path), CODEX_FIXTURE.len() as u64);
    let (head, tail) = EXEC_RESULT.split_at(60);
    append(&path, head);
    assert_eq!(reader.poll_at(at(10)), start);
    assert_eq!(reader.offset(&path), CODEX_FIXTURE.len() as u64);
    append(&path, tail);
    assert_eq!(reader.poll_at(at(10)), start); // Complete JSON, but still no newline.
    append(&path, "\r\n");
    let working = reader.poll_at(at(10));
    assert_eq!(row(&working, MAIN).status, "working");
    assert_eq!(row(&working, MAIN).tool, "");
    assert_eq!(row(&working, MAIN).last_tool, "exec_command");
    assert_eq!(
        reader.offset(&path),
        (CODEX_FIXTURE.len() + EXEC_RESULT.len() + 2) as u64
    );
    append(&path, &format!("not-json\n{COMPLETE}\n"));
    let done = reader.poll_at(at(10));
    assert_eq!(row(&done, MAIN).status, "idle");
    assert_eq!(row(&done, MAIN).updated_at, START as f64 + 9.125);
    assert_eq!(reader.poll_at(at(10)), done);
}

#[test]
fn old_idle_and_unfinished_rows_expire_and_can_resume() {
    let dir = Sandbox::new();
    let (mut reader, path) = dir.codex();
    append(&path, &format!("{COMPLETE}\n"));
    assert_eq!(reader.poll_at(at(10)).agents.len(), 2);
    let before_main_cutoff = reader.poll_at(at(IDLE_TTL.as_secs() + 9));
    assert_eq!(before_main_cutoff.agents.len(), 1);
    assert_eq!(row(&before_main_cutoff, MAIN).status, "idle");
    let expired = reader.poll_at(at(IDLE_TTL.as_secs() + 10));
    assert_eq!(expired.state, ProviderState::Stale);
    assert!(expired.agents.is_empty());
    let resume = IDLE_TTL.as_secs() + 11;
    append(
        &path,
        &codex_event(resume, "event_msg", json!({"type":"task_started"})),
    );
    let resumed = reader.poll_at(at(resume));
    assert_eq!(resumed.state, ProviderState::Ok);
    assert_eq!(resumed.agents.len(), 1);
    assert_eq!(row(&resumed, MAIN).status, "working");
    assert_eq!(row(&resumed, MAIN).first_seen, START as f64);
}

#[test]
fn codex_wait_send_close_update_real_agent_without_phantom_rows() {
    let dir = Sandbox::new();
    let (mut reader, path) = dir.codex();
    for (i, (name, args, output, expected)) in [
        (
            "wait",
            json!({"ids":[CHILD]}),
            json!({"status":{(CHILD):{"completed":"redacted"}}}),
            "idle",
        ),
        (
            "send_input",
            json!({"id":CHILD, "message":"Wake"}),
            json!({"submission_id":"fixture-submission"}),
            "working",
        ),
        (
            "close_agent",
            json!({"id":CHILD}),
            json!({"previous_status":"running"}),
            "idle",
        ),
        (
            "spawn_agent",
            json!({"message":"No slots"}),
            json!("failed: no slots"),
            "idle",
        ),
        (
            "wait",
            json!({"cell_id":"process-not-agent"}),
            json!({"status":{"process-not-agent":"running"}}),
            "idle",
        ),
    ]
    .into_iter()
    .enumerate()
    {
        let time = 8 + i as u64 * 2;
        append(
            &path,
            &codex_event(
                time,
                "response_item",
                json!({"type":"function_call","call_id":"collab-id","name":name,"arguments":args.to_string()}),
            ),
        );
        append(
            &path,
            &codex_event(
                time + 1,
                "response_item",
                json!({"type":"function_call_output","call_id":"collab-id","output":output.to_string()}),
            ),
        );
        let snapshot = reader.poll_at(at(time + 1));
        assert_eq!(snapshot.agents.len(), 2, "after {name}");
        assert_eq!(row(&snapshot, CHILD).status, expected, "after {name}");
    }
}

#[test]
fn codex_explicit_collab_events_link_and_finish_agent() {
    let dir = Sandbox::new();
    let (mut reader, path) = dir.codex();
    let extra = "event-only-child";
    append(
        &path,
        &codex_event(
            8,
            "event_msg",
            json!({"type":"collab_agent_spawn_end","new_thread_id":extra,"new_agent_nickname":"Checker","status":"running"}),
        ),
    );
    let result = reader.poll_at(at(8));
    assert_eq!(result.agents.len(), 3);
    assert_eq!(row(&result, extra).parent, MAIN);
    assert_eq!(row(&result, extra).status, "working");
    append(
        &path,
        &codex_event(
            9,
            "event_msg",
            json!({"type":"collab_waiting_end","agent_statuses":[{"thread_id":extra,"status":{"completed":"redacted"}}]}),
        ),
    );
    assert_eq!(row(&reader.poll_at(at(9)), extra).status, "idle");
}

#[test]
fn truncating_or_removing_a_rollout_resets_its_cached_identity() {
    let dir = Sandbox::new();
    let (mut reader, path) = dir.codex();
    assert_eq!(reader.poll_at(at(10)).agents.len(), 2);
    fs::write(
        &path,
        CODEX_FIXTURE
            .lines()
            .next()
            .unwrap()
            .replace(MAIN, "replacement")
            + "\n",
    )
    .unwrap();
    let fresh = reader.poll_at(at(10));
    assert_eq!(fresh.agents.len(), 1);
    assert_eq!(fresh.agents[0].id, "replacement");
    fs::remove_file(path).unwrap();
    let empty = reader.poll_at(at(10));
    assert_eq!(empty.state, ProviderState::Ok);
    assert!(empty.agents.is_empty());
}

#[test]
fn claude_main_and_sidechain_collate_using_native_tool_ids() {
    let dir = Sandbox::new();
    dir.write(&format!("project/{CLAUDE}.jsonl"), CLAUDE_FIXTURE);
    dir.write(
        &format!("project/{CLAUDE}/subagents/agent-a4ec120.jsonl"),
        SIDECHAIN_FIXTURE,
    );
    let snapshot = ClaudeReader::new(&dir.0).poll_at(at(10));
    assert_eq!(snapshot.state, ProviderState::Ok);
    assert_eq!(snapshot.agents.len(), 2);
    let main = row(&snapshot, CLAUDE);
    assert_eq!(
        (main.provider, main.status, main.last_tool.as_str()),
        ("claude", "idle", "Task")
    );
    assert_eq!(main.first_seen, START as f64 + 1.);
    let child = row(&snapshot, &format!("{CLAUDE}/agent-a4ec120"));
    assert_eq!(
        (
            child.kind,
            child.status,
            child.last_tool.as_str(),
            child.parent.as_str()
        ),
        ("subagent", "idle", "Read", CLAUDE)
    );
}

#[test]
fn claude_tool_result_keeps_another_parallel_tool_active() {
    let dir = Sandbox::new();
    let path = dir.write(
        &format!("project/{CLAUDE}.jsonl"),
        &format!("{}\n", CLAUDE_FIXTURE.lines().next().unwrap()),
    );
    let mut reader = ClaudeReader::new(&dir.0);
    let id = |t, k, blocks| json!({"sessionId":CLAUDE,"type":k,"timestamp":START+t,"message":{"content":blocks}});
    let calls = id(
        2_u64,
        "assistant",
        json!([{"type":"tool_use","id":"one","name":"Read"},{"type":"tool_use","id":"two","name":"Grep"}]),
    );
    append(&path, &format!("{calls}\n"));
    assert_eq!(row(&reader.poll_at(at(2)), CLAUDE).tool, "Grep");
    let grep = id(
        3,
        "user",
        json!([{"type":"tool_result","tool_use_id":"two","content":"redacted"}]),
    );
    append(&path, &format!("{grep}\n"));
    assert_eq!(row(&reader.poll_at(at(3)), CLAUDE).tool, "Read");
    let read = id(
        4,
        "user",
        json!([{"type":"tool_result","tool_use_id":"one","content":"redacted"}]),
    );
    append(&path, &format!("{read}\n"));
    let snapshot = reader.poll_at(at(4));
    assert_eq!(row(&snapshot, CLAUDE).last_tool, "Grep");
    assert_eq!(
        (
            row(&snapshot, CLAUDE).status,
            row(&snapshot, CLAUDE).tool.as_str()
        ),
        ("working", "")
    );
}

#[test]
fn claude_inline_worker_follows_parent_uuid_without_duplicate_rows() {
    let dir = Sandbox::new();
    let copy = CLAUDE_FIXTURE.lines().next().unwrap();
    let inline = SIDECHAIN_FIXTURE.replace("\"agentId\":\"a4ec120\",", "");
    dir.write("project/main.jsonl", &format!("{copy}\n{inline}"));
    let snapshot = ClaudeReader::new(&dir.0).poll_at(at(10));
    assert_eq!(snapshot.agents.len(), 2);
    let id = format!("{CLAUDE}/sidechain-44444444-4444-4444-8444-444444444440");
    let child = row(&snapshot, &id);
    assert_eq!(
        (child.parent.as_str(), child.last_tool.as_str()),
        (CLAUDE, "Read")
    );
}

#[test]
fn claude_idle_expiry_does_not_require_codex_or_hermes() {
    let dir = Sandbox::new();
    dir.write(&format!("project/{CLAUDE}.jsonl"), CLAUDE_FIXTURE);
    let mut claude = ClaudeReader::new(&dir.0);
    assert_eq!(claude.poll_at(at(10)).agents.len(), 2);
    let expired = claude.poll_at(at(IDLE_TTL.as_secs() + 8));
    assert!(expired.agents.is_empty());
    assert_eq!(expired.state, ProviderState::Stale);
}

#[test]
fn merge_wire_schema_preserves_legacy_keys_and_namespaces_parent() {
    let dir = Sandbox::new();
    let (mut reader, _) = dir.codex();
    let codex = reader.poll_at(at(10));
    let main = json!(row(&codex, MAIN));
    let keys: Vec<_> = main
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    assert_eq!(
        keys,
        [
            "activity",
            "age",
            "detail",
            "first_seen",
            "id",
            "kind",
            "label",
            "lastTool",
            "master",
            "parent",
            "platform",
            "provider",
            "source",
            "status",
            "target",
            "title",
            "tool",
            "updated_at"
        ]
    );
    let hermes = vec![
        json!({"id":"hermes:example","parent":"id","master":true,"extra":"keep"}),
        json!({"id":MAIN}),
    ];
    let merged = merge(hermes, codex.agents, Vec::new());
    assert_eq!(merged.len(), 4);
    assert_eq!(merged[1]["parent"], format!("codex:{MAIN}"));
    assert_eq!(merged[2]["id"], format!("hermes:{MAIN}"));
    assert_eq!(merged[3]["id"], "hermes:example");
    assert_eq!(merged[3]["parent"], "hermes:id");
    assert_eq!(merged[3]["extra"], "keep");
    assert_eq!(merged[3]["master"], true);
}

#[test]
fn merge_order_and_ids_are_stable_across_polls_and_duplicate_hermes_rows() {
    let dir = Sandbox::new();
    let (mut reader, _) = dir.codex();
    let dirs = Sandbox::new();
    dirs.write("project/claude.jsonl", CLAUDE_FIXTURE);
    let mut claude = ClaudeReader::new(&dirs.0);
    let a = vec![
        json!({"id":"alpha","parent":"hermes:p","updated_at":2,"title":"current"}),
        json!({"id":"hermes:alpha","updated_at":1,"title":"old"}),
        json!({"id":"beta"}),
        json!({"id":""}),
    ];
    let b = a.iter().cloned().rev().collect();
    let one = merge(
        a,
        reader.poll_at(at(10)).agents,
        claude.poll_at(at(10)).agents,
    );
    let two = merge(
        b,
        reader.poll_at(at(10)).agents,
        claude.poll_at(at(10)).agents,
    );
    assert_eq!(one, two);
    assert_eq!(one.len(), 6);
    assert_eq!(one[4]["title"], "current");
    assert_eq!(one[4]["parent"], "hermes:p");
    assert_eq!(
        provider_counts(&one),
        BTreeMap::from([("claude", 2), ("codex", 2), ("hermes", 2)])
    );
}

#[test]
fn missing_empty_and_stale_sources_report_different_states() {
    let dir = Sandbox::new();
    let codex_dir = dir.0.join("codex");
    let claude_dir = dir.0.join("claude");
    let mut codex = CodexReader::new(&codex_dir);
    let mut claude = ClaudeReader::new(&claude_dir);
    assert_eq!(codex.poll_at(at(10)).state, ProviderState::Missing);
    assert_eq!(claude.poll_at(at(10)).state, ProviderState::Missing);
    fs::create_dir(codex_dir).unwrap();
    assert_eq!(codex.poll_at(at(10)).state, ProviderState::Ok);
    dir.write("codex/rollout-unparseable.jsonl", "not-json\n");
    let codex = codex.poll_at(at(10));
    let claude = claude.poll_at(at(10));
    let merged = merge(vec![json!({"id":"example"})], codex.agents, claude.agents);
    let status = provider_status(ProviderState::Ok, codex.state, claude.state, &merged);
    assert_eq!(
        json!(status),
        json!({"claude":{"state":"missing","count":0},"codex":{"state":"stale","count":0},"hermes":{"state":"ok","count":1}})
    );
}

#[test]
fn utc_offset_and_subsecond_timestamps_preserve_wire_units() {
    assert_eq!(
        timestamp(&json!("2026-12-31T23:00:00.125+11:00")),
        Some(START as f64 + 0.125)
    );
    assert_eq!(timestamp(&json!("2026-02-30T12:00:00Z")), None);
}
