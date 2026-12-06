import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as CANNON from 'cannon-es';

// ============================================================
// ASSET CONFIG — DROP YOUR OWN .GLB FILES HERE ANYTIME
// ============================================================
const ASSETS = {
  // Optional: download a rigged character from Mixamo/Sketchfab as .glb
  playerGLB: {
    paths: ['./models/player.glb', './player.glb'],
    height: 1.75,
    flip180: false,
  },
  // Each drivable vehicle auto-loads its .glb if found, or uses its built-in 3D model
  vehicles: [
    {
      id: 'auto', label: 'AUTO', icon: '🛺', type: 'auto',
      spawn: [3.4, -38, 0],
      paths: ['./models/autorikshaw_-_indian_tuk_tuk.glb', './autorikshaw_-_indian_tuk_tuk.glb'],
      flip180: true, length: 2.6, mass: 380, gasForce: -1400, revForce: 900,
      mapColor: '#ffd166',
    },
    {
      id: 'cab', label: 'CAB', icon: '🚕', type: 'cab',
      spawn: [-5.7, -26, 0],
      paths: ['./models/cab.glb'],
      flip180: false, length: 3.9, mass: 680, gasForce: -2100, revForce: 1300,
      mapColor: '#fbbf24',
    },
    {
      id: 'bike', label: 'BIKE', icon: '🏍️', type: 'bike',
      spawn: [5.7, -28, 0],
      paths: ['./models/bike.glb'],
      flip180: false, length: 2.1, mass: 220, gasForce: -1150, revForce: 550,
      mapColor: '#38bdf8',
    },
    {
      id: 'suv', label: 'SUV', icon: '🚙', type: 'suv',
      spawn: [5.7, -14, Math.PI],
      paths: ['./models/suv.glb'],
      flip180: false, length: 4.3, mass: 920, gasForce: -2800, revForce: 1650,
      mapColor: '#f8fafc',
    },
  ],
  // Add scanned Indian street props here, e.g.:
  // { path: './models/chai_tapri.glb', x: 9.6, z: -34, rotY: -Math.PI / 2, height: 2.8, solid: true }
  customProps: [],
};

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

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

// ============================================================
// 2. PROCEDURAL INDIAN TEXTURES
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
  ctx.fillStyle = 'rgba(20,20,22,0.22)';
  ctx.fillRect(42, 0, 32, 256);
  ctx.fillRect(182, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 40);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripeTexture(repeatX = 2) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f4c430' : '#181818';
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = fg;
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeIndianBuildingMaterial(wallHex, shopTitle, boardBg, boardFg, shutterHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 550; i++) {
    ctx.fillStyle = `rgba(60,45,30,${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 8 + Math.random() * 14, 10 + Math.random() * 24);
  }

  const grad = ctx.createLinearGradient(0, 0, 0, 48);
  grad.addColorStop(0, 'rgba(30,24,18,0.42)');
  grad.addColorStop(1, 'rgba(30,24,18,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 48);

  for (let floor = 0; floor < 3; floor++) {
    const y = 52 + floor * 102;
    ctx.fillStyle = 'rgba(20,18,16,0.25)';
    ctx.fillRect(10, y + 62, 236, 10);
    ctx.fillStyle = '#d9d2c5';
    ctx.fillRect(10, y + 58, 236, 6);

    for (let col = 0; col < 3; col++) {
      const x = 22 + col * 78;
      ctx.fillStyle = floor === 1 && col === 1 ? '#5c4b2c' : '#262b36';
      ctx.fillRect(x, y, 56, 50);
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

  ctx.fillStyle = '#2b2016';
  ctx.fillRect(18, 404, 220, 108);
  ctx.fillStyle = '#f8c86a';
  ctx.fillRect(26, 444, 118, 64);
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
// 3. PHYSICS WORLD, ROADS & COLLIDER HELPERS
// ============================================================
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.25;

const groundBody = new CANNON.Body({
  mass: 0,
  shape: new CANNON.Box(new CANNON.Vec3(220, 1, 220)),
  position: new CANNON.Vec3(0, -1, 0),
});
groundBody.updateAABB();
world.addBody(groundBody);

const staticColliders = []; // AABB colliders for walking player & NPCs
function addSolidBoxCollider(x, y, z, w, h, d) {
  const b = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
    position: new CANNON.Vec3(x, y, z),
  });
  b.updateAABB();
  world.addBody(b);
  staticColliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

const groundMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(440, 440),
  new THREE.MeshStandardMaterial({ color: 0x625749, roughness: 0.96 })
);
groundMesh.rotation.x = -Math.PI / 2;
scene.add(groundMesh);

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

// Dashed lane lines
const dummy = new THREE.Object3D();
const dashTransforms = [];
ROAD_CENTERS.forEach((rc) => {
  for (let p = -108; p <= 108; p += 8) {
    if (ROAD_CENTERS.some((c) => Math.abs(p - c) < 9)) continue;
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

// Speed-breakers (yellow-black bumps with real bounce)
const speedBreakerSpots = [
  { x: 0, z: -20, rotY: 0 },
  { x: 0, z: 20, rotY: 0 },
  { x: -20, z: 0, rotY: Math.PI / 2 },
  { x: 20, z: 0, rotY: Math.PI / 2 },
  { x: -60, z: -20, rotY: 0 },
  { x: 60, z: 20, rotY: 0 },
];
const breakerMat = new THREE.MeshStandardMaterial({ map: makeStripeTexture(2), roughness: 0.7 });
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

  const isEW = sb.rotY !== 0;
  const sbBody = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(isEW ? 0.65 : 6.7, 0.06, isEW ? 6.7 : 0.65)),
    position: new CANNON.Vec3(sb.x, 0.03, sb.z),
  });
  sbBody.updateAABB();
  world.addBody(sbBody);
});
scene.add(breakers);

// ============================================================
// 4. CITY BLOCKS, BUILDINGS, WATER TANKS, POLES & WIRES
// ============================================================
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

    const subOffsets = [[-10.5, -10.5], [10.5, -10.5], [-10.5, 10.5], [10.5, 10.5]];
    subOffsets.forEach(([ox, oz]) => {
      const w = 13.5 + rand() * 3.5;
      const d = 13.5 + rand() * 3.5;
      const h = 10 + rand() * 11;
      const x = bx + ox;
      const z = bz + oz;
      const matIdx = Math.floor(rand() * buildingMaterials.length);
      buildingBuckets[matIdx].push({ x, y: h / 2 + 0.16, z, w, h, d });
      addSolidBoxCollider(x, h / 2 + 0.16, z, w, h, d);

      if (rand() > 0.3) {
        tankSpots.push({ x: x + (rand() - 0.5) * 4, y: h + 0.85, z: z + (rand() - 0.5) * 4 });
      }
    });

    const corners = [[-21, -21], [21, -21], [-21, 21], [21, 21]];
    corners.forEach(([cx, cz], idx) => {
      if (idx % 2 === 0) poleSpots.push({ x: bx + cx, z: bz + cz });
      else treeSpots.push({ x: bx + cx, z: bz + cz });
    });
  });
});
scene.add(footpaths);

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

// Overhead sagging Indian electric wires along central avenues (1 draw call)
const wireVerts = [];
function addSagWire(x1, z1, x2, z2, y = 5.7, sag = 0.65) {
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const ax = x1 + (x2 - x1) * t0;
    const az = z1 + (z2 - z1) * t0;
    const ay = y - Math.sin(t0 * Math.PI) * sag;
    const bx = x1 + (x2 - x1) * t1;
    const bz = z1 + (z2 - z1) * t1;
    const by = y - Math.sin(t1 * Math.PI) * sag;
    wireVerts.push(ax, ay, az, bx, by, bz);
  }
}
for (let z = -51; z <= 30; z += 18) {
  addSagWire(-9, z, -9, z + 18, 5.8, 0.65);
  addSagWire(9, z, 9, z + 18, 5.8, 0.65);
  addSagWire(-9, z, 9, z, 5.95, 0.75);
}
const wireGeo = new THREE.BufferGeometry();
wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1b1b1b })));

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

// ============================================================
// 5. INDIAN ENVIRONMENTAL OBJECTS (CHAI TAPRIS, BUS STOPS, MANDIR, THELAS, DIVIDERS)
// ============================================================
const sharedMats = {
  wood: new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.9 }),
  tinRoof: new THREE.MeshStandardMaterial({ color: 0x7d8a96, metalness: 0.45, roughness: 0.55 }),
  tarpBlue: new THREE.MeshStandardMaterial({ color: 0x1d6fa5, roughness: 0.75 }),
  tarpOrange: new THREE.MeshStandardMaterial({ color: 0xe76f51, roughness: 0.75 }),
  bestRed: new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.45 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.5 }),
  saffron: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.75 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }),
  plasticRed: new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 }),
  dustbinGreen: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }),
  dividerMat: new THREE.MeshStandardMaterial({ map: makeStripeTexture(4), roughness: 0.85 }),
  chaiSign: new THREE.MeshBasicMaterial({ map: makeSignTexture('CHAI TAPRI', '#d62828', '#ffe066') }),
  bestSign: new THREE.MeshBasicMaterial({ map: makeSignTexture('BEST BUS STOP', '#b91c1c', '#ffffff') }),
};

// A. Yellow-Black Concrete Road Dividers (median along straight stretches)
const dividerSpots = [
  { x: 0, z: -38, rotY: 0, len: 14 },
  { x: 0, z: 38, rotY: 0, len: 14 },
  { x: -38, z: 0, rotY: Math.PI / 2, len: 14 },
  { x: 38, z: 0, rotY: Math.PI / 2, len: 14 },
];
const dividers = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.55, 0.58, 14),
  sharedMats.dividerMat,
  dividerSpots.length
);
dividerSpots.forEach((d, i) => {
  dummy.position.set(d.x, 0.29, d.z);
  dummy.rotation.set(0, d.rotY, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  dividers.setMatrixAt(i, dummy.matrix);
  const isEW = d.rotY !== 0;
  addSolidBoxCollider(d.x, 0.29, d.z, isEW ? d.len : 0.6, 0.6, isEW ? 0.6 : d.len);
});
scene.add(dividers);

// B. Chai Tapri Stalls (with tin awning, counter, warm bulb & plastic stools)
function buildChaiTapri(x, z, rotY) {
  const g = new THREE.Group();
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 2.4), sharedMats.wood);
  counter.position.set(0, 0.5, 0);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.1, 2.4), sharedMats.tarpBlue);
  backWall.position.set(0.65, 1.05, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 2.8), sharedMats.tinRoof);
  roof.position.set(-0.05, 2.22, 0);
  roof.rotation.z = 0.14;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.45), sharedMats.chaiSign);
  sign.position.set(-1.02, 2.02, 0);
  sign.rotation.y = -Math.PI / 2;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  bulb.position.set(-0.6, 1.95, 0);

  // 2 red plastic stools beside the tapri
  const stoolGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.45, 8);
  const s1 = new THREE.Mesh(stoolGeo, sharedMats.plasticRed);
  s1.position.set(-0.7, 0.22, 1.65);
  const s2 = new THREE.Mesh(stoolGeo, sharedMats.plasticRed);
  s2.position.set(-0.7, 0.22, -1.65);

  g.add(counter, backWall, roof, sign, bulb, s1, s2);
  g.position.set(x, 0.16, z);
  g.rotation.y = rotY;
  scene.add(g);
  addSolidBoxCollider(x, 1.1, z, 1.8, 2.2, 2.6);
}
buildChaiTapri(9.6, -34, 0);
buildChaiTapri(-9.6, 26, Math.PI);

// C. BEST-Style Red Bus Stops
function buildBusStop(x, z, rotY) {
  const g = new THREE.Group();
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 4.2), sharedMats.bestRed);
  roof.position.set(0, 2.45, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 4.0), sharedMats.bestRed);
  back.position.set(0.75, 1.25, 0);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 3.2), sharedMats.steel);
  bench.position.set(0.35, 0.55, 0);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.48), sharedMats.bestSign);
  sign.position.set(-0.86, 2.45, 0);
  sign.rotation.y = -Math.PI / 2;

  [-1.85, 1.85].forEach((pz) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.45, 6), sharedMats.steel);
    post.position.set(0.7, 1.22, pz);
    g.add(post);
  });

  g.add(roof, back, bench, sign);
  g.position.set(x, 0.16, z);
  g.rotation.y = rotY;
  scene.add(g);
  const isEW = Math.abs(Math.sin(rotY)) > 0.5;
  addSolidBoxCollider(x, 1.2, z, isEW ? 4.2 : 1.7, 2.4, isEW ? 1.7 : 4.2);
}
buildBusStop(9.6, -15, 0);
buildBusStop(-9.6, 15, Math.PI);
buildBusStop(16, -9.6, -Math.PI / 2);

// D. Roadside Chhota Mandir (Saffron & Cream Shrine at Central Chowk)
function buildRoadsideMandir(x, z) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.35, 2.5), sharedMats.cream);
  base.position.y = 0.17;
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.9, 2.0), sharedMats.cream);
  walls.position.y = 1.25;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.25, 2.15), sharedMats.saffron);
  trim.position.y = 2.25;
  const shikhara = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.0, 4), sharedMats.saffron);
  shikhara.position.y = 3.35;
  shikhara.rotation.y = Math.PI / 4;
  const kalash = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.3 }));
  kalash.position.y = 4.42;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), sharedMats.steel);
  pole.position.set(0, 4.95, 0);
  const flag = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 3), sharedMats.saffron);
  flag.position.set(0.32, 5.25, 0);
  flag.rotation.z = -Math.PI / 2;
  g.add(base, walls, trim, shikhara, kalash, pole, flag);
  g.position.set(x, 0.16, z);
  scene.add(g);
  addSolidBoxCollider(x, 1.5, z, 2.6, 3.0, 2.6);
}
buildRoadsideMandir(9.6, 15);

// E. Roadside Fruit & Vegetable Thelas (Handcarts)
function buildThela(x, z, rotY) {
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 2.1), sharedMats.wood);
  bed.position.y = 0.82;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 2.25), sharedMats.tarpOrange);
  canopy.position.y = 2.05;
  const produce1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.8 }));
  produce1.position.set(0, 1.05, -0.5);
  const produce2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 }));
  produce2.position.set(0, 1.05, 0.35);
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  [[-0.6, -0.65], [0.6, -0.65], [-0.6, 0.65], [0.6, 0.65]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, sharedMats.steel);
    w.position.set(wx, 0.35, wz);
    g.add(w);
  });
  g.add(bed, canopy, produce1, produce2);
  g.position.set(x, 0.16, z);
  g.rotation.y = rotY;
  scene.add(g);
  addSolidBoxCollider(x, 1.0, z, 1.4, 2.0, 2.2);
}
buildThela(-9.5, -24, 0);
buildThela(9.5, 29, Math.PI);
buildThela(-26, -9.5, Math.PI / 2);

// F. Municipal Green Dustbins (1 draw call)
const binSpots = [
  [9.2, -31], [9.2, -12], [-9.2, 12], [-9.2, -21],
  [9.2, 18], [13, -9.2], [-13, 9.2], [9.2, 32],
];
const bins = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.32, 0.26, 0.95, 8),
  sharedMats.dustbinGreen,
  binSpots.length
);
binSpots.forEach(([bx, bz], i) => {
  dummy.position.set(bx, 0.64, bz);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  bins.setMatrixAt(i, dummy.matrix);
});
scene.add(bins);

// G. Custom User-Added Environmental .glb Props (from ASSETS.customProps)
ASSETS.customProps.forEach((p) => {
  gltfLoader.load(p.path, (gltf) => {
    const m = gltf.scene;
    m.rotation.y = p.rotY || 0;
    const rawBox = new THREE.Box3().setFromObject(m);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const scale = (p.height || 2.5) / Math.max(0.01, rawSize.y);
    m.scale.multiplyScalar(scale);
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    const center = box.getCenter(new THREE.Vector3());
    m.position.set(p.x - center.x, 0.16 - box.min.y, p.z - center.z);
    scene.add(m);
    if (p.solid !== false) {
      const sz = box.getSize(new THREE.Vector3());
      addSolidBoxCollider(p.x, sz.y / 2 + 0.16, p.z, sz.x, sz.y, sz.z);
    }
  });
});

// Invisible perimeter walls
[
  [0, 5, WORLD_LIMIT + 3, 240, 10, 4],
  [0, 5, -WORLD_LIMIT - 3, 240, 10, 4],
  [WORLD_LIMIT + 3, 5, 0, 4, 10, 240],
  [-WORLD_LIMIT - 3, 5, 0, 4, 10, 240],
].forEach(([x, y, z, w, h, d]) => addSolidBoxCollider(x, y, z, w, h, d));

// ============================================================
// 6. MULTI-VEHICLE SYSTEM (AUTO, KAALI-PEELI CAB, BIKE, SUV)
// ============================================================
const drivableVehicles = [];

function createWheelMesh(radius, width) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 14),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 })
  );
  tire.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 10),
    new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.6, roughness: 0.35 })
  );
  rim.rotation.z = Math.PI / 2;
  // Spoke bar makes wheel spin clearly visible
  const spoke = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.04, radius * 1.0, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x3f3f46 })
  );
  g.add(tire, rim, spoke);
  return g;
}

function buildProceduralVehicle(type) {
  const g = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.18, metalness: 0.6 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });

  if (type === 'auto') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.65, 2.35), new THREE.MeshStandardMaterial({ color: 0x1b6b3a, roughness: 0.5 }));
    base.position.y = 0.35;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.85), new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.45 }));
    roof.position.set(0, 1.0, -0.1);
    g.add(base, roof);
  } else if (type === 'cab') {
    // Classic Mumbai Kaali-Peeli Premier/Hatchback Taxi
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 3.85), new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.38, metalness: 0.3 }));
    body.position.y = 0.28;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.58, 1.95), new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.42 }));
    cabin.position.set(0, 0.86, -0.15);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.44, 2.02), glassMat);
    wind.position.set(0, 0.84, -0.15);
    const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.2), headMat);
    taxiSign.position.set(0, 1.22, -0.05);
    [-0.58, 0.58].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), headMat);
      hl.position.set(lx, 0.35, 1.92);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), tailMat);
      tl.position.set(lx, 0.35, -1.92);
      g.add(hl, tl);
    });
    g.add(body, cabin, wind, taxiSign);
  } else if (type === 'suv') {
    // Bold Indian White SUV
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.78, 4.25), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.25 }));
    body.position.y = 0.38;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.68, 2.55), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }));
    cabin.position.set(0, 1.08, -0.25);
    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.46, 2.4), glassMat);
    windows.position.set(0, 1.06, -0.25);
    const grill = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.08), darkMat);
    grill.position.set(0, 0.44, 2.13);
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12), darkMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 0.58, -2.22);
    [-0.68, 0.68].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.08), headMat);
      hl.position.set(lx, 0.48, 2.13);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.08), tailMat);
      tl.position.set(lx, 0.56, -2.13);
      g.add(hl, tl);
    });
    g.add(body, cabin, windows, grill, spare);
  } else if (type === 'bike') {
    // Indian Neo-Retro Street Motorcycle (lean-ready inner group)
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.68), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.55 }));
    tank.position.set(0, 0.72, 0.16);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.72), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 }));
    seat.position.set(0, 0.64, -0.45);
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.48), new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.7, roughness: 0.4 }));
    engine.position.set(0, 0.36, 0.02);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.95, 8), new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.8, roughness: 0.3 }));
    exhaust.rotation.x = Math.PI / 2 - 0.12;
    exhaust.position.set(0.22, 0.26, -0.42);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.88, 6), new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.8 }));
    fork.rotation.x = -0.35;
    fork.position.set(0, 0.62, 0.58);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 6), darkMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.96, 0.44);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.84, 0.72);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), tailMat);
    tl.position.set(0, 0.66, -0.84);
    g.add(tank, seat, engine, exhaust, fork, bar, hl, tl);
  }
  return g;
}

function createDrivableVehicle(cfg) {
  const isAuto = cfg.type === 'auto';
  const isBike = cfg.type === 'bike';
  const isSUV = cfg.type === 'suv';

  const halfExtents = isBike
    ? new CANNON.Vec3(0.42, 0.32, 0.95)
    : isAuto
      ? new CANNON.Vec3(0.65, 0.35, 1.25)
      : isSUV
        ? new CANNON.Vec3(0.92, 0.42, 2.05)
        : new CANNON.Vec3(0.82, 0.36, 1.85);

  const chassisBody = new CANNON.Body({ mass: cfg.mass });
  chassisBody.addShape(new CANNON.Box(halfExtents), new CANNON.Vec3(0, 0.45, 0));
  chassisBody.position.set(cfg.spawn[0], 1.0, cfg.spawn[1]);
  chassisBody.quaternion.setFromEuler(0, cfg.spawn[2], 0);
  chassisBody.angularDamping = 0.45;
  chassisBody.allowSleep = false;

  const vehicle = new CANNON.RaycastVehicle({
    chassisBody,
    indexRightAxis: 0,
    indexUpAxis: 1,
    indexForwardAxis: 2,
  });

  const wRadius = isAuto ? 0.24 : isBike ? 0.30 : isSUV ? 0.40 : 0.34;
  const wheelOpts = {
    radius: wRadius,
    directionLocal: new CANNON.Vec3(0, -1, 0),
    suspensionStiffness: isSUV ? 38 : 34,
    suspensionRestLength: isSUV ? 0.34 : 0.28,
    frictionSlip: isBike ? 3.0 : 2.6,
    dampingRelaxation: 2.6,
    dampingCompression: 4.2,
    maxSuspensionForce: 100000,
    rollInfluence: isBike ? 0.01 : 0.03,
    axleLocal: new CANNON.Vec3(-1, 0, 0),
    maxSuspensionTravel: 0.25,
    customSlidingRotationalSpeed: -30,
    useCustomSlidingRotationalSpeed: true,
  };

  let coords;
  let steerIndices;
  let driveIndices;
  if (isAuto) {
    coords = [[0, 0.10, 0.95], [0.58, 0.10, -0.82], [-0.58, 0.10, -0.82]];
    steerIndices = [0];
    driveIndices = [1, 2];
  } else if (isBike) {
    // 4 narrow invisible physics wheels keep the motorcycle rock-steady without tipping over
    coords = [[0.38, 0.12, 0.72], [-0.38, 0.12, 0.72], [0.38, 0.12, -0.72], [-0.38, 0.12, -0.72]];
    steerIndices = [0, 1];
    driveIndices = [2, 3];
  } else if (isSUV) {
    coords = [[0.86, 0.12, 1.38], [-0.86, 0.12, 1.38], [0.86, 0.12, -1.32], [-0.86, 0.12, -1.32]];
    steerIndices = [0, 1];
    driveIndices = [2, 3];
  } else {
    coords = [[0.78, 0.10, 1.24], [-0.78, 0.10, 1.24], [0.78, 0.10, -1.20], [-0.78, 0.10, -1.20]];
    steerIndices = [0, 1];
    driveIndices = [2, 3];
  }

  coords.forEach(([x, y, z]) => {
    vehicle.addWheel({ ...wheelOpts, chassisConnectionPointLocal: new CANNON.Vec3(x, y, z) });
  });
  vehicle.addToWorld(world);

  const visual = new THREE.Group();
  const innerVisual = new THREE.Group();
  visual.add(innerVisual);
  innerVisual.add(buildProceduralVehicle(cfg.type));
  scene.add(visual);

  const wheelVisuals = [];
  let bikeWheels = null;

  if (isBike) {
    // Visual 2 wheels live inside innerVisual so they lean smoothly with the bike
    const fw = createWheelMesh(0.30, 0.13);
    fw.position.set(0, 0.0, 0.72);
    const rw = createWheelMesh(0.30, 0.15);
    rw.position.set(0, 0.0, -0.72);
    innerVisual.add(fw, rw);
    bikeWheels = { front: fw, rear: rw, spin: 0 };
  } else {
    const wWidth = isAuto ? 0.16 : isSUV ? 0.26 : 0.22;
    coords.forEach(() => {
      const wm = createWheelMesh(wRadius, wWidth);
      scene.add(wm);
      wheelVisuals.push(wm);
    });
  }

  const entry = {
    ...cfg,
    chassisBody,
    vehicle,
    visual,
    innerVisual,
    wheelVisuals,
    bikeWheels,
    steerIndices,
    driveIndices,
    wheelCount: coords.length,
    leanAngle: 0,
  };

  // Attempt optional .glb load (auto-replaces fallback procedural mesh)
  if (cfg.paths && cfg.paths.length) {
    const tryLoad = (idx = 0) => {
      gltfLoader.load(
        cfg.paths[idx],
        (gltf) => {
          const model = gltf.scene;
          innerVisual.clear();
          bikeWheels = null;
          entry.bikeWheels = null;

          // Clear fallback root wheels before attaching any separated GLB wheels
          entry.wheelVisuals.forEach((w) => { if (w) scene.remove(w); });
          entry.wheelVisuals = new Array(entry.wheelCount).fill(null);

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

          if (cfg.flip180) model.rotation.y = Math.PI;
          scene.add(model);
          model.updateMatrixWorld(true);

          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const scale = cfg.length / Math.max(0.01, rawSize.x, rawSize.z);
          model.scale.multiplyScalar(scale);
          model.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(model);
          const center = box.getCenter(new THREE.Vector3());
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= box.min.y + 0.32;
          model.updateMatrixWorld(true);

          const expectedNames = isAuto
            ? ['Wheel_F', 'Wheel_RL', 'Wheel_RR']
            : ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
          expectedNames.forEach((name, wIdx) => {
            const w = model.getObjectByName(name);
            if (!w || wIdx >= entry.wheelCount) return;
            const wBox = new THREE.Box3().setFromObject(w);
            const wCenter = wBox.getCenter(new THREE.Vector3());
            const wSize = wBox.getSize(new THREE.Vector3());
            vehicle.wheelInfos[wIdx].radius = Math.max(0.15, wSize.y * 0.5);
            vehicle.wheelInfos[wIdx].chassisConnectionPointLocal.set(wCenter.x, wCenter.y + 0.18, wCenter.z);
            const pivot = new THREE.Group();
            pivot.position.copy(wCenter);
            scene.add(pivot);
            pivot.attach(w);
            entry.wheelVisuals[wIdx] = pivot;
          });

          innerVisual.add(model);
        },
        undefined,
        () => {
          if (idx + 1 < cfg.paths.length) tryLoad(idx + 1);
        }
      );
    };
    tryLoad(0);
  }

  drivableVehicles.push(entry);
  return entry;
}

ASSETS.vehicles.forEach(createDrivableVehicle);
let activeVehicle = drivableVehicles[0]; // Start inside your Auto-Rickshaw

// ============================================================
// 7. AI INDIAN TRAFFIC (YIELDS TO ALL DRIVABLE VEHICLES)
// ============================================================
const trafficVehicles = [];
const trafficConfigs = [
  { axis: 'z', road: 0,   dir: -1, pos: 30,  speed: 10.5, style: 'cab' },
  { axis: 'z', road: 0,   dir:  1, pos: 65,  speed: 9.0,  style: 'auto' },
  { axis: 'x', road: 0,   dir:  1, pos: -55, speed: 11.0, style: 'suv' },
  { axis: 'x', road: 0,   dir: -1, pos: 45,  speed: 9.5,  style: 'cab' },
  { axis: 'z', road: -60, dir:  1, pos: -40, speed: 10.0, style: 'suv' },
  { axis: 'z', road: 60,  dir: -1, pos: 20,  speed: 9.2,  style: 'auto' },
  { axis: 'x', road: -60, dir:  1, pos: 10,  speed: 10.8, style: 'cab' },
  { axis: 'x', road: 60,  dir: -1, pos: -20, speed: 9.8,  style: 'suv' },
];

trafficConfigs.forEach((cfg) => {
  const mesh = buildProceduralVehicle(cfg.style);
  scene.add(mesh);
  const len = cfg.style === 'auto' ? 1.2 : 2.0;
  const wid = cfg.style === 'auto' ? 0.65 : 0.9;
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.KINEMATIC,
    shape: new CANNON.Box(new CANNON.Vec3(wid, 0.75, len)),
  });
  world.addBody(body);

  const lane = cfg.axis === 'z'
    ? (cfg.dir > 0 ? cfg.road + 3.4 : cfg.road - 3.4)
    : (cfg.dir > 0 ? cfg.road - 3.4 : cfg.road + 3.4);
  const yaw = cfg.axis === 'z'
    ? (cfg.dir > 0 ? 0 : Math.PI)
    : (cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2);

  trafficVehicles.push({ ...cfg, lane, yaw, curSpeed: cfg.speed, mesh, body });
});

// ============================================================
// 8. PLAYER CHARACTER & AMBIENT INDIAN NPC PEDESTRIANS
// ============================================================
function createHumanoid(shirtColor, pantColor, skinColor = 0xb97a56) {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.85 });
  const pantMat = new THREE.MeshStandardMaterial({ color: pantColor, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.24), shirtMat);
  torso.position.y = 1.12;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.25), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
  collar.position.set(0, 1.32, 0.01);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 10), skinMat);
  head.position.y = 1.60;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.162, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), darkMat);
  hair.position.y = 1.63;

  const armGeo = new THREE.BoxGeometry(0.125, 0.52, 0.125);
  armGeo.translate(0, -0.22, 0);
  const leftArm = new THREE.Mesh(armGeo, shirtMat);
  leftArm.position.set(0.31, 1.38, 0);
  const rightArm = new THREE.Mesh(armGeo, shirtMat);
  rightArm.position.set(-0.31, 1.38, 0);

  const legGeo = new THREE.BoxGeometry(0.155, 0.72, 0.155);
  legGeo.translate(0, -0.34, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantMat);
  leftLeg.position.set(0.12, 0.80, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantMat);
  rightLeg.position.set(-0.12, 0.80, 0);

  // Shoes
  const shoeGeo = new THREE.BoxGeometry(0.16, 0.1, 0.24);
  const lShoe = new THREE.Mesh(shoeGeo, darkMat);
  lShoe.position.set(0, -0.68, 0.04);
  leftLeg.add(lShoe);
  const rShoe = new THREE.Mesh(shoeGeo, darkMat);
  rShoe.position.set(0, -0.68, 0.04);
  rightLeg.add(rShoe);

  g.add(torso, collar, head, hair, leftArm, rightArm, leftLeg, rightLeg);
  return { group: g, leftArm, rightArm, leftLeg, rightLeg };
}

let gameMode = 'drive'; // 'drive' | 'walk'
const playerGroup = new THREE.Group();
playerGroup.visible = false;
scene.add(playerGroup);

const procPlayer = createHumanoid(0xe67e22, 0x1e293b);
playerGroup.add(procPlayer.group);

let playerMixer = null;
let playerIdleAction = null;
let playerWalkAction = null;
let usingPlayerGLB = false;

// Auto-load optional Mixamo / GLB Player Character with animations
function loadPlayerGLB(idx = 0) {
  const paths = ASSETS.playerGLB.paths;
  if (!paths || idx >= paths.length) return;
  gltfLoader.load(
    paths[idx],
    (gltf) => {
      const m = gltf.scene;
      if (ASSETS.playerGLB.flip180) m.rotation.y = Math.PI;
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      const scale = ASSETS.playerGLB.height / Math.max(0.01, size.y);
      m.scale.multiplyScalar(scale);
      m.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(m);
      m.position.y -= b2.min.y;

      playerGroup.clear();
      playerGroup.add(m);
      usingPlayerGLB = true;

      if (gltf.animations && gltf.animations.length) {
        playerMixer = new THREE.AnimationMixer(m);
        const walkClip = gltf.animations.find((a) => /walk|run/i.test(a.name)) || gltf.animations[0];
        const idleClip = gltf.animations.find((a) => /idle|stand/i.test(a.name)) || gltf.animations[0];
        playerWalkAction = playerMixer.clipAction(walkClip);
        playerIdleAction = playerMixer.clipAction(idleClip);
        playerIdleAction.play();
      }
    },
    undefined,
    () => loadPlayerGLB(idx + 1)
  );
}
loadPlayerGLB(0);

// Ambient walking Indian NPC pedestrians along footpaths
const npcs = [];
const npcConfigs = [
  { x: 7.9,  z: -32, axis: 'z', min: -46, max: -12, dir:  1, shirt: 0x0ea5e9, pant: 0x1e293b },
  { x: -7.9, z: -18, axis: 'z', min: -46, max: -12, dir: -1, shirt: 0xec4899, pant: 0x831843 },
  { x: 7.9,  z: 22,  axis: 'z', min: 12,  max: 46,  dir:  1, shirt: 0x22c55e, pant: 0x334155 },
  { x: -7.9, z: 34,  axis: 'z', min: 12,  max: 46,  dir: -1, shirt: 0xf59e0b, pant: 0x3f3f46 },
  { x: -24,  z: 7.9, axis: 'x', min: -46, max: -12, dir:  1, shirt: 0xa855f7, pant: 0x312e81 },
  { x: 24,   z: -7.9,axis: 'x', min: 12,  max: 46,  dir: -1, shirt: 0xef4444, pant: 0x1f2937 },
  { x: 28,   z: 7.9, axis: 'x', min: 12,  max: 46,  dir:  1, shirt: 0xfef08a, pant: 0x475569 },
  { x: -30,  z: -7.9,axis: 'x', min: -46, max: -12, dir: -1, shirt: 0x14b8a6, pant: 0x1e293b },
];
npcConfigs.forEach((c, idx) => {
  const h = createHumanoid(c.shirt, c.pant, idx % 2 === 0 ? 0xb97a56 : 0x9c6644);
  h.group.position.set(c.x, 0.16, c.z);
  scene.add(h.group);
  npcs.push({ ...c, ...h, speed: 1.45 + (idx % 3) * 0.25, phase: idx * 1.3 });
});

let playerYaw = 0;
let walkPhase = 0;

function collidesStatic(x, z, r = 0.45) {
  if (Math.abs(x) > WORLD_LIMIT || Math.abs(z) > WORLD_LIMIT) return true;
  for (let i = 0; i < staticColliders.length; i++) {
    const b = staticColliders[i];
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return true;
  }
  return false;
}

function collidesAnyVehicle(x, z) {
  for (let i = 0; i < drivableVehicles.length; i++) {
    const v = drivableVehicles[i];
    const rad = v.type === 'bike' ? 0.9 : 1.45;
    if (Math.hypot(x - v.visual.position.x, z - v.visual.position.z) < rad) return true;
  }
  return false;
}

function findNearestVehicle(pos) {
  let best = null;
  let bestDist = Infinity;
  drivableVehicles.forEach((v) => {
    const d = pos.distanceTo(v.visual.position);
    if (d < bestDist) { bestDist = d; best = v; }
  });
  return { vehicle: best, dist: bestDist };
}

const modeEl = document.getElementById('mode');
const actionBtn = document.getElementById('btn-action');
const hornBtn = document.getElementById('btn-horn');

function toggleDriveWalk() {
  initAudio();
  if (gameMode === 'drive') {
    const leftVec = new THREE.Vector3(1.9, 0, 0).applyQuaternion(activeVehicle.visual.quaternion);
    let sx = activeVehicle.chassisBody.position.x + leftVec.x;
    let sz = activeVehicle.chassisBody.position.z + leftVec.z;
    if (collidesStatic(sx, sz, 0.5)) {
      sx = activeVehicle.chassisBody.position.x - leftVec.x;
      sz = activeVehicle.chassisBody.position.z - leftVec.z;
    }
    playerGroup.position.set(sx, 0.05, sz);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(activeVehicle.visual.quaternion);
    playerYaw = Math.atan2(fwd.x, fwd.z);
    playerGroup.rotation.y = playerYaw;
    playerGroup.visible = true;
    gameMode = 'walk';
    modeEl.textContent = 'WALK';
    hornBtn.style.display = 'none';
  } else {
    const { vehicle: nearest, dist } = findNearestVehicle(playerGroup.position);
    if (nearest && dist <= 5.2) {
      activeVehicle = nearest;
      playerGroup.visible = false;
      gameMode = 'drive';
      modeEl.textContent = activeVehicle.label;
      actionBtn.textContent = '🚶 EXIT';
      actionBtn.className = 'pill-btn ready';
      hornBtn.style.display = 'block';
    }
  }
}

// ============================================================
// 9. WEB AUDIO API (ADAPTIVE ENGINE & VEHICLE HORNS)
// ============================================================
let audioCtx = null;
let engineOsc = null;
let engineFilter = null;
let engineGain = null;
let putterLfo = null;
let hornOsc1 = null;
let hornOsc2 = null;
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

    engineOsc = audioCtx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;

    engineFilter = audioCtx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 210;

    const putterGain = audioCtx.createGain();
    putterGain.gain.value = 0.72;
    putterLfo = audioCtx.createOscillator();
    putterLfo.frequency.value = 16;
    const lfoDepth = audioCtx.createGain();
    lfoDepth.gain.value = 0.26;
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

    hornOsc1 = audioCtx.createOscillator();
    hornOsc2 = audioCtx.createOscillator();
    hornOsc1.type = 'sawtooth'; hornOsc1.frequency.value = 420;
    hornOsc2.type = 'square';   hornOsc2.frequency.value = 525;
    const hFilter = audioCtx.createBiquadFilter();
    hFilter.type = 'bandpass';
    hFilter.frequency.value = 900;
    hornGain = audioCtx.createGain();
    hornGain.gain.value = 0;

    hornOsc1.connect(hFilter);
    hornOsc2.connect(hFilter);
    hFilter.connect(hornGain);
    hornGain.connect(audioCtx.destination);
    hornOsc1.start();
    hornOsc2.start();
  } catch (_) {}
}

function setHorn(on) {
  initAudio();
  if (!hornGain || !audioCtx) return;
  const t = audioCtx.currentTime;
  if (on && soundEnabled && activeVehicle) {
    // Different horn pitch per vehicle type
    const pitches = { auto: [430, 540], cab: [380, 475], suv: [290, 365], bike: [520, 650] };
    const [f1, f2] = pitches[activeVehicle.type] || [420, 525];
    hornOsc1.frequency.setValueAtTime(f1, t);
    hornOsc2.frequency.setValueAtTime(f2, t);
    hornGain.gain.setTargetAtTime(0.14, t, 0.015);
  } else {
    hornGain.gain.setTargetAtTime(0, t, 0.015);
  }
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
// 10. INPUTS (ANDROID TOUCH + KEYBOARD)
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
// 11. MINIMAP RADAR
// ============================================================
const mapCtx = document.getElementById('minimap').getContext('2d');
function drawMinimap() {
  const S = 104;
  const scale = S / 240;
  const toMap = (v) => (v + 120) * scale;

  mapCtx.clearRect(0, 0, S, S);
  mapCtx.fillStyle = '#141923';
  mapCtx.fillRect(0, 0, S, S);

  mapCtx.fillStyle = '#394150';
  ROAD_CENTERS.forEach((rc) => {
    const p = toMap(rc);
    mapCtx.fillRect(p - 3, 0, 6, S);
    mapCtx.fillRect(0, p - 3, S, 6);
  });

  mapCtx.fillStyle = '#252d3d';
  minimapBlocks.forEach((b) => {
    const half = (b.size * scale) / 2;
    mapCtx.fillRect(toMap(b.x) - half, toMap(b.z) - half, half * 2, half * 2);
  });

  // AI traffic (red)
  mapCtx.fillStyle = '#e63946';
  trafficVehicles.forEach((tv) => {
    mapCtx.fillRect(toMap(tv.mesh.position.x) - 1.5, toMap(tv.mesh.position.z) - 1.5, 3, 3);
  });

  // All 4 drivable vehicles
  drivableVehicles.forEach((v) => {
    mapCtx.fillStyle = v.mapColor;
    mapCtx.beginPath();
    const r = v === activeVehicle && gameMode === 'drive' ? 3.8 : 2.6;
    mapCtx.arc(toMap(v.visual.position.x), toMap(v.visual.position.z), r, 0, Math.PI * 2);
    mapCtx.fill();
  });

  // Walking player (bright cyan)
  if (gameMode === 'walk') {
    mapCtx.fillStyle = '#2ec4b6';
    mapCtx.beginPath();
    mapCtx.arc(toMap(playerGroup.position.x), toMap(playerGroup.position.z), 3.4, 0, Math.PI * 2);
    mapCtx.fill();
  }
}

// ============================================================
// 12. MAIN GAME LOOP
// ============================================================
const speedEl = document.getElementById('speed');
const drawsEl = document.getElementById('draws');
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  let shownSpeed = 0;

  // --- A. UPDATE ALL DRIVABLE VEHICLES ---
  drivableVehicles.forEach((v) => {
    const isControlled = gameMode === 'drive' && v === activeVehicle;
    const speedMs = v.chassisBody.velocity.length();

    if (isControlled) {
      const baseSteer = v.type === 'auto' ? 0.58 : v.type === 'bike' ? 0.48 : 0.46;
      const maxSteer = Math.max(0.18, baseSteer - speedMs * 0.015);
      const steer = (input.left ? maxSteer : 0) - (input.right ? maxSteer : 0);
      v.steerIndices.forEach((idx) => v.vehicle.setSteeringValue(steer, idx));

      const force = input.gas ? v.gasForce : (input.brake ? v.revForce : 0);
      v.driveIndices.forEach((idx) => v.vehicle.applyEngineForce(force, idx));

      const brake = (!input.gas && !input.brake && speedMs < 1.5) ? 16 : 0;
      for (let i = 0; i < v.wheelCount; i++) v.vehicle.setBrake(brake, i);

      // Lean motorcycle smoothly into corners
      if (v.type === 'bike') {
        const targetLean = -steer * Math.min(1, speedMs / 8) * 0.65;
        v.leanAngle += (targetLean - v.leanAngle) * Math.min(1, dt * 8);
        v.innerVisual.rotation.z = v.leanAngle;
        if (v.bikeWheels) {
          const dirSign = input.brake && !input.gas ? -1 : 1;
          v.bikeWheels.spin += (speedMs * dt / 0.30) * dirSign;
          v.bikeWheels.front.rotation.y = steer;
          v.bikeWheels.front.children.forEach((c) => { c.rotation.x = v.bikeWheels.spin; });
          v.bikeWheels.rear.children.forEach((c) => { c.rotation.x = v.bikeWheels.spin; });
        }
      }
      shownSpeed = Math.round(speedMs * 3.6);
    } else {
      // Parked vehicles hold handbrake
      v.steerIndices.forEach((idx) => v.vehicle.setSteeringValue(0, idx));
      v.driveIndices.forEach((idx) => v.vehicle.applyEngineForce(0, idx));
      for (let i = 0; i < v.wheelCount; i++) v.vehicle.setBrake(35, i);
      if (v.type === 'bike') {
        v.leanAngle *= 0.9;
        v.innerVisual.rotation.z = v.leanAngle;
      }
    }
  });

  // --- B. UPDATE WALKING PLAYER ---
  if (gameMode === 'walk') {
    if (input.left) playerYaw += 2.6 * dt;
    if (input.right) playerYaw -= 2.6 * dt;
    playerGroup.rotation.y = playerYaw;

    const moveDir = (input.gas ? 1 : 0) - (input.brake ? 0.65 : 0);
    const walkSpeed = 5.4;
    const isMoving = moveDir !== 0;

    if (isMoving) {
      const nx = playerGroup.position.x + Math.sin(playerYaw) * moveDir * walkSpeed * dt;
      const nz = playerGroup.position.z + Math.cos(playerYaw) * moveDir * walkSpeed * dt;
      if (!collidesStatic(nx, playerGroup.position.z) && !collidesAnyVehicle(nx, playerGroup.position.z)) {
        playerGroup.position.x = nx;
      }
      if (!collidesStatic(playerGroup.position.x, nz) && !collidesAnyVehicle(playerGroup.position.x, nz)) {
        playerGroup.position.z = nz;
      }
      shownSpeed = Math.round(Math.abs(moveDir) * walkSpeed * 3.6);
    }

    if (usingPlayerGLB && playerMixer) {
      if (playerWalkAction && playerIdleAction && playerWalkAction !== playerIdleAction) {
        if (isMoving && !playerWalkAction.isRunning()) {
          playerIdleAction.stop();
          playerWalkAction.play();
        } else if (!isMoving && !playerIdleAction.isRunning()) {
          playerWalkAction.stop();
          playerIdleAction.play();
        }
      }
      playerMixer.update(dt);
    } else {
      if (isMoving) {
        walkPhase += dt * 11;
        const swing = Math.sin(walkPhase) * 0.65;
        procPlayer.leftLeg.rotation.x = swing;
        procPlayer.rightLeg.rotation.x = -swing;
        procPlayer.leftArm.rotation.x = -swing * 0.7;
        procPlayer.rightArm.rotation.x = swing * 0.7;
      } else {
        procPlayer.leftLeg.rotation.x *= 0.8;
        procPlayer.rightLeg.rotation.x *= 0.8;
        procPlayer.leftArm.rotation.x *= 0.8;
        procPlayer.rightArm.rotation.x *= 0.8;
      }
    }

    const { vehicle: nearest, dist } = findNearestVehicle(playerGroup.position);
    if (nearest && dist <= 5.2) {
      const verb = nearest.type === 'bike' ? 'RIDE' : 'DRIVE';
      actionBtn.textContent = `${nearest.icon} ${verb} ${nearest.label}`;
      actionBtn.className = 'pill-btn ready';
    } else if (nearest) {
      actionBtn.textContent = `${nearest.icon} ${Math.round(dist)}m`;
      actionBtn.className = 'pill-btn dim';
    }
  }

  // --- C. UPDATE WALKING INDIAN NPCS ---
  const focusPos = gameMode === 'drive' ? activeVehicle.visual.position : playerGroup.position;
  npcs.forEach((npc) => {
    const distToFocus = Math.hypot(npc.group.position.x - focusPos.x, npc.group.position.z - focusPos.z);
    if (distToFocus < 3.2) {
      npc.leftLeg.rotation.x *= 0.8;
      npc.rightLeg.rotation.x *= 0.8;
      return;
    }
    if (npc.axis === 'z') {
      npc.z += npc.dir * npc.speed * dt;
      if (npc.z > npc.max) npc.dir = -1;
      if (npc.z < npc.min) npc.dir = 1;
      npc.group.position.z = npc.z;
      npc.group.rotation.y = npc.dir > 0 ? 0 : Math.PI;
    } else {
      npc.x += npc.dir * npc.speed * dt;
      if (npc.x > npc.max) npc.dir = -1;
      if (npc.x < npc.min) npc.dir = 1;
      npc.group.position.x = npc.x;
      npc.group.rotation.y = npc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    npc.phase += dt * 7.5;
    const s = Math.sin(npc.phase) * 0.5;
    npc.leftLeg.rotation.x = s;
    npc.rightLeg.rotation.x = -s;
    npc.leftArm.rotation.x = -s * 0.6;
    npc.rightArm.rotation.x = s * 0.6;
  });

  // --- D. UPDATE AI TRAFFIC ---
  trafficVehicles.forEach((tv) => {
    const x = tv.axis === 'z' ? tv.lane : tv.pos;
    const z = tv.axis === 'z' ? tv.pos : tv.lane;

    let blocked = false;
    const obstacles = drivableVehicles.map((v) => v.visual.position);
    if (gameMode === 'walk') obstacles.push(playerGroup.position);
    for (let i = 0; i < obstacles.length; i++) {
      const dx = obstacles[i].x - x;
      const dz = obstacles[i].z - z;
      const ahead = tv.axis === 'z'
        ? (Math.abs(dx) < 2.4 && dz * tv.dir > 0 && dz * tv.dir < 11)
        : (Math.abs(dz) < 2.4 && dx * tv.dir > 0 && dx * tv.dir < 11);
      if (ahead) { blocked = true; break; }
    }

    const targetSpd = blocked ? 0 : tv.speed;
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

  // --- E. STEP PHYSICS & SYNC ALL VEHICLES ---
  world.step(1 / 60, dt, 3);

  drivableVehicles.forEach((v) => {
    v.visual.position.copy(v.chassisBody.position);
    v.visual.quaternion.copy(v.chassisBody.quaternion);

    for (let i = 0; i < v.vehicle.wheelInfos.length; i++) {
      v.vehicle.updateWheelTransform(i);
      if (v.wheelVisuals[i]) {
        const t = v.vehicle.wheelInfos[i].worldTransform;
        v.wheelVisuals[i].position.copy(t.position);
        v.wheelVisuals[i].quaternion.copy(t.quaternion);
      }
    }
  });

  // --- F. ADAPTIVE ENGINE AUDIO ---
  if (audioCtx && engineOsc && engineGain) {
    const t = audioCtx.currentTime;
    if (!soundEnabled || gameMode === 'walk') {
      engineGain.gain.setTargetAtTime(0, t, 0.08);
    } else {
      const spd = activeVehicle.chassisBody.velocity.length();
      const rev = Math.min(1, spd / 20) + (input.gas ? 0.25 : 0);
      const baseHz = activeVehicle.type === 'bike' ? 68 : activeVehicle.type === 'suv' ? 38 : 48;
      const lfoHz = activeVehicle.type === 'auto' ? 16 + rev * 26 : 8 + rev * 14;
      engineOsc.frequency.setTargetAtTime(baseHz + rev * 78, t, 0.06);
      engineFilter.frequency.setTargetAtTime(180 + rev * 420, t, 0.06);
      putterLfo.frequency.setTargetAtTime(lfoHz, t, 0.06);
      engineGain.gain.setTargetAtTime(0.055 + (input.gas ? 0.03 : 0), t, 0.06);
    }
  }

  // --- G. SMOOTH CHASE CAMERA ---
  if (gameMode === 'drive') {
    const camOffset = activeVehicle.type === 'bike'
      ? new THREE.Vector3(0, 2.3, -4.6)
      : activeVehicle.type === 'suv'
        ? new THREE.Vector3(0, 3.4, -7.2)
        : new THREE.Vector3(0, 2.9, -6.0);
    const desiredCam = camOffset.applyQuaternion(activeVehicle.visual.quaternion).add(activeVehicle.visual.position);
    camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dt));
    camTarget.copy(activeVehicle.visual.position).add(new THREE.Vector3(0, 0.95, 0));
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
  const status = gameMode === 'drive'
    ? `Grip: ${activeVehicle.vehicle.numWheelsOnGround}/${activeVehicle.wheelCount}`
    : 'On Foot';
  drawsEl.textContent = `Draws: ${renderer.info.render.calls} | ${status}`;
}
animate(performance.now());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});