import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const TARGET_LAYERS = 8;
const BASE_CUP_WIDTH = 1.15;
const CUP_STACK_STEP = 1.28; // 杯身+杯蓋的實際疊放高度（不含伸出的吸管）
const MOVE_LIMIT = 2.05;

function createFallbackCup() {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.34, 1.18, 28),
    new THREE.MeshStandardMaterial({ color: 0x8b2e1b, roughness: 0.3 })
  );
  body.position.y = 0.59;
  group.add(body);

  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.4, 0.38, 28),
    new THREE.MeshStandardMaterial({ color: 0xf7f0e0, roughness: 0.65 })
  );
  sleeve.position.y = 0.62;
  group.add(sleeve);

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.52, 0.11, 28),
    new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.35 })
  );
  lid.position.y = 1.21;
  group.add(lid);

  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.58, 16),
    new THREE.MeshStandardMaterial({ color: 0xe2b44f, roughness: 0.3 })
  );
  straw.position.set(0.14, 1.48, 0);
  straw.rotation.z = -0.22;
  group.add(straw);

  return group;
}

export function initStackGame() {
  const stageEl = document.getElementById('game-stage');
  const scoreEl = document.getElementById('game-score');
  const statusEl = document.getElementById('game-status');
  const startBtn = document.getElementById('game-start-btn');
  const rewardEl = document.getElementById('game-reward');
  const copyBtn = document.getElementById('copy-code-btn');
  const copyFeedbackEl = document.getElementById('copy-feedback');

  if (!stageEl || !scoreEl || !statusEl || !startBtn || !rewardEl) {
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf6f1e7);

  const width = Math.max(stageEl.clientWidth, 280);
  const height = Math.max(stageEl.clientHeight, 340);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
  const isNarrow = width < 480;
  camera.position.set(0, 3.1, isNarrow ? 7.6 : 6.4);
  camera.lookAt(0, 1.2, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  stageEl.appendChild(renderer.domElement);

  const ambientLight = new THREE.AmbientLight(0xfffaf0, 1.0);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight.position.set(4, 9, 6);
  dirLight.castShadow = true;
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0xffe9c2, 0.55);
  rimLight.position.set(-5, 4, -4);
  scene.add(rimLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshStandardMaterial({ color: 0xefe6d5, roughness: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  scene.add(floor);

  const coaster = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.25, 0.22, 36),
    new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.5 })
  );
  coaster.position.y = 0.11;
  coaster.receiveShadow = true;
  coaster.castShadow = true;
  scene.add(coaster);

  const stackGroup = new THREE.Group();
  const debrisGroup = new THREE.Group();
  scene.add(stackGroup);
  scene.add(debrisGroup);

  let templateModel = null;
  let templateWidth = 1.04;

  const loader = new GLTFLoader();
  loader.load(
    `${import.meta.env.BASE_URL}models/tea_cup.glb`,
    (gltf) => {
      templateModel = gltf.scene;
      const box = new THREE.Box3().setFromObject(templateModel);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.x > 0) {
        templateWidth = size.x;
      }
      if (state === 'idle' && stackGroup.children.length === 0) {
        setupBase();
      }
    },
    undefined,
    () => {
      templateModel = createFallbackCup();
      if (state === 'idle' && stackGroup.children.length === 0) {
        setupBase();
      }
    }
  );

  // 維持等比例飲料杯造型，絕不橫向拉長或壓扁
  function buildCupMesh(uniformWidth) {
    const src = templateModel ? templateModel.clone(true) : createFallbackCup();
    const s = Math.max(uniformWidth / templateWidth, 0.45);
    src.scale.set(s, s, s);
    src.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    return src;
  }

  let state = 'idle'; // idle | playing | won | lost
  let stack = [];
  let debris = [];
  let activeLayer = null;
  let direction = 1;
  let speed = 1.9;
  let lastTime = performance.now();
  let targetCamY = 3.1;
  let targetLookY = 1.2;

  function getCameraDistance() {
    return stageEl.clientWidth < 480 ? 7.6 : 6.4;
  }

  function updateUI() {
    const stackedCount = Math.max(stack.length - 1, 0);
    scoreEl.textContent = `${stackedCount} / ${TARGET_LAYERS}`;
  }

  function clearGroups() {
    stackGroup.clear();
    debrisGroup.clear();
    stack = [];
    debris = [];
    activeLayer = null;
  }

  function getTopY() {
    if (stack.length === 0) return 0.22;
    const top = stack[stack.length - 1];
    return top.y + top.stepHeight;
  }

  function setupBase() {
    clearGroups();
    const baseMesh = buildCupMesh(BASE_CUP_WIDTH);
    baseMesh.position.set(0, 0.22, 0);
    stackGroup.add(baseMesh);
    stack.push({
      x: 0,
      width: BASE_CUP_WIDTH,
      y: 0.22,
      stepHeight: CUP_STACK_STEP * (BASE_CUP_WIDTH / templateWidth),
      mesh: baseMesh,
    });
    targetCamY = 3.1;
    targetLookY = 1.2;
    updateUI();
  }

  function spawnNextLayer() {
    const prev = stack[stack.length - 1];
    const y = getTopY();
    const mesh = buildCupMesh(prev.width);
    const startX = direction > 0 ? -MOVE_LIMIT : MOVE_LIMIT;
    mesh.position.set(startX, y, 0);
    stackGroup.add(mesh);
    activeLayer = {
      x: startX,
      width: prev.width,
      y,
      stepHeight: CUP_STACK_STEP * (prev.width / templateWidth),
      mesh,
    };
    speed = Math.min(1.9 + stack.length * 0.2, 3.8);
  }

  function spawnCutPiece(x, y, cutWidth, vx) {
    const piece = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(cutWidth * 0.45, 0.08), Math.max(cutWidth * 0.35, 0.06), 0.72, 16),
      new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.4 })
    );
    piece.position.set(x, y + 0.36, 0);
    debrisGroup.add(piece);
    debris.push({
      mesh: piece,
      vx,
      vy: 1.6,
      rotZ: vx > 0 ? -2.8 : 2.8,
    });
  }

  function startGame() {
    state = 'playing';
    direction = 1;
    rewardEl.hidden = true;
    if (copyFeedbackEl) copyFeedbackEl.textContent = '';
    statusEl.textContent = '點擊畫面或按空白鍵放下紅茶杯！';
    startBtn.textContent = '重新開始';
    setupBase();
    spawnNextLayer();
  }

  function dropLayer() {
    if (state !== 'playing' || !activeLayer) return;

    const prev = stack[stack.length - 1];
    const diff = activeLayer.x - prev.x;
    const absDiff = Math.abs(diff);

    if (absDiff >= prev.width * 0.85) {
      spawnCutPiece(activeLayer.x, activeLayer.y, activeLayer.width, diff >= 0 ? 2.1 : -2.1);
      stackGroup.remove(activeLayer.mesh);
      activeLayer = null;
      state = 'lost';
      statusEl.textContent = `可惜差一點！疊了 ${stack.length - 1} 層，再試一次吧。`;
      startBtn.textContent = '再玩一次';
      return;
    }

    // 切掉多出的部分，並讓上方杯子等比例微縮（保留清晰飲料杯造型）
    const overlapRatio = Math.max(0.55, (prev.width - absDiff * 0.45) / prev.width);
    const nextWidth = Math.max(prev.width * overlapRatio, 0.62);
    const nextX = prev.x + diff * 0.35;

    if (absDiff > 0.08) {
      const cutX = diff > 0
        ? nextX + nextWidth * 0.55
        : nextX - nextWidth * 0.55;
      spawnCutPiece(cutX, activeLayer.y, Math.min(absDiff, 0.45), diff > 0 ? 1.8 : -1.8);
    }

    stackGroup.remove(activeLayer.mesh);
    const placedMesh = buildCupMesh(nextWidth);
    placedMesh.position.set(nextX, activeLayer.y, 0);
    stackGroup.add(placedMesh);

    stack.push({
      x: nextX,
      width: nextWidth,
      y: activeLayer.y,
      stepHeight: CUP_STACK_STEP * (nextWidth / templateWidth),
      mesh: placedMesh,
    });
    activeLayer = null;
    updateUI();

    const heightSoFar = getTopY();
    targetCamY = Math.max(3.1, heightSoFar + 1.8);
    targetLookY = Math.max(1.2, heightSoFar - 0.8);

    if (stack.length - 1 >= TARGET_LAYERS) {
      state = 'won';
      statusEl.textContent = '太強了！成功疊滿 8 層紅茶杯！';
      rewardEl.hidden = false;
      startBtn.textContent = '再玩一次';
      return;
    }

    direction = -direction;
    spawnNextLayer();
  }

  function handleResize() {
    const w = Math.max(stageEl.clientWidth, 280);
    const h = Math.max(stageEl.clientHeight, 340);
    camera.aspect = w / h;
    camera.position.z = getCameraDistance();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  window.addEventListener('resize', handleResize);
  startBtn.addEventListener('click', startGame);

  stageEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state === 'playing') {
      dropLayer();
    } else if (state === 'idle') {
      startGame();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'playing') {
      e.preventDefault();
      dropLayer();
    }
  });

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('AMA50');
        if (copyFeedbackEl) copyFeedbackEl.textContent = '已複製折扣碼 AMA50！';
      } catch {
        if (copyFeedbackEl) copyFeedbackEl.textContent = '請手動複製：AMA50';
      }
    });
  }

  setupBase();

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (state === 'playing' && activeLayer) {
      activeLayer.x += direction * speed * dt;
      if (activeLayer.x > MOVE_LIMIT) {
        activeLayer.x = MOVE_LIMIT;
        direction = -1;
      } else if (activeLayer.x < -MOVE_LIMIT) {
        activeLayer.x = -MOVE_LIMIT;
        direction = 1;
      }
      activeLayer.mesh.position.x = activeLayer.x;
    }

    for (let i = debris.length - 1; i >= 0; i -= 1) {
      const d = debris[i];
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.rotation.z += d.rotZ * dt;
      if (d.mesh.position.y < -4) {
        debrisGroup.remove(d.mesh);
        debris.splice(i, 1);
      }
    }

    camera.position.y += (targetCamY - camera.position.y) * Math.min(dt * 4.5, 1);
    camera.position.z += (getCameraDistance() - camera.position.z) * Math.min(dt * 4.5, 1);
    camera.lookAt(0, targetLookY, 0);
    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
}
