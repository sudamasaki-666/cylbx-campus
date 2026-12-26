import * as THREE from 'three';
import { GLTFLoader } from 'three/loaders/GLTFLoader';
import { DRACOLoader } from 'three/loaders/DRACOLoader';
import { mergeGeometries } from 'three/utils/BufferGeometryUtils';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

import { LANDMARKS, AERIAL_PRESET, worldToMapUV, mapUVToWorld, detectZoneName } from './landmarks.js';
import { createNailongController, SKIN_CATALOG } from './character.js';
import { SoundFX } from './audio.js';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

// ============================================================
// DOM References
// ============================================================
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingStatus = document.getElementById('loading-status');
const loadingVersionEl = document.getElementById('loading-version');
const hud = document.getElementById('hud');

const currentZoneEl = document.getElementById('current-zone');
const teleportCurrentEl = document.getElementById('teleport-current');
const teleportBtn = document.getElementById('btn-teleport-menu');
const teleportDropdown = document.getElementById('teleport-dropdown');

const skinBtn = document.getElementById('btn-skin');
const skinLabelEl = document.getElementById('skin-label');
const skinDropdown = document.getElementById('skin-dropdown');
const avatarJacketEl = document.getElementById('avatar-jacket');
const avatarStripe1El = document.getElementById('avatar-stripe1');
const avatarStripe2El = document.getElementById('avatar-stripe2');

const stampCounterEl = document.getElementById('stamp-counter');
const stampsModalCountEl = document.getElementById('stamps-modal-count');
const statePillEl = document.getElementById('state-pill');
const stateTextEl = document.getElementById('state-text');
const keyHintsEl = document.getElementById('key-hints');
const viewLabelEl = document.getElementById('view-label');
const timeIconEl = document.getElementById('time-icon');
const timeLabelEl = document.getElementById('time-label');
const weatherBtn = document.getElementById('btn-time');
const weatherDropdown = document.getElementById('weather-dropdown');
const toastEl = document.getElementById('toast');
const nearbyPromptEl = document.getElementById('nearby-prompt');
const nearbyNameEl = document.getElementById('nearby-name');

const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');
const minimapZoneEl = document.getElementById('minimap-zone');

const fullmapWrap = document.getElementById('fullmap-wrap');
const fullmapImg = document.getElementById('fullmap-img');
const fullmapMarkersEl = document.getElementById('fullmap-markers');
const fullmapPlayerEl = document.getElementById('fullmap-player');
const mapLandmarkListEl = document.getElementById('map-landmark-list');
const stampsGridEl = document.getElementById('stamps-grid');
const helpQuickGridEl = document.getElementById('help-quick-grid');

const versionInfoTitleEl = document.getElementById('version-info-title');
const versionInfoNotesEl = document.getElementById('version-info-notes');
const btnCheckUpdate = document.getElementById('btn-check-update');
const detailStreamPillEl = document.getElementById('detail-stream-pill');
const detailStreamTextEl = document.getElementById('detail-stream-text');

const sfx = new SoundFX();

// ============================================================
// Auto-Update Version Manifest
// ============================================================
const SEEN_VERSION_KEY = 'cylbx_seen_version_v1';
const SKIN_STORAGE_KEY = 'cylbx_selected_skin_v1';
const STAMPS_STORAGE_KEY = 'linbaixin_campus_stamps_v2';

let currentManifest = {
  version: '1.0.0',
  assetVersion: '20261225-01',
  updatedAt: '2026-12-25',
  modelName: '科学楼西庭拓宽半圆梯版',
  notes: '',
};

async function fetchLatestManifest() {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.version) return data;
    }
  } catch (e) {
    console.warn('Could not read version.json:', e);
  }
  return currentManifest;
}

// ============================================================
// Renderer, Scene, Camera
// ============================================================
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd0f6);
scene.fog = new THREE.Fog(0xcbe3f7, 260, 760);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.35, 1300);

// ============================================================
// Procedural Sky Dome, PMREM IBL & 4 Weather/Scene Modes (No Night!)
// ============================================================
const WEATHER_MODES = [
  {
    id: 'day',
    label: '日景',
    icon: '☀️',
    topColor: new THREE.Color(0x4692e8),
    midColor: new THREE.Color(0x9acff8),
    horizonColor: new THREE.Color(0xe6f4ff),
    fogColor: new THREE.Color(0xdcecf9),
    fogNear: 320,
    fogFar: 900,
    sunColor: new THREE.Color(0xfff3df),
    sunIntensity: 2.25,
    // Exact Blender '01 校园 · 日景' Sun_GoldenHour direction
    sunDir: new THREE.Vector3(-0.744, 0.552, 0.376).normalize(),
    hemiSky: new THREE.Color(0xdcf0ff),
    hemiGround: new THREE.Color(0xcfcab8),
    hemiIntensity: 1.30,
    envIntensity: 0.70,
    exposure: 0.96,
    cloudAlpha: 0.68,
    cloudTint: new THREE.Color(0xffffff),
    sunDisc: 1.0,
    wetFactor: 0.0,
    snowTarget: 0.0,
    emBoost: 1.0,
  },
  {
    id: 'sunset',
    label: '黄昏',
    icon: '🌅',
    topColor: new THREE.Color(0x2d437a),
    midColor: new THREE.Color(0xd1796b),
    horizonColor: new THREE.Color(0xffc382),
    fogColor: new THREE.Color(0xf4c397),
    fogNear: 240,
    fogFar: 740,
    sunColor: new THREE.Color(0xffac5a),
    sunIntensity: 2.65,
    sunDir: new THREE.Vector3(-0.82, 0.28, 0.50).normalize(),
    hemiSky: new THREE.Color(0xffcfa3),
    hemiGround: new THREE.Color(0x886c5e),
    hemiIntensity: 1.18,
    envIntensity: 0.80,
    exposure: 1.04,
    cloudAlpha: 0.64,
    cloudTint: new THREE.Color(0xffdfbf),
    sunDisc: 1.1,
    wetFactor: 0.0,
    snowTarget: 0.0,
    emBoost: 1.35,
  },
  {
    id: 'rain',
    label: '下雨',
    icon: '🌧️',
    topColor: new THREE.Color(0x455669),
    midColor: new THREE.Color(0x6c7f91),
    horizonColor: new THREE.Color(0x9fb0bf),
    fogColor: new THREE.Color(0x96a8b8),
    fogNear: 72,
    fogFar: 350,
    sunColor: new THREE.Color(0xcce0f2),
    sunIntensity: 0.55,
    sunDir: new THREE.Vector3(-0.45, 0.82, 0.35).normalize(),
    hemiSky: new THREE.Color(0xb4cadc),
    hemiGround: new THREE.Color(0x74828c),
    hemiIntensity: 1.38,
    envIntensity: 0.86,
    exposure: 0.95,
    cloudAlpha: 0.96,
    cloudTint: new THREE.Color(0x7e8d9c),
    sunDisc: 0.0,
    wetFactor: 1.0,
    snowTarget: 0.0,
    emBoost: 1.3,
  },
  {
    id: 'snow',
    label: '下雪',
    icon: '❄️',
    topColor: new THREE.Color(0x88a4c2),
    midColor: new THREE.Color(0xc0d4e6),
    horizonColor: new THREE.Color(0xeaf2fa),
    fogColor: new THREE.Color(0xdee9f4),
    fogNear: 105,
    fogFar: 430,
    sunColor: new THREE.Color(0xf0f6ff),
    sunIntensity: 1.05,
    sunDir: new THREE.Vector3(-0.55, 0.72, 0.42).normalize(),
    hemiSky: new THREE.Color(0xe4f1ff),
    hemiGround: new THREE.Color(0xd5e2ee),
    hemiIntensity: 1.45,
    envIntensity: 0.82,
    exposure: 0.98,
    cloudAlpha: 0.88,
    cloudTint: new THREE.Color(0xeef5fc),
    sunDisc: 0.16,
    wetFactor: 0.0,
    snowTarget: 1.0,
    emBoost: 1.2,
  },
];
let currentWeatherIdx = 0;

const weatherUniforms = {
  uSnowCover: { value: 0.0 },
};
let snowCoverTarget = 0.0;

const skyUniforms = {
  uTopColor: { value: WEATHER_MODES[0].topColor.clone() },
  uMidColor: { value: WEATHER_MODES[0].midColor.clone() },
  uHorizonColor: { value: WEATHER_MODES[0].horizonColor.clone() },
  uSunDir: { value: WEATHER_MODES[0].sunDir.clone() },
  uTime: { value: 0 },
  uCloudAlpha: { value: WEATHER_MODES[0].cloudAlpha },
  uCloudTint: { value: WEATHER_MODES[0].cloudTint.clone() },
  uSunDisc: { value: WEATHER_MODES[0].sunDisc },
};

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: skyUniforms,
  vertexShader: /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uTopColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uCloudAlpha;
    uniform vec3 uCloudTint;
    uniform float uSunDisc;
    varying vec3 vWorldDir;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = p * 2.05 + vec2(13.1, 7.7);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = clamp(dir.y, 0.0, 1.0);
      vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
      col = mix(col, uTopColor, smoothstep(0.22, 0.85, h));

      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      col += vec3(1.0, 0.92, 0.74) * pow(sunDot, 16.0) * 0.24 * uSunDisc;
      col += vec3(1.0, 0.98, 0.90) * smoothstep(0.9985, 0.9996, sunDot) * 1.1 * uSunDisc;

      if (dir.y > 0.02 && uCloudAlpha > 0.01) {
        vec2 uv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.014, uTime * 0.005);
        float c = fbm(uv);
        float lowThresh = mix(0.49, 0.26, clamp((uCloudAlpha - 0.65) * 3.0, 0.0, 1.0));
        float cloud = smoothstep(lowThresh, 0.75, c) * smoothstep(0.02, 0.22, dir.y);
        vec3 cloudCol = mix(uCloudTint, uHorizonColor * 1.06, 0.28);
        col = mix(col, cloudCol, cloud * uCloudAlpha);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMat);
scene.add(skyMesh);

// Procedural PMREM IBL Environment (gives gold letters, steel gates, glass windows & wet plaza crisp sky reflections!)
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
let currentEnvRT = null;

function buildEnvironmentForMode(m) {
  const envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: m.topColor.clone() },
      uHorizon: { value: m.horizonColor.clone() },
      uGround: { value: m.hemiGround.clone() },
      uSunDir: { value: m.sunDir.clone() },
      uSunCol: { value: m.sunColor.clone() },
      uSunDisc: { value: m.sunDisc },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uSunDisc;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col;
        if (d.y >= 0.0) {
          col = mix(uHorizon * 1.14, uTop * 1.06, pow(d.y, 0.55));
        } else {
          col = mix(uHorizon * 0.94, uGround * 1.18, pow(-d.y, 0.6));
        }
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunCol * pow(sd, 22.0) * 1.75 * uSunDisc;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envSphere = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), envMat);
  envScene.add(envSphere);
  const newRT = pmremGenerator.fromScene(envScene, 0.03);
  envSphere.geometry.dispose();
  envMat.dispose();
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = newRT;
  scene.environment = newRT.texture;
  scene.environmentIntensity = m.envIntensity;
}

// Lights (bright architectural daylight + automatic indoor/corridor fill!)
const hemiLight = new THREE.HemisphereLight(0xdcf0ff, 0xd6d1c4, 1.56);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff3df, 2.32);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 360;
const SHADOW_RANGE = 68;
sunLight.shadow.camera.left = -SHADOW_RANGE;
sunLight.shadow.camera.right = SHADOW_RANGE;
sunLight.shadow.camera.top = SHADOW_RANGE;
sunLight.shadow.camera.bottom = -SHADOW_RANGE;
sunLight.shadow.bias = -0.0007;
sunLight.shadow.normalBias = 0.045;
scene.add(sunLight);
scene.add(sunLight.target);

// Automatic soft interior fill light when walking inside classrooms, corridors, tunnel, or gym
const indoorFillLight = new THREE.PointLight(0xfff7ea, 0.0, 26, 1.25);
scene.add(indoorFillLight);

const emissiveMaterials = [];
const wetSurfaceMaterials = [];
const waterTextures = [];
let playerIsIndoors = false;

// ============================================================
// 3D Dynamic Weather Systems: Rain Streaks + Ripples & Snowflakes
// ============================================================
const RAIN_COUNT = 3400;
const RAIN_BOX_XZ = 48;
const RAIN_BOX_Y = 26;
const rainPositions = new Float32Array(RAIN_COUNT * 6);
const rainSpeeds = new Float32Array(RAIN_COUNT);
const rainLengths = new Float32Array(RAIN_COUNT);
for (let i = 0; i < RAIN_COUNT; i++) {
  const x = (Math.random() - 0.5) * RAIN_BOX_XZ;
  const y = Math.random() * RAIN_BOX_Y;
  const z = (Math.random() - 0.5) * RAIN_BOX_XZ;
  const len = 0.88 + Math.random() * 0.52;
  rainSpeeds[i] = 25.0 + Math.random() * 9.0;
  rainLengths[i] = len;
  rainPositions[i * 6 + 0] = x;
  rainPositions[i * 6 + 1] = y;
  rainPositions[i * 6 + 2] = z;
  rainPositions[i * 6 + 3] = x - 0.12 * len;
  rainPositions[i * 6 + 4] = y + len;
  rainPositions[i * 6 + 5] = z - 0.07 * len;
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rainMat = new THREE.LineBasicMaterial({
  color: 0xe2f1ff,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});
const rainMesh = new THREE.LineSegments(rainGeo, rainMat);
rainMesh.frustumCulled = false;
rainMesh.visible = false;
scene.add(rainMesh);

// Ground Rain Splash Ripples (48 lightweight expanding water rings)
const RIPPLE_COUNT = 48;
const rippleRingGeo = new THREE.RingGeometry(0.72, 1.0, 18);
rippleRingGeo.rotateX(-Math.PI / 2);
const rippleRingMat = new THREE.MeshBasicMaterial({
  color: 0xe6f3ff,
  transparent: true,
  opacity: 0.52,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const rainRipplesMesh = new THREE.InstancedMesh(rippleRingGeo, rippleRingMat, RIPPLE_COUNT);
rainRipplesMesh.frustumCulled = false;
rainRipplesMesh.visible = false;
scene.add(rainRipplesMesh);
const rippleStates = Array.from({ length: RIPPLE_COUNT }, () => ({
  x: 0,
  y: -999,
  z: 0,
  age: Math.random(),
  dur: 0.36 + Math.random() * 0.24,
}));
const _rippleDummy = new THREE.Object3D();

// 3D Fluffy Snowflakes (soft circular sprite texture, gentle swirling breeze)
function createSnowflakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.45, 'rgba(245,250,255,0.88)');
  g.addColorStop(0.8, 'rgba(225,240,255,0.28)');
  g.addColorStop(1.0, 'rgba(220,238,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SNOW_COUNT = 2600;
const SNOW_BOX_XZ = 64;
const SNOW_BOX_Y = 30;
const snowPositions = new Float32Array(SNOW_COUNT * 3);
const snowSpeeds = new Float32Array(SNOW_COUNT);
const snowPhases = new Float32Array(SNOW_COUNT);
for (let i = 0; i < SNOW_COUNT; i++) {
  snowPositions[i * 3 + 0] = (Math.random() - 0.5) * SNOW_BOX_XZ;
  snowPositions[i * 3 + 1] = Math.random() * SNOW_BOX_Y;
  snowPositions[i * 3 + 2] = (Math.random() - 0.5) * SNOW_BOX_XZ;
  snowSpeeds[i] = 1.65 + Math.random() * 1.85;
  snowPhases[i] = Math.random() * Math.PI * 2;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
const snowMat = new THREE.PointsMaterial({
  map: createSnowflakeTexture(),
  color: 0xffffff,
  size: 0.28,
  transparent: true,
  opacity: 0.90,
  depthWrite: false,
  sizeAttenuation: true,
});
const snowPoints = new THREE.Points(snowGeo, snowMat);
snowPoints.frustumCulled = false;
snowPoints.visible = false;
scene.add(snowPoints);

// ============================================================
// 6 Cute Campus Snowman Easter Eggs (appear only in Snow mode!)
// ============================================================
const SNOWMAN_SPOTS = [
  {
    id: 'gate_snowman',
    name: '校门迎宾雪人',
    pos: [50.4, 0.15, 152.5],
    yaw: 0.22,
    scarfColor: 0xd93036,
    hatType: 'tophat',
    accessory: 'none',
    scale: 1.08,
  },
  {
    id: 'court_snowman',
    name: '操场篮球雪人',
    pos: [19.4, 0.15, 73.8],
    yaw: -0.38,
    scarfColor: 0x2574d9,
    hatType: 'beanie',
    hatColor: 0x2574d9,
    accessory: 'basketball',
    scale: 1.02,
  },
  {
    id: 'palm_snowman',
    name: '百欣校服雪人',
    pos: [49.8, 0.15, 56.8],
    yaw: -0.52,
    scarfColor: 0x1b2c4e,
    hatType: 'beanie',
    hatColor: 0xf5c024,
    accessory: 'badge',
    scale: 1.04,
  },
  {
    id: 'library_snowman',
    name: '图书馆学霸雪人',
    pos: [74.6, 0.15, 20.8],
    yaw: 0.42,
    scarfColor: 0x238c52,
    hatType: 'beret',
    hatColor: 0x42332a,
    accessory: 'glasses',
    scale: 1.0,
  },
  {
    id: 'ivy_snowman',
    name: '爬山虎打卡雪人',
    pos: [52.0, 0.2, -64.8],
    yaw: 2.72,
    scarfColor: 0xf26478,
    hatType: 'beanie',
    hatColor: 0xf26478,
    accessory: 'none',
    scale: 0.98,
  },
  {
    id: 'science_snowman',
    name: '西庭双子雪人',
    pos: [-7.2, 0.2, -41.5],
    yaw: -0.35,
    scarfColor: 0xe68a1e,
    hatType: 'tophat',
    accessory: 'twin',
    scale: 1.02,
  },
];

const foundSnowmen = new Set();
const snowmenEntries = [];
const snowmenRoot = new THREE.Group();
snowmenRoot.visible = false;
scene.add(snowmenRoot);
let snowHintShown = false;

function buildOneSnowmanMesh(cfg) {
  const g = new THREE.Group();
  const snowBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf5f9ff,
    roughness: 0.82,
    metalness: 0.02,
  });
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.65 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf46d1f, roughness: 0.48 });
  const twigMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xff9ea8, roughness: 0.7 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: cfg.scarfColor || 0xd93036, roughness: 0.78 });

  // Soft snow mound base
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.86, 0.14, 18), snowBodyMat);
  mound.position.y = 0.06;
  mound.receiveShadow = true;
  g.add(mound);

  // Lower big snowball
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), snowBodyMat);
  belly.scale.set(1.04, 0.92, 1.04);
  belly.position.y = 0.54;
  belly.castShadow = true;
  belly.receiveShadow = true;
  g.add(belly);

  // Middle torso snowball
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), snowBodyMat);
  torso.scale.set(1.02, 0.94, 1.02);
  torso.position.y = 1.18;
  torso.castShadow = true;
  torso.receiveShadow = true;
  g.add(torso);

  // Head snowball
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 20, 16), snowBodyMat);
  head.position.y = 1.72;
  head.castShadow = true;
  head.receiveShadow = true;
  g.add(head);

  // Coal buttons on torso
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), coalMat);
    btn.position.set(0, 1.02 + i * 0.16, 0.39 - Math.abs(i - 1) * 0.025);
    g.add(btn);
  }

  // Eyes, rosy cheeks, carrot nose & smile pebbles
  [-0.105, 0.105].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), coalMat);
    eye.position.set(ex, 1.78, 0.27);
    g.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), blushMat);
    cheek.scale.set(1.2, 0.7, 0.5);
    cheek.position.set(ex * 1.48, 1.70, 0.245);
    g.add(cheek);
  });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 12), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.71, 0.39);
  nose.castShadow = true;
  g.add(nose);

  for (let i = -2; i <= 2; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), coalMat);
    const ang = i * 0.19;
    dot.position.set(Math.sin(ang) * 0.28, 1.61 + Math.abs(i) * 0.015, Math.cos(ang) * 0.285);
    g.add(dot);
  }

  // Cozy scarf around neck + hanging tail
  const neckScarf = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.068, 10, 22), scarfMat);
  neckScarf.rotation.x = Math.PI / 2;
  neckScarf.position.y = 1.47;
  neckScarf.castShadow = true;
  g.add(neckScarf);

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.40, 0.05), scarfMat);
  scarfTail.position.set(0.19, 1.26, 0.40);
  scarfTail.rotation.z = 0.22;
  scarfTail.rotation.x = -0.24;
  scarfTail.castShadow = true;
  g.add(scarfTail);

  // Forked wooden twig arms
  const arms = [];
  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.38, 1.26, 0.02);
    const mainTwig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.62, 7), twigMat);
    mainTwig.rotation.z = -side * 1.12;
    mainTwig.position.set(side * 0.26, 0.11, 0.04);
    mainTwig.castShadow = true;
    armPivot.add(mainTwig);
    const subTwig = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.20, 6), twigMat);
    subTwig.rotation.z = -side * 0.45;
    subTwig.position.set(side * 0.45, 0.26, 0.05);
    armPivot.add(subTwig);
    g.add(armPivot);
    arms.push(armPivot);
  });

  // Hat varieties
  if (cfg.hatType === 'tophat') {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x20252e, roughness: 0.65 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 20), hatMat);
    brim.position.set(0, 1.98, 0);
    brim.rotation.z = -0.08;
    brim.castShadow = true;
    g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.34, 20), hatMat);
    crown.position.set(0.015, 2.15, 0);
    crown.rotation.z = -0.08;
    crown.castShadow = true;
    g.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.06, 20), scarfMat);
    band.position.set(0.005, 2.02, 0);
    band.rotation.z = -0.08;
    g.add(band);
  } else if (cfg.hatType === 'beanie') {
    const beanieMat = new THREE.MeshStandardMaterial({ color: cfg.hatColor || 0xf26478, roughness: 0.85 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), beanieMat);
    dome.position.y = 1.76;
    dome.castShadow = true;
    g.add(dome);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.055, 10, 20), beanieMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 1.88;
    g.add(cuff);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), snowBodyMat);
    pom.position.y = 2.12;
    g.add(pom);
  } else if (cfg.hatType === 'beret') {
    const beretMat = new THREE.MeshStandardMaterial({ color: cfg.hatColor || 0x42332a, roughness: 0.8 });
    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), beretMat);
    beret.scale.set(1.15, 0.34, 1.15);
    beret.position.set(-0.04, 1.99, 0);
    beret.rotation.z = 0.16;
    beret.castShadow = true;
    g.add(beret);
  }

  // Unique Campus Easter-Egg Accessories!
  if (cfg.accessory === 'basketball') {
    const ballMat = new THREE.MeshStandardMaterial({ color: 0xe86117, roughness: 0.62 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), ballMat);
    ball.position.set(0.68, 0.21, 0.32);
    ball.castShadow = true;
    g.add(ball);
  } else if (cfg.accessory === 'badge') {
    // Lin Baixin school uniform double navy stripes & red crest badge!
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1b2c4e, roughness: 0.5 });
    const s1 = new THREE.Mesh(new THREE.TorusGeometry(0.415, 0.018, 8, 22), stripeMat);
    s1.rotation.x = Math.PI / 2;
    s1.position.y = 1.12;
    g.add(s1);
    const crest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16),
      new THREE.MeshStandardMaterial({ color: 0xd1262c, roughness: 0.4 })
    );
    crest.rotation.x = Math.PI / 2;
    crest.position.set(-0.14, 1.29, 0.385);
    g.add(crest);
  } else if (cfg.accessory === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.3, metalness: 0.6 });
    [-0.105, 0.105].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 8, 18), frameMat);
      rim.position.set(gx, 1.78, 0.295);
      g.add(rim);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.014), frameMat);
    bridge.position.set(0, 1.78, 0.30);
    g.add(bridge);
    // Tiny stack of books next to scholar snowman
    const bookColors = [0x2a6fb8, 0xc93b3b, 0x35965c];
    bookColors.forEach((bc, bi) => {
      const bk = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.06, 0.24),
        new THREE.MeshStandardMaterial({ color: bc, roughness: 0.65 })
      );
      bk.position.set(-0.68, 0.04 + bi * 0.062, 0.24);
      bk.rotation.y = bi * 0.18;
      bk.castShadow = true;
      g.add(bk);
    });
  } else if (cfg.accessory === 'twin') {
    // Adorable mini baby snowman right beside the big one!
    const baby = buildOneSnowmanMesh({
      scarfColor: 0x3298db,
      hatType: 'beanie',
      hatColor: 0xf5c024,
      accessory: 'none',
    });
    baby.group.scale.setScalar(0.56);
    baby.group.position.set(0.84, 0, 0.24);
    baby.group.rotation.y = -0.35;
    g.add(baby.group);
  }

  return { group: g, arms };
}

function createCampusSnowmen() {
  for (const spot of SNOWMAN_SPOTS) {
    const built = buildOneSnowmanMesh(spot);
    const root = built.group;
    const gy = sampleGroundHeight(spot.pos[0], spot.pos[2], 14);
    root.position.set(spot.pos[0], gy, spot.pos[2]);
    root.rotation.y = spot.yaw;
    root.scale.setScalar(0.001);
    snowmenRoot.add(root);
    snowmenEntries.push({
      spot,
      root,
      arms: built.arms,
      baseY: gy,
      currentScale: 0.001,
      hopTimer: 0,
    });
  }
}

function resnapSnowmenGround() {
  for (const sm of snowmenEntries) {
    const gy = sampleGroundHeight(sm.spot.pos[0], sm.spot.pos[2], 14);
    sm.baseY = gy;
    sm.root.position.y = gy;
  }
}

function updateSnowmen(dt, elapsed) {
  const isSnow = WEATHER_MODES[currentWeatherIdx].id === 'snow';
  const targetVis = isSnow ? 1.0 : 0.0;

  let anyVisible = false;
  for (let idx = 0; idx < snowmenEntries.length; idx++) {
    const sm = snowmenEntries[idx];
    const targetSc = isSnow ? sm.spot.scale : 0.001;
    sm.currentScale = THREE.MathUtils.lerp(sm.currentScale, targetSc, Math.min(1, dt * 4.5));
    if (sm.currentScale > 0.02) anyVisible = true;

    // Gentle cheerful sway + interactive discovery hop!
    let hopY = 0;
    let squish = 1.0;
    if (sm.hopTimer > 0) {
      sm.hopTimer = Math.max(0, sm.hopTimer - dt);
      const p = 1.0 - sm.hopTimer / 0.65;
      hopY = Math.sin(p * Math.PI) * 0.42;
      squish = 1.0 + Math.sin(p * Math.PI * 2) * 0.08;
    }

    sm.root.scale.set(sm.currentScale / Math.sqrt(squish), sm.currentScale * squish, sm.currentScale / Math.sqrt(squish));
    sm.root.position.y = sm.baseY + hopY;
    sm.root.rotation.z = Math.sin(elapsed * 1.9 + idx * 1.4) * 0.032;

    if (sm.arms && sm.arms.length === 2) {
      const wave = Math.sin(elapsed * 3.2 + idx * 1.1) * 0.12 + (sm.hopTimer > 0 ? 0.35 : 0);
      sm.arms[0].rotation.z = -wave;
      sm.arms[1].rotation.z = wave;
    }

    // Proximity Easter-Egg discovery!
    if (isSnow && sm.currentScale > 0.5) {
      const dx = player.pos.x - sm.spot.pos[0];
      const dz = player.pos.z - sm.spot.pos[2];
      const dy = Math.abs(player.pos.y - sm.baseY);
      if (dx * dx + dz * dz < 10.5 && dy < 3.0) {
        if (!foundSnowmen.has(sm.spot.id)) {
          foundSnowmen.add(sm.spot.id);
          sm.hopTimer = 0.65;
          const allDone = foundSnowmen.size === SNOWMAN_SPOTS.length;
          sfx.playSnowmanChime(allDone);
          showToast(
            allDone
              ? `⛄🎉 太棒了！你已找齐百欣校园全部 ${SNOWMAN_SPOTS.length} 个隐藏雪人彩蛋！`
              : `⛄ 发现雪人彩蛋「${sm.spot.name}」！（${foundSnowmen.size} / ${SNOWMAN_SPOTS.length}）`,
            3800
          );
        } else if (sm.hopTimer === 0 && dx * dx + dz * dz < 4.5) {
          sm.hopTimer = 0.55;
        }
      }
    }
  }
  snowmenRoot.visible = anyVisible || targetVis > 0.5;
}

function syncWeatherUI(modeId) {
  const m = WEATHER_MODES.find((w) => w.id === modeId) || WEATHER_MODES[0];
  timeIconEl.textContent = m.icon;
  timeLabelEl.textContent = m.label;
  document.querySelectorAll('.weather-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.weather === m.id);
  });
}

function applyWeatherMode(idxOrId, announce = true) {
  let nextIdx = currentWeatherIdx;
  if (typeof idxOrId === 'string') {
    const found = WEATHER_MODES.findIndex((w) => w.id === idxOrId);
    if (found >= 0) nextIdx = found;
  } else {
    nextIdx = ((idxOrId % WEATHER_MODES.length) + WEATHER_MODES.length) % WEATHER_MODES.length;
  }
  currentWeatherIdx = nextIdx;
  const m = WEATHER_MODES[currentWeatherIdx];

  skyUniforms.uTopColor.value.copy(m.topColor);
  skyUniforms.uMidColor.value.copy(m.midColor);
  skyUniforms.uHorizonColor.value.copy(m.horizonColor);
  skyUniforms.uSunDir.value.copy(m.sunDir);
  skyUniforms.uCloudAlpha.value = m.cloudAlpha;
  skyUniforms.uCloudTint.value.copy(m.cloudTint);
  skyUniforms.uSunDisc.value = m.sunDisc;

  scene.background.copy(m.fogColor);
  scene.fog.color.copy(m.fogColor);
  scene.fog.near = m.fogNear;
  scene.fog.far = m.fogFar;
  sunLight.color.copy(m.sunColor);
  sunLight.intensity = m.sunIntensity;
  hemiLight.color.copy(m.hemiSky);
  hemiLight.groundColor.copy(m.hemiGround);
  hemiLight.intensity = m.hemiIntensity;
  renderer.toneMappingExposure = m.exposure;

  buildEnvironmentForMode(m);

  // Emissive lamps / screens
  for (const item of emissiveMaterials) {
    item.mat.emissiveIntensity = item.base * m.emBoost;
  }

  // Wet outdoor ground sheen in rain mode
  for (const item of wetSurfaceMaterials) {
    if (m.wetFactor > 0.5) {
      item.mat.roughness = Math.max(0.14, item.baseRoughness * 0.42);
      item.mat.metalness = Math.min(0.28, item.baseMetalness + 0.12);
    } else {
      item.mat.roughness = item.baseRoughness;
      item.mat.metalness = item.baseMetalness;
    }
  }

  // Toggle 3D rain & snow particles + smooth roof/ground snow accumulation target
  rainMesh.visible = m.id === 'rain';
  rainRipplesMesh.visible = m.id === 'rain';
  snowPoints.visible = m.id === 'snow';
  snowCoverTarget = m.snowTarget;

  sfx.setWeatherAmbience(m.id);
  syncWeatherUI(m.id);
  weatherDropdown.classList.add('hidden');
  if (announce) {
    if (m.id === 'snow' && !snowHintShown) {
      snowHintShown = true;
      showToast(`❄️ 已切换为「下雪」场景 · 校园里悄悄藏了 ${SNOWMAN_SPOTS.length} 个雪人彩蛋，快去找找吧！`, 4200);
    } else {
      showToast(`${m.icon} 已切换为「${m.label}」场景`);
    }
  }
}

function updateWeatherEffects(dt, elapsed) {
  // Smooth snow-cover accumulation / melt transition
  if (Math.abs(weatherUniforms.uSnowCover.value - snowCoverTarget) > 0.002) {
    const rate = dt * 1.15;
    weatherUniforms.uSnowCover.value = THREE.MathUtils.lerp(
      weatherUniforms.uSnowCover.value,
      snowCoverTarget,
      Math.min(1, rate)
    );
  } else {
    weatherUniforms.uSnowCover.value = snowCoverTarget;
  }

  // Subtle animated pond water ripples
  if (waterTextures.length > 0) {
    for (const wt of waterTextures) {
      wt.offset.x = (elapsed * 0.018) % 1;
      wt.offset.y = (elapsed * 0.012) % 1;
    }
  }

  const modeId = WEATHER_MODES[currentWeatherIdx].id;
  const cx = camera.position.x;
  const cy = player.pos.y;
  const cz = camera.position.z;

  if (modeId === 'rain') {
    const posArr = rainGeo.attributes.position.array;
    const halfXZ = RAIN_BOX_XZ * 0.5;
    const windX = 2.6;
    const windZ = 1.4;
    const minY = cy - 3.0;
    const maxY = cy + RAIN_BOX_Y - 3.0;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const idx = i * 6;
      const spd = rainSpeeds[i];
      const len = rainLengths[i];
      let x = posArr[idx] + windX * dt;
      let y = posArr[idx + 1] - spd * dt;
      let z = posArr[idx + 2] + windZ * dt;

      if (y < minY) {
        y = maxY - Math.random() * 2.5;
        x = cx + (Math.random() - 0.5) * RAIN_BOX_XZ;
        z = cz + (Math.random() - 0.5) * RAIN_BOX_XZ;
      } else {
        if (x < cx - halfXZ) x += RAIN_BOX_XZ;
        else if (x > cx + halfXZ) x -= RAIN_BOX_XZ;
        if (z < cz - halfXZ) z += RAIN_BOX_XZ;
        else if (z > cz + halfXZ) z -= RAIN_BOX_XZ;
      }

      // When player is indoors (classroom / corridor / gym / tunnel), keep rain outside immediate room radius!
      if (playerIsIndoors) {
        const dx = x - player.pos.x;
        const dz = z - player.pos.z;
        if (dx * dx + dz * dz < 36.0) {
          x += (dx >= 0 ? 1 : -1) * 8.0;
          z += (dz >= 0 ? 1 : -1) * 8.0;
        }
      }

      posArr[idx] = x;
      posArr[idx + 1] = y;
      posArr[idx + 2] = z;
      posArr[idx + 3] = x - windX * 0.036 * len;
      posArr[idx + 4] = y + len;
      posArr[idx + 5] = z - windZ * 0.036 * len;
    }
    rainGeo.attributes.position.needsUpdate = true;

    // Animated outdoor ground splash ripples
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const rp = rippleStates[i];
      rp.age += dt;
      if (rp.age >= rp.dur) {
        rp.age = 0;
        rp.dur = 0.34 + Math.random() * 0.25;
        if (playerIsIndoors) {
          rp.y = -999;
        } else {
          const ang = Math.random() * Math.PI * 2;
          const rad = 1.6 + Math.random() * 14.0;
          rp.x = player.pos.x + Math.cos(ang) * rad;
          rp.z = player.pos.z + Math.sin(ang) * rad;
          rp.y = sampleGroundHeight(rp.x, rp.z, player.pos.y + 4.5) + 0.035;
        }
      }
      const t = rp.age / rp.dur;
      const sc = rp.y < -100 ? 0.0001 : (0.06 + t * 0.32) * (1.0 - t * 0.25);
      _rippleDummy.position.set(rp.x, rp.y, rp.z);
      _rippleDummy.scale.set(sc, 1, sc);
      _rippleDummy.updateMatrix();
      rainRipplesMesh.setMatrixAt(i, _rippleDummy.matrix);
    }
    rainRipplesMesh.instanceMatrix.needsUpdate = true;
  } else if (modeId === 'snow') {
    const posArr = snowGeo.attributes.position.array;
    const halfXZ = SNOW_BOX_XZ * 0.5;
    const minY = cy - 3.0;
    const maxY = cy + SNOW_BOX_Y - 3.0;

    for (let i = 0; i < SNOW_COUNT; i++) {
      const idx = i * 3;
      const ph = snowPhases[i];
      const swayX = Math.sin(elapsed * 0.85 + ph) * 0.95 + 0.55;
      const swayZ = Math.cos(elapsed * 0.72 + ph * 1.3) * 0.75 + 0.25;
      let x = posArr[idx] + swayX * dt;
      let y = posArr[idx + 1] - snowSpeeds[i] * dt;
      let z = posArr[idx + 2] + swayZ * dt;

      if (y < minY) {
        y = maxY - Math.random() * 2.0;
        x = cx + (Math.random() - 0.5) * SNOW_BOX_XZ;
        z = cz + (Math.random() - 0.5) * SNOW_BOX_XZ;
      } else {
        if (x < cx - halfXZ) x += SNOW_BOX_XZ;
        else if (x > cx + halfXZ) x -= SNOW_BOX_XZ;
        if (z < cz - halfXZ) z += SNOW_BOX_XZ;
        else if (z > cz + halfXZ) z -= SNOW_BOX_XZ;
      }

      if (playerIsIndoors) {
        const dx = x - player.pos.x;
        const dz = z - player.pos.z;
        if (dx * dx + dz * dz < 36.0) {
          x += (dx >= 0 ? 1 : -1) * 8.0;
          z += (dz >= 0 ? 1 : -1) * 8.0;
        }
      }

      posArr[idx] = x;
      posArr[idx + 1] = y;
      posArr[idx + 2] = z;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }
}

// ============================================================
// GLTF + Draco Loaders & Rigged Nailong Character
// ============================================================
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const character = createNailongController(gltfLoader);
scene.add(character.root);

function syncSkinUI(skinId) {
  const meta = SKIN_CATALOG.find((s) => s.id === skinId) || SKIN_CATALOG[0];
  skinLabelEl.textContent = meta.name;
  document.querySelectorAll('.skin-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.skin === skinId);
  });
  // Update top-left mini Nailong avatar jacket color to match active uniform!
  if (skinId === 'new') {
    avatarJacketEl.setAttribute('fill', '#66aef7');
    avatarStripe1El.setAttribute('stroke', 'none');
    avatarStripe2El.setAttribute('stroke', 'none');
  } else {
    avatarJacketEl.setAttribute('fill', '#f3f6fc');
    avatarStripe1El.setAttribute('stroke', '#1b2c4e');
    avatarStripe2El.setAttribute('stroke', '#1b2c4e');
  }
}

let isSwitchingSkin = false;
async function switchSkin(targetId, announce = true) {
  if (isSwitchingSkin) return;
  const nextId = targetId || (character.getSkinId() === 'old' ? 'new' : 'old');
  isSwitchingSkin = true;
  try {
    await character.setSkin(nextId);
    syncSkinUI(nextId);
    try {
      localStorage.setItem(SKIN_STORAGE_KEY, nextId);
    } catch {}
    skinDropdown.classList.add('hidden');
    if (announce) {
      const meta = SKIN_CATALOG.find((s) => s.id === nextId);
      sfx.playSkinSwap();
      showToast(`👕 已切换人物皮肤：${meta.name}`);
    }
  } catch (err) {
    console.error('Skin switch failed:', err);
    showToast('皮肤加载失败，请稍后重试');
  } finally {
    isSwitchingSkin = false;
  }
}

const CAPSULE_RADIUS = 0.38;
const CAPSULE_HEIGHT = 1.5;

const player = {
  pos: new THREE.Vector3(...LANDMARKS[0].spawn),
  vel: new THREE.Vector3(),
  yaw: LANDMARKS[0].yaw,
  camYaw: LANDMARKS[0].yaw,
  camPitch: 0.24,
  camDist: 5.4,
  isGrounded: true,
  isFlying: false,
  viewMode: 'third', // 'third' | 'first' | 'aerial'
  currentZone: LANDMARKS[0].shortName,
};

// ============================================================
// Stamps Persistence & 3D Golden Beacons
// ============================================================
const collectedStamps = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(STAMPS_STORAGE_KEY) || '[]');
  if (Array.isArray(saved)) saved.forEach((id) => collectedStamps.add(id));
} catch {}

function saveStamps() {
  try {
    localStorage.setItem(STAMPS_STORAGE_KEY, JSON.stringify([...collectedStamps]));
  } catch {}
}

const stampBeacons = [];

function createStampBeacons() {
  const goldMatBase = new THREE.MeshStandardMaterial({
    color: 0xffc928,
    emissive: 0xd98a00,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.65,
  });
  const doneMatBase = new THREE.MeshStandardMaterial({
    color: 0x35d07f,
    emissive: 0x168049,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.4,
  });

  const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 24);
  coinGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.85, 1.15, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.32, 0.62, 6.0, 20, 1, true);
  beamGeo.translate(0, 3.0, 0);

  for (const lm of LANDMARKS) {
    const group = new THREE.Group();
    group.position.set(...lm.stampPos);

    const isDone = collectedStamps.has(lm.id);
    const coinMat = (isDone ? doneMatBase : goldMatBase).clone();
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.position.y = 1.65;
    group.add(coin);

    const ringMat = new THREE.MeshBasicMaterial({
      color: isDone ? 0x3ad986 : 0xffd23f,
      transparent: true,
      opacity: isDone ? 0.35 : 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.08;
    group.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
      color: isDone ? 0x3ad986 : 0xffd84d,
      transparent: true,
      opacity: isDone ? 0.06 : 0.19,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    group.add(beam);

    scene.add(group);
    stampBeacons.push({ lm, group, coin, ring, beam, coinMat, ringMat, beamMat });
  }
}

function updateBeaconVisual(id) {
  const b = stampBeacons.find((x) => x.lm.id === id);
  if (!b) return;
  b.coinMat.color.setHex(0x35d07f);
  b.coinMat.emissive.setHex(0x168049);
  b.ringMat.color.setHex(0x3ad986);
  b.ringMat.opacity = 0.35;
  b.beamMat.color.setHex(0x3ad986);
  b.beamMat.opacity = 0.06;
}

// ============================================================
// Multi-Stage Exact Collision Meshes (MeshBVH[] — ZERO holes!)
// ============================================================
const colliderMeshes = [];
const raycaster = new THREE.Raycaster();
raycaster.firstHitOnly = true;

function sampleGroundHeight(x, z, startY = 80) {
  if (colliderMeshes.length === 0) return 0.15;
  raycaster.set(new THREE.Vector3(x, startY, z), new THREE.Vector3(0, -1, 0));
  raycaster.far = 160;
  let bestY = -Infinity;
  for (const cm of colliderMeshes) {
    const hits = raycaster.intersectObject(cm, false);
    if (hits.length > 0 && hits[0].point.y > bestY) {
      bestY = hits[0].point.y;
    }
  }
  return bestY > -1e5 ? bestY : 0.15;
}

// ============================================================
// Load Optimized Campus GLB + Rigged Nailong Skins + Build BVH
// ============================================================
function setProgress(pct, text) {
  loadingBar.style.width = `${Math.min(100, Math.max(4, pct))}%`;
  loadingStatus.textContent = text;
}

const maxTexAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);

function patchSnowShader(mat, snowStrength = 0.45) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData._snowPatched) return;
  mat.userData._snowPatched = true;
  mat.userData._uSnowStrength = { value: snowStrength };
  mat.customProgramCacheKey = () => 'cylbx_snow_v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowCover = weatherUniforms.uSnowCover;
    shader.uniforms.uSnowStrength = mat.userData._uSnowStrength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vSnowUp;
varying vec3 vSnowWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec3 _snowWN = objectNormal;
#ifdef USE_INSTANCING
  _snowWN = mat3( instanceMatrix ) * _snowWN;
#endif
_snowWN = normalize( mat3( modelMatrix ) * _snowWN );
vSnowUp = _snowWN.y;
vec4 _snowWP = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  _snowWP = instanceMatrix * _snowWP;
#endif
_snowWP = modelMatrix * _snowWP;
vSnowWorldPos = _snowWP.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSnowCover;
uniform float uSnowStrength;
varying float vSnowUp;
varying vec3 vSnowWorldPos;
float _sHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float _sNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_sHash(i), _sHash(i + vec2(1.0, 0.0)), u.x),
    mix(_sHash(i + vec2(0.0, 1.0)), _sHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float _sFbm(vec2 p) {
  float v = 0.0;
  v += 0.52 * _sNoise(p);
  v += 0.30 * _sNoise(p * 2.3 + vec2(7.3, 19.1));
  v += 0.18 * _sNoise(p * 5.7 + vec2(31.7, 11.4));
  return v;
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if ( uSnowCover > 0.001 ) {
  float _up = smoothstep(0.50, 0.84, vSnowUp);
  float _patch = _sFbm(vSnowWorldPos.xz * 0.11) * 0.64 + _sFbm(vSnowWorldPos.xz * 0.42 + vec2(14.2, -8.5)) * 0.36;
  float _elevBoost = smoothstep(2.0, 5.2, vSnowWorldPos.y) * 0.36;
  float _eff = clamp(uSnowStrength + _elevBoost, 0.0, 0.92);
  float _tLow  = mix(0.61, 0.24, _eff);
  float _tHigh = mix(0.84, 0.56, _eff);
  float _drift = smoothstep(_tLow, _tHigh, _patch);
  float _frost = _up * uSnowCover * 0.12 * (1.0 - _drift);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.82, 0.89, 0.96), 0.32), _frost);
  float _snowAmt = _up * _drift * uSnowCover * mix(0.62, 0.86, _eff);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), _snowAmt);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if ( uSnowCover > 0.001 ) {
  float _upR = smoothstep(0.50, 0.84, vSnowUp);
  float _pR = _sFbm(vSnowWorldPos.xz * 0.11) * 0.64 + _sFbm(vSnowWorldPos.xz * 0.42 + vec2(14.2, -8.5)) * 0.36;
  float _effR = clamp(uSnowStrength + smoothstep(2.0, 5.2, vSnowWorldPos.y) * 0.36, 0.0, 0.92);
  float _dR = smoothstep(mix(0.61, 0.24, _effR), mix(0.84, 0.56, _effR), _pR);
  roughnessFactor = mix(roughnessFactor, 0.88, _upR * _dR * uSnowCover * 0.72);
}`
      );
  };
  mat.needsUpdate = true;
}

function optimizeLoadedScene(root, buildCollider = true, isOutdoorStage = true) {
  root.updateMatrixWorld(true);

  const solidGeos = [];
  const instanceBuckets = new Map();
  const nodesToRemove = [];

  const solidRoot = root.getObjectByName('Stage_Solid') || root.getObjectByName('Campus_Solid') || root.getObjectByName('Campus_Core');
  const decorRoot = root.getObjectByName('Stage_Decor') || root.getObjectByName('Campus_Decor');
  const dedicatedCollider = buildCollider ? root.getObjectByName('Campus_Collider') : null;
  const hasDedicatedCollider = Boolean(dedicatedCollider);

  function isUnder(obj, ancestor) {
    let cur = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;

    // Dedicated ultra-lightweight collision mesh: hide from render & extract straight to BVH!
    if (hasDedicatedCollider && isUnder(obj, dedicatedCollider)) {
      obj.visible = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      const posAttr = obj.geometry.attributes.position;
      if (posAttr && posAttr.count >= 3) {
        let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position') g.deleteAttribute(attrName);
        }
        g.applyMatrix4(obj.matrixWorld);
        solidGeos.push(g);
      }
      return;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m || m.userData._matProcessed) return;
      m.userData._matProcessed = true;

      // Crisp anisotropic texture filtering on all albedo/normal/emissive maps
      for (const tex of [m.map, m.normalMap, m.emissiveMap]) {
        if (tex) {
          tex.anisotropy = maxTexAnisotropy;
        }
      }

      const isTransp = Boolean(m.transparent || m.opacity < 0.99);
      if (isTransp) {
        m.depthWrite = false;
      }
      const mname = m.name || '';
      if (/叶|藤|爬山虎|草|篱|竹|树|绿|帘|花|玻璃|窗|Foliage|Leaf|Grass|Palm|Vine|Hedge|Flower|Backboard/i.test(mname)) {
        m.side = THREE.DoubleSide;
      }

      // Live rippling pond water
      if (mname.includes('池面') || mname.includes('水纹')) {
        if (m.normalMap) {
          m.normalMap.wrapS = THREE.RepeatWrapping;
          m.normalMap.wrapT = THREE.RepeatWrapping;
          waterTextures.push(m.normalMap);
        }
        if (m.map) {
          m.map.wrapS = THREE.RepeatWrapping;
          m.map.wrapT = THREE.RepeatWrapping;
          waterTextures.push(m.map);
        }
      }

      let isEmissive = false;
      if (m.emissive && m.emissiveIntensity > 0.05) {
        const lum = m.emissive.r + m.emissive.g + m.emissive.b;
        if (lum > 0.05) {
          isEmissive = true;
          emissiveMaterials.push({ mat: m, base: m.emissiveIntensity });
        }
      }

      // Track outdoor roads/plazas/courts/stone/roofs for glossy wet reflection in rain mode
      if (
        isOutdoorStage &&
        !isTransp &&
        !isEmissive &&
        m.isMeshStandardMaterial &&
        /Road|Track|Court|Ground|Plaza|Concrete|Asphalt|Roof|水磨石|花岗|地砖|条石|混凝土|踏步|砖|铺地/i.test(mname)
      ) {
        wetSurfaceMaterials.push({
          mat: m,
          baseRoughness: typeof m.roughness === 'number' ? m.roughness : 0.65,
          baseMetalness: typeof m.metalness === 'number' ? m.metalness : 0.0,
        });
      }

      // Patch outdoor non-glass, non-water, non-emissive materials with realistic surface-aware snow!
      // Tree crowns & roofs collect full snowy caps; lawns get patchy snow; paved courts/tracks/roads keep real textures with light scattered snow drifts!
      if (
        isOutdoorStage &&
        !isTransp &&
        !isEmissive &&
        !mname.includes('池面') &&
        !mname.includes('水纹') &&
        !mname.includes('玻璃') &&
        !mname.includes('Glass')
      ) {
        let snowStr = 0.42;
        if (/Foliage|Leaf|Palm|Hedge|Roof|Mansard|树|叶|篱|爬山虎|瓦|屋面|花|竹/i.test(mname)) {
          snowStr = 0.82;
        } else if (/Grass|Lawn|草坪|草地|结缕草|种植土|树池土/i.test(mname)) {
          snowStr = 0.56;
        } else if (/Road|Track|Court|Asphalt|Ground|Plaza|水磨石|花岗|地砖|条石|混凝土|踏步|铺地|标线|Line/i.test(mname)) {
          snowStr = 0.27;
        }
        patchSnowShader(m, snowStr);
      }
    });

    const isMountain = obj.name.includes('西岩山') || obj.name.includes('远景');
    const isIndoorProp =
      obj.name.includes('学室') ||
      obj.name.includes('自然枝叶') ||
      obj.name.includes('课桌') ||
      obj.name.includes('弯板椅') ||
      obj.name.includes('课本') ||
      obj.name.includes('吊扇') ||
      obj.name.includes('日光灯');

    obj.receiveShadow = !isMountain;
    obj.castShadow = !isMountain && !isIndoorProp;

    const inSolid = solidRoot ? isUnder(obj, solidRoot) : !isUnder(obj, decorRoot);

    if (buildCollider && !hasDedicatedCollider && inSolid) {
      const posAttr = obj.geometry.attributes.position;
      if (posAttr && posAttr.count >= 3) {
        let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position') g.deleteAttribute(attrName);
        }
        g.applyMatrix4(obj.matrixWorld);
        solidGeos.push(g);
      }
    }

    // Batch repeated identical meshes into InstancedMesh (crushes draw calls for trees, desks, chairs, books, fans!)
    if (!Array.isArray(obj.material) && obj.material) {
      const key = `${obj.geometry.uuid}_${obj.material.uuid}`;
      let bucket = instanceBuckets.get(key);
      if (!bucket) {
        bucket = { geo: obj.geometry, mat: obj.material, castShadow: obj.castShadow, meshes: [] };
        instanceBuckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    }
  });

  let instancedTotal = 0;
  let instancedBatches = 0;
  for (const bucket of instanceBuckets.values()) {
    if (bucket.meshes.length >= 3) {
      const im = new THREE.InstancedMesh(bucket.geo, bucket.mat, bucket.meshes.length);
      im.castShadow = bucket.castShadow;
      im.receiveShadow = true;
      bucket.meshes.forEach((m, i) => {
        im.setMatrixAt(i, m.matrixWorld);
        nodesToRemove.push(m);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      scene.add(im);
      instancedTotal += bucket.meshes.length;
      instancedBatches++;
    }
  }
  for (const m of nodesToRemove) {
    if (m.parent) m.parent.remove(m);
  }

  if (buildCollider && solidGeos.length > 0) {
    const merged = solidGeos.length === 1 ? solidGeos[0] : mergeGeometries(solidGeos, false);
    if (solidGeos.length > 1) solidGeos.forEach((g) => g.dispose());
    if (merged) {
      merged.boundsTree = new MeshBVH(merged, { strategy: 0, maxLeafTris: 16 });
      const cm = new THREE.Mesh(
        merged,
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
      );
      cm.name = `Campus_BVH_Collider_${colliderMeshes.length}`;
      scene.add(cm);
      colliderMeshes.push(cm);
      console.log(
        `BVH collider #${colliderMeshes.length} ready! tris: ${(merged.attributes.position.count / 3).toLocaleString()}, instanced: ${instancedTotal} -> ${instancedBatches} batches`
      );
    }
  } else {
    console.log(`Stage loaded! Instanced: ${instancedTotal} -> ${instancedBatches} batches`);
  }
}

const mapImage = new Image();
let mapImageReady = false;
mapImage.onload = () => {
  mapImageReady = true;
};

async function loadGltfWithRetry(url, onProgress, maxAttempts = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (attempt > 1) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
      const reqUrl = attempt === 1 ? url : `${url}&r=${attempt}`;
      return await new Promise((resolve, reject) => {
        gltfLoader.load(reqUrl, resolve, onProgress, reject);
      });
    } catch (e) {
      lastErr = e;
      console.warn(`GLB load attempt ${attempt} failed for ${url}:`, e);
    }
  }
  throw lastErr;
}

async function streamCampusDetails(vTag) {
  const packs = [
    { url: `./assets/campus_gardens.glb?v=${encodeURIComponent(vTag)}`, label: '爬山虎中庭与五育石浮雕', loaded: 0, total: 34 * 1048576, isOutdoor: true },
    { url: `./assets/campus_interiors.glb?v=${encodeURIComponent(vTag)}`, label: '完整教室与室内场馆', loaded: 0, total: 33 * 1048576, isOutdoor: false },
  ];
  detailStreamPillEl.classList.remove('hidden');
  const updateCombinedStatus = () => {
    const sumLoaded = packs.reduce((a, p) => a + p.loaded, 0);
    const sumTotal = packs.reduce((a, p) => a + p.total, 0);
    const pct = Math.min(99, Math.round((sumLoaded / Math.max(1, sumTotal)) * 100));
    detailStreamTextEl.textContent = `后台加载满墙爬山虎、浮雕与教室… ${pct}%`;
  };
  updateCombinedStatus();

  let okCount = 0;
  await Promise.all(
    packs.map(async (p) => {
      try {
        const detGltf = await loadGltfWithRetry(
          p.url,
          (xhr) => {
            p.loaded = xhr.loaded;
            if (xhr.lengthComputable && xhr.total > 0) p.total = xhr.total;
            updateCombinedStatus();
          },
          3
        );
        p.loaded = p.total;
        updateCombinedStatus();
        scene.add(detGltf.scene);
        // Build exact BVH collider for this stage's Stage_Solid walls/floors/pillars/bleachers too!
        optimizeLoadedScene(detGltf.scene, true, p.isOutdoor);
        if (p.isOutdoor) resnapSnowmenGround();
        // Sync active weather look onto newly streamed materials without rebuilding PMREM
        const wm = WEATHER_MODES[currentWeatherIdx];
        for (const item of emissiveMaterials) {
          item.mat.emissiveIntensity = item.base * wm.emBoost;
        }
        for (const item of wetSurfaceMaterials) {
          item.mat.roughness = wm.wetFactor > 0.5 ? Math.max(0.14, item.baseRoughness * 0.42) : item.baseRoughness;
          item.mat.metalness = wm.wetFactor > 0.5 ? Math.min(0.28, item.baseMetalness + 0.12) : item.baseMetalness;
        }
        okCount++;
      } catch (err) {
        console.warn(`Background stream failed for ${p.label}:`, err);
      }
    })
  );

  if (okCount === packs.length) {
    detailStreamPillEl.classList.add('hidden');
    showToast('🌿 爬山虎中庭、五育石浮雕与全校教室已全部加载完毕！', 3400);
  } else {
    detailStreamTextEl.textContent = '部分精细资源加载中断（刷新可补全）';
  }
}

async function loadCampus() {
  try {
    setProgress(5, '正在检查校园最新版本…');
    currentManifest = await fetchLatestManifest();
    const vTag = currentManifest.assetVersion || currentManifest.version || '1';

    loadingVersionEl.textContent = `v${currentManifest.version} · ${currentManifest.modelName || '最新版'}`;
    versionInfoTitleEl.textContent = `当前版本：v${currentManifest.version}（${currentManifest.updatedAt || ''}）`;
    versionInfoNotesEl.textContent =
      currentManifest.notes || '自动更新已开启，新模型或新功能发布后打开网页即自动加载。';

    // Load versioned aerial map image
    const mapUrl = `./assets/campus_map.jpg?v=${encodeURIComponent(vTag)}`;
    mapImage.src = mapUrl;
    fullmapImg.src = mapUrl;

    // Load saved skin preference (default: 'old' = 旧校服)
    let savedSkin = 'old';
    try {
      const s = localStorage.getItem(SKIN_STORAGE_KEY);
      if (s === 'new' || s === 'old') savedSkin = s;
    } catch {}
    syncSkinUI(savedSkin);

    setProgress(12, '正在加载新版奶龙校服与主校园核心场景…');
    const charVTag = currentManifest.characterVersion || vTag;
    const skinPromise = character.init(charVTag, savedSkin);

    const coreUrl = `./assets/campus_core.glb?v=${encodeURIComponent(vTag)}`;
    const gltf = await loadGltfWithRetry(
      coreUrl,
      (xhr) => {
        if (xhr.lengthComputable) {
          const pct = 12 + (xhr.loaded / xhr.total) * 72;
          const mb = (xhr.loaded / 1048576).toFixed(1);
          const tot = (xhr.total / 1048576).toFixed(1);
          setProgress(pct, `正在加载主校园场景… ${mb} / ${tot} MB`);
        }
      },
      3
    );

    await skinPromise;

    setProgress(88, '正在构建轻量碰撞网格与实例化植被…');
    await new Promise((r) => setTimeout(r, 25));

    scene.add(gltf.scene);
    optimizeLoadedScene(gltf.scene, true, true);

    setProgress(95, '正在校准 12 处校园地标与打卡印章…');
    await new Promise((r) => setTimeout(r, 20));

    for (const lm of LANDMARKS) {
      const startY = lm.spawn[1] > 2.5 ? lm.spawn[1] + 2.5 : 8.0;
      const gSpawn = sampleGroundHeight(lm.spawn[0], lm.spawn[2], startY);
      const gStamp = sampleGroundHeight(lm.stampPos[0], lm.stampPos[2], startY);
      lm.spawn[1] = gSpawn + 0.02;
      lm.stampPos[1] = gStamp + 0.02;
    }

    createStampBeacons();
    createCampusSnowmen();
    applyWeatherMode(0, false);
    teleportToLandmark(LANDMARKS[0], false);
    rebuildUILists();

    let prevVersion = null;
    try {
      prevVersion = localStorage.getItem(SEEN_VERSION_KEY);
      localStorage.setItem(SEEN_VERSION_KEY, currentManifest.version);
    } catch {}

    setProgress(100, '欢迎来到潮阳林百欣中学！');
    setTimeout(() => {
      loadingScreen.classList.add('fade-out');
      hud.classList.remove('hidden');
      if (prevVersion && prevVersion !== currentManifest.version) {
        showToast(`✨ 已自动更新至 v${currentManifest.version}：原版细节精修 + 新增下雨/下雪场景`, 4000);
      } else {
        showToast('🎒 欢迎来到潮阳林百欣中学！按 WASD 漫游，按 C 换校服，按 T 切换下雨/下雪', 3600);
      }
      // Stream Stage-2 lossless details (full ivy courtyard, intact classroom desks/chairs/books, bleachers) in background!
      streamCampusDetails(vTag);
    }, 280);
  } catch (err) {
    console.error('Failed to load campus:', err);
    loadingStatus.textContent = `加载失败：${err.message || err}`;
  }
}

// ============================================================
// Controls: Keyboard, Mouse Orbit, Scroll Zoom, Touch Joystick
// ============================================================
const keys = {};
let lastSpaceTime = 0;
let isDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
    e.preventDefault();
  }

  if (code === 'Escape') {
    closeAllModals();
    closeDropdowns();
    return;
  }
  if (isAnyModalOpen()) {
    if (code === 'KeyM') toggleModal('modal-map');
    return;
  }

  if (code === 'Space' && !e.repeat) {
    const now = performance.now();
    if (now - lastSpaceTime < 310) {
      toggleFlyMode();
      lastSpaceTime = 0;
    } else {
      lastSpaceTime = now;
      if (!player.isFlying && player.isGrounded) {
        player.vel.y = 9.2;
        player.isGrounded = false;
        sfx.playJump();
      }
    }
  }

  if (!e.repeat) {
    if (code === 'KeyC') switchSkin(null, true);
    if (code === 'KeyF') toggleFlyMode();
    if (code === 'KeyM') toggleModal('modal-map');
    if (code === 'KeyV') cycleViewMode();
    if (code === 'KeyT') applyWeatherMode(currentWeatherIdx + 1, true);
    if (code === 'KeyR') teleportToLandmark(LANDMARKS[0], true);
    if (code === 'KeyP') capturePhoto();
    if (code === 'KeyH') {
      hud.classList.toggle('hud-clean');
      if (hud.classList.contains('hud-clean')) showToast('已隐藏界面，按 H 恢复显示');
    }
    if (code === 'Slash' && e.shiftKey) toggleModal('modal-help');
  }

  keys[code] = true;
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  isDragging = false;
});

canvas.addEventListener('pointerdown', (e) => {
  if (isAnyModalOpen()) return;
  closeDropdowns();
  isDragging = true;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;

  const sens = 0.0046;
  player.camYaw -= dx * sens;
  player.camPitch = THREE.MathUtils.clamp(player.camPitch + dy * sens, -0.45, 1.28);
});

canvas.addEventListener('pointerup', (e) => {
  isDragging = false;
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {}
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (isAnyModalOpen()) return;
    e.preventDefault();
    const step = e.deltaY * 0.005;
    if (player.viewMode === 'aerial') {
      player.pos.y = THREE.MathUtils.clamp(player.pos.y + step * 12, 12, 180);
    } else {
      player.camDist = THREE.MathUtils.clamp(player.camDist + step, 2.2, 22.0);
    }
  },
  { passive: false }
);

// Touch Joystick only for genuine coarse-pointer mobile/tablet devices (not desktop laptops)
const touchInput = { x: 0, y: 0 };
const isTouchDevice =
  window.matchMedia?.('(pointer: coarse)').matches && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
if (isTouchDevice) {
  document.getElementById('touch-controls').classList.remove('hidden');
  const joyZone = document.getElementById('joystick-zone');
  const joyKnob = document.getElementById('joystick-knob');
  let joyId = null;
  let joyCenter = { x: 0, y: 0 };

  joyZone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    joyId = e.pointerId;
    const rect = joyZone.getBoundingClientRect();
    joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    joyZone.setPointerCapture(e.pointerId);
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    const maxR = 42;
    let dx = e.clientX - joyCenter.x;
    let dy = e.clientY - joyCenter.y;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchInput.x = dx / maxR;
    touchInput.y = dy / maxR;
  });
  const resetJoy = () => {
    joyId = null;
    touchInput.x = 0;
    touchInput.y = 0;
    joyKnob.style.transform = 'translate(0px, 0px)';
  };
  joyZone.addEventListener('pointerup', resetJoy);
  joyZone.addEventListener('pointercancel', resetJoy);

  document.getElementById('touch-jump').addEventListener('click', () => {
    if (player.isFlying) {
      player.pos.y += 4;
    } else if (player.isGrounded) {
      player.vel.y = 9.2;
      player.isGrounded = false;
      sfx.playJump();
    }
  });
  document.getElementById('touch-fly').addEventListener('click', toggleFlyMode);
}

// ============================================================
// Teleportation, Fly Mode, View Mode
// ============================================================
const WALK_HINTS_HTML =
  '<span><kbd>WASD</kbd> 移动</span><span><kbd>拖动</kbd> 视角</span><span><kbd>Shift</kbd> 奔跑</span><span><kbd>空格</kbd> 跳跃</span><span><kbd>双击空格</kbd> 飞行</span><span><kbd>C</kbd> 换校服</span>';
const FLY_HINTS_HTML =
  '<span><kbd>WASD</kbd> 飞行</span><span><kbd>拖动</kbd> 环视</span><span><kbd>空格</kbd> 上升</span><span><kbd>Shift</kbd> 下降</span><span><kbd>E</kbd> 加速</span><span><kbd>F</kbd> 降落</span>';

function toggleFlyMode() {
  player.isFlying = !player.isFlying;
  player.vel.set(0, 0, 0);
  if (player.isFlying) {
    player.pos.y += 0.45;
    player.isGrounded = false;
    statePillEl.classList.add('flying');
    keyHintsEl.innerHTML = FLY_HINTS_HTML;
    showToast('🛸 已开启飞行模式：空格上升 · Shift 下降 · F 降落');
  } else {
    statePillEl.classList.remove('flying');
    if (player.viewMode === 'aerial') {
      player.viewMode = 'third';
      viewLabelEl.textContent = '第三人称';
      character.root.visible = true;
    }
    keyHintsEl.innerHTML = WALK_HINTS_HTML;
    showToast('🐾 已切换回步行模式');
  }
  sfx.playFlyToggle(player.isFlying);
}

function cycleViewMode() {
  const modes = ['third', 'first', 'aerial'];
  const next = modes[(modes.indexOf(player.viewMode) + 1) % modes.length];
  setViewMode(next);
}

function setViewMode(mode) {
  player.viewMode = mode;
  if (mode === 'third') {
    viewLabelEl.textContent = '第三人称';
    character.root.visible = true;
    player.camDist = 5.4;
    player.camPitch = 0.24;
    showToast('🎥 第三人称跟拍视角');
  } else if (mode === 'first') {
    viewLabelEl.textContent = '第一人称';
    character.root.visible = false;
    player.camPitch = 0.04;
    showToast('👀 第一人称沉浸漫游视角');
  } else if (mode === 'aerial') {
    viewLabelEl.textContent = '高空航拍';
    character.root.visible = true;
    if (!player.isFlying) {
      player.isFlying = true;
      statePillEl.classList.add('flying');
      keyHintsEl.innerHTML = FLY_HINTS_HTML;
    }
    teleportCurrentEl.textContent = '高空航拍';
    player.pos.set(...AERIAL_PRESET.pos);
    player.camYaw = AERIAL_PRESET.yaw;
    player.yaw = AERIAL_PRESET.yaw;
    player.camPitch = 0.56;
    player.camDist = 14.0;
    showToast('🚁 已切换高空航拍俯瞰视角，按 WASD 自由巡航');
  }
}

function teleportToLandmark(lm, announce = true) {
  player.isFlying = false;
  statePillEl.classList.remove('flying');
  keyHintsEl.innerHTML = WALK_HINTS_HTML;
  if (player.viewMode === 'aerial') {
    player.viewMode = 'third';
    viewLabelEl.textContent = '第三人称';
    character.root.visible = true;
  }
  player.pos.set(lm.spawn[0], lm.spawn[1] + 0.08, lm.spawn[2]);
  player.vel.set(0, 0, 0);
  player.yaw = lm.yaw;
  player.camYaw = lm.yaw;
  player.camPitch = 0.22;
  player.camDist = 5.4;
  player.isGrounded = true;
  teleportCurrentEl.textContent = lm.shortName;
  if (announce) {
    showToast(`📍 已传送至「${lm.name}」`);
  }
  closeAllModals();
  closeDropdowns();
}

function teleportToWorldXZ(x, z) {
  const groundY = sampleGroundHeight(x, z, 90);
  player.isFlying = false;
  statePillEl.classList.remove('flying');
  keyHintsEl.innerHTML = WALK_HINTS_HTML;
  if (player.viewMode === 'aerial') {
    player.viewMode = 'third';
    viewLabelEl.textContent = '第三人称';
    character.root.visible = true;
  }
  player.pos.set(x, groundY + 0.12, z);
  player.vel.set(0, 0, 0);
  player.isGrounded = true;
  closeAllModals();
  showToast(`✨ 已瞬移至「${detectZoneName(x, z)}」`);
}

// ============================================================
// BVH Capsule Collision & Physics Step
// ============================================================
const _tempBox = new THREE.Box3();
const _tempSeg = new THREE.Line3();
const _triPoint = new THREE.Vector3();
const _capPoint = new THREE.Vector3();
const _deltaVec = new THREE.Vector3();
const _prevRefVec = new THREE.Vector3();
const _wallNormalSum = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

// Rock-solid multi-pass capsule depenetration that prevents clipping through even thin single-sided walls!
function resolveCapsuleCollisions(capsulePos, prevPos) {
  if (colliderMeshes.length === 0) {
    return { grounded: false, hitWall: false, wallNormal: null };
  }

  const origY = capsulePos.y;
  let hitGround = false;
  let hitWall = false;
  _wallNormalSum.set(0, 0, 0);

  const prevCenterX = prevPos.x;
  const prevCenterY = prevPos.y + CAPSULE_HEIGHT * 0.5;
  const prevCenterZ = prevPos.z;

  for (let iter = 0; iter < 4; iter++) {
    _tempSeg.start.set(capsulePos.x, capsulePos.y + CAPSULE_RADIUS, capsulePos.z);
    _tempSeg.end.set(capsulePos.x, capsulePos.y + CAPSULE_HEIGHT - CAPSULE_RADIUS, capsulePos.z);

    _tempBox.makeEmpty();
    _tempBox.expandByPoint(_tempSeg.start);
    _tempBox.expandByPoint(_tempSeg.end);
    _tempBox.min.addScalar(-CAPSULE_RADIUS - 0.06);
    _tempBox.max.addScalar(CAPSULE_RADIUS + 0.06);

    let maxPush = 0;

    for (const cm of colliderMeshes) {
      const bvh = cm.geometry.boundsTree;
      if (!bvh) continue;
      bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(_tempBox),
        intersectsTriangle: (tri) => {
          const dist = tri.closestPointToSegment(_tempSeg, _triPoint, _capPoint);
          if (dist < CAPSULE_RADIUS) {
            const depth = CAPSULE_RADIUS - dist;
            _deltaVec.subVectors(_capPoint, _triPoint);
            if (_deltaVec.lengthSq() < 1e-10) {
              tri.getNormal(_deltaVec);
            } else {
              _deltaVec.normalize();
            }

            // Anti-thin-wall-flip guard: push ALWAYS points back toward the side we came from!
            _prevRefVec.set(prevCenterX - _triPoint.x, prevCenterY - _triPoint.y, prevCenterZ - _triPoint.z);
            if (_prevRefVec.lengthSq() > 1e-6 && _deltaVec.dot(_prevRefVec) < 0) {
              _deltaVec.negate();
            }

            if (_deltaVec.y > 0.52) {
              hitGround = true;
            } else if (Math.abs(_deltaVec.y) < 0.52) {
              hitWall = true;
              _wallNormalSum.x += _deltaVec.x;
              _wallNormalSum.z += _deltaVec.z;
            }

            _tempSeg.start.addScaledVector(_deltaVec, depth);
            _tempSeg.end.addScaledVector(_deltaVec, depth);
            if (depth > maxPush) maxPush = depth;
          }
        },
      });
    }

    capsulePos.set(_tempSeg.start.x, _tempSeg.start.y - CAPSULE_RADIUS, _tempSeg.start.z);
    if (maxPush < 0.0005) break;
  }

  if (capsulePos.y - origY > 0.001) hitGround = true;
  if (hitWall && _wallNormalSum.lengthSq() > 1e-6) {
    _wallNormalSum.y = 0;
    _wallNormalSum.normalize();
  }
  return { grounded: hitGround, hitWall, wallNormal: hitWall ? _wallNormalSum : null };
}

function isForwardClearAt(x, y, z, dx, dz, dist) {
  if (colliderMeshes.length === 0) return true;
  _rayOrigin.set(x, y, z);
  _rayDir.set(dx, 0, dz).normalize();
  raycaster.set(_rayOrigin, _rayDir);
  raycaster.far = dist;
  for (const cm of colliderMeshes) {
    if (raycaster.intersectObject(cm, false).length > 0) return false;
  }
  return true;
}

function updatePhysics(dt) {
  if (isAnyModalOpen()) return;

  let moveF = 0;
  let moveR = 0;
  if (keys['KeyW'] || keys['ArrowUp']) moveF += 1;
  if (keys['KeyS'] || keys['ArrowDown']) moveF -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) moveR += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) moveR -= 1;
  moveR += touchInput.x;
  moveF -= touchInput.y;

  const inputLen = Math.hypot(moveF, moveR);
  if (inputLen > 1) {
    moveF /= inputLen;
    moveR /= inputLen;
  }

  _camForward.set(-Math.sin(player.camYaw), 0, -Math.cos(player.camYaw));
  _camRight.set(Math.cos(player.camYaw), 0, -Math.sin(player.camYaw));
  _moveDir.set(0, 0, 0).addScaledVector(_camForward, moveF).addScaledVector(_camRight, moveR);

  const isSprinting = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
  const isFlyBoost = Boolean(keys['KeyE']);

  if (player.isFlying) {
    const flySpeed = isFlyBoost ? 34.0 : 18.0;
    const vx = _moveDir.x * flySpeed;
    const vz = _moveDir.z * flySpeed;
    let vy = 0;
    if (keys['Space']) vy += flySpeed * 0.72;
    if (isSprinting) vy -= flySpeed * 0.72;

    player.pos.x += vx * dt;
    player.pos.y = THREE.MathUtils.clamp(player.pos.y + vy * dt, -6, 220);
    player.pos.z += vz * dt;

    const gY = sampleGroundHeight(player.pos.x, player.pos.z, player.pos.y + 3);
    if (player.pos.y < gY + 0.15) {
      player.pos.y = gY + 0.15;
    }

    if (inputLen > 0.08) {
      const targetYaw = Math.atan2(-_moveDir.x, -_moveDir.z);
      player.yaw = lerpAngle(player.yaw, targetYaw, dt * 10);
    }

    const horizSpeed = Math.hypot(vx, vz);
    character.root.position.copy(player.pos);
    character.root.rotation.y = player.yaw;
    character.update(dt, { speed: horizSpeed, isGrounded: false, isFlying: true });

    const alt = Math.max(0, Math.round(player.pos.y - gY));
    stateTextEl.textContent = `飞行 ${alt} m`;
    return;
  }

  const speed = isSprinting ? 11.8 : 6.2;
  const targetVx = _moveDir.x * speed;
  const targetVz = _moveDir.z * speed;
  const accel = player.isGrounded ? 16.0 : 6.0;
  player.vel.x = THREE.MathUtils.lerp(player.vel.x, targetVx, Math.min(1, dt * accel));
  player.vel.z = THREE.MathUtils.lerp(player.vel.z, targetVz, Math.min(1, dt * accel));

  const wasGrounded = player.isGrounded;
  // Dynamic micro-substeps: capsule NEVER moves more than 10cm per substep -> zero wall tunneling!
  const estMove = Math.hypot(player.vel.x * dt, player.vel.y * dt, player.vel.z * dt);
  const substeps = Math.max(6, Math.min(24, Math.ceil(estMove / 0.10)));
  const subDt = dt / substeps;
  let anyGrounded = false;
  const prevStepPos = new THREE.Vector3();

  for (let s = 0; s < substeps; s++) {
    player.vel.y -= 24.5 * subDt;
    if (player.vel.y < -28) player.vel.y = -28;

    prevStepPos.copy(player.pos);
    const horizStep = Math.hypot(player.vel.x * subDt, player.vel.z * subDt);

    player.pos.x += player.vel.x * subDt;
    player.pos.z += player.vel.z * subDt;
    player.pos.y += player.vel.y * subDt;

    const res = resolveCapsuleCollisions(player.pos, prevStepPos);
    if (res.grounded) {
      anyGrounded = true;
      if (player.vel.y < 0) player.vel.y = 0;
    }

    // Smooth wall sliding: remove inward velocity component pushing into a solid wall
    if (res.hitWall && res.wallNormal) {
      const vn = player.vel.x * res.wallNormal.x + player.vel.z * res.wallNormal.z;
      if (vn < 0) {
        player.vel.x -= res.wallNormal.x * vn;
        player.vel.z -= res.wallNormal.z * vn;
      }
    }

    // Verified stair-only step-up: ONLY climb low steps (<= 0.42m) when waist & chest ahead are 100% clear of walls!
    if (wasGrounded && res.hitWall && horizStep > 0.002) {
      const actualHoriz = Math.hypot(player.pos.x - prevStepPos.x, player.pos.z - prevStepPos.z);
      if (actualHoriz < horizStep * 0.45) {
        const dirLen = Math.hypot(targetVx, targetVz);
        if (dirLen > 0.5) {
          const dx = targetVx / dirLen;
          const dz = targetVz / dirLen;
          const checkDist = CAPSULE_RADIUS + 0.34;
          const waistClear = isForwardClearAt(prevStepPos.x, prevStepPos.y + 0.50, prevStepPos.z, dx, dz, checkDist);
          const chestClear = isForwardClearAt(prevStepPos.x, prevStepPos.y + 1.15, prevStepPos.z, dx, dz, checkDist);
          if (waistClear && chestClear) {
            const probeX = prevStepPos.x + dx * (CAPSULE_RADIUS + 0.10);
            const probeZ = prevStepPos.z + dz * (CAPSULE_RADIUS + 0.10);
            const stepG = sampleGroundHeight(probeX, probeZ, prevStepPos.y + 0.45);
            if (stepG > prevStepPos.y + 0.02 && stepG <= prevStepPos.y + 0.42) {
              const lifted = new THREE.Vector3(
                prevStepPos.x + dx * Math.max(horizStep, 0.04),
                stepG + 0.015,
                prevStepPos.z + dz * Math.max(horizStep, 0.04)
              );
              resolveCapsuleCollisions(lifted, prevStepPos);
              player.pos.copy(lifted);
              anyGrounded = true;
              player.vel.y = 0;
            }
          }
        }
      }
    }
  }

  // Ground-stick probe: when walking across tiny triangle seams, curbs, or down stairs
  // (not actively jumping upward), stay smoothly glued to the floor instead of flickering airborne!
  if (!anyGrounded && wasGrounded && player.vel.y <= 0.5 && colliderMeshes.length > 0) {
    const gBelow = sampleGroundHeight(player.pos.x, player.pos.z, player.pos.y + 0.25);
    const gap = player.pos.y - gBelow;
    if (gap >= -0.04 && gap <= 0.24) {
      player.pos.y = gBelow + 0.005;
      player.vel.y = 0;
      anyGrounded = true;
    }
  }

  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -260, 260);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -240, 230);
  if (player.pos.y < -12) {
    const safeY = sampleGroundHeight(player.pos.x, player.pos.z, 60);
    player.pos.y = safeY + 0.5;
    player.vel.set(0, 0, 0);
  }

  const prevAirDur = player.airDuration || 0;
  player.isGrounded = anyGrounded;
  if (anyGrounded) {
    if (!wasGrounded && prevAirDur > 0.22) {
      character.triggerLand();
    }
    player.airDuration = 0;
  } else {
    player.airDuration = prevAirDur + dt;
  }

  const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
  if (inputLen > 0.08) {
    const targetYaw = Math.atan2(-_moveDir.x, -_moveDir.z);
    player.yaw = lerpAngle(player.yaw, targetYaw, dt * 12);
    if (player.isGrounded && horizSpeed > 1.2) {
      sfx.playStep(isSprinting);
    }
  }

  character.root.position.copy(player.pos);
  character.root.rotation.y = player.yaw;
  const showAirborne = !player.isGrounded && (player.airDuration > 0.14 || player.vel.y > 2.2);
  character.update(dt, {
    speed: horizSpeed,
    isGrounded: !showAirborne,
    isFlying: false,
    isSprinting,
  });

  stateTextEl.textContent = showAirborne ? '腾空' : isSprinting && horizSpeed > 2 ? '奔跑' : '步行';
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}

// ============================================================
// Camera & Dynamic Player-Following Shadow Frustum
// ============================================================
const _lookTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _camRayDir = new THREE.Vector3();

function updateCameraAndLights() {
  if (player.viewMode === 'first') {
    camera.position.set(player.pos.x, player.pos.y + 1.4, player.pos.z);
    const fx = -Math.sin(player.camYaw) * Math.cos(player.camPitch);
    const fy = -Math.sin(player.camPitch);
    const fz = -Math.cos(player.camYaw) * Math.cos(player.camPitch);
    _lookTarget.set(camera.position.x + fx, camera.position.y + fy, camera.position.z + fz);
    camera.lookAt(_lookTarget);
  } else {
    _lookTarget.set(player.pos.x, player.pos.y + 1.25, player.pos.z);
    const dist = player.camDist;
    const hDist = dist * Math.cos(player.camPitch);
    const vDist = dist * Math.sin(player.camPitch);
    _desiredCamPos.set(
      _lookTarget.x + Math.sin(player.camYaw) * hDist,
      _lookTarget.y + vDist,
      _lookTarget.z + Math.cos(player.camYaw) * hDist
    );

    if (colliderMeshes.length > 0 && player.viewMode === 'third') {
      _camRayDir.subVectors(_desiredCamPos, _lookTarget);
      const maxD = _camRayDir.length();
      if (maxD > 0.1) {
        _camRayDir.divideScalar(maxD);
        raycaster.set(_lookTarget, _camRayDir);
        raycaster.far = maxD;
        let closestDist = maxD;
        for (const cm of colliderMeshes) {
          const hits = raycaster.intersectObject(cm, false);
          if (hits.length > 0 && hits[0].distance < closestDist) {
            closestDist = hits[0].distance;
          }
        }
        if (closestDist < maxD) {
          const pull = Math.max(0.8, closestDist - 0.35);
          _desiredCamPos.copy(_lookTarget).addScaledVector(_camRayDir, pull);
        }
      }
    }

    camera.position.lerp(_desiredCamPos, 0.25);
    camera.lookAt(_lookTarget);
  }

  skyMesh.position.copy(camera.position);

  const snap = 2.0;
  const sx = Math.round(player.pos.x / snap) * snap;
  const sy = Math.round(player.pos.y / snap) * snap;
  const sz = Math.round(player.pos.z / snap) * snap;
  const sunDir = WEATHER_MODES[currentWeatherIdx].sunDir;
  sunLight.target.position.set(sx, sy, sz);
  sunLight.position.set(sx + sunDir.x * 130, sy + sunDir.y * 130, sz + sunDir.z * 130);
  sunLight.target.updateMatrixWorld();

  // Automatic indoor / corridor / tunnel soft lighting detection (upward ceiling raycast)
  let hasCeiling = false;
  if (colliderMeshes.length > 0 && !player.isFlying) {
    _rayOrigin.set(player.pos.x, player.pos.y + 1.1, player.pos.z);
    _rayDir.set(0, 1, 0);
    raycaster.set(_rayOrigin, _rayDir);
    raycaster.far = 11.0;
    for (const cm of colliderMeshes) {
      if (raycaster.intersectObject(cm, false).length > 0) {
        hasCeiling = true;
        break;
      }
    }
  }
  playerIsIndoors = hasCeiling;
  const targetIndoorIntensity = hasCeiling ? 2.1 : 0.0;
  indoorFillLight.intensity = THREE.MathUtils.lerp(indoorFillLight.intensity, targetIndoorIntensity, 0.14);
  indoorFillLight.position.set(player.pos.x, player.pos.y + 2.4, player.pos.z);
}

// ============================================================
// Stamp Proximity Collection & Beacon Animation
// ============================================================
function updateStamps(elapsed) {
  let nearestUncollected = null;
  let nearestDist = Infinity;

  for (const b of stampBeacons) {
    b.coin.rotation.y = elapsed * 2.1;
    b.coin.position.y = 1.65 + Math.sin(elapsed * 2.8 + b.lm.stampPos[0]) * 0.18;
    const pulse = 1.0 + Math.sin(elapsed * 3.5) * 0.08;
    b.ring.scale.set(pulse, pulse, 1);

    const dx = player.pos.x - b.lm.stampPos[0];
    const dy = player.pos.y - b.lm.stampPos[1];
    const dz = player.pos.z - b.lm.stampPos[2];
    const hDist = Math.hypot(dx, dz);

    if (!collectedStamps.has(b.lm.id)) {
      if (hDist < 3.6 && Math.abs(dy) < 3.5) {
        collectedStamps.add(b.lm.id);
        saveStamps();
        updateBeaconVisual(b.lm.id);
        rebuildUILists();
        const allDone = collectedStamps.size === LANDMARKS.length;
        sfx.playStamp(allDone);
        showToast(
          allDone
            ? `🎉 恭喜！你已集齐潮阳林百欣中学全部 ${LANDMARKS.length} 枚校园印章！`
            : `🏅 集章成功：${b.lm.emoji} ${b.lm.name}（${collectedStamps.size}/${LANDMARKS.length}）`,
          3600
        );
      } else if (hDist < 12 && Math.abs(dy) < 5 && hDist < nearestDist) {
        nearestDist = hDist;
        nearestUncollected = b.lm;
      }
    }
  }

  if (nearestUncollected) {
    nearbyNameEl.textContent = `${nearestUncollected.emoji} ${nearestUncollected.name}`;
    nearbyPromptEl.classList.remove('hidden');
  } else {
    nearbyPromptEl.classList.add('hidden');
  }
}

// ============================================================
// Live Circular Minimap & Full-Screen Map Sync
// ============================================================
let lastZoneUpdate = 0;

function updateMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w / 2;
  const cy = h / 2;

  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.save();
  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
  minimapCtx.clip();

  minimapCtx.fillStyle = '#cbe0d2';
  minimapCtx.fillRect(0, 0, w, h);

  const uv = worldToMapUV(player.pos.x, player.pos.z);
  const zoom = 2.6;

  if (mapImageReady) {
    const drawW = w * zoom;
    const drawH = (mapImage.height / mapImage.width) * drawW;
    const ox = cx - uv.u * drawW;
    const oy = cy - uv.v * drawH;
    minimapCtx.drawImage(mapImage, ox, oy, drawW, drawH);

    for (const lm of LANDMARKS) {
      const luv = worldToMapUV(lm.stampPos[0], lm.stampPos[2]);
      const lx = ox + luv.u * drawW;
      const ly = oy + luv.v * drawH;
      if (Math.hypot(lx - cx, ly - cy) < cx - 6) {
        const done = collectedStamps.has(lm.id);
        minimapCtx.beginPath();
        minimapCtx.arc(lx, ly, 5.5, 0, Math.PI * 2);
        minimapCtx.fillStyle = done ? '#28c76f' : '#ffbd12';
        minimapCtx.fill();
        minimapCtx.lineWidth = 2;
        minimapCtx.strokeStyle = '#ffffff';
        minimapCtx.stroke();
      }
    }
  }

  minimapCtx.save();
  minimapCtx.translate(cx, cy);
  minimapCtx.rotate(-player.yaw);

  minimapCtx.beginPath();
  minimapCtx.moveTo(0, 0);
  minimapCtx.arc(0, 0, 34, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
  minimapCtx.closePath();
  minimapCtx.fillStyle = 'rgba(255, 71, 87, 0.22)';
  minimapCtx.fill();

  minimapCtx.beginPath();
  minimapCtx.moveTo(0, -12);
  minimapCtx.lineTo(8, 9);
  minimapCtx.lineTo(0, 5);
  minimapCtx.lineTo(-8, 9);
  minimapCtx.closePath();
  minimapCtx.fillStyle = '#ff4757';
  minimapCtx.fill();
  minimapCtx.lineWidth = 2;
  minimapCtx.strokeStyle = '#ffffff';
  minimapCtx.stroke();
  minimapCtx.restore();

  minimapCtx.restore();

  const now = performance.now();
  if (now - lastZoneUpdate > 350) {
    lastZoneUpdate = now;
    const zone = detectZoneName(player.pos.x, player.pos.z);
    if (zone !== player.currentZone) {
      player.currentZone = zone;
      currentZoneEl.textContent = zone;
      minimapZoneEl.textContent = zone;
      if (player.viewMode !== 'aerial') {
        teleportCurrentEl.textContent = zone;
      }
    }
    fullmapPlayerEl.style.left = `${THREE.MathUtils.clamp(uv.u * 100, 1, 99)}%`;
    fullmapPlayerEl.style.top = `${THREE.MathUtils.clamp(uv.v * 100, 1, 99)}%`;
  }
}

// ============================================================
// UI Wiring: Modals, Dropdowns, Skin Switcher, Photo Capture
// ============================================================
let toastTimer = null;
function showToast(msg, duration = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), duration);
}

function closeDropdowns() {
  teleportDropdown.classList.add('hidden');
  skinDropdown.classList.add('hidden');
  weatherDropdown.classList.add('hidden');
}

function isAnyModalOpen() {
  return (
    !document.getElementById('modal-map').classList.contains('hidden') ||
    !document.getElementById('modal-stamps').classList.contains('hidden') ||
    !document.getElementById('modal-help').classList.contains('hidden')
  );
}

function closeAllModals() {
  document.getElementById('modal-map').classList.add('hidden');
  document.getElementById('modal-stamps').classList.add('hidden');
  document.getElementById('modal-help').classList.add('hidden');
}

function toggleModal(id) {
  const el = document.getElementById(id);
  const willOpen = el.classList.contains('hidden');
  closeAllModals();
  closeDropdowns();
  if (willOpen) el.classList.remove('hidden');
}

function rebuildUILists() {
  const countText = `${collectedStamps.size} / ${LANDMARKS.length}`;
  stampCounterEl.textContent = countText;
  stampsModalCountEl.textContent = countText;

  teleportDropdown.innerHTML = '';
  for (const lm of LANDMARKS) {
    const done = collectedStamps.has(lm.id);
    const btn = document.createElement('button');
    btn.className = `dropdown-item ${done ? 'collected' : ''}`;
    btn.innerHTML = `<span>${lm.emoji} ${lm.shortName}</span><span class="tag">${done ? '✓ 已打卡' : '传送 →'}</span>`;
    btn.addEventListener('click', () => teleportToLandmark(lm, true));
    teleportDropdown.appendChild(btn);
  }

  fullmapMarkersEl.innerHTML = '';
  mapLandmarkListEl.innerHTML = '';
  for (const lm of LANDMARKS) {
    const done = collectedStamps.has(lm.id);
    const uv = worldToMapUV(lm.stampPos[0], lm.stampPos[2]);

    const pin = document.createElement('div');
    pin.className = `map-pin ${done ? 'collected' : ''}`;
    pin.style.left = `${THREE.MathUtils.clamp(uv.u * 100, 3, 97)}%`;
    pin.style.top = `${THREE.MathUtils.clamp(uv.v * 100, 4, 96)}%`;
    pin.innerHTML = `<span class="map-pin-label">${lm.emoji} ${lm.shortName}</span><span class="map-pin-dot"></span>`;
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      teleportToLandmark(lm, true);
    });
    fullmapMarkersEl.appendChild(pin);

    const row = document.createElement('button');
    row.className = `landmark-row-btn ${done ? 'collected' : ''}`;
    row.innerHTML = `<span>${lm.emoji} ${lm.name}</span><span>${done ? '🏅' : '→'}</span>`;
    row.addEventListener('click', () => teleportToLandmark(lm, true));
    mapLandmarkListEl.appendChild(row);
  }

  stampsGridEl.innerHTML = '';
  for (const lm of LANDMARKS) {
    const done = collectedStamps.has(lm.id);
    const card = document.createElement('div');
    card.className = `stamp-card ${done ? 'collected' : ''}`;
    card.innerHTML = `
      <div class="stamp-card-head">
        <span class="stamp-card-emoji">${lm.emoji}</span>
        <span class="stamp-card-status">${done ? '✓ 已收集' : '未打卡 · 点击前往'}</span>
      </div>
      <div class="stamp-card-title">${lm.name}</div>
      <div class="stamp-card-desc">${lm.desc}</div>
    `;
    card.addEventListener('click', () => teleportToLandmark(lm, true));
    stampsGridEl.appendChild(card);
  }

  helpQuickGridEl.innerHTML = '';
  [LANDMARKS[0], LANDMARKS[1], LANDMARKS[9], LANDMARKS[10]].forEach((lm, idx) => {
    const b = document.createElement('button');
    b.className = 'help-quick-btn';
    b.textContent = `0${idx + 1}  ${lm.shortName}`;
    b.addEventListener('click', () => teleportToLandmark(lm, true));
    helpQuickGridEl.appendChild(b);
  });
}

function capturePhoto() {
  sfx.playShutter();
  renderer.render(scene, camera);

  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(canvas, 0, 0);

  const pad = Math.round(out.width * 0.022);
  const fontSize = Math.max(18, Math.round(out.width * 0.016));
  ctx.font = `700 ${fontSize}px "Microsoft YaHei", sans-serif`;
  const text = `奶龙游百欣 · 潮阳林百欣中学 · ${player.currentZone}`;
  const tw = ctx.measureText(text).width;
  const boxH = fontSize * 1.85;
  ctx.fillStyle = 'rgba(18, 34, 26, 0.62)';
  ctx.beginPath();
  ctx.roundRect(pad, out.height - pad - boxH, tw + fontSize * 1.4, boxH, boxH / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, pad + fontSize * 0.7, out.height - pad - boxH * 0.34);

  const link = document.createElement('a');
  link.download = `潮阳林百欣中学_${player.currentZone}_${Date.now()}.png`;
  link.href = out.toDataURL('image/png');
  link.click();
  showToast('📸 已拍摄校园留念照并开始下载');
}

// Button listeners
document.getElementById('btn-home').addEventListener('click', () => teleportToLandmark(LANDMARKS[0], true));
teleportBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  skinDropdown.classList.add('hidden');
  weatherDropdown.classList.add('hidden');
  teleportDropdown.classList.toggle('hidden');
});

skinBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  teleportDropdown.classList.add('hidden');
  weatherDropdown.classList.add('hidden');
  skinDropdown.classList.toggle('hidden');
});
document.querySelectorAll('.skin-option').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    switchSkin(btn.dataset.skin, true);
  });
});

weatherBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  teleportDropdown.classList.add('hidden');
  skinDropdown.classList.add('hidden');
  weatherDropdown.classList.toggle('hidden');
});
document.querySelectorAll('.weather-option').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    applyWeatherMode(btn.dataset.weather, true);
  });
});

document.addEventListener('click', () => closeDropdowns());

btnCheckUpdate.addEventListener('click', async () => {
  btnCheckUpdate.textContent = '检查中…';
  const latest = await fetchLatestManifest();
  btnCheckUpdate.textContent = '🔄 检查更新';
  if (
    latest.version !== currentManifest.version ||
    latest.assetVersion !== currentManifest.assetVersion ||
    latest.characterVersion !== currentManifest.characterVersion
  ) {
    showToast(`✨ 发现新版本 v${latest.version}，正在自动刷新加载…`, 2500);
    setTimeout(() => window.location.reload(), 900);
  } else {
    showToast(`✅ 已是最新版本 v${currentManifest.version}`);
  }
});

document.getElementById('btn-stamps').addEventListener('click', () => toggleModal('modal-stamps'));
document.getElementById('btn-map').addEventListener('click', () => toggleModal('modal-map'));
document.getElementById('minimap-container').addEventListener('click', () => toggleModal('modal-map'));
document.getElementById('btn-view').addEventListener('click', cycleViewMode);
document.getElementById('btn-photo').addEventListener('click', capturePhoto);
document.getElementById('btn-audio').addEventListener('click', (e) => {
  const on = sfx.toggle();
  e.currentTarget.textContent = on ? '🔊' : '🔇';
  showToast(on ? '🔊 音效已开启' : '🔇 音效已静音');
});
document.getElementById('btn-fullscreen').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});
document.getElementById('btn-help').addEventListener('click', () => toggleModal('modal-help'));
document.getElementById('btn-aerial-tour').addEventListener('click', () => {
  closeAllModals();
  setViewMode('aerial');
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.close).classList.add('hidden');
  });
});

document.querySelectorAll('.modal-backdrop').forEach((bd) => {
  bd.addEventListener('click', (e) => {
    if (e.target === bd) bd.classList.add('hidden');
  });
});

fullmapWrap.addEventListener('click', (e) => {
  const rect = fullmapWrap.getBoundingClientRect();
  const u = (e.clientX - rect.left) / rect.width;
  const v = (e.clientY - rect.top) / rect.height;
  const { x, z } = mapUVToWorld(u, v);
  teleportToWorldXZ(x, z);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================
// Main Animation Loop
// ============================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  skyUniforms.uTime.value = elapsed;

  if (colliderMeshes.length > 0) {
    updatePhysics(dt);
    updateStamps(elapsed);
    updateMinimap();
  }
  updateCameraAndLights();
  updateWeatherEffects(dt, elapsed);
  updateSnowmen(dt, elapsed);
  renderer.render(scene, camera);
}

animate();
loadCampus();
