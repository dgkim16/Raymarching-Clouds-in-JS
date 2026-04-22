this respository can be previewed online
https://dgkim16.github.io/Raymarching-Clouds-in-JS/

# 2026.04.21

## Changes vs main

Rewrote most of the cloud path and the page around it. Rough notes:

### Cloud shader (`shader/a_fragment.glsl`)

- Replaced the backward SDF march for the cloud exit point with an analytical
  ray/sphere intersection (`raySphere`). Cloud bounds are now an explicit sphere
  (`cloudBoundsRadius` uniform) instead of "whatever the scene SDF happens to be". 
  Scene SDF of box + moving sphere still exists in the scene though.
- Factored out `sampleDensity(p)` so the view loop and the light loop read the
  same density field. Density is `max(cnoise - (1 - coverage), 0) * boundsMask`,
  where `boundsMask` is a smoothstep falloff from the bounds sphere surface.
- Rewrote the integrator as a single forward pass:
    - correct per-sample Beer–Lambert (`viewTrans *= exp(-σₜ·step)`)
    - in-scatter = `sunColor * lightMarch(p) * hgPhase(cosθ, g) * 4π + ambient`
    - early-out once `viewTrans < 0.01`
    - per-pixel hash jitter on the ray start
- Separate `lightMarch(p)` function. Clips the light ray to the bounds sphere
  exit, so it doesn't silently cap at 0.5 units the way the old nested loop did.
- Dropped the `u_time` / `time` uniform-name mismatch. Added a real `uTime`
  that slowly offsets the noise field.

### UI (`index.html` + `pg.js`)
- Heavily relied on LLM for HTML / CSS.
- Two-column page layout with a dark-theme sidebar. Canvas sizes to the stage
  on load and on resize (used to be pinned at 500×500).
- Perf readout at the top of the sidebar: FPS (60-frame rolling window) and
  GPU ms per frame (via `EXT_disjoint_timer_query_webgl2`, falls back to "n/a"
  if the extension isn't available).
- Slider panel with live-editable uniforms, grouped into Cloud shape / Lighting
  / Quality. Changing a slider while the loop is paused triggers one render.
- Checkboxes moved out of JS-created DOM nodes into declarative HTML and
  relabelled (e.g. "Cloud" → "Volumetric cloud").
- Shader fetch wrapped in try/catch with a visible error div instead of a
  silent blank page when the file is opened over `file://`.

### Cleanup

- Removed the old unused shader files (`vertexShader.glsl`, `fragmentShader.glsl`,
  `raymarchFragment.glsl`, `fragmentFun.glsl`). One of them didn't compile.
- Dropped commented-out imports (`GLTFLoader`, `OBJLoader`, `vite/...`), the
  unused `plane2`, and the `u_time` uniform that nothing read.
- Renderer now runs with `antialias: true`, and the scene background is a dark
  blue so the cloud's bright RGB actually reads against something.

### Unresolved Caveats

- `shader/functions/*.cginc` isn't wired into anything — no include
  system yet.
- Noise is single-octave Perlin. fBM + a 3D noise texture is next step for both look and speed.
- `OrbitControls` + `TransformControls` share the mouse — dragging the
  light gizmo and orbiting can fight each other in edge cases.
