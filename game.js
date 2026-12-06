import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/* ============================================================
   1. ASSET MANIFEST — Exact filenames & real-world metrics
   ============================================================ */
const ASSETS = {
  basePath: './models/',
  player: 'indian_man.glb',
  vehicles: {
    auto: {
      file: 'autorikshaw_-_indian_tuk_tuk.glb', name: 'Auto-Rickshaw',
      length: 2.75, width: 1.38, wheelbase: 2.0,
      maxSpeed: 17.5, accel: 11.5, brake: 22, maxSteer: 0.56,
      audio: '2stroke', color: 0xfacc15, modelYaw: Math.PI
    },
    scorpio: {
      file: '2022_mahindra_scorpio-n.glb', name: 'Scorpio-N',
      length: 4.66, width: 1.92, wheelbase: 2.75,
      maxSpeed: 38.0, accel: 16.5, brake: 32, maxSteer: 0.46,
      audio: 'suv', color: 0x1e293b, modelYaw: Math.PI
    },
    truck: {
      file: 'tata_truck.glb', name: 'Tata Truck',
      length: 6.80, width: 2.38, wheelbase: 4.2,
      maxSpeed: 21.0, accel: 8.5, brake: 19, maxSteer: 0.38,
      audio: 'diesel', color: 0xd97706, modelYaw: Math.PI
    }
  },
  landmarks: {
    temple:   { file: 'shree_siddhivinayak_ganapati_temple._mumbai.glb', size: 20.0, axis: 'max' },
    bhelpuri: { file: 'bhelpuri_shop_by_ajay_indian_local_shop.glb',     size: 3.10, axis: 'height' },
    thela:    { file: 'thela_street_food_stall.glb',                     size: 2.15, axis: 'height' },
    iphone:   { file: 'apple_iphone_11_max_pro__free.glb',               size: 0.24, axis: 'max' }
  },
  npcs: [
    { file: 'indian_woman_in_saree.glb',        height: 1.66 },
    { file: 'indian_teen_in_shorts_female.glb', height: 1.65 },
    { file: 'indian_football_fan.glb',          height: 1.75 }
  ],
  ipsOfficer: { file: 'indian_ipsofficer.glb', height: 1.82 }
};

/* ============================================================
   2. ULTRA-REALISTIC RENDERER, PHYSICAL SKY, IBL & SHADOWS
   ============================================================ */
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.85));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc8dcf0, 0.0042);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 460);
scene.add(camera);
const clock = new THREE.Clock();

// Physical Atmospheric Sky + Offscreen PMREM IBL Reflection Generator
const sky = new Sky();
sky.scale.setScalar(1200);
scene.add(sky);

const envScene = new THREE.Scene();
const envSky = new Sky();
envSky.scale.setScalar(100);
envScene.add(envSky);
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
let currentEnvRT = null;

// Lights (Directional sun follows player tightly for razor-sharp shadows)
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x475569, 0.75);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 160;
const SHADOW_EXTENT = 42;
sunLight.shadow.camera.left = -SHADOW_EXTENT;
sunLight.shadow.camera.right = SHADOW_EXTENT;
sunLight.shadow.camera.top = SHADOW_EXTENT;
sunLight.shadow.camera.bottom = -SHADOW_EXTENT;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.035;
scene.add(sunLight);
scene.add(sunLight.target);

const sunDir = new THREE.Vector3();
const streetLampBulbs = [];
const vehicleLightGroups = [];
let roadMaterialRef = null;
let rainSystem = null;
let rainGeo = null;

const TIME_PRESETS = [
  { label: 'NOON',    elev: 56, azim: 145, turb: 3.2, ray: 1.4, mie: 0.004, sunI: 2.7, sunC: 0xfff8eb, hemiI: 0.85, fogC: 0xcbe0f2, exp: 1.04, night: false },
  { label: 'GOLDEN',  elev: 9,  azim: 255, turb: 8.5, ray: 2.8, mie: 0.012, sunI: 2.4, sunC: 0xffa85c, hemiI: 0.55, fogC: 0xd99b66, exp: 1.08, night: false },
  { label: 'MORNING', elev: 22, azim: 85,  turb: 4.8, ray: 1.9, mie: 0.007, sunI: 2.3, sunC: 0xffe4b8, hemiI: 0.75, fogC: 0xd9e6f0, exp: 1.05, night: false },
  { label: 'NIGHT',   elev: -4, azim: 210, turb: 2.0, ray: 0.4, mie: 0.003, sunI: 0.25, sunC: 0x6b93d6, hemiI: 0.26, fogC: 0x090f1d, exp: 0.88, night: true }
];

const WEATHER_PRESETS = [
  { label: 'CLEAR',   fogD: 0.0034, rain: false, wet: false, skyDim: 1.0 },
  { label: 'HAZE',    fogD: 0.0085, rain: false, wet: false, skyDim: 0.92 },
  { label: 'MONSOON', fogD: 0.0125, rain: true,  wet: true,  skyDim: 0.58 }
];

let timeIdx = 0;
let weatherIdx = 0;

function applyEnvironment() {
  const t = TIME_PRESETS[timeIdx];
  const w = WEATHER_PRESETS[weatherIdx];

  const phi = THREE.MathUtils.degToRad(90 - t.elev);
  const theta = THREE.MathUtils.degToRad(t.azim);
  sunDir.setFromSphericalCoords(1, phi, theta);

  [sky, envSky].forEach((s) => {
    const u = s.material.uniforms;
    u.turbidity.value = w.rain ? 14 : t.turb;
    u.rayleigh.value = w.rain ? 0.5 : t.ray;
    u.mieCoefficient.value = w.rain ? 0.02 : t.mie;
    u.mieDirectionalG.value = 0.82;
    u.sunPosition.value.copy(sunDir);
  });

  // Refresh PBR reflections from sky
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = pmremGenerator.fromScene(envScene, 0.04);
  scene.environment = currentEnvRT.texture;
  scene.environmentIntensity = t.night ? 0.28 : (w.rain ? 0.65 : 0.92);

  sunLight.intensity = t.sunI * w.skyDim;
  sunLight.color.setHex(w.rain && !t.night ? 0xcbd5e1 : t.sunC);
  hemiLight.intensity = t.hemiI * (w.rain ? 0.85 : 1.0);
  renderer.toneMappingExposure = t.exp * (w.rain ? 0.92 : 1.0);

  const fogColor = new THREE.Color(t.night ? 0x090f1d : (w.rain ? 0x526070 : t.fogC));
  scene.fog.color.copy(fogColor);
  scene.fog.density = w.fogD;

  // Wet Monsoon Road Reflections
  if (roadMaterialRef) {
    roadMaterialRef.roughness = w.wet ? 0.20 : 0.82;
    roadMaterialRef.metalness = w.wet ? 0.30 : 0.04;
    roadMaterialRef.envMapIntensity = w.wet ? 1.75 : 0.45;
  }

  // Toggle headlights & streetlamp glow in Night / Golden / Monsoon
  const lightsOn = t.night || t.label === 'GOLDEN' || w.rain;
  streetLampBulbs.forEach((b) => {
    b.material.emissiveIntensity = lightsOn ? 2.6 : 0.0;
    if (b.userData.pool) b.userData.pool.visible = lightsOn;
  });
  vehicleLightGroups.forEach((lg) => {
    lg.headlights.forEach((h) => { h.visible = lightsOn; });
  });

  if (rainSystem) rainSystem.visible = w.rain;
  if (audio.running) audio.setRainLevel(w.rain ? 0.055 : 0.0);

  document.getElementById('btn-time').textContent = t.label;
  document.getElementById('btn-weather').textContent = w.label;
}

function buildRainSystem() {
  const count = 1400;
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 65;
    const y = Math.random() * 28;
    const z = (Math.random() - 0.5) * 65;
    const i6 = i * 6;
    positions[i6] = x; positions[i6 + 1] = y; positions[i6 + 2] = z;
    positions[i6 + 3] = x - 0.08; positions[i6 + 4] = y - 0.85; positions[i6 + 5] = z;
  }
  rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.42 });
  rainSystem = new THREE.LineSegments(rainGeo, rainMat);
  rainSystem.visible = false;
  rainSystem.frustumCulled = false;
  scene.add(rainSystem);
}

/* ============================================================
   3. GLB LOADER + REAL-WORLD NORMALIZER + SOFT CONTACT AO
   ============================================================ */
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/');
gltfLoader.setDRACOLoader(dracoLoader);

const assetCache = new Map();
const loadQueue = [];
let activeLoads = 0;
let totalQueued = 0;
let totalDone = 0;
const assetLogLines = [];

function logAsset(msg) {
  assetLogLines.push(msg);
  const el = document.getElementById('asset-log');
  if (el) el.innerHTML = assetLogLines.slice(-24).join('<br>');
}

function updateLoadBanner() {
  const banner = document.getElementById('load-banner');
  if (!banner) return;
  if (totalDone >= totalQueued && totalQueued > 0) {
    banner.textContent = `Mumbai Live (${totalDone} 3D models synced)`;
    setTimeout(() => { banner.style.opacity = '0'; }, 2400);
  } else {
    banner.style.opacity = '1';
    banner.textContent = `Streaming 3D Models: ${totalDone} / ${totalQueued}`;
  }
}

function loadGLBQueued(filename) {
  if (assetCache.has(filename)) return assetCache.get(filename);
  totalQueued++;
  updateLoadBanner();

  const promise = new Promise((resolve) => {
    loadQueue.push({ filename, resolve });
    pumpQueue();
  });
  assetCache.set(filename, promise);
  return promise;
}

function pumpQueue() {
  while (activeLoads < 2 && loadQueue.length > 0) {
    const job = loadQueue.shift();
    activeLoads++;
    gltfLoader.load(
      ASSETS.basePath + job.filename,
      (gltf) => {
        activeLoads--;
        totalDone++;
        logAsset(`✅ ${job.filename}`);
        updateLoadBanner();
        job.resolve(gltf);
        pumpQueue();
      },
      undefined,
      () => {
        activeLoads--;
        totalDone++;
        logAsset(`❌ Missing: ${job.filename}`);
        updateLoadBanner();
        job.resolve(null);
        pumpQueue();
      }
    );
  }
}

// Soft radial shadow disc so characters & vehicles look physically planted on the ground
const contactShadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

function createContactShadow(width, depth, opacity = 0.72) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  return m;
}

function computeExactWorldBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const temp = new THREE.Box3();

  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    if (node.isSkinnedMesh && typeof node.computeBoundingBox === 'function') {
      if (node.skeleton) node.skeleton.update();
      node.computeBoundingBox();
      if (node.boundingBox && !node.boundingBox.isEmpty()) {
        temp.copy(node.boundingBox).applyMatrix4(node.matrixWorld);
        box.union(temp);
        return;
      }
    }
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    if (node.geometry.boundingBox && !node.geometry.boundingBox.isEmpty()) {
      temp.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
      box.union(temp);
    }
  });
  return box;
}

function normalizeModel(object, targetDim, fitAxis = 'max', modelYaw = 0, enhanceCarPaint = false) {
  const outer = new THREE.Group();
  const rotPivot = new THREE.Group();
  const scalePivot = new THREE.Group();

  scalePivot.add(object);
  rotPivot.add(scalePivot);
  outer.add(rotPivot);

  const box1 = computeExactWorldBox(scalePivot);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);

  let refDim = Math.max(size1.x, size1.y, size1.z);
  if (fitAxis === 'height') refDim = size1.y;
  if (fitAxis === 'length') refDim = Math.max(size1.x, size1.z);

  const factor = refDim > 0.0001 ? targetDim / refDim : 1;
  scalePivot.scale.multiplyScalar(factor);

  const box2 = computeExactWorldBox(scalePivot);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  scalePivot.position.set(-center2.x, -box2.min.y, -center2.z);

  if (fitAxis === 'length' && size1.x > size1.z * 1.15) {
    rotPivot.rotation.y += Math.PI / 2;
  }
  rotPivot.rotation.y += modelYaw;

  object.traverse((n) => {
    if (!n.isMesh) return;
    n.castShadow = true;
    n.receiveShadow = true;
    if (n.material) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach((m) => {
        if (m.isMeshStandardMaterial) {
          m.envMapIntensity = enhanceCarPaint ? 1.35 : 0.75;
        }
      });
    }
  });
  return outer;
}

/* ============================================================
   4. REALISTIC INDIAN AUDIO ENGINE (HORNS, ENGINES, RAIN, AMBIENCE)
   ============================================================ */
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.engineGain = null;
    this.engOsc1 = null;
    this.engOsc2 = null;
    this.engFilter = null;
    this.rainGain = null;
    this.ambGain = null;
    this.noiseBuf = null;
    this.lastFootstep = 0;
    this.lastBell = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();

    // Shared 2s white noise buffer for rain, city air, footsteps & bump thuds
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Multi-harmonic Vehicle Engine
    this.engOsc1 = this.ctx.createOscillator();
    this.engOsc2 = this.ctx.createOscillator();
    this.engFilter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();
    this.engOsc1.type = 'sawtooth';
    this.engOsc2.type = 'triangle';
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 260;
    this.engFilter.Q.value = 2.2;
    this.engineGain.gain.value = 0.0001;

    this.engOsc1.connect(this.engFilter);
    this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engOsc1.start();
    this.engOsc2.start();

    // Soft Mumbai distant city ambience
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = this.noiseBuf;
    ambSrc.loop = true;
    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 180;
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.018;
    ambSrc.connect(ambFilter);
    ambFilter.connect(this.ambGain);
    this.ambGain.connect(this.ctx.destination);
    ambSrc.start();

    // Monsoon Rain loop
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1600;
    rainFilter.Q.value = 0.5;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = WEATHER_PRESETS[weatherIdx].rain ? 0.055 : 0.0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ctx.destination);
    rainSrc.start();

    this.running = true;
  }

  setRainLevel(val) {
    if (!this.running) return;
    this.rainGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.25);
  }

  updateEngine(rpmNorm, mode, audioType, throttle) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    if (mode !== 'driving') {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }
    const base = audioType === '2stroke' ? 52 : audioType === 'diesel' ? 32 : 42;
    const span = audioType === '2stroke' ? 95 : audioType === 'diesel' ? 52 : 78;
    const chug = audioType === '2stroke' ? Math.sin(performance.now() * 0.055) * 4.5 : 0;
    const f = base + rpmNorm * span + chug;

    this.engOsc1.frequency.setTargetAtTime(f, now, 0.04);
    this.engOsc2.frequency.setTargetAtTime(f * (audioType === '2stroke' ? 1.5 : 0.5), now, 0.04);
    this.engFilter.frequency.setTargetAtTime(190 + rpmNorm * 440 + throttle * 160, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.028 + rpmNorm * 0.032 + throttle * 0.018, now, 0.06);
  }

  // Authentic Resonant Indian Vehicle Horns (SUV Dual-Tone, Auto Peep-Peep, Truck Air Horn)
  honk(type = 'suv') {
    this.init();
    const now = this.ctx.currentTime;

    const playBlast = (start, dur, freqs, formantHz, vol) => {
      const bus = this.ctx.createGain();
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = formantHz;
      bp.Q.value = 1.4;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = formantHz * 2.2;

      bus.gain.setValueAtTime(0.0001, start);
      bus.gain.linearRampToValueAtTime(vol, start + 0.025);
      bus.gain.setValueAtTime(vol * 0.92, start + dur - 0.045);
      bus.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
        osc.frequency.setValueAtTime(f * 0.98, start);
        osc.frequency.linearRampToValueAtTime(f, start + 0.03);
        osc.connect(bp);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      });

      bp.connect(lp);
      lp.connect(bus);
      bus.connect(this.ctx.destination);
    };

    if (type === '2stroke') {
      // Classic Mumbai Auto-Rickshaw crisp twin "peep-peep"
      playBlast(now, 0.14, [495, 990], 1150, 0.09);
      playBlast(now + 0.19, 0.16, [495, 990], 1150, 0.09);
    } else if (type === 'diesel') {
      // Iconic Tata Truck deep multi-tone pressure air horn
      playBlast(now, 0.52, [196, 247, 294], 540, 0.12);
    } else {
      // Scorpio-N / Indian Car authentic dual-tone Roots/Minda windtone klaxon (392Hz + 494Hz)
      playBlast(now, 0.36, [392, 494, 784], 980, 0.10);
    }
  }

  playThud(intensity = 0.6) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    g.gain.setValueAtTime(0.11 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(now); o.stop(now + 0.17);
  }

  playFootstep(sprinting) {
    if (!this.running) return;
    const now = performance.now();
    const interval = sprinting ? 290 : 460;
    if (now - this.lastFootstep < interval) return;
    this.lastFootstep = now;

    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = sprinting ? 550 : 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.035 : 0.022, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    src.connect(f); f.connect(g); g.connect(this.ctx.destination);
    src.start(t); src.stop(t + 0.07);
  }

  playTempleBell() {
    if (!this.running) return;
    const now = performance.now();
    if (now - this.lastBell < 8500) return;
    this.lastBell = now;
    const t = this.ctx.currentTime;
    [528, 1056, 1584].forEach((freq, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.032 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + 2.5);
    });
  }
}
const audio = new AudioEngine();

/* ============================================================
   5. PROCEDURAL PBR TEXTURES (ASPHALT, PAVERS, MUMBAI SHOPS)
   ============================================================ */
const MUMBAI_SHOPS = [
  { name: 'MUMBAI MEDICAL',       sub: '24 HRS CHEMIST & DRUGGIST', bg: '#065f46', accent: '#ffffff', badge: '+' },
  { name: 'SHARMA CHAI & SNACKS', sub: 'SPECIAL CUTTING CHAI • VADA PAV', bg: '#c2410c', accent: '#fef08a', badge: '☕' },
  { name: 'BHARAT KIRANA STORE',  sub: 'GROCERY • GRAINS • COLD DRINKS', bg: '#1d4ed8', accent: '#fde047', badge: '' },
  { name: 'GANESH SWEETS',        sub: 'PURE GHEE MITHAI & FARSAN', bg: '#b91c1c', accent: '#fde68a', badge: '' },
  { name: 'SHREE AUTO GARAGE',    sub: 'AUTO • BIKE • CAR REPAIR', bg: '#1e293b', accent: '#f97316', badge: '🔧' },
  { name: 'ROYAL BAKERY',         sub: 'FRESH PAV • KHARI • CAKES', bg: '#7c2d12', accent: '#fef3c7', badge: '' },
  { name: 'PRABHADEVI FLOWERS',   sub: 'MODAK • HAR • PUJA SAMAGRI', bg: '#d97706', accent: '#fffbeb', badge: '' },
  { name: 'BOMBAY XEROX & NET',   sub: 'PRINT • LAMINATION • RECHARGE', bg: '#0f766e', accent: '#fef08a', badge: '' }
];

function createAsphaltTextures() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#25282e';
  ctx.fillRect(0, 0, 512, 512);

  // Realistic coarse Indian bitumen grain & aggregate
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Subtle tar patches & fine cracks
  ctx.fillStyle = 'rgba(15, 17, 20, 0.35)';
  ctx.fillRect(40, 90, 120, 68);
  ctx.fillRect(280, 310, 145, 74);
  ctx.strokeStyle = 'rgba(10, 12, 15, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(60, 220); ctx.lineTo(130, 248); ctx.lineTo(190, 232);
  ctx.moveTo(310, 80); ctx.lineTo(360, 130); ctx.lineTo(420, 120);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(34, 34);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function createSidewalkPaverTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#737982';
  ctx.fillRect(0, 0, 256, 256);

  // Mumbai interlocking concrete paver tiles
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const shade = 108 + ((x * 7 + y * 13) % 24);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 4})`;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKerbTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 64, 32);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(64, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingFacadeTexture(wallHex, floors) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 512);

  // Authentic Mumbai monsoon water streaks & concrete weathering
  for (let i = 0; i < 42; i++) {
    const sx = Math.random() * 256;
    ctx.fillStyle = 'rgba(30, 26, 22, 0.08)';
    ctx.fillRect(sx, 0, 2 + Math.random() * 5, 110 + Math.random() * 220);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(25,22,18,0.26)');
  grad.addColorStop(0.16, 'rgba(0,0,0,0)');
  grad.addColorStop(0.84, 'rgba(0,0,0,0.08)');
  grad.addColorStop(1, 'rgba(18,18,18,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const groundH = 128;
  const upperH = 512 - groundH;
  const floorPx = upperH / Math.max(1, floors - 1);

  for (let f = 0; f < floors - 1; f++) {
    const yTop = f * floorPx;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, yTop + floorPx - 8, 256, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, yTop + floorPx - 11, 256, 3);

    for (let col = 0; col < 3; col++) {
      const wx = 20 + col * 80;
      const wy = yTop + floorPx * 0.2;
      const ww = 54;
      const wh = floorPx * 0.56;

      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 4, wy - 6, ww + 8, 6);
      ctx.fillStyle = (f + col) % 3 === 0 ? '#1e3a5f' : '#0f172a';
      ctx.fillRect(wx, wy, ww, wh);

      if ((f * 3 + col) % 4 === 0) {
        ctx.fillStyle = 'rgba(254, 215, 110, 0.36)';
        ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
      }

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      for (let gx = wx + 13; gx < wx + ww; gx += 13) {
        ctx.beginPath(); ctx.moveTo(gx, wy); ctx.lineTo(gx, wy + wh); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();

      if ((f + col) % 4 === 1) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(wx + ww + 3, wy + wh - 18, 16, 15);
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.arc(wx + ww + 11, wy + wh - 10, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Ground-floor corrugated shutters
  ctx.fillStyle = '#2c3440';
  ctx.fillRect(0, 512 - groundH, 256, groundH);
  for (let s = 0; s < 2; s++) {
    const sx = 16 + s * 120;
    const sy = 512 - groundH + 22;
    const sw = 104;
    const sh = groundH - 24;
    ctx.fillStyle = s === 0 ? '#64748b' : '#475569';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (let ry = sy + 6; ry < sy + sh; ry += 8) ctx.fillRect(sx, ry, sw, 2);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(sx, sy, sw, sh);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignboardTexture(shop) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = shop.bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = shop.accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = shop.accent;
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(shop.badge ? `${shop.badge} ${shop.name}` : shop.name, 256, 62);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(shop.sub, 256, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture(repeatX = 6) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(64, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDiversionSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 144);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ROAD DIVERSION', 128, 56);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('➜  SLOW', 128, 108);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('BMC WORK IN PROGRESS', 128, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBestBusSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BEST BUS STOP', 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ============================================================
   6. CITY LAYOUT, COLLISION SYSTEM & GROUND HEIGHT SOLVER
   ============================================================ */
const GRID_COUNT = 4;
const BLOCK_SIZE = 34;
const ROAD_WIDTH = 14;
const CELL_STEP = BLOCK_SIZE + ROAD_WIDTH; // 48m
const CITY_SPAN = GRID_COUNT * CELL_STEP;  // 192m
const HALF_CITY = CITY_SPAN / 2;           // 96m

const staticColliders = []; // { x, z, hw, hd, height, isBuilding }
const interactables = [];
const roadCoords = [];
const speedBreakers = [];
const blinkingBeacons = [];

function addStaticCollider(x, z, w, d, height = 4, isBuilding = false) {
  staticColliders.push({ x, z, hw: w / 2, hd: d / 2, height, isBuilding });
}

// Exact elevation: 0.34m Temple plaza, 0.26m Mumbai sidewalk, 0.0m asphalt road
function getGroundHeight(x, z) {
  if (x <= -HALF_CITY || x >= HALF_CITY || z <= -HALF_CITY || z >= HALF_CITY) return 0;
  const gx = Math.floor((x + HALF_CITY) / CELL_STEP);
  const gz = Math.floor((z + HALF_CITY) / CELL_STEP);
  if (gx < 0 || gx >= GRID_COUNT || gz < 0 || gz >= GRID_COUNT) return 0;
  const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
  const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;
  if (Math.abs(x - cx) <= BLOCK_SIZE / 2 && Math.abs(z - cz) <= BLOCK_SIZE / 2) {
    return (gx === 1 && gz === 1) ? 0.34 : 0.26;
  }
  return 0;
}

// Push a circle cleanly out of an axis-aligned box (smooth wall sliding, zero pass-through!)
function pushCircleOutOfBox(pos, radius, cx, cz, hw, hd) {
  const nearestX = Math.max(cx - hw, Math.min(pos.x, cx + hw));
  const nearestZ = Math.max(cz - hd, Math.min(pos.z, cz + hd));
  const dx = pos.x - nearestX;
  const dz = pos.z - nearestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return false;
  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push;
    pos.z += (dz / dist) * push;
  } else {
    // Inside box: eject along shallowest axis
    const ox = hw - Math.abs(pos.x - cx);
    const oz = hd - Math.abs(pos.z - cz);
    if (ox < oz) pos.x += (pos.x >= cx ? ox + radius : -(ox + radius));
    else pos.z += (pos.z >= cz ? oz + radius : -(oz + radius));
  }
  return true;
}

// Push a circle cleanly out of a rotated vehicle OBB (stops characters from passing through cars!)
function pushCircleOutOfVehicle(pos, radius, v) {
  const dx = pos.x - v.x;
  const dz = pos.z - v.z;
  const cos = Math.cos(-v.yaw);
  const sin = Math.sin(-v.yaw);
  // Transform into vehicle local space
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const hw = v.cfg.width * 0.52;
  const hd = v.cfg.length * 0.50;
  const nx = Math.max(-hw, Math.min(lx, hw));
  const nz = Math.max(-hd, Math.min(lz, hd));
  const rx = lx - nx;
  const rz = lz - nz;
  const distSq = rx * rx + rz * rz;
  if (distSq >= radius * radius) return false;

  let plx = lx, plz = lz;
  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    plx += (rx / dist) * push;
    plz += (rz / dist) * push;
  } else {
    plx += (lx >= 0 ? hw - lx + radius : -(hw + lx + radius));
  }

  // Transform back to world space
  const wCos = Math.cos(v.yaw);
  const wSin = Math.sin(v.yaw);
  pos.x = v.x + (plx * wCos - plz * wSin);
  pos.z = v.z + (plx * wSin + plz * wCos);
  return true;
}

function resolveCharacterCollisions(pos, radius, ignoreSelf = null) {
  for (let i = 0; i < staticColliders.length; i++) {
    const c = staticColliders[i];
    pushCircleOutOfBox(pos, radius, c.x, c.z, c.hw, c.hd);
  }
  for (let i = 0; i < vehicles.length; i++) {
    pushCircleOutOfVehicle(pos, radius, vehicles[i]);
  }
  // Soft separation from IPS officer & pedestrians
  if (ipsOfficerState && ignoreSelf !== ipsOfficerState) {
    const dx = pos.x - ipsOfficerState.x;
    const dz = pos.z - ipsOfficerState.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < radius + 0.42) {
      const p = radius + 0.42 - d;
      pos.x += (dx / d) * p;
      pos.z += (dz / d) * p;
    }
  }
  for (let i = 0; i < pedestrians.length; i++) {
    const ped = pedestrians[i];
    if (ped === ignoreSelf) continue;
    const dx = pos.x - ped.x;
    const dz = pos.z - ped.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < radius + 0.36) {
      const p = (radius + 0.36 - d) * 0.5;
      pos.x += (dx / d) * p;
      pos.z += (dz / d) * p;
    }
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -HALF_CITY - 5, HALF_CITY + 5);
  pos.z = THREE.MathUtils.clamp(pos.z, -HALF_CITY - 5, HALF_CITY + 5);
}

/* ============================================================
   7. BUILD MUMBAI CITY (TREES, BUILDINGS, LAMPS, DIVIDERS, DIVERSIONS)
   ============================================================ */
function buildMumbaiTree(x, y, z, isPalm = false) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  if (isPalm) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.24, 6.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.95 })
    );
    trunk.position.y = 3.1;
    trunk.rotation.z = 0.06;
    trunk.castShadow = true;
    g.add(trunk);

    const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f6b32, roughness: 0.8 });
    for (let i = 0; i < 7; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.8, 5), frondMat);
      const a = (i / 7) * Math.PI * 2;
      frond.position.set(Math.cos(a) * 1.15, 6.1, Math.sin(a) * 1.15);
      frond.rotation.z = -Math.PI / 2.4;
      frond.rotation.y = -a;
      frond.castShadow = true;
      g.add(frond);
    }
  } else {
    // Lush Mumbai Neem / Rain Tree
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.34, 3.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.95 })
    );
    trunk.position.y = 1.5;
    trunk.castShadow = true;
    g.add(trunk);

    const leafColors = [0x2d5a27, 0x386e2f, 0x244c20];
    const offsets = [[0, 3.9, 0, 1.85], [-1.0, 3.4, 0.6, 1.3], [1.0, 3.5, -0.5, 1.35], [0.2, 4.7, 0.4, 1.2]];
    offsets.forEach(([ox, oy, oz, r], idx) => {
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 1),
        new THREE.MeshStandardMaterial({ color: leafColors[idx % leafColors.length], roughness: 0.88 })
      );
      crown.position.set(ox, oy, oz);
      crown.castShadow = true;
      crown.receiveShadow = true;
      g.add(crown);
    });
  }

  scene.add(g);
  addStaticCollider(x, z, 0.75, 0.75, 4, false);
}

function buildIndianBuilding(x, z, w, h, d, wallHex, shopData, shopSide) {
  const floors = Math.max(2, Math.round(h / 3.4));
  const facadeTex = createBuildingFacadeTexture(wallHex, floors);
  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });

  const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  bldg.position.set(x, h / 2 + 0.26, z);
  bldg.castShadow = true;
  bldg.receiveShadow = true;
  scene.add(bldg);
  addStaticCollider(x, z, w, d, h + 1, true);

  // Rooftop parapet + blue/black Sintex tanks
  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.35, 0.58, d + 0.35),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.88 })
  );
  parapet.position.set(x, h + 0.52, z);
  scene.add(parapet);

  const tankBlue = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 1.55, 12),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })
  );
  tankBlue.position.set(x - w * 0.2, h + 1.32, z - d * 0.15);
  scene.add(tankBlue);

  const tankBlack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 1.25, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 })
  );
  tankBlack.position.set(x + w * 0.18, h + 1.18, z + d * 0.15);
  scene.add(tankBlack);

  if (shopData) {
    const signTex = createSignboardTexture(shopData);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex, roughness: 0.45, emissive: 0x222222, emissiveMap: signTex, emissiveIntensity: 0.45
    });
    const awningMat = new THREE.MeshStandardMaterial({ color: shopData.bg, roughness: 0.72 });
    const signW = Math.min(w, d) * 0.78;
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(signW, 1.15, 0.22), signMat);
    const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.4, 0.12, 1.35), awningMat);

    if (shopSide === 'E') {
      signMesh.rotation.y = Math.PI / 2;
      signMesh.position.set(x + w / 2 + 0.14, 3.6, z);
      awningMesh.rotation.set(0, Math.PI / 2, -0.2);
      awningMesh.position.set(x + w / 2 + 0.65, 2.85, z);
    } else if (shopSide === 'W') {
      signMesh.rotation.y = -Math.PI / 2;
      signMesh.position.set(x - w / 2 - 0.14, 3.6, z);
      awningMesh.rotation.set(0, -Math.PI / 2, -0.2);
      awningMesh.position.set(x - w / 2 - 0.65, 2.85, z);
    } else if (shopSide === 'N') {
      signMesh.rotation.y = Math.PI;
      signMesh.position.set(x, 3.6, z - d / 2 - 0.14);
      awningMesh.rotation.set(-0.2, Math.PI, 0);
      awningMesh.position.set(x, 2.85, z - d / 2 - 0.65);
    } else {
      signMesh.position.set(x, 3.6, z + d / 2 + 0.14);
      awningMesh.rotation.x = 0.2;
      awningMesh.position.set(x, 2.85, z + d / 2 + 0.65);
    }
    scene.add(signMesh, awningMesh);
  }
}

function buildStreetLamp(x, z, armDirX, poleMat) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.4, 8), poleMat);
  pole.position.set(x, 3.2, z);
  pole.castShadow = true;
  scene.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat);
  arm.position.set(x + armDirX * 0.72, 6.3, z);
  scene.add(arm);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7, emissive: 0xffb347, emissiveIntensity: 0.0, roughness: 0.2
  });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.22), bulbMat);
  bulb.position.set(x + armDirX * 1.35, 6.22, z);

  // Soft warm streetlamp light pool decal on road at night/monsoon
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 7.5),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex, color: 0xffb74d, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x + armDirX * 1.5, 0.03, z);
  pool.visible = false;
  scene.add(pool);

  bulb.userData.pool = pool;
  scene.add(bulb);
  streetLampBulbs.push(bulb);
}

function buildTempleGate(x, y, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const saffron = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.25 });

  [-3.2, 3.2].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), cream);
    pillar.position.set(px, 2.6, 0);
    pillar.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.2, 4), gold);
    cap.position.set(px, 5.8, 0);
    g.add(pillar, cap);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.3, 1.1), saffron);
  beam.position.set(0, 4.9, 0);
  beam.castShadow = true;
  const kalash = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 8), gold);
  kalash.position.set(0, 6.4, 0);
  g.add(beam, kalash);
  scene.add(g);
}

function buildBestBusStop(x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, 0.26, z);
  g.rotation.y = rotY;
  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 1.8), red);
  roof.position.set(0, 2.55, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.12), steel);
  back.position.set(0, 1.25, -0.78);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.55), steel);
  bench.position.set(0, 0.55, -0.35);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.55, 0.14),
    new THREE.MeshStandardMaterial({ map: createBestBusSignTexture() })
  );
  sign.position.set(0, 2.85, 0.85);
  [-1.9, 1.9].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 8), steel);
    post.position.set(px, 1.27, 0.65);
    g.add(post);
  });
  g.add(roof, back, bench, sign);
  scene.add(g);
  addStaticCollider(x, z, 2.1, 4.4, 2.8, false);
}

function buildRoadDiversion(x, z, rotY, hazardMat, signMat) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff });

  [-1.2, 1.2].forEach((bx, idx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 0.18), hazardMat);
    bar.position.set(bx, 0.72, idx * 0.45);
    bar.rotation.y = -0.22;
    bar.castShadow = true;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), legMat);
    legL.position.set(bx - 0.8, 0.55, idx * 0.45);
    const legR = legL.clone();
    legR.position.x = bx + 0.8;
    g.add(bar, legL, legR);
  });

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  beacon.position.set(-1.2, 1.28, 0);
  g.add(beacon);
  blinkingBeacons.push(beacon);

  [-2.3, 0, 2.3].forEach((cx, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 10), coneMat);
    cone.position.set(cx, 0.36, 1.2 + i * 0.3);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.14, 10), whiteMat);
    band.position.set(cx, 0.42, 1.2 + i * 0.3);
    g.add(cone, band);
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), legMat);
  pole.position.set(0, 1.1, -0.55);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.05, 0.08), signMat);
  board.position.set(0, 1.85, -0.5);
  g.add(pole, board);

  scene.add(g);
  const isRotated = Math.abs(Math.sin(rotY)) > 0.7;
  addStaticCollider(x, z, isRotated ? 2.2 : 4.4, isRotated ? 4.4 : 2.2, 1.8, false);
}

function addOverheadWire(p1, p2, mat) {
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mid.y -= 1.1;
  const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)), mat));
}

function buildCityBase() {
  const asphaltTex = createAsphaltTextures();
  roadMaterialRef = new THREE.MeshStandardMaterial({
    map: asphaltTex, bumpMap: asphaltTex, bumpScale: 0.035, roughness: 0.82, metalness: 0.04
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CITY_SPAN + 160, CITY_SPAN + 160), roadMaterialRef);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const hazardMatDivider = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(10), roughness: 0.75 });
  const hazardMatShort = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(4), roughness: 0.7 });
  const diversionSignMat = new THREE.MeshStandardMaterial({ map: createDiversionSignTexture(), roughness: 0.45 });
  const zebraMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.9 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
  const paverTex = createSidewalkPaverTexture();
  const kerbTex = createKerbTexture();
  const sidewalkTopMat = new THREE.MeshStandardMaterial({ map: paverTex, roughness: 0.88 });
  const sidewalkKerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.82 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.6 });

  for (let i = 0; i <= GRID_COUNT; i++) roadCoords.push(-HALF_CITY + i * CELL_STEP);

  // Solid yellow-black road dividers (with real colliders!) + speed breakers + zebra crossings
  for (let r = 0; r < roadCoords.length; r++) {
    const rc = roadCoords[r];
    for (let seg = 0; seg < GRID_COUNT; seg++) {
      const segCenter = -HALF_CITY + seg * CELL_STEP + CELL_STEP / 2;

      const divH = new THREE.Mesh(new THREE.BoxGeometry(27, 0.48, 0.48), hazardMatDivider);
      divH.position.set(segCenter, 0.24, rc);
      divH.castShadow = true; divH.receiveShadow = true;
      scene.add(divH);
      addStaticCollider(segCenter, rc, 27, 0.54, 0.6, false);

      const divV = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 27), hazardMatDivider);
      divV.position.set(rc, 0.24, segCenter);
      divV.castShadow = true; divV.receiveShadow = true;
      scene.add(divV);
      addStaticCollider(rc, segCenter, 0.54, 27, 0.6, false);

      if (r >= 1 && r <= 3 && (seg + r) % 2 === 0) {
        const sbV = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.14, 0.95), hazardMatShort);
        sbV.position.set(rc, 0.07, segCenter);
        scene.add(sbV);
        speedBreakers.push({ x: rc, z: segCenter, hw: 6.5, hd: 0.85 });
      }
      if (r >= 1 && r <= 3 && (seg + r) % 2 === 1) {
        const sbH = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 12.8), hazardMatShort);
        sbH.position.set(segCenter, 0.07, rc);
        scene.add(sbH);
        speedBreakers.push({ x: segCenter, z: rc, hw: 0.85, hd: 6.5 });
      }

      if (r >= 1 && r <= 3) {
        for (let zOff = -4.5; zOff <= 4.5; zOff += 1.8) {
          const zBar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.2), zebraMat);
          zBar.rotation.x = -Math.PI / 2;
          zBar.position.set(rc + zOff, 0.015, segCenter - 15.5);
          zBar.receiveShadow = true;
          scene.add(zBar);
        }
      }
    }
  }

  // Authentic Mumbai BMC Road Diversions on side stretches
  buildRoadDiversion(3.6, -26, 0, hazardMatShort, diversionSignMat);
  buildRoadDiversion(-24, 3.6, Math.PI / 2, hazardMatShort, diversionSignMat);
  buildRoadDiversion(51.6, 24, Math.PI, hazardMatShort, diversionSignMat);

  const plasterColors = ['#f5d0a9', '#e8b490', '#f3e5ab', '#d8b4a0', '#c7d9e5', '#f2c6b6', '#e2d4ba', '#d7e3cc'];
  let blockIdx = 0;
  let shopIdx = 0;

  for (let gx = 0; gx < GRID_COUNT; gx++) {
    for (let gz = 0; gz < GRID_COUNT; gz++) {
      const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
      const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;

      // Sidewalk with interlocking paver top & painted black/white Mumbai curbs
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_SIZE, 0.26, BLOCK_SIZE),
        [sidewalkKerbMat, sidewalkKerbMat, sidewalkTopMat, sidewalkTopMat, sidewalkKerbMat, sidewalkKerbMat]
      );
      slab.position.set(cx, 0.13, cz);
      slab.receiveShadow = true;
      scene.add(slab);

      if (gx === 1 && gz === 1) {
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(BLOCK_SIZE - 1, 0.34, BLOCK_SIZE - 1),
          new THREE.MeshStandardMaterial({ color: 0xf7ebc8, roughness: 0.72 })
        );
        plaza.position.set(cx, 0.17, cz);
        plaza.receiveShadow = true;
        scene.add(plaza);

        spawnLandmark(ASSETS.landmarks.temple, cx - 1, 0.34, cz, 0, 'temple');
        addStaticCollider(cx - 1, cz, 14, 14, 14, true);
        buildTempleGate(cx + 15.2, 0.34, cz, Math.PI / 2);
        buildMumbaiTree(cx + 12.5, 0.34, cz - 12.5, true);
        buildMumbaiTree(cx + 12.5, 0.34, cz + 12.5, true);
      } else {
        const h1 = 10 + ((blockIdx * 5) % 12);
        const shop1 = MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length];
        buildIndianBuilding(cx - 6, cz - 6, 14, h1, 14, plasterColors[blockIdx % plasterColors.length], shop1, 'W');

        if (gx === 2 && gz === 1) {
          buildIndianBuilding(cx + 7, cz - 7, 12, 11, 12, '#f3e5ab', MUMBAI_SHOPS[0], 'W'); // Mumbai Medical
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 8, 0.26, cz + 9, -Math.PI / 2, 'shop');
          addStaticCollider(cx - 8, cz + 9, 3.2, 3.2, 3.1, false);
          spawnFoodStall(cx - 12.5, 0.26, cz + 1, 'Eat Vada Pav & Chaat (+35 HP, ₹60)');
          buildBestBusStop(cx + 14.5, cz + 8, Math.PI / 2);
          buildMumbaiTree(cx + 13, 0.26, cz - 14, false);
        } else if (gx === 1 && gz === 2) {
          buildIndianBuilding(cx + 7, cz + 7, 12, 13, 12, '#f5d0a9', MUMBAI_SHOPS[1], 'E'); // Sharma Chai & Snacks
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 7, 0.26, cz + 9, Math.PI, 'shop');
          addStaticCollider(cx - 7, cz + 9, 3.2, 3.2, 3.1, false);
          buildMumbaiTree(cx + 13, 0.26, cz - 12, false);
        } else if (gx === 2 && gz === 2) {
          buildIndianBuilding(cx + 7, cz + 7, 13, 12, 12, '#e8b490', MUMBAI_SHOPS[5], 'W'); // Royal Bakery
          spawnFoodStall(cx - 12.2, 0.26, cz + 10, 'Eat Mumbai Street Food (+35 HP, ₹60)');
          buildBestBusStop(cx - 14.6, cz - 3, -Math.PI / 2);
          buildMumbaiTree(cx - 13.5, 0.26, cz - 13.5, false);
        } else {
          const h2 = 7 + ((blockIdx * 3) % 9);
          const shop2 = MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length];
          buildIndianBuilding(cx + 7, cz + 7, 13, h2, 12, plasterColors[(blockIdx + 3) % plasterColors.length], shop2, 'E');
          if (blockIdx % 2 === 0) buildMumbaiTree(cx - 13.5, 0.26, cz + 13.5, blockIdx % 4 === 0);
        }
      }

      // Street lamps + overhead tangled Mumbai electric wires
      const pA = new THREE.Vector3(cx + BLOCK_SIZE / 2 - 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      const pB = new THREE.Vector3(cx - BLOCK_SIZE / 2 + 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      buildStreetLamp(pA.x, pA.z, 1, poleMat);
      buildStreetLamp(pB.x, pB.z, -1, poleMat);
      addOverheadWire(pA, pB, wireMat);
      addOverheadWire(
        new THREE.Vector3(pA.x, pA.y - 0.35, pA.z),
        new THREE.Vector3(pB.x, pB.y - 0.35, pB.z),
        wireMat
      );

      blockIdx++;
    }
  }

  initIPSOfficer(-9.2, -15, Math.PI / 3);
}

function createFallbackLandmark(type, size) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(type === 'temple' ? 12 : size * 0.9, type === 'temple' ? 8 : size, type === 'temple' ? 12 : size * 0.8),
    new THREE.MeshStandardMaterial({ color: type === 'temple' ? 0xfde68a : 0x0ea5e9 })
  );
  box.position.y = type === 'temple' ? 4 : size / 2;
  g.add(box);
  return g;
}

function spawnLandmark(cfg, x, y, z, rotY, type) {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.rotation.y = rotY;
  const fallback = createFallbackLandmark(type, cfg.size);
  holder.add(fallback);
  scene.add(holder);

  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    holder.remove(fallback);
    holder.add(normalizeModel(gltf.scene.clone(true), cfg.size, cfg.axis || 'max'));
  });
}

function spawnFoodStall(x, y, z, label) {
  spawnLandmark(ASSETS.landmarks.thela, x, y, z, Math.PI / 2, 'shop');
  addStaticCollider(x, z, 2.4, 1.5, 2.2, false);
  interactables.push({
    type: 'food',
    label,
    pos: new THREE.Vector3(x + 1.8, y, z),
    action: () => {
      if (playerState.cash >= 60) {
        playerState.cash -= 60;
        playerState.hp = Math.min(100, playerState.hp + 35);
        updateHUDStats();
        showToast('Fresh Mumbai Chaat enjoyed! +35 HP');
      } else {
        showToast('Not enough ₹!');
      }
    }
  });
}

/* ============================================================
   8. 3D IN-HAND IPHONE PROP
   ============================================================ */
const phone3D = new THREE.Group();
phone3D.position.set(-0.32, -0.22, -0.75);
phone3D.rotation.set(0.15, 0.35, 0);
phone3D.visible = false;
camera.add(phone3D);

loadGLBQueued(ASSETS.landmarks.iphone).then((gltf) => {
  if (!gltf) return;
  phone3D.add(normalizeModel(gltf.scene.clone(true), ASSETS.landmarks.iphone.size, 'max'));
});

/* ============================================================
   9. HUMAN BONE RIGGING + NATURAL PROCEDURAL GAIT & HABITS
   ============================================================ */
function extractHumanBones(root) {
  const bones = {};
  const baseRot = new Map();
  root.traverse((n) => {
    if (!n.isBone) return;
    const nm = n.name.toLowerCase();
    const isL = /left|_l\b|\.l\b|mixamorigleft/.test(nm);
    const isR = /right|_r\b|\.r\b|mixamorigright/.test(nm);
    if (!bones.lThigh && isL && /(upleg|thigh)/.test(nm)) bones.lThigh = n;
    if (!bones.rThigh && isR && /(upleg|thigh)/.test(nm)) bones.rThigh = n;
    if (!bones.lCalf && isL && /(calf|shin|\bleg\b)/.test(nm) && !/upleg/.test(nm)) bones.lCalf = n;
    if (!bones.rCalf && isR && /(calf|shin|\bleg\b)/.test(nm) && !/upleg/.test(nm)) bones.rCalf = n;
    if (!bones.lArm && isL && /(upperarm|\barm\b)/.test(nm) && !/forearm/.test(nm)) bones.lArm = n;
    if (!bones.rArm && isR && /(upperarm|\barm\b)/.test(nm) && !/forearm/.test(nm)) bones.rArm = n;
    if (!bones.lFore && isL && /forearm/.test(nm)) bones.lFore = n;
    if (!bones.rFore && isR && /forearm/.test(nm)) bones.rFore = n;
    if (!bones.spine && /spine1|spine2|spine/.test(nm)) bones.spine = n;
    if (!bones.head && /head|neck/.test(nm)) bones.head = n;
  });
  Object.values(bones).forEach((b) => { if (b) baseRot.set(b, b.rotation.clone()); });
  return { bones, baseRot };
}

function animateHumanRig(rig, dt, elapsed, speed, phase, headLookYaw = 0, sprinting = false) {
  if (!rig || !rig.bones) return 0;
  const b = rig.bones;
  const base = rig.baseRot;
  const isMoving = speed > 0.12;

  if (isMoving) {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const amp = sprinting ? 0.68 : 0.44;

    if (b.lThigh && b.rThigh) {
      b.lThigh.rotation.x = base.get(b.lThigh).x + s * amp;
      b.rThigh.rotation.x = base.get(b.rThigh).x - s * amp;
    }
    if (b.lCalf && b.rCalf) {
      b.lCalf.rotation.x = base.get(b.lCalf).x + Math.max(0, -c) * amp * 1.15;
      b.rCalf.rotation.x = base.get(b.rCalf).x + Math.max(0, c) * amp * 1.15;
    }
    if (b.lArm && b.rArm) {
      b.lArm.rotation.x = base.get(b.lArm).x - s * amp * 0.72;
      b.rArm.rotation.x = base.get(b.rArm).x + s * amp * 0.72;
    }
    if (b.lFore && b.rFore) {
      b.lFore.rotation.x = base.get(b.lFore).x - (sprinting ? 0.7 : 0.25);
      b.rFore.rotation.x = base.get(b.rFore).x - (sprinting ? 0.7 : 0.25);
    }
    if (b.spine) {
      b.spine.rotation.y = base.get(b.spine).y + s * 0.08;
      b.spine.rotation.x = base.get(b.spine).x + (sprinting ? 0.12 : 0.04);
    }
    if (b.head) {
      b.head.rotation.y = THREE.MathUtils.lerp(b.head.rotation.y, base.get(b.head).y + headLookYaw, Math.min(1, dt * 5));
    }
    return Math.abs(Math.sin(phase)) * (sprinting ? 0.065 : 0.032);
  } else {
    // Natural human idle breathing + subtle weight-shift & head curiosity
    const breath = Math.sin(elapsed * 2.1 + phase) * 0.025;
    Object.entries(b).forEach(([k, bone]) => {
      if (!bone) return;
      const br = base.get(bone);
      if (k === 'spine') {
        bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, br.x + breath, Math.min(1, dt * 6));
        bone.rotation.y = THREE.MathUtils.lerp(bone.rotation.y, br.y, Math.min(1, dt * 6));
      } else if (k === 'head') {
        bone.rotation.y = THREE.MathUtils.lerp(bone.rotation.y, br.y + headLookYaw, Math.min(1, dt * 4));
      } else {
        bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, br.x, Math.min(1, dt * 8));
      }
    });
    return 0;
  }
}

function stripRootXZMotion(clip) {
  const cleaned = clip.clone();
  cleaned.tracks = cleaned.tracks.map((track) => {
    if (/\.position$/i.test(track.name) && /(hips|pelvis|root)/i.test(track.name)) {
      const t = track.clone();
      const vals = t.values;
      const x0 = vals[0], z0 = vals[2];
      for (let i = 0; i < vals.length; i += 3) { vals[i] = x0; vals[i + 2] = z0; }
      return t;
    }
    return track;
  });
  return cleaned;
}

function createFallbackHuman(shirtColor = 0x3b82f6) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.72, 6, 12), new THREE.MeshStandardMaterial({ color: shirtColor }));
  body.position.y = 0.92;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), new THREE.MeshStandardMaterial({ color: 0xc68642 }));
  head.position.y = 1.54;
  g.add(body, head);
  return g;
}

/* ============================================================
   10. PLAYER CHARACTER (indian_man.glb — Grounded & Smooth)
   ============================================================ */
const playerState = {
  group: new THREE.Group(),
  mixer: null,
  actions: {},
  hasRealWalk: false,
  hasRealRun: false,
  currentAnim: null,
  rig: null,
  walkPhase: 0,
  pos: new THREE.Vector3(8.5, 0.26, 12),
  velX: 0,
  velZ: 0,
  yaw: 0,
  mode: 'foot',
  vehicle: null,
  cash: 2500,
  hp: 100
};

function initPlayer() {
  const fallback = createFallbackHuman(0xb91c1c);
  playerState.group.add(fallback);
  playerState.group.add(createContactShadow(0.92, 0.92, 0.58));
  playerState.group.position.copy(playerState.pos);
  scene.add(playerState.group);

  loadGLBQueued(ASSETS.player).then((gltf) => {
    if (!gltf) return;
    playerState.group.remove(fallback);

    const clips = gltf.animations || [];
    if (clips.length > 0) {
      playerState.mixer = new THREE.AnimationMixer(gltf.scene);
      clips.forEach((c, i) => logAsset(`🎞️ [${i}] "${c.name}" (${c.duration.toFixed(1)}s)`));

      const idleClip = clips.find((c) => /idle|stand|breath|wait/i.test(c.name)) || clips[0];
      const walkClip = clips.find((c) => c.duration > 0.35 && /walk|strut|march/i.test(c.name) && !/run|idle|turn|back/i.test(c.name))
                    || clips.find((c) => c.duration > 0.35 && /walk/i.test(c.name));
      const runClip  = clips.find((c) => c.duration > 0.35 && /run|sprint|jog|dash/i.test(c.name));

      const makeAction = (clip) => {
        const a = playerState.mixer.clipAction(stripRootXZMotion(clip));
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = false;
        return a;
      };

      playerState.actions.idle = makeAction(idleClip);
      if (walkClip) { playerState.actions.walk = makeAction(walkClip); playerState.hasRealWalk = true; }
      if (runClip) { playerState.actions.run = makeAction(runClip); playerState.hasRealRun = true; }
      else if (walkClip) { playerState.actions.run = playerState.actions.walk; }

      playPlayerAnim('idle');
      playerState.mixer.update(0.01);
    }

    playerState.group.add(normalizeModel(gltf.scene, 1.76, 'height', 0));
    playerState.rig = extractHumanBones(gltf.scene);
  });
}

function playPlayerAnim(name) {
  if (!playerState.mixer) return;
  const next = playerState.actions[name];
  if (!next) return;
  const prev = playerState.currentAnim ? playerState.actions[playerState.currentAnim] : null;
  if (prev === next) {
    next.setEffectiveTimeScale(name === 'run' && !playerState.hasRealRun ? 1.45 : 1.0);
    if (!next.isRunning()) next.play();
    playerState.currentAnim = name;
    return;
  }
  next.stopFading();
  next.enabled = true;
  next.setEffectiveTimeScale(name === 'run' && !playerState.hasRealRun ? 1.45 : 1.0);
  next.setEffectiveWeight(1);
  next.reset().play();
  if (prev) prev.crossFadeTo(next, 0.2, false);
  playerState.currentAnim = name;
}

/* ============================================================
   11. REALISTIC VEHICLES (BICYCLE MODEL, BODY ROLL, LIGHTS)
   ============================================================ */
const vehicles = [];

function createFallbackVehicle(cfg) {
  const g = new THREE.Group();
  const h = cfg.audio === '2stroke' ? 1.55 : cfg.audio === 'diesel' ? 2.5 : 1.5;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width, h * 0.55, cfg.length),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.35, metalness: 0.4 })
  );
  body.position.y = 0.45 + h * 0.27;
  body.castShadow = true;
  g.add(body);
  return g;
}

function detectSafeWheels(vehicleGroup, vehicleLength) {
  vehicleGroup.updateMatrixWorld(true);
  const wheelNameRe = /(^|[^a-z])(wheel|tyre|tire)([^a-z]|$)/i;
  const excludeRe = /(steer|arch|well|body|chassis|door|hood|bonnet|boot|trunk|roof|trim|primary|mirror|glass|window|seat|interior|bumper|fender|spare|light|lamp|grille|axle|brake|caliper|disc|hub|mud)/i;

  const found = [];
  const front = [];
  const nodePos = new THREE.Vector3();
  const boxCenter = new THREE.Vector3();
  const boxSize = new THREE.Vector3();
  const groupOrigin = new THREE.Vector3();
  vehicleGroup.getWorldPosition(groupOrigin);

  vehicleGroup.traverse((node) => {
    if (!node.name || !wheelNameRe.test(node.name) || excludeRe.test(node.name)) return;
    let p = node.parent;
    while (p) { if (found.includes(p)) return; p = p.parent; }
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return;
    box.getSize(boxSize);
    box.getCenter(boxCenter);
    node.getWorldPosition(nodePos);

    const maxDim = Math.max(boxSize.x, boxSize.y, boxSize.z);
    const localCenterY = boxCenter.y - groupOrigin.y;
    const pivotOffset = nodePos.distanceTo(boxCenter);

    if (maxDim > 0.22 && maxDim < vehicleLength * 0.34 && localCenterY < 0.95 && pivotOffset < 0.18) {
      found.push(node);
      if (/(front|_fr|_fl|\bfr\b|\bfl\b)/i.test(node.name)) front.push(node);
    }
  });
  return { wheels: found, frontWheels: front };
}

function attachVehicleLights(chassisPivot, cfg) {
  const headlights = [];
  const brakelights = [];
  const xOff = cfg.width * 0.34;
  const zFront = cfg.length * 0.49;
  const zBack = -cfg.length * 0.49;
  const yLight = cfg.audio === 'diesel' ? 0.95 : 0.72;

  // Front headlight cones (visible in Night/Golden/Monsoon)
  const beamMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex, color: 0xfff5cc, transparent: true, opacity: 0.36,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(cfg.width * 2.2, 11), beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.04, zFront + 5.6);
  beam.visible = false;
  chassisPivot.add(beam);
  headlights.push(beam);

  // Rear red brake light glow orbs
  const brkMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e, transparent: true, opacity: 0.9 });
  [-xOff, xOff].forEach((bx) => {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), brkMat);
    orb.position.set(bx, yLight, zBack - 0.05);
    orb.visible = false;
    chassisPivot.add(orb);
    brakelights.push(orb);
  });

  const entry = { headlights, brakelights };
  vehicleLightGroups.push(entry);
  return entry;
}

function spawnVehicle(key, x, z, yaw = 0, isAI = false) {
  const cfg = ASSETS.vehicles[key] || ASSETS.vehicles.auto;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;

  // Separate chassis pivot for smooth suspension roll, pitch & vertical bounce
  const chassis = new THREE.Group();
  chassis.rotation.order = 'YXZ';
  group.add(chassis);
  group.add(createContactShadow(cfg.width * 1.25, cfg.length * 1.15, 0.74));

  const fallback = createFallbackVehicle(cfg);
  chassis.add(fallback);
  const lights = attachVehicleLights(chassis, cfg);
  scene.add(group);

  const v = {
    key, cfg, group, chassis, lights,
    x, z, yaw, isAI,
    velX: 0, velZ: 0,
    forwardSpeed: 0,
    steerAngle: 0,
    roll: 0, pitch: 0, pitchVel: 0,
    bounceY: 0, bounceVel: 0,
    lastBumpTime: 0,
    aiTargetSpeed: key === 'truck' ? 8.5 : 11.2,
    wheels: [], frontWheels: []
  };
  vehicles.push(v);

  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    chassis.remove(fallback);
    const cloned = gltf.scene.clone(true);
    const norm = normalizeModel(cloned, cfg.length, 'length', cfg.modelYaw || 0, true);
    chassis.add(norm);
    const detected = detectSafeWheels(norm, cfg.length);
    v.wheels = detected.wheels;
    v.frontWheels = detected.frontWheels;
  });

  return v;
}

function spawnStarterFleet() {
  spawnVehicle('auto',     3.6, 12, 0,       false);
  spawnVehicle('scorpio',  3.6, 22, 0,       false);
  spawnVehicle('truck',   -3.6, 22, Math.PI, false);

  const aiSpecs = [
    { type: 'auto',    x: -44.4, z: -20,   yaw: 0 },
    { type: 'scorpio', x:  44.4, z:  10,   yaw: Math.PI },
    { type: 'auto',    x: -10,   z: -44.4, yaw: Math.PI / 2 },
    { type: 'truck',   x:  15,   z:  51.6, yaw: Math.PI / 2 },
    { type: 'scorpio', x: -51.6, z:  30,   yaw: Math.PI },
    { type: 'auto',    x:  51.6, z: -30,   yaw: 0 }
  ];
  aiSpecs.forEach((s) => spawnVehicle(s.type, s.x, s.z, s.yaw, true));
}

// Vehicle-to-Static & Vehicle-to-Vehicle solid collision resolver
function resolveVehicleCollisions(v) {
  const rad = v.cfg.width * 0.56;
  const pos = { x: v.x, z: v.z };
  let hit = false;

  // Check front & rear bumper circles along vehicle axis for accurate elongated collision!
  const offset = v.cfg.length * 0.28;
  const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  const probes = [
    { x: v.x + sin * offset, z: v.z + cos * offset },
    { x: v.x - sin * offset, z: v.z - cos * offset }
  ];

  for (let p = 0; p < probes.length; p++) {
    const pr = probes[p];
    const ox = pr.x, oz = pr.z;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (pushCircleOutOfBox(pr, rad, c.x, c.z, c.hw, c.hd)) hit = true;
    }
    pos.x += (pr.x - ox);
    pos.z += (pr.z - oz);
  }

  // Vehicle-to-Vehicle separation
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i];
    if (o === v) continue;
    const dx = pos.x - o.x;
    const dz = pos.z - o.z;
    const minDist = (v.cfg.width + o.cfg.width) * 0.58;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < minDist) {
      const push = minDist - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
      hit = true;
    }
  }

  if (hit) {
    const corrX = pos.x - v.x;
    const corrZ = pos.z - v.z;
    v.x = pos.x;
    v.z = pos.z;
    const len = Math.hypot(corrX, corrZ);
    if (len > 0.001) {
      const nx = corrX / len, nz = corrZ / len;
      const vn = v.velX * nx + v.velZ * nz;
      if (vn < 0) {
        if (Math.abs(vn) > 3.5 && v === playerState.vehicle) {
          audio.playThud(Math.min(1, Math.abs(vn) / 14));
          cameraShake = Math.min(0.45, Math.abs(vn) * 0.025);
        }
        // Slide smoothly along wall instead of dead-stopping
        v.velX -= 1.25 * vn * nx;
        v.velZ -= 1.25 * vn * nz;
      }
    }
  }

  v.x = THREE.MathUtils.clamp(v.x, -HALF_CITY - 4, HALF_CITY + 4);
  v.z = THREE.MathUtils.clamp(v.z, -HALF_CITY - 4, HALF_CITY + 4);
}

/* ============================================================
   12. HUMAN-LIKE AI PEDESTRIANS & ALERT IPS OFFICER
   ============================================================ */
const pedestrians = [];
const npcMixers = [];
let ipsOfficerState = null;

function initIPSOfficer(x, z, baseYaw) {
  const holder = new THREE.Group();
  const y = getGroundHeight(x, z);
  holder.position.set(x, y, z);
  holder.rotation.y = baseYaw;
  holder.add(createContactShadow(0.95, 0.95, 0.6));

  const fb = createFallbackHuman(0x92400e);
  holder.add(fb);
  scene.add(holder);

  ipsOfficerState = { x, z, y, baseYaw, group: holder, rig: null, alertTimer: 0 };

  loadGLBQueued(ASSETS.ipsOfficer.file).then((gltf) => {
    if (!gltf) return;
    holder.remove(fb);
    const clone = gltf.scene.clone(true);
    holder.add(normalizeModel(clone, ASSETS.ipsOfficer.height, 'height'));
    ipsOfficerState.rig = extractHumanBones(clone);
  });
}

function spawnPedestrians() {
  const colors = [0xec4899, 0x10b981, 0x6366f1];
  const sidewalkSpots = [
    { x: 8.6,   z: -6,  axis: 'z', min: -38, max: -8 },
    { x: 8.6,   z: 18,  axis: 'z', min: 10,  max: 38 },
    { x: -8.6,  z: 22,  axis: 'z', min: 10,  max: 38 },
    { x: 39.2,  z: -20, axis: 'z', min: -38, max: -10 },
    { x: -39.2, z: 18,  axis: 'z', min: 10,  max: 38 },
    { x: 18,    z: 8.6, axis: 'x', min: 10,  max: 38 }
  ];

  sidewalkSpots.forEach((spot, i) => {
    const cfg = ASSETS.npcs[i % ASSETS.npcs.length];
    const group = new THREE.Group();
    const y = getGroundHeight(spot.x, spot.z);
    group.position.set(spot.x, y, spot.z);
    group.add(createContactShadow(0.85, 0.85, 0.52));

    const fb = createFallbackHuman(colors[i % colors.length]);
    group.add(fb);
    scene.add(group);

    const ped = {
      group,
      x: spot.x, y, z: spot.z,
      axis: spot.axis,
      min: spot.min, max: spot.max,
      dir: i % 2 === 0 ? 1 : -1,
      yaw: spot.axis === 'z' ? (i % 2 === 0 ? 0 : Math.PI) : Math.PI / 2,
      baseSpeed: 1.32 + (i % 3) * 0.16,
      curSpeed: 0,
      phase: i * 1.9,
      pauseTimer: 0,
      nextPause: 4 + (i * 2.3) % 7,
      lookYaw: 0,
      hasRealAnim: false,
      rig: null
    };
    pedestrians.push(ped);

    loadGLBQueued(cfg.file).then((gltf) => {
      if (!gltf) return;
      group.remove(fb);
      const clone = SkeletonUtils.clone(gltf.scene);

      // Only trust embedded clip if it is a genuine looping walk (>0.35s)
      const walkClip = (gltf.animations || []).find((c) => c.duration > 0.35 && /walk|strut/i.test(c.name));
      if (walkClip) {
        const mixer = new THREE.AnimationMixer(clone);
        const action = mixer.clipAction(stripRootXZMotion(walkClip));
        action.play();
        mixer.update(0.01);
        npcMixers.push({ mixer, ped, action });
        ped.hasRealAnim = true;
      }

      group.add(normalizeModel(clone, cfg.height, 'height'));
      ped.rig = extractHumanBones(clone);
    });
  });
}

/* ============================================================
   13. FULL 360° HORIZONTAL + VERTICAL TOUCH-DRAG CAMERA & INPUTS
   ============================================================ */
const input = { forward: 0, right: 0, sprint: false, gas: false, brake: false, left: false, rightBtn: false };
const keys = {};

let camYaw = 0;
let camPitch = 0.24; // Vertical orbit angle (0.06 street level -> 1.18 overhead)
let dragPointerId = null;
let lastDragX = 0;
let lastDragY = 0;
let manualCamTimer = 0;
let cameraShake = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  audio.init();
  dragPointerId = e.pointerId;
  lastDragX = e.clientX;
  lastDragY = e.clientY;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragPointerId) return;
  const dx = e.clientX - lastDragX;
  const dy = e.clientY - lastDragY;
  lastDragX = e.clientX;
  lastDragY = e.clientY;
  camYaw -= dx * 0.0068;
  camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.06, 1.18);
  manualCamTimer = 2.8; // Hold user's chosen angle briefly before gentle auto-align while driving
});
const endDrag = (e) => { if (e.pointerId === dragPointerId) dragPointerId = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  audio.init();
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'f' || k === 'e') handlePrimaryAction();
  if (k === 'h') triggerHorn();
  if (k === 'p') togglePhone();
  if (k === 'c') cycleCamera();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

const joyBase = document.getElementById('joystick-base');
const joyKnob = document.getElementById('joystick-knob');
let joyTouchId = null;

function updateJoystick(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = 40;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  input.right = dx / maxR;
  input.forward = -dy / maxR;
}

joyBase.addEventListener('pointerdown', (e) => {
  e.stopPropagation(); audio.init();
  joyTouchId = e.pointerId;
  joyBase.setPointerCapture(e.pointerId);
  updateJoystick(e.clientX, e.clientY);
});
joyBase.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyTouchId) updateJoystick(e.clientX, e.clientY);
});
const resetJoy = (e) => {
  if (e.pointerId !== joyTouchId) return;
  joyTouchId = null;
  joyKnob.style.transform = 'translate(0px, 0px)';
  input.forward = 0; input.right = 0;
};
joyBase.addEventListener('pointerup', resetJoy);
joyBase.addEventListener('pointercancel', resetJoy);

function bindHoldButton(id, prop) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); e.stopPropagation(); audio.init(); input[prop] = true; el.classList.add('active'); };
  const off = (e) => { e.preventDefault(); input[prop] = false; el.classList.remove('active'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindHoldButton('btn-gas', 'gas');
bindHoldButton('btn-brake', 'brake');
bindHoldButton('btn-left', 'left');
bindHoldButton('btn-right', 'rightBtn');
bindHoldButton('btn-sprint', 'sprint');

document.getElementById('btn-enter').addEventListener('click', () => { audio.init(); handlePrimaryAction(); });
document.getElementById('btn-horn').addEventListener('click', triggerHorn);
document.getElementById('btn-phone').addEventListener('click', togglePhone);
document.getElementById('btn-cam').addEventListener('click', cycleCamera);
document.getElementById('btn-time').addEventListener('click', () => { timeIdx = (timeIdx + 1) % TIME_PRESETS.length; applyEnvironment(); });
document.getElementById('btn-weather').addEventListener('click', () => { weatherIdx = (weatherIdx + 1) % WEATHER_PRESETS.length; applyEnvironment(); });

document.querySelectorAll('.phone-app[data-spawn]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.spawn;
    const refX = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
    const refZ = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;
    const v = spawnVehicle(type, refX + 4.5, refZ + 4.5, playerState.yaw, false);
    showToast(`${v.cfg.name} delivered nearby!`);
    togglePhone(false);
  });
});

document.getElementById('btn-tp-temple')?.addEventListener('click', () => {
  if (playerState.mode === 'driving') exitVehicle();
  playerState.pos.set(-7.5, getGroundHeight(-7.5, -24), -24);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Shree Siddhivinayak Temple');
  togglePhone(false);
});

document.getElementById('btn-tp-bhel')?.addEventListener('click', () => {
  if (playerState.mode === 'driving') exitVehicle();
  playerState.pos.set(14, getGroundHeight(14, -15), -15);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Mumbai Medical & Bhelpuri Lane');
  togglePhone(false);
});

/* ============================================================
   14. ENTER/EXIT VEHICLES, HORNS & HUD
   ============================================================ */
function findNearestVehicle(maxDist = 5.2) {
  let best = null, bestD = maxDist;
  for (const v of vehicles) {
    const d = Math.hypot(playerState.pos.x - v.x, playerState.pos.z - v.z);
    if (d < bestD) { bestD = d; best = v; }
  }
  return best;
}

function findNearestInteractable(maxDist = 4.2) {
  for (const item of interactables) {
    if (Math.hypot(playerState.pos.x - item.pos.x, playerState.pos.z - item.pos.z) < maxDist) return item;
  }
  return null;
}

function enterVehicle(v) {
  v.isAI = false;
  playerState.mode = 'driving';
  playerState.vehicle = v;
  playerState.group.visible = false;
  camYaw = v.yaw;
  camPitch = 0.24;
  updateControlsUI();
  showToast(`Driving ${v.cfg.name}`);
}

function exitVehicle() {
  const v = playerState.vehicle;
  if (!v) return;
  const sideX = v.x - Math.cos(v.yaw) * (v.cfg.width * 0.5 + 1.05);
  const sideZ = v.z + Math.sin(v.yaw) * (v.cfg.width * 0.5 + 1.05);
  playerState.pos.set(sideX, getGroundHeight(sideX, sideZ), sideZ);
  resolveCharacterCollisions(playerState.pos, 0.42);
  playerState.yaw = v.yaw;
  camYaw = v.yaw;
  playerState.group.position.copy(playerState.pos);
  playerState.group.visible = true;
  playerState.mode = 'foot';
  playerState.vehicle = null;
  v.lights.brakelights.forEach((b) => { b.visible = false; });
  updateControlsUI();
}

function handlePrimaryAction() {
  if (playerState.mode === 'driving') { exitVehicle(); return; }
  const nearV = findNearestVehicle();
  if (nearV) { enterVehicle(nearV); return; }
  const nearItem = findNearestInteractable();
  if (nearItem) nearItem.action();
}

function triggerHorn() {
  const type = playerState.mode === 'driving' ? playerState.vehicle.cfg.audio : '2stroke';
  audio.honk(type);
  // Nearby pedestrians & IPS officer notice the horn!
  const srcX = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const srcZ = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;
  pedestrians.forEach((p) => {
    if (Math.hypot(p.x - srcX, p.z - srcZ) < 15) p.pauseTimer = 1.6;
  });
  if (ipsOfficerState && Math.hypot(ipsOfficerState.x - srcX, ipsOfficerState.z - srcZ) < 18) {
    ipsOfficerState.alertTimer = 2.5;
  }
}

function updateControlsUI() {
  const driving = playerState.mode === 'driving';
  document.getElementById('joystick-base').style.display = driving ? 'none' : 'flex';
  document.getElementById('steer-pad').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-gas').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-brake').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-horn').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-sprint').style.display = driving ? 'none' : 'flex';
  document.getElementById('gear-badge').style.display = driving ? 'inline-block' : 'none';
  document.getElementById('btn-enter').innerHTML = driving ? 'EXIT<span>[F]</span>' : 'ENTER<span>[F]</span>';
  document.getElementById('mode-label').textContent = driving ? playerState.vehicle.cfg.name : 'ON FOOT';
}

function updateHUDStats() {
  document.getElementById('cash-val').textContent = `₹ ${playerState.cash.toLocaleString('en-IN')}`;
  document.getElementById('hp-bar').style.width = `${playerState.hp}%`;
}

let toastTimer = null;
function showToast(msg) {
  const pill = document.getElementById('prompt-pill');
  pill.textContent = msg;
  pill.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { pill.style.display = 'none'; toastTimer = null; }, 2400);
}

function togglePhone(force) {
  const modal = document.getElementById('phone-modal');
  const show = typeof force === 'boolean' ? force : modal.style.display !== 'block';
  modal.style.display = show ? 'block' : 'none';
  phone3D.visible = show;
}

let camMode = 0;
function cycleCamera() {
  camMode = (camMode + 1) % 3;
  document.getElementById('btn-cam').textContent = ['CHASE', 'WIDE', 'CLOSE'][camMode];
}

/* ============================================================
   15. MINIMAP RADAR
   ============================================================ */
const miniCanvas = document.getElementById('minimap');
const mCtx = miniCanvas.getContext('2d');
const zoneLabelEl = document.getElementById('zone-label');

function drawMinimap() {
  const w = miniCanvas.width, h = miniCanvas.height;
  mCtx.fillStyle = '#0f172a';
  mCtx.fillRect(0, 0, w, h);

  const rx = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const rz = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;
  const scale = 0.72;
  const toMini = (wx, wz) => ({ x: w / 2 + (wx - rx) * scale, y: h / 2 + (wz - rz) * scale });

  if (Math.hypot(rx + 24, rz + 24) < 28) {
    zoneLabelEl.textContent = 'SIDDHIVINAYAK TEMPLE';
    audio.playTempleBell();
  } else if (rx > 0 && rz < 0) zoneLabelEl.textContent = 'DADAR MARKET';
  else if (rx > 0 && rz >= 0) zoneLabelEl.textContent = 'MUMBAI CENTRAL';
  else zoneLabelEl.textContent = 'PRABHADEVI CHOWK';

  mCtx.strokeStyle = '#334155';
  mCtx.lineWidth = 6;
  roadCoords.forEach((rc) => {
    const h1 = toMini(-HALF_CITY, rc), h2 = toMini(HALF_CITY, rc);
    mCtx.beginPath(); mCtx.moveTo(h1.x, h1.y); mCtx.lineTo(h2.x, h2.y); mCtx.stroke();
    const v1 = toMini(rc, -HALF_CITY), v2 = toMini(rc, HALF_CITY);
    mCtx.beginPath(); mCtx.moveTo(v1.x, v1.y); mCtx.lineTo(v2.x, v2.y); mCtx.stroke();
  });

  const tp = toMini(-24, -24);
  mCtx.fillStyle = '#f97316';
  mCtx.fillRect(tp.x - 5, tp.y - 5, 10, 10);

  vehicles.forEach((v) => {
    const p = toMini(v.x, v.z);
    mCtx.fillStyle = v.key === 'auto' ? '#facc15' : '#38bdf8';
    mCtx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  });

  mCtx.fillStyle = '#4ade80';
  mCtx.beginPath();
  mCtx.arc(w / 2, h / 2, 4, 0, Math.PI * 2);
  mCtx.fill();
}

/* ============================================================
   16. SIMULATION UPDATES (PLAYER, VEHICLES, NPCS, CAMERA, RAIN)
   ============================================================ */
let playerSpeedActual = 0;

function updatePlayerFoot(dt, elapsed) {
  const fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0) + input.forward;
  const right = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0) + input.right;
  const sprinting = Boolean(keys['shift'] || input.sprint);

  const mag = Math.min(1, Math.hypot(fwd, right));
  let targetVX = 0, targetVZ = 0;

  if (mag > 0.08) {
    const moveX = Math.sin(camYaw) * fwd - Math.cos(camYaw) * right;
    const moveZ = Math.cos(camYaw) * fwd + Math.sin(camYaw) * right;
    const targetYaw = Math.atan2(moveX, moveZ);

    let diff = targetYaw - playerState.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    playerState.yaw += diff * Math.min(1, dt * 11);

    const maxSpd = (sprinting ? 6.8 : 2.9) * mag;
    targetVX = Math.sin(targetYaw) * maxSpd;
    targetVZ = Math.cos(targetYaw) * maxSpd;
  }

  // Smooth human inertia (no robotic instant start/stop)
  playerState.velX = THREE.MathUtils.lerp(playerState.velX, targetVX, Math.min(1, dt * 10));
  playerState.velZ = THREE.MathUtils.lerp(playerState.velZ, targetVZ, Math.min(1, dt * 10));

  const prevX = playerState.pos.x, prevZ = playerState.pos.z;
  playerState.pos.x += playerState.velX * dt;
  playerState.pos.z += playerState.velZ * dt;

  // Solid collision against buildings, dividers, cars, stalls & NPCs
  resolveCharacterCollisions(playerState.pos, 0.42);

  // Smoothly step up/down Mumbai sidewalk curbs (zero floating above asphalt!)
  const targetY = getGroundHeight(playerState.pos.x, playerState.pos.z);
  playerState.pos.y = THREE.MathUtils.lerp(playerState.pos.y, targetY, Math.min(1, dt * 16));

  const movedDist = Math.hypot(playerState.pos.x - prevX, playerState.pos.z - prevZ);
  playerSpeedActual = dt > 0.0001 ? movedDist / dt : 0;

  if (playerSpeedActual > 0.25) {
    playerState.walkPhase += movedDist * 3.1;
    audio.playFootstep(sprinting);
    if (playerState.hasRealWalk) playPlayerAnim(sprinting ? 'run' : 'walk');
  } else if (playerState.actions.idle) {
    playPlayerAnim('idle');
  }

  let bob = 0;
  if (!playerState.hasRealWalk && playerState.rig) {
    bob = animateHumanRig(playerState.rig, dt, elapsed, playerSpeedActual, playerState.walkPhase, 0, sprinting);
  }

  playerState.group.position.set(playerState.pos.x, playerState.pos.y + bob, playerState.pos.z);
  playerState.group.rotation.y = playerState.yaw;

  if (!toastTimer) {
    const nearV = findNearestVehicle();
    const nearItem = findNearestInteractable();
    const pill = document.getElementById('prompt-pill');
    if (nearV) {
      pill.textContent = `Tap ENTER [F] to drive ${nearV.cfg.name}`;
      pill.style.display = 'block';
    } else if (nearItem) {
      pill.textContent = `Tap ENTER [F] — ${nearItem.label}`;
      pill.style.display = 'block';
    } else {
      pill.style.display = 'none';
    }
  }
  document.getElementById('speed-val').textContent = '0';
}

function updateDriving(dt, elapsed) {
  const v = playerState.vehicle;
  const gas = (keys['w'] || keys['arrowup'] || input.gas) ? 1 : 0;
  const brk = (keys['s'] || keys['arrowdown'] || input.brake) ? 1 : 0;
  const steerIn = ((keys['a'] || keys['arrowleft'] || input.left) ? 1 : 0) - ((keys['d'] || keys['arrowright'] || input.rightBtn) ? 1 : 0);

  const fwdX = Math.sin(v.yaw), fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw), rightZ = -Math.sin(v.yaw);

  // Decompose current world velocity into forward & lateral tire axes
  let fwdSpd = v.velX * fwdX + v.velZ * fwdZ;
  let latSpd = v.velX * rightX + v.velZ * rightZ;

  // Torque curve + smooth braking / reverse
  let accelForce = 0;
  let brakingNow = false;
  if (gas) {
    const speedFrac = Math.max(0, fwdSpd / v.cfg.maxSpeed);
    const torqueCurve = 1.0 - 0.65 * speedFrac * speedFrac;
    accelForce = v.cfg.accel * torqueCurve;
    fwdSpd += accelForce * dt;
  } else if (brk) {
    if (fwdSpd > 0.6) {
      brakingNow = true;
      accelForce = -v.cfg.brake;
      fwdSpd = Math.max(0, fwdSpd - v.cfg.brake * dt);
    } else {
      // Smooth reverse gear
      accelForce = -v.cfg.accel * 0.55;
      fwdSpd -= v.cfg.accel * 0.55 * dt;
    }
  } else {
    // Natural rolling resistance + aerodynamic drag
    const drag = (0.9 + Math.abs(fwdSpd) * 0.045) * dt;
    if (Math.abs(fwdSpd) <= drag) fwdSpd = 0;
    else fwdSpd -= Math.sign(fwdSpd) * drag;
  }

  fwdSpd = THREE.MathUtils.clamp(fwdSpd, -v.cfg.maxSpeed * 0.32, v.cfg.maxSpeed);

  // Progressive speed-sensitive Ackermann steering (never spins in place!)
  const speedNorm = Math.min(1, Math.abs(fwdSpd) / v.cfg.maxSpeed);
  const dynamicMaxSteer = v.cfg.maxSteer * (1.0 - speedNorm * 0.55);
  const targetSteer = steerIn * dynamicMaxSteer;
  v.steerAngle = THREE.MathUtils.lerp(v.steerAngle, targetSteer, Math.min(1, dt * 8.5));

  if (Math.abs(fwdSpd) > 0.15) {
    // True bicycle turning formula: angular velocity scales cleanly with forward speed & wheelbase
    const omega = (fwdSpd / v.cfg.wheelbase) * Math.tan(v.steerAngle);
    v.yaw += omega * dt;
  }

  // Realistic tire lateral grip (slightly slicker in Monsoon rain!)
  const grip = WEATHER_PRESETS[weatherIdx].wet ? 4.8 : 9.5;
  latSpd *= Math.exp(-grip * dt);

  // Recombine world velocity & integrate position
  const nFwdX = Math.sin(v.yaw), nFwdZ = Math.cos(v.yaw);
  const nRightX = Math.cos(v.yaw), nRightZ = -Math.sin(v.yaw);
  v.velX = nFwdX * fwdSpd + nRightX * latSpd;
  v.velZ = nFwdZ * fwdSpd + nRightZ * latSpd;

  v.x += v.velX * dt;
  v.z += v.velZ * dt;
  resolveVehicleCollisions(v);

  // Sync true forward speed after collision
  v.forwardSpeed = v.velX * nFwdX + v.velZ * nFwdZ;
  const trueSpeed = Math.hypot(v.velX, v.velZ);

  // Speed-breaker suspension bounce + audio thump
  if (trueSpeed > 2.2 && elapsed - v.lastBumpTime > 0.45) {
    for (const sb of speedBreakers) {
      if (Math.abs(v.x - sb.x) < sb.hw && Math.abs(v.z - sb.z) < sb.hd) {
        v.bounceVel += Math.min(2.8, trueSpeed * 0.14);
        v.pitchVel -= Math.min(1.5, trueSpeed * 0.07);
        v.lastBumpTime = elapsed;
        audio.playThud(Math.min(0.85, trueSpeed / 18));
        break;
      }
    }
  }
  v.bounceVel += (-85 * v.bounceY - 10 * v.bounceVel) * dt;
  v.bounceY = Math.max(0, v.bounceY + v.bounceVel * dt);

  // Dynamic chassis body roll (cornering lean) & squat/dive pitch
  const targetRoll = -v.steerAngle * (v.forwardSpeed / v.cfg.maxSpeed) * 0.24;
  const targetPitch = THREE.MathUtils.clamp(-accelForce * 0.0038, -0.065, 0.075);
  v.roll = THREE.MathUtils.lerp(v.roll, targetRoll, Math.min(1, dt * 8));
  v.pitchVel += (-65 * (v.pitch - targetPitch) - 9 * v.pitchVel) * dt;
  v.pitch += v.pitchVel * dt;

  const groundY = getGroundHeight(v.x, v.z);
  v.group.position.set(v.x, groundY + v.bounceY, v.z);
  v.group.rotation.y = v.yaw;
  v.chassis.rotation.set(v.pitch, 0, v.roll);
  playerState.pos.set(v.x, groundY, v.z);

  // Brake light illumination
  v.lights.brakelights.forEach((b) => { b.visible = brakingNow || brk > 0; });

  // Gentle auto-align behind car when not dragging 360° camera
  if (dragPointerId === null) {
    manualCamTimer = Math.max(0, manualCamTimer - dt);
    if (manualCamTimer <= 0 && trueSpeed > 1.2) {
      const targetYaw = v.forwardSpeed >= -0.5 ? v.yaw : v.yaw + Math.PI;
      let diff = targetYaw - camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camYaw += diff * Math.min(1, dt * 3.6);
    }
  }

  // Spin & steer safe detected wheels at true angular speed
  const wheelSpin = v.forwardSpeed * dt * 2.4;
  v.wheels.forEach((w) => { w.rotation.x += wheelSpin; });
  v.frontWheels.forEach((fw) => { fw.rotation.y = v.steerAngle * 0.85; });

  // Realistic Gear Indicator & RPM Engine Audio
  const kmh = Math.round(trueSpeed * 3.6);
  let gearLabel = 'N';
  let rpmNorm = 0.08;
  if (v.forwardSpeed < -0.4) {
    gearLabel = 'R';
    rpmNorm = Math.min(1, Math.abs(v.forwardSpeed) / 10);
  } else if (kmh > 1) {
    const gearBounds = v.key === 'scorpio' ? [0, 26, 52, 82, 112, 145] : [0, 18, 36, 55, 80];
    let gIdx = 1;
    for (let i = 1; i < gearBounds.length; i++) {
      if (kmh >= gearBounds[i - 1]) gIdx = i;
    }
    gearLabel = String(gIdx);
    const low = gearBounds[gIdx - 1], high = gearBounds[gIdx] || 140;
    rpmNorm = THREE.MathUtils.clamp(0.22 + ((kmh - low) / Math.max(1, high - low)) * 0.78, 0.15, 1);
  }

  document.getElementById('speed-val').textContent = kmh;
  document.getElementById('gear-badge').textContent = gearLabel;
  audio.updateEngine(rpmNorm, 'driving', v.cfg.audio, gas);
}

function updateAITraffic(dt, elapsed) {
  const px = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const pz = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;

  for (const v of vehicles) {
    if (!v.isAI) continue;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);

    // Yield for player, other cars, or road diversions directly ahead
    let blocked = false;
    const dpx = px - v.x, dpz = pz - v.z;
    const dPlayer = Math.hypot(dpx, dpz);
    if (dPlayer < 11.5 && (dpx * fx + dpz * fz) / Math.max(0.1, dPlayer) > 0.78) blocked = true;

    if (!blocked) {
      for (const o of vehicles) {
        if (o === v) continue;
        const ox = o.x - v.x, oz = o.z - v.z;
        const d = Math.hypot(ox, oz);
        if (d < 11 && (ox * fx + oz * fz) / Math.max(0.1, d) > 0.82) { blocked = true; break; }
      }
    }

    const target = blocked ? 0 : v.aiTargetSpeed;
    v.forwardSpeed = THREE.MathUtils.lerp(v.forwardSpeed, target, Math.min(1, dt * 3.8));
    v.x += fx * v.forwardSpeed * dt;
    v.z += fz * v.forwardSpeed * dt;

    if (v.x > HALF_CITY) v.x = -HALF_CITY;
    if (v.x < -HALF_CITY) v.x = HALF_CITY;
    if (v.z > HALF_CITY) v.z = -HALF_CITY;
    if (v.z < -HALF_CITY) v.z = HALF_CITY;

    // Speed-breaker subtle bounce for AI cars too
    if (v.forwardSpeed > 2 && elapsed - v.lastBumpTime > 0.5) {
      for (const sb of speedBreakers) {
        if (Math.abs(v.x - sb.x) < sb.hw && Math.abs(v.z - sb.z) < sb.hd) {
          v.bounceVel += 1.6;
          v.lastBumpTime = elapsed;
          break;
        }
      }
    }
    v.bounceVel += (-85 * v.bounceY - 10 * v.bounceVel) * dt;
    v.bounceY = Math.max(0, v.bounceY + v.bounceVel * dt);

    v.group.position.set(v.x, v.bounceY, v.z);
    v.group.rotation.y = v.yaw;
    v.lights.brakelights.forEach((b) => { b.visible = blocked; });
    v.wheels.forEach((w) => { w.rotation.x += v.forwardSpeed * dt * 2.4; });
  }
}

function updatePedestriansAndIPS(dt, elapsed) {
  const px = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const pz = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;

  // Alert IPS Officer with realistic traffic-scanning habits
  if (ipsOfficerState) {
    const ips = ipsOfficerState;
    let lookYaw = Math.sin(elapsed * 0.55) * 0.42;
    const dToPlayer = Math.hypot(px - ips.x, pz - ips.z);
    if (dToPlayer < 12) {
      const ang = Math.atan2(px - ips.x, pz - ips.z) - ips.baseYaw;
      lookYaw = THREE.MathUtils.clamp(((ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.75, 0.75);
    }
    if (ips.alertTimer > 0) ips.alertTimer -= dt;
    animateHumanRig(ips.rig, dt, elapsed, 0, 0, lookYaw, false);
    if (ips.rig && ips.rig.bones.rArm && ips.alertTimer > 0) {
      // Traffic-stop raised hand gesture when honked at or sped past
      ips.rig.bones.rArm.rotation.x = THREE.MathUtils.lerp(
        ips.rig.bones.rArm.rotation.x,
        ips.rig.baseRot.get(ips.rig.bones.rArm).x - 1.35,
        Math.min(1, dt * 8)
      );
    }
  }

  for (const p of pedestrians) {
    // Occasional natural human pauses (looking at shops / traffic)
    if (p.pauseTimer > 0) {
      p.pauseTimer -= dt;
      p.curSpeed = THREE.MathUtils.lerp(p.curSpeed, 0, Math.min(1, dt * 7));
      p.lookYaw = Math.sin(elapsed * 1.1 + p.phase) * 0.45;
    } else {
      p.nextPause -= dt;
      if (p.nextPause <= 0) {
        p.pauseTimer = 2.0 + Math.random() * 2.8;
        p.nextPause = 7.0 + Math.random() * 8.0;
      }

      // Pause & look if a vehicle is very close
      let nearCar = false;
      for (const v of vehicles) {
        if (Math.hypot(v.x - p.x, v.z - p.z) < 4.5 && Math.abs(v.forwardSpeed) > 1.0) {
          nearCar = true; break;
        }
      }

      const targetSpeed = nearCar ? 0 : p.baseSpeed;
      p.curSpeed = THREE.MathUtils.lerp(p.curSpeed, targetSpeed, Math.min(1, dt * 6));
      p.lookYaw = Math.sin(elapsed * 0.7 + p.phase) * 0.18;
    }

    const prevX = p.x, prevZ = p.z;
    if (p.axis === 'z') {
      p.z += p.dir * p.curSpeed * dt;
      if (p.z > p.max) p.dir = -1;
      if (p.z < p.min) p.dir = 1;
      const targetYaw = p.dir > 0 ? 0 : Math.PI;
      let diff = targetYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 6);
    } else {
      p.x += p.dir * p.curSpeed * dt;
      if (p.x > p.max) p.dir = -1;
      if (p.x < p.min) p.dir = 1;
      const targetYaw = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      let diff = targetYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 6);
    }

    // Prevent NPCs from walking through buildings, stalls, dividers, or cars!
    const tmp = { x: p.x, z: p.z };
    resolveCharacterCollisions(tmp, 0.36, p);
    p.x = tmp.x; p.z = tmp.z;
    p.y = THREE.MathUtils.lerp(p.y, getGroundHeight(p.x, p.z), Math.min(1, dt * 15));

    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    const actualSpd = dt > 0.0001 ? moved / dt : 0;
    p.phase += moved * 3.1; // Strictly tied to distance -> ZERO foot sliding!

    let bob = 0;
    if (!p.hasRealAnim) {
      bob = animateHumanRig(p.rig, dt, elapsed, actualSpd, p.phase, p.lookYaw, false);
    }
    p.group.position.set(p.x, p.y + bob, p.z);
    p.group.rotation.y = p.yaw;
  }

  npcMixers.forEach(({ mixer, ped, action }) => {
    action.setEffectiveTimeScale(ped.curSpeed > 0.2 ? ped.curSpeed / 1.4 : 0.0);
    mixer.update(dt);
  });
}

// 360° Horizontal + Vertical Camera with Building Wall Anti-Clip Spring Arm
function updateCamera(dt) {
  const driving = playerState.mode === 'driving';
  const tx = driving ? playerState.vehicle.x : playerState.pos.x;
  const ty = (driving ? playerState.vehicle.group.position.y : playerState.pos.y) + (driving ? 1.45 : 1.38);
  const tz = driving ? playerState.vehicle.z : playerState.pos.z;

  const baseDist = (driving ? [7.6, 12.2, 4.6] : [5.2, 8.8, 3.3])[camMode];
  // Slight dynamic FOV boost while speeding for authentic sense of speed!
  const speedRatio = driving ? Math.min(1, Math.abs(playerState.vehicle.forwardSpeed) / 36) : 0;
  camera.fov = THREE.MathUtils.lerp(camera.fov, 58 + speedRatio * 11, Math.min(1, dt * 5));
  camera.updateProjectionMatrix();

  const horizDist = baseDist * Math.cos(camPitch);
  const vertOffset = baseDist * Math.sin(camPitch);
  const dirX = -Math.sin(camYaw) * horizDist;
  const dirZ = -Math.cos(camYaw) * horizDist;

  // Spring-arm wall check: step along camera ray so camera NEVER clips inside buildings!
  let safeFrac = 1.0;
  for (let s = 1; s <= 10; s++) {
    const f = s / 10;
    const sx = tx + dirX * f;
    const sy = Math.max(0.45, ty + vertOffset * f);
    const sz = tz + dirZ * f;
    let blocked = false;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (!c.isBuilding) continue;
      if (sy < c.height && Math.abs(sx - c.x) < c.hw + 0.45 && Math.abs(sz - c.z) < c.hd + 0.45) {
        blocked = true; break;
      }
    }
    if (blocked) { safeFrac = Math.max(0.28, (s - 1) / 10); break; }
  }

  let shakeX = 0, shakeY = 0;
  if (cameraShake > 0.005) {
    shakeX = (Math.random() - 0.5) * cameraShake;
    shakeY = (Math.random() - 0.5) * cameraShake;
    cameraShake *= Math.exp(-9 * dt);
  }

  const desired = new THREE.Vector3(
    tx + dirX * safeFrac + shakeX,
    Math.max(0.55, ty + vertOffset * safeFrac) + shakeY,
    tz + dirZ * safeFrac
  );
  camera.position.lerp(desired, Math.min(1, dt * 11));
  camera.lookAt(tx, ty, tz);

  // Move shadow frustum smoothly with player for ultra-crisp local shadows
  sunLight.target.position.set(tx, 0, tz);
  sunLight.position.set(tx + sunDir.x * 75, Math.max(18, sunDir.y * 75), tz + sunDir.z * 75);
}

function updateRain(dt) {
  if (!rainSystem || !rainSystem.visible) return;
  const cx = camera.position.x, cz = camera.position.z;
  const arr = rainGeo.attributes.position.array;
  const fall = 34 * dt;
  const wind = -3.2 * dt;
  for (let i = 0; i < arr.length; i += 6) {
    arr[i] += wind; arr[i + 1] -= fall;
    arr[i + 3] += wind; arr[i + 4] -= fall;
    if (arr[i + 1] < 0) {
      const rx = cx + (Math.random() - 0.5) * 58;
      const ry = 22 + Math.random() * 8;
      const rz = cz + (Math.random() - 0.5) * 58;
      arr[i] = rx; arr[i + 1] = ry; arr[i + 2] = rz;
      arr[i + 3] = rx - 0.09; arr[i + 4] = ry - 0.9; arr[i + 5] = rz;
    }
  }
  rainGeo.attributes.position.needsUpdate = true;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (playerState.mixer && (playerState.hasRealWalk || playerSpeedActual <= 0.25)) {
    playerState.mixer.update(dt);
  }
  if (phone3D.visible) phone3D.rotation.y = 0.35 + Math.sin(elapsed * 2) * 0.15;

  const beaconOn = Math.floor(elapsed * 2.5) % 2 === 0;
  blinkingBeacons.forEach((b) => { b.material.color.setHex(beaconOn ? 0xf59e0b : 0x451a03); });

  if (playerState.mode === 'foot') {
    updatePlayerFoot(dt, elapsed);
    audio.updateEngine(0, 'foot', '2stroke', 0);
  } else {
    updateDriving(dt, elapsed);
  }

  updateAITraffic(dt, elapsed);
  updatePedestriansAndIPS(dt, elapsed);
  updateCamera(dt);
  updateRain(dt);
  drawMinimap();

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

buildRainSystem();
buildCityBase();
applyEnvironment();
initPlayer();
spawnStarterFleet();
spawnPedestrians();
updateControlsUI();
updateHUDStats();
animate();