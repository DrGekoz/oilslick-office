# OilSlick Office

The 3D agent office for **Hermes Agent**: a standalone desktop app that shows
every live Hermes agent at a desk in a cutaway tower, with the native Hermes
terminal and guarded kill controls. No voice workspace, no chat shell, no model
server — the Office only.

> **Status: v2 rebuild in progress.** The app is being rebuilt as a Rust
> (Tauri v2) Windows exe hosting a hand-written WebGPU scene. The v1 Python +
> three.js office is still the live one for now (`F:/aaaaaVIBECODING/oilslick-office`).
> Design: [docs/ultrapowers/specs/2027-01-01-oilslick-office-v2-design.md](docs/ultrapowers/specs/2027-01-01-oilslick-office-v2-design.md).

## What it will do

- **Cutaway tower** — 12 desks per floor: cron jobs on the lowest floors,
  subagents in the middle, the CLI/TUI penthouse always on top; floors grow
  upward as agents appear.
- **Live roster** — read from the Hermes pixel-office plugin
  (`127.0.0.1:8113`); if the plugin is down the page says so, it never invents
  agents.
- **Cast avatars** — the Dungeon Diner Brakk and Lyra models with wardrobe,
  hair and beard sets, randomised inside 20 curated colour schemes; poses
  follow live Hermes status.
- **Lighting** — hybrid baked probes + screen-space GI, SSR, volumetric sun
  shafts with dust, bloom, ACES, DoF bokeh, motion blur — the full Graphics
  List.
- **Native terminal** — the Hermes TUI over a PTY, per selected agent.
- **Guarded kills** — Stop one agent, Kill all (master session always
  protected), same dialogs as v1.
- **Windows-native** — tray icon, close-to-tray, Task Scheduler autostart at
  logon, one exe, no Python.
- **Same URLs** — `http://127.0.0.1:8791/` and the existing tailnet mapping on
  `:9444` keep working; browsers without WebGPU get a plain roster + terminal.

## Requirements

- Hermes Agent with the bundled `plugins/pixel-office-enhanced` plugin installed
  and serving on `127.0.0.1:8113` (see its README).
- Windows 10/11, WebView2 runtime (ships with Windows 11).

## Developer run (Windows)

Install the Rust stable MSVC toolchain, Visual Studio C++ build tools with the
Windows SDK, and the WebView2 runtime. No Node installation is needed for this
placeholder. From a clean checkout, using Git Bash:

```bash
cd src-tauri
cargo test
OFFICE_PORT=8799 cargo run
```

The window displays the bundled placeholder. In another terminal:

```bash
curl http://127.0.0.1:8799/api/office/health
```

`OFFICE_PORT` defaults to 8791; use another port while v1 is running. A port
conflict stops startup instead of replacing the existing server. Build an exe
with `cargo build --release` (output: `src-tauri/target/release/oilslick-office.exe`).
This produces an executable, not an installer. The terminal and 3D renderer are
still in development.

## Windows tray and autostart

Closing the window hides it; use the tray icon to show it again or quit. The
tray's Pause tour emits a `pause-tour` window event for the future tour feature.
To register or remove the current executable for the current user's Windows logon,
run these commands from `src-tauri` in Git Bash:

```bash
./target/release/oilslick-office.exe --install-autostart
./target/release/oilslick-office.exe --remove-autostart
```

The task is named `OilSlick_Office_v2`; move the executable only if you update
the task by running the install command again. Autostart uses the default port
8791 unless `OFFICE_PORT` is set in the logon environment. Do not enable it on
8791 while v1 is running: the guard will refuse the conflicting port and leave
v1 alone. Removing manually: `schtasks.exe /Delete /F /TN OilSlick_Office_v2`.

## Repository layout (v2)

```
src-tauri/       Tauri v2 shell and in-process HTTP server
web/             placeholder page (future WebGPU renderer and UI)
assets-src/      planned art source: image refs, Blender scripts, manifests
plugins/         the customised pixel-office plugin the Office needs to run
docs/            spec, ADRs, CONTEXT.md
```

## License

MIT
