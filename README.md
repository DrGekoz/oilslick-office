# OilSlick Office

OilSlick Office is a standalone **Tauri v2 Windows app** for watching live agents at desks in a WebGPU cutaway tower. It combines Hermes Agent, Codex and Claude Code feeds with a Lemonade-style terminal workspace.

It is **not** the OilSlick voice workspace: there is no `/api/ask`, model route or chat shell. The roster is derived from real feeds; the Office never invents agents.

## Views

- **Office:** the live 3D tower and roster, grouped into cron, subagent and penthouse floors. Select an agent to inspect it; the renderer currently uses placeholder agents, not the converted cast.
- **Grid:** Lemonade-style project workspaces with terminal cells, layouts, resize/reorder, attention indicators and broadcast. The grid core and UI have landed; integration and full end-to-end verification are still in progress.

## Live feeds

| Provider | Source | Status |
| --- | --- | --- |
| Hermes Agent | Bundled pixel-office plugin, `http://127.0.0.1:8113/state` | Live plugin feed |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | Read-only transcript reader |
| Claude Code | `~/.claude/projects/**/*.jsonl` | Read-only; **should work - untested** with a live Claude installation |

Feeds can contribute simultaneously. Missing or stale feeds do not produce fake agents. The readers do not modify Codex or Claude transcripts. `CODEX_HOME` and `CLAUDE_CONFIG_DIR` override their respective home directories.

## Install the Hermes feed

Copy the bundled `plugins/pixel-office-enhanced/` into the active Hermes profile's `plugins/pixel-office/` directory, enable `pixel-office`, then restart Hermes and send a prompt. It starts its server lazily on the first agent event. Exact Windows commands, conflict precautions and a `/state` check are in [plugin installation](plugins/pixel-office-enhanced/INSTALL.md).

## Run the Office

Windows 10/11 requires WebView2. To build from source, install Rust stable with the MSVC toolchain, Visual Studio C++ build tools and Windows SDK. From the repository root:

```bash
cd src-tauri
cargo tauri dev
```

The Tauri CLI must be installed for that command. Alternatively use `cargo run` from `src-tauri`. Build the release executable with `cargo build --release`; it is `src-tauri/target/release/oilslick-office.exe`. This is an executable, not an installer.

Default URL: <http://127.0.0.1:8791/>. If the old v1 server still owns that port, test on another port instead of stopping it:

```bash
OFFICE_PORT=8799 cargo run
```

For the existing tailnet hostname, the intended mapping is:

```bash
tailscale serve --https=9444 http://127.0.0.1:8791
```

Then visit <https://adm-webhooks.tail845bcb.ts.net:9444/> from the tailnet. This mapping currently points at whichever Office owns 8791; v2 cutover and mobile verification are pending. The server restricts hosts and requires same-origin mutations; do not expose it publicly.

## Terminals and controls

The native Hermes terminal resumes an exact Hermes session and requires a running Hermes gateway, the bundled Hermes TUI runtime and Node. Closing a terminal view terminates its frontend, not the agent worker. Generic PTY spawn supports 20 presets including Custom; installed commands are detected on PATH. Grid broadcast sends input to selected sessions or a workspace. Approval-prompt detection marks terminal sessions as needing attention.

Stop and Kill all are implemented against the Hermes bridge and gateway, with master/voice and explicit `keep` protection. They are not Codex or Claude stop controls. Confirm destructive actions carefully; namespaced roster IDs and the native Hermes stop/open endpoints currently use different ID forms (see the [contract](docs/office-payload-contract.md)).

Dangerous mode passes a preset's skip-permission flag where one is defined, potentially bypassing approval or sandbox protections. The picker and global/per-agent controls are in progress; do not assume every preset has such a flag.

## Graphics

Graphics controls include Low/Medium/High quality, anti-aliasing Off/2x/4x, motion blur and strength, depth of field and strength, and an FPS/frame-time HUD. The cast asset manifest contains **20 curated colour schemes**, but Brakk/Lyra skinning and those appearances are not yet integrated into the renderer. See the [renderer graphics-list checklist and applicability notes](web/tower-look.md) and the [v2 design](docs/ultrapowers/specs/2027-01-01-oilslick-office-v2-design.md).

## Build status

- A recorded integrated Rust run passed **33 tests** and completed a release build. The current handoff reports **29+ Node tests passed**; their run log was not checked for this documentation change.
- Cast bodies and accessories were converted and re-imported; renderer integration and seated typing animation are pending.
- Grid core/UI and terminal backend have landed; live preset streaming, full grid integration and interactive verification remain pending. Selection and picker work is in progress.
- Claude live-feed verification, tailnet/mobile verification, and v1-to-v2 cutover are pending. Do not replace the live v1 service until cutover is verified.

## Credits and documentation

- [Office payload and endpoint contract](docs/office-payload-contract.md)
- [Pixel Office Enhanced](plugins/pixel-office-enhanced/README.md), based on [Teknium's Hermes Pixel Office](https://github.com/teknium1/hermes-pixel-office)
- [Lemonade](https://getlemonade.dev/) for the grid/workspace behaviour inspiration.
- Transcript reader references: [bas3line/agent-office](https://github.com/bas3line/agent-office), [josephndex/pixel-office](https://github.com/josephndex/pixel-office), [frankshane/pixel-office](https://github.com/frankshane/pixel-office).

MIT license.
