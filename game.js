import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as CANNON from 'cannon-es';

/* ============================================================
   1. ASSET MANIFEST — Exact filenames & real-world scale (meters)
   ============================================================ */
const ASSETS = {
  basePath: './models/',
  player: 'indian_man.glb',
  vehicles: {
    auto:    { file: 'autorikshaw_-_indian_tuk_tuk.glb', name: 'Auto-Rickshaw', length: 2.75, maxSpeed: 20, accel: 26, turn: 2.6, audio: '2stroke', color: 0xfacc15, modelYaw: Math.PI },
    scorpio: { file: '2022_mahindra_scorpio-n.glb',      name: 'Scorpio-N',     length: 4.65, maxSpeed: 34, accel: 32, turn: 2.0, audio: 'suv',     color: 0x1e293b, modelYaw: Math.PI },
    truck:   { file: 'tata_truck.glb',                   name: 'Tata Truck',    length: 6.80, maxSpeed: 19, accel: 14, turn: 1.3, audio: 'diesel',  color: 0xd97706, modelYaw: Math.PI }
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
   2. CORE ENGINE SETUP (Three.js + Cannon-es)
   ============================================================ */
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0x87ceeb, 0.0038);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 420);
scene.add(camera);
const clock = new THREE.Clock();

const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0xfff7ed, 0x475569, 1.15);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.1);
sunLight.position.set(70, 110, 50);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 280;
const d = 110;
sunLight.shadow.camera.left = -d; sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d; sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);

const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -18, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

/* ============================================================
   3. GLB LOADER + ACCURATE REAL-WORLD NORMALIZER (STATIC & SKINNED)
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
    banner.textContent = `Mumbai Ready (${totalDone} models loaded)`;
    setTimeout(() => { banner.style.opacity = '0'; }, 2400);
  } else {
    banner.style.opacity = '1';
    banner.textContent = `Loading 3D Models: ${totalDone} / ${totalQueued}`;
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

// Measures true world bounding box for both static Meshes AND rigged SkinnedMeshes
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

// Scales via a dedicated wrapper so the GLB's internal root scale is NEVER overwritten
function normalizeModel(object, targetDim, fitAxis = 'max', modelYaw = 0) {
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

  // Re-measure after scaling so feet/wheels sit flush on y = 0 and centered on X/Z
  const box2 = computeExactWorldBox(scalePivot);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  scalePivot.position.set(-center2.x, -box2.min.y, -center2.z);

  if (fitAxis === 'length' && size1.x > size1.z * 1.15) {
    rotPivot.rotation.y += Math.PI / 2;
  }
  rotPivot.rotation.y += modelYaw;

  object.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
    }
  });
  return outer;
}

/* ============================================================
   4. WEB AUDIO — 2-STROKE AUTO ENGINE & INDIAN HORN
   ============================================================ */
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.osc = null;
    this.subOsc = null;
    this.gain = null;
    this.running = false;
  }
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.osc = this.ctx.createOscillator();
    this.subOsc = this.ctx.createOscillator();
    this.gain = this.ctx.createGain();
    this.osc.type = 'sawtooth';
    this.subOsc.type = 'triangle';
    this.gain.gain.value = 0.0001;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    this.osc.connect(filter);
    this.subOsc.connect(filter);
    filter.connect(this.gain);
    this.gain.connect(this.ctx.destination);
    this.osc.start();
    this.subOsc.start();
    this.running = true;
  }
  updateEngine(speedRatio, mode, audioType) {
    if (!this.running) return;
    if (mode !== 'driving') {
      this.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      return;
    }
    const baseFreq = audioType === '2stroke' ? 54 : audioType === 'diesel' ? 38 : 46;
    const sputter = audioType === '2stroke' ? Math.sin(performance.now() * 0.06) * 5 : 0;
    const freq = baseFreq + speedRatio * (audioType === '2stroke' ? 115 : 85) + sputter;
    this.osc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
    this.subOsc.frequency.setTargetAtTime(freq * 0.5, this.ctx.currentTime, 0.05);
    this.gain.gain.setTargetAtTime(0.035 + speedRatio * 0.045, this.ctx.currentTime, 0.06);
  }
  honk(isTruck = false) {
    this.init();
    const now = this.ctx.currentTime;
    const f1 = isTruck ? 210 : 415;
    const f2 = isTruck ? 265 : 520;
    [f1, f2].forEach((f) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(now); o.stop(now + 0.36);
    });
  }
}
const audio = new AudioEngine();

/* ============================================================
   5. PROCEDURAL MUMBAI TEXTURES (STOREFRONTS, SHUTTERS, DIVIDERS)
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

function createBuildingFacadeTexture(wallHex, floors) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');

  // Weathered Indian plaster wall
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle monsoon weathering gradient near roof & ledges
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(30,25,20,0.22)');
  grad.addColorStop(0.18, 'rgba(0,0,0,0)');
  grad.addColorStop(0.85, 'rgba(0,0,0,0.06)');
  grad.addColorStop(1, 'rgba(20,20,20,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const groundH = 128;
  const upperH = 512 - groundH;
  const floorPx = upperH / Math.max(1, floors - 1);

  // Upper floor grilled windows, balconies & AC units
  for (let f = 0; f < floors - 1; f++) {
    const yTop = f * floorPx;

    // Concrete floor chajja/ledge
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, yTop + floorPx - 8, 256, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, yTop + floorPx - 11, 256, 3);

    for (let col = 0; col < 3; col++) {
      const wx = 20 + col * 80;
      const wy = yTop + floorPx * 0.2;
      const ww = 54;
      const wh = floorPx * 0.56;

      // Window sunshade (chajja)
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 4, wy - 6, ww + 8, 6);

      // Glass interior
      ctx.fillStyle = (f + col) % 3 === 0 ? '#1e3a5f' : '#0f172a';
      ctx.fillRect(wx, wy, ww, wh);

      // Warm lit interior on occasional rooms
      if ((f * 3 + col) % 5 === 0) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
        ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
      }

      // Window frame & Indian security grill bars
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      for (let gx = wx + 13; gx < wx + ww; gx += 13) {
        ctx.beginPath(); ctx.moveTo(gx, wy); ctx.lineTo(gx, wy + wh); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();

      // Occasional outdoor AC compressor box
      if ((f + col) % 4 === 1) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(wx + ww + 3, wy + wh - 18, 16, 15);
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.arc(wx + ww + 11, wy + wh - 10, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Ground floor rolled corrugated metal shutters
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 512 - groundH, 256, groundH);
  for (let s = 0; s < 2; s++) {
    const sx = 16 + s * 120;
    const sy = 512 - groundH + 22;
    const sw = 104;
    const sh = groundH - 24;
    ctx.fillStyle = s === 0 ? '#64748b' : '#475569';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let ry = sy + 6; ry < sy + sh; ry += 8) {
      ctx.fillRect(sx, ry, sw, 2);
    }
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
  const title = shop.badge ? `${shop.badge} ${shop.name}` : shop.name;
  ctx.fillText(title, 256, 62);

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
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#111827';
  ctx.fillRect(64, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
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
   6. 16-BLOCK MUMBAI CITY + STOREFRONTS, DIVIDERS & DIVERSIONS
   ============================================================ */
const GRID_COUNT = 4;
const BLOCK_SIZE = 34;
const ROAD_WIDTH = 14;
const CELL_STEP = BLOCK_SIZE + ROAD_WIDTH; // 48m
const CITY_SPAN = GRID_COUNT * CELL_STEP;  // 192m
const HALF_CITY = CITY_SPAN / 2;           // 96m

const staticColliders = [];
const interactables = [];
const roadCoords = [];
const speedBreakers = [];
const blinkingBeacons = [];

function addStaticBoxCollider(x, y, z, w, h, d) {
  const body = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
    position: new CANNON.Vec3(x, y, z)
  });
  world.addBody(body);
  staticColliders.push({ x, z, w, d });
}

function buildIndianBuilding(x, z, w, h, d, wallHex, shopData, shopSide) {
  const floors = Math.max(2, Math.round(h / 3.4));
  const facadeTex = createBuildingFacadeTexture(wallHex, floors);
  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

  const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  bldg.position.set(x, h / 2 + 0.26, z);
  bldg.castShadow = true;
  bldg.receiveShadow = true;
  scene.add(bldg);
  addStaticBoxCollider(x, h / 2, z, w, h, d);

  // Rooftop parapet trim
  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.3, 0.55, d + 0.3),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 })
  );
  parapet.position.set(x, h + 0.5, z);
  scene.add(parapet);

  // Classic Mumbai rooftop blue Sintex water tank + black backup tank
  const tankBlue = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 1.55, 12),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })
  );
  tankBlue.position.set(x - w * 0.2, h + 1.3, z - d * 0.15);
  scene.add(tankBlue);

  const tankBlack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 1.25, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 })
  );
  tankBlack.position.set(x + w * 0.18, h + 1.15, z + d * 0.15);
  scene.add(tankBlack);

  // Ground-floor Mumbai Storefront Signboard + Corrugated Awning
  if (shopData) {
    const signTex = createSignboardTexture(shopData);
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
    const awningMat = new THREE.MeshStandardMaterial({ color: shopData.bg, roughness: 0.7 });

    const signW = Math.min(w, d) * 0.78;
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(signW, 1.15, 0.22), signMat);
    const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.4, 0.12, 1.35), awningMat);

    // shopSide: 'N' (-Z), 'S' (+Z), 'E' (+X), 'W' (-X)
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

function buildTempleGate(x, y, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const saffron = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.3 });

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

  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 });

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
}

function buildRoadDiversion(x, z, rotY, hazardMat, signMat) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff });

  // Two yellow-black BMC / Mumbai Police barricades angled to funnel traffic
  [-1.3, 1.3].forEach((bx, idx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.18), hazardMat);
    bar.position.set(bx, 0.72, idx * 0.55);
    bar.rotation.y = -0.25;
    bar.castShadow = true;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), legMat);
    legL.position.set(bx - 0.85, 0.55, idx * 0.55);
    const legR = legL.clone();
    legR.position.x = bx + 0.85;
    g.add(bar, legL, legR);
  });

  // Blinking amber beacon on barricade
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  beacon.position.set(-1.3, 1.28, 0);
  g.add(beacon);
  blinkingBeacons.push(beacon);

  // Orange & white traffic cones
  [-2.6, 0, 2.7].forEach((cx, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 10), coneMat);
    cone.position.set(cx, 0.36, 1.3 + i * 0.35);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.14, 10), whiteMat);
    band.position.set(cx, 0.42, 1.3 + i * 0.35);
    g.add(cone, band);
  });

  // ROAD DIVERSION metal board
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), legMat);
  pole.position.set(0, 1.1, -0.6);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.05, 0.08), signMat);
  board.position.set(0, 1.85, -0.55);
  g.add(pole, board);

  scene.add(g);
  addStaticBoxCollider(x, 0.7, z, 3.2, 1.4, 1.6);
}

function addOverheadWire(p1, p2, mat) {
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mid.y -= 1.15; // realistic cable sag
  const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
  const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
  scene.add(new THREE.Line(geo, mat));
}

function buildCityBase() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_SPAN + 120, CITY_SPAN + 120),
    new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const hazardMatDivider = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(10), roughness: 0.75 });
  const hazardMatShort = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(4), roughness: 0.7 });
  const diversionSignMat = new THREE.MeshStandardMaterial({ map: createDiversionSignTexture(), roughness: 0.45 });
  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0f172a });

  for (let i = 0; i <= GRID_COUNT; i++) {
    roadCoords.push(-HALF_CITY + i * CELL_STEP);
  }

  // Yellow-black road dividers + speed breakers + zebra crossings along straight stretches
  for (let r = 0; r < roadCoords.length; r++) {
    const rc = roadCoords[r];
    for (let seg = 0; seg < GRID_COUNT; seg++) {
      const segCenter = -HALF_CITY + seg * CELL_STEP + CELL_STEP / 2;

      // Concrete yellow-black road divider (leaves intersections wide open)
      const divH = new THREE.Mesh(new THREE.BoxGeometry(28, 0.48, 0.45), hazardMatDivider);
      divH.position.set(segCenter, 0.24, rc);
      divH.castShadow = true;
      scene.add(divH);

      const divV = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 28), hazardMatDivider);
      divV.position.set(rc, 0.24, segCenter);
      divV.castShadow = true;
      scene.add(divV);

      // Speed breakers on main inner roads (with live suspension bounce!)
      if (r >= 1 && r <= 3 && (seg + r) % 2 === 0) {
        const sbV = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.16, 1.0), hazardMatShort);
        sbV.position.set(rc, 0.08, segCenter);
        scene.add(sbV);
        speedBreakers.push({ x: rc, z: segCenter, hw: 6.5, hd: 0.85 });
      }
      if (r >= 1 && r <= 3 && (seg + r) % 2 === 1) {
        const sbH = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.16, 12.8), hazardMatShort);
        sbH.position.set(segCenter, 0.08, rc);
        scene.add(sbH);
        speedBreakers.push({ x: segCenter, z: rc, hw: 0.85, hd: 6.5 });
      }

      // Zebra crossings near inner intersections
      if (r >= 1 && r <= 3) {
        for (let zOff = -4.5; zOff <= 4.5; zOff += 1.8) {
          const zBar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.2), zebraMat);
          zBar.rotation.x = -Math.PI / 2;
          zBar.position.set(rc + zOff, 0.02, segCenter - 15.5);
          scene.add(zBar);
        }
      }
    }
  }

  // Place 3 authentic Mumbai BMC Road Diversions on outer/side lanes (clear of AI traffic lines)
  buildRoadDiversion(4.2, -26, 0, hazardMatShort, diversionSignMat);
  buildRoadDiversion(-24, 4.2, Math.PI / 2, hazardMatShort, diversionSignMat);
  buildRoadDiversion(44.2, 24, Math.PI, hazardMatShort, diversionSignMat);

  // Warm Mumbai residential & market plaster palette
  const plasterColors = ['#f5d0a9', '#e8b490', '#f3e5ab', '#d8b4a0', '#c7d9e5', '#f2c6b6', '#e2d4ba', '#d7e3cc'];
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155 });

  let blockIdx = 0;
  let shopIdx = 0;

  for (let gx = 0; gx < GRID_COUNT; gx++) {
    for (let gz = 0; gz < GRID_COUNT; gz++) {
      const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
      const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;

      const slab = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_SIZE, 0.26, BLOCK_SIZE), sidewalkMat);
      slab.position.set(cx, 0.13, cz);
      slab.receiveShadow = true;
      scene.add(slab);

      if (gx === 1 && gz === 1) {
        // Shree Siddhivinayak Ganapati Temple Plaza + Ornate Temple Gate
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(BLOCK_SIZE - 1, 0.34, BLOCK_SIZE - 1),
          new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
        );
        plaza.position.set(cx, 0.17, cz);
        plaza.receiveShadow = true;
        scene.add(plaza);

        spawnLandmark(ASSETS.landmarks.temple, cx - 1, 0.34, cz, 0, 'temple');
        addStaticBoxCollider(cx - 1, 6, cz, 14, 12, 14);
        buildTempleGate(cx + 15.2, 0.34, cz, Math.PI / 2);
      } else {
        // Primary Mumbai apartment + ground-floor shopfront
        const h1 = 10 + ((blockIdx * 5) % 12);
        const shop1 = MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length];
        buildIndianBuilding(cx - 6, cz - 6, 14, h1, 14, plasterColors[blockIdx % plasterColors.length], shop1, 'W');

        // Central Market Blocks: place real 3D Bhelpuri Shop & Street Food Thelas alongside Mumbai storefronts
        if (gx === 2 && gz === 1) {
          // Right across from Temple — Mumbai Medical + Bhelpuri Shop + Street Food Thela
          buildIndianBuilding(cx + 7, cz - 7, 12, 11, 12, '#f3e5ab', MUMBAI_SHOPS[0], 'W'); // Mumbai Medical
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 8, 0.26, cz + 9, -Math.PI / 2, 'shop');
          spawnFoodStall(cx - 12.5, 0.26, cz + 1, 'Eat Vada Pav & Chaat (+35 HP, ₹60)');
          buildBestBusStop(cx + 14.5, cz + 8, Math.PI / 2);
        } else if (gx === 1 && gz === 2) {
          buildIndianBuilding(cx + 7, cz + 7, 12, 13, 12, '#f5d0a9', MUMBAI_SHOPS[1], 'E'); // Sharma Chai & Snacks
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 7, 0.26, cz + 9, Math.PI, 'shop');
        } else if (gx === 2 && gz === 2) {
          // Spawn block — Royal Bakery + Street Food Thela + BEST Bus Stop
          buildIndianBuilding(cx + 7, cz + 7, 13, 12, 12, '#e8b490', MUMBAI_SHOPS[5], 'W'); // Royal Bakery
          spawnFoodStall(cx - 12.2, 0.26, cz + 10, 'Eat Mumbai Street Food (+35 HP, ₹60)');
          buildBestBusStop(cx - 14.6, cz - 3, -Math.PI / 2);
        } else {
          const h2 = 7 + ((blockIdx * 3) % 9);
          const shop2 = MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length];
          buildIndianBuilding(cx + 7, cz + 7, 13, h2, 12, plasterColors[(blockIdx + 3) % plasterColors.length], shop2, 'E');
        }
      }

      // Street light poles + overhead tangled electric wires across block corners
      const pA = new THREE.Vector3(cx + BLOCK_SIZE / 2 - 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      const pB = new THREE.Vector3(cx - BLOCK_SIZE / 2 + 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      [pA, pB].forEach((p) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 6.4, 8), poleMat);
        pole.position.set(p.x, 3.2, p.z);
        scene.add(pole);
      });
      addOverheadWire(pA, pB, wireMat);
      addOverheadWire(
        new THREE.Vector3(pA.x, pA.y - 0.35, pA.z),
        new THREE.Vector3(pB.x, pB.y - 0.35, pB.z),
        wireMat
      );

      blockIdx++;
    }
  }

  // Indian IPS Officer stationed at Prabhadevi Chowk / Temple Gate (exact 1.82m height!)
  spawnStaticNPC(ASSETS.ipsOfficer, -9.2, 0.26, -15, Math.PI / 3);
}

function createFallbackLandmark(type, size) {
  const g = new THREE.Group();
  if (type === 'temple') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
    base.position.y = 3;
    const dome = new THREE.Mesh(new THREE.ConeGeometry(5, 8, 8), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
    dome.position.y = 10;
    g.add(base, dome);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(size * 0.9, size, size * 0.8), new THREE.MeshStandardMaterial({ color: 0x0ea5e9 }));
    box.position.y = size / 2;
    g.add(box);
  }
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
  interactables.push({
    type: 'food',
    label,
    pos: new THREE.Vector3(x + 1.5, y, z),
    action: () => {
      if (playerState.cash >= 60) {
        playerState.cash -= 60;
        playerState.hp = Math.min(100, playerState.hp + 35);
        updateHUDStats();
        showToast('Street food enjoyed! +35 HP');
      } else {
        showToast('Not enough ₹!');
      }
    }
  });
}

/* ============================================================
   7. 3D IN-HAND IPHONE PROP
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
   8. PLAYER CHARACTER (indian_man.glb — True 1.76m Height)
   ============================================================ */
const playerState = {
  group: new THREE.Group(),
  mixer: null,
  actions: {},
  hasRealWalk: false,
  hasRealRun: false,
  currentAnim: null,
  bones: {},
  baseBoneRot: new Map(),
  walkPhase: 0,
  pos: new THREE.Vector3(8.5, 0.26, 12),
  yaw: 0,
  mode: 'foot',
  vehicle: null,
  cash: 2500,
  hp: 100
};

function createFallbackHuman(shirtColor = 0x3b82f6) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.72, 6, 12), new THREE.MeshStandardMaterial({ color: shirtColor }));
  body.position.y = 0.92;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), new THREE.MeshStandardMaterial({ color: 0xc68642 }));
  head.position.y = 1.55;
  g.add(body, head);
  return g;
}

function stripRootXZMotion(clip) {
  const cleaned = clip.clone();
  cleaned.tracks = cleaned.tracks.map((track) => {
    if (/\.position$/i.test(track.name) && /(hips|pelvis|root)/i.test(track.name)) {
      const t = track.clone();
      const vals = t.values;
      const x0 = vals[0], z0 = vals[2];
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = x0;
        vals[i + 2] = z0;
      }
      return t;
    }
    return track;
  });
  return cleaned;
}

function cacheProceduralBones(root) {
  const b = playerState.bones;
  root.traverse((n) => {
    if (!n.isBone) return;
    const nm = n.name.toLowerCase();
    const isLeft = /left|_l\b|\.l\b|mixamorigleft/.test(nm);
    const isRight = /right|_r\b|\.r\b|mixamorigright/.test(nm);
    if (!b.lThigh && isLeft && /(upleg|thigh)/.test(nm)) b.lThigh = n;
    if (!b.rThigh && isRight && /(upleg|thigh)/.test(nm)) b.rThigh = n;
    if (!b.lCalf && isLeft && /(calf|shin|\bleg\b)/.test(nm) && !/upleg/.test(nm)) b.lCalf = n;
    if (!b.rCalf && isRight && /(calf|shin|\bleg\b)/.test(nm) && !/upleg/.test(nm)) b.rCalf = n;
    if (!b.lArm && isLeft && /(upperarm|\barm\b)/.test(nm) && !/forearm/.test(nm)) b.lArm = n;
    if (!b.rArm && isRight && /(upperarm|\barm\b)/.test(nm) && !/forearm/.test(nm)) b.rArm = n;
  });
  Object.values(b).forEach((bone) => {
    if (bone) playerState.baseBoneRot.set(bone, bone.rotation.clone());
  });
}

function initPlayer() {
  const fallback = createFallbackHuman(0xf59e0b);
  playerState.group.add(fallback);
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
      const walkClip = clips.find((c) => /walk|strut|march/i.test(c.name) && !/run|idle|turn|back/i.test(c.name))
                    || clips.find((c) => /walk/i.test(c.name));
      const runClip  = clips.find((c) => /run|sprint|jog|dash/i.test(c.name));

      const makeAction = (clip) => {
        const a = playerState.mixer.clipAction(stripRootXZMotion(clip));
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = false;
        return a;
      };

      playerState.actions.idle = makeAction(idleClip);
      if (walkClip) {
        playerState.actions.walk = makeAction(walkClip);
        playerState.hasRealWalk = true;
      }
      if (runClip) {
        playerState.actions.run = makeAction(runClip);
        playerState.hasRealRun = true;
      } else if (walkClip) {
        playerState.actions.run = playerState.actions.walk;
        playerState.hasRealRun = true;
      }

      // Apply frame 0 of idle pose BEFORE measuring height so feet touch ground cleanly
      playPlayerAnim('idle');
      playerState.mixer.update(0.01);
    } else {
      logAsset('🎞️ No clips in indian_man.glb — procedural walk active');
    }

    const model = normalizeModel(gltf.scene, 1.76, 'height', 0);
    playerState.group.add(model);
    cacheProceduralBones(gltf.scene);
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
  next.setEffectiveTimeScale(name === 'run' && playerState.actions.run === playerState.actions.walk ? 1.45 : 1.0);
  next.setEffectiveWeight(1);
  next.reset().play();

  if (prev) prev.crossFadeTo(next, 0.2, false);
  playerState.currentAnim = name;
}

function applyProceduralWalk(dt, moveMag, sprinting) {
  const b = playerState.bones;
  if (moveMag > 0.08) {
    playerState.walkPhase += dt * (sprinting ? 13.5 : 8.5);
    const amp = sprinting ? 0.65 : 0.42;
    const s = Math.sin(playerState.walkPhase);

    if (b.lThigh && b.rThigh) {
      b.lThigh.rotation.x = playerState.baseBoneRot.get(b.lThigh).x + s * amp;
      b.rThigh.rotation.x = playerState.baseBoneRot.get(b.rThigh).x - s * amp;
      if (b.lCalf && b.rCalf) {
        b.lCalf.rotation.x = playerState.baseBoneRot.get(b.lCalf).x + Math.max(0, -s) * amp * 1.1;
        b.rCalf.rotation.x = playerState.baseBoneRot.get(b.rCalf).x + Math.max(0, s) * amp * 1.1;
      }
      if (b.lArm && b.rArm) {
        b.lArm.rotation.x = playerState.baseBoneRot.get(b.lArm).x - s * amp * 0.7;
        b.rArm.rotation.x = playerState.baseBoneRot.get(b.rArm).x + s * amp * 0.7;
      }
    }
    playerState.group.position.y = playerState.pos.y + Math.abs(Math.sin(playerState.walkPhase)) * (sprinting ? 0.08 : 0.045);
  } else {
    Object.values(b).forEach((bone) => {
      if (!bone) return;
      const base = playerState.baseBoneRot.get(bone);
      bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, base.x, Math.min(1, dt * 10));
    });
    playerState.group.position.y = playerState.pos.y;
  }
}

/* ============================================================
   9. DRIVABLE VEHICLES + SAFE WHEELS + SUSPENSION BOUNCE
   ============================================================ */
const vehicles = [];

function createFallbackVehicle(cfg) {
  const g = new THREE.Group();
  const w = cfg.length * 0.44;
  const h = cfg.audio === '2stroke' ? 1.55 : cfg.audio === 'diesel' ? 2.5 : 1.5;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h * 0.55, cfg.length),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.45, metalness: 0.25 })
  );
  body.position.y = 0.45 + h * 0.27;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.9, h * 0.42, cfg.length * 0.62),
    new THREE.MeshStandardMaterial({ color: cfg.audio === '2stroke' ? 0x111827 : cfg.color })
  );
  roof.position.set(0, 0.45 + h * 0.72, -cfg.length * 0.06);
  roof.castShadow = true;
  g.add(roof);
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

function spawnVehicle(key, x, z, yaw = 0, isAI = false) {
  const cfg = ASSETS.vehicles[key] || ASSETS.vehicles.auto;
  const group = new THREE.Group();
  group.rotation.order = 'YXZ'; // Allows clean local pitch on speed-breakers!
  group.position.set(x, 0.08, z);
  group.rotation.y = yaw;

  const fallback = createFallbackVehicle(cfg);
  group.add(fallback);
  scene.add(group);

  const halfExtents = new CANNON.Vec3(cfg.length * 0.23, 0.75, cfg.length * 0.48);
  const body = new CANNON.Body({
    mass: isAI ? 0 : 900,
    shape: new CANNON.Box(halfExtents),
    position: new CANNON.Vec3(x, 0.85, z),
    linearDamping: 0.55,
    angularDamping: 0.92
  });
  body.fixedRotation = true;
  body.updateMassProperties();
  world.addBody(body);

  const v = {
    key, cfg, group, body,
    speed: 0, yaw, isAI,
    bounceY: 0, bounceVel: 0,
    pitch: 0, pitchVel: 0,
    lastBumpTime: 0,
    wheels: [], frontWheels: []
  };
  vehicles.push(v);

  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    group.remove(fallback);
    const cloned = gltf.scene.clone(true);
    const norm = normalizeModel(cloned, cfg.length, 'length', cfg.modelYaw || 0);
    group.add(norm);

    const detected = detectSafeWheels(norm, cfg.length);
    v.wheels = detected.wheels;
    v.frontWheels = detected.frontWheels;
  });

  return v;
}

function spawnStarterFleet() {
  // Parked cleanly in driving lanes near spawn (not clipping the sidewalk)
  spawnVehicle('auto',     3.8, 12, 0,       false);
  spawnVehicle('scorpio',  3.8, 22, 0,       false);
  spawnVehicle('truck',   -3.8, 24, Math.PI, false);

  // AI Traffic cruising city roads in proper lanes
  const aiSpecs = [
    { type: 'auto',    x: -44.5, z: -20, yaw: 0 },
    { type: 'scorpio', x:  44.5, z:  10, yaw: Math.PI },
    { type: 'auto',    x: -10,   z: -44.5, yaw: Math.PI / 2 },
    { type: 'truck',   x:  15,   z:  51.5, yaw: Math.PI / 2 },
    { type: 'scorpio', x: -51.5, z:  30, yaw: Math.PI },
    { type: 'auto',    x:  51.5, z: -30, yaw: 0 }
  ];
  aiSpecs.forEach((s) => spawnVehicle(s.type, s.x, s.z, s.yaw, true));
}

/* ============================================================
   10. AI PEDESTRIANS & STATIC IPS OFFICER (REALISTIC PROPORTIONS)
   ============================================================ */
const pedestrians = [];
const npcMixers = [];

function spawnStaticNPC(cfg, x, y, z, yaw) {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.rotation.y = yaw;
  const fb = createFallbackHuman(0x92400e);
  holder.add(fb);
  scene.add(holder);

  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    holder.remove(fb);
    holder.add(normalizeModel(gltf.scene.clone(true), cfg.height, 'height'));
  });
}

function spawnPedestrians() {
  const colors = [0xec4899, 0x10b981, 0x6366f1];
  const crowdList = [...ASSETS.npcs, ...ASSETS.npcs];

  crowdList.forEach((cfg, i) => {
    const road = roadCoords[1 + (i % 3)];
    const x = road + (i % 2 === 0 ? 8.5 : -8.5);
    const z = -62 + i * 24;

    const group = new THREE.Group();
    group.position.set(x, 0.26, z);
    const fb = createFallbackHuman(colors[i % colors.length]);
    group.add(fb);
    scene.add(group);

    const ped = {
      group,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.45 + (i % 3) * 0.22,
      baseY: 0.26,
      phase: i * 1.4,
      hasAnim: false
    };
    pedestrians.push(ped);

    loadGLBQueued(cfg.file).then((gltf) => {
      if (!gltf) return;
      group.remove(fb);
      const clone = SkeletonUtils.clone(gltf.scene);

      if (gltf.animations && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(clone);
        const clip = gltf.animations.find((c) => /walk/i.test(c.name)) || gltf.animations[0];
        mixer.clipAction(stripRootXZMotion(clip)).play();
        mixer.update(0.01);
        npcMixers.push(mixer);
        ped.hasAnim = true;
      }

      group.add(normalizeModel(clone, cfg.height, 'height'));
    });
  });
}

/* ============================================================
   11. INPUT SYSTEM (WASD + Touch Joystick, Pedals & Drag Camera)
   ============================================================ */
const input = { forward: 0, right: 0, sprint: false, gas: false, brake: false, left: false, rightBtn: false };
const keys = {};

let camYaw = 0;
let dragPointerId = null;
let lastDragX = 0;

canvas.addEventListener('pointerdown', (e) => {
  audio.init();
  dragPointerId = e.pointerId;
  lastDragX = e.clientX;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragPointerId) return;
  const dx = e.clientX - lastDragX;
  lastDragX = e.clientX;
  camYaw -= dx * 0.0065;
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
  e.stopPropagation();
  audio.init();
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
document.getElementById('btn-time').addEventListener('click', cycleTimeOfDay);

document.querySelectorAll('.phone-app[data-spawn]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.spawn;
    if (!ASSETS.vehicles[type]) { showToast('Model not uploaded yet'); return; }
    const basePos = playerState.mode === 'driving' ? playerState.vehicle.group.position : playerState.pos;
    const v = spawnVehicle(type, basePos.x + 4.5, basePos.z + 4.5, playerState.yaw, false);
    showToast(`${v.cfg.name} delivered nearby!`);
    togglePhone(false);
  });
});

document.getElementById('btn-tp-temple')?.addEventListener('click', () => {
  if (playerState.mode === 'driving') exitVehicle();
  playerState.pos.set(-7.5, 0.26, -24);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Shree Siddhivinayak Temple Gate');
  togglePhone(false);
});

document.getElementById('btn-tp-bhel')?.addEventListener('click', () => {
  if (playerState.mode === 'driving') exitVehicle();
  playerState.pos.set(14, 0.26, -15);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Mumbai Medical & Bhelpuri Lane');
  togglePhone(false);
});

/* ============================================================
   12. GTA ENTER/EXIT VEHICLE & INTERACTIONS
   ============================================================ */
function findNearestVehicle(maxDist = 5.5) {
  let best = null, bestD = maxDist;
  for (const v of vehicles) {
    const d = playerState.pos.distanceTo(v.group.position);
    if (d < bestD) { bestD = d; best = v; }
  }
  return best;
}

function findNearestInteractable(maxDist = 4.2) {
  for (const item of interactables) {
    if (playerState.pos.distanceTo(item.pos) < maxDist) return item;
  }
  return null;
}

function enterVehicle(v) {
  v.isAI = false;
  v.body.mass = 900;
  v.body.updateMassProperties();
  playerState.mode = 'driving';
  playerState.vehicle = v;
  playerState.group.visible = false;
  camYaw = v.yaw;
  updateControlsUI();
  showToast(`Driving ${v.cfg.name}`);
}

function exitVehicle() {
  const v = playerState.vehicle;
  if (!v) return;
  const sideOffset = new THREE.Vector3(-2.4, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw);
  playerState.pos.set(v.group.position.x + sideOffset.x, 0.26, v.group.position.z + sideOffset.z);
  playerState.yaw = v.yaw;
  camYaw = v.yaw;
  playerState.group.position.copy(playerState.pos);
  playerState.group.visible = true;
  playerState.mode = 'foot';
  playerState.vehicle = null;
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
  audio.honk(playerState.mode === 'driving' && playerState.vehicle.cfg.audio === 'diesel');
}

function updateControlsUI() {
  const driving = playerState.mode === 'driving';
  document.getElementById('joystick-base').style.display = driving ? 'none' : 'flex';
  document.getElementById('steer-pad').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-gas').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-brake').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-horn').style.display = driving ? 'flex' : 'none';
  document.getElementById('btn-sprint').style.display = driving ? 'none' : 'flex';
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
  toastTimer = setTimeout(() => {
    pill.style.display = 'none';
    toastTimer = null;
  }, 2400);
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

let timeState = 0;
function cycleTimeOfDay() {
  timeState = (timeState + 1) % 3;
  const presets = [
    { label: 'DAY',    bg: 0x87ceeb, sun: 2.1, hemi: 1.15, amb: 0.55, color: 0xfffbeb },
    { label: 'SUNSET', bg: 0xf97316, sun: 1.5, hemi: 0.70, amb: 0.35, color: 0xfdba74 },
    { label: 'NIGHT',  bg: 0x0b1120, sun: 0.45, hemi: 0.40, amb: 0.25, color: 0x93c5fd }
  ];
  const p = presets[timeState];
  document.getElementById('btn-time').textContent = p.label;
  scene.background.setHex(p.bg);
  scene.fog.color.setHex(p.bg);
  sunLight.intensity = p.sun;
  sunLight.color.setHex(p.color);
  hemiLight.intensity = p.hemi;
  ambientLight.intensity = p.amb;
}

/* ============================================================
   13. LIVE RADAR MINIMAP + DYNAMIC MUMBAI ZONE LABELS
   ============================================================ */
const miniCanvas = document.getElementById('minimap');
const mCtx = miniCanvas.getContext('2d');
const zoneLabelEl = document.getElementById('zone-label');

function drawMinimap() {
  const w = miniCanvas.width, h = miniCanvas.height;
  mCtx.fillStyle = '#0f172a';
  mCtx.fillRect(0, 0, w, h);

  const refPos = playerState.mode === 'driving' ? playerState.vehicle.group.position : playerState.pos;
  const scale = 0.72;
  const toMini = (wx, wz) => ({ x: w / 2 + (wx - refPos.x) * scale, y: h / 2 + (wz - refPos.z) * scale });

  // Dynamic Mumbai neighborhood name
  if (Math.hypot(refPos.x + 24, refPos.z + 24) < 28) zoneLabelEl.textContent = 'SIDDHIVINAYAK TEMPLE';
  else if (refPos.x > 0 && refPos.z < 0) zoneLabelEl.textContent = 'DADAR MARKET';
  else if (refPos.x > 0 && refPos.z >= 0) zoneLabelEl.textContent = 'MUMBAI CENTRAL';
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
    const p = toMini(v.group.position.x, v.group.position.z);
    mCtx.fillStyle = v.key === 'auto' ? '#facc15' : '#38bdf8';
    mCtx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  });

  mCtx.fillStyle = '#4ade80';
  mCtx.beginPath();
  mCtx.arc(w / 2, h / 2, 4, 0, Math.PI * 2);
  mCtx.fill();
}

/* ============================================================
   14. MAIN SIMULATION LOOP
   ============================================================ */
let playerMoveMag = 0;

function updatePlayerFoot(dt) {
  const fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0) + input.forward;
  const right = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0) + input.right;
  const sprinting = Boolean(keys['shift'] || input.sprint);

  playerMoveMag = Math.min(1, Math.hypot(fwd, right));
  if (playerMoveMag > 0.08) {
    const moveX = Math.sin(camYaw) * fwd - Math.cos(camYaw) * right;
    const moveZ = Math.cos(camYaw) * fwd + Math.sin(camYaw) * right;
    const targetYaw = Math.atan2(moveX, moveZ);

    let diff = targetYaw - playerState.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    playerState.yaw += diff * Math.min(1, dt * 12);

    const speed = (sprinting ? 8.2 : 4.2) * playerMoveMag;
    const nextX = playerState.pos.x + Math.sin(targetYaw) * speed * dt;
    const nextZ = playerState.pos.z + Math.cos(targetYaw) * speed * dt;

    const blocked = staticColliders.some(
      (c) => Math.abs(nextX - c.x) < c.w / 2 + 0.5 && Math.abs(nextZ - c.z) < c.d / 2 + 0.5
    );
    if (!blocked) {
      playerState.pos.x = THREE.MathUtils.clamp(nextX, -HALF_CITY - 6, HALF_CITY + 6);
      playerState.pos.z = THREE.MathUtils.clamp(nextZ, -HALF_CITY - 6, HALF_CITY + 6);
    }

    if (playerState.hasRealWalk) {
      playPlayerAnim(sprinting ? 'run' : 'walk');
    }
  } else if (playerState.actions.idle) {
    playPlayerAnim('idle');
  }

  playerState.group.position.copy(playerState.pos);
  playerState.group.rotation.y = playerState.yaw;

  if (!playerState.hasRealWalk) {
    applyProceduralWalk(dt, playerMoveMag, sprinting);
  }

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

  if (gas) v.speed += v.cfg.accel * dt;
  else if (brk) v.speed -= v.cfg.accel * 1.15 * dt;
  else v.speed *= Math.pow(0.18, dt);

  v.speed = THREE.MathUtils.clamp(v.speed, -v.cfg.maxSpeed * 0.4, v.cfg.maxSpeed);

  if (Math.abs(v.speed) > 0.35) {
    const dirSign = v.speed >= 0 ? 1 : -1;
    v.yaw += steerIn * v.cfg.turn * dt * dirSign * Math.min(1, Math.abs(v.speed) / 6);
  }

  v.body.velocity.set(Math.sin(v.yaw) * v.speed, v.body.velocity.y, Math.cos(v.yaw) * v.speed);
  v.body.position.x = THREE.MathUtils.clamp(v.body.position.x, -HALF_CITY - 6, HALF_CITY + 6);
  v.body.position.z = THREE.MathUtils.clamp(v.body.position.z, -HALF_CITY - 6, HALF_CITY + 6);

  // Speed-breaker suspension bounce physics
  if (Math.abs(v.speed) > 2.0 && elapsed - v.lastBumpTime > 0.45) {
    for (const sb of speedBreakers) {
      if (Math.abs(v.body.position.x - sb.x) < sb.hw && Math.abs(v.body.position.z - sb.z) < sb.hd) {
        v.bounceVel += Math.min(3.2, Math.abs(v.speed) * 0.16);
        v.pitchVel -= Math.min(1.6, Math.abs(v.speed) * 0.08);
        v.lastBumpTime = elapsed;
        break;
      }
    }
  }
  v.bounceVel += (-85 * v.bounceY - 10 * v.bounceVel) * dt;
  v.bounceY = Math.max(0, v.bounceY + v.bounceVel * dt);
  v.pitchVel += (-70 * v.pitch - 9 * v.pitchVel) * dt;
  v.pitch += v.pitchVel * dt;

  v.group.position.set(v.body.position.x, 0.08 + v.bounceY, v.body.position.z);
  v.group.rotation.y = v.yaw;
  v.group.rotation.x = v.pitch;
  playerState.pos.copy(v.group.position);

  if (dragPointerId === null) {
    let diff = v.yaw - camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    camYaw += diff * Math.min(1, dt * 4.5);
  }

  v.wheels.forEach((w) => { w.rotation.x += v.speed * dt * 1.4; });
  v.frontWheels.forEach((fw) => { fw.rotation.y = steerIn * 0.38; });

  document.getElementById('speed-val').textContent = Math.round(Math.abs(v.speed) * 3.6);
  audio.updateEngine(Math.abs(v.speed) / v.cfg.maxSpeed, 'driving', v.cfg.audio);
}

function updateAITraffic(dt) {
  const playerTarget = playerState.mode === 'driving' ? playerState.vehicle.group.position : playerState.pos;

  for (const v of vehicles) {
    if (!v.isAI) continue;

    const forwardVec = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
    const toPlayer = new THREE.Vector3().subVectors(playerTarget, v.group.position);
    const playerAhead = toPlayer.length() < 11 && forwardVec.dot(toPlayer.normalize()) > 0.72;

    let carAhead = false;
    for (const other of vehicles) {
      if (other === v) continue;
      const diff = new THREE.Vector3().subVectors(other.group.position, v.group.position);
      if (diff.length() < 10 && forwardVec.dot(diff.normalize()) > 0.8) { carAhead = true; break; }
    }

    const targetSpeed = (playerAhead || carAhead) ? 0 : 9.5;
    v.speed = THREE.MathUtils.lerp(v.speed, targetSpeed, dt * 3.5);
    v.group.position.x += Math.sin(v.yaw) * v.speed * dt;
    v.group.position.z += Math.cos(v.yaw) * v.speed * dt;

    if (v.group.position.x > HALF_CITY) v.group.position.x = -HALF_CITY;
    if (v.group.position.x < -HALF_CITY) v.group.position.x = HALF_CITY;
    if (v.group.position.z > HALF_CITY) v.group.position.z = -HALF_CITY;
    if (v.group.position.z < -HALF_CITY) v.group.position.z = HALF_CITY;

    v.body.position.set(v.group.position.x, 0.85, v.group.position.z);
    v.wheels.forEach((w) => { w.rotation.x += v.speed * dt * 1.4; });
  }
}

function updatePedestrians(dt, elapsed) {
  for (const p of pedestrians) {
    p.group.position.z += p.dir * p.speed * dt;
    if (p.group.position.z > HALF_CITY - 6) p.dir = -1;
    if (p.group.position.z < -HALF_CITY + 6) p.dir = 1;
    p.group.rotation.y = p.dir > 0 ? 0 : Math.PI;
    if (!p.hasAnim) {
      p.group.position.y = p.baseY + Math.abs(Math.sin(elapsed * 6 + p.phase)) * 0.06;
    }
  }
}

function updateCamera(dt) {
  const driving = playerState.mode === 'driving';
  const target = driving ? playerState.vehicle.group.position : playerState.pos;

  const dists = driving ? [8.5, 13.5, 4.8] : [5.8, 9.8, 3.6];
  const heights = driving ? [4.0, 6.6, 2.2] : [2.8, 5.0, 1.9];
  const dist = dists[camMode];
  const height = heights[camMode];

  const desiredPos = new THREE.Vector3(
    target.x - Math.sin(camYaw) * dist,
    target.y + height,
    target.z - Math.cos(camYaw) * dist
  );

  camera.position.lerp(desiredPos, Math.min(1, dt * 7));
  camera.lookAt(target.x, target.y + (driving ? 1.4 : 1.3), target.z);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  world.step(1 / 60, dt, 3);

  // Run player mixer during real clips or while standing idle
  if (playerState.mixer && (playerState.hasRealWalk || playerMoveMag <= 0.08)) {
    playerState.mixer.update(dt);
  }
  npcMixers.forEach((m) => m.update(dt));
  if (phone3D.visible) phone3D.rotation.y = 0.35 + Math.sin(elapsed * 2) * 0.15;

  // Blink road diversion warning beacons
  const beaconOn = Math.floor(elapsed * 2.5) % 2 === 0;
  blinkingBeacons.forEach((b) => { b.material.color.setHex(beaconOn ? 0xf59e0b : 0x451a03); });

  if (playerState.mode === 'foot') {
    updatePlayerFoot(dt);
    audio.updateEngine(0, 'foot', '2stroke');
  } else {
    updateDriving(dt, elapsed);
  }

  updateAITraffic(dt);
  updatePedestrians(dt, elapsed);
  updateCamera(dt);
  drawMinimap();

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

buildCityBase();
initPlayer();
spawnStarterFleet();
spawnPedestrians();
updateControlsUI();
updateHUDStats();
animate();