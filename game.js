import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as CANNON from 'cannon-es';

/* ============================================================
   1. ASSET MANIFEST — Exact match to INDIAN-DRIVE-PROTO/models/
   ============================================================ */
const ASSETS = {
  basePath: './models/',
  player: 'indian_man.glb',
  vehicles: {
    auto:    { file: 'autorikshaw_-_indian_tuk_tuk.glb', name: 'Auto-Rickshaw', length: 2.7, maxSpeed: 20, accel: 26, turn: 2.6, audio: '2stroke', color: 0xfacc15 },
    scorpio: { file: '2022_mahindra_scorpio-n.glb',      name: 'Scorpio-N',     length: 4.6, maxSpeed: 34, accel: 32, turn: 2.0, audio: 'suv',     color: 0x1e293b },
    truck:   { file: 'tata_truck.glb',                   name: 'Tata Truck',    length: 6.8, maxSpeed: 19, accel: 14, turn: 1.3, audio: 'diesel',  color: 0xd97706 }
  },
  landmarks: {
    temple:   { file: 'shree_siddhivinayak_ganapati_temple._mumbai.glb', size: 22 },
    bhelpuri: { file: 'bhelpuri_shop_by_ajay_indian_local_shop.glb',     size: 5.8 },
    thela:    { file: 'thela_street_food_stall.glb',                     size: 3.6 },
    iphone:   { file: 'apple_iphone_11_max_pro__free.glb',               size: 0.24 }
  },
  npcs: [
    { file: 'indian_woman_in_saree.glb',        height: 1.65 },
    { file: 'indian_teen_in_shorts_female.glb', height: 1.62 },
    { file: 'indian_football_fan.glb',          height: 1.76 }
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
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0x87ceeb, 0.0042);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 420);
scene.add(camera);
const clock = new THREE.Clock();

const hemiLight = new THREE.HemisphereLight(0xfff7ed, 0x334155, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.8);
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
   3. GLB LOADER QUEUE + DRACO + AUTO-NORMALIZATION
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
  if (el) el.innerHTML = assetLogLines.slice(-18).join('<br>');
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

function normalizeModel(object, targetMaxDim, fitAxis = 'max') {
  const wrapper = new THREE.Group();
  wrapper.add(object);
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let refDim = Math.max(size.x, size.y, size.z);
  if (fitAxis === 'height') refDim = size.y;
  if (fitAxis === 'length') refDim = Math.max(size.x, size.z);
  const scale = refDim > 0.0001 ? targetMaxDim / refDim : 1;

  object.scale.setScalar(scale);
  object.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  if (fitAxis === 'length' && size.x > size.z * 1.15) {
    object.rotation.y = Math.PI / 2;
  }

  object.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
    }
  });
  return wrapper;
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
   5. 16-BLOCK CITY GRID + TEMPLE, BHELPURI SHOP & THELA
   ============================================================ */
const GRID_COUNT = 4;
const BLOCK_SIZE = 34;
const ROAD_WIDTH = 14;
const CELL_STEP = BLOCK_SIZE + ROAD_WIDTH;
const CITY_SPAN = GRID_COUNT * CELL_STEP;
const HALF_CITY = CITY_SPAN / 2;

const staticColliders = [];
const interactables = [];
const roadCoords = [];

function addStaticBoxCollider(x, y, z, w, h, d) {
  const body = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
    position: new CANNON.Vec3(x, y, z)
  });
  world.addBody(body);
  staticColliders.push({ x, z, w, d });
}

function buildCityBase() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_SPAN + 120, CITY_SPAN + 120),
    new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const dashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (let i = 0; i <= GRID_COUNT; i++) {
    const pos = -HALF_CITY + i * CELL_STEP;
    roadCoords.push(pos);

    for (let s = -HALF_CITY; s < HALF_CITY; s += 8) {
      const dashH = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.25), dashMat);
      dashH.rotation.x = -Math.PI / 2;
      dashH.position.set(s + 2, 0.02, pos);
      scene.add(dashH);

      const dashV = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 3.6), dashMat);
      dashV.rotation.x = -Math.PI / 2;
      dashV.position.set(pos, 0.02, s + 2);
      scene.add(dashV);
    }
  }

  const facades = [0xf59e0b, 0xef4444, 0x38bdf8, 0xfde68a, 0xfb923c, 0xa7f3d0, 0xe2e8f0, 0xfda4af];
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });

  let blockIdx = 0;
  for (let gx = 0; gx < GRID_COUNT; gx++) {
    for (let gz = 0; gz < GRID_COUNT; gz++) {
      const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
      const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;

      const slab = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_SIZE, 0.26, BLOCK_SIZE), sidewalkMat);
      slab.position.set(cx, 0.13, cz);
      slab.receiveShadow = true;
      scene.add(slab);

      if (gx === 1 && gz === 1) {
        // Shree Siddhivinayak Temple Plaza
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(BLOCK_SIZE - 1, 0.34, BLOCK_SIZE - 1),
          new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
        );
        plaza.position.set(cx, 0.17, cz);
        plaza.receiveShadow = true;
        scene.add(plaza);
        spawnLandmark(ASSETS.landmarks.temple, cx, 0.34, cz, 0, 'temple');
        addStaticBoxCollider(cx, 6, cz, 16, 12, 16);
      } else {
        const bHeight = 8 + ((blockIdx * 7) % 14);
        const mainBldg = new THREE.Mesh(
          new THREE.BoxGeometry(14, bHeight, 14),
          new THREE.MeshStandardMaterial({ color: facades[blockIdx % facades.length], roughness: 0.78 })
        );
        mainBldg.position.set(cx - 5, bHeight / 2 + 0.26, cz - 5);
        mainBldg.castShadow = true;
        mainBldg.receiveShadow = true;
        scene.add(mainBldg);
        addStaticBoxCollider(cx - 5, bHeight / 2, cz - 5, 14, bHeight, 14);

        const tank = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.1, 1.8, 12),
          new THREE.MeshStandardMaterial({ color: 0x0f172a })
        );
        tank.position.set(cx - 5, bHeight + 1.1, cz - 5);
        scene.add(tank);

        // Place your uploaded Bhelpuri Shop & Street Food Thelas across central blocks
        if (gx === 2 && gz === 1) {
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx + 8, 0.26, cz + 8, -Math.PI / 2, 'shop');
          spawnFoodStall(cx + 12, 0.26, cz - 6, 'Eat Chaat & Vada Pav (+35 HP, ₹60)');
        } else if (gx === 1 && gz === 2) {
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx + 7, 0.26, cz + 7, Math.PI, 'shop');
        } else if (gx === 2 && gz === 2) {
          spawnFoodStall(cx - 11, 0.26, cz + 11, 'Eat Street Food (+35 HP, ₹60)');
          const sub = new THREE.Mesh(
            new THREE.BoxGeometry(11, 6, 10),
            new THREE.MeshStandardMaterial({ color: facades[(blockIdx + 2) % facades.length], roughness: 0.8 })
          );
          sub.position.set(cx + 8, 3.26, cz + 8);
          sub.castShadow = true;
          sub.receiveShadow = true;
          scene.add(sub);
          addStaticBoxCollider(cx + 8, 3, cz + 8, 11, 6, 10);
        } else {
          const sH = 5 + (blockIdx % 5);
          const sub = new THREE.Mesh(
            new THREE.BoxGeometry(11, sH, 10),
            new THREE.MeshStandardMaterial({ color: facades[(blockIdx + 3) % facades.length], roughness: 0.8 })
          );
          sub.position.set(cx + 8, sH / 2 + 0.26, cz + 8);
          sub.castShadow = true;
          sub.receiveShadow = true;
          scene.add(sub);
          addStaticBoxCollider(cx + 8, sH / 2, cz + 8, 11, sH, 10);
        }
      }

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 6.5, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155 })
      );
      pole.position.set(cx + BLOCK_SIZE / 2 - 1, 3.3, cz + BLOCK_SIZE / 2 - 1);
      scene.add(pole);

      blockIdx++;
    }
  }

  // Indian IPS Officer at Central Prabhadevi Chowk
  spawnStaticNPC(ASSETS.ipsOfficer, -11, 0.26, -11, Math.PI / 4);
}

function createFallbackLandmark(type, size) {
  const g = new THREE.Group();
  if (type === 'temple') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
    base.position.y = 3;
    const dome = new THREE.Mesh(new THREE.ConeGeometry(5, 8, 8), new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.4, roughness: 0.3 }));
    dome.position.y = 10;
    g.add(base, dome);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(size * 0.7, 3.2, size * 0.6), new THREE.MeshStandardMaterial({ color: 0x0ea5e9 }));
    box.position.y = 1.6;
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
    holder.add(normalizeModel(gltf.scene.clone(true), cfg.size, 'max'));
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
   6. 3D IN-HAND IPHONE PROP (apple_iphone_11_max_pro__free.glb)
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
   7. PLAYER CHARACTER (indian_man.glb + Idle / Walk / Run)
   ============================================================ */
const playerState = {
  group: new THREE.Group(),
  mixer: null,
  actions: {},
  currentAnim: null,
  pos: new THREE.Vector3(10, 0.26, 12),
  yaw: 0,
  mode: 'foot',
  vehicle: null,
  cash: 2500,
  hp: 100
};

function createFallbackHuman(shirtColor = 0x3b82f6) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 6, 12), new THREE.MeshStandardMaterial({ color: shirtColor }));
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), new THREE.MeshStandardMaterial({ color: 0xc68642 }));
  head.position.y = 1.56;
  g.add(body, head);
  return g;
}

function initPlayer() {
  const fallback = createFallbackHuman(0xf59e0b);
  playerState.group.add(fallback);
  playerState.group.position.copy(playerState.pos);
  scene.add(playerState.group);

  loadGLBQueued(ASSETS.player).then((gltf) => {
    if (!gltf) return;
    playerState.group.remove(fallback);
    const model = normalizeModel(gltf.scene, 1.76, 'height');
    playerState.group.add(model);

    if (gltf.animations && gltf.animations.length > 0) {
      playerState.mixer = new THREE.AnimationMixer(gltf.scene);
      const clips = gltf.animations;
      const findClip = (regex, idx) => clips.find((c) => regex.test(c.name)) || clips[idx] || clips[0];

      playerState.actions.idle = playerState.mixer.clipAction(findClip(/idle|stand|breath/i, 0));
      playerState.actions.walk = playerState.mixer.clipAction(findClip(/walk/i, 1));
      playerState.actions.run  = playerState.mixer.clipAction(findClip(/run|sprint|jog/i, 2));
      playPlayerAnim('idle');
    }
  });
}

function playPlayerAnim(name) {
  if (!playerState.mixer || playerState.currentAnim === name) return;
  const next = playerState.actions[name];
  if (!next) return;
  if (playerState.currentAnim && playerState.actions[playerState.currentAnim]) {
    playerState.actions[playerState.currentAnim].fadeOut(0.18);
  }
  next.reset().fadeIn(0.18).play();
  playerState.currentAnim = name;
}

/* ============================================================
   8. DRIVABLE VEHICLES (Auto-Rickshaw, Scorpio-N, Tata Truck)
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

function spawnVehicle(key, x, z, yaw = 0, isAI = false) {
  const cfg = ASSETS.vehicles[key] || ASSETS.vehicles.auto;
  const group = new THREE.Group();
  group.position.set(x, 0.1, z);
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
    key,
    cfg,
    group,
    body,
    speed: 0,
    yaw,
    isAI,
    wheels: [],
    frontWheels: []
  };
  vehicles.push(v);

  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    group.remove(fallback);
    const cloned = gltf.scene.clone(true);
    const norm = normalizeModel(cloned, cfg.length, 'length');
    group.add(norm);

    cloned.traverse((node) => {
      if (/wheel|tyre|tire|rim/i.test(node.name)) {
        v.wheels.push(node);
        if (/front|fr|fl|_f/i.test(node.name)) v.frontWheels.push(node);
      }
    });
  });

  return v;
}

function spawnStarterFleet() {
  // Parked starter fleet right near spawn
  spawnVehicle('auto',     6, 12, 0,       false);
  spawnVehicle('scorpio',  6, 22, 0,       false);
  spawnVehicle('truck',   -6, 26, Math.PI, false);

  // AI Traffic cruising city roads
  const aiTypes = ['auto', 'scorpio', 'auto', 'truck', 'scorpio', 'auto'];
  aiTypes.forEach((type, idx) => {
    const road = roadCoords[idx % roadCoords.length];
    const horizontal = idx % 2 === 0;
    const x = horizontal ? -HALF_CITY + 12 + idx * 18 : road + 3.2;
    const z = horizontal ? road + 3.2 : -HALF_CITY + 14 + idx * 16;
    const yaw = horizontal ? Math.PI / 2 : 0;
    spawnVehicle(type, x, z, yaw, true);
  });
}

/* ============================================================
   9. AI PEDESTRIANS & STATIC IPS OFFICER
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
  // Spawn 2 instances of each uploaded NPC across different sidewalks
  const crowdList = [...ASSETS.npcs, ...ASSETS.npcs];

  crowdList.forEach((cfg, i) => {
    const road = roadCoords[1 + (i % 3)];
    const x = road + (i % 2 === 0 ? 8.2 : -8.2);
    const z = -65 + i * 24;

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
      group.add(normalizeModel(clone, cfg.height, 'height'));
      if (gltf.animations && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(clone);
        mixer.clipAction(gltf.animations[0]).play();
        npcMixers.push(mixer);
        ped.hasAnim = true;
      }
    });
  });
}

/* ============================================================
   10. INPUT SYSTEM (Desktop WASD + Mobile Touch Joystick & Pedals)
   ============================================================ */
const input = { forward: 0, right: 0, sprint: false, gas: false, brake: false, left: false, rightBtn: false };
const keys = {};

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
  const on = (e) => { e.preventDefault(); audio.init(); input[prop] = true; el.classList.add('active'); };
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
  playerState.pos.set(-24, 0.26, -6);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Shree Siddhivinayak Temple');
  togglePhone(false);
});

document.getElementById('btn-tp-bhel')?.addEventListener('click', () => {
  if (playerState.mode === 'driving') exitVehicle();
  playerState.pos.set(36, 0.26, -12);
  playerState.group.position.copy(playerState.pos);
  showToast('Arrived at Bhelpuri & Street Food Corner');
  togglePhone(false);
});

/* ============================================================
   11. GTA ENTER/EXIT VEHICLE & INTERACTIONS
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
  updateControlsUI();
  showToast(`Driving ${v.cfg.name}`);
}

function exitVehicle() {
  const v = playerState.vehicle;
  if (!v) return;
  const sideOffset = new THREE.Vector3(-2.4, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw);
  playerState.pos.set(v.group.position.x + sideOffset.x, 0.26, v.group.position.z + sideOffset.z);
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
  if (playerState.mode === 'driving') {
    audio.honk(playerState.vehicle.cfg.audio === 'diesel');
  } else {
    audio.honk(false);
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
    { label: 'DAY',    bg: 0x87ceeb, sun: 1.8, hemi: 0.85, color: 0xfffbeb },
    { label: 'SUNSET', bg: 0xf97316, sun: 1.3, hemi: 0.55, color: 0xfdba74 },
    { label: 'NIGHT',  bg: 0x0b1120, sun: 0.35, hemi: 0.3, color: 0x93c5fd }
  ];
  const p = presets[timeState];
  document.getElementById('btn-time').textContent = p.label;
  scene.background.setHex(p.bg);
  scene.fog.color.setHex(p.bg);
  sunLight.intensity = p.sun;
  sunLight.color.setHex(p.color);
  hemiLight.intensity = p.hemi;
}

/* ============================================================
   12. LIVE RADAR MINIMAP
   ============================================================ */
const miniCanvas = document.getElementById('minimap');
const mCtx = miniCanvas.getContext('2d');

function drawMinimap() {
  const w = miniCanvas.width, h = miniCanvas.height;
  mCtx.fillStyle = '#0f172a';
  mCtx.fillRect(0, 0, w, h);

  const refPos = playerState.mode === 'driving' ? playerState.vehicle.group.position : playerState.pos;
  const scale = 0.72;
  const toMini = (wx, wz) => ({ x: w / 2 + (wx - refPos.x) * scale, y: h / 2 + (wz - refPos.z) * scale });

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
   13. MAIN SIMULATION LOOP
   ============================================================ */
function updatePlayerFoot(dt) {
  const fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0) + input.forward;
  const turn = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0) + input.right;
  const sprinting = Boolean(keys['shift'] || input.sprint);

  const mag = Math.min(1, Math.hypot(fwd, turn));
  if (mag > 0.08) {
    const moveAngle = Math.atan2(turn, -fwd);
    playerState.yaw = moveAngle;
    const speed = (sprinting ? 8.2 : 4.2) * mag;

    const nextX = playerState.pos.x + Math.sin(playerState.yaw) * speed * dt;
    const nextZ = playerState.pos.z + Math.cos(playerState.yaw) * speed * dt;

    const blocked = staticColliders.some(
      (c) => Math.abs(nextX - c.x) < c.w / 2 + 0.5 && Math.abs(nextZ - c.z) < c.d / 2 + 0.5
    );
    if (!blocked) {
      playerState.pos.x = THREE.MathUtils.clamp(nextX, -HALF_CITY - 6, HALF_CITY + 6);
      playerState.pos.z = THREE.MathUtils.clamp(nextZ, -HALF_CITY - 6, HALF_CITY + 6);
    }
    playPlayerAnim(sprinting ? 'run' : 'walk');
  } else {
    playPlayerAnim('idle');
  }

  playerState.group.position.copy(playerState.pos);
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

function updateDriving(dt) {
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

  v.group.position.set(v.body.position.x, 0.1, v.body.position.z);
  v.group.rotation.y = v.yaw;
  playerState.pos.copy(v.group.position);

  v.wheels.forEach((w) => { w.rotation.x += v.speed * dt * 1.4; });
  v.frontWheels.forEach((fw) => { fw.rotation.y = steerIn * 0.42; });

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
  const yaw = driving ? playerState.vehicle.yaw : 0;

  const dists = driving ? [8.5, 13.5, 4.8] : [6.2, 10.5, 3.8];
  const heights = driving ? [4.2, 6.8, 2.2] : [3.2, 5.4, 2.1];
  const dist = dists[camMode];
  const height = heights[camMode];

  const desiredPos = driving
    ? new THREE.Vector3(target.x - Math.sin(yaw) * dist, target.y + height, target.z - Math.cos(yaw) * dist)
    : new THREE.Vector3(target.x, target.y + height, target.z + dist);

  camera.position.lerp(desiredPos, Math.min(1, dt * 6));
  camera.lookAt(target.x, target.y + (driving ? 1.4 : 1.3), target.z);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  world.step(1 / 60, dt, 3);
  if (playerState.mixer) playerState.mixer.update(dt);
  npcMixers.forEach((m) => m.update(dt));
  if (phone3D.visible) phone3D.rotation.y = 0.35 + Math.sin(elapsed * 2) * 0.15;

  if (playerState.mode === 'foot') {
    updatePlayerFoot(dt);
    audio.updateEngine(0, 'foot', '2stroke');
  } else {
    updateDriving(dt);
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