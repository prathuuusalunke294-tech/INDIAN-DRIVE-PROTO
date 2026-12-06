import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as CANNON from 'cannon-es';

// ============================================================
// QUICK CONFIG
// ============================================================
const AUTO_PATHS = [
  './models/autorikshaw_-_indian_tuk_tuk.glb',
  './autorikshaw_-_indian_tuk_tuk.glb',
];
const PLAYER_GLB_PATH = ''; // Optional: drop a Mixamo .glb path here later
const FLIP_MODEL_180 = true;
const GAS_FORCE = -1400;
const REVERSE_FORCE = 900;

const ROAD_CENTERS = [-60, 0, 60];
const BLOCK_CENTERS = [-90, -30, 30, 90];
const WORLD_LIMIT = 112;

// ============================================================
// 1. RENDERER & GOLDEN-HOUR INDIAN SKY
// ============================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2b880);
scene.fog = new THREE.FogExp2(0xf2b880, 0.0072);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 240);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffe9c7, 0x4b3a29, 1.25));
const sun = new THREE.DirectionalLight(0xffd28a, 2.0);
sun.position.set(55, 80, 35);
scene.add(sun);

// ============================================================
// 2. PROCEDURAL INDIAN TEXTURES (ZERO EXTERNAL IMAGES)
// ============================================================
function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d2f33';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = 35 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Subtle road wear streaks
  ctx.fillStyle = 'rgba(20,20,22,0.22)';
  ctx.fillRect(42, 0, 32, 256);
  ctx.fillRect(182, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 40);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f4c430' : '#181818';
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeIndianBuildingMaterial(wallHex, shopTitle, boardBg, boardFg, shutterHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');

  // Weathered plaster wall
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 550; i++) {
    ctx.fillStyle = `rgba(60,45,30,${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 8 + Math.random() * 14, 10 + Math.random() * 24);
  }

  // Monsoon streak under parapet
  const grad = ctx.createLinearGradient(0, 0, 0, 48);
  grad.addColorStop(0, 'rgba(30,24,18,0.42)');
  grad.addColorStop(1, 'rgba(30,24,18,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 48);

  // Upper apartment floors: windows, grills & balconies
  for (let floor = 0; floor < 3; floor++) {
    const y = 52 + floor * 102;
    // Concrete ledge / chhajja overhang
    ctx.fillStyle = 'rgba(20,18,16,0.25)';
    ctx.fillRect(10, y + 62, 236, 10);
    ctx.fillStyle = '#d9d2c5';
    ctx.fillRect(10, y + 58, 236, 6);

    for (let col = 0; col < 3; col++) {
      const x = 22 + col * 78;
      // Window interior
      ctx.fillStyle = floor === 1 && col === 1 ? '#5c4b2c' : '#262b36';
      ctx.fillRect(x, y, 56, 50);
      // Window frame & iron grill bars
      ctx.strokeStyle = '#3b2f2f';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, 56, 50);
      ctx.lineWidth = 1.5;
      for (let g = 1; g <= 3; g++) {
        ctx.beginPath();
        ctx.moveTo(x + g * 14, y);
        ctx.lineTo(x + g * 14, y + 50);
        ctx.stroke();
      }
      // Occasional AC outdoor unit
      if (floor === 2 && col === 2) {
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(x + 4, y + 52, 30, 18);
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.arc(x + 15, y + 61, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Ground floor shop signboard
  ctx.fillStyle = boardBg;
  ctx.fillRect(10, 362, 236, 36);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 364, 232, 32);
  ctx.fillStyle = boardFg;
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopTitle, 128, 381);

  // Shop front: half-open shutter + warm lit counter
  ctx.fillStyle = '#2b2016';
  ctx.fillRect(18, 404, 220, 108);
  // Warm shop light inside
  ctx.fillStyle = '#f8c86a';
  ctx.fillRect(26, 444, 118, 64);
  // Corrugated metal shutter on right & top
  ctx.fillStyle = shutterHex;
  ctx.fillRect(22, 404, 126, 40);
  ctx.fillRect(154, 404, 80, 106);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let sy = 408; sy < 508; sy += 7) {
    if (sy < 444) ctx.fillRect(22, sy, 126, 2);
    ctx.fillRect(154, sy, 80, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 });
}

const buildingMaterials = [
  makeIndianBuildingMaterial('#e3c99b', 'SHARMA CHAI & SNACKS', '#d62828', '#fff3b0', '#5a6b7c'),
  makeIndianBuildingMaterial('#c9866b', 'BHARAT KIRANA STORE', '#1d3557', '#f1faee', '#4f6d7a'),
  makeIndianBuildingMaterial('#b8c7be', 'MUMBAI MEDICAL', '#0077b6', '#ffffff', '#6c757d'),
  makeIndianBuildingMaterial('#e0c382', 'GANESH SWEETS', '#e76f51', '#fff8dc', '#5c5470'),
  makeIndianBuildingMaterial('#c7b8a1', 'SHREE AUTO GARAGE', '#2b2d42', '#ffd166', '#4a5759'),
  makeIndianBuildingMaterial('#d6a88f', 'ROYAL BAKERY & TEA', '#2a9d8f', '#ffffff', '#52616b'),
];

// ============================================================
// 3. PHYSICS WORLD & INDIAN CITY GRID
// ============================================================
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.25;

// Solid Box ground (cannon-es wheel rays require Box, not Plane)
const groundBody = new CANNON.Body({
  mass: 0,
  shape: new CANNON.Box(new CANNON.Vec3(220, 1, 220)),
  position: new CANNON.Vec3(0, -1, 0),
});
groundBody.updateAABB();
world.addBody(groundBody);

const groundMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(440, 440),
  new THREE.MeshStandardMaterial({ color: 0x625749, roughness: 0.96 })
);
groundMesh.rotation.x = -Math.PI / 2;
scene.add(groundMesh);

// Roads (3 N-S + 3 E-W roads forming intersections)
const asphaltMat = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture(), roughness: 0.86 });
const asphaltMatEW = asphaltMat.clone();
ROAD_CENTERS.forEach((coord) => {
  const nsRoad = new THREE.Mesh(new THREE.PlaneGeometry(14, 240), asphaltMat);
  nsRoad.rotation.x = -Math.PI / 2;
  nsRoad.position.set(coord, 0.02, 0);
  scene.add(nsRoad);

  const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(240, 14), asphaltMatEW);
  ewRoad.rotation.x = -Math.PI / 2;
  ewRoad.position.set(0, 0.025, coord);
  scene.add(ewRoad);
});

// Dashed lane markings (1 InstancedMesh draw call)
const dummy = new THREE.Object3D();
const dashTransforms = [];
ROAD_CENTERS.forEach((rc) => {
  for (let p = -108; p <= 108; p += 8) {
    if (ROAD_CENTERS.some((c) => Math.abs(p - c) < 9)) continue; // Clear intersections
    dashTransforms.push({ x: rc, z: p, rotY: 0 });
    dashTransforms.push({ x: p, z: rc, rotY: Math.PI / 2 });
  }
});
const dashes = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.24, 3.0),
  new THREE.MeshBasicMaterial({ color: 0xf1f1f1 }),
  dashTransforms.length
);
dashTransforms.forEach((d, i) => {
  dummy.position.set(d.x, 0.04, d.z);
  dummy.rotation.set(-Math.PI / 2, 0, d.rotY);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  dashes.setMatrixAt(i, dummy.matrix);
});
scene.add(dashes);

// Speed-breakers (Yellow-black bumps with real physics bounce)
const speedBreakerSpots = [
  { x: 0, z: -20, rotY: 0 },
  { x: 0, z: 20, rotY: 0 },
  { x: -20, z: 0, rotY: Math.PI / 2 },
  { x: 20, z: 0, rotY: Math.PI / 2 },
  { x: -60, z: -20, rotY: 0 },
  { x: 60, z: 20, rotY: 0 },
];
const breakerMat = new THREE.MeshStandardMaterial({ map: makeStripeTexture(), roughness: 0.7 });
const breakers = new THREE.InstancedMesh(
  new THREE.BoxGeometry(13.4, 0.14, 1.3),
  breakerMat,
  speedBreakerSpots.length
);
speedBreakerSpots.forEach((sb, i) => {
  dummy.position.set(sb.x, 0.05, sb.z);
  dummy.rotation.set(0, sb.rotY, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  breakers.setMatrixAt(i, dummy.matrix);

  // Smooth low Box collider so auto suspension bounces without snagging
  const isEW = sb.rotY !== 0;
  const halfX = isEW ? 0.65 : 6.7;
  const halfZ = isEW ? 6.7 : 0.65;
  const sbBody = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(halfX, 0.06, halfZ)),
    position: new CANNON.Vec3(sb.x, 0.03, sb.z),
  });
  sbBody.updateAABB();
  world.addBody(sbBody);
});
scene.add(breakers);

// ============================================================
// 4. CITY BLOCKS: FOOTPATHS, TEXTURED SHOPS, TANKS, LIGHTS, TREES
// ============================================================
const buildingColliders = []; // Used by walking player AABB collision
const minimapBlocks = [];

const footpaths = new THREE.InstancedMesh(
  new THREE.BoxGeometry(45, 0.16, 45),
  new THREE.MeshStandardMaterial({ color: 0x9c9284, roughness: 0.92 }),
  BLOCK_CENTERS.length * BLOCK_CENTERS.length
);

const buildingBuckets = buildingMaterials.map(() => []);
const tankSpots = [];
const poleSpots = [];
const treeSpots = [];

let blockIdx = 0;
let seed = 1337;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

BLOCK_CENTERS.forEach((bx) => {
  BLOCK_CENTERS.forEach((bz) => {
    dummy.position.set(bx, 0.08, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    footpaths.setMatrixAt(blockIdx++, dummy.matrix);
    minimapBlocks.push({ x: bx, z: bz, size: 45 });

    // 4 shops/apartments per city block
    const subOffsets = [[-10.5, -10.5], [10.5, -10.5], [-10.5, 10.5], [10.5, 10.5]];
    subOffsets.forEach(([ox, oz]) => {
      const w = 13.5 + rand() * 3.5;
      const d = 13.5 + rand() * 3.5;
      const h = 10 + rand() * 11;
      const x = bx + ox;
      const z = bz + oz;
      const matIdx = Math.floor(rand() * buildingMaterials.length);
      buildingBuckets[matIdx].push({ x, y: h / 2 + 0.16, z, w, h, d });

      // Solid physics collider for auto & traffic
      const bBody = new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
        position: new CANNON.Vec3(x, h / 2 + 0.16, z),
      });
      bBody.updateAABB();
      world.addBody(bBody);
      buildingColliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

      // Rooftop blue Sintex-style water tank
      if (rand() > 0.3) {
        tankSpots.push({ x: x + (rand() - 0.5) * 4, y: h + 0.85, z: z + (rand() - 0.5) * 4 });
      }
    });

    // Streetlights & trees on block corners
    const corners = [[-21, -21], [21, -21], [-21, 21], [21, 21]];
    corners.forEach(([cx, cz], idx) => {
      if (idx % 2 === 0) poleSpots.push({ x: bx + cx, z: bz + cz });
      else treeSpots.push({ x: bx + cx, z: bz + cz });
    });
  });
});
scene.add(footpaths);

// Build 6 InstancedMeshes (all 64 detailed buildings in just 6 draw calls!)
const unitBox = new THREE.BoxGeometry(1, 1, 1);
buildingBuckets.forEach((items, matIdx) => {
  if (!items.length) return;
  const mesh = new THREE.InstancedMesh(unitBox, buildingMaterials[matIdx], items.length);
  items.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  scene.add(mesh);
});

// Rooftop water tanks (1 draw call)
const tanks = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.75, 0.75, 1.35, 10),
  new THREE.MeshStandardMaterial({ color: 0x1e6091, roughness: 0.45 }),
  tankSpots.length
);
tankSpots.forEach((t, i) => {
  dummy.position.set(t.x, t.y, t.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  tanks.setMatrixAt(i, dummy.matrix);
});
scene.add(tanks);

// Streetlight poles + warm lamps (2 draw calls)
const poles = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.09, 0.14, 6.2, 6),
  new THREE.MeshStandardMaterial({ color: 0x495057, metalness: 0.5, roughness: 0.6 }),
  poleSpots.length
);
const lamps = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.28, 6, 6),
  new THREE.MeshBasicMaterial({ color: 0xffe49e }),
  poleSpots.length
);
poleSpots.forEach((p, i) => {
  dummy.position.set(p.x, 3.2, p.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  poles.setMatrixAt(i, dummy.matrix);
  dummy.position.set(p.x, 6.3, p.z);
  dummy.updateMatrix();
  lamps.setMatrixAt(i, dummy.matrix);
});
scene.add(poles, lamps);

// Indian roadside trees (2 draw calls)
const trunks = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.18, 0.28, 2.8, 6),
  new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 }),
  treeSpots.length
);
const canopies = new THREE.InstancedMesh(
  new THREE.DodecahedronGeometry(2.1, 0),
  new THREE.MeshStandardMaterial({ color: 0x3a6b35, roughness: 0.9 }),
  treeSpots.length
);
treeSpots.forEach((t, i) => {
  dummy.position.set(t.x, 1.5, t.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);
  dummy.position.set(t.x, 3.8, t.z);
  dummy.scale.set(1, 0.85, 1);
  dummy.updateMatrix();
  canopies.setMatrixAt(i, dummy.matrix);
});
scene.add(trunks, canopies);

// Invisible perimeter walls so you can't drive off the map
const wallBounds = [
  [0, 5, WORLD_LIMIT + 3, 240, 10, 4],
  [0, 5, -WORLD_LIMIT - 3, 240, 10, 4],
  [WORLD_LIMIT + 3, 5, 0, 4, 10, 240],
  [-WORLD_LIMIT - 3, 5, 0, 4, 10, 240],
];
wallBounds.forEach(([x, y, z, w, h, d]) => {
  const wb = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
    position: new CANNON.Vec3(x, y, z),
  });
  wb.updateAABB();
  world.addBody(wb);
});

// ============================================================
// 5. PLAYER 3-WHEEL AUTO-RICKSHAW (PHYSICS + GLB)
// ============================================================
const chassisBody = new CANNON.Body({ mass: 380 });
chassisBody.addShape(
  new CANNON.Box(new CANNON.Vec3(0.65, 0.35, 1.25)),
  new CANNON.Vec3(0, 0.45, 0)
);
// Spawn in Indian left-hand lane heading straight toward speed-breaker & central chowk
chassisBody.position.set(3.4, 1.0, -38);
chassisBody.angularDamping = 0.45;
chassisBody.allowSleep = false;

const vehicle = new CANNON.RaycastVehicle({
  chassisBody,
  indexRightAxis: 0,
  indexUpAxis: 1,
  indexForwardAxis: 2,
});

const wheelOptions = {
  radius: 0.24,
  directionLocal: new CANNON.Vec3(0, -1, 0),
  suspensionStiffness: 34,
  suspensionRestLength: 0.28,
  frictionSlip: 2.6,
  dampingRelaxation: 2.6,
  dampingCompression: 4.2,
  maxSuspensionForce: 100000,
  rollInfluence: 0.03,
  axleLocal: new CANNON.Vec3(-1, 0, 0),
  maxSuspensionTravel: 0.24,
  customSlidingRotationalSpeed: -30,
  useCustomSlidingRotationalSpeed: true,
};

[
  [ 0.00, 0.10,  0.95],
  [ 0.58, 0.10, -0.82],
  [-0.58, 0.10, -0.82],
].forEach(([x, y, z]) => {
  vehicle.addWheel({ ...wheelOptions, chassisConnectionPointLocal: new CANNON.Vec3(x, y, z) });
});
vehicle.addToWorld(world);

const carVisual = new THREE.Group();
scene.add(carVisual);
const fallbackAuto = new THREE.Mesh(
  new THREE.BoxGeometry(1.3, 1.4, 2.5),
  new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.5 })
);
fallbackAuto.position.y = 0.55;
carVisual.add(fallbackAuto);

const wheelVisuals = [null, null, null];
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

function loadAutoModel(index = 0) {
  gltfLoader.load(
    AUTO_PATHS[index],
    (gltf) => {
      const model = gltf.scene;
      carVisual.clear();
      model.traverse((child) => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            m.transparent = false;
            m.depthWrite = true;
            m.needsUpdate = true;
          });
        }
      });

      if (FLIP_MODEL_180) model.rotation.y = Math.PI;
      scene.add(model);
      model.updateMatrixWorld(true);

      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const scale = 2.6 / Math.max(rawSize.x, rawSize.z);
      model.scale.multiplyScalar(scale);
      model.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box.min.y + 0.32;
      model.updateMatrixWorld(true);

      ['Wheel_F', 'Wheel_RL', 'Wheel_RR'].forEach((name, idx) => {
        const w = model.getObjectByName(name);
        if (!w) return;
        const wBox = new THREE.Box3().setFromObject(w);
        const wCenter = wBox.getCenter(new THREE.Vector3());
        const wSize = wBox.getSize(new THREE.Vector3());
        vehicle.wheelInfos[idx].radius = Math.max(0.15, wSize.y * 0.5);
        vehicle.wheelInfos[idx].chassisConnectionPointLocal.set(wCenter.x, wCenter.y + 0.18, wCenter.z);
        const pivot = new THREE.Group();
        pivot.position.copy(wCenter);
        scene.add(pivot);
        pivot.attach(w);
        wheelVisuals[idx] = pivot;
      });
      carVisual.add(model);
    },
    undefined,
    () => {
      if (index + 1 < AUTO_PATHS.length) loadAutoModel(index + 1);
    }
  );
}
loadAutoModel();

// ============================================================
// 6. AI INDIAN TRAFFIC (LEFT-HAND DRIVING + COLLISIONS)
// ============================================================
const trafficVehicles = [];
const trafficConfigs = [
  // axis 'z': dir +1 uses roadX + 3.4 (left lane), dir -1 uses roadX - 3.4
  { axis: 'z', road: 0,   dir: -1, pos: 30,  speed: 10.5, style: 'cab' },
  { axis: 'z', road: 0,   dir:  1, pos: 65,  speed: 9.0,  style: 'auto' },
  { axis: 'x', road: 0,   dir:  1, pos: -55, speed: 11.0, style: 'suv' },
  { axis: 'x', road: 0,   dir: -1, pos: 45,  speed: 9.5,  style: 'cab' },
  { axis: 'z', road: -60, dir:  1, pos: -40, speed: 10.0, style: 'suv' },
  { axis: 'z', road: 60,  dir: -1, pos: 20,  speed: 9.2,  style: 'auto' },
  { axis: 'x', road: -60, dir:  1, pos: 10,  speed: 10.8, style: 'cab' },
  { axis: 'x', road: 60,  dir: -1, pos: -20, speed: 9.8,  style: 'suv' },
];

function createTrafficMesh(style) {
  const g = new THREE.Group();
  if (style === 'auto') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.72, 2.35),
      new THREE.MeshStandardMaterial({ color: 0x1b6b3a, roughness: 0.5 })
    );
    body.position.y = 0.52;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.68, 1.85),
      new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.5 })
    );
    roof.position.set(0, 1.18, -0.1);
    g.add(body, roof);
  } else if (style === 'cab') {
    // Classic Mumbai Kaali-Peeli taxi
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 0.62, 3.7),
      new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.4, metalness: 0.25 })
    );
    lower.position.y = 0.48;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.56, 1.9),
      new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.45 })
    );
    top.position.set(0, 1.05, -0.15);
    g.add(lower, top);
  } else {
    // White Indian SUV
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.78, 4.1),
      new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.35, metalness: 0.2 })
    );
    lower.position.y = 0.58;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.68, 2.45),
      new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.25, metalness: 0.4 })
    );
    cabin.position.set(0, 1.28, -0.2);
    g.add(lower, cabin);
  }
  return g;
}

trafficConfigs.forEach((cfg) => {
  const mesh = createTrafficMesh(cfg.style);
  scene.add(mesh);

  const len = cfg.style === 'auto' ? 1.2 : 2.0;
  const wid = cfg.style === 'auto' ? 0.65 : 0.9;
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.KINEMATIC,
    shape: new CANNON.Box(new CANNON.Vec3(wid, 0.75, len)),
  });
  world.addBody(body);

  // Indian Left-Hand lane offset
  const lane = cfg.axis === 'z'
    ? (cfg.dir > 0 ? cfg.road + 3.4 : cfg.road - 3.4)
    : (cfg.dir > 0 ? cfg.road - 3.4 : cfg.road + 3.4);

  const yaw = cfg.axis === 'z'
    ? (cfg.dir > 0 ? 0 : Math.PI)
    : (cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2);

  trafficVehicles.push({ ...cfg, lane, yaw, curSpeed: cfg.speed, mesh, body });
});

// ============================================================
// 7. GTA-STYLE CHARACTER (WALKING + ENTER/EXIT AUTO)
// ============================================================
let gameMode = 'drive'; // 'drive' | 'walk'
const playerGroup = new THREE.Group();
playerGroup.visible = false;
scene.add(playerGroup);

// Procedural articulated Indian character (Kurta + Trousers)
const skinMat = new THREE.MeshStandardMaterial({ color: 0xb97a56, roughness: 0.8 });
const kurtaMat = new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.85 });
const pantMat = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.9 });
const hairMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 });

const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.24), kurtaMat);
torso.position.y = 1.12;
const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), skinMat);
head.position.y = 1.60;
const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
hair.position.y = 1.63;

const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.13);
armGeo.translate(0, -0.22, 0);
const leftArm = new THREE.Mesh(armGeo, kurtaMat);
leftArm.position.set(0.31, 1.38, 0);
const rightArm = new THREE.Mesh(armGeo, kurtaMat);
rightArm.position.set(-0.31, 1.38, 0);

const legGeo = new THREE.BoxGeometry(0.16, 0.72, 0.16);
legGeo.translate(0, -0.34, 0);
const leftLeg = new THREE.Mesh(legGeo, pantMat);
leftLeg.position.set(0.12, 0.80, 0);
const rightLeg = new THREE.Mesh(legGeo, pantMat);
rightLeg.position.set(-0.12, 0.80, 0);

const procChar = new THREE.Group();
procChar.add(torso, head, hair, leftArm, rightArm, leftLeg, rightLeg);
playerGroup.add(procChar);

if (PLAYER_GLB_PATH) {
  gltfLoader.load(PLAYER_GLB_PATH, (gltf) => {
    playerGroup.clear();
    const m = gltf.scene;
    const b = new THREE.Box3().setFromObject(m);
    const h = b.getSize(new THREE.Vector3()).y || 1.75;
    m.scale.multiplyScalar(1.75 / h);
    playerGroup.add(m);
  });
}

let playerYaw = 0;
let walkPhase = 0;

function collidesBuilding(x, z, r = 0.45) {
  if (Math.abs(x) > WORLD_LIMIT || Math.abs(z) > WORLD_LIMIT) return true;
  for (let i = 0; i < buildingColliders.length; i++) {
    const b = buildingColliders[i];
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return true;
  }
  return false;
}

const modeEl = document.getElementById('mode');
const actionBtn = document.getElementById('btn-action');
const hornBtn = document.getElementById('btn-horn');

function toggleDriveWalk() {
  initAudio();
  if (gameMode === 'drive') {
    // Exit auto onto left side
    const leftVec = new THREE.Vector3(1.85, 0, 0).applyQuaternion(carVisual.quaternion);
    let sx = chassisBody.position.x + leftVec.x;
    let sz = chassisBody.position.z + leftVec.z;
    if (collidesBuilding(sx, sz, 0.5)) {
      sx = chassisBody.position.x - leftVec.x;
      sz = chassisBody.position.z - leftVec.z;
    }
    playerGroup.position.set(sx, 0.05, sz);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(carVisual.quaternion);
    playerYaw = Math.atan2(fwd.x, fwd.z);
    playerGroup.rotation.y = playerYaw;
    playerGroup.visible = true;
    gameMode = 'walk';
    modeEl.textContent = 'WALK';
    hornBtn.style.display = 'none';
  } else {
    // Enter auto if nearby
    const dist = playerGroup.position.distanceTo(carVisual.position);
    if (dist <= 5.0) {
      playerGroup.visible = false;
      gameMode = 'drive';
      modeEl.textContent = 'AUTO';
      actionBtn.textContent = '🚶 EXIT';
      actionBtn.className = 'pill-btn ready';
      hornBtn.style.display = 'block';
    }
  }
}

// ============================================================
// 8. WEB AUDIO API: 2-STROKE ENGINE + INDIAN HORN
// ============================================================
let audioCtx = null;
let engineOsc = null;
let engineFilter = null;
let engineGain = null;
let putterLfo = null;
let hornGain = null;
let soundEnabled = true;

function initAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();

    // 2-stroke auto engine synth (rhythmic phut-phut-phut)
    engineOsc = audioCtx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;

    engineFilter = audioCtx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 210;

    const putterGain = audioCtx.createGain();
    putterGain.gain.value = 0.7;
    putterLfo = audioCtx.createOscillator();
    putterLfo.frequency.value = 16;
    const lfoDepth = audioCtx.createGain();
    lfoDepth.gain.value = 0.28;
    putterLfo.connect(lfoDepth);
    lfoDepth.connect(putterGain.gain);

    engineGain = audioCtx.createGain();
    engineGain.gain.value = 0.0;

    engineOsc.connect(engineFilter);
    engineFilter.connect(putterGain);
    putterGain.connect(engineGain);
    engineGain.connect(audioCtx.destination);
    engineOsc.start();
    putterLfo.start();

    // Dual-tone Indian horn (420Hz + 525Hz)
    const h1 = audioCtx.createOscillator();
    const h2 = audioCtx.createOscillator();
    h1.type = 'sawtooth'; h1.frequency.value = 420;
    h2.type = 'square';   h2.frequency.value = 525;
    const hFilter = audioCtx.createBiquadFilter();
    hFilter.type = 'bandpass';
    hFilter.frequency.value = 900;
    hornGain = audioCtx.createGain();
    hornGain.gain.value = 0;

    h1.connect(hFilter);
    h2.connect(hFilter);
    hFilter.connect(hornGain);
    hornGain.connect(audioCtx.destination);
    h1.start();
    h2.start();
  } catch (_) {}
}

function setHorn(on) {
  initAudio();
  if (!hornGain || !audioCtx) return;
  const target = on && soundEnabled ? 0.14 : 0;
  hornGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.015);
}

const soundBtn = document.getElementById('btn-sound');
soundBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  initAudio();
  soundEnabled = !soundEnabled;
  soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
  if (!soundEnabled && hornGain) hornGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.02);
});

// ============================================================
// 9. INPUTS (ANDROID TOUCH + KEYBOARD)
// ============================================================
const input = { gas: false, brake: false, left: false, right: false };

function bindTouch(id, key) {
  const el = document.getElementById(id);
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    initAudio();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    input[key] = true;
  });
  const stop = (e) => { e.preventDefault(); input[key] = false; };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
}
bindTouch('btn-gas', 'gas');
bindTouch('btn-brake', 'brake');
bindTouch('btn-left', 'left');
bindTouch('btn-right', 'right');

hornBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setHorn(true); });
hornBtn.addEventListener('pointerup', (e) => { e.preventDefault(); setHorn(false); });
hornBtn.addEventListener('pointercancel', () => setHorn(false));
actionBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleDriveWalk(); });

window.addEventListener('keydown', (e) => {
  initAudio();
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = true;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
  if (e.code === 'KeyH') setHorn(true);
  if (e.code === 'KeyF' || e.code === 'KeyE') toggleDriveWalk();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
  if (e.code === 'KeyH') setHorn(false);
});

// ============================================================
// 10. MINIMAP RADAR (0 WEBGL DRAW CALLS)
// ============================================================
const mapCtx = document.getElementById('minimap').getContext('2d');
function drawMinimap() {
  const S = 104;
  const scale = S / 240;
  const toMap = (v) => (v + 120) * scale;

  mapCtx.clearRect(0, 0, S, S);
  mapCtx.fillStyle = '#141923';
  mapCtx.fillRect(0, 0, S, S);

  // Roads
  mapCtx.fillStyle = '#394150';
  ROAD_CENTERS.forEach((rc) => {
    const p = toMap(rc);
    mapCtx.fillRect(p - 3, 0, 6, S);
    mapCtx.fillRect(0, p - 3, S, 6);
  });

  // Blocks
  mapCtx.fillStyle = '#252d3d';
  minimapBlocks.forEach((b) => {
    const half = (b.size * scale) / 2;
    mapCtx.fillRect(toMap(b.x) - half, toMap(b.z) - half, half * 2, half * 2);
  });

  // AI traffic dots
  mapCtx.fillStyle = '#e63946';
  trafficVehicles.forEach((tv) => {
    mapCtx.fillRect(toMap(tv.mesh.position.x) - 1.5, toMap(tv.mesh.position.z) - 1.5, 3, 3);
  });

  // Auto-rickshaw marker (yellow)
  mapCtx.fillStyle = '#ffd166';
  mapCtx.beginPath();
  mapCtx.arc(toMap(carVisual.position.x), toMap(carVisual.position.z), 3.5, 0, Math.PI * 2);
  mapCtx.fill();

  // Walking player marker (cyan)
  if (gameMode === 'walk') {
    mapCtx.fillStyle = '#2ec4b6';
    mapCtx.beginPath();
    mapCtx.arc(toMap(playerGroup.position.x), toMap(playerGroup.position.z), 3, 0, Math.PI * 2);
    mapCtx.fill();
  }
}

// ============================================================
// 11. MAIN GAME LOOP
// ============================================================
const speedEl = document.getElementById('speed');
const drawsEl = document.getElementById('draws');
const camOffsetDrive = new THREE.Vector3(0, 2.9, -6.0);
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // --- A. UPDATE PLAYER AUTO OR WALKING CHARACTER ---
  const speedMs = chassisBody.velocity.length();
  let shownSpeed = 0;

  if (gameMode === 'drive') {
    const maxSteer = Math.max(0.22, 0.58 - speedMs * 0.018);
    const steer = (input.left ? maxSteer : 0) - (input.right ? maxSteer : 0);
    vehicle.setSteeringValue(steer, 0);

    const engineForce = input.gas ? GAS_FORCE : (input.brake ? REVERSE_FORCE : 0);
    vehicle.applyEngineForce(engineForce, 1);
    vehicle.applyEngineForce(engineForce, 2);

    const brakeForce = (!input.gas && !input.brake && speedMs < 1.5) ? 14 : 0;
    for (let i = 0; i < 3; i++) vehicle.setBrake(brakeForce, i);
    shownSpeed = Math.round(speedMs * 3.6);
  } else {
    // Keep parked auto braked
    vehicle.setSteeringValue(0, 0);
    vehicle.applyEngineForce(0, 1);
    vehicle.applyEngineForce(0, 2);
    for (let i = 0; i < 3; i++) vehicle.setBrake(35, i);

    // Walking controls
    if (input.left) playerYaw += 2.6 * dt;
    if (input.right) playerYaw -= 2.6 * dt;
    playerGroup.rotation.y = playerYaw;

    const moveDir = (input.gas ? 1 : 0) - (input.brake ? 0.65 : 0);
    const walkSpeed = 5.4;
    if (moveDir !== 0) {
      const nx = playerGroup.position.x + Math.sin(playerYaw) * moveDir * walkSpeed * dt;
      const nz = playerGroup.position.z + Math.cos(playerYaw) * moveDir * walkSpeed * dt;
      // Slide cleanly along buildings & parked auto
      const hitAutoX = Math.hypot(nx - carVisual.position.x, playerGroup.position.z - carVisual.position.z) < 1.35;
      const hitAutoZ = Math.hypot(playerGroup.position.x - carVisual.position.x, nz - carVisual.position.z) < 1.35;
      if (!collidesBuilding(nx, playerGroup.position.z) && !hitAutoX) playerGroup.position.x = nx;
      if (!collidesBuilding(playerGroup.position.x, nz) && !hitAutoZ) playerGroup.position.z = nz;

      walkPhase += dt * 11;
      const swing = Math.sin(walkPhase) * 0.65;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.7;
      rightArm.rotation.x = swing * 0.7;
      shownSpeed = Math.round(Math.abs(moveDir) * walkSpeed * 3.6);
    } else {
      leftLeg.rotation.x *= 0.8;
      rightLeg.rotation.x *= 0.8;
      leftArm.rotation.x *= 0.8;
      rightArm.rotation.x *= 0.8;
    }

    // Update Enter Auto button state
    const distToAuto = playerGroup.position.distanceTo(carVisual.position);
    if (distToAuto <= 5.0) {
      actionBtn.textContent = '🛺 DRIVE';
      actionBtn.className = 'pill-btn ready';
    } else {
      actionBtn.textContent = `AUTO ${Math.round(distToAuto)}m`;
      actionBtn.className = 'pill-btn dim';
    }
  }

  // --- B. UPDATE AI TRAFFIC ---
  const focusPos = gameMode === 'drive' ? carVisual.position : playerGroup.position;
  trafficVehicles.forEach((tv) => {
    const x = tv.axis === 'z' ? tv.lane : tv.pos;
    const z = tv.axis === 'z' ? tv.pos : tv.lane;

    // Yield / brake if player is directly ahead in the same lane
    const dx = focusPos.x - x;
    const dz = focusPos.z - z;
    const ahead = tv.axis === 'z'
      ? (Math.abs(dx) < 2.6 && dz * tv.dir > 0 && dz * tv.dir < 11)
      : (Math.abs(dz) < 2.6 && dx * tv.dir > 0 && dx * tv.dir < 11);

    const targetSpd = ahead ? 0 : tv.speed;
    tv.curSpeed += (targetSpd - tv.curSpeed) * Math.min(1, dt * 5);
    tv.pos += tv.dir * tv.curSpeed * dt;
    if (tv.pos > 110) tv.pos = -110;
    if (tv.pos < -110) tv.pos = 110;

    const nx = tv.axis === 'z' ? tv.lane : tv.pos;
    const nz = tv.axis === 'z' ? tv.pos : tv.lane;
    tv.mesh.position.set(nx, 0.02, nz);
    tv.mesh.rotation.y = tv.yaw;
    tv.body.position.set(nx, 0.85, nz);
    tv.body.quaternion.setFromEuler(0, tv.yaw, 0);
  });

  // --- C. STEP PHYSICS & SYNC VISUALS ---
  world.step(1 / 60, dt, 3);

  carVisual.position.copy(chassisBody.position);
  carVisual.quaternion.copy(chassisBody.quaternion);

  for (let i = 0; i < vehicle.wheelInfos.length; i++) {
    vehicle.updateWheelTransform(i);
    if (wheelVisuals[i]) {
      const t = vehicle.wheelInfos[i].worldTransform;
      wheelVisuals[i].position.copy(t.position);
      wheelVisuals[i].quaternion.copy(t.quaternion);
    }
  }

  // --- D. UPDATE 2-STROKE ENGINE AUDIO ---
  if (audioCtx && engineOsc && engineGain) {
    const t = audioCtx.currentTime;
    if (!soundEnabled || gameMode === 'walk') {
      engineGain.gain.setTargetAtTime(0, t, 0.08);
    } else {
      const rev = Math.min(1, speedMs / 18) + (input.gas ? 0.25 : 0);
      engineOsc.frequency.setTargetAtTime(48 + rev * 68, t, 0.06);
      engineFilter.frequency.setTargetAtTime(180 + rev * 380, t, 0.06);
      putterLfo.frequency.setTargetAtTime(15 + rev * 26, t, 0.06);
      engineGain.gain.setTargetAtTime(0.055 + (input.gas ? 0.03 : 0), t, 0.06);
    }
  }

  // --- E. SMOOTH CHASE CAMERA ---
  if (gameMode === 'drive') {
    const desiredCam = camOffsetDrive.clone().applyQuaternion(carVisual.quaternion).add(carVisual.position);
    camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dt));
    camTarget.copy(carVisual.position).add(new THREE.Vector3(0, 0.95, 0));
  } else {
    const desiredCam = new THREE.Vector3(
      playerGroup.position.x - Math.sin(playerYaw) * 4.4,
      playerGroup.position.y + 2.4,
      playerGroup.position.z - Math.cos(playerYaw) * 4.4
    );
    camera.position.lerp(desiredCam, 1 - Math.exp(-8 * dt));
    camTarget.set(playerGroup.position.x, playerGroup.position.y + 1.35, playerGroup.position.z);
  }
  camera.lookAt(camTarget);

  renderer.render(scene, camera);
  drawMinimap();

  speedEl.textContent = shownSpeed;
  drawsEl.textContent = `Draws: ${renderer.info.render.calls} | Grip: ${vehicle.numWheelsOnGround}/3`;
}
animate(performance.now());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});