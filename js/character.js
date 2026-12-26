import * as THREE from 'three';

export const SKIN_CATALOG = [
  { id: 'old', name: '旧校服', file: './assets/nailong_old.glb' },
  { id: 'new', name: '新校服', file: './assets/nailong_new.glb' },
];

// Rigged 3D Nailong_Round character with instant skin switching ("旧校服" / "新校服")
// + retargeted open-source Mixamo mocap Idle/Walk/Run + Jump/Fly with phase-synced crossfading!
export function createNailongController(gltfLoader) {
  const root = new THREE.Group();
  const modelMount = new THREE.Group();
  // In Blender, Nailong faces -Y => glTF +Z. Rotate PI around Y so Nailong faces -Z (forward)!
  modelMount.rotation.y = Math.PI;
  root.add(modelMount);

  // Glowing Flight Ring under sneakers (visible only while flying)
  const flyRing = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.50, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  flyRing.rotation.x = -Math.PI / 2;
  flyRing.position.y = 0.05;
  flyRing.visible = false;
  root.add(flyRing);

  // Soft contact shadow circle directly under sneakers
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(15, 25, 20, 0.42)');
  grad.addColorStop(1, 'rgba(15, 25, 20, 0.0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 1.08),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const loadedSkins = new Map(); // id -> { scene, mixer, actions, activeName }
  let activeSkinId = 'old';
  let currentAnim = 'Idle';
  let landSquash = 0;
  let elapsed = 0;
  let assetVersion = '1';
  let smoothTimeScale = 1.0;
  let prevYaw = null;
  let smoothBank = 0;

  async function loadSkin(skinId) {
    if (loadedSkins.has(skinId)) return loadedSkins.get(skinId);
    const meta = SKIN_CATALOG.find((s) => s.id === skinId) || SKIN_CATALOG[0];
    const url = `${meta.file}?v=${encodeURIComponent(assetVersion)}`;

    const gltf = await new Promise((resolve, reject) => {
      gltfLoader.load(url, resolve, undefined, reject);
    });

    const skinRoot = gltf.scene;
    skinRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
    });

    const mixer = new THREE.AnimationMixer(skinRoot);
    const actions = {};
    for (const clip of gltf.animations || []) {
      const cleanName = clip.name.split('.')[0];
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat);
      actions[cleanName] = act;
    }

    const entry = { id: skinId, scene: skinRoot, mixer, actions, activeName: null };
    skinRoot.visible = false;
    modelMount.add(skinRoot);
    loadedSkins.set(skinId, entry);
    return entry;
  }

  function playClip(entry, clipName) {
    if (!entry || entry.activeName === clipName) return;
    const next = entry.actions[clipName] || entry.actions['Idle'] || Object.values(entry.actions)[0];
    if (!next) return;
    const prev = entry.activeName ? entry.actions[entry.activeName] : null;

    // Fade durations tuned for crisp responsive yet silky-smooth transitions
    const isLocomotionPair =
      (entry.activeName === 'Walk' && clipName === 'Run') ||
      (entry.activeName === 'Run' && clipName === 'Walk');
    const fadeDur = !prev ? 0.01 : isLocomotionPair ? 0.22 : clipName === 'Idle' ? 0.24 : 0.16;

    // Keep Walk/Run continuous if switching away and back briefly; only reset Jump/Idle
    if (isLocomotionPair && prev) {
      const prevDur = prev.getClip().duration || 1;
      const nextDur = next.getClip().duration || 1;
      const normPhase = (prev.time % prevDur) / prevDur;
      next.enabled = true;
      next.stopFading();
      next.setEffectiveWeight(1);
      next.time = normPhase * nextDur;
      next.play();
      prev.crossFadeTo(next, fadeDur, false);
    } else if (prev && prev !== next) {
      next.enabled = true;
      next.stopFading();
      if (clipName === 'Jump' || clipName === 'Fly') next.reset();
      next.setEffectiveWeight(1);
      next.play();
      prev.crossFadeTo(next, fadeDur, false);
    } else {
      next.enabled = true;
      next.reset().setEffectiveWeight(1).play();
    }

    entry.activeName = clipName;
  }

  async function init(versionTag = '1', initialSkin = 'old') {
    assetVersion = versionTag;
    activeSkinId = initialSkin === 'new' ? 'new' : 'old';
    await setSkin(activeSkinId);
    // Preload the alternate skin silently in the background so switching is 0ms instant!
    const other = activeSkinId === 'old' ? 'new' : 'old';
    loadSkin(other).catch(() => {});
  }

  async function setSkin(skinId) {
    const validId = skinId === 'new' ? 'new' : 'old';
    const prevEntry = loadedSkins.get(activeSkinId);
    const prevPhase =
      prevEntry && prevEntry.activeName && prevEntry.actions[prevEntry.activeName]
        ? prevEntry.actions[prevEntry.activeName].time
        : 0;

    const entry = await loadSkin(validId);
    for (const [id, item] of loadedSkins.entries()) {
      item.scene.visible = id === validId;
    }
    activeSkinId = validId;
    entry.activeName = null;
    playClip(entry, currentAnim);
    if (entry.actions[entry.activeName]) {
      entry.actions[entry.activeName].time = prevPhase;
    }
    return validId;
  }

  function getSkinId() {
    return activeSkinId;
  }

  function triggerLand() {
    landSquash = 1.0;
  }

  function update(dt, { speed = 0, isGrounded = true, isFlying = false, isSprinting = false }) {
    elapsed += dt;
    landSquash = Math.max(0, landSquash - dt * 5.2);

    flyRing.visible = isFlying;
    contactShadow.visible = isGrounded && !isFlying;

    // Pick target animation clip with subtle hysteresis so Idle <-> Walk doesn't flicker
    let targetClip = 'Idle';
    if (isFlying) {
      targetClip = 'Fly';
      flyRing.scale.setScalar(0.95 + Math.sin(elapsed * 7.5) * 0.12);
      flyRing.rotation.z += dt * 2.4;
      modelMount.position.y = Math.sin(elapsed * 3.8) * 0.05;
    } else if (!isGrounded) {
      targetClip = 'Jump';
      modelMount.position.y = 0;
    } else if (speed > (currentAnim === 'Idle' ? 0.45 : 0.25)) {
      targetClip = isSprinting && speed > 7.2 ? 'Run' : 'Walk';
      modelMount.position.y = 0;
    } else {
      targetClip = 'Idle';
      modelMount.position.y = 0;
    }
    currentAnim = targetClip;

    // Subtle organic banking lean when turning while walking/running/flying
    const curYaw = root.rotation.y;
    let targetBank = 0;
    if (prevYaw !== null && dt > 0.0005 && speed > 1.0) {
      let dyaw = ((curYaw - prevYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (dyaw < -Math.PI) dyaw += Math.PI * 2;
      targetBank = THREE.MathUtils.clamp((dyaw / dt) * 0.018, -0.09, 0.09);
    }
    prevYaw = curYaw;
    smoothBank = THREE.MathUtils.lerp(smoothBank, targetBank, Math.min(1, dt * 10));
    modelMount.rotation.z = smoothBank;

    const entry = loadedSkins.get(activeSkinId);
    if (entry) {
      playClip(entry, targetClip);
      const act = entry.actions[entry.activeName];
      if (act) {
        let desiredScale = 1.0;
        if (targetClip === 'Walk') {
          desiredScale = THREE.MathUtils.clamp(speed / 4.4, 0.72, 1.48);
        } else if (targetClip === 'Run') {
          desiredScale = THREE.MathUtils.clamp(speed / 9.0, 0.92, 1.42);
        }
        smoothTimeScale = THREE.MathUtils.lerp(smoothTimeScale, desiredScale, Math.min(1, dt * 10));
        act.timeScale = smoothTimeScale;
      }
      entry.mixer.update(dt);
    }

    if (landSquash > 0.001) {
      const sq = landSquash * 0.10;
      modelMount.scale.set(1 + sq, 1 - sq * 1.05, 1 + sq);
    } else {
      modelMount.scale.set(1, 1, 1);
    }
  }

  return { root, init, setSkin, getSkinId, update, triggerLand };
}
