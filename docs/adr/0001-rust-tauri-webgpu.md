# 0001 — Rust Tauri v2 shell + raw WebGPU renderer in WebView2

Status: accepted (2027-01-01)

The v2 Office is a Rust (Tauri v2) exe hosting a WebView2 window; the 3D scene
is a hand-written WebGPU/WGSL renderer, not three.js. Alternatives considered:
a native Rust wgpu renderer with egui (would lose the HTML roster, terminal and
CSS theming, and is a much larger build), three.js WebGPURenderer (faster to
build but less control over the GI / render graph), and keeping three.js WebGL.

Chosen because it keeps the v1 HTML UI surface while giving full control of the
render graph; the same page is served on 8791 / tailnet 9444. Browsers without
WebGPU get a plain roster + terminal fallback.
