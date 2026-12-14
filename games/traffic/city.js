// Miniature voxel town under a tilt-shift lens. Draws from the rules state; never changes it.
// Cars are a cosmetic micro-simulation that obeys the same cycle, splits and offsets as the rules,
// so a retiming is visible on the street within a second. Queue heat ribbons show the rules' own numbers.
import * as THREE from './assets/three/three.module.js';
import { Cast } from './life/cast.js';
import { Dialogue, lifeWitness, makeBubble } from './life/stage.js';
import { threeStage } from './life/three.js';
import { makeTiltShift } from './post.js';

const GW = window.GreenWave;
const JX = [-30, 0, 32];
const MAIN_HALF = 3.4;
const CROSS_HALF = 1.8;
const WALK_MAIN = 4.9;
const WALK_CROSS = 3.3;
const STOP = 0.6;
const ALPHA = 0.4;        // toy cars per real vehicle
const TAU = 6;            // simulated seconds per real second on the street
const VMAX = 11;
const CAR_LEN = 1.5;
const MIN_GAP = 0.55;
const HEADWAY = 0.62;
const X_MIN = -58, X_MAX = 60, Z_MAX = 34;

export const PALETTE = {
  sky: 0xf4dcbc, haze: 0xf1d6b4, grass: 0x8fbf6a, grassDark: 0x79a85a, road: 0x6f6a72, roadDark: 0x625d66,
  walk: 0xe9dcc3, curb: 0xd8c7a7, line: 0xf6ecd2, zebra: 0xf3ead6,
  brick: 0xc8664a, brickDark: 0xa9533d, cream: 0xf3e3c3, peach: 0xf0b48a, teal: 0x2f8f8a, mustard: 0xe9b53b,
  roofRed: 0xd2573e, roofTeal: 0x3d8f88, roofSlate: 0x5d6f86, wood: 0xa8754a, leaf: 0x5aa35a, leafLight: 0x7cc06a,
  trunk: 0x8a5a3a, glass: 0x3e5c72, pole: 0x4a4e58, signalBox: 0x343a44,
  red: 0xff4a36, amber: 0xffb02e, green: 0x3fe07a,
};
const CAR_COLORS = [0xe0573f, 0xf3e3c3, 0x2f8f8a, 0xe9b53b, 0x6aa7c9, 0xf08a6c, 0x8cc9a3, 0x3b4f7a, 0xd94f6a, 0xf6f0e2];

// ---------- deterministic decoration RNG (not the game seed) ----------
let viewRand = decoRng(1);
const R = () => viewRand();
function decoRng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------- voxel batches ----------
class Voxels {
  constructor(capacity, { shadows = true, emissive = false } = {}) {
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.mat = emissive ? new THREE.MeshBasicMaterial({ toneMapped: false }) : new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, capacity);
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
  }
  add(x, y, z, sx, sy, sz, color) {
    const i = this.mesh.count++;
    this.m.makeScale(sx, sy, sz).setPosition(x, y + sy / 2, z);
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.setColorAt(i, this.c.set(color));
    return i;
  }
  done() { this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

// ---------- voxel people ----------
function voxelPerson({ shirt, pants, skin = 0xf2c9a0, hair = 0x3a2a22, hat = null, vest = null, scale = 1 }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const box = (parent, w, h, d, c, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c));
    m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  };
  const legL = new THREE.Group(); legL.position.set(-0.17, 0.72, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.17, 0.72, 0); body.add(legR);
  box(legL, 0.28, 0.72, 0.3, pants, 0, -0.36, 0); box(legR, 0.28, 0.72, 0.3, pants, 0, -0.36, 0);
  box(legL, 0.3, 0.14, 0.38, 0x4a3a32, 0, -0.68, 0.04); box(legR, 0.3, 0.14, 0.38, 0x4a3a32, 0, -0.68, 0.04);
  const torso = box(body, 0.7, 0.72, 0.42, shirt, 0, 1.08, 0);
  if (vest) box(body, 0.74, 0.5, 0.46, vest, 0, 1.12, 0);
  void torso;
  const armL = new THREE.Group(); armL.position.set(-0.47, 1.38, 0); body.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.47, 1.38, 0); body.add(armR);
  box(armL, 0.22, 0.64, 0.26, vest || shirt, 0, -0.3, 0); box(armR, 0.22, 0.64, 0.26, vest || shirt, 0, -0.3, 0);
  box(armL, 0.2, 0.16, 0.22, skin, 0, -0.66, 0); box(armR, 0.2, 0.16, 0.22, skin, 0, -0.66, 0);
  const head = new THREE.Group(); head.position.set(0, 1.46, 0); body.add(head);
  box(head, 0.62, 0.58, 0.56, skin, 0, 0.3, 0);
  box(head, 0.66, 0.2, 0.6, hair, 0, 0.62, -0.02);
  box(head, 0.66, 0.36, 0.14, hair, 0, 0.44, -0.24);
  if (hat) { box(head, 0.7, 0.18, 0.66, hat, 0, 0.74, 0); box(head, 0.7, 0.06, 0.3, hat, 0, 0.66, 0.4); }
  const eyeMat = lam(0x2b2420);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.04), eyeMat); eyeL.position.set(-0.14, 0.36, 0.29); head.add(eyeL);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.14; head.add(eyeR);
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), eyeMat); browL.position.set(-0.14, 0.47, 0.29); head.add(browL);
  const browR = browL.clone(); browR.position.x = 0.14; head.add(browR);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), lam(0x8a3b32)); mouth.position.set(0, 0.17, 0.29); head.add(mouth);
  const cheekMat = lam(0xf0a48a);
  const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.03), cheekMat); cheekL.position.set(-0.22, 0.24, 0.29); head.add(cheekL);
  const cheekR = cheekL.clone(); cheekR.position.x = 0.22; head.add(cheekR);
  root.scale.setScalar(scale);
  const parts = { body, legL, legR, armL, armR, head, mouth, browL, browR };
  return { root, parts, height: 2.25 * scale };
}

function posePerson(p, state, age, t, reduced) {
  const { body, legL, legR, armL, armR, head, mouth, browL, browR } = p.parts;
  const k = reduced ? 0 : 1;
  const breathe = Math.sin(t * 2.2) * 0.02 * k;
  body.position.y = breathe; body.rotation.set(0, 0, 0);
  legL.rotation.x = legR.rotation.x = 0;
  armL.rotation.set(0, 0, 0.08); armR.rotation.set(0, 0, -0.08);
  head.rotation.set(Math.sin(t * 0.9) * 0.04 * k, Math.sin(t * 0.6) * 0.12 * k, 0);
  mouth.scale.set(1, 1, 1); mouth.position.y = 0.17;
  browL.rotation.z = 0; browR.rotation.z = 0; browL.position.y = browR.position.y = 0.47;
  const a = age / 1000;
  if (state === 'walk') {
    const s = Math.sin(t * 9) * 0.6 * k;
    legL.rotation.x = s; legR.rotation.x = -s; armL.rotation.x = -s * 0.8; armR.rotation.x = s * 0.8;
    body.position.y = Math.abs(Math.sin(t * 9)) * 0.05 * k;
  } else if (state === 'work') {
    armR.rotation.x = -1.2 + Math.sin(t * 14) * 0.35 * k; armL.rotation.x = -0.9 + Math.cos(t * 14) * 0.3 * k;
    head.rotation.x = 0.25; mouth.scale.set(0.7, 1, 1);
    browL.rotation.z = -0.25; browR.rotation.z = 0.25;
  } else if (state === 'react') {
    body.position.y = Math.max(0, Math.sin(Math.min(1, a / 0.35) * Math.PI)) * 0.35 * k;
    armL.rotation.z = 2.3; armR.rotation.z = -2.3; armL.rotation.x = armR.rotation.x = Math.sin(t * 20) * 0.3 * k;
    mouth.scale.set(1.1, 3.2, 1); mouth.position.y = 0.14;
    browL.position.y = browR.position.y = 0.52; browL.rotation.z = 0.35; browR.rotation.z = -0.35;
  } else if (state === 'celebrate') {
    body.position.y = Math.abs(Math.sin(t * 8)) * 0.4 * k;
    armL.rotation.z = 2.7; armR.rotation.z = -2.7;
    mouth.scale.set(1.5, 2.6, 1); mouth.position.y = 0.15;
    browL.position.y = browR.position.y = 0.53;
  } else if (state === 'fail') {
    body.rotation.x = 0.25; head.rotation.x = 0.5; armL.rotation.z = 0.25; armR.rotation.z = -0.25;
    mouth.scale.set(1.2, 1, 1); browL.rotation.z = 0.4; browR.rotation.z = -0.4;
  }
}

// ---------- portrait for the dialogue bubble ----------
const FACE = {
  mira: { skin: '#f2c9a0', hair: '#3a2a22', hat: '#f2b630', shirt: '#f08a3c' },
  vendor: { skin: '#e8b48c', hair: '#5a3a28', hat: '#d2573e', shirt: '#f3e3c3' },
  taxi: { skin: '#c98e68', hair: '#2b2420', hat: '#e9b53b', shirt: '#3b4f7a' },
  guard: { skin: '#f0c8a8', hair: '#9a9a9a', hat: null, shirt: '#f2b630' },
  porter: { skin: '#b97a56', hair: '#2b2420', hat: '#2f8f8a', shirt: '#2f8f8a' },
};
function portrait(canvas, speaker) {
  const f = FACE[speaker] || FACE.mira;
  // Drawn on a 48-unit grid; the backing store follows the screen's pixel ratio so the face stays crisp.
  const k = Math.max(1, Math.ceil(devicePixelRatio || 1));
  if (canvas.width !== 48 * k) { canvas.width = 48 * k; canvas.height = 48 * k; }
  const c = canvas.getContext('2d');
  c.setTransform(k, 0, 0, k, 0, 0);
  const w = 48, h = 48;
  c.fillStyle = '#f7ead2'; c.fillRect(0, 0, w, h);
  c.fillStyle = f.shirt; c.fillRect(8, 38, 32, 10);
  c.fillStyle = f.skin; c.fillRect(10, 10, 28, 28);
  c.fillStyle = f.hair; c.fillRect(9, 7, 30, 7); c.fillRect(9, 7, 4, 16); c.fillRect(35, 7, 4, 12);
  if (f.hat) { c.fillStyle = f.hat; c.fillRect(8, 3, 32, 7); c.fillRect(24, 8, 18, 3); }
  c.fillStyle = '#2b2420'; c.fillRect(16, 20, 4, 6); c.fillRect(28, 20, 4, 6);
  c.fillStyle = '#8a3b32'; c.fillRect(20, 31, 8, 3);
  c.fillStyle = '#f0a48a'; c.fillRect(12, 28, 4, 3); c.fillRect(32, 28, 4, 3);
}

// ---------- lanes ----------
// u is the coordinate along travel. EB: u = x; WB: u = -x; NB: u = -z; SB: u = z.
function makeLanes() {
  const lanes = [];
  const mainLane = (dir, z, li) => ({ kind: 'main', dir, approach: dir === 1 ? 0 : 1, li, lanes: 2,
    pos: (u) => [dir * u, z], heading: dir === 1 ? 0 : Math.PI, start: dir === 1 ? X_MIN : -X_MAX, end: dir === 1 ? X_MAX : -X_MIN,
    stops: JX.map((x, k) => ({ k, u: dir === 1 ? x - CROSS_HALF - STOP : -(x + CROSS_HALF + STOP) })).sort((a, b) => a.u - b.u),
    cars: [], spawnAcc: R() });
  lanes.push(mainLane(1, 0.85, 0), mainLane(1, 2.55, 1), mainLane(-1, -0.85, 0), mainLane(-1, -2.55, 1));
  JX.forEach((x, k) => {
    lanes.push({ kind: 'cross', k, dir: -1, approach: 2, li: 0, lanes: 1, pos: (u) => [x + 0.9, -u], heading: Math.PI / 2,
      start: -Z_MAX, end: Z_MAX, stops: [{ k, u: -(MAIN_HALF + STOP) }], cars: [], spawnAcc: R() });
    lanes.push({ kind: 'cross', k, dir: 1, approach: 3, li: 0, lanes: 1, pos: (u) => [x - 0.9, u], heading: -Math.PI / 2,
      start: -Z_MAX, end: Z_MAX, stops: [{ k, u: -(MAIN_HALF + STOP) }], cars: [], spawnAcc: R() });
  });
  return lanes;
}

// Signal aspect for approach group ('main' or 'cross') at junction k, at visual time t (simulated seconds).
export function aspect(s, k, group, t) {
  const J = s.junctions[k];
  if (!J.open) return group === 'main' ? 'green' : 'red';
  const C = s.cycle;
  const gA = (C - GW.L) * J.share / 100;
  const gB = (C - GW.L) * (1 - J.share / 100);
  let O = 0;
  for (let i = 1; i <= k; i++) O += s.junctions[i].open ? s.junctions[i].offset : 0;
  const tk = (((t - O) % C) + C) % C;
  if (group === 'main') return tk < gA ? 'green' : tk < gA + 3 ? 'amber' : 'red';
  const b = tk - gA - 4;
  return b >= 0 && b < gB ? 'green' : b >= gB && b < gB + 3 ? 'amber' : 'red';
}

export function makeCity(canvas, { t, fast, reduced, low: lowQuality }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  // Software rasterisers (SwiftShader, llvmpipe) get a lighter frame so the town stays interactive.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|software/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
  const low = lowQuality || software;
  renderer.setPixelRatio(software ? 0.5 : Math.min(devicePixelRatio, low ? 1 : 3));
  renderer.shadowMap.enabled = !software;
  // The town is static and cars crawl: refresh the sun's shadow map every third frame.
  renderer.shadowMap.autoUpdate = false;
  let shadowTick = 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const post = makeTiltShift(renderer, { samples: software ? 0 : 4 });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  scene.fog = new THREE.Fog(PALETTE.haze, 120, 260);
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 600);
  // Style-frame alternatives for design review only (?look=plain|dusk); play uses the tilt-shift morning.
  const look = new URLSearchParams(location.search).get('look');

  // light: warm low morning sun from the east, sky fill, warm bounce
  const hemi = new THREE.HemisphereLight(0xcfe2f0, 0xd9b48c, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdcae, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 50, bottom: -50, near: 1, far: 260 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  if (look === 'dusk') {
    scene.background.set(0xd9927a); hemi.color.set(0x8a7aa8); hemi.groundColor.set(0x7a5a4a); hemi.intensity = 0.9;
    sun.color.set(0xff9a5a); sun.intensity = 2.0;
  }
  const bounce = new THREE.DirectionalLight(0xffc9a0, 0.35);
  bounce.position.set(-40, 20, -30);
  scene.add(bounce);

  // ---------- static town ----------
  const rand = decoRng(20261202);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const vox = new Voxels(16000);
  const flat = new Voxels(4000, { shadows: false });
  scene.add(vox.mesh, flat.mesh);
  // board and ground
  flat.add(0, -1.2, 0, 320, 1, 240, PALETTE.grassDark);
  flat.add(1, -0.2, 0, X_MAX - X_MIN + 14, 0.2, Z_MAX * 2 + 14, PALETTE.grass);
  // Main street, sidewalks, lane marks
  flat.add(1, 0, 0, X_MAX - X_MIN + 14, 0.06, MAIN_HALF * 2, PALETTE.road);
  for (const s of [-1, 1]) {
    flat.add(1, 0, s * (MAIN_HALF + 0.75), X_MAX - X_MIN + 14, 0.16, 1.5, PALETTE.walk);
    flat.add(1, 0, s * (MAIN_HALF + 0.05), X_MAX - X_MIN + 14, 0.18, 0.1, PALETTE.curb);
  }
  JX.forEach((x) => {
    flat.add(x, 0.01, 0, CROSS_HALF * 2, 0.06, Z_MAX * 2 + 14, PALETTE.road);
    for (const s of [-1, 1]) flat.add(x + s * (CROSS_HALF + 0.75), 0, 0, 1.5, 0.16, Z_MAX * 2 + 14, PALETTE.walk);
  });
  // re-pave the junction boxes over the sidewalks
  JX.forEach((x) => flat.add(x, 0.02, 0, CROSS_HALF * 2 + 3, 0.18, MAIN_HALF * 2, PALETTE.roadDark));
  for (let x = X_MIN - 6; x < X_MAX + 6; x += 2.4) {
    if (JX.some((j) => Math.abs(x - j) < CROSS_HALF + 4.2)) continue;
    flat.add(x, 0.07, 0, 1.3, 0.02, 0.16, PALETTE.line);
    flat.add(x, 0.07, 1.7, 0.9, 0.02, 0.1, PALETTE.line);
    flat.add(x, 0.07, -1.7, 0.9, 0.02, 0.1, PALETTE.line);
  }
  JX.forEach((x) => {
    for (let z = -Z_MAX - 6; z < Z_MAX + 6; z += 2.4) if (Math.abs(z) > MAIN_HALF + 4.2) flat.add(x, 0.08, z, 0.14, 0.02, 1.2, PALETTE.line);
    // zebra crossings and stop bars
    for (let i = -3; i <= 3; i++) {
      flat.add(x - CROSS_HALF - 1.3, 0.08, i * 0.95, 1.2, 0.02, 0.5, PALETTE.zebra);
      flat.add(x + CROSS_HALF + 1.3, 0.08, i * 0.95, 1.2, 0.02, 0.5, PALETTE.zebra);
    }
    for (let i = -1; i <= 1; i++) {
      flat.add(x + i * 1.1, 0.08, MAIN_HALF + 1.3, 0.55, 0.02, 1.2, PALETTE.zebra);
      flat.add(x + i * 1.1, 0.08, -MAIN_HALF - 1.3, 0.55, 0.02, 1.2, PALETTE.zebra);
    }
  });

  // buildings in the eight blocks
  const xs = [[X_MIN - 10, JX[0] - WALK_CROSS], [JX[0] + WALK_CROSS, JX[1] - WALK_CROSS], [JX[1] + WALK_CROSS, JX[2] - WALK_CROSS], [JX[2] + WALK_CROSS, X_MAX + 10]];
  const zs = [[-Z_MAX - 10, -WALK_MAIN], [WALK_MAIN, Z_MAX + 10]];
  const reserved = [];
  const reserve = (x0, x1, z0, z1) => reserved.push([x0, x1, z0, z1]);
  const free = (x0, x1, z0, z1) => !reserved.some(([a, b, c, d]) => x0 < b && x1 > a && z0 < d && z1 > c);
  // landmarks
  const tower = { x: JX[0] + 9, z: -12 };
  reserve(JX[0] + 3.4, JX[0] + 17, -22, -5);
  reserve(JX[1] + 4, JX[1] + 24, -22, -5);   // school
  reserve(JX[2] + 4, JX[2] + 22, -24, -5);   // station
  reserve(JX[0] - 9, JX[0] - 3.3, -10, -5);   // coffee plaza
  reserve(JX[0] + 3.3, JX[0] + 9, 5, 10);      // controller corner

  function house(x, z, w, d, h, front) {
    const wall = pick([PALETTE.cream, PALETTE.peach, 0xf6d7a7, 0xe9c9a4, 0xd9e3d0, 0xf2c6b8]);
    const roof = pick([PALETTE.roofRed, PALETTE.roofTeal, PALETTE.roofSlate, 0xc77a3a]);
    vox.add(x, 0, z, w, h, d, wall);
    vox.add(x, 0, z, w + 0.1, 0.5, d + 0.1, PALETTE.brickDark);
    // stepped voxel roof along x
    const steps = Math.max(2, Math.floor(d / 1.1));
    for (let i = 0; i < steps; i++) {
      const dd = d + 0.4 - i * (d / steps) * 1.0;
      if (dd <= 0.3) break;
      vox.add(x, h + i * 0.45, z, w + 0.4, 0.45, dd, roof);
    }
    // windows on the street face
    const fz = z + front * (d / 2 + 0.03);
    for (let wx = -w / 2 + 0.9; wx <= w / 2 - 0.6; wx += 1.3) {
      for (let wy = 1.2; wy < h - 0.6; wy += 1.5) vox.add(x + wx, wy, fz, 0.7, 0.8, 0.08, PALETTE.glass);
    }
    vox.add(x + (rand() - 0.5) * (w - 1.6), 0, fz + front * 0.02, 0.8, 1.3, 0.1, PALETTE.wood);
  }
  function shop(x, z, w, d, h, front) {
    const wall = pick([PALETTE.brick, 0xb8705a, PALETTE.cream, 0xe2b27a]);
    const awn = pick([PALETTE.teal, PALETTE.mustard, PALETTE.roofRed, 0x6aa7c9]);
    vox.add(x, 0, z, w, h, d, wall);
    vox.add(x, h, z, w + 0.2, 0.35, d + 0.2, PALETTE.brickDark);
    const fz = z + front * (d / 2 + 0.03);
    vox.add(x, 0.3, fz, w - 0.8, 1.5, 0.08, PALETTE.glass);
    for (let i = 0; i < Math.floor(w / 0.9); i++) {
      vox.add(x - w / 2 + 0.45 + i * 0.9, 2.0, fz + front * 0.45, 0.9, 0.3, 0.9, i % 2 ? awn : PALETTE.cream);
    }
    for (let wx = -w / 2 + 0.9; wx <= w / 2 - 0.6; wx += 1.4) {
      for (let wy = 3.0; wy < h - 0.6; wy += 1.5) vox.add(x + wx, wy, fz, 0.7, 0.8, 0.08, PALETTE.glass);
    }
  }
  function tree(x, z, s = 1) {
    vox.add(x, 0, z, 0.35 * s, 1.3 * s, 0.35 * s, PALETTE.trunk);
    vox.add(x, 1.1 * s, z, 1.7 * s, 1.3 * s, 1.7 * s, rand() < 0.5 ? PALETTE.leaf : PALETTE.leafLight);
    vox.add(x, 2.3 * s, z, 1.1 * s, 0.7 * s, 1.1 * s, PALETTE.leafLight);
  }
  // street-front rows
  for (const [x0, x1] of xs) for (const [z0, z1] of zs) {
    const front = z0 < 0 ? 1 : -1;
    const zFront = front === 1 ? z1 - 0.4 : z0 + 0.4;
    for (let row = 0; row < 3; row++) {
      let x = x0 + 0.5;
      while (x < x1 - 2) {
        const w = 3 + Math.floor(rand() * 3) * 1.2;
        const d = 3.6 + rand() * 1.6;
        const zc = zFront - front * (d / 2 + row * 7.5);
        if (x + w > x1 - 0.4) break;
        if (free(x, x + w, zc - d / 2, zc + d / 2) && Math.abs(zc) < Z_MAX + 6) {
          const h = row === 0 ? 3.2 + rand() * 3.4 : 2.6 + rand() * 2.2;
          (row === 0 && rand() < 0.55 ? shop : house)(x + w / 2, zc, w, d, h, front);
          reserve(x, x + w, zc - d / 2, zc + d / 2);
        }
        x += w + 0.4 + rand() * 1.2;
      }
    }
    for (let i = 0; i < 16; i++) {
      const tx = x0 + rand() * (x1 - x0), tz = z0 + rand() * (z1 - z0);
      if (free(tx - 1, tx + 1, tz - 1, tz + 1) && Math.abs(tz) > WALK_MAIN + 1) { tree(tx, tz, 0.8 + rand() * 0.5); reserve(tx - 1, tx + 1, tz - 1, tz + 1); }
    }
  }
  // street trees and lamps on Main sidewalks
  for (let x = X_MIN; x < X_MAX; x += 6.5) {
    if (JX.some((j) => Math.abs(x - j) < 6)) continue;
    for (const s of [-1, 1]) {
      if (((x / 6.5) | 0) % 2) tree(x, s * (MAIN_HALF + 0.9), 0.7);
      else { vox.add(x, 0, s * (MAIN_HALF + 0.9), 0.14, 2.6, 0.14, PALETTE.pole); vox.add(x, 2.6, s * (MAIN_HALF + 0.75), 0.4, 0.2, 0.5, PALETTE.cream); }
    }
  }
  // city hall + clock tower (the master cycle clock)
  vox.add(JX[0] + 10, 0, -14, 12, 4.4, 9, PALETTE.cream);
  vox.add(JX[0] + 10, 4.4, -14, 12.6, 0.5, 9.6, PALETTE.brickDark);
  for (let i = 0; i < 5; i++) vox.add(JX[0] + 5.5 + i * 2.2, 0, -9.4, 0.6, 4.2, 0.6, 0xf8eedb);
  vox.add(JX[0] + 10, 0, -9.3, 2.0, 2.4, 0.2, PALETTE.wood);
  vox.add(tower.x, 0, tower.z, 3.2, 10.5, 3.2, 0xe9cfa2);
  vox.add(tower.x, 10.5, tower.z, 3.6, 0.5, 3.6, PALETTE.brickDark);
  vox.add(tower.x, 11, tower.z, 2.6, 1.2, 2.6, 0xe9cfa2);
  for (let i = 0; i < 4; i++) vox.add(tower.x, 12.2 + i * 0.5, tower.z, 2.8 - i * 0.7, 0.5, 2.8 - i * 0.7, PALETTE.roofTeal);
  vox.add(tower.x, 8.2, tower.z + 1.62, 2.4, 2.4, 0.1, 0xfff6e2);
  // school (Elm)
  vox.add(JX[1] + 13, 0, -14, 16, 5, 8, PALETTE.brick);
  vox.add(JX[1] + 13, 5, -14, 16.6, 0.6, 8.6, PALETTE.cream);
  for (let i = 0; i < 6; i++) vox.add(JX[1] + 6.5 + i * 2.6, 1.6, -9.95, 1.3, 1.6, 0.1, PALETTE.glass);
  vox.add(JX[1] + 13, 5.6, -14, 3, 2, 3, PALETTE.brick); vox.add(JX[1] + 13, 7.6, -14, 3.4, 0.5, 3.4, PALETTE.roofRed);
  vox.add(JX[1] + 21, 0, -8.5, 0.15, 7, 0.15, PALETTE.pole); vox.add(JX[1] + 21.8, 5.8, -8.5, 1.5, 1, 0.08, PALETTE.roofRed);
  for (let i = 0; i < 9; i++) flat.add(JX[1] + 6 + i * 2, 0.02, -19.5, 1.8, 0.05, 3, i % 2 ? 0xd9b48c : 0xcfa77e);
  // station (Pine) and the rail line
  vox.add(JX[2] + 13, 0, -15, 14, 4.4, 7, 0xd9e3d0);
  for (let i = 0; i < 6; i++) vox.add(JX[2] + 13 + (i - 2.5) * 2.4, 4.4, -15, 2.4, 0.5 + (i % 2) * 0.4, 7.6, PALETTE.roofTeal);
  vox.add(JX[2] + 13, 4.8, -11.3, 3, 1.6, 0.3, 0xfff6e2);
  flat.add(12, 0.05, -24.5, X_MAX - X_MIN + 30, 0.12, 3, 0x9b8f86);
  for (let x = X_MIN - 8; x < X_MAX + 20; x += 1.4) flat.add(x, 0.18, -24.5, 0.35, 0.08, 2.6, PALETTE.wood);
  flat.add(12, 0.28, -25.3, X_MAX - X_MIN + 30, 0.1, 0.15, 0x8b8f98);
  flat.add(12, 0.28, -23.7, X_MAX - X_MIN + 30, 0.1, 0.15, 0x8b8f98);
  vox.add(JX[2] + 13, 0, -21.6, 16, 0.8, 2, PALETTE.curb);
  // coffee plaza
  vox.add(JX[0] - 6, 0, -7.4, 2.4, 1.1, 1.2, PALETTE.roofRed);
  vox.add(JX[0] - 6, 1.1, -7.4, 2.6, 0.2, 1.4, PALETTE.cream);
  vox.add(JX[0] - 6, 1.3, -7.4, 0.12, 1.2, 0.12, PALETTE.pole);
  for (let i = 0; i < 4; i++) vox.add(JX[0] - 6 + (i - 1.5) * 0.7, 2.4, -7.4, 0.7, 0.3, 1.8, i % 2 ? PALETTE.cream : PALETTE.roofRed);
  tree(JX[0] - 8, -6.4, 0.8);
  // controller cabinet
  vox.add(JX[0] + 5.2, 0, 6.6, 1.2, 1.6, 0.8, 0x7b8a6a);
  vox.add(JX[0] + 5.2, 1.6, 6.6, 1.3, 0.12, 0.9, 0x5e6b52);
  // taxi stand sign
  vox.add(JX[0] - 5.2, 0, 5.5, 0.12, 2.2, 0.12, PALETTE.pole); vox.add(JX[0] - 5.2, 2.2, 5.5, 0.9, 0.5, 0.1, PALETTE.mustard);
  vox.done(); flat.done();

  // ---------- construction (until a junction opens) ----------
  const works = JX.map((x, k) => {
    const g = new THREE.Group();
    if (k === 0) return g;
    const v = new Voxels(400);
    for (const s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        v.add(x + i * 1.2, 0, s * (MAIN_HALF + 2.4), 1.0, 0.5, 0.25, i % 2 ? 0xf6f0e2 : 0xe0573f);
        v.add(x + i * 1.2, 0.5, s * (MAIN_HALF + 2.4), 0.12, 0.4, 0.12, PALETTE.pole);
      }
      for (let i = 0; i < 4; i++) v.add(x + (i - 1.5) * 0.9, 0, s * (MAIN_HALF + 5.5 + i * 0.6), 0.35, 0.55, 0.35, 0xf08a3c);
    }
    // little crane
    v.add(x + 4, 0, 10, 0.5, 9, 0.5, PALETTE.mustard);
    v.add(x + 1.5, 9, 10, 7, 0.4, 0.4, PALETTE.mustard);
    v.add(x + 4.8, 8.6, 10, 1.2, 0.8, 0.8, PALETTE.signalBox);
    v.add(x - 1.4, 5.2, 10, 0.06, 3.8, 0.06, PALETTE.pole);
    v.add(x - 1.4, 4.6, 10, 0.9, 0.6, 0.9, PALETTE.wood);
    v.done();
    g.add(v.mesh);
    scene.add(g);
    return g;
  });

  // ---------- signals ----------
  const signals = [];
  const lampGeo = new THREE.BoxGeometry(0.34, 0.34, 0.12);
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  JX.forEach((x, k) => {
    // one head per approach, on the near-right corner, facing the approaching cars
    const heads = [
      { group: 'main', px: x - CROSS_HALF - 1.0, pz: MAIN_HALF + 0.9, rot: -Math.PI / 2 },  // EB
      { group: 'main', px: x + CROSS_HALF + 1.0, pz: -MAIN_HALF - 0.9, rot: Math.PI / 2 }, // WB
      { group: 'cross', px: x + CROSS_HALF + 0.9, pz: MAIN_HALF + 1.0, rot: 0 },          // NB
      { group: 'cross', px: x - CROSS_HALF - 0.9, pz: -MAIN_HALF - 1.0, rot: Math.PI },   // SB
    ];
    for (const h of heads) {
      const g = new THREE.Group();
      g.position.set(h.px, 0, h.pz);
      g.rotation.y = h.rot;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.2, 0.18), new THREE.MeshLambertMaterial({ color: PALETTE.pole }));
      pole.position.y = 1.6; pole.castShadow = true; g.add(pole);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.36), new THREE.MeshLambertMaterial({ color: PALETTE.signalBox }));
      box.position.set(0, 3.5, 0); box.castShadow = true; g.add(box);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.3), new THREE.MeshLambertMaterial({ color: PALETTE.signalBox }));
      const lamps = ['red', 'amber', 'green'].map((col, i) => {
        const m = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0x2a2a30 }));
        m.position.set(0, 3.88 - i * 0.38, 0.2); g.add(m);
        const v2 = visor.clone(); v2.position.set(0, 4.06 - i * 0.38, 0.32); g.add(v2);
        return m;
      });
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.set(2.2, 2.2, 1); g.add(glow);
      scene.add(g);
      signals.push({ k, group: h.group, lamps, glow, g });
    }
  });

  // ---------- queue heat ribbons (rules numbers) ----------
  const ribbons = [];
  const ribbonMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.0, depthWrite: false });
  JX.forEach((x, k) => {
    const specs = [
      { i: 0, axis: 'x', sign: -1, x0: x - CROSS_HALF - STOP, z: 1.7, w: 3.2 },
      { i: 1, axis: 'x', sign: 1, x0: x + CROSS_HALF + STOP, z: -1.7, w: 3.2 },
      { i: 2, axis: 'z', sign: 1, z0: MAIN_HALF + STOP, x: x + 0.9, w: 1.5 },
      { i: 3, axis: 'z', sign: -1, z0: -MAIN_HALF - STOP, x: x - 0.9, w: 1.5 },
    ];
    for (const sp of specs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ribbonMat(0xff5a3a));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.11; m.renderOrder = 2;
      scene.add(m);
      ribbons.push({ k, ...sp, mesh: m, len: 0 });
    }
  });

  // ---------- cars (instanced parts) ----------
  const MAXCARS = 220;
  const partDefs = [
    { name: 'body', size: [1, 1, 1], color: 'body' },
    { name: 'cabin', size: [1, 1, 1], color: 'cabin' },
    { name: 'glass', size: [1, 1, 1], color: 0x35506a },
    { name: 'wheel', size: [1, 1, 1], color: 0x2e2b30 },
    { name: 'light', size: [1, 1, 1], color: 0xfff1c8 },
    { name: 'brake', size: [1, 1, 1], color: 0xff4a36 },
  ];
  const carParts = {};
  for (const p of partDefs) {
    const mat = p.name === 'brake' || p.name === 'light' ? new THREE.MeshBasicMaterial({ color: p.color, toneMapped: false })
      : new THREE.MeshLambertMaterial({ color: typeof p.color === 'number' ? p.color : 0xffffff });
    const count = p.name === 'wheel' ? MAXCARS * 4 : ['light', 'brake', 'cabin'].includes(p.name) ? MAXCARS * 2 : MAXCARS;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, count);
    mesh.castShadow = p.name === 'body' || p.name === 'cabin';
    mesh.receiveShadow = p.name === 'body';
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    carParts[p.name] = mesh;
  }
  const local = (x, y, z, sx, sy, sz) => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
  const SHAPES = {
    car: { len: 1.5, body: local(0, 0.42, 0, 1.5, 0.48, 0.86), cabin: local(-0.12, 0.86, 0, 0.82, 0.42, 0.76), glass: local(-0.1, 0.88, 0, 0.86, 0.26, 0.8),
      wheels: [[0.48, 0.42], [-0.48, 0.42], [0.48, -0.42], [-0.48, -0.42]].map(([a, b]) => local(a, 0.2, b, 0.36, 0.36, 0.16)),
      lights: [local(0.76, 0.5, 0.28, 0.06, 0.12, 0.18), local(0.76, 0.5, -0.28, 0.06, 0.12, 0.18)],
      brakes: [local(-0.76, 0.5, 0.3, 0.06, 0.12, 0.16), local(-0.76, 0.5, -0.3, 0.06, 0.12, 0.16)] },
    bus: { len: 3.1, body: local(0, 0.75, 0, 3.1, 1.1, 0.96), cabin: local(0, 1.36, 0, 3.0, 0.14, 0.9), glass: local(0.05, 1.0, 0, 2.9, 0.34, 1.0),
      wheels: [[1.0, 0.47], [-1.0, 0.47], [1.0, -0.47], [-1.0, -0.47]].map(([a, b]) => local(a, 0.22, b, 0.42, 0.42, 0.14)),
      lights: [local(1.56, 0.5, 0.3, 0.06, 0.14, 0.2), local(1.56, 0.5, -0.3, 0.06, 0.14, 0.2)],
      brakes: [local(-1.56, 0.5, 0.32, 0.06, 0.14, 0.18), local(-1.56, 0.5, -0.32, 0.06, 0.14, 0.18)] },
    taxi: null,
  };
  SHAPES.taxi = { ...SHAPES.car, cabin: local(-0.12, 0.86, 0, 0.82, 0.42, 0.76), sign: local(-0.12, 1.14, 0, 0.36, 0.16, 0.5) };
  const lanes = makeLanes();
  let carSerial = 0;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpC = new THREE.Color(), yAxis = new THREE.Vector3(0, 1, 0), tmpV = new THREE.Vector3(1, 1, 1);
  const tmpP = new THREE.Vector3();

  function newCar(lane, u, school) {
    const r = R();
    const kind = school && r < 0.22 ? 'bus' : r < 0.12 ? 'taxi' : r < 0.04 ? 'bus' : 'car';
    const color = kind === 'bus' ? 0xf2b630 : kind === 'taxi' ? 0xe9b53b : CAR_COLORS[(carSerial * 7 + Math.floor(r * 50)) % CAR_COLORS.length];
    return { id: ++carSerial, kind, len: SHAPES[kind].len, u, v: VMAX * 0.8, color, cabin: kind === 'bus' ? 0xf6f0e2 : 0xf6f0e2, honk: 0, braking: false };
  }

  // ---------- cast ----------
  const castDefs = [
    { id: 'mira', role: 'player', at: [JX[0] + 6.8, 7.6], look: [JX[0], 2], person: { shirt: 0x3b4f7a, pants: 0x3a4660, vest: 0xf08a3c, hat: 0xf2b630, hair: 0x3a2a22 } },
    { id: 'vendor', role: 'npc', at: [JX[0] - 7.6, -6.4], look: [JX[0] - 4.5, -6.0], person: { shirt: 0xf3e3c3, pants: 0x6a5a4a, hat: 0xd2573e, hair: 0x5a3a28, skin: 0xe8b48c } },
    { id: 'taxi', role: 'npc', at: [JX[0] - 4.6, -6.0], look: [JX[0] - 7.6, -6.4], person: { shirt: 0x3b4f7a, pants: 0x2f3442, hat: 0xe9b53b, hair: 0x2b2420, skin: 0xc98e68 } },
    { id: 'guard', role: 'npc', at: [JX[1] + 3.8, -5.8], look: [JX[1], 0], person: { shirt: 0xf2b630, pants: 0x3a4660, vest: 0xf2b630, hair: 0x9a9a9a, skin: 0xf0c8a8 } },
    { id: 'porter', role: 'npc', at: [JX[2] + 6, -6.0], look: [JX[2], 0], person: { shirt: 0x2f8f8a, pants: 0x2f3442, hat: 0x2f8f8a, hair: 0x2b2420, skin: 0xb97a56 } },
  ];
  const cast = new Cast(castDefs.map(({ id, role, at }) => ({ id, role, at, speed: 3 })));
  const rigs = new Map();
  for (const d of castDefs) {
    const p = voxelPerson({ ...d.person, scale: 1.45 });
    scene.add(p.root);
    rigs.set(d.id, p);
    cast.lookAt(d.id, d.look);
  }
  // background pedestrians (decorative, not cast)
  const walkers = [];
  for (let i = 0; i < 14; i++) {
    const p = voxelPerson({ shirt: CAR_COLORS[i % CAR_COLORS.length], pants: 0x3a4660, hair: [0x3a2a22, 0x5a3a28, 0x9a6a3a][i % 3], scale: 0.62 });
    scene.add(p.root);
    const side = i % 2 ? 1 : -1;
    walkers.push({ p, x: X_MIN + R() * (X_MAX - X_MIN), z: side * (MAIN_HALF + 1.2 + R() * 0.6), dir: R() < 0.5 ? 1 : -1, speed: 1.1 + R() * 0.6 });
  }

  const tRef = { t };
  const dialogue = new Dialogue();
  const bubble = makeBubble(document.querySelector('#speech'), { t: (...a) => tRef.t(...a), portrait });
  bubble.bind(dialogue);
  const witness = lifeWitness();
  window.__GA_LIFE__ = witness.read;
  const stage = threeStage(THREE, camera, canvas);

  // ---------- particles ----------
  const sparks = [];
  const sparkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ toneMapped: false }), 400);
  sparkMesh.count = 0; sparkMesh.frustumCulled = false;
  scene.add(sparkMesh);
  function burst(x, y, z, color, n = 24, speed = 6) {
    for (let i = 0; i < n && sparks.length < 400; i++) {
      const a = R() * Math.PI * 2, e = R() * 0.9 + 0.3;
      sparks.push({ x, y, z, vx: Math.cos(a) * speed * Math.cos(e), vy: speed * Math.sin(e) + 2, vz: Math.sin(a) * speed * Math.cos(e), life: 1, color });
    }
  }

  // ---------- camera framing ----------
  const view = { t: 0, simT: 0, lapse: 0, shake: 0, flash: 0, sunHour: 7, frame: { x0: JX[0] - 20, x1: JX[0] + 20 }, cur: null, portrait: false };
  function framing(s) {
    const open = s.junctions.map((j, k) => (j.open ? k : -1)).filter((k) => k >= 0);
    const last = open[open.length - 1];
    return { x0: JX[0] - (last === 0 ? 15 : 12), x1: JX[last] + (last === 0 ? 15 : 11), z0: last === 0 ? -13 : -10, z1: last === 0 ? 11 : 9 };
  }
  function placeCamera(f, aspect) {
    view.portrait = aspect < 0.9;
    const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
    const yaw = view.portrait ? -1.05 : -0.18;      // portrait: Main runs bottom-left → top-right
    const pitch = view.portrait ? 0.9 : 0.86;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const target = new THREE.Vector3(cx, 0, cz + (view.portrait ? 1 : 2));
    const corners = [];
    for (const x of [f.x0, f.x1]) for (const z of [f.z0, f.z1]) corners.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 4, z));
    camera.aspect = aspect; camera.updateProjectionMatrix();
    let lo = 20, hi = 400;
    const top = view.portrait ? 0.62 : 0.7, bottom = view.portrait ? -0.62 : -0.62, side = 0.94;
    for (let i = 0; i < 22; i++) {
      const d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const ok = corners.every((c) => { const p = c.clone().project(camera); return p.x > -side && p.x < side && p.y < top && p.y > bottom; });
      if (ok) hi = d; else lo = d;
    }
    return { pos: target.clone().addScaledVector(dir, hi), target };
  }
  // Camera moves and the sun's climb are timed tweens that finish well inside a second, so the town is calm
  // again before the next look (an exponential glide was still drifting the whole frame seconds later).
  let camGoal = null, camNow = null, camFrom = null, camT0 = 0, sunFrom = 7, sunGoal = 7, sunT0 = 0;
  const smooth = (p) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q); };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      return true;
    }
    return false;
  }

  // ---------- traffic step ----------
  function laneDemand(s, lane) {
    if (lane.kind === 'main') {
      const k = lane.dir === 1 ? 0 : s.junctions.map((j) => j.open).lastIndexOf(true);
      const f = s.junctions[k].flows[lane.approach] || GW.forecast(s, k, s.period)[lane.approach];
      return f / lane.lanes;
    }
    const J = s.junctions[lane.k];
    if (!J.open) return 0;
    return J.flows[lane.approach] || GW.forecast(s, lane.k, s.period)[lane.approach];
  }

  function stepTraffic(s, dt, simDt) {
    const school = s.period >= 3 && s.period <= 6;
    for (const lane of lanes) {
      // arrivals at the lane entry
      const rate = laneDemand(s, lane) / 3600 * simDt * ALPHA;
      lane.spawnAcc += rate * (0.6 + R() * 0.8);
      if (lane.spawnAcc >= 1) {
        const tail = lane.cars[lane.cars.length - 1];
        if ((!tail || tail.u - tail.len - lane.start > 2.2) && lane.cars.length < 40) {
          lane.cars.push(newCar(lane, lane.start, school && lane.kind === 'cross' && lane.k === 1));
          lane.spawnAcc -= 1;
        } else lane.spawnAcc = Math.min(lane.spawnAcc, 3);
      }
      // car following and signals
      for (let i = 0; i < lane.cars.length; i++) {
        const car = lane.cars[i];
        const lead = lane.cars[i - 1];
        let want = VMAX;
        if (lead) want = Math.min(want, Math.max(0, (lead.u - lead.len / 2 - (car.u + car.len / 2) - MIN_GAP) / HEADWAY));
        const stop = lane.stops.find((st) => st.u >= car.u + car.len / 2 - 0.05);
        car.braking = false;
        if (stop) {
          const group = lane.kind === 'main' ? 'main' : 'cross';
          const asp = aspect(s, stop.k, group, view.simT);
          const dist = stop.u - (car.u + car.len / 2);
          if (asp !== 'green' && !(asp === 'amber' && dist < car.v * 0.25)) {
            want = Math.min(want, Math.max(0, dist * 2.4));
            if (dist < 0.08) want = 0;
            car.braking = dist < 6;
          }
        }
        car.v = want < car.v ? want : Math.min(want, car.v + 16 * dt);
        car.u += car.v * dt;
        if (car.v < 0.3 && car.honk <= 0 && R() < 0.0008 * (1 + view.jam * 30)) car.honk = 1.2;
        car.honk -= dt;
      }
      while (lane.cars.length && lane.cars[0].u > lane.end) lane.cars.shift();
    }
  }

  // inject the rules' residual queues as standing cars after a period runs
  function injectResidual(s) {
    for (const lane of lanes) {
      const k = lane.kind === 'main' ? null : lane.k;
      const stops = lane.kind === 'main' ? lane.stops : lane.stops;
      for (const st of stops) {
        const kk = k ?? st.k;
        const J = s.junctions[kk];
        if (!J.open) continue;
        const q = J.queues[lane.approach] / lane.lanes * ALPHA;
        const n = Math.min(14, Math.round(q));
        // count cars already standing behind this stop
        const behind = lane.cars.filter((c) => c.u < st.u && c.u > st.u - 30);
        const need = n - behind.length;
        if (need <= 0) continue;
        let tailU = (behind.length ? Math.min(...behind.map((c) => c.u - c.len / 2)) : st.u) - MIN_GAP - 0.75;
        for (let i = 0; i < need; i++) {
          const car = newCar(lane, tailU, false);
          car.v = 0;
          lane.cars.push(car);
          tailU -= car.len + MIN_GAP + 0.1;
        }
        lane.cars.sort((a, b) => b.u - a.u);
      }
    }
  }

  function drawCars() {
    const counts = { body: 0, cabin: 0, glass: 0, wheel: 0, light: 0, brake: 0 };
    const put = (name, m, color) => {
      const mesh = carParts[name];
      const i = counts[name]++;
      if (i >= mesh.instanceMatrix.count) return;
      mesh.setMatrixAt(i, m);
      if (color !== undefined) mesh.setColorAt(i, tmpC.set(color));
    };
    let n = 0;
    for (const lane of lanes) for (const car of lane.cars) {
      if (n++ >= MAXCARS) break;
      const [x, z] = lane.pos(car.u);
      tmpQ.setFromAxisAngle(yAxis, lane.heading);
      const base = tmpM.compose(tmpP.set(x, car.honk > 0 ? Math.abs(Math.sin(car.honk * 25)) * 0.12 : 0, z), tmpQ, tmpV);
      const S = SHAPES[car.kind];
      const w = new THREE.Matrix4();
      put('body', w.multiplyMatrices(base, S.body), car.color);
      put('cabin', w.multiplyMatrices(base, S.sign ? S.sign : S.cabin), S.sign ? 0xf6f0e2 : car.kind === 'bus' ? 0xf6f0e2 : car.color);
      if (S.sign) put('cabin', w.multiplyMatrices(base, S.cabin), car.color);
      put('glass', w.multiplyMatrices(base, S.glass));
      for (const wm of S.wheels) put('wheel', w.multiplyMatrices(base, wm));
      for (const lm of S.lights) put('light', w.multiplyMatrices(base, lm));
      if (car.braking || car.v < 0.5) for (const bm of S.brakes) put('brake', w.multiplyMatrices(base, bm));
    }
    for (const [name, mesh] of Object.entries(carParts)) {
      mesh.count = Math.min(counts[name], mesh.instanceMatrix.count);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------- public view API ----------
  let lastNow = null;
  view.jam = 0;
  const api = {
    renderer, camera, cast, dialogue,
    setT(nt) { tRef.t = nt; },
    resized: false,
    burst,
    event(kind, s) {
      if (kind === 'run') { view.lapse = fast ? 0 : 1.6; }
      if (kind === 'green-wave') {
        const k = s.lastReport.reduce((b, r) => (r.wave > (b?.wave ?? -1) ? r : b), null)?.k ?? 1;
        burst(JX[k] - 3, 1.5, 1.5, PALETTE.green, 40, 7); view.flash = 0.25;
      }
      if (kind === 'spillback' || kind === 'gridlock') {
        view.shake = kind === 'gridlock' ? 1.2 : 0.7;
        for (const a of s.spill) { const k = Math.floor(a / 4); burst(JX[k], 2, 0, PALETTE.red, 26, 5); }
      }
      if (kind.startsWith('open-')) {
        const k = GW.JUNCTIONS.findIndex((j) => `open-${j.id}` === kind);
        burst(JX[k], 2, 0, PALETTE.mustard, 60, 9); burst(JX[k], 2, 0, PALETTE.teal, 40, 8); view.flash = 0.3;
      }
      if (kind === 'won') { for (const x of JX) burst(x, 3, 0, PALETTE.green, 50, 9); view.flash = 0.35; }
    },
    afterRun(s) { injectResidual(s); },
    reset(s) {
      viewRand = decoRng((s.seed >>> 0) * 97 + 13);
      carSerial = 0;
      for (const lane of lanes) { lane.cars.length = 0; lane.spawnAcc = R(); }
      walkers.forEach((w, i) => { w.x = X_MIN + R() * (X_MAX - X_MIN); w.dir = i % 3 ? 1 : -1; });
      sparks.length = 0;
      // Everything the frame loop integrates or eases restarts here, so a reset view depends only on the clock after it.
      view.simT = 0; view.lapse = 0; view.shake = 0; view.t = 0; view.flash = 0; view.snap = true;
      shadowTick = 0;
      camNow = null; camFrom = null;
      // seed the street with a few moving cars so the first frame is alive
      for (const lane of lanes) {
        if (laneDemand(s, lane) <= 0) continue;
        for (let u = lane.start + 3; u < lane.end - 3; u += 9 + R() * 10) lane.cars.unshift(newCar(lane, u, false));
        lane.cars.sort((a, b) => b.u - a.u);
      }
      cast.reset();
    },
    // project a world point to CSS pixels of the canvas
    project(x, y, z) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      return { x: (p.x + 1) / 2 * canvas.clientWidth, y: (1 - p.y) / 2 * canvas.clientHeight, behind: p.z > 1 };
    },
    anchors(s) {
      const a = {};
      a.tower = [JX[0] + 9, 13.8, -12];
      a.towerL = [JX[0] + 9, 9.2, -12];
      JX.forEach((x, k) => {
        a[`main-${k}`] = [x - 11, 0.3, 1.7];
        a[`cross-${k}`] = [x, 0.3, 11.5];
        a[`early-${k}`] = [x + 7.5, 0.3, -1.7];
        a[`late-${k}`] = [x + 7.5, 0.3, -1.7];
        a[`label-${k}`] = [x, 5.2, -6.5];
      });
      void s;
      return a;
    },
    draw(s, now, { animate, banner }) {
      if (lastNow === null) lastNow = now;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      view.t += dt;
      const lapse = view.lapse > 0 ? 7 : 1;
      if (view.lapse > 0) view.lapse = Math.max(0, view.lapse - dt);
      const ease = animate && !view.snap;
      view.snap = false;
      const live = animate && s.status !== 'lost';
      const simDt = live ? dt * TAU * lapse : 0;
      view.simT += simDt;
      view.jam = s.spill.length ? 1 : 0;
      if (live) stepTraffic(s, dt * Math.min(lapse, 3), simDt);
      else if (s.status === 'lost' && animate) stepTraffic(s, dt * 0.15, dt * 0.15 * TAU);
      drawCars();

      // signals
      for (const sig of signals) {
        const asp = aspect(s, sig.k, sig.group, view.simT);
        const cols = { red: PALETTE.red, amber: PALETTE.amber, green: PALETTE.green };
        sig.lamps.forEach((m, i) => m.material.color.set(['red', 'amber', 'green'][i] === asp ? cols[asp] : 0x3a3a40));
        sig.glow.position.set(0, asp === 'red' ? 3.88 : asp === 'amber' ? 3.5 : 3.12, 0.4);
        sig.glow.material.color.set(cols[asp]);
        sig.glow.material.opacity = s.junctions[sig.k].open ? 0.9 : 0.25;
      }
      // construction fades out when a junction opens
      works.forEach((g, k) => {
        const target = s.junctions[k].open ? 0 : 1;
        const sc = g.userData.sc ?? target;
        g.userData.sc = ease ? sc + (target - sc) * Math.min(1, dt * 8) : target;
        g.visible = g.userData.sc > 0.02;
        g.scale.set(1, Math.max(0.001, g.userData.sc), 1);
      });
      // queue ribbons: length = rules' peak queue, colour by share of block storage
      for (const r of ribbons) {
        const J = s.junctions[r.k];
        const st = GW.storage(r.k, r.i);
        const ratio = J.open ? J.peaks[r.i] / st : 0;
        const goal = Math.min(1.15 * st, J.open ? J.peaks[r.i] : 0) * ALPHA * 2.05;
        r.len += (goal - r.len) * (ease ? Math.min(1, dt * 4) : 1);
        const L = Math.max(0.01, r.len);
        if (r.axis === 'x') { r.mesh.scale.set(L, r.w, 1); r.mesh.position.set(r.x0 + r.sign * L / 2, 0.11, r.z); }
        else { r.mesh.scale.set(r.w, L, 1); r.mesh.position.set(r.x, 0.11, r.z0 + r.sign * L / 2); }
        const hot = ratio > 1 ? 1 : ratio > 0.75 ? 0.6 : 0.25;
        r.mesh.material.color.set(ratio > 1 ? 0xff3a2a : ratio > 0.75 ? 0xff8a3a : 0xffd27a);
        const pulse = ratio > 0.75 && animate ? 0.15 * Math.sin(view.t * 8) : 0;
        r.mesh.material.opacity = J.open && ratio > 0.05 ? Math.min(0.75, 0.22 + hot * 0.4 + pulse) : 0;
      }

      // sun climbs through the morning
      const hour = 7 + s.period / 6;
      if (hour !== sunGoal) { sunFrom = view.sunHour; sunGoal = hour; sunT0 = view.t; }
      if (!ease) sunFrom = sunGoal;
      view.sunHour = sunFrom + (sunGoal - sunFrom) * smooth((view.t - sunT0) / 0.5);
      const elev = 0.32 + (view.sunHour - 7) * 0.22;
      if (look === 'plain') sun.position.set(10, 120, 20);
      else if (look === 'dusk') sun.position.set(-80, 18, 30);
      else sun.position.set(70 * Math.cos(elev) + 10, 90 * Math.sin(elev) + 10, 35);
      sun.target.position.set(0, 0, 0);

      // cast
      const t0 = view.t;
      const show = { mira: true, vendor: true, taxi: true, guard: s.junctions[1].open, porter: s.junctions[2].open };
      cast.advance(dt * 1000);
      const actors = [];
      for (const d of castDefs) {
        const a = cast.get(d.id);
        const p = rigs.get(d.id);
        p.root.visible = show[d.id];
        p.root.position.set(a.at[0], 0.16, a.at[1]);
        p.root.rotation.y = Math.atan2(a.facing[0], a.facing[1]);
        posePerson(p, a.state, a.age, t0, !animate);
        if (show[d.id]) actors.push({ a, p });
      }
      for (const w of walkers) {
        if (animate) { w.x += w.dir * w.speed * dt; if (w.x > X_MAX) w.x = X_MIN; if (w.x < X_MIN) w.x = X_MAX; }
        w.p.root.position.set(w.x, 0.16, w.z);
        w.p.root.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        posePerson(w.p, 'walk', 0, t0 + w.x, !animate);
      }

      // particles
      let si = 0;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life -= dt * 0.9; p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.2) { p.y = 0.2; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7; }
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
      }
      for (const p of sparks) {
        tmpM.makeScale(p.life, p.life, p.life).setPosition(p.x, p.y, p.z);
        sparkMesh.setMatrixAt(si, tmpM); sparkMesh.setColorAt(si, tmpC.set(p.color)); si++;
      }
      sparkMesh.count = si; sparkMesh.instanceMatrix.needsUpdate = true; if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

      // camera
      api.resized = resize();
      const aspectNow = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const f = framing(s);
      const key = `${f.x0},${f.x1},${aspectNow.toFixed(3)}`;
      if (!camGoal || camGoal.key !== key) {
        camGoal = { key, ...placeCamera(f, aspectNow) };
        camFrom = camNow && { pos: camNow.pos.clone(), target: camNow.target.clone() }; camT0 = view.t;
      }
      if (!camNow || !animate || !camFrom) camNow = { pos: camGoal.pos.clone(), target: camGoal.target.clone() };
      else {
        const e = smooth((view.t - camT0) / 0.6);
        camNow.pos.lerpVectors(camFrom.pos, camGoal.pos, e);
        camNow.target.lerpVectors(camFrom.target, camGoal.target, e);
        if (e >= 1) camFrom = null;
      }
      camera.aspect = aspectNow; camera.updateProjectionMatrix();
      camera.position.copy(camNow.pos);
      if (view.shake > 0 && animate) {
        camera.position.x += (R() - 0.5) * view.shake * 0.8;
        camera.position.y += (R() - 0.5) * view.shake * 0.8;
        view.shake = Math.max(0, view.shake - dt * 1.5);
      }
      camera.lookAt(camNow.target);
      camera.updateMatrixWorld();
      view.flash = Math.max(0, view.flash - dt * 0.9);
      // focus band on the newest junction
      const fp = camNow.target.clone().setY(0).project(camera);
      const dist = camera.position.distanceTo(camNow.target);
      scene.fog.near = dist * 1.05; scene.fog.far = dist * 2.6;
      if (look === 'dusk') scene.fog.color.set(0xd9927a);
      post.set({ focus: 0.5 + fp.y * 0.5 - 0.03, band: 0.2, amount: low ? 0.8 : 1.3, flash: animate ? view.flash : 0 });
      if (!animate || shadowTick++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
      if (look === 'plain') renderer.render(scene, camera);
      else post.render(scene, camera);

      // life witness from the painted frame
      const frames = actors.map(({ a, p }) => stage.actor(a, p.root, p.height));
      witness.publish(frames, stage.depth([JX[0] + 6, 6]));
      // With reduced motion a line stays up until the player's next move (main.js advances it then).
      if (!reduced) dialogue.advance(dt * 1000);
      const line = dialogue.active;
      let anchor = null;
      if (line) {
        const sp = actors.find(({ a }) => a.id === line.speaker);
        if (sp) {
          const head = api.project(sp.p.root.position.x, sp.p.height * 1.05 + 0.2, sp.p.root.position.z);
          anchor = { x: head.x, y: head.y };
        }
      }
      bubble.draw(line, anchor, { width: canvas.clientWidth, height: canvas.clientHeight, top: 70, bottom: 120 });
      void banner;
    },
    // honk markers for the HUD (screen positions of honking cars)
    honks() {
      const out = [];
      for (const lane of lanes) for (const car of lane.cars) if (car.honk > 0.6) { const [x, z] = lane.pos(car.u); out.push(api.project(x, 2, z)); }
      return out.slice(0, 6);
    },
  };
  return api;
}
