# OilSlick Office v2 — design

2027-01-01. Owner: Joe (DrGekoz). Repo: `DrGekoz/oilslick-office` (public).

## Problem Statement

OilSlick Office exists as a standalone v1: a Python stdlib server and a three.js
r160 scene, extracted from the OilSlick voice workspace. It works, but it looks
dated (flat low-poly room, no lighting craft), needs a Python venv and Start
Menu scripts to run, and cannot grow: it is one small room regardless of how
many agents are alive.

Joe wants the Office by itself - all its features, without the OilSlick voice
workspace, model server or chat shell - rebuilt as a fast native Windows app
with a 3D environment that looks genuinely good: stylised, complete, and able
to hold 1 to 100 live agent slots in a tower that grows.

## Solution

A new public repo, `DrGekoz/oilslick-office`: a Rust (Tauri v2) Windows exe that
hosts a WebView2 window running a hand-written WebGPU/WGSL renderer and also
serves the same page on 127.0.0.1:8791 (and therefore the existing tailnet
URL). The scene is a cutaway tower of floors, 12 desks per floor: cron jobs on
the lowest floors, subagent floors growing upward in the middle, the CLI/TUI
penthouse always on top. Agents are the Dungeon Diner Brakk and Lyra cast
models (pre-rigged, animated, wardrobe/hair/beard variants) randomised inside
20 curated colour schemes. Lighting is a hybrid: baked probes + screen-space GI,
SSR, volumetric sun shafts, dust, bloom, ACES, DoF bokeh, motion blur - the
full Graphics List. It starts with Windows (Task Scheduler at logon), lives in
a tray icon, and keeps every v1 feature: roster panel, native Hermes terminal,
guarded kill controls, themes, touch layer, safe host boundary.

## User Stories

1. As Joe, I want OilSlick Office to open from a single Windows exe with no Python venv, so that it starts fast and cannot break on a missing interpreter.
2. As Joe, I want the exe to start with Windows at logon without a console window, so that the office is always up without me doing anything.
3. As Joe, I want a tray icon with Show, Pause-tour, Quit and copy-URL, and closing the window hides to tray, so that the office behaves like a normal Windows app.
4. As Joe, I want the window to remember its size, position and monitor across restarts, so that it reopens where I left it.
5. As Joe, I want the same page served on http://127.0.0.1:8791/ and the tailnet URL on :9444, so that my phone and other devices keep working exactly as before.
6. As Joe, I want the HTTP boundary to accept only loopback and *.ts.net authorities and same-origin requests, so that the office is never exposed to the public internet.
7. As Joe, I want the roster to come from the Hermes pixel-office plugin on 127.0.0.1:8113 and say so when it is down, so that the page never invents agents.
8. As Joe, I want each live agent shown as a seated character at its own desk with its name/title, status colour and current target, so that I can see what every agent is doing at a glance.
9. As Joe, I want a cutaway tower view showing all floors stacked at once, so that I can see the whole office like a dollhouse.
10. As a viewer, I want the front of the tower cut away with the night city skyline behind it, so that the scene reads as a building in a city at night.
11. As Joe, I want 12 desks per floor, so that 100 agents is 9 floors.
12. As Joe, I want cron jobs on the lowest floors, subagents in the middle floors and native CLI/TUI agents on the top (penthouse) floor, so that the hierarchy of Hermes work is visible in the building.
13. As Joe, I want the tower to grow upward as agents appear (a new subagent floor is inserted between the cron floors and the penthouse), so that capacity is never fixed.
14. As Joe, I want the penthouse to always be the top floor with up to 12 seats, so that the CLI/TUI agents always have the best view.
15. As Joe, I want each tier dressed differently - penthouse luxury suite, open-plan subagent office, darker cron server-room floors - so that the three tiers read instantly.
16. As Joe, I want floors to show only the desks in use plus empty desks, and the unused floors to stay out of the way, so that the tower is not an empty shell.
17. As Joe, I want agents to be the Dungeon Diner Brakk and Lyra models with their wardrobe, hair and beard sets, so that the office carries the characters we already built.
18. As Joe, I want each agent's look randomised server-side (stable per agent id) inside 20 curated colour schemes, with which part gets coloured (top, lower, footwear, headwear, hair, facial hair, skin tone) randomised, so that no two agents look alike but everything still feels on-brand.
19. As Joe, I want agent poses driven by live Hermes status (working, thinking, idle, tool use, browser_exec, ...) using the cast animation set, so that the animation means something.
20. As Joe, I want ambient motion (breathing, head turns, monitor glow, subtle camera drift) on top of the status poses, so that the office feels alive without walking agents around.
21. As Joe, I want the camera to auto-tour slowly when idle and stop immediately on any input, so that the office looks good on a second monitor.
22. As Joe, I want to click an agent to select it, fly to its desk, and open its detail card (session label, status, tool, path), so that I can inspect it.
23. As Joe, I want the roster panel to list every agent with status chip and current target, selectable and scrollable, so that the panel and the 3D scene agree.
24. As Joe, I want a native Hermes terminal pane for the selected agent, so that v1's terminal feature is kept.
25. As Joe, I want Stop on one agent and Kill all (always protecting the master session), with the existing confirmation dialogs, so that the guards are unchanged.
26. As Joe, I want the seven themes/palettes kept, so that the Office still matches the OilSlick visual system.
27. As Joe, I want the touch/mobile layer kept on the tailnet page (one-finger orbit, pinch, bottom sheet, tap-to-select), so that the phone experience is unchanged.
28. As a phone user without WebGPU, I want the page to still show the roster and terminal with a clear note, so that the page is useful on any browser.
29. As Joe, I want lighting from baked light probes plus screen-space GI (SSAO/SSGI), so that the scene is lit convincingly at 60 fps on a normal GPU.
30. As Joe, I want the obsidian floor to reflect the room (SSR, and planar mirrors where cheap), so that the oil-slick material reads.
31. As Joe, I want volumetric sun shafts with visible GPU dust motes inside them, so that the light has air.
32. As Joe, I want bloom, ACES tone mapping, emissive maps, fresnel rim and thin-film iridescence on accent surfaces, so that the highlights roll off like film.
33. As Joe, I want bokeh depth of field with autofocus on the selected agent/desk, and a motion blur toggle plus strength slider (persisted), so that the camera has a filmic feel when I want it.
34. As Joe, I want soft shadows, normal/roughness mapping, environment lighting and contact AO, so that materials hold up close.
35. As Joe, I want the graphics settings to include a quality preset (low/medium/high) and be persisted, so that weaker GPUs can still run it.
36. As Joe, I want the full Graphics List applied wherever it fits (and explicitly noted where it does not apply, e.g. no water), so that nothing from the list is silently dropped.
37. As Joe, I want an FPS/frame-time HUD toggle, so that I can verify the budget (60 fps at 1440p on my machine) and see when quality steps down.
38. As Joe, I want the repo to be public, with a README that says clearly it is for Hermes Agent, how it connects, and what it is not (no voice workspace), so that the repo stands on its own.
39. As Joe, I want the office-required customised plugin (pixel-office-enhanced) bundled in the repo, with install instructions, so that the repo can be run from scratch.
40. As Joe, I want an installer/upgrade path: exe plus Task Scheduler registration plus tray, one command (or installer), so that re-installing is one step.
41. As Joe, I want the exe to take over port 8791 from the v1 Python server with no manual step (v1 stopped and archived), so that the tailnet URL never breaks.
42. As Joe, I want the v1 folder archived intact, not deleted, until the new exe is verified, so that I can roll back.
43. As Joe, I want the assets (tower modules, furniture, props, skyline, avatars) produced with gpt-6.2 Sol + Blender + image references and committed to the repo (or its asset source), so that the whole look is reproducible.
44. As a Hermes agent, I want the bridge contract and the state payload documented in the repo, so that future agents can work on it.
45. As Joe, I want the kill endpoints and terminal routes to keep the exact same contract as v1, so that existing scripts and the phone keep working.
46. As Joe, I want the build to be a documented one-liner (cargo build / tauri build) with a lockfile, so that releases are reproducible.
47. As Joe, I want a versioned release with CHANGELOG, so that every change is traceable like the other repos.

## Implementation Decisions

### Architecture

- **Shell**: Tauri v2 app "oilslick-office" (Rust). WebView2 window hosts the web
  UI; the app also runs an in-process HTTP server (axum or hyper) on 127.0.0.1:8791
  serving the same static `web/` assets and the same `/api/*` routes as v1. One
  binary, one process (server + tray + window).
- **Modules**: `bridge` (pixel-office `/state` client with cache, reshape to the
  v1 `/api/office` payload), `server` (routes + host/origin boundary), `terminal`
  (PTY running the Hermes TUI, same open/input/resize/status/stream/close JSON
  contract), `tray`, `autostart` (Task Scheduler task at logon), `window`.
- **Web UI** (`web/`): plain ES modules, no bundler required (or a tiny one).
  `render/` holds the WebGPU renderer: device/context, render graph, passes,
  shaders (`.wgsl`), scene graph, layout/tower generator, animation, input,
  camera rig.
- **Data flow**: renderer polls `/api/office` (same cached bridge payload) and
  reconciles the tower: seats are derived purely from the roster list (stable
  seat per agent id for the session), never invented.
- **Tier rules** (settled in the grill):
  - Cron: agent id starts `cron_` -> lowest floors.
  - Subagent: `kind` subagent or background -> middle floors.
  - CLI/TUI: `kind == main` and `platform == cli` (plus voice main) -> penthouse
    (top floor, max 12 seats).
  - Floors hold 12 desks each. Subagent floors are inserted above the cron
    block and below the penthouse; the penthouse is always the top floor.
- **Rendering** (WebGPU, hand-written WGSL):
  - Passes: shadow cascades (sun) -> depth prepass -> opaque forward+ with
    probe lighting -> SSAO -> SSR (floor/metal) -> volumetric sun shafts
    (ray-march shadow map) -> particles/dust (compute) -> bloom -> DoF bokeh ->
    motion blur -> ACES tone map -> FXAA/TAA -> UI overlay.
  - Lighting: baked light-probe grid (irradiance) per floor + screen-space GI;
    emissive monitors/lamps included. Skyline is a backdrop with emissive
    windows, fog, aerial perspective.
  - Materials: PBR metal/roughness with normal maps, fresnel rim, thin-film
    iridescent accent shader for the obsidian/oil-slick signature.
  - Avatars: glTF (from the cast FBX conversion), skinned mesh, animation
    mixer; wardrobe/hair/beard attachments; instanced desk props.
  - Quality presets + persisted settings (motion blur toggle+strength, DoF
    autofocus, quality, FPS HUD).
- **Asset pipeline**: image refs -> Blender (headless, via 6.2 Sol workers) ->
  GLB in `assets-src/` with a manifest; a build step copies runtime assets into
  `web/assets/`. Cast models converted from the Dungeon Diner Unity FBX
  (Brakk, Lyra, hair, facial hair, wardrobe sets, textures).
- **Contract kept from v1** (same names, same JSON): `GET /`, `GET /api/office`,
  `GET /api/office/health`, `POST /api/agent/kill`, `POST /api/agent/kill_all`,
  `POST /api/office/terminal/{open,input,resize,status,stream,close}`.
- **Security boundary**: accept only loopback (`127.0.0.1:8791`) and `*.ts.net`
  authorities, same-origin for mutations (same logic as v1 server.py).
- **Packaging**: Tauri bundle (NSIS/MSI) plus a `setup` step registering the
  Task Scheduler task; tray; single instance; port-in-use check (if 8791 already
  answers, do not bind a second time).
- **Bundled plugin**: a copy of the patched `pixel-office-enhanced` (the
  1.6.0-era installed customised plugin) under `plugins/pixel-office-enhanced/`
  with install notes.

### Layout / geometry

- Floor: one cutaway floor module (front wall omitted), 12 desk slots in 2 rows
  of 6 facing centre aisle; elevator/stair core at the back; walls/ceiling
  per-tier dressing (penthouse suite, open-plan office, cron server room).
- Tower: floors stack vertically with a visible slab between them; camera
  framed to see the stack (or a subset when many floors).
- Selection: click agent -> select -> detail card; hover highlight.

## Testing Decisions

- Rust unit tests: tier classification and seat allocation (pure functions over
  the roster fixture); bridge reshaping against a captured pixel-office `/state`
  JSON sample; host/origin boundary accept/reject table; terminal route schema.
- Web: layout/tier math unit tests in JS (node) for one seat list -> floors.
- End-to-end evidence: run the exe, capture screenshots via CDP (desktop and
  mobile viewport), record FPS/frame-time HUD readings, verify routes with curl
  (loopback + tailnet), verify tray/autostart registration and a logon start.
- Visual claims are only done with a real capture viewed and described.

## Out of Scope

- Any voice/session/chat/model functionality from OilSlick (`/api/ask`, model
  routes, session store) - the office stays office-only.
- The Android app chat-history question (separate investigation).
- Non-Windows targets (macOS/Linux) - not built or tested.
- Changing the Hermes pixel-office plugin upstream; the repo carries a copy.

## Further Notes

- v1 stays live on 8791 until the v2 exe is verified; v2 then takes the port
  and v1 is archived (not deleted).
- `graphics-list` skill is the checklist for the renderer; link it in the README.
- Colour-scheme guardrails: 20 curated palettes mixing OilSlick obsidian and
  thin-film accents with the cast texture palettes; randomisation is seeded by
  agent id so it is stable per agent across reloads.
