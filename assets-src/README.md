# Office asset pack — work in progress

This is a partial blockout, not the finished ticket 06 asset pack. The two reference PNGs are generated concepts: the slab image depicts a furnished suite rather than an isolated slab, and both meshes currently omit reference trim and detail. Missing: cutaway walls, chair, monitor, keyboard, desk lamp, elevator/stair core, server rack, sofa, executive desk, planters/reception, plant, ceiling fixture, skyline variants, mugs and papers. PBR normal detail, iridescence, emissive detail and visual review remain unfinished.

`manifest.json` lists delivered assets and bounds in Blender Z-up metres. GLB export uses glTF Y-up. The slab is 12 x 7 m, top at z=0; desks fit the greybox's 1.8 m seat pitch. To regenerate an item from this Windows setup:

```sh
"F:/BlenderStack/blender/blender-5.2.5-windows-x64/blender.exe" --background --factory-startup --python assets-src/floor-slab.py
"F:/BlenderStack/blender/blender-5.2.5-windows-x64/blender.exe" --background --factory-startup --python assets-src/desk.py
```

Scripts run strict Forma geometry, import it into Blender, assign material, export to `web/assets/models/`, then re-import and print triangles/bounds. Blender and Forma paths are currently machine-specific. `web/assets-loader.mjs` exposes `parseGLB(ArrayBuffer)` and `loadGLB(url)` for static GLB meshes, accessor data and raw glTF material/node/scene JSON. It does not apply node transforms, resolve textures, animate, skin, handle sparse accessors, external buffers or compressed geometry; a renderer must implement those as needed. It is not wired into the scene.
