import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as CANNON from 'cannon-es';

// --- QUICK CONFIG (Edit these 2 lines if needed) ---
const AUTO_MODEL_PATH = './models/autorikshaw_-_indian_tuk_tuk.glb'; // Match your exact file name
const FLIP_MODEL_180 = true;                        // Set to false if auto drives backwards

// 1. RENDERER & GOLDEN-HOUR INDIAN SCENE
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4b982);
scene.fog = new THREE.FogExp2(0xf4b982, 0.0085);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 220);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffe9c7, 0x4a3b2c, 1.1));
const sun = new THREE.DirectionalLight(0xffd28a, 2.0);
sun.position.set(40, 60, 25);
scene.add(sun);

// 2. PHYSICS WORLD & GROUND
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.25;

const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

const groundMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.95 })
);
groundMesh.rotation.x = -Math.PI / 2;
scene.add(groundMesh);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 360),
  new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.85 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.02;
scene.add(road);

// 3. INSTANCED INDIAN STREET BLOCKS
const buildingCount = 60;
const buildings = new THREE.InstancedMesh(
  new THREE.BoxGeometry(8, 12, 10),
  new THREE.MeshStandardMaterial({ color: 0xdcc7a1, roughness: 0.9 }),
  buildingCount
);
const dummy = new THREE.Object3D();
const palette = [0xdcc7a1, 0xc97b63, 0xb8c4bb, 0xe2c275, 0xc2b29f];
const tempColor = new THREE.Color();

for (let i = 0; i < buildingCount; i++) {
  const side = i % 2 === 0 ? -1 : 1;
  const hScale = 0.6 + Math.random() * 1.3;
  dummy.position.set(side * (13 + Math.random() * 3), 6 * hScale, -160 + i * 5.5);
  dummy.scale.set(0.8 + Math.random() * 0.5, hScale, 0.8 + Math.random() * 0.4);
  dummy.updateMatrix();
  buildings.setMatrixAt(i, dummy.matrix);
  buildings.setColorAt(i, tempColor.setHex(palette[i % palette.length]));
}
scene.add(buildings);

// 4. 3-WHEEL AUTO-RICKSHAW PHYSICS
const chassisBody = new CANNON.Body({ mass: 380 });
chassisBody.addShape(
  new CANNON.Box(new CANNON.Vec3(0.65, 0.45, 1.25)),
  new CANNON.Vec3(0, 0.35, 0)
);
chassisBody.position.set(0, 1.0, 0);
chassisBody.angularDamping = 0.45;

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
  suspensionRestLength: 0.25,
  frictionSlip: 2.6,
  dampingRelaxation: 2.6,
  dampingCompression: 4.2,
  maxSuspensionForce: 100000,
  rollInfluence: 0.03,
  axleLocal: new CANNON.Vec3(-1, 0, 0),
  maxSuspensionTravel: 0.22,
  customSlidingRotationalSpeed: -30,
  useCustomSlidingRotationalSpeed: true,
};

// 0 = Front Center (steers), 1 = Rear Left (drives), 2 = Rear Right (drives)
const defaultWheelCoords = [
  [ 0.00, 0.05,  0.95],
  [ 0.58, 0.05, -0.82],
  [-0.58, 0.05, -0.82],
];
defaultWheelCoords.forEach(([x, y, z]) => {
  vehicle.addWheel({ ...wheelOptions, chassisConnectionPointLocal: new CANNON.Vec3(x, y, z) });
});
vehicle.addToWorld(world);

// 5. VISUAL PLACEHOLDER & WHEEL SLOTS
const carVisual = new THREE.Group();
scene.add(carVisual);

const fallbackBox = new THREE.Mesh(
  new THREE.BoxGeometry(1.3, 1.4, 2.5),
  new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.5 })
);
fallbackBox.position.y = 0.55;
carVisual.add(fallbackBox);

const wheelVisuals = [null, null, null];

// 6. AUTO-RICKSHAW GLB LOADER (Auto-scales & binds Wheel_F, Wheel_RL, Wheel_RR)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

gltfLoader.load(
  AUTO_MODEL_PATH,
  (gltf) => {
    const model = gltf.scene;
    carVisual.clear();

    if (FLIP_MODEL_180) model.rotation.y = Math.PI;
    scene.add(model); // Temporarily place at world origin for exact measurements
    model.updateMatrixWorld(true);

    // Normalize auto length to ~2.6 meters
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const scale = 2.6 / Math.max(rawSize.x, rawSize.z);
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);

    // Center X/Z and place bottom of tires at physics contact height
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y + 0.34;
    model.updateMatrixWorld(true);

    // Detach separated wheels into centered pivots & match physics positions
    const wheelNames = ['Wheel_F', 'Wheel_RL', 'Wheel_RR'];
    wheelNames.forEach((name, idx) => {
      const w = model.getObjectByName(name);
      if (!w) return;

      const wBox = new THREE.Box3().setFromObject(w);
      const wCenter = wBox.getCenter(new THREE.Vector3());
      const wSize = wBox.getSize(new THREE.Vector3());

      // Align cannon-es wheel contact point and radius to the real mesh
      vehicle.wheelInfos[idx].radius = Math.max(0.15, wSize.y * 0.5);
      vehicle.wheelInfos[idx].chassisConnectionPointLocal.set(
        wCenter.x,
        wCenter.y + 0.16,
        wCenter.z
      );

      // Wrap wheel in a clean centered pivot at scene root
      const pivot = new THREE.Group();
      pivot.position.copy(wCenter);
      scene.add(pivot);
      pivot.attach(w);
      wheelVisuals[idx] = pivot;
    });

    carVisual.add(model); // Move remaining chassis into physics-synced carVisual
  },
  undefined,
  (err) => {
    document.getElementById('hud').textContent = 'GLB Error: ' + (err?.message || err);
  }
);

// 7. INPUT HANDLING (Android Touch + Keyboard)
const input = { gas: false, brake: false, left: false, right: false };

function bindTouch(id, key) {
  const el = document.getElementById(id);
  const set = (val) => (e) => { e.preventDefault(); input[key] = val; };
  el.addEventListener('pointerdown', set(true));
  el.addEventListener('pointerup', set(false));
  el.addEventListener('pointercancel', set(false));
  el.addEventListener('pointerleave', set(false));
}
bindTouch('btn-gas', 'gas');
bindTouch('btn-brake', 'brake');
bindTouch('btn-left', 'left');
bindTouch('btn-right', 'right');

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = true;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
});

// 8. MAIN LOOP (animate() starts here)
const speedEl = document.getElementById('speed');
const drawsEl = document.getElementById('draws');
const camOffset = new THREE.Vector3(0, 2.8, -5.8);
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const speedMs = chassisBody.velocity.length();
  const speedKmh = Math.round(speedMs * 3.6);

  // Front single-wheel steering (wheel 0)
  const maxSteer = Math.max(0.22, 0.58 - speedMs * 0.018);
  const steer = (input.left ? maxSteer : 0) - (input.right ? maxSteer : 0);
  vehicle.setSteeringValue(steer, 0);

  // Rear two-wheel drive (wheels 1 & 2)
  const engineForce = input.gas ? -950 : (input.brake ? 650 : 0);
  vehicle.applyEngineForce(engineForce, 1);
  vehicle.applyEngineForce(engineForce, 2);

  const brakeForce = (!input.gas && !input.brake && speedMs < 1.5) ? 14 : 0;
  for (let i = 0; i < 3; i++) vehicle.setBrake(brakeForce, i);

  world.step(1 / 60, dt, 3);

  // Sync chassis visual
  carVisual.position.copy(chassisBody.position);
  carVisual.quaternion.copy(chassisBody.quaternion);

  // Sync separated wheel visuals
  for (let i = 0; i < vehicle.wheelInfos.length; i++) {
    vehicle.updateWheelTransform(i);
    if (wheelVisuals[i]) {
      const t = vehicle.wheelInfos[i].worldTransform;
      wheelVisuals[i].position.copy(t.position);
      wheelVisuals[i].quaternion.copy(t.quaternion);
    }
  }

  // Smooth third-person chase camera
  const desiredCam = camOffset.clone().applyQuaternion(carVisual.quaternion).add(carVisual.position);
  camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dt));
  camTarget.copy(carVisual.position).add(new THREE.Vector3(0, 0.9, 0));
  camera.lookAt(camTarget);

  renderer.render(scene, camera);
  speedEl.textContent = speedKmh;
  drawsEl.textContent = renderer.info.render.calls;
}
animate(performance.now());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
