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

## Repository layout (v2)

```
rust/            Tauri v2 app: bridge, HTTP server, terminal PTY, tray, autostart
web/             page + raw WebGPU renderer (WGSL shaders, scene, UI)
assets-src/      art source: image refs, Blender scripts, manifests
plugins/         the customised pixel-office plugin the Office needs to run
docs/            spec, ADRs, CONTEXT.md
```

## License

MIT
