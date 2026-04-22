/*
Objective:
using objects rendered using sdf in fragment shader,
demonstrate a working perceptron in 3d

Todo
- create spheres in 3d space using sdf, representing pixel data
- limit creation of spheres within a certain cube.

- perceptron?
*/


import * as T from "https://unpkg.com/three@v0.149.0/build/three.module.js"
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';


let vertexShader, fragmentShader;
try {
    vertexShader = await (await fetch("./shader/a_vertex.glsl")).text();
    fragmentShader = await (await fetch("./shader/a_fragment.glsl")).text();
} catch (e) {
    const errDiv = document.createElement('div');
    errDiv.id = 'shader-error';
    errDiv.textContent =
        'Failed to load shaders.\n' +
        'Serve this page over HTTP (e.g. `python -m http.server`) — opening index.html via file:// breaks fetch().\n\n' +
        (e && e.message ? e.message : e);
    document.body.appendChild(errDiv);
    throw e;
}


const animateCheck = document.getElementById('animateCheck');
const trfCheck = document.getElementById('trfCheck');
const normColCheck = document.getElementById('normColCheck');
const cloudCheck = document.getElementById('cloudCheck');

const perfFpsEl = document.getElementById('perfFps');
const perfGpuEl = document.getElementById('perfGpu');

// Runtime-tunable uniforms: slider id → shader uniform name + initial value + formatter.
const tunableDefs = [
    { id: 'cloudBoundsRadius', uniform: 'cloudBoundsRadius', init: 1.2,  fmt: v => v.toFixed(2) },
    { id: 'noiseScale',        uniform: 'noiseScale',        init: 5.0,  fmt: v => v.toFixed(1) },
    { id: 'coverage',          uniform: 'coverage',          init: 0.55, fmt: v => v.toFixed(2) },
    { id: 'absorption',        uniform: 'absorption',        init: 0.2,  fmt: v => v.toFixed(2) },
    { id: 'densityScale',      uniform: 'densityScale',      init: 25,   fmt: v => v.toFixed(0) },
    { id: 'hgG',               uniform: 'hgG',               init: 0.4,  fmt: v => v.toFixed(2) },
    { id: 'sunIntensity',      uniform: 'sunIntensity',      init: 3.0,  fmt: v => v.toFixed(1) },
    { id: 'ambientStrength',   uniform: 'ambientStrength',   init: 0.35, fmt: v => v.toFixed(2) },
    { id: 'stepSize',          uniform: 'stepSize',          init: 0.04, fmt: v => v.toFixed(3) },
    { id: 'lightSteps',        uniform: 'lightSteps',        init: 8,    fmt: v => v.toFixed(0) },
];

let renderer = new T.WebGLRenderer({ antialias: true });
renderer.setSize(500, 500);
document.getElementById("div1").appendChild(renderer.domElement);



let camera = new T.PerspectiveCamera(50, 1);

let scene = new T.Scene();
// Dark background so bright cloud output reads correctly. The original shader
// accidentally produced near-black cloud RGB (from a sign-flipped accumulator),
// so it only showed up because the HTML page behind the canvas was white.
scene.background = new T.Color('rgb(40, 55, 80)');
let planeGeom = new T.PlaneGeometry(10, 10, 1, 1);
let planeMat = new T.MeshStandardMaterial({ color: 'rgb(30,30,30)', side: T.DoubleSide});
let plane = new T.Mesh(planeGeom, planeMat);
plane.rotation.x = Math.PI / 2;
plane.position.y = -1;


let transformControls = new TransformControls(camera, renderer.domElement);
let orbitControls = new OrbitControls( camera, renderer.domElement );
transformControls.enabled = false;
orbitControls.enabled = false;
transformControls.setMode("translate");
transformControls.addEventListener("dragging-changed", function (event) {
    orbitControls.enabled = !event.value;
});
scene.add(transformControls);


let lightIndicator = new T.Mesh(new T.SphereGeometry(0.1), new T.MeshBasicMaterial({color: 'rgb(255,255,255)'}));

let light = new T.PointLight('rgb(255,255,255)', 3);
lightIndicator.add(light);
lightIndicator.position.set(1.5,1.5,-1.5);
transformControls.attach(lightIndicator);
scene.add(lightIndicator);


scene.add(plane);


camera.position.set(1,-1,4);
camera.lookAt(0,0,0);

let spherePos = new T.Vector3(0,0,0);

let sdfMat = new T.ShaderMaterial({
    uniforms: {
        resolution: { value: new T.Vector2(500, 500) },
        normalColor : { value: false },
        isCloud: { value: true },
        cameraPos: { value: new T.Vector3() },
        spherePos: { value: new T.Vector3(0,0,0) },
        lightPos : { value: lightIndicator.position },
        cloudBoundsRadius: { value: 1.2 },
        absorption: { value: 0.2 },
        densityScale: { value: 25.0 },
        noiseScale: { value: 5.0 },
        coverage: { value: 0.55 },
        hgG: { value: 0.4 },
        stepSize: { value: 0.04 },
        lightSteps: { value: 8.0 },
        sunIntensity: { value: 3.0 },
        ambientStrength: { value: 0.35 },
        uTime: { value: 0.0 }
    },
    vertexShader: vertexShader,
    fragmentShader: fragmentShader,
    transparent: true
});

// Wire sliders → uniforms. Each slider has a matching <span id="{id}Val"> showing the current value.
for (const def of tunableDefs) {
    const input = document.getElementById(def.id);
    const label = document.getElementById(def.id + 'Val');
    if (!input) continue;
    input.value = String(def.init);
    if (label) label.textContent = def.fmt(def.init);
    sdfMat.uniforms[def.uniform].value = def.init;
    input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        sdfMat.uniforms[def.uniform].value = v;
        if (label) label.textContent = def.fmt(v);
        requestOneFrame();
    });
}


// Plane geometry sized so it fully covers the viewport when reparented in front of the camera.
const width = Math.tan(camera.fov * Math.PI / 360) * camera.position.z * 2;
const height = width / camera.aspect;
let sdfGeo = new T.PlaneGeometry(width,height);
let sdfMesh = new T.Mesh(sdfGeo, sdfMat);
updateTargets();
scene.add(sdfMesh);


function onResize() {
    const stage = document.getElementById('stage');
    const rect = stage ? stage.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    const s = Math.max(200, Math.floor(Math.min(rect.width, rect.height) - 24));
    renderer.setSize(s, s);
    sdfMat.uniforms.resolution.value.set(s, s);
}
window.addEventListener('resize', onResize);
onResize();


// --- GPU timing (EXT_disjoint_timer_query_webgl2) + FPS rolling window ---
const gl = renderer.getContext();
const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const pendingQueries = [];   // FIFO of in-flight timer queries
let activeQuery = null;
let lastGpuMs = 0;
let lastGpuValid = false;

function beginGpuTime() {
    if (!timerExt) return;
    activeQuery = gl.createQuery();
    gl.beginQuery(timerExt.TIME_ELAPSED_EXT, activeQuery);
}

function endGpuTime() {
    if (!timerExt || !activeQuery) return;
    gl.endQuery(timerExt.TIME_ELAPSED_EXT);
    pendingQueries.push(activeQuery);
    activeQuery = null;
}

function pollGpuQueries() {
    if (!timerExt) return;
    // Queries resolve in order; inspect head until it's pending, drop on GPU_DISJOINT.
    while (pendingQueries.length > 0) {
        const q = pendingQueries[0];
        const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);
        if (disjoint) {
            gl.deleteQuery(q);
            pendingQueries.shift();
            lastGpuValid = false;
            continue;
        }
        const avail = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
        if (!avail) break;
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        lastGpuMs = ns / 1e6;
        lastGpuValid = true;
        gl.deleteQuery(q);
        pendingQueries.shift();
    }
}

const fpsWindow = [];             // rolling window of rAF timestamps (last ~60)
const FPS_WINDOW_MAX = 60;
let currentFps = 0;

function updateFps(ts) {
    fpsWindow.push(ts);
    if (fpsWindow.length > FPS_WINDOW_MAX) fpsWindow.shift();
    if (fpsWindow.length >= 2) {
        const dt = (fpsWindow[fpsWindow.length - 1] - fpsWindow[0]) / (fpsWindow.length - 1);
        if (dt > 0) currentFps = 1000 / dt;
    }
}

let lastPerfRefresh = 0;
function updatePerfReadout(ts) {
    if (ts - lastPerfRefresh < 200) return;     // refresh 5×/s to avoid DOM churn
    lastPerfRefresh = ts;
    if (perfFpsEl) {
        if (currentFps > 0) {
            perfFpsEl.textContent = currentFps.toFixed(1);
            perfFpsEl.classList.remove('muted');
        } else {
            perfFpsEl.textContent = '—';
            perfFpsEl.classList.add('muted');
        }
    }
    if (perfGpuEl) {
        if (timerExt && lastGpuValid) {
            perfGpuEl.textContent = lastGpuMs.toFixed(2) + ' ms';
            perfGpuEl.classList.remove('muted');
        } else if (!timerExt) {
            perfGpuEl.textContent = 'n/a';
            perfGpuEl.classList.add('muted');
        } else {
            perfGpuEl.textContent = '—';
            perfGpuEl.classList.add('muted');
        }
    }
}


// Fire a single render without the animation loop — used when a slider moves while paused.
function requestOneFrame() {
    updateTargets();
    sdfMat.uniforms.cameraPos.value.copy(camera.position);
    renderer.render(scene, camera);
}


function updateTargets() {
    let camDir = new T.Vector3();
    camera.getWorldDirection(camDir);
    let targetX = camera.position.x + 2 * camDir.x;
    let targetY = camera.position.y + 2 * camDir.y;
    let targetZ = camera.position.z + 2 * camDir.z;
    sdfMesh.position.set(targetX, targetY, targetZ);
    sdfMesh.lookAt(camera.position);
}

function sdfAnimate(t) {
    spherePos.x = Math.sin(t / 1000);
    sdfMat.uniforms.spherePos.value.copy(spherePos);
    sdfMat.uniforms.normalColor.value = normColCheck.checked;
    sdfMat.uniforms.isCloud.value = cloudCheck.checked;
    sdfMat.uniforms.lightPos.value = lightIndicator.position;
    sdfMat.uniforms.uTime.value = t / 1000.0;
}

animateCheck.onchange = function() {
    orbitControls.enabled = animateCheck.checked;
    transformControls.enabled = animateCheck.checked;
    if (animateCheck.checked) {
        window.requestAnimationFrame(animate);
    }
}


let lastTimestamp; // undefined to start
let cumulTime = 0; // only increments when animateCheck is true
function animate(timestamp) {

    pollGpuQueries();

    if (animateCheck.checked || cumulTime < 1) {
        let timeDelta = 1 * (lastTimestamp ? timestamp - lastTimestamp : 0);
        lastTimestamp = timestamp;
        updateTargets();
        sdfMat.uniforms.cameraPos.value.copy(camera.position);
        if(trfCheck.checked || cumulTime < 1) {
            cumulTime += timeDelta;
            sdfAnimate(cumulTime);
        }
        updateFps(timestamp);
        window.requestAnimationFrame(animate);
    } else {
        // Paused — drop stale FPS window so the readout reflects "idle" not last burst.
        fpsWindow.length = 0;
        currentFps = 0;
        lastTimestamp = undefined;
    }

    beginGpuTime();
    renderer.render(scene, camera);
    endGpuTime();

    updatePerfReadout(timestamp || 0);
}

window.requestAnimationFrame(animate);
