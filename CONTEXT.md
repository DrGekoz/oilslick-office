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
