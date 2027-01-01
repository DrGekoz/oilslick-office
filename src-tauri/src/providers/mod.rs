//! Read-only local transcript feeds. Keep one reader per provider across polls
//! and run filesystem polling off the async HTTP executor.
//!
//! Hermes remains owned by the existing bridge. Pass its `agents` array to
//! [`merge`] and its health to [`provider_status`]; no plugin request is made here.

pub mod claude;
pub mod codex;
pub use claude::ClaudeReader;
pub use codex::CodexReader;

use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::{self, BufRead, BufReader, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

/// Drop rows after 30 minutes without a relevant event, even if a crashed CLI
/// never recorded a turn end. A resumed transcript can bring a row back.
pub const IDLE_TTL: Duration = Duration::from_secs(30 * 60);

/// v2 wire shape plus a provider tag. Timestamps are Unix seconds, and `age`
/// is seconds since the last meaningful event. IDs and parent IDs are native
/// until [`merge`] namescopes them; empty `parent` means no known parent.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AgentRecord {
    pub id: String,
    pub provider: &'static str,
    pub kind: &'static str,
    pub label: String,
    pub status: &'static str,
    pub tool: String,
    pub detail: String,
    pub target: String,
    pub title: String,
    pub activity: &'static str,
    pub age: f64,
    pub master: bool,
    pub parent: String,
    pub platform: &'static str,
    pub source: String,
    pub first_seen: f64,
    #[serde(rename = "lastTool")]
    pub last_tool: String,
    pub updated_at: f64,
}

impl AgentRecord {
    fn new(provider: &'static str, id: &str, parent: &str, name: &str, at: f64) -> Self {
        Self {
            id: id.into(),
            provider,
            kind: if parent.is_empty() {
                "main"
            } else {
                "subagent"
            },
            label: name.into(),
            title: String::new(),
            status: "idle",
            activity: "",
            tool: String::new(),
            detail: String::new(),
            target: String::new(),
            last_tool: String::new(),
            age: 0.,
            master: false,
            parent: parent.into(),
            platform: "cli",
            source: provider.into(),
            first_seen: at,
            updated_at: at,
        }
    }

    fn set(&mut self, status: &'static str, tool: Option<&str>, at: f64) {
        self.status = status;
        self.updated_at = self.updated_at.max(at);
        self.activity = match status {
            "tool" if matches!(tool, Some("spawn_agent" | "Task" | "Agent")) => "delegating",
            "tool" => "running",
            "thinking" => "reading",
            "working" => "working",
            _ => "",
        };
        if let Some(tool) = tool {
            self.tool = short(tool, 80);
            self.detail.clone_from(&self.tool);
        } else {
            self.tool.clear();
            self.detail.clear();
        }
        self.target.clone_from(&self.detail);
    }

    fn live_at(&self, now: f64) -> bool {
        now - self.updated_at < IDLE_TTL.as_secs_f64()
    }

    fn with_age(mut self, now: f64) -> Self {
        self.age = ((now - self.updated_at).max(0.) * 10.).round() / 10.;
        self
    }

    fn with_project(&mut self, cwd: &str) {
        if self.title.is_empty() {
            self.title = short(
                cwd.trim_end_matches(['/', '\\'])
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or(""),
                80,
            );
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderState {
    Ok,
    Missing,
    Stale,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct ProviderReport {
    pub state: ProviderState,
    pub count: usize,
}

/// Roster and health from the same poll. `Missing` means no transcript root;
/// `Stale` means unreadable input or existing transcripts without any live
/// records. An accessible empty directory is `Ok` with zero records.
#[derive(Clone, Debug, PartialEq)]
pub struct ProviderSnapshot {
    pub state: ProviderState,
    pub agents: Vec<AgentRecord>,
}

/// Common poll contract for local feeds. `poll_at` is also the clock injection
/// seam: pass the same wall-clock reading for all feeds in one roster update.
pub trait ProviderReader {
    fn poll_at(&mut self, now: SystemTime) -> ProviderSnapshot;

    fn poll(&mut self) -> ProviderSnapshot {
        self.poll_at(SystemTime::now())
    }
}

fn scoped(provider: &str, id: &str) -> String {
    if id.starts_with(provider) && id.as_bytes().get(provider.len()) == Some(&b':') {
        id.into()
    } else {
        format!("{provider}:{id}")
    }
}

/// Merge by namespaced ID in lexical order. Preserve Hermes's existing fields
/// verbatim except for inserting its provider and namescoping `id`/`parent`.
/// Records without an ID are ignored; duplicate rows prefer the newest event.
pub fn merge(hermes: Vec<Value>, codex: Vec<AgentRecord>, claude: Vec<AgentRecord>) -> Vec<Value> {
    let mut merged: BTreeMap<String, Value> = BTreeMap::new();
    for (provider, rows) in [
        ("hermes", hermes),
        (
            "codex",
            codex.into_iter().map(|a| serde_json::json!(a)).collect(),
        ),
        (
            "claude",
            claude.into_iter().map(|a| serde_json::json!(a)).collect(),
        ),
    ] {
        for mut row in rows {
            let id = text(&row, "id");
            if id.is_empty() {
                continue;
            }
            let id = scoped(provider, id);
            let parent = text(&row, "parent");
            if !parent.is_empty() {
                row["parent"] = Value::String(scoped(provider, parent));
            }
            row["id"] = Value::String(id.clone());
            row["provider"] = Value::String(provider.into());
            match merged.entry(id) {
                std::collections::btree_map::Entry::Vacant(e) => {
                    e.insert(row);
                }
                std::collections::btree_map::Entry::Occupied(mut e) => {
                    let incumbent = e.get();
                    let stamp = |r: &Value| r["updated_at"].as_f64().unwrap_or(0.);
                    if stamp(&row) > stamp(incumbent)
                        || (stamp(&row) == stamp(incumbent)
                            && row.to_string() > incumbent.to_string())
                    {
                        e.insert(row);
                    }
                }
            }
        }
    }
    merged.into_values().collect()
}

/// Counts include all three providers, even when one is missing or disabled.
pub fn provider_counts(merged: &[Value]) -> BTreeMap<&'static str, usize> {
    let mut counts = BTreeMap::from([("hermes", 0), ("codex", 0), ("claude", 0)]);
    for row in merged {
        if let Some(count) = counts.get_mut(text(row, "provider")) {
            *count += 1;
        }
    }
    counts
}

/// Per-provider `{state,count}`, using the same records the office will render
/// after merge, deduplication, and any Settings filtering upstream.
pub fn provider_status(
    hermes: ProviderState,
    codex: ProviderState,
    claude: ProviderState,
    merged: &[Value],
) -> BTreeMap<&'static str, ProviderReport> {
    let counts = provider_counts(merged);
    [("hermes", hermes), ("codex", codex), ("claude", claude)]
        .into_iter()
        .map(|(provider, state)| {
            (
                provider,
                ProviderReport {
                    state,
                    count: counts[provider],
                },
            )
        })
        .collect()
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or("")
}

fn first_text<'a>(values: &[&'a str]) -> &'a str {
    values.iter().copied().find(|s| !s.is_empty()).unwrap_or("")
}

fn short(s: &str, max: usize) -> String {
    let mut chars = s.trim().chars().filter(|c| !c.is_control());
    let mut result: String = chars.by_ref().take(max).collect();
    if chars.next().is_some() {
        result.pop();
        result.push('…');
    }
    result
}

fn unix_seconds(time: SystemTime) -> f64 {
    time.duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or_else(|e| -e.duration().as_secs_f64())
}

fn timestamp(value: &Value) -> Option<f64> {
    if let Some(seconds) = value.as_f64() {
        return Some(seconds);
    }
    let dt = time::OffsetDateTime::parse(
        value.as_str()?,
        &time::format_description::well_known::Rfc3339,
    )
    .ok()?;
    Some(dt.unix_timestamp_nanos() as f64 / 1_000_000_000.)
}

fn config_root(env: &str, dotdir: &str, subdir: &str) -> PathBuf {
    std::env::var_os(env)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("USERPROFILE")
                .or_else(|| std::env::var_os("HOME"))
                .filter(|s| !s.is_empty())
                .map(|home| PathBuf::from(home).join(dotdir))
        })
        .unwrap_or_else(|| PathBuf::from(dotdir))
        .join(subdir)
}

#[derive(Default)]
struct ToolCalls {
    pending: Vec<(String, String)>,
    latest: String,
}
impl ToolCalls {
    fn start(&mut self, id: &str, name: &str) {
        self.end(id);
        self.latest = short(name, 80);
        self.pending.push((id.into(), self.latest.clone()));
    }
    fn end(&mut self, id: &str) {
        self.pending.retain(|(k, _)| k != id);
    }
    fn clear(&mut self) {
        self.pending.clear();
    }
    fn update(&self, row: &mut AgentRecord, otherwise: &'static str, at: f64) {
        if let Some((_, name)) = self.pending.last() {
            row.set("tool", Some(name), at);
        } else {
            row.set(otherwise, None, at);
        }
        row.last_tool.clone_from(&self.latest);
    }
}

trait Transcript: Default {
    fn line(&mut self, path: &Path, row: Value, fallback: f64);
}

struct Tail<T> {
    offset: u64,
    observed: Option<(u64, Option<SystemTime>)>,
    created: Option<SystemTime>,
    data: T,
}

impl<T: Transcript> Tail<T> {
    fn new() -> Self {
        Self {
            offset: 0,
            observed: None,
            created: None,
            data: T::default(),
        }
    }

    fn read(&mut self, path: &Path, meta: &fs::Metadata, now: f64) -> io::Result<()> {
        let len = meta.len();
        let modified = meta.modified().ok();
        let created = meta.created().ok();
        if self.created != created
            || self
                .observed
                .is_some_and(|(n, m)| len < n || (len == n && m.is_some() && m != modified))
        {
            *self = Self::new();
        }
        self.created = created;
        if self.observed == Some((len, modified)) {
            return Ok(());
        }
        // Bound the read to the observed size; concurrent appends belong to
        // the next poll. Commit the cursor only after each newline.
        let mut file = File::open(path)?;
        file.seek(SeekFrom::Start(self.offset))?;
        use std::io::Read;
        let mut input = BufReader::new(file.take(len.saturating_sub(self.offset)));
        let fallback = modified.map(unix_seconds).unwrap_or(now);
        let mut line = Vec::new();
        loop {
            line.clear();
            let n = input.read_until(b'\n', &mut line)?;
            if line.last() != Some(&b'\n') {
                break;
            }
            if let Ok(row) = serde_json::from_slice::<Value>(&line) {
                self.data.line(path, row, fallback);
            }
            self.offset += n as u64;
        }
        self.observed = Some((len, modified));
        Ok(())
    }
}

struct Logs<T> {
    files: BTreeMap<PathBuf, Tail<T>>,
    root: PathBuf,
}

impl<T: Transcript> Logs<T> {
    fn new(root: PathBuf) -> Self {
        Self {
            root,
            files: BTreeMap::new(),
        }
    }

    fn scan(&mut self, matches: impl Fn(&Path) -> bool, now: f64) -> Scan {
        let mut directories = vec![self.root.clone()];
        let mut paths = BTreeSet::new();
        let mut scan = Scan::default();
        while let Some(dir) = directories.pop() {
            let entries = match fs::read_dir(&dir) {
                Ok(entries) => entries,
                Err(e)
                    if dir == self.root
                        && matches!(
                            e.kind(),
                            io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
                        ) =>
                {
                    self.files.clear();
                    scan.missing = true;
                    return scan;
                }
                Err(_) => {
                    scan.unreadable = true;
                    continue;
                }
            };
            for entry in entries {
                let Ok(entry) = entry else {
                    scan.unreadable = true;
                    continue;
                };
                let Ok(kind) = entry.file_type() else {
                    scan.unreadable = true;
                    continue;
                };
                let path = entry.path();
                if kind.is_dir() {
                    // Windows junctions may report as directories, despite
                    // FileType::is_symlink() being false for a junction.
                    #[cfg(windows)]
                    {
                        use std::os::windows::fs::MetadataExt;
                        if entry
                            .metadata()
                            .map_or(true, |m| m.file_attributes() & 0x400 != 0)
                        {
                            continue;
                        }
                    }
                    directories.push(path);
                } else if kind.is_file() && matches(&path) {
                    scan.found = true;
                    let Ok(meta) = entry.metadata() else {
                        scan.unreadable = true;
                        continue;
                    };
                    // Skip cold archival files with a wide grace period for
                    // copied logs whose mtime differs from the event clock.
                    // The event clock, not mtime, applies the live-roster TTL.
                    const ARCHIVE_WINDOW: Duration = Duration::from_secs(24 * 60 * 60);
                    if !self.files.contains_key(&path)
                        && meta.modified().ok().is_some_and(|modified| {
                            now - unix_seconds(modified) >= ARCHIVE_WINDOW.as_secs_f64()
                        })
                    {
                        continue;
                    }
                    if self
                        .files
                        .entry(path.clone())
                        .or_insert_with(Tail::new)
                        .read(&path, &meta, now)
                        .is_err()
                    {
                        scan.unreadable = true;
                    }
                    paths.insert(path);
                }
            }
        }
        // A transient read_dir failure is not evidence of deletion.
        if !scan.unreadable {
            self.files.retain(|path, _| paths.contains(path));
        }
        scan
    }
}

#[derive(Default)]
struct Scan {
    found: bool,
    missing: bool,
    unreadable: bool,
}
impl Scan {
    fn finish(self, agents: Vec<AgentRecord>) -> ProviderSnapshot {
        let state = if self.missing {
            ProviderState::Missing
        } else if self.unreadable || (self.found && agents.is_empty()) {
            ProviderState::Stale
        } else {
            ProviderState::Ok
        };
        ProviderSnapshot { state, agents }
    }
}

/// Prefer newer observations, with stable path/order tie-breaking. The caller
/// decides which source to insert first (a direct transcript before a proxy).
fn put_record(rows: &mut BTreeMap<String, AgentRecord>, row: AgentRecord) {
    let entry = rows.entry(row.id.clone());
    use std::collections::btree_map::Entry;
    match entry {
        Entry::Vacant(e) => {
            e.insert(row);
        }
        Entry::Occupied(mut e) => {
            let old = e.get_mut();
            let first_seen = old.first_seen.min(row.first_seen);
            if row.updated_at > old.updated_at {
                *old = row;
            }
            old.first_seen = first_seen;
        }
    }
}

/// A parent-observed status may be newer than a worker's transcript, but it
/// must not overwrite direct identity fields or erase the worker's last tool.
fn put_proxy(rows: &mut BTreeMap<String, AgentRecord>, proxy: &AgentRecord, default_label: &str) {
    let Some(row) = rows.get_mut(&proxy.id) else {
        rows.insert(proxy.id.clone(), proxy.clone());
        return;
    };
    if row.parent.is_empty() {
        row.parent.clone_from(&proxy.parent);
    }
    row.kind = "subagent";
    if row.label == default_label {
        row.label.clone_from(&proxy.label);
    }
    row.first_seen = row.first_seen.min(proxy.first_seen);
    if proxy.updated_at > row.updated_at {
        row.set(proxy.status, None, proxy.updated_at);
    }
}

#[cfg(test)]
mod tests;
