import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/* ============================================================
   1. ASSET MANIFEST — Exact filenames, RHD Driver Seats & Specs
   ============================================================ */
const ASSETS = {
  basePath: './models/',
  player: 'indian_man.glb',
  vehicles: {
    auto: {
      file: 'autorikshaw_-_indian_tuk_tuk.glb', name: 'Auto-Rickshaw',
      length: 2.75, width: 1.38, wheelbase: 2.0,
      maxSpeed: 18.0, accel: 12.0, brake: 22, maxSteer: 0.56,
      audio: '2stroke', color: 0xfacc15, modelYaw: Math.PI,
      driverSeat: { x: 0.0, y: 0.14, z: 0.36, scale: 0.84, style: 'auto' }
    },
    scorpio: {
      file: '2022_mahindra_scorpio-n.glb', name: 'Scorpio-N',
      length: 4.66, width: 1.92, wheelbase: 2.75,
      maxSpeed: 38.0, accel: 16.8, brake: 32, maxSteer: 0.46,
      audio: 'suv', color: 0x16261d, modelYaw: Math.PI,
      driverSeat: { x: -0.41, y: 0.16, z: 0.14, scale: 0.85, style: 'car' }
    },
    truck: {
      file: 'tata_truck.glb', name: 'Tata Truck',
      length: 6.80, width: 2.38, wheelbase: 4.2,
      maxSpeed: 21.5, accel: 8.8, brake: 19, maxSteer: 0.38,
      audio: 'diesel', color: 0xd97706, modelYaw: Math.PI,
      driverSeat: { x: -0.56, y: 0.78, z: 1.62, scale: 0.86, style: 'truck' }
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

const ALL_PRELOAD_FILES = [
  { file: ASSETS.player, label: 'Main Character (Indian Man)' },
  { file: ASSETS.vehicles.auto.file, label: 'Mumbai Auto-Rickshaw' },
  { file: ASSETS.vehicles.scorpio.file, label: 'Mahindra Scorpio-N' },
  { file: ASSETS.vehicles.truck.file, label: 'Tata Cargo Truck' },
  { file: ASSETS.landmarks.temple.file, label: 'Shree Siddhivinayak Temple' },
  { file: ASSETS.landmarks.bhelpuri.file, label: 'Ajay Bhelpuri Local Shop' },
  { file: ASSETS.landmarks.thela.file, label: 'Mumbai Street Food Thela' },
  { file: ASSETS.landmarks.iphone.file, label: 'In-Game iPhone 11 Pro' },
  { file: ASSETS.npcs[0].file, label: 'Pedestrian — Woman in Saree' },
  { file: ASSETS.npcs[1].file, label: 'Pedestrian — Local Youth' },
  { file: ASSETS.npcs[2].file, label: 'Pedestrian — Football Fan' },
  { file: ASSETS.ipsOfficer.file, label: 'Mumbai IPS Officer' }
];

const LOADING_TIPS = [
  'Drag anywhere on the screen for full 360° horizontal & vertical camera orbit.',
  'Tap the Minimap anytime to view the full interactive Apni Bambai City Map.',
  'Switch between GOLDEN, NOON, MORNING, NIGHT and MONSOON weather live from the HUD.',
  'Walk up to any Street Food Thela and tap ENTER to grab Vada Pav & restore HP.',
  'Honk near Prabhadevi Chowk to get the Mumbai IPS Officer’s attention!',
  'Open the 📱 Phone app to summon an Auto-Rickshaw, Scorpio-N, or Tata Truck anywhere.'
];

// Global App State: 'splash' | 'menu' | 'loading' | 'playing'
let appState = 'splash';
let worldBooted = false;
let musicEnabled = true;
let ultraGraphicsEnabled = true;

/* ============================================================
   2. NEXT-GEN RENDERER, AgX TONE MAPPING & POST-PROCESSING
   ============================================================ */
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const maxDPR = Math.min(window.devicePixelRatio, 1.85);
renderer.setPixelRatio(maxDPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd69b6c, 0.0022);

// Camera far = 650 so our radius-440 Sky Dome NEVER clips!
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 650);
scene.add(camera);
const clock = new THREE.Clock();

// GTA-6 / CAS Clarity, Micro-Contrast & Filmic Color Grading Pass
const UltraCinematicShader = {
  uniforms: {
    tDiffuse:    { value: null },
    uResolution: { value: new THREE.Vector2(window.innerWidth * maxDPR, window.innerHeight * maxDPR) },
    uSharpen:    { value: 0.56 },
    uContrast:   { value: 1.09 },
    uSaturation: { value: 1.16 },
    uWarmth:     { value: 0.04 },
    uVignette:   { value: 0.18 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharpen;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;

      vec3 mn = min(c, min(min(n, s), min(e, w)));
      vec3 mx = max(c, max(max(n, s), max(e, w)));
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0);
      vec3 sharpWeight = sqrt(amp) * (-0.16 * uSharpen);
      vec3 avgNeighbors = (n + s + e + w);
      vec3 col = clamp((c + avgNeighbors * sharpWeight) / (1.0 + 4.0 * sharpWeight), 0.0, 1.0);

      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float satBoost = mix(uSaturation, 1.0, smoothstep(0.68, 1.0, lum));
      col = mix(vec3(lum), col, satBoost);

      col.r += uWarmth * smoothstep(0.32, 0.95, lum);
      col.b += (0.02 - uWarmth * 0.24) * (1.0 - smoothstep(0.0, 0.45, lum));

      vec2 d = vUv - 0.5;
      col *= 1.0 - dot(d, d) * uVignette;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

const composer = new EffectComposer(renderer);
composer.setPixelRatio(maxDPR);
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.45, 0.90);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
const ultraPass = new ShaderPass(UltraCinematicShader);
composer.addPass(ultraPass);

/* ============================================================
   3. ULTRA-REALISTIC PROCEDURAL VOLUMETRIC CLOUD SKY DOME
   ============================================================ */
const SkyDomeShader = {
  uniforms: {
    uTime:          { value: 0 },
    uSunDir:        { value: new THREE.Vector3(0.4, 0.3, -0.8).normalize() },
    uZenithColor:   { value: new THREE.Color(0x163b7a) },
    uMidColor:      { value: new THREE.Color(0x3b82c4) },
    uHorizonColor:  { value: new THREE.Color(0xcde2f2) },
    uSunColor:      { value: new THREE.Color(0xfff1cc) },
    uCloudLit:      { value: new THREE.Color(0xffffff) },
    uCloudShadow:   { value: new THREE.Color(0x647a96) },
    uCloudCoverage: { value: 0.52 },
    uCloudDensity:  { value: 0.88 },
    uNightFactor:   { value: 0.0 },
    uLightning:     { value: 0.0 }
  },
  vertexShader: `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uZenithColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunColor;
    uniform vec3 uCloudLit;
    uniform vec3 uCloudShadow;
    uniform float uCloudCoverage;
    uniform float uCloudDensity;
    uniform float uNightFactor;
    uniform float uLightning;
    varying vec3 vWorldDir;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.52;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      for (int i = 0; i < 5; i++) {
        v += amp * noise(p);
        p = rot * p * 2.04 + vec2(1.7, 9.2);
        amp *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float y = max(dir.y, 0.0);

      // 1. Rich Multi-Band Rayleigh Sky Gradient (Deep Zenith -> Vivid Mid -> Warm Horizon)
      vec3 skyCol = mix(uHorizonColor, uMidColor, pow(clamp(y * 1.9, 0.0, 1.0), 0.65));
      skyCol = mix(skyCol, uZenithColor, pow(clamp(y, 0.0, 1.0), 0.72));

      // Subtle atmospheric band near sunset/horizon
      float horizonGlow = exp(-y * 8.5);
      vec3 sunDirN = normalize(uSunDir);
      float sunDot = max(dot(dir, sunDirN), 0.0);

      // 2. Solar Mie Scattering Halo + Crisp Sun Disc
      float sunHaloWide = pow(sunDot, 5.0) * 0.42 * (1.0 - uNightFactor * 0.85);
      float sunHaloTight = pow(sunDot, 48.0) * 0.65 * (1.0 - uNightFactor);
      float sunDisc = smoothstep(0.9986, 0.9994, sunDot) * 2.2 * (1.0 - uNightFactor);
      skyCol += uSunColor * (sunHaloWide + sunHaloTight + sunDisc);
      skyCol += uSunColor * horizonGlow * pow(sunDot, 2.0) * 0.35 * (1.0 - uNightFactor);

      // 3. Night Starfield + Luminous Moon
      if (uNightFactor > 0.05 && dir.y > 0.02) {
        vec2 starUV = floor(dir.xz / (dir.y + 0.35) * 190.0);
        float st = hash(starUV);
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + st * 90.0);
        float starMask = step(0.9965, st) * smoothstep(0.03, 0.25, dir.y) * uNightFactor;
        skyCol += vec3(0.85, 0.92, 1.0) * starMask * twinkle * 1.4;

        vec3 moonDir = normalize(vec3(-0.45, 0.42, -0.78));
        float mDot = max(dot(dir, moonDir), 0.0);
        skyCol += vec3(0.75, 0.85, 1.0) * (pow(mDot, 18.0) * 0.22 + smoothstep(0.9988, 0.9994, mDot) * 1.8) * uNightFactor;
      }

      // 4. Layered Volumetric-Style Perspective Clouds (Cumulus + High Wispy Cirrus)
      if (dir.y > 0.008) {
        vec2 wind = vec2(uTime * 0.011, uTime * 0.005);
        // Perspective projection onto curved planetary cloud shell
        vec2 cloudUV = dir.xz / (dir.y + 0.16) * 0.72 + wind;

        // High-altitude thin cirrus wisps
        float cirrus = fbm(cloudUV * 2.2 + vec2(4.2, -2.1) + wind * 0.6);
        cirrus = smoothstep(0.56, 0.86, cirrus) * 0.36 * (1.0 - uNightFactor * 0.65);

        // Main sculptural cumulus cloud deck
        float baseN = fbm(cloudUV * 1.15);
        float detailN = fbm(cloudUV * 3.1 - wind * 1.4);
        float shape = baseN * 0.76 + detailN * 0.24;
        float thresh = 1.0 - uCloudCoverage;
        float cloud = smoothstep(thresh - 0.12, thresh + 0.26, shape);

        // Directional self-shadowing: sample cloud slightly toward the Sun!
        vec2 sunOffset = sunDirN.xz / max(0.35, abs(sunDirN.y) + 0.35) * 0.085;
        float lightSample = fbm((cloudUV + sunOffset) * 1.15) * 0.76 + detailN * 0.24;
        float litAmount = clamp((shape - lightSample) * 2.6 + 0.58, 0.0, 1.0);

        // Silver/golden sunlit cloud rim (forward Mie scattering)
        float silverLining = pow(sunDot, 10.0) * (1.0 - cloud * 0.45) * 0.75 * (1.0 - uNightFactor);
        vec3 cCol = mix(uCloudShadow, uCloudLit, litAmount);
        cCol += uSunColor * silverLining;
        cCol += vec3(0.6, 0.75, 1.0) * uLightning * 0.9;

        // Horizon atmospheric haze blending so clouds fade naturally into the distance
        float horizonFade = smoothstep(0.008, 0.19, dir.y);
        float finalAlpha = clamp((cloud * uCloudDensity + cirrus * (1.0 - cloud * 0.7)) * horizonFade, 0.0, 0.96);
        skyCol = mix(skyCol, cCol, finalAlpha);
      }

      // Soft dark lower hemisphere below horizon
      if (dir.y < 0.0) {
        skyCol = mix(uHorizonColor * 0.65, uHorizonColor * 0.22, clamp(-dir.y * 5.0, 0.0, 1.0));
      }

      gl_FragColor = vec4(skyCol, 1.0);
    }
  `
};

const skyUniforms = THREE.UniformsUtils.clone(SkyDomeShader.uniforms);
const skyMat = new THREE.ShaderMaterial({
  uniforms: skyUniforms,
  vertexShader: SkyDomeShader.vertexShader,
  fragmentShader: SkyDomeShader.fragmentShader,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 24), skyMat);
skyDome.renderOrder = -10;
scene.add(skyDome);

// Offscreen clone of the exact textured sky for realistic PMREM IBL reflections
const envScene = new THREE.Scene();
const envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), skyMat);
envScene.add(envSkyMesh);
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
let currentEnvRT = null;

// Sunlight + Shadow Frustum
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b3834, 0.55);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 160;
const SHADOW_EXTENT = 42;
sunLight.shadow.camera.left = -SHADOW_EXTENT;
sunLight.shadow.camera.right = SHADOW_EXTENT;
sunLight.shadow.camera.top = SHADOW_EXTENT;
sunLight.shadow.camera.bottom = -SHADOW_EXTENT;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.035;
scene.add(sunLight);
scene.add(sunLight.target);

const sunDir = new THREE.Vector3();
const streetLampBulbs = [];
const vehicleLightGroups = [];
const swayingTrees = [];
let roadMaterialRef = null;
let rainSystem = null;
let rainGeo = null;

// Rich, Cinematic Sky Palettes (Start on GOLDEN Sunset matching Apni Bambai!)
const TIME_PRESETS = [
  {
    label: 'GOLDEN', elev: 9, azim: 252,
    zenith: 0x261a4f, mid: 0x9e3455, horizon: 0xf47a38, sunCol: 0xffb35c,
    cloudLit: 0xffc682, cloudShadow: 0x4b284c,
    sunI: 2.45, sunC: 0xff9b48, hemiI: 0.48, envI: 0.48, fogC: 0xb86646, exp: 1.02, bloom: 0.36, warmth: 0.075, night: 0.0
  },
  {
    label: 'NOON', elev: 54, azim: 145,
    zenith: 0x10438a, mid: 0x2b79c7, horizon: 0x9ecae8, sunCol: 0xfff6dc,
    cloudLit: 0xffffff, cloudShadow: 0x738ba6,
    sunI: 2.35, sunC: 0xfff5e4, hemiI: 0.54, envI: 0.44, fogC: 0x9fc4df, exp: 0.94, bloom: 0.16, warmth: 0.025, night: 0.0
  },
  {
    label: 'MORNING', elev: 23, azim: 85,
    zenith: 0x1b4f8c, mid: 0x5c96c8, horizon: 0xf4cfa6, sunCol: 0xffe0a3,
    cloudLit: 0xfff0d4, cloudShadow: 0x7c8ca3,
    sunI: 2.15, sunC: 0xffddb0, hemiI: 0.50, envI: 0.42, fogC: 0xd9c7b4, exp: 0.96, bloom: 0.22, warmth: 0.050, night: 0.0
  },
  {
    label: 'NIGHT', elev: -6, azim: 210,
    zenith: 0x040712, mid: 0x0b152b, horizon: 0x1a2844, sunCol: 0x4f6ea8,
    cloudLit: 0x263859, cloudShadow: 0x080d18,
    sunI: 0.26, sunC: 0x6b93d6, hemiI: 0.25, envI: 0.26, fogC: 0x081020, exp: 0.95, bloom: 0.55, warmth: 0.010, night: 1.0
  }
];

const WEATHER_PRESETS = [
  { label: 'CLEAR',   fogD: 0.0020, rain: false, wet: false, skyDim: 1.0,  cloudCov: 0.50, cloudDen: 0.88 },
  { label: 'HAZE',    fogD: 0.0058, rain: false, wet: false, skyDim: 0.88, cloudCov: 0.64, cloudDen: 0.80 },
  { label: 'MONSOON', fogD: 0.0095, rain: true,  wet: true,  skyDim: 0.56, cloudCov: 0.84, cloudDen: 0.96 }
];

let timeIdx = 0; // Starts at GOLDEN
let weatherIdx = 0;

function applyEnvironment() {
  const t = TIME_PRESETS[timeIdx];
  const w = WEATHER_PRESETS[weatherIdx];

  const phi = THREE.MathUtils.degToRad(90 - t.elev);
  const theta = THREE.MathUtils.degToRad(t.azim);
  sunDir.setFromSphericalCoords(1, phi, theta);

  // Update textured Sky Dome Shader uniforms
  skyUniforms.uSunDir.value.copy(sunDir);
  skyUniforms.uNightFactor.value = t.night;
  skyUniforms.uCloudCoverage.value = w.cloudCov;
  skyUniforms.uCloudDensity.value = w.cloudDen;

  if (w.rain) {
    // Dramatic Mumbai Monsoon dark slate clouds
    const dim = t.night > 0.5 ? 0.35 : 1.0;
    skyUniforms.uZenithColor.value.setHex(0x1b2433).multiplyScalar(dim);
    skyUniforms.uMidColor.value.setHex(0x2f3e52).multiplyScalar(dim);
    skyUniforms.uHorizonColor.value.setHex(0x4b5c6e).multiplyScalar(dim);
    skyUniforms.uSunColor.value.setHex(0x94a3b8).multiplyScalar(dim);
    skyUniforms.uCloudLit.value.setHex(0x64748b).multiplyScalar(dim);
    skyUniforms.uCloudShadow.value.setHex(0x18202c).multiplyScalar(dim);
  } else {
    skyUniforms.uZenithColor.value.setHex(t.zenith);
    skyUniforms.uMidColor.value.setHex(t.mid);
    skyUniforms.uHorizonColor.value.setHex(t.horizon);
    skyUniforms.uSunColor.value.setHex(t.sunCol);
    skyUniforms.uCloudLit.value.setHex(t.cloudLit);
    skyUniforms.uCloudShadow.value.setHex(t.cloudShadow);
  }

  // Generate fresh IBL reflection map from the real textured cloud sky
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = pmremGenerator.fromScene(envScene, 0.04);
  scene.environment = currentEnvRT.texture;
  scene.environmentIntensity = t.envI * (w.rain ? 0.85 : 1.0);

  sunLight.intensity = t.sunI * w.skyDim;
  sunLight.color.setHex(w.rain && t.night < 0.5 ? 0xcad6e3 : t.sunC);
  hemiLight.intensity = t.hemiI * (w.rain ? 0.82 : 1.0);
  renderer.toneMappingExposure = t.exp * (w.rain ? 0.94 : 1.0);

  bloomPass.strength = t.bloom + (w.wet ? 0.10 : 0.0);
  ultraPass.uniforms.uWarmth.value = w.rain ? 0.0 : t.warmth;

  const fogColor = new THREE.Color(t.night > 0.5 ? 0x070d1a : (w.rain ? 0x435161 : t.fogC));
  scene.fog.color.copy(fogColor);
  scene.fog.density = w.fogD;

  if (roadMaterialRef) {
    roadMaterialRef.roughness = w.wet ? 0.24 : 0.88;
    roadMaterialRef.metalness = w.wet ? 0.28 : 0.03;
    roadMaterialRef.envMapIntensity = w.wet ? 1.85 : 0.35;
  }

  const lightsOn = t.night > 0.5 || t.label === 'GOLDEN' || w.rain;
  streetLampBulbs.forEach((b) => {
    b.material.emissiveIntensity = lightsOn ? 3.2 : 0.0;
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
  rainSystem = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.42 }));
  rainSystem.visible = false;
  rainSystem.frustumCulled = false;
  scene.add(rainSystem);
}

/* ============================================================
   4. GLB LOADER + 100% PRELOADER + CLEARCOAT VEHICLE UPGRADE
   ============================================================ */
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
gltfLoader.setDRACOLoader(dracoLoader);

const assetCache = new Map();
const loadQueue = [];
let activeLoads = 0;
const assetLogLines = [];

function logAsset(msg) {
  assetLogLines.push(msg);
  const el = document.getElementById('asset-log');
  if (el) el.innerHTML = assetLogLines.slice(-24).join('<br>');
}

function loadGLBQueued(filename) {
  if (assetCache.has(filename)) return assetCache.get(filename);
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
        logAsset(`✅ ${job.filename}`);
        job.resolve(gltf);
        pumpQueue();
      },
      undefined,
      () => {
        activeLoads--;
        logAsset(`❌ Missing: ${job.filename}`);
        job.resolve(null);
        pumpQueue();
      }
    );
  }
}

const contactShadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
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

function upgradeVehicleMaterials(root) {
  const glassRe = /(glass|windshield|windscreen|window|visor|screen|lens|headlight_cover)/i;
  const rubberRe = /(tyre|tire|rubber|interior|seat|dash|carpet|mud|undercarriage|fabric|canvas|hood_cloth)/i;

  root.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    const isArr = Array.isArray(node.material);
    const mats = isArr ? node.material : [node.material];

    const fixed = mats.map((m) => {
      const label = `${node.name || ''} ${m.name || ''}`;
      const isGlass = glassRe.test(label);
      const isRubber = rubberRe.test(label);

      if (isGlass) {
        const gm = m.clone();
        gm.transparent = true; gm.opacity = 0.28; gm.depthWrite = false;
        gm.roughness = 0.06; gm.metalness = 0.15; gm.envMapIntensity = 1.45;
        gm.side = THREE.DoubleSide;
        return gm;
      }

      const pm = new THREE.MeshPhysicalMaterial({
        color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
        map: m.map || null,
        normalMap: m.normalMap || null,
        roughnessMap: m.roughnessMap || null,
        metalnessMap: m.metalnessMap || null,
        aoMap: m.aoMap || null,
        emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: m.emissiveMap || null,
        emissiveIntensity: m.emissiveIntensity ?? 1.0,
        vertexColors: Boolean(m.vertexColors),
        transparent: false, opacity: 1.0, alphaTest: 0, depthWrite: true,
        side: THREE.DoubleSide,
        roughness: isRubber ? 0.85 : Math.min(0.55, m.roughness ?? 0.35),
        metalness: isRubber ? 0.04 : Math.min(0.45, m.metalness ?? 0.22),
        clearcoat: isRubber ? 0.0 : 0.78,
        clearcoatRoughness: isRubber ? 0.9 : 0.14,
        envMapIntensity: isRubber ? 0.28 : 0.52
      });
      pm.color.multiplyScalar(0.92);
      return pm;
    });
    node.material = isArr ? fixed : fixed[0];
  });
}

function normalizeModel(object, targetDim, fitAxis = 'max', modelYaw = 0, isVehicle = false) {
  const outer = new THREE.Group();
  const rotPivot = new THREE.Group();
  const scalePivot = new THREE.Group();
  scalePivot.add(object); rotPivot.add(scalePivot); outer.add(rotPivot);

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

  if (fitAxis === 'length' && size1.x > size1.z * 1.15) rotPivot.rotation.y += Math.PI / 2;
  rotPivot.rotation.y += modelYaw;

  if (isVehicle) upgradeVehicleMaterials(object);

  object.traverse((n) => {
    if (!n.isMesh) return;
    n.castShadow = true; n.receiveShadow = true;
    if (!isVehicle && n.material) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach((m) => { if (m.isMeshStandardMaterial) m.envMapIntensity = 0.45; });
    }
  });
  return outer;
}

/* ============================================================
   5. INDIAN AUDIO ENGINE + MUMBAI BACKGROUND MUSIC SYNTH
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
    this.musicGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.noiseBuf = null;
    this.lastFootstep = 0;
    this.lastBell = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.syncMusic();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();

    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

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
    this.engOsc1.start(); this.engOsc2.start();

    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = this.noiseBuf; ambSrc.loop = true;
    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'lowpass'; ambFilter.frequency.value = 170;
    const ambGain = this.ctx.createGain(); ambGain.gain.value = 0.015;
    ambSrc.connect(ambFilter); ambFilter.connect(ambGain); ambGain.connect(this.ctx.destination);
    ambSrc.start();

    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuf; rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass'; rainFilter.frequency.value = 1600; rainFilter.Q.value = 0.5;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = WEATHER_PRESETS[weatherIdx].rain ? 0.055 : 0.0;
    rainSrc.connect(rainFilter); rainFilter.connect(this.rainGain); this.rainGain.connect(this.ctx.destination);
    rainSrc.start();

    // Dedicated Music Bus for Apni Bambai coastal theme
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = musicEnabled ? 0.14 : 0.0001;
    this.musicGain.connect(this.ctx.destination);

    this.running = true;
    this.startMusicSequencer();
  }

  startMusicSequencer() {
    if (this.musicTimer) return;
    // Atmospheric GTA-Mumbai minor pentatonic / raga-flavored groove
    const bassLine = [73.42, 73.42, 87.31, 82.41, 65.41, 65.41, 82.41, 98.00];
    const leadNotes = [293.66, 329.63, 349.23, 440.00, 392.00, 349.23, 329.63, 293.66];
    this.musicTimer = setInterval(() => {
      if (!this.running || !musicEnabled || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;

      // Warm sub-bass pulse
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      const bFilt = this.ctx.createBiquadFilter();
      bOsc.type = 'triangle';
      bOsc.frequency.value = bassLine[step];
      bFilt.type = 'lowpass'; bFilt.frequency.value = 260;
      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.28, now + 0.04);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      bOsc.connect(bFilt); bFilt.connect(bGain); bGain.connect(this.musicGain);
      bOsc.start(now); bOsc.stop(now + 0.62);

      // Soft plucked sitar-synth lead every other beat
      if (step % 2 === 0 || step === 7) {
        const lOsc = this.ctx.createOscillator();
        const lGain = this.ctx.createGain();
        const lFilt = this.ctx.createBiquadFilter();
        lOsc.type = 'sawtooth';
        lOsc.frequency.value = leadNotes[(this.musicStep * 3) % leadNotes.length];
        lFilt.type = 'lowpass'; lFilt.frequency.setValueAtTime(1400, now);
        lFilt.frequency.exponentialRampToValueAtTime(380, now + 0.45);
        lGain.gain.setValueAtTime(0.001, now);
        lGain.gain.linearRampToValueAtTime(0.11, now + 0.02);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        lOsc.connect(lFilt); lFilt.connect(lGain); lGain.connect(this.musicGain);
        lOsc.start(now); lOsc.stop(now + 0.55);
      }

      // Warm sunset pad chord on bar start
      if (step === 0 || step === 4) {
        const chord = step === 0 ? [220.0, 261.63, 329.63] : [196.0, 246.94, 293.66];
        chord.forEach((freq) => {
          const pOsc = this.ctx.createOscillator();
          const pGain = this.ctx.createGain();
          pOsc.type = 'sine'; pOsc.frequency.value = freq;
          pGain.gain.setValueAtTime(0.001, now);
          pGain.gain.linearRampToValueAtTime(0.055, now + 0.35);
          pGain.gain.exponentialRampToValueAtTime(0.001, now + 2.3);
          pOsc.connect(pGain); pGain.connect(this.musicGain);
          pOsc.start(now); pOsc.stop(now + 2.4);
        });
      }
      this.musicStep++;
    }, 620);
  }

  syncMusic() {
    if (!this.running || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(musicEnabled ? 0.14 : 0.0001, this.ctx.currentTime, 0.12);
  }

  setRainLevel(val) {
    if (this.running) this.rainGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.25);
  }

  updateEngine(rpmNorm, mode, audioType, throttle) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    if (mode !== 'driving' || appState !== 'playing') {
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

  honk(type = 'suv') {
    this.init();
    const now = this.ctx.currentTime;
    const playBlast = (start, dur, freqs, formantHz, vol) => {
      const bus = this.ctx.createGain();
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = formantHz; bp.Q.value = 1.4;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = formantHz * 2.2;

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
        osc.start(start); osc.stop(start + dur + 0.02);
      });
      bp.connect(lp); lp.connect(bus); bus.connect(this.ctx.destination);
    };

    if (type === '2stroke') {
      playBlast(now, 0.14, [495, 990], 1150, 0.09);
      playBlast(now + 0.19, 0.16, [495, 990], 1150, 0.09);
    } else if (type === 'diesel') {
      playBlast(now, 0.52, [196, 247, 294], 540, 0.12);
    } else {
      playBlast(now, 0.36, [392, 494, 784], 980, 0.10);
    }
  }

  playThud(intensity = 0.6) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    g.gain.setValueAtTime(0.11 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(now); o.stop(now + 0.17);
  }

  playFootstep(sprinting) {
    if (!this.running) return;
    const now = performance.now();
    if (now - this.lastFootstep < (sprinting ? 290 : 460)) return;
    this.lastFootstep = now;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = sprinting ? 550 : 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.032 : 0.02, t);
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
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.03 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + 2.5);
    });
  }
}
const audio = new AudioEngine();

/* ============================================================
   6. PBR TEXTURES (ASPHALT, FOLIAGE, SHOPS, DIVIDERS)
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

function createAsphaltPBR() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#23262c';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(12, 14, 18, 0.32)';
  ctx.fillRect(85, 0, 62, 512); ctx.fillRect(355, 0, 62, 512); ctx.fillRect(190, 120, 125, 76);
  ctx.strokeStyle = 'rgba(8, 10, 12, 0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(40, 210); ctx.lineTo(118, 242); ctx.lineTo(188, 224);
  ctx.moveTo(310, 80); ctx.lineTo(362, 134); ctx.lineTo(435, 118);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(34, 34);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const rc = document.createElement('canvas');
  rc.width = 256; rc.height = 256;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#d4d4d4'; rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, pr = 18 + Math.random() * 36;
    const pg = rctx.createRadialGradient(px, py, 2, px, py, pr);
    pg.addColorStop(0, '#181818'); pg.addColorStop(0.7, '#4a4a4a'); pg.addColorStop(1, 'rgba(212,212,212,0)');
    rctx.fillStyle = pg; rctx.beginPath(); rctx.arc(px, py, pr, 0, Math.PI * 2); rctx.fill();
  }
  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.repeat.set(16, 16);
  return { map, roughMap };
}

function createPalmFrondTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  ctx.strokeStyle = '#4c752b'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(128, 505); ctx.lineTo(128, 12); ctx.stroke();

  for (let y = 480; y > 22; y -= 10) {
    const t = (480 - y) / 458;
    const len = Math.sin(Math.pow(t, 0.72) * Math.PI) * 118 + 12;
    const droop = 18 + t * 24;
    const shade = 75 + Math.floor(Math.sin(t * 9) * 16);
    [-1, 1].forEach((side) => {
      ctx.fillStyle = `rgb(${36 + (y % 12)}, ${shade + 24}, 26)`;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * len * 0.55, y - droop * 0.65, 128 + side * len, y - droop);
      ctx.quadraticCurveTo(128 + side * len * 0.55, y - droop * 0.2 + 5, 128, y + 6);
      ctx.closePath(); ctx.fill();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeafClusterTexture(hasBlossoms = false) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#3f2e21'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 240); ctx.lineTo(128, 110);
  ctx.moveTo(128, 165); ctx.lineTo(68, 115);
  ctx.moveTo(128, 155); ctx.lineTo(188, 108);
  ctx.stroke();

  for (let i = 0; i < 140; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.6) * 96;
    ctx.save();
    ctx.translate(128 + Math.cos(a) * r, 120 + Math.sin(a) * r * 0.88);
    ctx.rotate(Math.random() * Math.PI * 2);
    if (hasBlossoms && i % 6 === 0) {
      ctx.fillStyle = i % 12 === 0 ? '#ea580c' : '#dc2626';
    } else {
      const g = 72 + Math.floor(Math.random() * 58);
      ctx.fillStyle = `rgb(${28 + Math.floor(g * 0.28)}, ${g}, ${24 + Math.floor(g * 0.16)})`;
    }
    ctx.beginPath(); ctx.ellipse(0, 0, 10 + Math.random() * 14, 5 + Math.random() * 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const palmFrondMat = new THREE.MeshStandardMaterial({ map: createPalmFrondTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.72 });
const neemLeafMat = new THREE.MeshStandardMaterial({ map: createLeafClusterTexture(false), alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.82 });
const gulmoharLeafMat = new THREE.MeshStandardMaterial({ map: createLeafClusterTexture(true), alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.80 });

const archedFrondGeo = (() => {
  const geo = new THREE.PlaneGeometry(1.45, 3.2, 2, 7);
  geo.translate(0, 1.6, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 3.2;
    pos.setY(i, Math.sin(t * Math.PI * 0.82) * 1.15 - t * t * 1.25);
    pos.setZ(i, t * 2.6);
  }
  geo.computeVertexNormals();
  return geo;
})();

function createSidewalkPaverTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6c727c'; ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const shade = 104 + ((x * 7 + y * 13) % 24);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 4})`;
      ctx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKerbTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, 64, 32);
  ctx.fillStyle = '#18181b'; ctx.fillRect(64, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(14, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingFacadeTexture(wallHex, floors) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = wallHex; ctx.fillRect(0, 0, 512, 1024);

  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.025)';
    ctx.fillRect(Math.random() * 512, Math.random() * 1024, 3, 3);
  }
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = 'rgba(28, 24, 20, 0.08)';
    ctx.fillRect(Math.random() * 512, 0, 4 + Math.random() * 8, 160 + Math.random() * 420);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, 'rgba(20,18,16,0.28)'); grad.addColorStop(0.15, 'rgba(0,0,0,0)');
  grad.addColorStop(0.84, 'rgba(0,0,0,0.10)'); grad.addColorStop(1, 'rgba(15,15,15,0.38)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 1024);

  const groundH = 256, upperH = 768, floorPx = upperH / Math.max(1, floors - 1);
  for (let f = 0; f < floors - 1; f++) {
    const yTop = f * floorPx;
    ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.fillRect(0, yTop + floorPx - 14, 512, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, yTop + floorPx - 18, 512, 4);
    for (let col = 0; col < 3; col++) {
      const wx = 40 + col * 160, wy = yTop + floorPx * 0.2, ww = 108, wh = floorPx * 0.56;
      ctx.fillStyle = '#334155'; ctx.fillRect(wx - 8, wy - 10, ww + 16, 10);
      ctx.fillStyle = (f + col) % 3 === 0 ? '#1b3656' : '#0c1322'; ctx.fillRect(wx, wy, ww, wh);
      if ((f * 3 + col) % 4 === 0) {
        ctx.fillStyle = 'rgba(254, 212, 104, 0.34)'; ctx.fillRect(wx + 8, wy + 8, ww - 16, wh - 16);
      }
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 5; ctx.strokeRect(wx, wy, ww, wh);
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2.5;
      for (let gx = wx + 26; gx < wx + ww; gx += 26) { ctx.beginPath(); ctx.moveTo(gx, wy); ctx.lineTo(gx, wy + wh); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
    }
  }
  ctx.fillStyle = '#242b35'; ctx.fillRect(0, 768, 512, 256);
  for (let s = 0; s < 2; s++) {
    const sx = 32 + s * 240, sy = 808, sw = 208, sh = 212;
    ctx.fillStyle = s === 0 ? '#5b6675' : '#45505e'; ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    for (let ry = sy + 10; ry < sy + sh; ry += 14) ctx.fillRect(sx, ry, sw, 4);
    ctx.strokeStyle = '#18202c'; ctx.lineWidth = 6; ctx.strokeRect(sx, sy, sw, sh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function createSignboardTexture(shop) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = shop.bg; ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = shop.accent; ctx.lineWidth = 8; ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = shop.accent; ctx.font = 'bold 38px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(shop.badge ? `${shop.badge} ${shop.name}` : shop.name, 256, 62);
  ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px sans-serif';
  ctx.fillText(shop.sub, 256, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture(repeatX = 6) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eab308'; ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#18181b'; ctx.fillRect(64, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeatX, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDiversionSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#111827'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 240, 144);
  ctx.fillStyle = '#111827'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('ROAD DIVERSION', 128, 56);
  ctx.fillStyle = '#dc2626'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText('➜  SLOW', 128, 108);
  ctx.fillStyle = '#111827'; ctx.font = 'bold 18px sans-serif';
  ctx.fillText('BMC WORK IN PROGRESS', 128, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBestBusSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dc2626'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fef08a'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('BEST BUS STOP', 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ============================================================
   7. CITY LAYOUT, SOLID COLLISIONS & ELEVATION SOLVER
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
const diversionSpots = [
  { x: 3.6,  z: -26, rotY: 0 },
  { x: -24,  z: 3.6, rotY: Math.PI / 2 },
  { x: 51.6, z: 24,  rotY: Math.PI }
];

function addStaticCollider(x, z, w, d, height = 4, isBuilding = false) {
  staticColliders.push({ x, z, hw: w / 2, hd: d / 2, height, isBuilding });
}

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

function pushCircleOutOfBox(pos, radius, cx, cz, hw, hd) {
  const nearestX = Math.max(cx - hw, Math.min(pos.x, cx + hw));
  const nearestZ = Math.max(cz - hd, Math.min(pos.z, cz + hd));
  const dx = pos.x - nearestX, dz = pos.z - nearestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return false;
  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push; pos.z += (dz / dist) * push;
  } else {
    const ox = hw - Math.abs(pos.x - cx), oz = hd - Math.abs(pos.z - cz);
    if (ox < oz) pos.x += (pos.x >= cx ? ox + radius : -(ox + radius));
    else pos.z += (pos.z >= cz ? oz + radius : -(oz + radius));
  }
  return true;
}

function pushCircleOutOfVehicle(pos, radius, v) {
  const dx = pos.x - v.x, dz = pos.z - v.z;
  const cos = Math.cos(-v.yaw), sin = Math.sin(-v.yaw);
  const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
  const hw = v.cfg.width * 0.52, hd = v.cfg.length * 0.50;
  const nx = Math.max(-hw, Math.min(lx, hw)), nz = Math.max(-hd, Math.min(lz, hd));
  const rx = lx - nx, rz = lz - nz;
  const distSq = rx * rx + rz * rz;
  if (distSq >= radius * radius) return false;

  let plx = lx, plz = lz;
  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    plx += (rx / dist) * push; plz += (rz / dist) * push;
  } else {
    plx += (lx >= 0 ? hw - lx + radius : -(hw + lx + radius));
  }
  const wCos = Math.cos(v.yaw), wSin = Math.sin(v.yaw);
  pos.x = v.x + (plx * wCos - plz * wSin);
  pos.z = v.z + (plx * wSin + plz * wCos);
  return true;
}

function resolveCharacterCollisions(pos, radius, ignoreSelf = null) {
  for (let i = 0; i < staticColliders.length; i++) {
    const c = staticColliders[i];
    pushCircleOutOfBox(pos, radius, c.x, c.z, c.hw, c.hd);
  }
  for (let i = 0; i < vehicles.length; i++) pushCircleOutOfVehicle(pos, radius, vehicles[i]);
  if (ipsOfficerState && ignoreSelf !== ipsOfficerState) {
    const dx = pos.x - ipsOfficerState.x, dz = pos.z - ipsOfficerState.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < radius + 0.42) {
      const p = radius + 0.42 - d;
      pos.x += (dx / d) * p; pos.z += (dz / d) * p;
    }
  }
  for (let i = 0; i < pedestrians.length; i++) {
    const ped = pedestrians[i];
    if (ped === ignoreSelf) continue;
    const dx = pos.x - ped.x, dz = pos.z - ped.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < radius + 0.36) {
      const p = (radius + 0.36 - d) * 0.5;
      pos.x += (dx / d) * p; pos.z += (dz / d) * p;
    }
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -HALF_CITY - 5, HALF_CITY + 5);
  pos.z = THREE.MathUtils.clamp(pos.z, -HALF_CITY - 5, HALF_CITY + 5);
}

/* ============================================================
   8. MUMBAI TREES, 3D BUILDINGS, LANDMARKS & DIVERSIONS
   ============================================================ */
function buildMumbaiTree(x, y, z, type = 'neem') {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4e3928, roughness: 0.96 });
  const canopyGroup = new THREE.Group();

  if (type === 'palm') {
    let curY = 0, curX = 0;
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - i * 0.02, 0.24 - i * 0.02, 1.15, 8), barkMat);
      seg.position.set(curX + i * 0.06, curY + 0.55, 0);
      seg.rotation.z = -0.05 - i * 0.015;
      seg.castShadow = true;
      g.add(seg);
      curX += 0.07; curY += 1.08;
    }
    const cocoMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.65 });
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), cocoMat);
      nut.position.set(Math.cos(a) * 0.22, -0.15, Math.sin(a) * 0.22);
      canopyGroup.add(nut);
    }
    for (let i = 0; i < 10; i++) {
      const frond = new THREE.Mesh(archedFrondGeo, palmFrondMat);
      frond.rotation.y = (i / 10) * Math.PI * 2 + (i % 2) * 0.22;
      frond.rotation.x = i % 2 === 0 ? -0.18 : 0.14;
      frond.scale.setScalar(i % 2 === 0 ? 1.05 : 0.85);
      frond.castShadow = true;
      canopyGroup.add(frond);
    }
    canopyGroup.position.set(curX + 0.2, curY, 0);
    g.add(canopyGroup);
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.7, 8), barkMat);
    trunk.position.y = 1.35; trunk.castShadow = true; g.add(trunk);
    [[-0.55, 2.8, 0.3, 0.45, 0.25], [0.55, 2.85, -0.25, -0.45, -0.2], [0.05, 3.0, 0.55, 0.1, -0.42]].forEach(([bx, by, bz, rz, rx]) => {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 1.8, 6), barkMat);
      limb.position.set(bx, by, bz); limb.rotation.set(rx, 0, rz); limb.castShadow = true; g.add(limb);
    });
    const leafMat = type === 'gulmohar' ? gulmoharLeafMat : neemLeafMat;
    const cardGeo = new THREE.PlaneGeometry(2.55, 2.55);
    const clusters = [[0, 4.3, 0], [-1.25, 3.7, 0.55], [1.25, 3.8, -0.45], [0.35, 3.9, 1.2], [-0.45, 3.75, -1.15], [0, 5.0, 0.2], [-0.95, 4.45, -0.75], [0.95, 4.4, 0.75]];
    clusters.forEach(([cx, cy, cz], idx) => {
      for (let k = 0; k < 3; k++) {
        const card = new THREE.Mesh(cardGeo, leafMat);
        card.position.set(cx, cy, cz);
        card.rotation.y = (k * Math.PI) / 3 + idx * 0.4;
        card.rotation.x = (k - 1) * 0.22;
        card.castShadow = true; card.receiveShadow = true;
        canopyGroup.add(card);
      }
    });
    g.add(canopyGroup);
  }
  g.add(createContactShadow(4.2, 4.2, 0.42));
  scene.add(g);
  swayingTrees.push({ group: canopyGroup, phase: x * 0.3 + z * 0.2 });
  addStaticCollider(x, z, 0.72, 0.72, 4, false);
}

function buildIndianBuilding(x, z, w, h, d, wallHex, shopData, shopSide) {
  const floors = Math.max(2, Math.round(h / 3.4));
  const facadeTex = createBuildingFacadeTexture(wallHex, floors);
  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, bumpMap: facadeTex, bumpScale: 0.04, roughness: 0.88, envMapIntensity: 0.32 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.94 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xd6d3ce, roughness: 0.88 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.5 });

  const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  bldg.position.set(x, h / 2 + 0.26, z); bldg.castShadow = true; bldg.receiveShadow = true;
  scene.add(bldg);
  addStaticCollider(x, z, w, d, h + 1, true);

  const upperFloors = Math.min(3, floors - 1);
  for (let f = 1; f <= upperFloors; f++) {
    const fy = 0.26 + 3.8 + (f - 1) * ((h - 3.8) / Math.max(1, upperFloors));
    if (fy > h - 1.2) continue;
    const balW = (shopSide === 'E' || shopSide === 'W') ? d * 0.68 : w * 0.68;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.22, 0.95), concreteMat);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.75, 0.08), railMat);
    const balGroup = new THREE.Group();
    slab.position.set(0, 0, 0.45); rail.position.set(0, 0.45, 0.88);
    balGroup.add(slab, rail);
    if (shopSide === 'E') { balGroup.rotation.y = Math.PI / 2; balGroup.position.set(x + w / 2, fy, z); }
    else if (shopSide === 'W') { balGroup.rotation.y = -Math.PI / 2; balGroup.position.set(x - w / 2, fy, z); }
    else if (shopSide === 'N') { balGroup.rotation.y = Math.PI; balGroup.position.set(x, fy, z - d / 2); }
    else { balGroup.position.set(x, fy, z + d / 2); }
    scene.add(balGroup);
  }

  const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.62, d + 0.4), concreteMat);
  parapet.position.set(x, h + 0.54, z); scene.add(parapet);
  const tankBlue = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.55, 12), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.48 }));
  tankBlue.position.set(x - w * 0.2, h + 1.32, z - d * 0.15); scene.add(tankBlue);
  const tankBlack = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.25, 12), new THREE.MeshStandardMaterial({ color: 0x181f2a, roughness: 0.55 }));
  tankBlack.position.set(x + w * 0.18, h + 1.18, z + d * 0.15); scene.add(tankBlack);

  if (shopData) {
    const signTex = createSignboardTexture(shopData);
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, emissive: 0x333333, emissiveMap: signTex, emissiveIntensity: 0.65 });
    const awningMat = new THREE.MeshStandardMaterial({ color: shopData.bg, roughness: 0.75 });
    const signW = Math.min(w, d) * 0.80;
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(signW, 1.2, 0.24), signMat);
    const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.4, 0.12, 1.35), awningMat);
    if (shopSide === 'E') { signMesh.rotation.y = Math.PI / 2; signMesh.position.set(x + w / 2 + 0.16, 3.6, z); awningMesh.rotation.set(0, Math.PI / 2, -0.2); awningMesh.position.set(x + w / 2 + 0.68, 2.85, z); }
    else if (shopSide === 'W') { signMesh.rotation.y = -Math.PI / 2; signMesh.position.set(x - w / 2 - 0.16, 3.6, z); awningMesh.rotation.set(0, -Math.PI / 2, -0.2); awningMesh.position.set(x - w / 2 - 0.68, 2.85, z); }
    else if (shopSide === 'N') { signMesh.rotation.y = Math.PI; signMesh.position.set(x, 3.6, z - d / 2 - 0.16); awningMesh.rotation.set(-0.2, Math.PI, 0); awningMesh.position.set(x, 2.85, z - d / 2 - 0.68); }
    else { signMesh.position.set(x, 3.6, z + d / 2 + 0.16); awningMesh.rotation.x = 0.2; awningMesh.position.set(x, 2.85, z + d / 2 + 0.68); }
    scene.add(signMesh, awningMesh);
  }
}

function buildStreetLamp(x, z, armDirX, poleMat) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.4, 8), poleMat);
  pole.position.set(x, 3.2, z); pole.castShadow = true; scene.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat);
  arm.position.set(x + armDirX * 0.72, 6.3, z); scene.add(arm);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.12, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xffb347, emissiveIntensity: 0.0, roughness: 0.2 })
  );
  bulb.position.set(x + armDirX * 1.35, 6.22, z);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(7.8, 7.8),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, color: 0xffb74d, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  pool.rotation.x = -Math.PI / 2; pool.position.set(x + armDirX * 1.5, 0.03, z); pool.visible = false;
  scene.add(pool); bulb.userData.pool = pool; scene.add(bulb); streetLampBulbs.push(bulb);
}

function buildTempleGate(x, y, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = rotY;
  const saffron = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.68 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.25 });
  [-3.2, 3.2].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), cream);
    pillar.position.set(px, 2.6, 0); pillar.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.2, 4), gold);
    cap.position.set(px, 5.8, 0); g.add(pillar, cap);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.3, 1.1), saffron);
  beam.position.set(0, 4.9, 0); beam.castShadow = true;
  const kalash = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 8), gold);
  kalash.position.set(0, 6.4, 0); g.add(beam, kalash); scene.add(g);
}

function buildBestBusStop(x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, 0.26, z); g.rotation.y = rotY;
  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 1.8), red); roof.position.set(0, 2.55, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.12), steel); back.position.set(0, 1.25, -0.78);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.55), steel); bench.position.set(0, 0.55, -0.35);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.14), new THREE.MeshStandardMaterial({ map: createBestBusSignTexture() }));
  sign.position.set(0, 2.85, 0.85);
  [-1.9, 1.9].forEach((px) => { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 8), steel); post.position.set(px, 1.27, 0.65); g.add(post); });
  g.add(roof, back, bench, sign); scene.add(g);
  addStaticCollider(x, z, 2.1, 4.4, 2.8, false);
}

function buildRoadDiversion(x, z, rotY, hazardMat, signMat) {
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  [-1.2, 1.2].forEach((bx, idx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 0.18), hazardMat);
    bar.position.set(bx, 0.72, idx * 0.45); bar.rotation.y = -0.22; bar.castShadow = true;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), legMat);
    legL.position.set(bx - 0.8, 0.55, idx * 0.45);
    const legR = legL.clone(); legR.position.x = bx + 0.8;
    g.add(bar, legL, legR);
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  beacon.position.set(-1.2, 1.28, 0); g.add(beacon); blinkingBeacons.push(beacon);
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
  g.add(pole, board); scene.add(g);
  const isRotated = Math.abs(Math.sin(rotY)) > 0.7;
  addStaticCollider(x, z, isRotated ? 2.2 : 4.4, isRotated ? 4.4 : 2.2, 1.8, false);
}

function addOverheadWire(p1, p2, mat) {
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mid.y -= 1.1;
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(p1, mid, p2).getPoints(10)), mat));
}

function buildCityBase() {
  const { map: asphaltMap, roughMap: asphaltRough } = createAsphaltPBR();
  roadMaterialRef = new THREE.MeshStandardMaterial({
    map: asphaltMap, bumpMap: asphaltMap, bumpScale: 0.038,
    roughnessMap: asphaltRough, roughness: 0.88, metalness: 0.03, envMapIntensity: 0.35
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CITY_SPAN + 160, CITY_SPAN + 160), roadMaterialRef);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const hazardMatDivider = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(10), roughness: 0.75 });
  const hazardMatShort = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(4), roughness: 0.7 });
  const diversionSignMat = new THREE.MeshStandardMaterial({ map: createDiversionSignTexture(), roughness: 0.45 });
  const zebraMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.9 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
  const sidewalkTopMat = new THREE.MeshStandardMaterial({ map: createSidewalkPaverTexture(), roughness: 0.88, envMapIntensity: 0.3 });
  const sidewalkKerbMat = new THREE.MeshStandardMaterial({ map: createKerbTexture(), roughness: 0.82 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.6 });

  for (let i = 0; i <= GRID_COUNT; i++) roadCoords.push(-HALF_CITY + i * CELL_STEP);

  for (let r = 0; r < roadCoords.length; r++) {
    const rc = roadCoords[r];
    for (let seg = 0; seg < GRID_COUNT; seg++) {
      const segCenter = -HALF_CITY + seg * CELL_STEP + CELL_STEP / 2;
      const divH = new THREE.Mesh(new THREE.BoxGeometry(27, 0.48, 0.48), hazardMatDivider);
      divH.position.set(segCenter, 0.24, rc); divH.castShadow = true; divH.receiveShadow = true; scene.add(divH);
      addStaticCollider(segCenter, rc, 27, 0.54, 0.6, false);

      const divV = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 27), hazardMatDivider);
      divV.position.set(rc, 0.24, segCenter); divV.castShadow = true; divV.receiveShadow = true; scene.add(divV);
      addStaticCollider(rc, segCenter, 0.54, 27, 0.6, false);

      if (r >= 1 && r <= 3 && (seg + r) % 2 === 0) {
        const sbV = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.14, 0.95), hazardMatShort);
        sbV.position.set(rc, 0.07, segCenter); scene.add(sbV);
        speedBreakers.push({ x: rc, z: segCenter, hw: 6.5, hd: 0.85 });
      }
      if (r >= 1 && r <= 3 && (seg + r) % 2 === 1) {
        const sbH = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 12.8), hazardMatShort);
        sbH.position.set(segCenter, 0.07, rc); scene.add(sbH);
        speedBreakers.push({ x: segCenter, z: rc, hw: 0.85, hd: 6.5 });
      }
      if (r >= 1 && r <= 3) {
        for (let zOff = -4.5; zOff <= 4.5; zOff += 1.8) {
          const zBar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.2), zebraMat);
          zBar.rotation.x = -Math.PI / 2; zBar.position.set(rc + zOff, 0.015, segCenter - 15.5);
          zBar.receiveShadow = true; scene.add(zBar);
        }
      }
    }
  }

  diversionSpots.forEach((d) => buildRoadDiversion(d.x, d.z, d.rotY, hazardMatShort, diversionSignMat));

  const plasterColors = ['#e8c49b', '#dca783', '#ead99e', '#cfa995', '#b9cedc', '#e6b8a8', '#d7c8ae', '#cad8be'];
  let blockIdx = 0, shopIdx = 0;

  for (let gx = 0; gx < GRID_COUNT; gx++) {
    for (let gz = 0; gz < GRID_COUNT; gz++) {
      const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
      const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;

      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_SIZE, 0.26, BLOCK_SIZE),
        [sidewalkKerbMat, sidewalkKerbMat, sidewalkTopMat, sidewalkTopMat, sidewalkKerbMat, sidewalkKerbMat]
      );
      slab.position.set(cx, 0.13, cz); slab.receiveShadow = true; scene.add(slab);

      if (gx === 1 && gz === 1) {
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_SIZE - 1, 0.34, BLOCK_SIZE - 1), new THREE.MeshStandardMaterial({ color: 0xf4e4ba, roughness: 0.78 }));
        plaza.position.set(cx, 0.17, cz); plaza.receiveShadow = true; scene.add(plaza);
        spawnLandmark(ASSETS.landmarks.temple, cx - 1, 0.34, cz, 0, 'temple');
        addStaticCollider(cx - 1, cz, 14, 14, 14, true);
        buildTempleGate(cx + 15.2, 0.34, cz, Math.PI / 2);
        buildMumbaiTree(cx + 12.2, 0.34, cz - 12.2, 'palm');
        buildMumbaiTree(cx + 12.2, 0.34, cz + 12.2, 'palm');
      } else {
        const h1 = 10 + ((blockIdx * 5) % 12);
        buildIndianBuilding(cx - 6, cz - 6, 14, h1, 14, plasterColors[blockIdx % plasterColors.length], MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length], 'W');

        if (gx === 2 && gz === 1) {
          buildIndianBuilding(cx + 7, cz - 7, 12, 11, 12, '#ead99e', MUMBAI_SHOPS[0], 'W');
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 8, 0.26, cz + 9, -Math.PI / 2, 'shop');
          addStaticCollider(cx - 8, cz + 9, 3.2, 3.2, 3.1, false);
          spawnFoodStall(cx - 12.5, 0.26, cz + 1, 'Eat Vada Pav & Chaat (+35 HP, ₹60)');
          buildBestBusStop(cx + 14.5, cz + 8, Math.PI / 2);
          buildMumbaiTree(cx + 13, 0.26, cz - 14, 'gulmohar');
        } else if (gx === 1 && gz === 2) {
          buildIndianBuilding(cx + 7, cz + 7, 12, 13, 12, '#e8c49b', MUMBAI_SHOPS[1], 'E');
          spawnLandmark(ASSETS.landmarks.bhelpuri, cx - 7, 0.26, cz + 9, Math.PI, 'shop');
          addStaticCollider(cx - 7, cz + 9, 3.2, 3.2, 3.1, false);
          buildMumbaiTree(cx + 13, 0.26, cz - 12, 'neem');
        } else if (gx === 2 && gz === 2) {
          buildIndianBuilding(cx + 7, cz + 7, 13, 12, 12, '#dca783', MUMBAI_SHOPS[5], 'W');
          spawnFoodStall(cx - 12.2, 0.26, cz + 10, 'Eat Mumbai Street Food (+35 HP, ₹60)');
          buildBestBusStop(cx - 14.6, cz - 3, -Math.PI / 2);
          buildMumbaiTree(cx - 13.5, 0.26, cz - 13.5, 'gulmohar');
        } else {
          const h2 = 7 + ((blockIdx * 3) % 9);
          buildIndianBuilding(cx + 7, cz + 7, 13, h2, 12, plasterColors[(blockIdx + 3) % plasterColors.length], MUMBAI_SHOPS[shopIdx++ % MUMBAI_SHOPS.length], 'E');
          if (blockIdx % 2 === 0) buildMumbaiTree(cx - 13.5, 0.26, cz + 13.5, blockIdx % 4 === 0 ? 'palm' : 'neem');
        }
      }

      const pA = new THREE.Vector3(cx + BLOCK_SIZE / 2 - 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      const pB = new THREE.Vector3(cx - BLOCK_SIZE / 2 + 1, 6.2, cz + BLOCK_SIZE / 2 - 1);
      buildStreetLamp(pA.x, pA.z, 1, poleMat);
      buildStreetLamp(pB.x, pB.z, -1, poleMat);
      addOverheadWire(pA, pB, wireMat);
      addOverheadWire(new THREE.Vector3(pA.x, pA.y - 0.35, pA.z), new THREE.Vector3(pB.x, pB.y - 0.35, pB.z), wireMat);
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
  holder.position.set(x, y, z); holder.rotation.y = rotY;
  const fallback = createFallbackLandmark(type, cfg.size);
  holder.add(fallback); scene.add(holder);
  loadGLBQueued(cfg.file).then((gltf) => {
    if (!gltf) return;
    holder.remove(fallback);
    holder.add(normalizeModel(gltf.scene.clone(true), cfg.size, cfg.axis || 'max', 0, false));
  });
}

function spawnFoodStall(x, y, z, label) {
  spawnLandmark(ASSETS.landmarks.thela, x, y, z, Math.PI / 2, 'shop');
  addStaticCollider(x, z, 2.4, 1.5, 2.2, false);
  interactables.push({
    type: 'food', label, pos: new THREE.Vector3(x + 1.8, y, z),
    action: () => {
      if (playerState.cash >= 60) {
        playerState.cash -= 60;
        playerState.hp = Math.min(100, playerState.hp + 35);
        updateHUDStats();
        showToast('Fresh Mumbai Chaat enjoyed! +35 HP');
      } else showToast('Not enough ₹!');
    }
  });
}

/* ============================================================
   9. 3D IN-HAND IPHONE PROP
   ============================================================ */
const phone3D = new THREE.Group();
phone3D.position.set(-0.32, -0.22, -0.75);
phone3D.rotation.set(0.15, 0.35, 0);
phone3D.visible = false;
camera.add(phone3D);

function initPhone3DProp() {
  loadGLBQueued(ASSETS.landmarks.iphone).then((gltf) => {
    if (!gltf) return;
    phone3D.add(normalizeModel(gltf.scene.clone(true), ASSETS.landmarks.iphone.size, 'max', 0, false));
  });
}

/* ============================================================
   10. CHARACTER-SPACE QUATERNION RIGGING & HUMAN ANIMATIONS
   ============================================================ */
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const _qA = new THREE.Quaternion(), _qB = new THREE.Quaternion(), _qC = new THREE.Quaternion();

function buildCharacterRig(normalizedOuter, gltfRoot) {
  normalizedOuter.updateMatrixWorld(true);
  const qRootInv = normalizedOuter.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bones = {};
  gltfRoot.traverse((n) => {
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

  const info = {};
  Object.entries(bones).forEach(([key, bone]) => {
    if (!bone || !bone.parent) return;
    const qParentChar = qRootInv.clone().multiply(bone.parent.getWorldQuaternion(new THREE.Quaternion()));
    info[key] = { bone, qRest: bone.quaternion.clone(), qParentChar, qParentCharInv: qParentChar.clone().invert() };
  });

  const measureArmDrop = (armKey, foreKey) => {
    const a = bones[armKey], f = bones[foreKey] || (a && a.children[0]);
    if (!a || !f) return 0;
    const dir = f.getWorldPosition(new THREE.Vector3()).sub(a.getWorldPosition(new THREE.Vector3())).applyQuaternion(qRootInv).normalize();
    return Math.max(0, Math.atan2(Math.abs(dir.x), Math.max(0.01, -dir.y)) - 0.16);
  };
  return { info, lArmDrop: measureArmDrop('lArm', 'lFore'), rArmDrop: measureArmDrop('rArm', 'rFore') };
}

function setBoneCharDelta(rig, key, rotX = 0, rotY = 0, rotZ = 0, blend = 1.0) {
  const entry = rig?.info?.[key];
  if (!entry) return;
  _qA.setFromAxisAngle(AXIS_Z, rotZ);
  _qB.setFromAxisAngle(AXIS_X, rotX);
  _qC.setFromAxisAngle(AXIS_Y, rotY);
  _qA.premultiply(_qB).premultiply(_qC);
  const target = entry.qParentCharInv.clone().multiply(_qA).multiply(entry.qParentChar).multiply(entry.qRest);
  if (blend >= 0.99) entry.bone.quaternion.copy(target);
  else entry.bone.quaternion.slerp(target, blend);
}

function animateHumanRig(rig, dt, elapsed, speed, phase, headLookYaw = 0, sprinting = false) {
  if (!rig) return 0;
  const blend = Math.min(1, dt * 11);
  if (speed > 0.12) {
    const s = Math.sin(phase), c = Math.cos(phase), amp = sprinting ? 0.65 : 0.42;
    setBoneCharDelta(rig, 'lThigh', -s * amp, 0, 0, blend);
    setBoneCharDelta(rig, 'rThigh',  s * amp, 0, 0, blend);
    setBoneCharDelta(rig, 'lCalf',   Math.max(0, -c) * amp * 1.15, 0, 0, blend);
    setBoneCharDelta(rig, 'rCalf',   Math.max(0,  c) * amp * 1.15, 0, 0, blend);
    setBoneCharDelta(rig, 'lArm',    s * amp * 0.72, 0, -rig.lArmDrop, blend);
    setBoneCharDelta(rig, 'rArm',   -s * amp * 0.72, 0,  rig.rArmDrop, blend);
    setBoneCharDelta(rig, 'lFore',  -(sprinting ? 0.68 : 0.22), 0, 0, blend);
    setBoneCharDelta(rig, 'rFore',  -(sprinting ? 0.68 : 0.22), 0, 0, blend);
    setBoneCharDelta(rig, 'spine',   sprinting ? 0.10 : 0.03, s * 0.07, 0, blend);
    setBoneCharDelta(rig, 'head',    0, headLookYaw, 0, blend);
    return Math.abs(Math.sin(phase)) * (sprinting ? 0.06 : 0.03);
  }
  const breath = Math.sin(elapsed * 2.1 + phase) * 0.025;
  setBoneCharDelta(rig, 'lThigh', 0, 0, 0, blend);
  setBoneCharDelta(rig, 'rThigh', 0, 0, 0, blend);
  setBoneCharDelta(rig, 'lCalf',  0, 0, 0, blend);
  setBoneCharDelta(rig, 'rCalf',  0, 0, 0, blend);
  setBoneCharDelta(rig, 'lArm',   0, 0, -rig.lArmDrop, blend);
  setBoneCharDelta(rig, 'rArm',   0, 0,  rig.rArmDrop, blend);
  setBoneCharDelta(rig, 'lFore', -0.10, 0, 0, blend);
  setBoneCharDelta(rig, 'rFore', -0.10, 0, 0, blend);
  setBoneCharDelta(rig, 'spine',  breath, 0, 0, blend);
  setBoneCharDelta(rig, 'head',   0, headLookYaw, 0, blend);
  return 0;
}

function applySeatedDriverPose(rig, steerAngle = 0) {
  if (!rig) return;
  const st = steerAngle * 0.55;
  setBoneCharDelta(rig, 'lThigh', -1.42,  0.12, 0, 1.0);
  setBoneCharDelta(rig, 'rThigh', -1.42, -0.12, 0, 1.0);
  setBoneCharDelta(rig, 'lCalf',   1.38,  0,    0, 1.0);
  setBoneCharDelta(rig, 'rCalf',   1.38,  0,    0, 1.0);
  setBoneCharDelta(rig, 'lArm',   -0.96 - st * 0.35, -0.18, -rig.lArmDrop, 1.0);
  setBoneCharDelta(rig, 'rArm',   -0.96 + st * 0.35,  0.18,  rig.rArmDrop, 1.0);
  setBoneCharDelta(rig, 'lFore',  -0.36, 0, 0, 1.0);
  setBoneCharDelta(rig, 'rFore',  -0.36, 0, 0, 1.0);
  setBoneCharDelta(rig, 'spine',   0.08, -st * 0.12, 0, 1.0);
  setBoneCharDelta(rig, 'head',    0,     st * 0.45, 0, 1.0);
}

function stripRootXZMotion(clip) {
  const cleaned = clip.clone();
  cleaned.tracks = cleaned.tracks.map((track) => {
    if (/\.position$/i.test(track.name) && /(hips|pelvis|root)/i.test(track.name)) {
      const t = track.clone();
      const vals = t.values; const x0 = vals[0], z0 = vals[2];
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
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), new THREE.MeshStandardMaterial({ color: 0xb97a49 }));
  head.position.y = 1.54;
  g.add(body, head);
  return g;
}

function createSeatedAIDriver(style = 'car') {
  const g = new THREE.Group();
  const shirtHex = style === 'auto' ? 0xb59b6b : (style === 'truck' ? 0x2563eb : 0xf1f5f9);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb57546, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.9 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: style === 'auto' ? 0x8b734b : 0x1e293b, roughness: 0.9 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.48, 0.22), shirtMat); torso.position.set(0, 0.74, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 12), skinMat); head.position.set(0, 1.12, 0.02);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat); hair.position.set(0, 1.14, 0.01);
  [-0.22, 0.22].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.48, 8), shirtMat);
    arm.position.set(ax, 0.80, 0.20); arm.rotation.x = Math.PI / 2.4;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
    hand.position.set(ax * 0.75, 0.74, 0.42);
    g.add(arm, hand);
  });
  [-0.11, 0.11].forEach((lx) => {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.44, 8), pantsMat);
    thigh.position.set(lx, 0.48, 0.18); thigh.rotation.x = Math.PI / 2;
    g.add(thigh);
  });
  g.add(torso, head, hair);
  return g;
}

/* ============================================================
   11. PLAYER, VEHICLES, NPCS & IPS OFFICER
   ============================================================ */
const playerState = {
  group: new THREE.Group(), contactShadow: null,
  mixer: null, actions: {}, hasRealWalk: false, hasRealRun: false, currentAnim: null,
  rig: null, walkPhase: 0,
  pos: new THREE.Vector3(8.5, 0.26, 12), velX: 0, velZ: 0, yaw: 0,
  mode: 'foot', vehicle: null, cash: 2500, hp: 100
};

function initPlayer() {
  const fallback = createFallbackHuman(0xb91c1c);
  playerState.contactShadow = createContactShadow(0.92, 0.92, 0.58);
  playerState.group.add(fallback, playerState.contactShadow);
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
        a.setLoop(THREE.LoopRepeat, Infinity); a.clampWhenFinished = false;
        return a;
      };
      playerState.actions.idle = makeAction(idleClip);
      if (walkClip) { playerState.actions.walk = makeAction(walkClip); playerState.hasRealWalk = true; }
      if (runClip) { playerState.actions.run = makeAction(runClip); playerState.hasRealRun = true; }
      else if (walkClip) playerState.actions.run = playerState.actions.walk;
      playPlayerAnim('idle'); playerState.mixer.update(0.01);
    }
    const norm = normalizeModel(gltf.scene, 1.76, 'height', 0, false);
    playerState.group.add(norm);
    playerState.rig = buildCharacterRig(norm, gltf.scene);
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
  next.stopFading(); next.enabled = true;
  next.setEffectiveTimeScale(name === 'run' && !playerState.hasRealRun ? 1.45 : 1.0);
  next.setEffectiveWeight(1); next.reset().play();
  if (prev) prev.crossFadeTo(next, 0.2, false);
  playerState.currentAnim = name;
}

const vehicles = [];

function createFallbackVehicle(cfg) {
  const g = new THREE.Group();
  const h = cfg.audio === '2stroke' ? 1.55 : cfg.audio === 'diesel' ? 2.5 : 1.5;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width, h * 0.55, cfg.length),
    new THREE.MeshPhysicalMaterial({ color: cfg.color, roughness: 0.35, metalness: 0.25, clearcoat: 0.8 })
  );
  body.position.y = 0.45 + h * 0.27; body.castShadow = true; g.add(body);
  return g;
}

function detectSafeWheels(vehicleGroup, vehicleLength) {
  vehicleGroup.updateMatrixWorld(true);
  const wheelNameRe = /(^|[^a-z])(wheel|tyre|tire)([^a-z]|$)/i;
  const excludeRe = /(steer|arch|well|body|chassis|door|hood|bonnet|boot|trunk|roof|trim|primary|mirror|glass|window|seat|interior|bumper|fender|spare|light|lamp|grille|axle|brake|caliper|disc|hub|mud)/i;
  const found = [], front = [];
  const nodePos = new THREE.Vector3(), boxCenter = new THREE.Vector3(), boxSize = new THREE.Vector3(), groupOrigin = new THREE.Vector3();
  vehicleGroup.getWorldPosition(groupOrigin);
  vehicleGroup.traverse((node) => {
    if (!node.name || !wheelNameRe.test(node.name) || excludeRe.test(node.name)) return;
    let p = node.parent; while (p) { if (found.includes(p)) return; p = p.parent; }
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return;
    box.getSize(boxSize); box.getCenter(boxCenter); node.getWorldPosition(nodePos);
    const maxDim = Math.max(boxSize.x, boxSize.y, boxSize.z);
    if (maxDim > 0.22 && maxDim < vehicleLength * 0.34 && (boxCenter.y - groupOrigin.y) < 0.95 && nodePos.distanceTo(boxCenter) < 0.18) {
      found.push(node);
      if (/(front|_fr|_fl|\bfr\b|\bfl\b)/i.test(node.name)) front.push(node);
    }
  });
  return { wheels: found, frontWheels: front };
}

function attachVehicleLights(chassisPivot, cfg) {
  const headlights = [], brakelights = [];
  const xOff = cfg.width * 0.34, zFront = cfg.length * 0.49, zBack = -cfg.length * 0.49;
  const yLight = cfg.audio === 'diesel' ? 0.95 : 0.72;

  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.width * 2.2, 11),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, color: 0xfff5cc, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.04, zFront + 5.6); beam.visible = false;
  chassisPivot.add(beam); headlights.push(beam);

  const brkMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  [-xOff, xOff].forEach((bx) => {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), brkMat);
    orb.position.set(bx, yLight, zBack - 0.05); orb.visible = false;
    chassisPivot.add(orb); brakelights.push(orb);
  });
  const entry = { headlights, brakelights };
  vehicleLightGroups.push(entry);
  return entry;
}

function spawnVehicle(key, x, z, yaw = 0, isAI = false) {
  const cfg = ASSETS.vehicles[key] || ASSETS.vehicles.auto;
  const group = new THREE.Group();
  group.position.set(x, 0, z); group.rotation.y = yaw;
  const chassis = new THREE.Group(); chassis.rotation.order = 'YXZ';
  group.add(chassis, createContactShadow(cfg.width * 1.25, cfg.length * 1.15, 0.75));

  const fallback = createFallbackVehicle(cfg);
  chassis.add(fallback);
  const lights = attachVehicleLights(chassis, cfg);

  let aiDriver = null;
  if (isAI) {
    aiDriver = createSeatedAIDriver(cfg.driverSeat.style);
    aiDriver.position.set(cfg.driverSeat.x, cfg.driverSeat.y, cfg.driverSeat.z);
    aiDriver.scale.setScalar(cfg.driverSeat.scale);
    chassis.add(aiDriver);
  }
  scene.add(group);

  const v = {
    key, cfg, group, chassis, lights, aiDriver,
    x, z, yaw, isAI, velX: 0, velZ: 0, forwardSpeed: 0,
    steerAngle: 0, roll: 0, pitch: 0, pitchVel: 0,
    bounceY: 0, bounceVel: 0, lastBumpTime: 0,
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
    v.wheels = detected.wheels; v.frontWheels = detected.frontWheels;
  });
  return v;
}

function spawnStarterFleet() {
  spawnVehicle('auto',    3.6, 12, 0, false);
  spawnVehicle('scorpio', 3.6, 22, 0, false);
  spawnVehicle('truck',  -3.6, 22, Math.PI, false);

  [
    { type: 'auto',    x: -44.4, z: -20,   yaw: 0 },
    { type: 'scorpio', x:  44.4, z:  10,   yaw: Math.PI },
    { type: 'auto',    x: -10,   z: -44.4, yaw: Math.PI / 2 },
    { type: 'truck',   x:  15,   z:  51.6, yaw: Math.PI / 2 },
    { type: 'scorpio', x: -51.6, z:  30,   yaw: Math.PI },
    { type: 'auto',    x:  51.6, z: -30,   yaw: 0 }
  ].forEach((s) => spawnVehicle(s.type, s.x, s.z, s.yaw, true));
}

function resolveVehicleCollisions(v) {
  const rad = v.cfg.width * 0.56;
  const pos = { x: v.x, z: v.z };
  let hit = false;
  const offset = v.cfg.length * 0.28, sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  const probes = [
    { x: v.x + sin * offset, z: v.z + cos * offset },
    { x: v.x - sin * offset, z: v.z - cos * offset }
  ];
  for (let p = 0; p < probes.length; p++) {
    const pr = probes[p], ox = pr.x, oz = pr.z;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (pushCircleOutOfBox(pr, rad, c.x, c.z, c.hw, c.hd)) hit = true;
    }
    pos.x += (pr.x - ox); pos.z += (pr.z - oz);
  }
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i]; if (o === v) continue;
    const dx = pos.x - o.x, dz = pos.z - o.z;
    const minDist = (v.cfg.width + o.cfg.width) * 0.58;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < minDist) {
      const push = minDist - d;
      pos.x += (dx / d) * push; pos.z += (dz / d) * push; hit = true;
    }
  }
  if (hit) {
    const corrX = pos.x - v.x, corrZ = pos.z - v.z;
    v.x = pos.x; v.z = pos.z;
    const len = Math.hypot(corrX, corrZ);
    if (len > 0.001) {
      const nx = corrX / len, nz = corrZ / len;
      const vn = v.velX * nx + v.velZ * nz;
      if (vn < 0) {
        if (Math.abs(vn) > 3.5 && v === playerState.vehicle) {
          audio.playThud(Math.min(1, Math.abs(vn) / 14));
          cameraShake = Math.min(0.42, Math.abs(vn) * 0.025);
        }
        v.velX -= 1.25 * vn * nx; v.velZ -= 1.25 * vn * nz;
      }
    }
  }
  v.x = THREE.MathUtils.clamp(v.x, -HALF_CITY - 4, HALF_CITY + 4);
  v.z = THREE.MathUtils.clamp(v.z, -HALF_CITY - 4, HALF_CITY + 4);
}

const pedestrians = [];
const npcMixers = [];
let ipsOfficerState = null;

function initIPSOfficer(x, z, baseYaw) {
  const holder = new THREE.Group();
  const y = getGroundHeight(x, z);
  holder.position.set(x, y, z); holder.rotation.y = baseYaw;
  holder.add(createContactShadow(0.95, 0.95, 0.6));
  const fb = createFallbackHuman(0x92400e); holder.add(fb); scene.add(holder);
  ipsOfficerState = { x, z, y, baseYaw, group: holder, rig: null, alertTimer: 0 };
  loadGLBQueued(ASSETS.ipsOfficer.file).then((gltf) => {
    if (!gltf) return;
    holder.remove(fb);
    const clone = gltf.scene.clone(true);
    const norm = normalizeModel(clone, ASSETS.ipsOfficer.height, 'height', 0, false);
    holder.add(norm);
    ipsOfficerState.rig = buildCharacterRig(norm, clone);
  });
}

function spawnPedestrians() {
  const colors = [0xec4899, 0x10b981, 0x6366f1];
  [
    { x: 8.6,   z: -6,  axis: 'z', min: -38, max: -8 },
    { x: 8.6,   z: 18,  axis: 'z', min: 10,  max: 38 },
    { x: -8.6,  z: 22,  axis: 'z', min: 10,  max: 38 },
    { x: 39.2,  z: -20, axis: 'z', min: -38, max: -10 },
    { x: -39.2, z: 18,  axis: 'z', min: 10,  max: 38 },
    { x: 18,    z: 8.6, axis: 'x', min: 10,  max: 38 }
  ].forEach((spot, i) => {
    const cfg = ASSETS.npcs[i % ASSETS.npcs.length];
    const group = new THREE.Group();
    const y = getGroundHeight(spot.x, spot.z);
    group.position.set(spot.x, y, spot.z);
    group.add(createContactShadow(0.85, 0.85, 0.52));
    const fb = createFallbackHuman(colors[i % colors.length]);
    group.add(fb); scene.add(group);

    const ped = {
      group, x: spot.x, y, z: spot.z, axis: spot.axis, min: spot.min, max: spot.max,
      dir: i % 2 === 0 ? 1 : -1, yaw: spot.axis === 'z' ? (i % 2 === 0 ? 0 : Math.PI) : Math.PI / 2,
      baseSpeed: 1.32 + (i % 3) * 0.16, curSpeed: 0, phase: i * 1.9,
      pauseTimer: 0, nextPause: 4 + (i * 2.3) % 7, lookYaw: 0, hasRealAnim: false, rig: null
    };
    pedestrians.push(ped);

    loadGLBQueued(cfg.file).then((gltf) => {
      if (!gltf) return;
      group.remove(fb);
      const clone = SkeletonUtils.clone(gltf.scene);
      const walkClip = (gltf.animations || []).find((c) => c.duration > 0.35 && /walk|strut/i.test(c.name));
      if (walkClip) {
        const mixer = new THREE.AnimationMixer(clone);
        const action = mixer.clipAction(stripRootXZMotion(walkClip));
        action.play(); mixer.update(0.01);
        npcMixers.push({ mixer, ped, action });
        ped.hasRealAnim = true;
      }
      const norm = normalizeModel(clone, cfg.height, 'height', 0, false);
      group.add(norm);
      ped.rig = buildCharacterRig(norm, clone);
    });
  });
}

/* ============================================================
   12. FULL 360° HORIZONTAL + VERTICAL CAMERA & INPUTS
   ============================================================ */
const input = { forward: 0, right: 0, sprint: false, gas: false, brake: false, left: false, rightBtn: false };
const keys = {};

let camYaw = 0, camPitch = 0.24;
let dragPointerId = null, lastDragX = 0, lastDragY = 0;
let manualCamTimer = 0, cameraShake = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (appState !== 'playing' || e.target !== canvas) return;
  audio.init();
  dragPointerId = e.pointerId; lastDragX = e.clientX; lastDragY = e.clientY;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragPointerId) return;
  const dx = e.clientX - lastDragX, dy = e.clientY - lastDragY;
  lastDragX = e.clientX; lastDragY = e.clientY;
  camYaw -= dx * 0.0068;
  camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.06, 1.18);
  manualCamTimer = 2.8;
});
const endDrag = (e) => { if (e.pointerId === dragPointerId) dragPointerId = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  if (appState !== 'playing') return;
  audio.init();
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'f' || k === 'e') handlePrimaryAction();
  if (k === 'h') triggerHorn();
  if (k === 'p') togglePhone();
  if (k === 'c') cycleCamera();
  if (k === 'm') openMapModal();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

const joyBase = document.getElementById('joystick-base');
const joyKnob = document.getElementById('joystick-knob');
let joyTouchId = null;

function updateJoystick(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const maxR = 40;
  let dx = clientX - cx, dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  input.right = dx / maxR; input.forward = -dy / maxR;
}
joyBase.addEventListener('pointerdown', (e) => {
  e.stopPropagation(); audio.init();
  joyTouchId = e.pointerId; joyBase.setPointerCapture(e.pointerId);
  updateJoystick(e.clientX, e.clientY);
});
joyBase.addEventListener('pointermove', (e) => { if (e.pointerId === joyTouchId) updateJoystick(e.clientX, e.clientY); });
const resetJoy = (e) => {
  if (e.pointerId !== joyTouchId) return;
  joyTouchId = null; joyKnob.style.transform = 'translate(0px, 0px)';
  input.forward = 0; input.right = 0;
};
joyBase.addEventListener('pointerup', resetJoy);
joyBase.addEventListener('pointercancel', resetJoy);

function bindHoldButton(id, prop) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); e.stopPropagation(); audio.init(); input[prop] = true; el.classList.add('active'); };
  const off = (e) => { e.preventDefault(); input[prop] = false; el.classList.remove('active'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
bindHoldButton('btn-gas', 'gas');
bindHoldButton('btn-brake', 'brake');
bindHoldButton('btn-left', 'left');
bindHoldButton('btn-right', 'rightBtn');
bindHoldButton('btn-sprint', 'sprint');

/* ============================================================
   13. MENUS, SPLASH SCREEN, 100% RESOURCE PRELOADER & MAP MODAL
   ============================================================ */
function syncMusicButtons() {
  const mBtn = document.getElementById('btn-music-toggle');
  const hBtn = document.getElementById('btn-music-hud');
  if (mBtn) {
    mBtn.textContent = musicEnabled ? '🎵 Music: ON' : '🔇 Music: OFF';
    mBtn.classList.toggle('active-toggle', musicEnabled);
  }
  if (hBtn) {
    hBtn.textContent = musicEnabled ? '🎵' : '🔇';
    hBtn.classList.toggle('ultra-on', musicEnabled);
  }
  audio.syncMusic();
}

function syncGraphicsButtons() {
  const mBtn = document.getElementById('btn-gfx-menu');
  const hBtn = document.getElementById('btn-gfx');
  if (mBtn) {
    mBtn.textContent = ultraGraphicsEnabled ? '✨ Ultra GFX' : '⚡ Fast GFX';
    mBtn.classList.toggle('active-toggle', ultraGraphicsEnabled);
  }
  if (hBtn) {
    hBtn.textContent = ultraGraphicsEnabled ? 'ULTRA' : 'FAST';
    hBtn.classList.toggle('ultra-on', ultraGraphicsEnabled);
  }
}

function toggleMusic() {
  audio.init();
  musicEnabled = !musicEnabled;
  syncMusicButtons();
  if (appState === 'playing') showToast(musicEnabled ? 'Mumbai Music ON' : 'Music Muted');
}

function toggleGraphics() {
  ultraGraphicsEnabled = !ultraGraphicsEnabled;
  syncGraphicsButtons();
  if (appState === 'playing') showToast(ultraGraphicsEnabled ? 'Ultra Post-Processing ON' : 'Fast Performance Mode');
}

function drawFullCityMap() {
  const c = document.getElementById('full-map-canvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.fillStyle = '#0a1222'; ctx.fillRect(0, 0, W, H);

  const margin = 24;
  const mapSpan = W - margin * 2;
  const toXY = (wx, wz) => ({
    x: margin + ((wx + HALF_CITY) / CITY_SPAN) * mapSpan,
    y: margin + ((wz + HALF_CITY) / CITY_SPAN) * mapSpan
  });

  // City blocks
  ctx.fillStyle = '#18243a';
  for (let gx = 0; gx < GRID_COUNT; gx++) {
    for (let gz = 0; gz < GRID_COUNT; gz++) {
      const cx = -HALF_CITY + gx * CELL_STEP + CELL_STEP / 2;
      const cz = -HALF_CITY + gz * CELL_STEP + CELL_STEP / 2;
      const tl = toXY(cx - BLOCK_SIZE / 2, cz - BLOCK_SIZE / 2);
      const br = toXY(cx + BLOCK_SIZE / 2, cz + BLOCK_SIZE / 2);
      ctx.fillStyle = (gx === 1 && gz === 1) ? '#452c16' : '#18243a';
      ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
  }

  // Roads
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 10;
  for (let i = 0; i <= GRID_COUNT; i++) {
    const rc = -HALF_CITY + i * CELL_STEP;
    const h1 = toXY(-HALF_CITY, rc), h2 = toXY(HALF_CITY, rc);
    ctx.beginPath(); ctx.moveTo(h1.x, h1.y); ctx.lineTo(h2.x, h2.y); ctx.stroke();
    const v1 = toXY(rc, -HALF_CITY), v2 = toXY(rc, HALF_CITY);
    ctx.beginPath(); ctx.moveTo(v1.x, v1.y); ctx.lineTo(v2.x, v2.y); ctx.stroke();
  }

  // Landmarks
  const drawPin = (wx, wz, color, label) => {
    const p = toXY(wx, wz);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, p.x, p.y - 9);
  };
  drawPin(-24, -24, '#f97316', 'Siddhivinayak Temple');
  drawPin(24, -24, '#a855f7', 'Mumbai Medical & Bhel');
  drawPin(24, 24, '#a855f7', 'Royal Bakery & Thela');
  drawPin(-24, 24, '#a855f7', 'Sharma Chai');

  // BMC Road Diversions
  diversionSpots.forEach((d) => {
    const p = toXY(d.x, d.z);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
  });

  // Live Vehicles
  vehicles.forEach((v) => {
    const p = toXY(v.x, v.z);
    ctx.fillStyle = v.key === 'auto' ? '#facc15' : '#38bdf8';
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  });

  // Live Player Dot
  const px = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const pz = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;
  const pp = toXY(px, pz);
  ctx.fillStyle = '#4ade80';
  ctx.beginPath(); ctx.arc(pp.x, pp.y, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
}

function openMapModal() {
  drawFullCityMap();
  document.getElementById('map-modal').classList.add('open');
}
function closeMapModal() { document.getElementById('map-modal').classList.remove('open'); }
function openAboutModal() { document.getElementById('about-modal').classList.add('open'); }
function closeAboutModal() { document.getElementById('about-modal').classList.remove('open'); }

function showMainMenu() {
  appState = 'menu';
  document.getElementById('game-hud').classList.remove('active');
  document.getElementById('main-menu').classList.remove('hidden');
  togglePhone(false);
  if (worldBooted) document.getElementById('btn-start-game').textContent = '▶ Resume Game';
}

function enterGameplay() {
  appState = 'playing';
  document.getElementById('game-loading-screen').classList.add('hidden');
  document.getElementById('main-menu').classList.add('hidden');
  document.getElementById('game-hud').classList.add('active');
  updateControlsUI();
  updateHUDStats();
}

// 1st Screen: Smooth Splash Loading inside the Golden Hexagon Slot -> Main Menu
function startSplashSequence() {
  const fill = document.getElementById('splash-bar-fill');
  const pctEl = document.getElementById('splash-pct');
  const statusEl = document.getElementById('splash-status');

  const phases = [
    { at: 0,  text: 'BOOTING B2 ENGINE' },
    { at: 32, text: 'COMPILING SKY SHADERS' },
    { at: 68, text: 'PREPARING MUMBAI UI' },
    { at: 95, text: 'READY' }
  ];

  let pct = 0;
  const start = performance.now();
  const duration = 2300;

  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    // Smooth eased fill
    pct = Math.round((1 - Math.pow(1 - t, 2.2)) * 100);
    fill.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;
    for (let i = phases.length - 1; i >= 0; i--) {
      if (pct >= phases[i].at) { statusEl.textContent = phases[i].text; break; }
    }
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      setTimeout(() => {
        document.getElementById('splash-screen').classList.add('hidden');
        document.getElementById('main-menu').classList.remove('hidden');
        appState = 'menu';
      }, 260);
    }
  }
  requestAnimationFrame(step);
}

// 3rd Screen: Full Resource Preloader after clicking "Start Game" (Waits for ALL 12 Models!)
async function startGameLoadSequence() {
  audio.init();
  if (worldBooted) {
    enterGameplay();
    return;
  }

  appState = 'loading';
  document.getElementById('main-menu').classList.add('hidden');
  document.getElementById('game-loading-screen').classList.remove('hidden');

  const taskEl = document.getElementById('load-task');
  const pctEl = document.getElementById('load-pct');
  const barEl = document.getElementById('load-bar-fill');
  const countEl = document.getElementById('load-count');
  const tipEl = document.getElementById('load-tip');

  let tipIdx = 0;
  tipEl.textContent = `Tip: ${LOADING_TIPS[0]}`;
  const tipTimer = setInterval(() => {
    tipIdx = (tipIdx + 1) % LOADING_TIPS.length;
    tipEl.textContent = `Tip: ${LOADING_TIPS[tipIdx]}`;
  }, 3000);

  const totalModels = ALL_PRELOAD_FILES.length;
  let loadedCount = 0;
  const setProgress = (pct, taskText) => {
    barEl.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;
    taskEl.textContent = taskText;
    countEl.textContent = `${loadedCount} / ${totalModels} Models`;
  };

  setProgress(4, 'Downloading Mumbai 3D Assets...');

  // Strictly preload every single .glb model before building/starting the game!
  await Promise.all(
    ALL_PRELOAD_FILES.map((item) =>
      loadGLBQueued(item.file).then(() => {
        loadedCount++;
        const pct = Math.round(6 + (loadedCount / totalModels) * 80);
        setProgress(pct, `Loaded: ${item.label}`);
      })
    )
  );

  setProgress(90, 'Constructing Mumbai Streets & Storefronts...');
  await new Promise((r) => setTimeout(r, 60));

  buildRainSystem();
  buildCityBase();
  initPhone3DProp();
  initPlayer();
  spawnStarterFleet();
  spawnPedestrians();
  applyEnvironment();

  setProgress(96, 'Warming Up Shaders & Sky Reflections...');
  await new Promise((r) => setTimeout(r, 120));

  // Wait one brief beat so all async .then() attachments finish cloning into the scene
  renderer.compile(scene, camera);
  setProgress(100, 'Welcome to Apni Bambai!');
  clearInterval(tipTimer);
  worldBooted = true;

  setTimeout(() => {
    enterGameplay();
    showToast('Welcome to APNI BAMBAI! Tap ENTER [F] near any vehicle.');
  }, 480);
}

// Wire Menu, Modal & HUD Buttons
document.getElementById('btn-start-game').addEventListener('click', startGameLoadSequence);
document.getElementById('btn-open-map').addEventListener('click', openMapModal);
document.getElementById('btn-close-map').addEventListener('click', closeMapModal);
document.getElementById('btn-open-about').addEventListener('click', openAboutModal);
document.getElementById('btn-close-about').addEventListener('click', closeAboutModal);
document.getElementById('btn-music-toggle').addEventListener('click', toggleMusic);
document.getElementById('btn-music-hud').addEventListener('click', toggleMusic);
document.getElementById('btn-gfx-menu').addEventListener('click', toggleGraphics);
document.getElementById('btn-gfx').addEventListener('click', toggleGraphics);
document.getElementById('btn-menu-hud').addEventListener('click', showMainMenu);
document.getElementById('minimap-wrap').addEventListener('click', openMapModal);
document.getElementById('btn-phone-map').addEventListener('click', () => { togglePhone(false); openMapModal(); });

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
   14. ENTER/EXIT VEHICLE & HUD HELPERS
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
  if (v.aiDriver) { v.chassis.remove(v.aiDriver); v.aiDriver = null; }
  playerState.mode = 'driving';
  playerState.vehicle = v;

  v.chassis.add(playerState.group);
  playerState.group.visible = true;
  playerState.group.position.set(v.cfg.driverSeat.x, v.cfg.driverSeat.y, v.cfg.driverSeat.z);
  playerState.group.rotation.set(0, 0, 0);
  playerState.group.scale.setScalar(v.cfg.driverSeat.scale);
  if (playerState.contactShadow) playerState.contactShadow.visible = false;
  applySeatedDriverPose(playerState.rig, 0);

  camYaw = v.yaw; camPitch = 0.24;
  updateControlsUI();
  showToast(`Driving ${v.cfg.name}`);
}

function exitVehicle() {
  const v = playerState.vehicle;
  if (!v) return;
  scene.add(playerState.group);
  playerState.group.scale.setScalar(1);
  if (playerState.contactShadow) playerState.contactShadow.visible = true;

  const sideX = v.x - Math.cos(v.yaw) * (v.cfg.width * 0.5 + 1.05);
  const sideZ = v.z + Math.sin(v.yaw) * (v.cfg.width * 0.5 + 1.05);
  playerState.pos.set(sideX, getGroundHeight(sideX, sideZ), sideZ);
  resolveCharacterCollisions(playerState.pos, 0.42);
  playerState.yaw = v.yaw; camYaw = v.yaw;
  playerState.group.position.copy(playerState.pos);
  playerState.group.rotation.set(0, playerState.yaw, 0);

  playerState.mode = 'foot';
  playerState.vehicle = null;
  v.lights.brakelights.forEach((b) => { b.visible = false; });
  if (playerState.actions.idle) playPlayerAnim('idle');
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
  const srcX = playerState.mode === 'driving' ? playerState.vehicle.x : playerState.pos.x;
  const srcZ = playerState.mode === 'driving' ? playerState.vehicle.z : playerState.pos.z;
  pedestrians.forEach((p) => { if (Math.hypot(p.x - srcX, p.z - srcZ) < 15) p.pauseTimer = 1.6; });
  if (ipsOfficerState && Math.hypot(ipsOfficerState.x - srcX, ipsOfficerState.z - srcZ) < 18) ipsOfficerState.alertTimer = 2.5;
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
  pill.textContent = msg; pill.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { pill.style.display = 'none'; toastTimer = null; }, 2600);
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
  mCtx.fillStyle = '#0f172a'; mCtx.fillRect(0, 0, w, h);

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

  mCtx.strokeStyle = '#334155'; mCtx.lineWidth = 6;
  roadCoords.forEach((rc) => {
    const h1 = toMini(-HALF_CITY, rc), h2 = toMini(HALF_CITY, rc);
    mCtx.beginPath(); mCtx.moveTo(h1.x, h1.y); mCtx.lineTo(h2.x, h2.y); mCtx.stroke();
    const v1 = toMini(rc, -HALF_CITY), v2 = toMini(rc, HALF_CITY);
    mCtx.beginPath(); mCtx.moveTo(v1.x, v1.y); mCtx.lineTo(v2.x, v2.y); mCtx.stroke();
  });

  const tp = toMini(-24, -24);
  mCtx.fillStyle = '#f97316'; mCtx.fillRect(tp.x - 5, tp.y - 5, 10, 10);

  vehicles.forEach((v) => {
    const p = toMini(v.x, v.z);
    mCtx.fillStyle = v.key === 'auto' ? '#facc15' : '#38bdf8';
    mCtx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  });

  mCtx.fillStyle = '#4ade80';
  mCtx.beginPath(); mCtx.arc(w / 2, h / 2, 4, 0, Math.PI * 2); mCtx.fill();
}

/* ============================================================
   16. SIMULATION LOOP (RUNS WHEN PLAYING)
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

  playerState.velX = THREE.MathUtils.lerp(playerState.velX, targetVX, Math.min(1, dt * 10));
  playerState.velZ = THREE.MathUtils.lerp(playerState.velZ, targetVZ, Math.min(1, dt * 10));

  const prevX = playerState.pos.x, prevZ = playerState.pos.z;
  playerState.pos.x += playerState.velX * dt;
  playerState.pos.z += playerState.velZ * dt;

  resolveCharacterCollisions(playerState.pos, 0.42);
  playerState.pos.y = THREE.MathUtils.lerp(playerState.pos.y, getGroundHeight(playerState.pos.x, playerState.pos.z), Math.min(1, dt * 16));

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
    const nearV = findNearestVehicle(), nearItem = findNearestInteractable();
    const pill = document.getElementById('prompt-pill');
    if (nearV) { pill.textContent = `Tap ENTER [F] to drive ${nearV.cfg.name}`; pill.style.display = 'block'; }
    else if (nearItem) { pill.textContent = `Tap ENTER [F] — ${nearItem.label}`; pill.style.display = 'block'; }
    else pill.style.display = 'none';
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
  let fwdSpd = v.velX * fwdX + v.velZ * fwdZ;
  let latSpd = v.velX * rightX + v.velZ * rightZ;

  let accelForce = 0, brakingNow = false;
  if (gas) {
    const speedFrac = Math.max(0, fwdSpd / v.cfg.maxSpeed);
    accelForce = v.cfg.accel * (1.0 - 0.65 * speedFrac * speedFrac);
    fwdSpd += accelForce * dt;
  } else if (brk) {
    if (fwdSpd > 0.6) { brakingNow = true; accelForce = -v.cfg.brake; fwdSpd = Math.max(0, fwdSpd - v.cfg.brake * dt); }
    else { accelForce = -v.cfg.accel * 0.55; fwdSpd -= v.cfg.accel * 0.55 * dt; }
  } else {
    const drag = (0.9 + Math.abs(fwdSpd) * 0.045) * dt;
    fwdSpd = Math.abs(fwdSpd) <= drag ? 0 : fwdSpd - Math.sign(fwdSpd) * drag;
  }

  fwdSpd = THREE.MathUtils.clamp(fwdSpd, -v.cfg.maxSpeed * 0.32, v.cfg.maxSpeed);
  const speedNorm = Math.min(1, Math.abs(fwdSpd) / v.cfg.maxSpeed);
  const targetSteer = steerIn * v.cfg.maxSteer * (1.0 - speedNorm * 0.55);
  v.steerAngle = THREE.MathUtils.lerp(v.steerAngle, targetSteer, Math.min(1, dt * 8.5));

  if (Math.abs(fwdSpd) > 0.15) v.yaw += (fwdSpd / v.cfg.wheelbase) * Math.tan(v.steerAngle) * dt;

  latSpd *= Math.exp(-(WEATHER_PRESETS[weatherIdx].wet ? 4.8 : 9.5) * dt);
  const nFwdX = Math.sin(v.yaw), nFwdZ = Math.cos(v.yaw);
  const nRightX = Math.cos(v.yaw), nRightZ = -Math.sin(v.yaw);
  v.velX = nFwdX * fwdSpd + nRightX * latSpd;
  v.velZ = nFwdZ * fwdSpd + nRightZ * latSpd;

  v.x += v.velX * dt; v.z += v.velZ * dt;
  resolveVehicleCollisions(v);

  v.forwardSpeed = v.velX * nFwdX + v.velZ * nFwdZ;
  const trueSpeed = Math.hypot(v.velX, v.velZ);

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

  applySeatedDriverPose(playerState.rig, v.steerAngle);
  v.lights.brakelights.forEach((b) => { b.visible = brakingNow || brk > 0; });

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

  const wheelSpin = v.forwardSpeed * dt * 2.4;
  v.wheels.forEach((w) => { w.rotation.x += wheelSpin; });
  v.frontWheels.forEach((fw) => { fw.rotation.y = v.steerAngle * 0.85; });

  const kmh = Math.round(trueSpeed * 3.6);
  let gearLabel = 'N', rpmNorm = 0.08;
  if (v.forwardSpeed < -0.4) { gearLabel = 'R'; rpmNorm = Math.min(1, Math.abs(v.forwardSpeed) / 10); }
  else if (kmh > 1) {
    const gearBounds = v.key === 'scorpio' ? [0, 26, 52, 82, 112, 145] : [0, 18, 36, 55, 80];
    let gIdx = 1;
    for (let i = 1; i < gearBounds.length; i++) if (kmh >= gearBounds[i - 1]) gIdx = i;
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
    v.forwardSpeed = THREE.MathUtils.lerp(v.forwardSpeed, blocked ? 0 : v.aiTargetSpeed, Math.min(1, dt * 3.8));
    v.x += fx * v.forwardSpeed * dt; v.z += fz * v.forwardSpeed * dt;
    if (v.x > HALF_CITY) v.x = -HALF_CITY;
    if (v.x < -HALF_CITY) v.x = HALF_CITY;
    if (v.z > HALF_CITY) v.z = -HALF_CITY;
    if (v.z < -HALF_CITY) v.z = HALF_CITY;

    if (v.forwardSpeed > 2 && elapsed - v.lastBumpTime > 0.5) {
      for (const sb of speedBreakers) {
        if (Math.abs(v.x - sb.x) < sb.hw && Math.abs(v.z - sb.z) < sb.hd) { v.bounceVel += 1.6; v.lastBumpTime = elapsed; break; }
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

  if (ipsOfficerState) {
    const ips = ipsOfficerState;
    let lookYaw = Math.sin(elapsed * 0.55) * 0.42;
    if (Math.hypot(px - ips.x, pz - ips.z) < 12) {
      const ang = Math.atan2(px - ips.x, pz - ips.z) - ips.baseYaw;
      lookYaw = THREE.MathUtils.clamp(((ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.75, 0.75);
    }
    if (ips.alertTimer > 0) ips.alertTimer -= dt;
    animateHumanRig(ips.rig, dt, elapsed, 0, 0, lookYaw, false);
    if (ips.rig && ips.alertTimer > 0) setBoneCharDelta(ips.rig, 'rArm', -1.45, 0, ips.rig.rArmDrop, Math.min(1, dt * 8));
  }

  for (const p of pedestrians) {
    if (p.pauseTimer > 0) {
      p.pauseTimer -= dt;
      p.curSpeed = THREE.MathUtils.lerp(p.curSpeed, 0, Math.min(1, dt * 7));
      p.lookYaw = Math.sin(elapsed * 1.1 + p.phase) * 0.45;
    } else {
      p.nextPause -= dt;
      if (p.nextPause <= 0) { p.pauseTimer = 2.0 + Math.random() * 2.8; p.nextPause = 7.0 + Math.random() * 8.0; }
      let nearCar = false;
      for (const v of vehicles) if (Math.hypot(v.x - p.x, v.z - p.z) < 4.5 && Math.abs(v.forwardSpeed) > 1.0) { nearCar = true; break; }
      p.curSpeed = THREE.MathUtils.lerp(p.curSpeed, nearCar ? 0 : p.baseSpeed, Math.min(1, dt * 6));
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

    const tmp = { x: p.x, z: p.z };
    resolveCharacterCollisions(tmp, 0.36, p);
    p.x = tmp.x; p.z = tmp.z;
    p.y = THREE.MathUtils.lerp(p.y, getGroundHeight(p.x, p.z), Math.min(1, dt * 15));

    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    const actualSpd = dt > 0.0001 ? moved / dt : 0;
    p.phase += moved * 3.1;

    let bob = 0;
    if (!p.hasRealAnim) bob = animateHumanRig(p.rig, dt, elapsed, actualSpd, p.phase, p.lookYaw, false);
    p.group.position.set(p.x, p.y + bob, p.z);
    p.group.rotation.y = p.yaw;
  }

  npcMixers.forEach(({ mixer, ped, action }) => {
    action.setEffectiveTimeScale(ped.curSpeed > 0.2 ? ped.curSpeed / 1.4 : 0.0);
    mixer.update(dt);
  });
}

function updateCamera(dt) {
  const driving = playerState.mode === 'driving';
  const tx = driving ? playerState.vehicle.x : playerState.pos.x;
  const ty = (driving ? playerState.vehicle.group.position.y : playerState.pos.y) + (driving ? 1.45 : 1.38);
  const tz = driving ? playerState.vehicle.z : playerState.pos.z;

  const baseDist = (driving ? [7.6, 12.2, 4.6] : [5.2, 8.8, 3.3])[camMode];
  const speedRatio = driving ? Math.min(1, Math.abs(playerState.vehicle.forwardSpeed) / 36) : 0;
  camera.fov = THREE.MathUtils.lerp(camera.fov, 58 + speedRatio * 11, Math.min(1, dt * 5));
  camera.updateProjectionMatrix();

  const horizDist = baseDist * Math.cos(camPitch);
  const vertOffset = baseDist * Math.sin(camPitch);
  const dirX = -Math.sin(camYaw) * horizDist;
  const dirZ = -Math.cos(camYaw) * horizDist;

  let safeFrac = 1.0;
  for (let s = 1; s <= 10; s++) {
    const f = s / 10;
    const sx = tx + dirX * f, sy = Math.max(0.45, ty + vertOffset * f), sz = tz + dirZ * f;
    let blocked = false;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (!c.isBuilding) continue;
      if (sy < c.height && Math.abs(sx - c.x) < c.hw + 0.45 && Math.abs(sz - c.z) < c.hd + 0.45) { blocked = true; break; }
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

  // Keep volumetric cloud sky dome centered on camera so it is NEVER clipped!
  skyDome.position.copy(camera.position);

  sunLight.target.position.set(tx, 0, tz);
  sunLight.position.set(tx + sunDir.x * 75, Math.max(18, sunDir.y * 75), tz + sunDir.z * 75);
}

function updateRain(dt) {
  if (!rainSystem || !rainSystem.visible) return;
  const cx = camera.position.x, cz = camera.position.z;
  const arr = rainGeo.attributes.position.array;
  const fall = 34 * dt, wind = -3.2 * dt;
  for (let i = 0; i < arr.length; i += 6) {
    arr[i] += wind; arr[i + 1] -= fall;
    arr[i + 3] += wind; arr[i + 4] -= fall;
    if (arr[i + 1] < 0) {
      const rx = cx + (Math.random() - 0.5) * 58, ry = 22 + Math.random() * 8, rz = cz + (Math.random() - 0.5) * 58;
      arr[i] = rx; arr[i + 1] = ry; arr[i + 2] = rz;
      arr[i + 3] = rx - 0.09; arr[i + 4] = ry - 0.9; arr[i + 5] = rz;
    }
  }
  rainGeo.attributes.position.needsUpdate = true;
}

let lightningFlash = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Drift clouds smoothly across the Mumbai sky
  skyUniforms.uTime.value = elapsed;

  // Subtle Monsoon cloud lightning flashes
  if (WEATHER_PRESETS[weatherIdx].rain) {
    if (lightningFlash > 0.01) lightningFlash *= Math.exp(-9 * dt);
    else if (Math.random() < 0.0025) lightningFlash = 0.85;
    skyUniforms.uLightning.value = lightningFlash;
  } else {
    skyUniforms.uLightning.value = 0;
  }

  if (appState !== 'playing' || !worldBooted) return;

  if (playerState.mode === 'foot' && playerState.mixer && (playerState.hasRealWalk || playerSpeedActual <= 0.25)) {
    playerState.mixer.update(dt);
  }
  if (phone3D.visible) phone3D.rotation.y = 0.35 + Math.sin(elapsed * 2) * 0.15;

  const windStr = WEATHER_PRESETS[weatherIdx].rain ? 0.07 : 0.025;
  for (let i = 0; i < swayingTrees.length; i++) {
    swayingTrees[i].group.rotation.z = Math.sin(elapsed * 1.4 + swayingTrees[i].phase) * windStr;
  }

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

  if (ultraGraphicsEnabled) composer.render();
  else renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  ultraPass.uniforms.uResolution.value.set(w * maxDPR, h * maxDPR);
});

// Boot Splash Screen immediately — heavy 3D world waits until "Start Game" is pressed!
syncMusicButtons();
syncGraphicsButtons();
startSplashSequence();
animate();