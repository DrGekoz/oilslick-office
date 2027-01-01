# Tower renderer: Ticket 05

Dependency-free WebGPU. `tower-scene.mjs` owns the procedural cutaway kit and irradiance bake, `tower-shaders.mjs` owns the WGSL, `tower.mjs` owns the camera, resource lifetime and render graph, and `main.mjs` owns graphics preferences and existing roster events. The rendered occupants are still the procedural stand-ins pending the separate rigged art pack.

| Pass | Writes | Makes visible |
| --- | --- | --- |
| Sun depth (when layout/quality changes) | Whole-tower depth map | Comparison sampler + weighted PCF for an area-like penumbra. One bounded map covers this compact subject, rather than camera-dependent cascades. |
| Sky + forward opaque | Linear 16-bit HDR, world normal and signed perceptual roughness, depth | GGX metal/rough PBR, procedural meso/micro normals and stone/wood/cloth masks, trilinear 3×2×3 baked directional irradiance per floor, prefiltered analytic sky/environment lighting, directional Fresnel and wavelength-dependent interference on the metallic trim. |
| Screen-space indirect | Half-resolution bounce/visibility and SSR | Hemisphere-oriented SSAO and approximate one-bounce SSGI from scene color. Reflected rays march through the current frame depth and refine a crossing; screen edges, invalid hits and roughness are faded rather than clamped. |
| Atmosphere | Quarter-resolution RGB scattering and transmittance | Bounded world-space ray marching through the sun map with a Henyey–Greenstein phase function. Separate depth fog/aerial perspective for the actual instanced city and GPU facade windows. |
| Lighting resolve + dust | Linear HDR | Depth-weighted upsampling and occlusion, true visible room reflections on upward obsidian surfaces, world-space compute-driven dust lit and occluded by the same map as the shafts. |
| Bloom | Quarter-resolution ping-pong | Soft-knee extraction and separable blur for monitor, overhead, architectural and city emissives. |
| Lens | Linear HDR lens color | Depth-aware hexagonal aperture bokeh. Autofocus eases to a live selected desk, or the tower centre when absent. |
| Film | Native canvas resolution | Depth-aware velocity blur from previous-camera reprojection, ACES fitted curve, sRGB transfer, edge resolve and dithering. |

## Graphics List scope

- **Included:** material normals/roughness, soft shadows, contact AO, SSGI, light probes, environment response, lit volumetric haze/shafts, layered city fog/aerial perspective, emissive masks and bloom, Fresnel/thin-film, stylized wrapped transmission on fabric/skin, shader noise and mask-blended stone seams/veins/wood grain, procedural sky clouds and animated dust. Chamfers catch edge highlights, clean trim is not weathered. Atmospheric turbulence modulates the shaft density, without an external texture. Dusk's architectural key is fixed: high sky clouds do not cast mobile cloud shadows over this indoor night subject.
- **Camera:** real render budgets under Graphics → Low/Medium/High. Motion blur has a toggle and strength; depth of field has a toggle and aperture strength. Settings persist under `office.graphics.v1`; existing HUD persists under `office.fpsHud`. Desk selection, not a shooter crosshair, supplies the protected sharp focal plane. This view has no player character or combat reticle.
- **Reflections:** SSR from the room and analytic environment on misses; additional planar scene redraws are not used. SSR cannot reflect occluded/off-screen objects.
- **Not applicable:** exterior tree dapple/scatter/drift and foliage emitters (this pass is an occupied interior and distant city, not a planted landscape); terrain slope splatting; separate gameplay/VFX emitters; water/puddles/swimming/caustics, flow maps, wakes, wet ripples or underwater effects (dry tower).
- **Performance:** the HUD counts completed GPU submissions, not attempted animation callbacks; it is not a GPU timer or a monitor refresh measurement. Low/Medium render internally at 62%/82% and present natively; High renders and presents natively.

`node --test web/tower.test.mjs` exercises the geometry layout, 100 real layout slots (synthetic unit fixture), probe allocations, desk-focus anchors, an empty roster, and monotonic preset budgets. The runtime gate uses isolated Chrome/CDP and the release executable on port 8799, with a 2560×1440 backing canvas and route-byte checks. No test changes the live agent roster or invokes the kill/terminal API.
