# OilSlick Office v3 — Multi-agent feeds + Lemonade core port

2027-01-01 (second pass, same day as v2 spec). Owner: Joe (DrGekoz). Repo:
`DrGekoz/oilslick-office` (public). Builds on `2027-01-01-oilslick-office-v2-design.md`.

## Problem Statement

The v2 office only knows Hermes agents: the roster comes from the Hermes
pixel-office plugin on 127.0.0.1:8113. Joe also runs **Claude Code** and
**Codex** (and their subagents) and wants them in the same office at the same
time, each clearly labelled, with a terminal he can live in and steer. He also
uses **Lemonade** (getlemonade.dev, a Tauri v2 ADE) on this PC and wants its
core working surface inside OilSlick: workspaces, a resizable 16-cell grid of
agent terminals, the agent presets it ships, a settings panel, broadcast to
all, and attention detection when an agent asks a yes/no question.

The v2 window also still has the OS titlebar, floors show empty desks, floors
are unlabelled, clicking an agent does not open its terminal, and there is no
anti-aliasing control.

## Solution

v3 adds three things on top of the v2 tower:

1. **A provider layer** in the Rust bridge that merges three read-only feeds
   into the one roster: the Hermes pixel-office plugin (existing), **Codex**
   rollout transcripts (`~/.codex/sessions/**/rollout-*.jsonl`) and **Claude
   Code** transcripts (`~/.claude/projects/**/*.jsonl`). Every agent record
   carries a `provider` tag (`hermes` | `codex` | `claude`). All feeds run at
   the same time; a feed that is down contributes nothing and says so.
2. **A Lemonade-style grid view** ("Grid") next to the 3D "Office" view, behind
   a custom frameless top bar (workspace tabs, `+ Agent`, `Office | Grid`,
   Settings, minimize/maximize/close). The grid is Lemonade's core: up to 16
   terminal cells in 16 layouts, cells drag-reorder and drag-resize, 20 agent
   presets (only the ones installed on PATH are offered) plus Custom, dangerous
   mode, broadcast-to-all, attention detection, terminal look settings.
3. **Tower interaction fixes**: click an agent -> focus camera + open its
   terminal; floors show only the desks in use (no empty desk rows, no floor
   with zero agents); every floor is labelled in the 3D world and in the HUD;
   the 3D world fills the window under the top bar; graphics gains an
   anti-aliasing setting (Off / 2x / 4x).

## User Stories

48. As Joe, I want the roster to merge Hermes, Codex and Claude Code agents at the same time, so that one office shows every agent I am running.
49. As Joe, I want every agent tagged with its provider (Hermes / Codex / Claude) in the roster, the tower and the terminals, so that I can tell them apart.
50. As Joe, I want the Codex feed to read `~/.codex/sessions/**/rollout-*.jsonl` incrementally and show main sessions and subagents with their current tool, so that Codex activity appears without any install step.
51. As Joe, I want the Claude Code feed to read `~/.claude/projects/**/*.jsonl` the same way, so that Claude Code agents and subagents appear too. (No Claude subscription on this PC: this feed is written and unit-tested against fixtures and is marked "should work, untested" in the UI and docs.)
52. As Joe, I want each provider feed to be toggleable in Settings and to show a status dot when its folder is missing or stale, so that a dead feed never looks like an empty one.
53. As Joe, I want a PTY terminal for each agent, launched from its preset command, that I can type into to steer it, so that the office is where I live while agents work.
54. As Joe, I want to click an agent in the 3D tower to fly the camera to it and open its terminal (drawer), so that the scene and the work are one click apart.
55. As Joe, I want floors to show only desks that hold a live agent, and any floor with zero agents to be hidden, so that the tower has no empty furniture rows.
56. As Joe, I want every floor labelled in the 3D world itself (3D label at the floor edge) and in the HUD floor list, so that I know which floor is which.
57. As Joe, I want the 3D world fullscreen under a custom top bar with `+ Agent`, Settings, `Office | Grid`, workspace tabs and minimize / maximize / close, replacing the OS titlebar, so that the app looks like Lemonade, not a default window.
58. As Joe, I want a `+ Agent` picker with the 20 Lemonade agent presets (shown only when the command exists on PATH) plus a Custom command, so that I can spawn any CLI agent.
59. As Joe, I want workspaces as tabs (name, colour, folder, persisted), each owning its own grid, so that each project has its own command centre.
60. As Joe, I want up to 16 terminal cells in the 16 Lemonade layouts (full, side-by-side, 3-cell, 2x2, 5-up, 3x2, 7-up, 4x2, 3x3, 5x2, 4x3, 4x4 part-filled, 5x3, 4x4), chosen automatically from the cell count and reorderable by drag, so that the grid reshapes itself like Lemonade.
61. As Joe, I want cells to resize freely by dragging their edges in layouts that allow it, so that the grid is mine to shape.
62. As Joe, I want Broadcast to All to type one message into every agent in the workspace, so that one instruction reaches the whole grid.
63. As Joe, I want attention detection (a y/n prompt in an inactive cell pulses its tab amber and flags the agent "needs you"), so that a background question is never missed.
64. As Joe, I want dangerous mode as a global toggle plus per-agent overrides, passing each preset's own skip-permissions flag, so that unattended agents do not stop to ask.
65. As Joe, I want terminal appearance settings (font size, line height, cursor style and blink, opacity, terminal theme) and app settings (theme, animations) persisted, so that the grid looks how I set it.
66. As Joe, I want a Settings panel with Graphics, Agents, Terminals and Workspaces sections in one place, so that every knob is in one dialog.
67. As Joe, I want a Graphics anti-aliasing setting Off / 2x / 4x (MSAA on the HDR targets, default 4x on High), persisted with the other graphics settings, so that edges are clean at 1440p.
68. As Joe, I want High-quality screenshots of the office committed in the repo README, so that the project shows its real look.
69. As Joe, I want the README, the in-app About and the GitHub About to say the office supports Hermes Agent, Claude Code and Codex at once and includes the Lemonade-style grid, with credit to the source repos, so that the project describes itself truthfully.

## Implementation Decisions

### Provider layer (Rust, `src-tauri/src/providers/`)

- One `provider` trait returning `Vec<AgentRecord>`; `AgentRecord` is the v2
  agent JSON plus `provider: "hermes" | "codex" | "claude"`.
- `providers::hermes` wraps the existing `bridge.rs` pixel-office client.
- `providers::codex` tails `%USERPROFILE%/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`
  (or `CODEX_HOME`). Byte-offset tracked per file, partial-line safe. Reads
  `session_meta` (session start), `response_item` `function_call` /
  `function_call_output` (tool in flight / done), `event_msg` `task_complete`
  (turn end), and agent-control calls (`spawn_agent`, `wait`, `send_input`) to
  create/close subagents. Sessions idle past the TTL are dropped. Reader logic
  ported from the public transcript readers (bas3line/agent-office,
  josephndex/pixel-office, frankshane/pixel-office — MIT), credited in README.
- `providers::claude` tails `%USERPROFILE%/.claude/projects/**/*.jsonl`
  (or `CLAUDE_CONFIG_DIR`): `assistant` entries' `tool_use`, `user` entries'
  `tool_result`, sidechain/subagent files → subagents. Same record shape.
- Merge: ids are prefixed `hermes:`/`codex:`/`claude:`; stable across polls;
  `/api/office` keeps its v2 field names and adds `provider` + per-provider
  `status` (ok / missing / stale). `counts` gains a per-provider breakdown.
- Config: providers enabled by default; toggles stored in the app settings
  file, exposed at `GET/PATCH /api/settings/providers`.

### Terminals (Rust `terminal.rs` + web xterm)

- `terminal.rs` already runs a PTY with open/input/resize/status/stream/close.
  v3 adds: `POST /api/terminal/spawn` with `{preset, cwd, args, dangerous}`,
  which starts the shell, waits the preset's startup delay, then types the
  preset command; per-session `preset` and `provider` labels; attention
  detection scans output with the yes/no prompt regex set and flips the
  session, or raises its parent agent, to `needs_you`; broadcast
  `POST /api/terminal/broadcast` writes text to every session of a workspace.
- Preset table (20, from the Lemonade docs): Claude Code `claude`, Codex
  `codex`, Gemini CLI `gemini`, Grok Build `grok`, Antigravity `agy`, Muse Code
  `muse`, OpenCode `opencode`, GitHub Copilot `copilot`, Cursor Agent `agent`,
  Droid `droid`, Goose `goose`, Aider `aider`, MiniMax `mmx text chat`, Hermes
  Agent `hermes`, Kimi `kimi`, Kilocode `kilo`, Terminal (pwsh/cmd/git-bash),
  Custom. Each: command, args, skip-permissions flag (7 of them), brand
  colour, startup delay. Only presets whose command resolves on PATH are
  offered; the rest are listed disabled with the reason.
- Codex is tested live: spawn `codex` with model `gpt-6-luna`, send a prompt,
  confirm streaming output, attention flag and clean close.

### Grid view (web, `web/grid/`)

- Plain ES modules, no bundler. Roles: workspace store (localStorage key
  `office.workspaces.v1`), layout templates (pure function: cell count ->
  template id + cell rects; 16 templates), cell state (kind, terminal id,
  preset, label), drag reorder (pointer events), edge drag resize, tab strip.
- Cell kinds this pass: **terminal** only. Kanban, Files, Browser and Studio
  are out of scope (see below).
- Grid shares the roster: a cell whose terminal was spawned from a preset also
  shows the matching provider agents; attention state shown on the tab.

### Shell / top bar

- Window becomes frameless (`decorations: false` in `tauri.conf.json`); the
  custom top bar is the drag region, with workspace tabs on the left,
  `+ Agent`, `Office | Grid`, Settings, and minimize / maximize / close on the
  right. Window state (size, position, monitor, maximized) still restored by
  `tauri-plugin-window-state`.
- The page stays the same origin; served to the tailnet as before.

### 3D tower changes

- Selection: click on an agent (ray-pick against the desk seat) selects it,
  focuses the camera, and opens the terminal drawer for its session (Hermes
  agents: the existing Hermes TUI session; Codex/Claude transcripts: read-only
  chat view until a terminal exists).
- Layout: seats are computed only for live agents; a floor exists only if it
  has at least one seat; desks are not drawn for empty slots. (Supersedes v2
  story 16: "desks in use plus empty desks".)
- Floor labels: one 3D label per floor (canvas texture sprite) at the cutaway
  edge + the HUD floor list shows the same name ("Penthouse", "Subagents 1",
  "Cron 1"), provider tint.
- Graphics: `antiAliasing: 0 | 2 | 4` in the graphics settings (MSAA sample
  count of the offscreen HDR targets), default 4 when quality is High, 2 when
  Medium, 0 when Low.

### Docs / About

- README: "Multi-agent" section (Hermes, Claude Code, Codex — all at once),
  "Grid (Lemonade-style)" section, screenshots from the High capture, credit
  links to the transcript-reader repos and to getlemonade.dev. In-app About
  dialog and the GitHub repo About description updated to match.
- Claude Code support is labelled "should work — untested here" wherever
  claimed (README, About, Settings provider row).

## Testing Decisions

- Rust: unit tests for the Codex and Claude JSONL readers against committed
  fixture rollouts (main + subagent), merge/id stability, attention regex
  table, preset table (20 entries, PATH detection pure), settings patch.
- Web: node tests for the 16 layout templates (cell count -> template + rects
  sum to 100%), drag-resize clamp maths, workspace store round-trip.
- Live: release exe on `OFFICE_PORT=8799`; Codex terminal spawned with model
  `gpt-6-luna` receiving a typed prompt and streaming output; attention flag on
  a y/n prompt; broadcast writes to two sessions; High-quality CDP capture
  (2560x1440) with AA 4x showing floor labels, no empty desks, top bar, agent
  click -> terminal; grep of the page console for shader/JS errors = 0.
- Claims of "works" need the capture or the streamed output as evidence; the
  Claude feed is explicitly "should work, untested".

## Out of Scope (this pass)

- Lemonade's Files editor, Browser cells, Studio canvas, Kanban cell, Vault,
  license/activation, i18n, and its full theme set (a dark + light app theme
  only).
- Installing any agent CLI, or any write to `~/.claude` / `~/.codex` (reads
  only).
- Non-Windows targets.

## Further Notes

- Lemonade itself stays installed and licensed — this is a port of behaviour
  into our own app, not a wrapper (its IPC is Tauri commands, not HTTP; the
  behaviour list comes from its public docs at getlemonade.dev/docs and the
  command names extracted from its binary: create_pty, write_pty, resize_pty,
  close_pty, list_shells, launch_agent, write_pty_batch, close_all_ptys,
  save_session_buffer, load_session_buffer, cleanup_session_buffers …).
- v1 stays on 8791 until the v2 cutover ticket lands; v3 does not change that.
