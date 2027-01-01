# OilSlick Office — Context

Glossary for the project. Domain terms only; no implementation detail.

## Terms

- **Office** — the standalone 3D agent office for Hermes Agent: one page, one
  scene, one roster, one terminal, guarded kill controls. Not the OilSlick
  voice workspace.
- **Roster** — the live list of Hermes agents (id, label, kind, status, tool,
  activity, detail, platform, parent) read from the pixel-office plugin's
  `/state`. The only source of truth; nothing is invented.
- **Agent** — one live Hermes entry in the roster.
- **Tier** — which kind of work an agent is:
  - **Cron tier** — cron job sessions (agent id starts `cron_`).
  - **Subagent tier** — `kind` subagent or background.
  - **CLI/TUI tier** — `kind` main with platform `cli` (and voice main sessions).
- **Tower** — the cutaway building in the scene: floors stacked vertically.
- **Penthouse** — the always-top floor holding the CLI/TUI tier (up to 12 seats).
- **Floor** — one cutaway office level holding up to 12 desks.
- **Desk / Slot** — one agent's seat on a floor.
- **Cutaway** — the front wall is removed so all floors are visible at once.
- **Bridge** — the server side that reads the pixel-office plugin and reshapes
  it for the page.
- **Terminal** — the native Hermes TUI served over a PTY inside the Office.
- **Scheme** — one of 20 curated colour schemes that guard the random look of
  an avatar.
- **Cast** — the two reusable humanoid models (Brakk, Lyra) with wardrobe, hair
  and beard variants.
- **v1 / v2** — v1 is the Python + three.js standalone office; v2 is the Rust
  + WebGPU rebuild in this repo.

## v3 terms

- **Provider** — one source of live agent activity: `hermes` (pixel-office
  plugin), `codex` (`~/.codex/sessions` rollouts), `claude` (`~/.claude/projects`
  transcripts). All feeds run at once; each agent record carries its provider.
- **Feed / reader** — the Rust module that reads one provider's files
  incrementally and turns them into AgentRecords.
- **Grid** — the Lemonade-style working view: workspaces, a resizable cell
  grid, terminal cells. The second view next to the 3D **Office** view.
- **Workspace** — one project folder plus its tab, colour and grid; Lemonade's
  unit of organisation.
- **Cell** — one slot in the grid; this pass only terminal cells.
- **Preset** — one of the 20 agent launch commands Lemonade ships (Claude Code,
  Codex, Gemini CLI, …); only shown when the command is on PATH.
- **Dangerous mode** — passing a preset's own skip-permissions flag.
- **Attention** — a y/n prompt detected in a terminal's output; flags the cell
  and its agent as needs-you (amber).
- **Top bar** — the custom frameless window bar (tabs, + Agent, Office | Grid,
  Settings, window buttons) that replaces the OS titlebar.
