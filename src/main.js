import * as THREE from 'three';
import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';
import { supabase, savePlayerProfile, loadSavedProfile } from './supabase.js';

// --- 1. SCENE, RENDERER & QUEST 3S OPTIMIZATION ---
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x13112b, 0.011);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 300);
const playerRig = new THREE.Group();
playerRig.position.set(0, 0, 14);
playerRig.add(camera);
scene.add(playerRig);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setFoveation(1.0);
document.body.appendChild(renderer.domElement);

const vrButton = VRButton.createButton(renderer);
document.getElementById('vr-btn-container').appendChild(vrButton);

// --- 2. PROCEDURAL SPATIAL AUDIO ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSpellSound(type = 'fire') {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  const now = audioCtx.currentTime;
  if (type === 'fire') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.45);
  } else if (type === 'frost') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.5);
  } else {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.35);
  }
  gain.gain.setValueAtTime(0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  osc.start(now);
  osc.stop(now + 0.5);
}

// --- 3. TWILIGHT LIGHTING & DAY/NIGHT CYCLE ---
const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e1b4b, 0.95);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfde68a, 1.8);
sunLight.position.set(35, 55, 25);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 130;
const d = 38;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);

// --- 4. REALISTIC TERRAIN, WATER, TREES, RUINS & FLOATING SKY ISLANDS ---
const groundGeo = new THREE.PlaneGeometry(240, 240, 64, 64);
const posAttr = groundGeo.attributes.position;
for (let i = 0; i < posAttr.count; i++) {
  const x = posAttr.getX(i);
  const y = posAttr.getY(i);
  const dist = Math.hypot(x, y);
  const h = dist > 18 ? (Math.sin(x * 0.08) * Math.cos(y * 0.08) * 2.4) : 0;
  posAttr.setZ(i, h);
}
groundGeo.computeVertexNormals();
const groundMat = new THREE.MeshStandardMaterial({ color: 0x1a2e22, roughness: 0.9, metalness: 0.05 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Reflective Rune Lake
const waterGeo = new THREE.CircleGeometry(15, 48);
const waterMat = new THREE.MeshStandardMaterial({
  color: 0x0284c7, roughness: 0.12, metalness: 0.85, transparent: true, opacity: 0.85
});
const water = new THREE.Mesh(waterGeo, waterMat);
water.rotation.x = -Math.PI / 2;
water.position.set(-22, 0.08, -14);
scene.add(water);

// Ancient Stone Ruins & Glowing Runes
const ruinsGroup = new THREE.Group();
scene.add(ruinsGroup);

const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
const runeGlowMat = new THREE.MeshStandardMaterial({
  color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 2.2
});

function createRunePillar(x, z, height = 5.5, broken = false) {
  const pillar = new THREE.Group();
  pillar.position.set(x, 0, z);

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.6), stoneMat);
  base.position.y = 0.4;
  base.castShadow = true;
  base.receiveShadow = true;
  pillar.add(base);

  const actualH = broken ? height * 0.6 : height;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, actualH, 8), stoneMat);
  shaft.position.y = 0.8 + actualH / 2;
  shaft.castShadow = true;
  pillar.add(shaft);

  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 24), runeGlowMat);
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 2.4;
  pillar.add(runeRing);

  if (!broken) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 1.5), stoneMat);
    cap.position.y = 0.8 + actualH + 0.3;
    pillar.add(cap);
  }
  ruinsGroup.add(pillar);
}

for (let i = 0; i < 10; i++) {
  const angle = (i / 10) * Math.PI * 2;
  createRunePillar(Math.cos(angle) * 11, Math.sin(angle) * 11, 5.5, i % 3 === 0);
}

// Floating Sky Islands & Waterfalls (Matching Official VR Magi Artwork)
const floatingIslands = [];
const waterfallMat = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.8, transparent: true, opacity: 0.72
});

function createFloatingIsland(x, y, z, radius, hasSpire = false) {
  const island = new THREE.Group();
  island.position.set(x, y, z);

  // Inverted rocky cone underside
  const rock = new THREE.Mesh(
    new THREE.ConeGeometry(radius, radius * 1.9, 7),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
  );
  rock.rotation.x = Math.PI;
  rock.position.y = -radius * 0.95;
  island.add(rock);

  // Mossy grassy top plateau
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.98, radius, 0.8, 7),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 })
  );
  island.add(top);

  // Cascading Waterfall stream
  const fall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.12, radius * 0.18, radius * 4.5, 8),
    waterfallMat
  );
  fall.position.set(radius * 0.75, -radius * 2.2, 0);
  island.add(fall);

  // Optional Citadel Spire (like right side of logo)
  if (hasSpire) {
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.35, radius * 2.2, 6),
      stoneMat
    );
    spire.position.y = radius * 1.1;
    island.add(spire);
  }

  island.userData = { baseY: y, phase: Math.random() * Math.PI * 2 };
  scene.add(island);
  floatingIslands.push(island);
}

createFloatingIsland(-36, 22, -45, 6.5, false);
createFloatingIsland(42, 28, -55, 9.0, true);
createFloatingIsland(34, 15, -42, 4.5, false);
createFloatingIsland(-48, 17, 18, 5.5, false);

// Central Altar & 3D Floating Official VR Magi Logo Emblem
const altar = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 1.1, 12), stoneMat);
altar.position.y = 0.55;
altar.receiveShadow = true;
scene.add(altar);

const logoGroup = new THREE.Group();
logoGroup.position.set(0, 2.8, 0);
scene.add(logoGroup);

const texLoader = new THREE.TextureLoader();
texLoader.load('/logo.png', (texture) => {
  texture.colorSpace = THREE.SRGBColorSpace;
  const logoPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })
  );
  logoGroup.add(logoPlane);
});

const outerRuneRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.35, 0.035, 10, 48),
  new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0xa855f7, emissiveIntensity: 2.0 })
);
logoGroup.add(outerRuneRing);

// Instanced Pine Trees
const treeCount = 70;
const trunks = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.25, 0.4, 3, 6),
  new THREE.MeshStandardMaterial({ color: 0x3f2e21 }),
  treeCount
);
const leaves = new THREE.InstancedMesh(
  new THREE.ConeGeometry(1.8, 5, 7),
  new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.8 }),
  treeCount
);
const dummy = new THREE.Object3D();

for (let i = 0; i < treeCount; i++) {
  const angle = Math.random() * Math.PI * 2;
  const dist = 20 + Math.random() * 65;
  const tx = Math.cos(angle) * dist;
  const tz = Math.sin(angle) * dist;
  const scale = 0.8 + Math.random() * 0.9;

  dummy.position.set(tx, 1.5 * scale, tz);
  dummy.scale.set(scale, scale, scale);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);

  dummy.position.set(tx, 4.5 * scale, tz);
  dummy.updateMatrix();
  leaves.setMatrixAt(i, dummy.matrix);
}
scene.add(trunks, leaves);

// --- 5. WEATHER & MAGICAL PARTICLE SYSTEM ---
let weatherMode = 'clear';
const particleCount = 600;
const pGeo = new THREE.BufferGeometry();
const pPositions = new Float32Array(particleCount * 3);
for (let i = 0; i < particleCount * 3; i += 3) {
  pPositions[i] = (Math.random() - 0.5) * 60;
  pPositions[i + 1] = Math.random() * 25;
  pPositions[i + 2] = (Math.random() - 0.5) * 60;
}
pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
const pMat = new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.14, transparent: true, opacity: 0.85 });
const weatherParticles = new THREE.Points(pGeo, pMat);
scene.add(weatherParticles);

// --- 6. ENEMY RUNE GOLEMS ---
const golems = [];
function spawnGolem(x, z) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.1, 0),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
  );
  body.position.y = 1.6;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.5 })
  );
  core.position.set(0, 1.6, 0.85);
  g.add(body, core);
  g.position.set(x, 0, z);
  g.userData = { hp: 3, origin: new THREE.Vector3(x, 0, z) };
  scene.add(g);
  golems.push(g);
}
spawnGolem(0, -18);
spawnGolem(15, -12);