import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as CANNON from 'cannon-es';

// 1. RENDERER & GOLDEN-HOUR INDIAN SCENE
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4b982);
scene.fog = new THREE.FogExp2(0xf4b982, 0.0085); // Warm Indian haze hides distant pop-in

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 220);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Cap pixel ratio at 1.5 so high-DPI Android screens stay smooth
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

// Cheap, warm two-light rig (skip heavy real-time shadows until basic FPS is locked)
const hemiLight = new THREE.HemisphereLight(0xffe9c7, 0x4a3b2c, 1.1);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xffd28a, 2.0);
sun.position.set(40, 60, 25);
scene.add(sun);

// 2. PHYSICS WORLD (cannon-es)
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.25;

// Static Ground Physics + Road Visuals
const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

const groundMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.95 })
);
groundMesh.rotation.x = -Math.PI / 2;
scene.add(groundMesh);

// Asphalt road strip + center dashed markings
const road = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 360),
  new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.85 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.02;
scene.add(road);

// 3. INSTANCED INDIAN STREET BLOCKS (80 buildings in just 1 draw call)
const bldgGeo = new THREE.BoxGeometry(8, 12, 10);
const bldgMat = new THREE.MeshStandardMaterial({ color: 0xdcc7a1, roughness: 0.9 });
const buildingCount = 60;
const buildings = new THREE.InstancedMesh(bldgGeo, bldgMat, buildingCount);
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

// 4. RAYCAST VEHICLE PHYSICS (Low center of mass prevents rollovers)
const chassisBody = new CANNON.Body({ mass: 650 });
// Shifting collider slightly upward lowers the vehicle's center of mass
chassisBody.addShape(new CANNON.Box(new CANNON.Vec3(0.85, 0.38, 1.9)), new CANNON.Vec3(0, 0.25, 0));
chassisBody.position.set(0, 1.2, 0);
chassisBody.angularDamping = 0.4;

const vehicle = new CANNON.RaycastVehicle({
  chassisBody,
  indexRightAxis: 0,
  indexUpAxis: 1,
  indexForwardAxis: 2,
});

const wheelOptions = {
  radius: 0.36,
  directionLocal: new CANNON.Vec3(0, -1, 0),
  suspensionStiffness: 32,
  suspensionRestLength: 0.32,
  frictionSlip: 2.4,
  dampingRelaxation: 2.5,
  dampingCompression: 4.2,
  maxSuspensionForce: 100000,
  rollInfluence: 0.04,
  axleLocal: new CANNON.Vec3(-1, 0, 0),
  maxSuspensionTravel: 0.28,
  customSlidingRotationalSpeed: -30,
  useCustomSlidingRotationalSpeed: true,
};

// Wheel order: 0=FL, 1=FR, 2=RL, 3=RR (front faces +Z)
const wheelCoords = [
  [ 0.82, 0.05,  1.25], // FL
  [-0.82, 0.05,  1.25], // FR
  [ 0.82, 0.05, -1.25], // RL
  [-0.82, 0.05, -1.25], // RR
];
wheelCoords.forEach(([x, y, z]) => {
  vehicle.addWheel({ ...wheelOptions, chassisConnectionPointLocal: new CANNON.Vec3(x, y, z) });
});
vehicle.addToWorld(world);

// 5. VISUAL CAR WRAPPER + FALLBACK KAALI-PEELI CAB
const carVisual = new THREE.Group();
scene.add(carVisual);

const bodyBottom = new THREE.Mesh(
  new THREE.BoxGeometry(1.7, 0.55, 3.8),
  new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.4, metalness: 0.3 })
);
bodyBottom.position.y = 0.2;
const bodyTop = new THREE.Mesh(
  new THREE.BoxGeometry(1.5, 0.55, 1.9),
  new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.45 })
);
bodyTop.position.set(0, 0.72, -0.15);
carVisual.add(bodyBottom, bodyTop);

// Visual Wheels (kept at scene root, NOT inside carVisual, so world transforms don't double-apply)
const wheelVisuals = [];
const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16);
wheelGeo.rotateZ(Math.PI / 2);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.8 });

for (let i = 0; i < 4; i++) {
  const wMesh = new THREE.Mesh(wheelGeo, wheelMat);
  scene.add(wMesh);
  wheelVisuals.push(wMesh);
}

// 6. DROP-IN GLB LOADER (Draco-ready)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

function loadCarGLB(url) {
  gltfLoader.load(url, (gltf) => {
    const model = gltf.scene;
    carVisual.clear(); // Remove fallback boxes

    // Detach named wheels to scene root so cannon-es controls them independently
    const wheelNames = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
    wheelNames.forEach((name, idx) => {
      const w = model.getObjectByName(name);
      if (w) {
        w.removeFromParent();
        scene.remove(wheelVisuals[idx]);
        scene.add(w);
        wheelVisuals[idx] = w;
      }
    });

    carVisual.add(model);
  }, undefined, () => {
    console.info('Using fallback cab (place your model at ./models/car.glb to replace).');
  });
}
// Uncomment once you add ./models/car.glb:
// loadCarGLB('./models/car.glb');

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

// 8. MAIN LOOP (Physics + Speed-Sensitive Steering + Smooth Chase Camera)
const speedEl = document.getElementById('speed');
const drawsEl = document.getElementById('draws');
const camOffset = new THREE.Vector3(0, 3.4, -7.2);
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const speedMs = chassisBody.velocity.length();
  const speedKmh = Math.round(speedMs * 3.6);

  // Speed-sensitive steering shrinks max angle at high speed so car doesn't spin out
  const maxSteer = Math.max(0.18, 0.52 - speedMs * 0.015);
  const steer = (input.left ? maxSteer : 0) - (input.right ? maxSteer : 0);
  vehicle.setSteeringValue(steer, 0);
  vehicle.setSteeringValue(steer, 1);

  const engineForce = input.gas ? -1400 : (input.brake ? 900 : 0);
  vehicle.applyEngineForce(engineForce, 2);
  vehicle.applyEngineForce(engineForce, 3);

  const brakeForce = (!input.gas && !input.brake && speedMs < 1.5) ? 18 : 0;
  for (let i = 0; i < 4; i++) vehicle.setBrake(brakeForce, i);

  world.step(1 / 60, dt, 3);

  // Sync chassis visual
  carVisual.position.copy(chassisBody.position);
  carVisual.quaternion.copy(chassisBody.quaternion);

  // Sync wheel visuals (must call updateWheelTransform after step)
  for (let i = 0; i < vehicle.wheelInfos.length; i++) {
    vehicle.updateWheelTransform(i);
    const t = vehicle.wheelInfos[i].worldTransform;
    wheelVisuals[i].position.copy(t.position);
    wheelVisuals[i].quaternion.copy(t.quaternion);
  }

  // Smooth third-person chase camera behind vehicle
  const desiredCam = camOffset.clone().applyQuaternion(carVisual.quaternion).add(carVisual.position);
  camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dt));
  camTarget.copy(carVisual.position).add(new THREE.Vector3(0, 1.1, 0));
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
