// The faceted low-poly landscape under a pastel gradient sky. View only: it reads rules state, never writes it.
import * as THREE from './assets/three/three.module.js';
import { mergeGeometries } from './vendor/three/addons/utils/BufferGeometryUtils.js';

export const SX = 0.3;        // render units per metre along the course (the course is compressed, height is not)
export const TOUCHDOWN_MS = 1450;
export const ROLLOUT_MS = 600;
const FAR = 26000;
const STRIP_Z = -40;
const mix = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };

export const PAL = {
  skyTop: 0x8fa9e4, skyMid: 0xd7c3ee, skyLow: 0xffd2bd, sun: 0xffe7b0,
  eveTop: 0x6f6fb8, eveMid: 0xe7a6c4, eveLow: 0xffb48f,
  fields: [0x9fc890, 0xb7d99c, 0xe9d08a, 0xc7aede, 0xa9cf9c, 0xd7e2a0, 0x8fbf98, 0xf0dcae],
  plough: [0xb98b6e, 0xa87a60], slope: [0xe6b27e, 0xd99f72], village: 0xeadcc4,
  rock: [0xb9a8cf, 0xa896c4, 0xc9b6da], far: 0xb3a5d6,
  tree: [0x5e9e8a, 0x4f8f86, 0x6fae8c, 0x7bb88e], roof: [0xf08a6c, 0xe07a72, 0xa77bb5, 0xf2a66b], wall: [0xfff3e2, 0xf6e6d0],
  cream: 0xfff6e8, teal: 0x2f8f8a, coral: 0xff7d63, glass: 0x9fd4e8, skin: 0xf3c9a6, ink: 0x3b2f4a,
  cloud: 0xfffaf6, cloudShade: 0xf2d7e6, runway: 0xd6e8b6, mark: 0xfff8ea,
};

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const hash2 = (a, b) => hash(a * 57.3 + b * 131.9);
const mixColor = (c, k) => new THREE.Color(c).multiplyScalar(k);

function flatMat(color, extra = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
}

// ---------- models ----------
function wingGeometry(span, rootChord, tipChord, thick) {
  // A tapered wing slab from z=0 to z=span (one side), leading edge at +x.
  const r = rootChord / 2, t = tipChord / 2, h = thick / 2;
  const p = [
    [r, h, 0], [-r, h, 0], [-r, -h, 0], [r, -h, 0],
    [t + rootChord * 0.08, h * 0.5, span], [-t + rootChord * 0.08, h * 0.5, span], [-t + rootChord * 0.08, -h * 0.5, span], [t + rootChord * 0.08, -h * 0.5, span],
  ];
  const faces = [[0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5], [4, 5, 6, 7], [0, 3, 2, 1]];
  const pos = [];
  for (const [a, b, c, d] of faces) pos.push(...p[a], ...p[b], ...p[c], ...p[a], ...p[c], ...p[d]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Command signs: flat low-poly glyphs beside the glider that answer a press at once, before the next tick
// applies it. Chevrons ahead (faster) or behind (slower), a circling arrow (steeper), a wings-level bar
// (shallower). Each sign is a palette colour over a plum outline so it reads against sky and fields.
function makeGlyphs() {
  const group = new THREE.Group();
  // A sign is a palette-coloured face over a slightly larger plum outline.
  const sign = (face, outline, color) => {
    const g = new THREE.Group();
    const back = new THREE.Mesh(outline, new THREE.MeshBasicMaterial({ color: PAL.ink }));
    back.position.z = -2;
    g.add(back, new THREE.Mesh(face, new THREE.MeshBasicMaterial({ color })));
    return g;
  };
  const chevron = (w, h, t) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, h / 2); s.lineTo(-w / 2 + t, h / 2); s.lineTo(w / 2, 0);
    s.lineTo(-w / 2 + t, -h / 2); s.lineTo(-w / 2, -h / 2); s.lineTo(w / 2 - t, 0); s.closePath();
    return new THREE.ShapeGeometry(s);
  };
  const pair = (dir, color, x) => {
    const g = new THREE.Group();
    for (const k of [0, 1]) {
      const c = sign(chevron(46, 76, 22), chevron(60, 98, 34), color);
      c.position.x = x + dir * k * 46;
      c.rotation.z = dir > 0 ? 0 : Math.PI;
      g.add(c);
    }
    return g;
  };
  const faster = pair(1, PAL.teal, 170);
  const slower = pair(-1, PAL.coral, -190);
  // Circling arrow under the glider: an open ring with a head that points the way round.
  const steeper = new THREE.Group();
  const R0 = 64, start = Math.PI * 0.7, sweep = Math.PI * 1.45;
  const ring = sign(new THREE.RingGeometry(R0 - 10, R0 + 10, 28, 1, start, sweep),
    new THREE.RingGeometry(R0 - 17, R0 + 17, 28, 1, start - 0.08, sweep + 0.08), PAL.teal);
  const tri = (w, h) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
    return new THREE.ShapeGeometry(s);
  };
  const end = start + sweep;
  const head = sign(tri(54, 40), tri(78, 56), PAL.teal);
  head.position.set(Math.cos(end) * R0, Math.sin(end) * R0, 0);
  head.rotation.z = end;
  steeper.add(ring, head);
  steeper.position.y = -175;
  // Wings-level bar under the glider.
  const shallower = new THREE.Group();
  shallower.add(sign(new THREE.PlaneGeometry(190, 20), new THREE.PlaneGeometry(204, 34), PAL.cream),
    sign(new THREE.CircleGeometry(20, 8), new THREE.CircleGeometry(28, 8), PAL.cream));
  shallower.position.y = -150;
  const kinds = { faster, slower, steeper, shallower };
  for (const g of Object.values(kinds)) { g.visible = false; group.add(g); }
  return { group, kinds };
}

export function makeGlider({ body = PAL.cream, trim = PAL.teal, cap = PAL.teal, winglets = false } = {}) {
  const g = new THREE.Group();
  const mBody = flatMat(body);
  const mTrim = flatMat(trim);
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 1.2, 78, 6, 1), mBody);
  fus.rotation.z = Math.PI / 2;
  fus.position.x = -12;
  g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(4.2, 16, 6), mBody);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 35;
  g.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(5, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: PAL.glass, flatShading: true, transparent: true, opacity: 0.72 }));
  canopy.scale.set(winglets ? 3.1 : 2.6, winglets ? 1.4 : 1.1, 0.95);
  canopy.position.set(20, 3, 0);
  g.add(canopy);
  const pilot = new THREE.Group();
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 0), flatMat(PAL.skin));
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, 1.6, 6), flatMat(cap));
  hat.position.y = 1.6;
  pilot.add(head, hat);
  pilot.position.set(19, 4.2, 0);
  g.add(pilot);
  const span = winglets ? 68 : 78;
  for (const side of [1, -1]) {
    const wing = new THREE.Mesh(wingGeometry(span, 12, 5, 1.6), mBody);
    wing.position.set(9, 2, 0);
    wing.scale.z = side;
    wing.rotation.x = side * -0.05;
    g.add(wing);
    const tip = new THREE.Mesh(winglets ? wingGeometry(23, 5, 2, 1.5) : new THREE.BoxGeometry(6.5, 1.9, 9), mTrim);
    tip.position.set(9.6, 2 + span * 0.05, side * (winglets ? span : 74));
    tip.scale.z = side;
    tip.rotation.x = side * (winglets ? -0.85 : -0.05);
    g.add(tip);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 14), mTrim);
    stripe.position.set(4, 2.2, side * 50);
    g.add(stripe);
  }
  const fin = new THREE.Mesh(wingGeometry(winglets ? 21 : 15, winglets ? 16 : 11, 5, 1.2), mTrim);
  fin.rotation.x = -Math.PI / 2;
  fin.position.set(-48, 1, 0);
  g.add(fin);
  for (const side of [1, -1]) {
    const tp = new THREE.Mesh(wingGeometry(15, 7, 4, 1), mBody);
    tp.position.set(-49, winglets ? 3 : 16, 0);
    tp.scale.z = side;
    g.add(tp);
  }
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 2.8, 8), flatMat(PAL.ink));
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(2, -5, 0);
  g.add(wheel);
  g.rotation.order = 'YZX';
  g.userData.pilot = pilot;
  return g;
}

function makeHawk() {
  const g = new THREE.Group();
  const m = flatMat(0x8d5d48);
  const light = flatMat(0xe8c9a2);
  const body = new THREE.Mesh(new THREE.ConeGeometry(2.2, 14, 5), light);
  body.rotation.z = -Math.PI / 2;
  g.add(body);
  const wings = [];
  for (const side of [1, -1]) {
    const geo = new THREE.BufferGeometry();
    // Both faces are real triangles so every material in the scene shares one shader program.
    const tri = [4, 0, 0, -4, 0, 0, -2, 0, 24 * side, 4, 0, 0, -2, 0, 24 * side, 2, 0, 18 * side];
    const back = [];
    for (let i = 0; i < tri.length; i += 9) back.push(...tri.slice(i, i + 3), ...tri.slice(i + 6, i + 9), ...tri.slice(i + 3, i + 6));
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...tri, ...back], 3));
    geo.computeVertexNormals();
    const w = new THREE.Mesh(geo, m);
    g.add(w);
    wings.push(w);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(3, 6, 3), m);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -9;
  g.add(tail);
  g.userData.wings = wings;
  g.scale.setScalar(1.6);
  g.rotation.order = 'YZX';
  return g;
}

function makeTowPlane() {
  const g = new THREE.Group();
  const m = flatMat(0xffc56b);
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(6, 3, 46, 6), m);
  fus.rotation.z = Math.PI / 2;
  g.add(fus);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 92), flatMat(0xfff1d6));
  wing.position.set(4, 5, 0);
  g.add(wing);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 1.5), flatMat(PAL.coral));
  fin.position.set(-20, 7, 0);
  g.add(fin);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(1, 22, 2.5), flatMat(PAL.ink));
  prop.position.x = 25;
  g.add(prop);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(2.8, 0), flatMat(PAL.skin));
  head.position.set(6, 7.5, 0);
  g.add(head);
  g.userData.prop = prop;
  g.rotation.order = 'YZX';
  return g;
}

function makePerson(shirt, hat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 20, 6), flatMat(shirt));
  body.position.y = 10;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(5.2, 0), flatMat(PAL.skin));
  head.position.y = 26;
  g.add(body, head);
  if (hat) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(4, 8.5, 3.5, 6), flatMat(hat));
    h.position.y = 31;
    g.add(h);
  }
  const arms = [];
  for (const side of [1, -1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 13, 2.6), flatMat(shirt));
    arm.geometry.translate(0, 6.5, 0);
    arm.position.set(0, 17, side * 6.5);
    arm.rotation.x = side * 0.25;
    g.add(arm);
    arms.push(arm);
  }
  g.userData.arms = arms;
  g.scale.setScalar(2);
  return g;
}

function cloudBlob(rng) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i);
    if (y < -0.18) y = -0.18;
    p.setXYZ(i, p.getX(i) * (1 + (rng() - 0.5) * 0.18), y, p.getZ(i) * (1 + (rng() - 0.5) * 0.18));
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- the world ----------
function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software/i.test(name);
  } catch { return false; }
}

export function createWorld(canvas, rules) {
  // The WebGL context is created on the first frame after the page has settled: creating it and compiling
  // shaders can block the page for seconds on software GL (headless checks, old laptops). Software GL also
  // gets no MSAA and a smaller backbuffer so frames stay live.
  let renderer = null;
  let soft = false;
  const displayRatio = () => Math.min(devicePixelRatio, 3);
  const renderRatio = () => soft ? 0.6 : displayRatio();
  function makeRenderer() {
    const q = new URLSearchParams(location.search).get('gfx');
    soft = q === 'low' || (q !== 'high' && softwareGL());
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !soft && displayRatio() < 3, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(renderRatio());
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // No synchronous shader status queries: they stall the page on software GL.
    renderer.debug.checkShaderErrors = false;
    renderer.setSize(width, heightPx, false);
    // Compile the command signs' shaders now, so the first press does not stall a frame.
    for (const g of Object.values(glyphs.kinds)) g.visible = true;
    renderer.compile(scene, camera);
    for (const g of Object.values(glyphs.kinds)) g.visible = false;
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 20, FAR * 1.2);
  const fog = new THREE.Fog(PAL.skyLow, 2600, 9800);
  scene.fog = fog;

  // Sky: a banded pastel gradient on a plain 2D canvas behind the transparent WebGL canvas (no extra shader
  // on software GL). It repaints only when the light moves a step or the stage changes size.
  const skyTop = new THREE.Color(PAL.skyTop), skyMid = new THREE.Color(PAL.skyMid), skyLow = new THREE.Color(PAL.skyLow);
  const stageEl = canvas.parentElement;
  const skyPaint = document.createElement('canvas');
  skyPaint.className = 'skyPaint';
  skyPaint.setAttribute('aria-hidden', 'true');
  stageEl.insertBefore(skyPaint, canvas);
  const skyCtx = skyPaint.getContext('2d');
  let skyKey = '';
  function paintSky(late) {
    const w = Math.max(1, Math.round(stageEl.clientWidth * displayRatio()));
    const h = Math.max(1, Math.round(stageEl.clientHeight * displayRatio()));
    const key = `${late.toFixed(2)} ${w}x${h}`;
    if (key === skyKey) return;
    skyKey = key;
    if (skyPaint.width !== w || skyPaint.height !== h) { skyPaint.width = w; skyPaint.height = h; }
    const N = 14;
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1);
      const c = u < 0.55 ? skyTop.clone().lerp(skyMid, u / 0.55) : skyMid.clone().lerp(skyLow, (u - 0.55) / 0.45);
      skyCtx.fillStyle = `#${c.getHexString()}`;
      const y0 = Math.floor(k / N * h), y1 = Math.ceil((k + 1) / N * h);
      skyCtx.fillRect(0, y0, w, y1 - y0);
    }
    // The sun sits higher at midday and lower toward dusk; stops are shares of the farthest-corner radius.
    const cx = (0.18 + 0.10 * late) * w, cy = (0.30 + 0.30 * late) * h;
    const r = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 0.16;
    const glow = skyCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    glow.addColorStop(0, 'rgba(255, 231, 176, 0.95)');
    glow.addColorStop(0.1375, 'rgba(255, 231, 176, 0.95)');
    glow.addColorStop(0.14375, 'rgba(255, 214, 160, 0.45)');
    glow.addColorStop(0.4375, 'rgba(255, 214, 160, 0.45)');
    glow.addColorStop(1, 'rgba(255, 214, 160, 0)');
    skyCtx.fillStyle = glow;
    skyCtx.fillRect(0, 0, w, h);
  }

  const hemi = new THREE.HemisphereLight(0xefe2ff, 0xd2b08e, 1.35);
  const sun = new THREE.DirectionalLight(0xfff0d6, 1.9);
  sun.position.set(-1400, 2600, 1800);
  scene.add(hemi, sun, sun.target);

  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);
  const props = new THREE.Group();
  scene.add(props);

  const player = makeGlider();
  const rival = makeGlider({ trim: PAL.coral, cap: PAL.coral, body: 0xfff1ea, winglets: true });
  const playerBounds = new THREE.Box3().setFromObject(player);
  // Aircraft are drawn larger than life so they read at cross-country camera distance.
  player.scale.setScalar(2.2);
  rival.scale.setScalar(2.2);
  scene.add(player, rival);
  const glyphs = makeGlyphs();
  scene.add(glyphs.group);
  const tow = makeTowPlane();
  tow.scale.setScalar(2.2);
  scene.add(tow);
  const hawks = [makeHawk(), makeHawk()];
  hawks.forEach((h) => { h.scale.setScalar(2.6); scene.add(h); });
  const crew = [makePerson(0x7aa6d8, 0xf2c14e), makePerson(PAL.coral, null)];
  crew.forEach((c) => scene.add(c));
  const crewBounds = new THREE.Box3(new THREE.Vector3(-24, 0, -14), new THREE.Vector3(24, 42, 14));
  const landingShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({ color: PAL.ink, transparent: true, opacity: 0, depthWrite: false }));
  landingShadow.rotation.x = -Math.PI / 2;
  landingShadow.visible = false;
  scene.add(landingShadow);
  const farmer = makePerson(0x8fbf6a, 0xe9c46a);
  farmer.visible = false;
  scene.add(farmer);

  // Climb sparkles (rising motes) and speed streaks share one instanced mesh of tiny flat-shaded boxes.
  const MOTES = 70;
  const STREAKS = 26;
  const sparkMat = new THREE.MeshLambertMaterial({ color: 0xfff2c4, emissive: 0xfff2c4, emissiveIntensity: 0.7, flatShading: true });
  const sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), sparkMat, MOTES + STREAKS);
  const moteSeed = Array.from({ length: MOTES }, (_, i) => [hash(i), hash(i + 99), hash(i + 199)]);
  for (let i = 0; i < MOTES + STREAKS; i++) sparks.setColorAt(i, new THREE.Color(i < MOTES ? 0xfff2c4 : 0xffffff));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sparkM = new THREE.Matrix4();
  const sparkQ = new THREE.Quaternion();
  const sparkP = new THREE.Vector3();
  const sparkS = new THREE.Vector3();

  const clouds = new Map();
  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  const decor = new THREE.Group();
  scene.add(decor);
  let built = null;
  let fresh = false;
  let groundFn = () => 0;

  function buildDay(S) {
    const key = `${S.day}:${S.seed}:${S.goal}`;
    if (built === key) return;
    built = key;
    fresh = true;
    for (const g of [terrainGroup, props, decor]) {
      for (const child of [...g.children]) {
        g.remove(child);
        child.traverse?.((o) => { o.geometry?.dispose(); });
      }
    }
    for (const c of clouds.values()) cloudGroup.remove(c.group);
    clouds.clear();
    const T = S.terrain;
    groundFn = (x) => rules.ground(T, x);
    const destinationElevation = groundFn(S.goal);
    const x0 = -5000, x1 = S.goal + 8000, step = 250;
    const zs = [1300, 1000, 760, 560, 400, 260, 140, 60, 0, -70, -160, -280, -430, -620, -850, -1120, -1450, -1850, -2320, -2880, -3550, -4350, -5300, -6400, -7700];
    const near = (x) => S.sources.find((s) => Math.abs(s.x - x) < 520);
    const height = (x, z) => {
      const base = groundFn(x);
      const far = Math.max(0, -z) / 7700;
      const fore = Math.max(0, z) / 1300;
      const roll = Math.sin(x / 1700 + z / 900) * 60 + Math.sin(x / 640 - z / 380) * 26;
      const hills = Math.pow(far, 1.15) * (650 + 420 * Math.sin(x / 4100 + 1.3) + 260 * Math.sin(x / 1500 - z / 2000));
      const slope = base * (1 - 0.35 * far) + roll * Math.min(1, Math.abs(z) / 180) + hills - fore * 90;
      // Level the destination clearing under the strip and crew, with a slope back into the valley.
      const clearing = (1 - smooth((Math.abs(x - S.goal) - 650) / 500)) * (1 - smooth((Math.abs(z) - 180) / 220));
      return mix(slope, destinationElevation, clearing);
    };
    const cols = Math.ceil((x1 - x0) / step);
    const vx = (i, j) => x0 + i * step + (zs[j] === 0 ? 0 : (hash2(i, j) - 0.5) * step * 0.55);
    const vz = (i, j) => zs[j] + (zs[j] === 0 ? 0 : (hash2(j, i) - 0.5) * Math.min(90, Math.abs(zs[j] - (zs[j + 1] ?? zs[j])) * 0.4));
    const P = [];
    for (let i = 0; i <= cols; i++) {
      P.push(zs.map((z, j) => {
        const x = vx(i, j);
        const zz = vz(i, j);
        return [x * SX, height(x, zz), zz, x];
      }));
    }
    const c = new THREE.Color();
    const faceColor = (x, z, h, k) => {
      const s = near(x);
      const patch = Math.floor(x / 1300) * 31 + Math.floor((z + 40) / 420) * 17;
      let base = PAL.fields[Math.floor(hash(patch) * PAL.fields.length)];
      if (s && z < 80 && z > -700) {
        if (s.kind === 'field') base = PAL.plough[Math.floor(hash(patch + 3) * 2)];
        else if (s.kind === 'slope') base = PAL.slope[Math.floor(hash(patch + 5) * 2)];
        else base = hash(patch + 9) < 0.6 ? PAL.village : base;
      }
      if (z < -2300) base = PAL.rock[Math.floor(hash(patch + 7) * 3)];
      if (h - groundFn(x) > 520 && z < -1400) base = 0xe8e2f2;
      if (Math.abs(x - S.goal) < 1300 && z > -500 && z < 400) base = PAL.fields[1];
      c.set(base).multiplyScalar(0.92 + 0.14 * k);
      return c;
    };
    // The strip is cut into 4 km chunks so the camera only draws what it can see.
    const CH = 16;
    const landMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    for (let i0 = 0; i0 < cols; i0 += CH) {
      const pos = [];
      const col = [];
      for (let i = i0; i < Math.min(cols, i0 + CH); i++) {
        for (let j = 0; j < zs.length - 1; j++) {
          const a = P[i][j], b = P[i + 1][j], d = P[i][j + 1], e = P[i + 1][j + 1];
          const flip = hash2(i * 3, j * 7) > 0.5;
          const tris = flip ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]];
          tris.forEach((tri, n) => {
            const mx = (tri[0][3] + tri[1][3] + tri[2][3]) / 3;
            const mz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
            const mh = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
            const fc = faceColor(mx, mz, mh, hash2(i * 2 + n, j * 5));
            for (const v of tri) { pos.push(v[0], v[1], v[2]); col.push(fc.r, fc.g, fc.b); }
          });
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      terrainGroup.add(new THREE.Mesh(geo, landMat));
    }
    const chunkOf = (x) => Math.floor((x - x0) / (CH * step));
    const byChunk = (items) => {
      const m = new Map();
      for (const it of items) { const k = chunkOf(it[0]); if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
      return [...m.values()];
    };

    // Trees in clumps, houses in villages, two airfields.
    const treeGeo = new THREE.ConeGeometry(14, 46, 5);
    treeGeo.translate(0, 21, 0);
    const trees = [];
    for (let n = 0; n < 2600 && trees.length < 1100; n++) {
      const x = x0 + hash(n * 1.37) * (x1 - x0);
      const z = -1500 + hash(n * 2.11) * 2600;
      if (Math.abs(z) < 90 || hash(Math.floor(x / 900) * 13 + Math.floor(z / 300)) > 0.33) continue;
      if (Math.abs(x) < 1200 || Math.abs(x - S.goal) < 1500) continue;
      trees.push([x, z]);
    }
    const treeMat = new THREE.MeshLambertMaterial({ flatShading: true });
    const m4 = new THREE.Matrix4();
    let treeN = 0;
    for (const group of byChunk(trees)) {
      const mesh = new THREE.InstancedMesh(treeGeo, treeMat, group.length);
      group.forEach(([x, z], k) => {
        const n = treeN++;
        const s = 0.7 + hash(n + 0.5) * 0.8;
        m4.compose(new THREE.Vector3(x * SX, height(x, z) - 3, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(n) * 6),
          new THREE.Vector3(s, s * (0.8 + hash(n + 3) * 0.6), s));
        mesh.setMatrixAt(k, m4);
        mesh.setColorAt(k, new THREE.Color(PAL.tree[n % PAL.tree.length]));
      });
      mesh.computeBoundingSphere();
      props.add(mesh);
    }

    const houses = [];
    for (const s of S.sources.filter((q) => q.kind === 'village')) {
      for (let k = 0; k < 14; k++) houses.push([s.x + (hash(s.x + k) - 0.5) * 900, -120 - hash(s.x * 2 + k) * 520, k]);
    }
    for (const fx of [0, S.goal]) for (let k = 0; k < 6; k++) houses.push([fx + (hash(fx + k * 7) - 0.5) * 1600, -260 - hash(fx + k) * 300, k]);
    const wallGeo = new THREE.BoxGeometry(26, 20, 22);
    wallGeo.translate(0, 10, 0);
    const roofGeo = new THREE.ConeGeometry(21, 16, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 28, 0);
    const wallMat = new THREE.MeshLambertMaterial({ flatShading: true });
    const roofMat = new THREE.MeshLambertMaterial({ flatShading: true });
    let houseN = 0;
    for (const group of byChunk(houses)) {
      const walls = new THREE.InstancedMesh(wallGeo, wallMat, group.length);
      const roofs = new THREE.InstancedMesh(roofGeo, roofMat, group.length);
      group.forEach(([x, z, k], i) => {
        const n = houseN++;
        const s = 0.8 + hash(n + 0.25) * 0.6;
        m4.compose(new THREE.Vector3(x * SX, height(x, z) - 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(n * 3) * 1.4),
          new THREE.Vector3(s, s, s));
        walls.setMatrixAt(i, m4);
        roofs.setMatrixAt(i, m4);
        walls.setColorAt(i, new THREE.Color(PAL.wall[k % 2]));
        roofs.setColorAt(i, new THREE.Color(PAL.roof[(n + k) % PAL.roof.length]));
      });
      walls.computeBoundingSphere();
      roofs.computeBoundingSphere();
      props.add(walls, roofs);
    }

    for (const fx of [0, S.goal]) {
      const y = groundFn(fx);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1000 * SX, 3, 90), flatMat(PAL.runway));
      strip.position.set(fx * SX, y + 1, STRIP_Z);
      props.add(strip);
      for (let k = -4; k <= 4; k++) {
        const mark = new THREE.Mesh(new THREE.BoxGeometry(14, 3.4, 5), flatMat(PAL.mark));
        mark.position.set(fx * SX + k * 30, y + 1.2, STRIP_Z);
        props.add(mark);
      }
      const hangar = new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 90, 6, 1, false, 0, Math.PI), flatMat(0xf4efe6));
      hangar.rotation.set(0, 0, Math.PI / 2);
      hangar.rotation.order = 'ZYX';
      hangar.position.set(fx * SX - 120, y, -170);
      props.add(hangar);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 60, 5), flatMat(0xffffff));
      pole.position.set(fx * SX + 140, y + 30, -110);
      const sock = new THREE.Mesh(new THREE.ConeGeometry(6, 26, 6, 1, true), flatMat(0xff8a5b));
      sock.rotation.z = (S.wind >= 0 ? -1 : 1) * Math.PI / 2;
      sock.position.set(fx * SX + 140 + (S.wind >= 0 ? 13 : -13), y + 56, -110);
      props.add(pole, sock);
      if (fx === S.goal) {
        const trailer = new THREE.Mesh(new THREE.BoxGeometry(70, 16, 14), flatMat(0xffffff));
        trailer.position.set(fx * SX + 60, y + 12, -150);
        props.add(trailer);
      }
    }
    crew.forEach((p, n) => { p.position.set(S.goal * SX + 105 + n * 36, destinationElevation, 72 + n * 15); p.rotation.y = -0.4; });

    // Decorative high cloud bands far behind the course (no thermal under them).
    const rng = mulberry(S.seed * 7 + S.day);
    const decorMat = new THREE.MeshLambertMaterial({ color: 0xfff4f6, emissive: 0xd9c4e2, emissiveIntensity: 0.5, flatShading: true, transparent: true, opacity: 0.8 });
    for (let n = 0; n < 26; n++) {
      const blob = cloudBlob(rng);
      const parts = [];
      for (let k = 0; k < 4; k++) {
        const g = blob.clone();
        g.scale(160 + rng() * 120, 70 + rng() * 40, 90);
        g.translate((k - 1.5) * 150, rng() * 30, rng() * 40);
        parts.push(g);
      }
      const mesh = new THREE.Mesh(mergeGeometries(parts), decorMat);
      mesh.position.set((x0 + rng() * (x1 - x0)) * SX, 2600 + rng() * 900, -9000 - rng() * 5000);
      decor.add(mesh);
    }
  }

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cloudFor(c, base) {
    let entry = clouds.get(c.id);
    if (!entry) {
      const rng = mulberry(c.id * 977 + 3);
      const group = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: PAL.cloud, emissive: 0xc9b2d6, emissiveIntensity: 0.55, flatShading: true, transparent: true, opacity: 1 });
      const blobs = 6 + Math.floor(rng() * 4);
      const parts = [];
      for (let k = 0; k < blobs; k++) {
        const g = cloudBlob(rng);
        const u = k / (blobs - 1) - 0.5;
        const s = 1 - Math.abs(u) * 1.1;
        const sy = 60 + 90 * s + rng() * 40;
        g.scale(70 + 60 * s + rng() * 30, sy, 70 + 50 * s + rng() * 30);
        g.translate(u * 260 + (rng() - 0.5) * 30, sy * 0.18, (rng() - 0.5) * 120);
        parts.push(g);
      }
      group.add(new THREE.Mesh(mergeGeometries(parts), mat));
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 10), new THREE.MeshLambertMaterial({
        color: 0x000000, emissive: 0x4a3a66, flatShading: true, transparent: true, opacity: 0.13, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 2;
      cloudGroup.add(group, shadow);
      entry = { group, shadow, mat, grow: fresh ? 1 : 0 };
      clouds.set(c.id, entry);
    }
    entry.seen = base;
    return entry;
  }

  // ---------- per-frame ----------
  const tmp = new THREE.Vector3();
  const camPos = new THREE.Vector3(0, 900, 2400);
  const camLook = new THREE.Vector3(0, 700, 0);
  let shake = 0;
  let width = 1;
  let heightPx = 1;
  let portrait = false;
  let openingShift = 0;
  let arrivalStart = null;
  const arrivalPosition = new THREE.Vector3();
  const arrivalLook = new THREE.Vector3();

  function resize() {
    width = canvas.clientWidth || innerWidth;
    heightPx = canvas.clientHeight || innerHeight;
    renderer?.setDrawingBufferSize(width, heightPx, renderRatio());
    camera.aspect = width / heightPx;
    portrait = camera.aspect < 0.9;
    camera.fov = portrait ? 58 : 38;
    camera.updateProjectionMatrix();
  }

  function placeGlider(model, g, now, roll) {
    model.position.set(g.rx, g.h, g.rz);
    model.rotation.y = g.yaw;
    model.rotation.z = g.pitch;
    model.rotation.x = roll;
  }

  function homeArrival(me, S, age) {
    if (!arrivalStart) {
      arrivalStart = { ...me };
      arrivalPosition.copy(camPos);
      arrivalLook.copy(camLook);
    }
    const home = S.goal * SX;
    const ground = groundFn(S.goal);
    const approach = Math.min(1, age / TOUCHDOWN_MS);
    const settle = Math.min(1, Math.max(0, age - TOUCHDOWN_MS) / ROLLOUT_MS);
    const flare = smooth((approach - 0.73) / 0.27);
    const level = smooth(approach / 0.6);
    // The rules finish at the arrival gate. The view carries that flight down to the runway.
    const rollOut = 1 - (1 - settle) ** 2;
    const h = mix(arrivalStart.h, ground + 20, smooth(approach));
    const rx = mix(arrivalStart.rx, home + 16, approach) + 27 * rollOut;
    const rz = mix(arrivalStart.rz, STRIP_Z, level);
    const roll = mix(arrivalStart.roll, 0, level);
    const yaw = mix(arrivalStart.yaw, 0, level);
    const pitch = mix(arrivalStart.pitch, -0.22, smooth(approach / 0.28)) * (1 - flare) + 0.06 * flare * (1 - settle);
    const shadow = Math.min(1, (h - ground) / 420);
    landingShadow.visible = true;
    landingShadow.position.set(rx, ground + 3.1, STRIP_Z);
    landingShadow.scale.set(mix(33, 67, shadow), mix(17, 35, shadow), 1);
    landingShadow.material.opacity = (1 - shadow) * 0.28;
    return { ...me, rx, rz, h, roll, pitch, yaw };
  }

  // view: { me, rival, S, t, dayF, climbing, speed, events }
  function frame(view, now, dt) {
    const { S } = view;
    // Reduced motion: the world is a still picture. Ambient life follows flight time, not the wall clock,
    // and every easing snaps, so redrawing an unchanged state gives the same picture.
    const reduced = Boolean(view.reduced);
    const tm = reduced ? view.clock : now;
    // Before take-off (and for a reset) the picture settles at once, so it never depends on page history.
    const snap = reduced || Boolean(view.snap);
    const ease = (ms) => (snap ? 1 : Math.min(1, dt / ms));
    buildDay(S);
    const late = Math.max(0, Math.min(1, 1 - (S.tEnd - view.t) / (S.tEnd * 0.45)));
    const eve = late * late;
    skyTop.set(PAL.skyTop).lerp(new THREE.Color(PAL.eveTop), eve);
    skyMid.set(PAL.skyMid).lerp(new THREE.Color(PAL.eveMid), eve);
    skyLow.set(PAL.skyLow).lerp(new THREE.Color(PAL.eveLow), eve);
    fog.color.copy(skyLow);
    paintSky(eve);
    const sunEl = 0.62 - 0.55 * late;
    sun.position.set(-1600, 600 + 2400 * sunEl, -1400 + 2600 * (1 - late));
    sun.color.set(0xfff0d6).lerp(new THREE.Color(0xffb08a), eve);
    hemi.color.set(0xefe2ff).lerp(new THREE.Color(0xf3c0d8), eve);

    const arriving = view.arrivalMs !== null;
    const touchdown = arriving && view.arrivalMs >= TOUCHDOWN_MS;
    if (!arriving) {
      arrivalStart = null;
      landingShadow.visible = false;
    }
    const me = arriving ? homeArrival(view.me, S, view.arrivalMs) : view.me;
    placeGlider(player, me, tm, me.roll);
    player.visible = true;
    const pilot = player.userData.pilot;
    pilot.rotation.z = Math.sin(tm / 900) * 0.15 + (view.pose === 'celebrate' ? Math.sin(tm / 90) * 0.4 : 0);
    pilot.position.y = 4.2 + (view.pose === 'fail' ? -1.2 : 0);
    const rv = view.rival;
    rival.visible = rv.visible;
    if (rv.visible) placeGlider(rival, rv, tm, rv.roll);

    // Tow plane at the start: climbs away after release.
    const sinceStart = view.elapsed;
    tow.visible = sinceStart < 14000;
    if (tow.visible) {
      const k = sinceStart / 1000;
      tow.position.set(me.rx + 260 + k * 70, me.h + 40 + k * k * 4.5, -60 - k * 30);
      tow.rotation.y = 0.25;
      tow.rotation.x = -0.3 * Math.min(1, k / 3);
      tow.rotation.z = 0.08;
      tow.userData.prop.rotation.x = tm / 18;
    }

    // Clouds from the rules' visible list.
    const list = rules.visibleClouds(S);
    const stamp = now;
    for (const c of list) {
      const e = cloudFor(c, stamp);
      const u = c.age / c.L;
      const target = c.stage === 'growing' ? 0.35 + 0.65 * Math.min(1, (u - 0.12) / 0.23) : c.stage === 'mature' ? 1 : Math.max(0.35, 1 - (u - 0.8) * 1.6);
      e.grow += (target - e.grow) * ease(600);
      const width = 0.55 + 0.32 * c.size;
      e.group.scale.set(width * (0.8 + 0.2 * e.grow), (0.5 + 0.5 * c.size / 3) * e.grow, width);
      e.group.position.set(c.x * SX, S.cloudbase + 10, -20);
      e.mat.opacity = c.stage === 'decaying' ? Math.max(0.35, 1 - (u - 0.8) * 1.4) : 1;
      e.mat.color.set(c.stage === 'decaying' ? 0xeee6ee : PAL.cloud);
      const gy = Math.max(groundFn(c.x), groundFn(c.x - 300), groundFn(c.x + 300));
      e.shadow.position.set(c.x * SX + 40, gy + 26, -30);
      e.shadow.scale.set(150 * width * e.grow, 230 * width * e.grow, 1);
      e.shadow.material.opacity = 0.13 * e.mat.opacity * e.grow;
    }
    for (const [id, e] of clouds) {
      if (e.seen !== stamp) {
        e.grow -= snap ? 1 : dt / 900;
        e.group.scale.multiplyScalar(0.98);
        if (e.grow <= 0) { cloudGroup.remove(e.group, e.shadow); clouds.delete(id); }
      }
    }

    // Hawks circle in the strongest marked thermal near the glider.
    const birdCloud = list.filter((c) => c.birds).sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx))[0];
    hawks.forEach((hk, n) => {
      hk.visible = Boolean(birdCloud);
      if (!birdCloud) return;
      const a = tm / 2600 + n * Math.PI;
      const cy = Math.min(S.cloudbase - 180, Math.max(groundFn(birdCloud.x) + 260, me.h + 60 + n * 50));
      hk.position.set(birdCloud.x * SX + Math.sin(a) * 90, cy + Math.sin(tm / 700 + n) * 8, Math.cos(a) * 160);
      hk.rotation.y = a + Math.PI / 2;
      hk.rotation.x = -0.5;
      const flap = Math.sin(tm / 160 + n) * 0.25;
      hk.userData.wings.forEach((w, i) => { w.rotation.x = (i ? -1 : 1) * flap; });
    });
    hawks.cloud = birdCloud;

    // Crew wave when the glider is close to home or has landed there.
    const homeNear = Math.abs(S.goal - S.x) < 4000 || arriving;
    crew.forEach((p, n) => {
      p.visible = homeNear;
      const greet = touchdown ? (reduced ? 1 : smooth((view.arrivalMs - TOUCHDOWN_MS) / 180)) : 0;
      const wave = reduced ? 0 : Math.sin(tm / 125 + n) * 0.3;
      p.userData.arms[0].rotation.z = greet * (0.86 + wave);
      p.userData.arms[1].rotation.x = -0.25 - 2.55 * greet;
    });
    farmer.visible = S.status === 'lost' && S.ending === 'landout';
    if (farmer.visible) {
      farmer.position.set(me.rx + 80, groundFn(S.x + 80 / SX) - 2, 0);
      farmer.rotation.y = 2.6;
      farmer.userData.arms[0].rotation.x = 0.4 + Math.sin(tm / 200) * 0.8;
    }

    // Motes rise when the air is going up; streaks rush past at high speed.
    const lift = view.landed ? 0 : Math.max(0, view.netto);
    const moteSize = Math.min(1, lift / 2.5) * (reduced ? 0.5 : 1) * 7;
    for (let i = 0; i < MOTES; i++) {
      const [a, b, c] = moteSeed[i];
      const cyc = ((tm / (2600 - lift * 300) + a) % 1);
      const ang = b * 6.28 + tm / 1400;
      sparkP.set((view.me.cx ?? me.rx) + Math.cos(ang) * (60 + c * 160), me.h - 160 + cyc * 380, Math.sin(ang) * (60 + c * 160));
      const k = moteSize * Math.sin(Math.PI * cyc);
      sparkS.set(k, k, k);
      sparks.setMatrixAt(i, sparkM.compose(sparkP, sparkQ, sparkS));
    }
    const fast = view.landed || reduced ? 0 : Math.max(0, (view.speed - 120) / 60);
    for (let i = 0; i < STREAKS; i++) {
      const a = hash(i), b = hash(i + 50), c = hash(i + 90);
      const run = ((tm / 260 + a) % 1);
      sparkP.set(me.rx + 600 - run * 1300, me.h - 140 + b * 280, me.rz - 300 + c * 700);
      sparkS.set(fast ? 60 + fast * 80 : 0, fast ? 1.6 : 0, fast ? 1.6 : 0);
      sparks.setMatrixAt(MOTES + i, sparkM.compose(sparkP, sparkQ, sparkS));
    }
    sparks.instanceMatrix.needsUpdate = true;

    // The command sign for the latest press: it pops in at once and fades after about a second; with
    // reduced motion it simply stands still until the next picture.
    const gl = view.glyph;
    for (const [id, g] of Object.entries(glyphs.kinds)) g.visible = Boolean(gl) && gl.id === id && !view.landed;
    if (gl && !view.landed) {
      const age = gl.age;
      const pop = reduced ? 1 : age < 220 ? 0.45 + 0.55 * Math.sin((age / 220) * Math.PI / 2) * 1.08 : age > 900 ? Math.max(0, 1 - (age - 900) / 220) : 1;
      const drift = reduced ? 0 : Math.min(1, age / 900) * 36;
      const dir = gl.id === 'slower' ? -1 : gl.id === 'faster' ? 1 : 0;
      glyphs.group.position.set(me.rx + dir * drift, me.h + 30, me.rz + 40);
      glyphs.group.scale.setScalar(Math.max(0.001, pop) * (portrait ? 1.35 : 1));
    }
    // Camera: behind and beside, leading the glider, keeping the ground in frame.
    const ground = groundFn(S.x);
    if (arriving) {
      const home = S.goal * SX;
      const field = groundFn(S.goal);
      const air = me.h - field;
      const pan = smooth(view.arrivalMs / TOUCHDOWN_MS);
      camPos.lerpVectors(arrivalPosition, tmp.set(home - (portrait ? 100 : 220), field + 240 + air * 0.7, portrait ? 1060 : 820), pan);
      camLook.lerpVectors(arrivalLook, tmp.set(home + (portrait ? 36 : 122), field + 52 + air * 0.45, STRIP_Z), pan);
    } else {
      const lead = portrait ? 260 : 520;
      // Frame the glider between the ground below it and the cloud base above it: both are the game.
      const floor = Math.max(ground, me.h - (portrait ? 900 : 700));
      const lookY = floor + (S.cloudbase - floor) * (portrait ? 0.5 : 0.46);
      camLook.lerp(tmp.set(me.cx + lead, lookY, -200), ease(380));
      const back = portrait ? 3300 : 2500;
      camPos.lerp(tmp.set(camLook.x - (portrait ? 420 : 820), camLook.y + (portrait ? 420 : 330), back), ease(380));
      if (view.landed) camPos.lerp(tmp.set(me.rx - 260, ground + 220, 900), ease(900));
    }
    openingShift += ((view.briefing ? 1 : 0) - openingShift) * ease(230);
    if (openingShift > 0.001) {
      camera.setViewOffset(width, heightPx, -width * (portrait ? 0.14 : 0.29) * openingShift,
        heightPx * (portrait ? 0.16 : 0) * openingShift, width, heightPx);
    } else if (camera.view?.enabled) camera.clearViewOffset();
    camera.position.copy(camPos);
    if (shake > 0 && !reduced) {
      camera.position.x += (Math.random() - 0.5) * shake * 22;
      camera.position.y += (Math.random() - 0.5) * shake * 22;
      shake = Math.max(0, shake - dt / 450);
    }
    camera.lookAt(view.landed && !arriving ? tmp.set(me.rx + 40, ground + 30, me.rz) : camLook);
    // The first draw compiles shaders; on software GL that blocks the page, so it waits until the page has settled.
    if (!renderer && performance.now() > 900) makeRenderer();
    if (!renderer) return;
    renderer.render(scene, camera);
    fresh = false;
  }

  function project(x, y, z) {
    tmp.set(x, y, z).project(camera);
    return { x: (tmp.x + 1) * width / 2, y: (1 - tmp.y) * heightPx / 2, depth: tmp.z };
  }

  function actorFrame(id, role, obj, top, bottom, state) {
    if (!obj.visible) return null;
    obj.updateMatrixWorld();
    const head = obj.localToWorld(tmp.set(0, top, 0)).clone();
    const foot = obj.localToWorld(tmp.set(0, bottom, 0)).clone();
    const h = project(head.x, head.y, head.z);
    const f = project(foot.x, foot.y, foot.z);
    if (h.depth < -1 || h.depth > 1 || h.x < 0 || h.x > width || h.y < 0 || h.y > heightPx) return null;
    return { id, role, x: h.x, y: h.y, height: Math.max(12, f.y - h.y), state };
  }

  function screenBounds(obj, bounds, pad) {
    const { min, max } = bounds;
    obj.updateWorldMatrix(true, false);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      tmp.set(x, y, z).applyMatrix4(obj.matrixWorld).project(camera);
      const px = (tmp.x + 1) * width / 2, py = (1 - tmp.y) * heightPx / 2;
      left = Math.min(left, px); right = Math.max(right, px);
      top = Math.min(top, py); bottom = Math.max(bottom, py);
    }
    return { left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad };
  }

  function depth() {
    const o = project(camLook.x, camLook.y, 0);
    return {
      mode: 'perspective', origin: o,
      across: project(camLook.x + 300, camLook.y, 0),
      away: project(camLook.x, camLook.y, -300),
      raised: project(camLook.x, camLook.y + 300, 0),
    };
  }

  return {
    get renderer() { return renderer; }, camera, scene, resize, frame, project, depth, actorFrame,
    radioClearance(arriving) {
      const boxes = [screenBounds(player, playerBounds, 22)];
      if (arriving) for (const person of crew) boxes.push(screenBounds(person, crewBounds, 10));
      return boxes;
    },
    models: { player, rival, tow, hawks, crew, farmer },
    shake(k) { shake = Math.max(shake, k); },
    ground: (x) => groundFn(x),
    get portrait() { return portrait; },
  };
}
