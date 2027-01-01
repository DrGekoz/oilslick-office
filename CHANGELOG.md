# Changelog

## v0.2.0 — 2027-01-02

### Added
- **07:** Skinned Brakk/Lyra cast avatars at occupied desks — 20 curated colour schemes and 48 accessories chosen deterministically from the agent ID, WebGPU skinning with the existing lighting and shadows, status-driven seated animation (`sit`/`stir`/`patron_happy`/`idle`/`bar_idle`), shared accessory skeletons, distance-based animation throttling, picking preserved. `/cast-manifest.json` and `/avatar-rig.mjs` served from the embedded server.
- **17:** Lemonade-style Grid view wired to the terminal endpoints — workspaces, terminal cells, layouts, resize/reorder, attention indicators, broadcast.
- **10:** WebGPU-less fallback (clear note plus roster and terminals) and a v1-style mobile touch layer — bottom-sheet roster, tap-to-select, terminal sheet.
- **22:** One tabbed Settings dialog (Graphics / Agents / Terminals / Workspaces) and an in-app About dialog. Terminal font size, line height, cursor style/blink and opacity apply live to Hermes and grid xterm terminals. `GET`/`PATCH /api/settings/providers` persists per-provider feed toggles.
- **16:** 20-preset terminal table, generic PTY spawn, session/preset listing, attention detection and broadcast endpoints (additive; the Hermes terminal contract is unchanged).
- **19-21:** Frameless top bar, tower click focus/terminal/floor labels, persisted anti-aliasing setting.
- **11:** README, payload contract, CHANGELOG and plugin install notes.

### Verified
- 34 cargo tests, 58 Node tests, release build (`src-tauri/target/release/oilslick-office.exe`).
- Headless Chrome (WebGPU): tower renders with a seated cast avatar, Settings and About dialogs, Grid mounts, `/api/settings/providers` returns live status; no console errors.

### Known limitations
- Claude Code feed is **should work - untested** against a live Claude installation.
- Live Codex preset streaming and `.cmd`/`.bat` preset spawning are unverified.
- Tailnet/mobile verification and the **12** v1-to-v2 cutover (v1 still owns port 8791) remain pending.

## v0.1.0 — pre-release baseline

- v2 rebuild kickoff: public repo, spec, glossary and ADRs.
- **01-06:** Tauri shell and local server, Hermes roster bridge, guarded kill and native terminal routes, tower layout, WebGPU look pass, and tower/prop asset pack.
- **13-15:** Namespaced multi-provider roster with read-only Codex rollout and Claude Code transcript readers.
