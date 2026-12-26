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
// Procedural Sky Dome with Drifting Clouds & 3 Time Modes
// ============================================================
const TIME_MODES = [
  {
    id: 'day',
    label: '日景',
    icon: '☀️',
    topColor: new THREE.Color(0x3b8eea),
    midColor: new THREE.Color(0x88c5f7),
    horizonColor: new THREE.Color(0xdaf0ff),
    fogColor: new THREE.Color(0xcce4f8),
    sunColor: new THREE.Color(0xfff5e2),
    sunIntensity: 2.65,
    sunDir: new THREE.Vector3(-0.65, 0.62, 0.44).normalize(),
    hemiSky: new THREE.Color(0xc8e6ff),
    hemiGround: new THREE.Color(0x9ea792),
    hemiIntensity: 1.32,
    exposure: 1.06,
    cloudAlpha: 0.72,
    starAlpha: 0.0,
    playerLight: 0.0,
  },
  {
    id: 'sunset',
    label: '黄昏',
    icon: '🌅',
    topColor: new THREE.Color(0x2c4278),
    midColor: new THREE.Color(0xc8746e),
    horizonColor: new THREE.Color(0xffbd7a),
    fogColor: new THREE.Color(0xf0b88d),
    sunColor: new THREE.Color(0xffb366),
    sunIntensity: 2.9,
    sunDir: new THREE.Vector3(-0.74, 0.36, 0.56).normalize(),
    hemiSky: new THREE.Color(0xffc99e),
    hemiGround: new THREE.Color(0x5d4c49),
    hemiIntensity: 0.95,
    exposure: 1.04,
    cloudAlpha: 0.65,
    starAlpha: 0.08,
    playerLight: 0.6,
  },
  {
    id: 'night',
    label: '夜景',
    icon: '🌙',
    topColor: new THREE.Color(0x071024),
    midColor: new THREE.Color(0x122244),
    horizonColor: new THREE.Color(0x1f355c),
    fogColor: new THREE.Color(0x172848),
    sunColor: new THREE.Color(0x9bc0ff),
    sunIntensity: 0.85,
    sunDir: new THREE.Vector3(0.45, 0.68, -0.58).normalize(),
    hemiSky: new THREE.Color(0x3a588c),
    hemiGround: new THREE.Color(0x1d232b),
    hemiIntensity: 0.72,
    exposure: 1.18,
    cloudAlpha: 0.14,
    starAlpha: 0.9,
    playerLight: 2.4,
  },
];
let currentTimeIdx = 0;

const skyUniforms = {
  uTopColor: { value: TIME_MODES[0].topColor.clone() },
  uMidColor: { value: TIME_MODES[0].midColor.clone() },
  uHorizonColor: { value: TIME_MODES[0].horizonColor.clone() },
  uSunDir: { value: TIME_MODES[0].sunDir.clone() },
  uTime: { value: 0 },
  uCloudAlpha: { value: TIME_MODES[0].cloudAlpha },
  uStarAlpha: { value: TIME_MODES[0].starAlpha },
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
    uniform float uStarAlpha;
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
      col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 16.0) * 0.25 * (1.0 - uStarAlpha * 0.7);
      col += vec3(1.0, 0.97, 0.88) * smoothstep(0.9985, 0.9996, sunDot) * 1.1;

      if (dir.y > 0.03 && uCloudAlpha > 0.01) {
        vec2 uv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
        float c = fbm(uv);
        float cloud = smoothstep(0.50, 0.76, c) * smoothstep(0.03, 0.22, dir.y);
        vec3 cloudCol = mix(vec3(1.0), uHorizonColor * 1.12, 0.35);
        col = mix(col, cloudCol, cloud * uCloudAlpha);
      }

      if (uStarAlpha > 0.01 && dir.y > 0.05) {
        vec2 suv = floor(dir.xz / (dir.y + 0.35) * 140.0);
        float s = hash(suv);
        float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + s * 60.0);
        float star = step(0.994, s) * smoothstep(0.05, 0.35, dir.y) * twinkle;
        col += vec3(0.92, 0.96, 1.0) * star * uStarAlpha;
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMat);
scene.add(skyMesh);

// Lights
const hemiLight = new THREE.HemisphereLight(0xbce0ff, 0x8a937d, 1.15);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff5e2, 2.65);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 360;
const SHADOW_RANGE = 68;
sunLight.shadow.camera.left = -SHADOW_RANGE;
sunLight.shadow.camera.right = SHADOW_RANGE;
sunLight.shadow.camera.top = SHADOW_RANGE;
sunLight.shadow.camera.bottom = -SHADOW_RANGE;
sunLight.shadow.bias = -0.0008;
sunLight.shadow.normalBias = 0.05;
scene.add(sunLight);
scene.add(sunLight.target);

const playerLamp = new THREE.PointLight(0xffdca0, 0.0, 22, 1.6);
scene.add(playerLamp);

const emissiveMaterials = [];

function applyTimeMode(idx, announce = true) {
  currentTimeIdx = idx % TIME_MODES.length;
  const m = TIME_MODES[currentTimeIdx];
  skyUniforms.uTopColor.value.copy(m.topColor);
  skyUniforms.uMidColor.value.copy(m.midColor);
  skyUniforms.uHorizonColor.value.copy(m.horizonColor);
  skyUniforms.uSunDir.value.copy(m.sunDir);
  skyUniforms.uCloudAlpha.value = m.cloudAlpha;
  skyUniforms.uStarAlpha.value = m.starAlpha;

  scene.background.copy(m.fogColor);
  scene.fog.color.copy(m.fogColor);
  sunLight.color.copy(m.sunColor);
  sunLight.intensity = m.sunIntensity;
  hemiLight.color.copy(m.hemiSky);
  hemiLight.groundColor.copy(m.hemiGround);
  hemiLight.intensity = m.hemiIntensity;
  renderer.toneMappingExposure = m.exposure;
  playerLamp.intensity = m.playerLight;

  const emBoost = m.id === 'night' ? 2.4 : m.id === 'sunset' ? 1.35 : 0.7;
  for (const item of emissiveMaterials) {
    item.mat.emissiveIntensity = item.base * emBoost;
  }

  timeIconEl.textContent = m.icon;
  timeLabelEl.textContent = m.label;
  if (announce) showToast(`${m.icon} 已切换为「${m.label}」光照模式`);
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

function optimizeLoadedScene(root, buildCollider = true) {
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
      if (!m) return;
      if (m.transparent || m.opacity < 0.99) {
        m.depthWrite = false;
      }
      const mname = m.name || '';
      if (/叶|藤|爬山虎|草|篱|竹|树|绿|帘|花|玻璃|窗|Foliage|Leaf|Grass|Palm|Vine|Hedge|Flower/i.test(mname)) {
        m.side = THREE.DoubleSide;
      }
      if (m.emissive && m.emissiveIntensity > 0.05) {
        const lum = m.emissive.r + m.emissive.g + m.emissive.b;
        if (lum > 0.05) {
          emissiveMaterials.push({ mat: m, base: m.emissiveIntensity });
        }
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
    { url: `./assets/campus_gardens.glb?v=${encodeURIComponent(vTag)}`, label: '爬山虎中庭与花草园林', loaded: 0, total: 29 * 1048576 },
    { url: `./assets/campus_interiors.glb?v=${encodeURIComponent(vTag)}`, label: '完整教室与室内场馆', loaded: 0, total: 24 * 1048576 },
  ];
  detailStreamPillEl.classList.remove('hidden');
  const updateCombinedStatus = () => {
    const sumLoaded = packs.reduce((a, p) => a + p.loaded, 0);
    const sumTotal = packs.reduce((a, p) => a + p.total, 0);
    const pct = Math.min(99, Math.round((sumLoaded / Math.max(1, sumTotal)) * 100));
    detailStreamTextEl.textContent = `后台加载满墙爬山虎、花草与教室… ${pct}%`;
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
        optimizeLoadedScene(detGltf.scene, true);
        applyTimeMode(currentTimeIdx, false);
        okCount++;
      } catch (err) {
        console.warn(`Background stream failed for ${p.label}:`, err);
      }
    })
  );

  if (okCount === packs.length) {
    detailStreamPillEl.classList.add('hidden');
    showToast('🌿 全校满墙爬山虎、花草树木与完整教室已全部加载完毕！', 3400);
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

    setProgress(12, '正在加载奶龙校服与主校园核心场景…');
    const skinPromise = character.init(vTag, savedSkin);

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
    optimizeLoadedScene(gltf.scene, true);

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
    applyTimeMode(0, false);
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
        showToast(`✨ 已自动更新至 v${currentManifest.version}：原版完整建模 + 分段极速加载`, 4000);
      } else {
        showToast('🎒 欢迎来到潮阳林百欣中学！按 WASD 漫游，按 C 换校服，双击空格飞行', 3400);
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
    if (code === 'KeyT') applyTimeMode(currentTimeIdx + 1, true);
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

  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -260, 260);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -240, 230);
  if (player.pos.y < -12) {
    const safeY = sampleGroundHeight(player.pos.x, player.pos.z, 60);
    player.pos.y = safeY + 0.5;
    player.vel.set(0, 0, 0);
  }

  player.isGrounded = anyGrounded;
  if (!wasGrounded && player.isGrounded) {
    character.triggerLand();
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
  character.update(dt, {
    speed: horizSpeed,
    isGrounded: player.isGrounded,
    isFlying: false,
    isSprinting,
  });

  stateTextEl.textContent = !player.isGrounded ? '腾空' : isSprinting && horizSpeed > 2 ? '奔跑' : '步行';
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
  const sunDir = TIME_MODES[currentTimeIdx].sunDir;
  sunLight.target.position.set(sx, sy, sz);
  sunLight.position.set(sx + sunDir.x * 130, sy + sunDir.y * 130, sz + sunDir.z * 130);
  sunLight.target.updateMatrixWorld();

  playerLamp.position.set(player.pos.x, player.pos.y + 2.6, player.pos.z);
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
  teleportDropdown.classList.toggle('hidden');
});

skinBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  teleportDropdown.classList.add('hidden');
  skinDropdown.classList.toggle('hidden');
});
document.querySelectorAll('.skin-option').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    switchSkin(btn.dataset.skin, true);
  });
});

document.addEventListener('click', () => closeDropdowns());

btnCheckUpdate.addEventListener('click', async () => {
  btnCheckUpdate.textContent = '检查中…';
  const latest = await fetchLatestManifest();
  btnCheckUpdate.textContent = '🔄 检查更新';
  if (latest.version !== currentManifest.version || latest.assetVersion !== currentManifest.assetVersion) {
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
document.getElementById('btn-time').addEventListener('click', () => applyTimeMode(currentTimeIdx + 1, true));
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
  renderer.render(scene, camera);
}

animate();
loadCampus();
