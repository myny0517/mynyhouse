// The plasticine night ward: room, four beds with patients and level jars, the nurse, particles.
// Reads a plain view model every frame; never touches the rules.
import { C, THREE, blob, clay, lumpy, mesh, roundedBox, seeded } from './clay.js';

const LOOKS = [
  { skin: 'skinA', hair: 'hairA', blanket: 'blanketA', style: 'bun' },
  { skin: 'skinC', hair: 'hairA', blanket: 'blanketB', style: 'crop' },
  { skin: 'skinD', hair: 'hairC', blanket: 'blanketE', style: 'bald' },
  { skin: 'skinB', hair: 'hairD', blanket: 'blanketC', style: 'curls' },
  { skin: 'skinA', hair: 'hairB', blanket: 'blanketD', style: 'crop' },
  { skin: 'skinB', hair: 'hairC', blanket: 'blanketF', style: 'bun' },
];
const JAR_H = 1.05;
const STEP = 1 / 12;           // stop-motion: poses update on twos (12 fps)

function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.11);
  s.bezierCurveTo(-0.02, -0.06, -0.14, -0.02, -0.12, 0.05);
  s.bezierCurveTo(-0.1, 0.12, -0.02, 0.12, 0, 0.06);
  s.bezierCurveTo(0.02, 0.12, 0.1, 0.12, 0.12, 0.05);
  s.bezierCurveTo(0.14, -0.02, 0.02, -0.06, 0, -0.11);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 5, curveSegments: 16 });
  g.center();
  return g;
}

function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { top: { value: C.sky1.clone() }, bottom: { value: C.sky0.clone() }, dawn: { value: 0 },
      dawnTop: { value: C.dawn1.clone() }, dawnBottom: { value: C.dawn0.clone() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 dawnTop; uniform vec3 dawnBottom; uniform float dawn; varying vec2 vUv;
      void main(){ vec3 night = mix(bottom, top, vUv.y); vec3 day = mix(dawnBottom, dawnTop, vUv.y); gl_FragColor = vec4(mix(night, day, dawn), 1.0); }`,
  });
}

function makeFace(skin, hairColor, style, seed) {
  const face = new THREE.Group();
  const skinMat = clay(skin).clone();
  const head = mesh(lumpy(blob(0.36, 40, 1, 0.96, 0.94), 0.012, seed), skinMat);
  face.add(head);
  const ink = clay(C.ink, { bump: 0.005, rough: 0.5 });
  const shine = clay(C['on-accent'], { bump: 0, rough: 0.3 });
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    const ball = mesh(blob(0.055, 16, 1, 1.25, 0.6), ink, { cast: false });
    const glint = mesh(blob(0.016, 8), shine, { cast: false });
    glint.position.set(0.018, 0.028, 0.03);
    eye.add(ball, glint);
    eye.position.set(sx * 0.13, 0.05, 0.31);
    face.add(eye);
    eyes.push(eye);
  }
  const brows = [-1, 1].map((sx) => {
    const b = mesh(new THREE.CapsuleGeometry(0.018, 0.08, 4, 8), clay(hairColor, { bump: 0.005 }), { cast: false });
    b.rotation.z = Math.PI / 2;
    b.position.set(sx * 0.13, 0.17, 0.315);
    face.add(b);
    return b;
  });
  const nose = mesh(blob(0.05, 14, 1, 0.9, 0.8), skinMat, { cast: false });
  nose.position.set(0, -0.03, 0.35);
  face.add(nose);
  const cheekMat = clay(C.accent.clone().lerp(skin, 0.45), { bump: 0.004 }).clone();
  cheekMat.transparent = true;
  const cheeks = [-1, 1].map((sx) => {
    const c = mesh(blob(0.06, 12, 1, 0.6, 0.3), cheekMat, { cast: false });
    c.position.set(sx * 0.2, -0.06, 0.29);
    face.add(c);
    return c;
  });
  const lip = clay(C.ink.clone().lerp(C.danger, 0.35), { bump: 0.004 });
  const smile = mesh(new THREE.TorusGeometry(0.075, 0.02, 8, 20, Math.PI), lip, { cast: false });
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.13, 0.33);
  const frown = mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 20, Math.PI), lip, { cast: false });
  frown.position.set(0, -0.2, 0.325);
  const ooh = mesh(new THREE.TorusGeometry(0.04, 0.018, 8, 16), lip, { cast: false });
  ooh.position.set(0, -0.15, 0.335);
  const wavy = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const seg = mesh(new THREE.TorusGeometry(0.03, 0.016, 6, 12, Math.PI), lip, { cast: false });
    seg.position.set(-0.06 + i * 0.06, -0.15, 0.33);
    seg.rotation.z = i % 2 ? Math.PI : 0;
    wavy.add(seg);
  }
  face.add(smile, frown, ooh, wavy);
  const hairMat = clay(hairColor, { bump: 0.04 });
  if (style === 'bun') {
    const cap = mesh(lumpy(blob(0.385, 32, 1.02, 0.8, 1.02), 0.02, seed + 3), hairMat);
    cap.position.set(0, 0.1, -0.04);
    const bun = mesh(lumpy(blob(0.17, 20), 0.02, seed + 4), hairMat);
    bun.position.set(0, 0.36, -0.2);
    face.add(cap, bun);
  } else if (style === 'crop') {
    const cap = mesh(lumpy(blob(0.38, 32, 1.03, 0.72, 1.03), 0.025, seed + 5), hairMat);
    cap.position.set(0, 0.14, -0.05);
    face.add(cap);
  } else if (style === 'curls') {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const c = mesh(blob(0.12, 14), hairMat);
      c.position.set(Math.cos(a) * 0.3, 0.2 + Math.sin(a * 2) * 0.05, Math.sin(a) * 0.25 - 0.08);
      face.add(c);
    }
    const top = mesh(blob(0.3, 20, 1, 0.6, 1), hairMat);
    top.position.set(0, 0.28, -0.05);
    face.add(top);
  } else {
    for (const sx of [-1, 1]) {
      const tuft = mesh(lumpy(blob(0.12, 14, 0.8, 1, 1.2), 0.02, seed + sx), hairMat);
      tuft.position.set(sx * 0.31, 0.06, -0.08);
      face.add(tuft);
    }
    const glasses = new THREE.Group();
    const rim = clay(C.ink.clone().lerp(C.mid, 0.3), { bump: 0.002, rough: 0.4 });
    for (const sx of [-1, 1]) {
      const ring = mesh(new THREE.TorusGeometry(0.085, 0.014, 8, 20), rim, { cast: false });
      ring.position.set(sx * 0.13, 0.05, 0.33);
      glasses.add(ring);
    }
    face.add(glasses);
  }
  return { group: face, skinMat, cheekMat, eyes, brows, mouths: { smile, frown, ooh, wavy }, cheeks, baseSkin: skin.clone() };
}

class Bed {
  constructor(ward, index) {
    this.ward = ward;
    this.index = index;
    this.group = new THREE.Group();
    this.look = -1;
    this.shownLevel = 0;
    this.wobble = 0;
    this.wobbleV = 0;
    this.heartsShown = 3;
    this.fallingHearts = [];
    const g = this.group;
    const frame = clay(C.frame, { bump: 0.03 });
    const frameDark = clay(C.frameDark, { bump: 0.03 });
    const base = mesh(lumpy(roundedBox(1.55, 0.3, 2.5, 0.1, 6), 0.015, index * 3 + 1), frame);
    base.position.set(0, 0.5, 0);
    g.add(base);
    for (const [x, z] of [[-0.66, -1.1], [0.66, -1.1], [-0.66, 1.1], [0.66, 1.1]]) {
      const leg = mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 12), frameDark);
      leg.position.set(x, 0.21, z);
      g.add(leg);
      const wheel = mesh(blob(0.07, 12), clay(C.ink.clone().lerp(C.mid, 0.4)));
      wheel.position.set(x, 0.06, z);
      g.add(wheel);
    }
    const head = mesh(lumpy(roundedBox(1.6, 1.05, 0.16, 0.07, 6), 0.02, index + 9), frame);
    head.position.set(0, 1.0, -1.25);
    const foot = mesh(lumpy(roundedBox(1.6, 0.6, 0.16, 0.07, 6), 0.02, index + 19), frame);
    foot.position.set(0, 0.78, 1.25);
    g.add(head, foot);
    const mattress = mesh(lumpy(roundedBox(1.42, 0.24, 2.35, 0.1, 6), 0.02, index + 29), clay(C.sheet, { bump: 0.03 }));
    mattress.position.set(0, 0.76, 0);
    g.add(mattress);
    const pillow = mesh(lumpy(roundedBox(1.05, 0.62, 0.3, 0.14, 6), 0.03, index + 39), clay(C['on-accent'], { bump: 0.035 }));
    pillow.position.set(0, 1.22, -0.98);
    pillow.rotation.x = -0.35;
    g.add(pillow);

    // Patient (built per look in setLook)
    this.patient = new THREE.Group();
    g.add(this.patient);

    // IV pole and bag
    const pole = mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 8), clay(C.frameDark, { bump: 0.004, rough: 0.5 }));
    pole.position.set(-0.98, 1.15, -0.95);
    const hook = mesh(new THREE.TorusGeometry(0.12, 0.02, 6, 16, Math.PI), pole.material);
    hook.position.set(-0.98, 2.3, -0.95);
    const bagMat = clay(C.glass, { bump: 0.004, rough: 0.25 }).clone();
    bagMat.transparent = true; bagMat.opacity = 0.65;
    this.bag = mesh(lumpy(roundedBox(0.3, 0.42, 0.12, 0.06, 4), 0.012, index + 49), bagMat);
    this.bag.position.set(-0.98, 2.02, -0.95);
    const footStand = mesh(lumpy(blob(0.2, 16, 1, 0.25, 1), 0.01, 2), pole.material);
    footStand.position.set(-0.98, 0.04, -0.95);
    g.add(pole, hook, this.bag, footStand);
    const tubeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.98, 1.8, -0.95), new THREE.Vector3(-0.95, 1.2, -0.6), new THREE.Vector3(-0.7, 1.0, -0.15), new THREE.Vector3(-0.42, 1.02, 0.05)]);
    const tube = mesh(new THREE.TubeGeometry(tubeCurve, 24, 0.012, 6), clay(C.glass, { bump: 0, rough: 0.3 }), { cast: false });
    g.add(tube);

    // Bedside cart with the level jar
    const cart = new THREE.Group();
    cart.position.set(1.12, 0, -0.55);
    const cartBody = mesh(lumpy(roundedBox(0.62, 0.62, 0.62, 0.09, 5), 0.015, index + 59), clay(C.surface.clone().lerp(C.mid, 0.2)));
    cartBody.position.y = 0.33;
    cart.add(cartBody);
    const jar = new THREE.Group();
    jar.position.y = 0.66;
    const glassMat = clay(C.glass, { bump: 0.004 }).clone();
    Object.assign(glassMat, { transparent: true, opacity: 0.28, depthWrite: false });
    const glass = mesh(new THREE.CylinderGeometry(0.25, 0.24, JAR_H, 32, 1, true), glassMat, { cast: false, receive: false });
    glass.position.y = JAR_H / 2;
    glass.renderOrder = 3;
    const rimMat = clay(C.glass.clone().lerp(C.ink, 0.15), { bump: 0.004, rough: 0.35 });
    const rim = mesh(new THREE.TorusGeometry(0.25, 0.03, 8, 32), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = JAR_H;
    const bottom = mesh(new THREE.CylinderGeometry(0.255, 0.26, 0.06, 32), rimMat);
    bottom.position.y = 0.0;
    this.syrupMat = clay(C.syrup, { bump: 0.01, rough: 0.35, emissive: C.syrup, emissiveIntensity: 0.5 }).clone();
    this.liquid = mesh(new THREE.CylinderGeometry(0.215, 0.205, 1, 28), this.syrupMat, { cast: false });
    this.liquid.position.y = 0.5;
    const bandMat = clay(C.band, { bump: 0.004, emissive: C.band, emissiveIntensity: 0.45 }).clone();
    Object.assign(bandMat, { transparent: true, opacity: 0.5, depthWrite: false });
    this.bandSleeve = mesh(new THREE.CylinderGeometry(0.262, 0.262, 1, 32, 1, true), bandMat, { cast: false, receive: false });
    this.bandSleeve.renderOrder = 4;
    const tickMat = clay(C.success.clone().lerp(C.ink, 0.25), { bump: 0.004 });
    this.tickLo = mesh(new THREE.TorusGeometry(0.265, 0.018, 6, 32), tickMat, { cast: false });
    this.tickHi = mesh(new THREE.TorusGeometry(0.265, 0.018, 6, 32), tickMat, { cast: false });
    this.tickBad = mesh(new THREE.TorusGeometry(0.265, 0.016, 6, 32), clay(C.danger, { bump: 0.004 }), { cast: false });
    for (const t of [this.tickLo, this.tickHi, this.tickBad]) t.rotation.x = Math.PI / 2;
    const ghostMat = new THREE.MeshBasicMaterial({ color: C.accent, transparent: true, opacity: 0.9, depthTest: false });
    this.ghost = mesh(new THREE.TorusGeometry(0.29, 0.03, 6, 32), ghostMat, { cast: false, receive: false });
    this.ghost.rotation.x = Math.PI / 2; this.ghost.renderOrder = 6; this.ghost.visible = false;
    const nextMat = new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.55, depthTest: false });
    this.next = mesh(new THREE.ConeGeometry(0.06, 0.1, 12), nextMat, { cast: false, receive: false });
    this.next.rotation.z = Math.PI / 2;
    this.next.renderOrder = 6;
    jar.add(this.liquid, glass, rim, bottom, this.bandSleeve, this.tickLo, this.tickHi, this.tickBad, this.ghost, this.next);
    cart.add(jar);
    this.jar = jar;
    g.add(cart);
    this.cart = cart;

    // Hearts above the headboard
    this.hearts = [];
    const hg = heartGeometry();
    for (let i = 0; i < 3; i++) {
      const h = mesh(hg, clay(C.danger, { bump: 0.02 }).clone());
      h.position.set((i - 1) * 0.34, 2.02, -1.22);
      h.scale.setScalar(1.15);
      g.add(h);
      this.hearts.push(h);
    }
    this.heartGeo = hg;

    // Mood props
    this.cloud = new THREE.Group();
    const cloudMat = clay(C.coldBlue, { bump: 0.03 });
    for (const [x, y, r] of [[-0.18, 0, 0.16], [0, 0.07, 0.2], [0.2, 0, 0.15], [0.05, -0.06, 0.15]]) {
      const b = mesh(blob(r, 14), cloudMat, { cast: false });
      b.position.set(x, y, 0);
      this.cloud.add(b);
    }
    const dropMat = clay(C.mid, { bump: 0.01 });
    for (let i = 0; i < 3; i++) {
      const d = mesh(blob(0.035, 8, 1, 1.6, 1), dropMat, { cast: false });
      d.position.set(-0.15 + i * 0.15, -0.22, 0);
      d.userData.drop = i;
      this.cloud.add(d);
    }
    this.cloud.visible = false;
    this.swirl = new THREE.Group();
    const swirlMat = clay(C.sickGreen, { bump: 0.01 });
    for (let i = 0; i < 3; i++) {
      const star = mesh(new THREE.OctahedronGeometry(0.07, 0), clay(C['on-accent'].clone().lerp(C.accent, 0.3)), { cast: false });
      star.userData.k = i;
      this.swirl.add(star);
    }
    const ring = mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 30, Math.PI * 1.6), swirlMat, { cast: false });
    ring.rotation.x = Math.PI / 2;
    this.swirl.add(ring);
    this.swirl.visible = false;
    g.add(this.cloud, this.swirl);

    // A warm pool of lamplight on the floor and a little bedside still life
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.9, 40), new THREE.MeshBasicMaterial({ color: C.lamp, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0.1, 0.02, 0.2);
    g.add(pool);
    this.pool = pool;
    const vase = mesh(lumpy(new THREE.CylinderGeometry(0.08, 0.11, 0.24, 14, 2), 0.01, index + 70), clay(C.mid.clone().lerp(C.surface, 0.2), { bump: 0.05 }));
    vase.position.set(-1.02, 0.85, -0.95);
    const stoolTop = mesh(lumpy(roundedBox(0.42, 0.7, 0.42, 0.08, 4), 0.012, index + 71), clay(C.surface.clone().lerp(C.ground, 0.25), { bump: 0.04 }));
    stoolTop.position.set(-1.02, 0.36, -0.95);
    g.add(stoolTop, vase);
    const petal = [C.accent, C['on-accent'], C.mid.clone().lerp(C.accent, 0.4)][index % 3];
    for (let k = 0; k < 3; k++) {
      const stem = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 5), clay(C.success, { bump: 0 }), { cast: false });
      stem.position.set(-1.02 + (k - 1) * 0.04, 1.06, -0.95);
      stem.rotation.z = (k - 1) * 0.25;
      const bloom = mesh(lumpy(blob(0.065, 10), 0.01, k + index), clay(petal, { bump: 0.04 }));
      bloom.position.set(-1.02 + (k - 1) * 0.07, 1.18 + (k === 1 ? 0.04 : 0), -0.95);
      g.add(stem, bloom);
    }
    // Empty beds wait made up, with a folded blanket
    const folded = mesh(lumpy(roundedBox(1.2, 0.18, 0.6, 0.08, 5), 0.02, index + 80), clay(C[['blanketA', 'blanketB', 'blanketC', 'blanketD'][index]], { bump: 0.05 }));
    folded.position.set(0, 0.97, 0.7);
    g.add(folded);
    this.folded = folded;

    // Alarm lamp on the headboard and a warm reading lamp
    this.alarmMat = clay(C.danger, { bump: 0.005, emissive: C.danger, emissiveIntensity: 0 }).clone();
    this.alarm = mesh(blob(0.09, 16, 1, 0.7, 1), this.alarmMat);
    this.alarm.position.set(0.68, 1.58, -1.25);
    g.add(this.alarm);

    this.group.visible = true;
    ward.scene.add(g);
  }

  setLook(look, seed) {
    if (look === this.look) return;
    this.look = look;
    this.patient.clear();
    const L = LOOKS[look % LOOKS.length];
    const skin = C[L.skin], hair = C[L.hair];
    const body = new THREE.Group();
    const gown = clay(C[L.blanket].clone().lerp(C.surface, 0.55), { bump: 0.04 });
    const torso = mesh(lumpy(new THREE.CapsuleGeometry(0.34, 0.42, 8, 20), 0.025, seed), gown);
    torso.position.set(0, 1.18, -0.6);
    torso.rotation.x = -0.22;
    body.add(torso);
    this.face = makeFace(skin, hair, L.style, seed + 11);
    this.face.group.position.set(0, 1.9, -0.5);
    this.face.group.scale.setScalar(1.22);
    this.face.group.rotation.x = -0.08;
    body.add(this.face.group);
    const arms = [];
    for (const sx of [-1, 1]) {
      const arm = mesh(lumpy(new THREE.CapsuleGeometry(0.1, 0.42, 6, 12), 0.015, seed + sx), gown);
      arm.position.set(sx * 0.42, 1.08, -0.3);
      arm.rotation.set(1.15, 0, sx * 0.2);
      const hand = mesh(blob(0.1, 14), clay(skin));
      hand.position.set(sx * 0.36, 0.98, 0.0);
      body.add(arm, hand);
      arms.push(arm);
    }
    const blanket = mesh(lumpy(roundedBox(1.45, 0.2, 1.75, 0.09, 8), 0.035, seed + 21), clay(C[L.blanket], { bump: 0.045 }));
    blanket.position.set(0, 0.92, 0.36);
    body.add(blanket);
    const fold = mesh(lumpy(roundedBox(1.47, 0.12, 0.28, 0.06, 6), 0.02, seed + 22), clay(C.sheet, { bump: 0.03 }));
    fold.position.set(0, 1.02, -0.42);
    body.add(fold);
    const feet = mesh(lumpy(blob(0.38, 18, 1.2, 0.45, 0.7), 0.03, seed + 23), clay(C[L.blanket], { bump: 0.045 }));
    feet.position.set(0, 0.98, 0.9);
    body.add(feet);
    this.body = body;
    this.arms = arms;
    this.patient.add(body);
  }

  setLayout(x, z) { this.group.position.set(x, 0, z); }

  // Jar height (0..JAR_H) for a level.
  jarY(level) { return Math.max(0.02, Math.min(JAR_H - 0.02, (level / this.scaleMax) * JAR_H)); }

  update(v, t, dt, reduced) {
    const present = !!v;
    this.patient.visible = present;
    this.folded.visible = !present;
    this.pool.material.opacity = present ? 0.09 : 0.03;
    this.jar.visible = present;
    for (const h of this.hearts) h.visible = present;
    if (!present) { this.cloud.visible = this.swirl.visible = false; this.alarmMat.emissiveIntensity = 0; return; }
    this.setLook(v.look, this.index * 101 + v.look * 7);
    this.scaleMax = v.hi * 1.6;
    // Jar
    const target = v.level;
    if (Math.abs(target - this.shownLevel) > 0.001) this.shownLevel = target;
    const y = this.jarY(this.shownLevel);
    this.wobbleV += (-this.wobble * 90 - this.wobbleV * 9) * dt;
    this.wobble += this.wobbleV * dt;
    const surf = Math.max(0.02, y + this.wobble * 0.05);
    this.liquid.scale.y = surf;
    this.liquid.position.y = surf / 2;
    const lo = this.jarY(v.lo), hi = this.jarY(v.hi);
    this.bandSleeve.scale.y = hi - lo;
    this.bandSleeve.position.y = (hi + lo) / 2;
    this.tickLo.position.y = lo; this.tickHi.position.y = hi;
    this.tickBad.position.y = this.jarY(v.hi * 1.5);
    const hot = v.level > v.hi, cold = v.level < v.lo;
    this.syrupMat.color.copy(hot ? C.syrupHot : C.syrup);
    this.syrupMat.emissive.copy(hot ? C.syrupHot : C.syrup);
    this.syrupMat.emissiveIntensity = 0.25 + (hot ? 0.2 * (1 + (reduced ? 0 : Math.sin(t * 8))) : 0);
    if (v.preview != null) {
      this.ghost.visible = true;
      this.ghost.position.y = Math.min(JAR_H + 0.02, (v.preview / this.scaleMax) * JAR_H);
      this.ghost.material.color.copy(v.preview > v.hi ? C.danger : v.preview < v.lo ? C.mid : C.success);
      this.ghost.scale.setScalar(reduced ? 1 : 1 + 0.06 * Math.sin(t * 10));
    } else this.ghost.visible = false;
    this.next.visible = v.forecast != null && !reduced;
    if (v.forecast != null) this.next.position.set(0.36, this.jarY(v.forecast), 0);
    // Hearts
    for (let i = 0; i < 3; i++) {
      const h = this.hearts[i];
      const alive = i < v.hearts;
      h.material.color.copy(alive ? C.danger : C.frame);
      const pulse = alive && v.hearts === 1 && !reduced ? 1 + 0.12 * Math.sin(t * 9) : 1;
      h.scale.setScalar((alive ? 1.15 : 0.8) * pulse);
      h.rotation.y = reduced ? 0 : Math.sin(t * 1.3 + i) * 0.25;
    }
    // Face and mood, stepped like stop motion
    const st = Math.floor(t / STEP) * STEP;
    const f = this.face;
    const mood = v.mood;
    const sick = mood === 'high' || mood === 'severe';
    f.skinMat.color.copy(f.baseSkin).lerp(sick ? C.sickGreen : mood === 'low' ? C.coldBlue : f.baseSkin, sick ? (mood === 'severe' ? 0.55 : 0.32) : mood === 'low' ? 0.25 : 0);
    f.cheekMat.opacity = mood === 'good' ? 0.85 : 0.0;
    f.mouths.smile.visible = mood === 'good';
    f.mouths.frown.visible = mood === 'low' || mood === 'arrive';
    f.mouths.wavy.visible = sick;
    f.mouths.ooh.visible = mood === 'crash';
    const blink = !reduced && (Math.floor(st * 0.7 + this.index * 3) % 9 === 0) ? 0.15 : 1;
    for (const e of f.eyes) e.scale.y = mood === 'crash' ? 0.2 : blink;
    const browTilt = mood === 'low' || mood === 'arrive' ? 0.35 : sick ? -0.25 : 0;
    f.brows[0].rotation.z = Math.PI / 2 + browTilt; f.brows[1].rotation.z = Math.PI / 2 - browTilt;
    // Boil: tiny random pose change every stop-motion frame
    const r = seeded(Math.floor(st * 12) + this.index * 977);
    const boil = reduced ? 0 : 1;
    const shiver = mood === 'low' && !reduced ? Math.sin(st * 60) * 0.03 : 0;
    const sway = sick && !reduced ? Math.sin(st * 3) * 0.12 : 0;
    this.body.rotation.z = (r() - 0.5) * 0.012 * boil + shiver + sway * 0.3;
    f.group.rotation.z = (r() - 0.5) * 0.03 * boil + sway;
    f.group.position.y = 1.85 + (mood === 'crash' ? -0.25 : 0) + (r() - 0.5) * 0.006 * boil;
    this.body.position.y = mood === 'crash' ? -0.15 : 0;
    // Props above the head
    this.cloud.visible = mood === 'low';
    this.cloud.position.set(0, 2.6 + (reduced ? 0 : Math.sin(st * 2) * 0.04), -0.45);
    for (const d of this.cloud.children) if (d.userData.drop != null) d.position.y = -0.22 - (((reduced ? 0 : st * 0.9) + d.userData.drop * 0.33) % 1) * 0.35;
    this.swirl.visible = sick;
    this.swirl.position.set(0, 2.55, -0.45);
    this.swirl.rotation.y = reduced ? 0 : st * 3;
    for (const s of this.swirl.children) if (s.userData.k != null) {
      const a = (reduced ? 0 : st * 4) + (s.userData.k * Math.PI * 2) / 3;
      s.position.set(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3);
    }
    this.alarmMat.emissiveIntensity = mood === 'severe' || mood === 'crash' ? 1.2 * (0.5 + 0.5 * (reduced ? 1 : Math.sin(t * 12))) : v.hearts === 1 ? 0.4 : 0;
    // Falling hearts
    this.fallingHearts = this.fallingHearts.filter((h) => {
      h.userData.vy -= 9 * dt;
      h.position.y += h.userData.vy * dt;
      h.position.x += h.userData.vx * dt;
      h.rotation.z += 6 * dt;
      if (h.position.y < 0.1) { this.group.remove(h); return false; }
      return true;
    });
  }

  splash() { this.wobbleV += 7; }

  dropHeart(i) {
    const h = mesh(this.heartGeo, clay(C.danger, { bump: 0.02 }));
    h.position.copy(this.hearts[Math.min(2, i)].position);
    h.userData = { vy: 2.5, vx: (Math.random() - 0.5) * 1.2 };
    h.scale.setScalar(1.15);
    this.group.add(h);
    this.fallingHearts.push(h);
  }

  anchor(name) {
    const p = { card: [0, 2.42, -1.2], tray: this.ward.mode === 'grid' ? [0, 1.0, 0.75] : [0, 0.2, 1.4], jar: [1.12, 1.9, -0.55], head: [0, 2.1, -0.5] }[name];
    return new THREE.Vector3(...p).add(this.group.position);
  }
}

class Nurse {
  constructor(ward) {
    const g = new THREE.Group();
    const scrubs = clay(C.scrubs, { bump: 0.035 });
    const dark = clay(C.scrubsDark, { bump: 0.03 });
    const body = mesh(lumpy(new THREE.CapsuleGeometry(0.3, 0.5, 8, 18), 0.02, 5), scrubs);
    body.position.y = 0.95;
    const legs = [-1, 1].map((sx) => {
      const leg = mesh(lumpy(new THREE.CapsuleGeometry(0.11, 0.35, 6, 12), 0.01, sx + 7), dark);
      leg.position.set(sx * 0.13, 0.35, 0);
      g.add(leg);
      return leg;
    });
    const shoes = [-1, 1].map((sx) => {
      const s = mesh(blob(0.13, 12, 1, 0.6, 1.4), clay(C['on-accent']));
      s.position.set(sx * 0.13, 0.08, 0.05);
      g.add(s);
      return s;
    });
    const face = makeFace(C.skinB, C.hairD, 'bun', 77);
    face.group.position.y = 1.72;
    face.group.scale.setScalar(0.95);
    const cap = mesh(lumpy(roundedBox(0.42, 0.14, 0.26, 0.05, 4), 0.01, 3), clay(C['on-accent']));
    cap.position.set(0, 2.08, 0.05);
    cap.rotation.x = -0.2;
    const band = mesh(roundedBox(0.43, 0.04, 0.27, 0.02, 3), clay(C.accent));
    band.position.set(0, 2.06, 0.05);
    band.rotation.x = -0.2;
    const arms = [-1, 1].map((sx) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.38, 1.3, 0);
      const arm = mesh(lumpy(new THREE.CapsuleGeometry(0.09, 0.38, 6, 12), 0.01, sx + 13), scrubs);
      arm.position.y = -0.26;
      const hand = mesh(blob(0.09, 12), clay(C.skinB));
      hand.position.y = -0.52;
      pivot.add(arm, hand);
      g.add(pivot);
      return pivot;
    });
    // A clay cup of medicine in the right hand
    this.cup = mesh(lumpy(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 14), 0.008, 2), clay(C.accent));
    this.cup.position.set(0, -0.6, 0.06);
    arms[1].add(this.cup);
    g.add(body, face.group, cap, band);
    this.group = g; this.face = face; this.arms = arms; this.legs = legs; this.body = body; this.shoes = shoes;
    this.pos = new THREE.Vector3(0, 0, 2.1);
    this.target = this.pos.clone();
    this.home = this.pos.clone();
    this.busy = 0;
    ward.scene.add(g);
  }

  update(t, dt, reduced, mood) {
    const st = Math.floor(t / STEP) * STEP;
    // Reduced motion: the nurse is simply where she is needed, with no walk or pour.
    if (reduced) { this.pos.copy(this.target); this.busy = 0; }
    const to = this.target.clone().sub(this.pos);
    const dist = to.length();
    const walking = dist > 0.05;
    if (walking) this.pos.add(to.multiplyScalar(Math.min(1, dt * 7)));
    // Snap the shown position to stop-motion frames for the character, smooth for the camera.
    const shown = reduced ? this.target : this.pos;
    this.group.position.set(shown.x, 0, shown.z);
    const face = this.target.x > this.group.position.x + 0.05 ? 1 : this.target.x < this.group.position.x - 0.05 ? -1 : 0;
    this.group.rotation.y = walking ? face * 0.9 : (this.busy > 0 ? Math.PI : 0) * 0 + (this.facing || 0);
    const swing = walking && !reduced ? Math.sin(st * 16) * 0.5 : 0;
    this.legs[0].rotation.x = swing; this.legs[1].rotation.x = -swing;
    this.group.position.y = walking && !reduced ? Math.abs(Math.sin(st * 16)) * 0.05 : 0;
    this.busy = Math.max(0, this.busy - dt);
    const reach = this.busy > 0 ? Math.sin(Math.min(1, (0.7 - this.busy) / 0.35) * Math.PI) : 0;
    this.arms[1].rotation.x = -reach * 1.9;
    this.arms[1].rotation.z = 0.1;
    this.arms[0].rotation.z = -0.1 + (walking ? -swing * 0.2 : 0);
    this.arms[0].rotation.x = walking ? -swing * 0.6 : 0;
    this.cup.visible = this.busy > 0 || walking;
    const r = seeded(Math.floor(st * 12) + 555);
    this.body.rotation.z = reduced ? 0 : (r() - 0.5) * 0.02;
    const f = this.face;
    f.mouths.smile.visible = mood !== 'worried';
    f.mouths.frown.visible = mood === 'worried';
    f.mouths.wavy.visible = false; f.mouths.ooh.visible = false;
    f.cheekMat.opacity = 0.85;
  }

  goTo(x, z) { this.target.set(x, 0, z); }
}

function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch { return false; }
}

export class Ward {
  constructor(canvas) {
    this.canvas = canvas;
    // Machines without a GPU rasterise in software: skip multisampling there and shoot fewer frames.
    this.software = softwareGL();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.software, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    // Shaders are fixed and tested; skipping the synchronous link-status query keeps the page
    // responsive while a slow GPU process is still compiling.
    this.renderer.debug.checkShaderErrors = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = C.wall.clone().lerp(C.night, 0.35);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.shake = 0;
    this.focus = null;
    this.focusAmt = 0;
    this.dawn = 0;
    this.particles = [];
    this.buildRoom();
    this.beds = [0, 1, 2, 3].map((i) => new Bed(this, i));
    this.nurse = new Nurse(this);
    this.mode = '';
  }

  buildRoom() {
    const s = this.scene;
    const hemi = new THREE.HemisphereLight(C.lamp, C.night.clone().lerp(C.ground, 0.3), 1.0);
    const key = new THREE.DirectionalLight(C.lamp, 1.7);
    key.position.set(-6, 11, 9);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.software ? 512 : 1024);
    Object.assign(key.shadow.camera, { left: -12, right: 12, top: 10, bottom: -10, near: 1, far: 40 });
    key.shadow.radius = 5;
    key.shadow.bias = -0.0006;
    const fill = new THREE.DirectionalLight(C.mid, 0.4);
    fill.position.set(8, 5, 4);
    s.add(hemi, key, fill);
    this.key = key; this.hemi = hemi;

    // Floor with soft clay tiles
    const tile = document.createElement('canvas');
    tile.width = tile.height = 256;
    const g = tile.getContext('2d');
    const light = 'rgb(236,236,236)', seam = 'rgb(196,196,196)';
    g.fillStyle = light; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = seam; g.lineWidth = 6;
    g.strokeRect(0, 0, 256, 256);
    const map = new THREE.CanvasTexture(tile);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(14, 10);
    map.colorSpace = THREE.SRGBColorSpace;
    const floorMat = clay(C.floor, { bump: 0.03, repeat: 6 }).clone();
    floorMat.map = map;
    const floor = mesh(new THREE.PlaneGeometry(40, 30), floorMat, { cast: false });
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 5;
    s.add(floor);

    const wallMat = clay(C.wall, { bump: 0.03, repeat: 4 });
    const wall = mesh(new THREE.PlaneGeometry(40, 12, 1, 1), wallMat, { cast: false });
    wall.position.set(0, 6, -2.7);
    s.add(wall);
    const wainscot = mesh(lumpy(roundedBox(40, 1.3, 0.2, 0.08, 4), 0.01, 4), clay(C.wallLow, { bump: 0.03, repeat: 4 }));
    wainscot.position.set(0, 0.65, -2.6);
    const rail = mesh(lumpy(roundedBox(40, 0.14, 0.26, 0.06, 4), 0.01, 5), clay(C.frame));
    rail.position.set(0, 1.33, -2.55);
    s.add(wainscot, rail);
    // Side walls so wide screens never see the void
    for (const sx of [-1, 1]) {
      const side = mesh(new THREE.PlaneGeometry(30, 12), wallMat, { cast: false });
      side.rotation.y = -sx * Math.PI / 2;
      side.position.set(sx * 11.5, 6, 10);
      s.add(side);
    }

    // Clay potted plants and little framed landscapes at the ends of the ward
    for (const sx of [-1, 1]) {
      const pot = mesh(lumpy(new THREE.CylinderGeometry(0.42, 0.32, 0.7, 20, 3), 0.03, sx + 40), clay(C.accent.clone().lerp(C.ground, 0.4), { bump: 0.05 }));
      pot.position.set(sx * 6.7, 0.35, -1.9);
      s.add(pot);
      const leafMat = clay(C.success.clone().lerp(C.ground, 0.15), { bump: 0.05 });
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2;
        const leaf = mesh(lumpy(blob(0.22, 14, 0.55, 1.6, 0.35), 0.02, i + sx * 9), leafMat);
        leaf.position.set(sx * 6.7 + Math.cos(a) * 0.18, 1.05 + (i % 3) * 0.12, -1.9 + Math.sin(a) * 0.18);
        leaf.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
        s.add(leaf);
      }
      const pic = new THREE.Group();
      const back = mesh(lumpy(roundedBox(1.5, 1.1, 0.1, 0.05, 4), 0.01, sx + 50), clay(C.frame, { bump: 0.03 }));
      const canvas = mesh(roundedBox(1.25, 0.85, 0.04, 0.02, 2), clay(C.sky.clone().lerp(C.surface, 0.3), { bump: 0.04 }), { cast: false });
      canvas.position.z = 0.05;
      const hill = mesh(lumpy(blob(0.5, 16, 1.3, 0.55, 0.2), 0.02, sx + 60), clay(C.success.clone().lerp(C.surface, 0.3), { bump: 0.05 }), { cast: false });
      hill.position.set(-0.25 * sx, -0.3, 0.08);
      hill.scale.y = 0.8;
      const sun = mesh(blob(0.15, 14, 1, 1, 0.4), clay(C.accent.clone().lerp(C.surface, 0.2), { bump: 0.04 }), { cast: false });
      sun.position.set(0.3 * sx, 0.15, 0.08);
      pic.add(back, canvas, hill, sun);
      pic.position.set(sx * 6.4, 3.15, -2.6);
      pic.rotation.z = sx * 0.04;
      s.add(pic);
    }

    // Wall sconces with glowing clay shades
    for (const x of [-4.8, -1.6, 1.6, 4.8]) {
      const arm = mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 16, Math.PI), clay(C.accent.clone().lerp(C.ink, 0.25)), { cast: false });
      arm.position.set(x, 2.95, -2.5); arm.rotation.z = Math.PI * 0.5;
      const shade = mesh(lumpy(new THREE.SphereGeometry(0.26, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.01, x), clay(C.accent.clone().lerp(C.ground, 0.3), { bump: 0.05 }), { cast: false });
      shade.position.set(x, 2.78, -2.25);
      const bulb = mesh(blob(0.15, 16), clay(C.lamp, { bump: 0, emissive: C.lamp, emissiveIntensity: 1.6 }), { cast: false });
      bulb.position.set(x, 2.74, -2.25);
      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshBasicMaterial({ color: C.lamp, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.set(x, 2.68, -2.58);
      s.add(arm, shade, bulb, halo);
    }

    // Window with the night sky
    this.skyMat = skyMaterial();
    this.windows = new THREE.Group();
    const makeWindow = (x) => {
      const w = new THREE.Group();
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.7), this.skyMat);
      sky.position.set(0, 0, -0.02);
      w.add(sky);
      const frameMat = clay(C.frame, { bump: 0.03 });
      for (const [px, py, sw, sh] of [[0, 0.9, 2.65, 0.16], [0, -0.9, 2.75, 0.2], [-1.25, 0, 0.16, 1.95], [1.25, 0, 0.16, 1.95], [0, 0, 0.1, 1.7], [0, 0, 2.4, 0.08]]) {
        const bar = mesh(lumpy(roundedBox(sw, sh, 0.14, 0.04, 4), 0.006, px * 10 + py), frameMat);
        bar.position.set(px, py, 0.05);
        w.add(bar);
      }
      const moonMat = clay(C['on-accent'], { bump: 0.05, emissive: C.surface, emissiveIntensity: 0.8 });
      w.position.set(x, 3.25, -2.62);
      this.windows.add(w);
      return { w, moonMat };
    };
    const left = makeWindow(-3.2);
    const right = makeWindow(3.2);
    this.moon = mesh(lumpy(blob(0.26, 24), 0.02, 9), left.moonMat, { cast: false });
    this.moon.position.set(-3.7, 3.55, -2.58);
    s.add(this.windows, this.moon);
    this.stars = new THREE.Group();
    const r = seeded(21);
    for (let i = 0; i < 18; i++) {
      const st = mesh(new THREE.OctahedronGeometry(0.035, 0), clay(C.surface, { bump: 0, emissive: C.surface, emissiveIntensity: 0.9 }), { cast: false });
      const side = i % 2 ? -3.2 : 3.2;
      st.position.set(side + (r() - 0.5) * 2.1, 3.25 + (r() - 0.5) * 1.4, -2.6);
      this.stars.add(st);
    }
    s.add(this.stars);
    // Clay clouds drifting in the windows
    this.clouds = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const b = mesh(blob(0.14 + r() * 0.08, 14), clay(C.mid.clone().lerp(C.surface, 0.25)), { cast: false });
        b.position.set(k * 0.17 - 0.25, (r() - 0.5) * 0.08, 0);
        c.add(b);
      }
      c.position.set((i - 1) * 3.2, 2.85 + r() * 0.5, -2.59);
      c.userData.speed = 0.05 + r() * 0.05;
      this.clouds.push(c);
      s.add(c);
    }
    // Wall clock
    this.clock = new THREE.Group();
    const face = mesh(lumpy(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 40), 0.01, 3), clay(C['on-accent']));
    face.rotation.x = Math.PI / 2;
    const rimC = mesh(new THREE.TorusGeometry(0.64, 0.07, 10, 40), clay(C.accent));
    this.clock.add(face, rimC);
    for (let i = 0; i < 12; i++) {
      const dot = mesh(blob(0.04, 8), clay(C.ink), { cast: false });
      dot.position.set(Math.sin((i / 12) * Math.PI * 2) * 0.5, Math.cos((i / 12) * Math.PI * 2) * 0.5, 0.08);
      this.clock.add(dot);
    }
    const handMat = clay(C.ink, { bump: 0.005 });
    this.hourHand = new THREE.Group();
    const hh = mesh(roundedBox(0.07, 0.32, 0.04, 0.02, 3), handMat, { cast: false });
    hh.position.y = 0.14;
    this.hourHand.add(hh);
    this.minuteHand = new THREE.Group();
    const mh = mesh(roundedBox(0.05, 0.46, 0.04, 0.02, 3), handMat, { cast: false });
    mh.position.y = 0.2;
    this.minuteHand.add(mh);
    this.hourHand.position.z = this.minuteHand.position.z = 0.1;
    const pin = mesh(blob(0.06, 10), clay(C.accent), { cast: false });
    pin.position.z = 0.13;
    this.clock.add(this.hourHand, this.minuteHand, pin);
    this.clock.position.set(0, 3.55, -2.58);
    s.add(this.clock);
    // Curtains between beds
    this.curtains = [];
    const curtainMat = clay(C.mid.clone().lerp(C.surface, 0.35), { bump: 0.05 });
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(0.9, 2.5, 18, 10);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 14) * 0.07);
      geo.computeVertexNormals();
      const c = mesh(geo, curtainMat);
      c.material = curtainMat.clone(); c.material.side = THREE.DoubleSide;
      c.rotation.y = Math.PI / 2;
      this.curtains.push(c);
      s.add(c);
    }
    // Medicine trolley at the nurse's home spot
    this.trolley = new THREE.Group();
    const top = mesh(lumpy(roundedBox(1.2, 0.12, 0.7, 0.05, 4), 0.01, 3), clay(C.surface.clone().lerp(C.mid, 0.25)));
    top.position.y = 0.95;
    const shelf = top.clone(); shelf.position.y = 0.45;
    this.trolley.add(top, shelf);
    for (const [x, z] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) {
      const leg = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), clay(C.frameDark));
      leg.position.set(x, 0.48, z);
      this.trolley.add(leg);
    }
    const bottleCols = [C.accent, C.success, C.mid, C.danger, C.ground];
    for (let i = 0; i < 5; i++) {
      const b = mesh(lumpy(new THREE.CylinderGeometry(0.08, 0.09, 0.26, 14), 0.01, i), clay(bottleCols[i].clone().lerp(C.surface, 0.2)));
      b.position.set(-0.4 + i * 0.2, 1.14, -0.1 + (i % 2) * 0.15);
      const capB = mesh(blob(0.07, 10, 1, 0.6, 1), clay(C['on-accent']));
      capB.position.set(b.position.x, 1.3, b.position.z);
      this.trolley.add(b, capB);
    }
    s.add(this.trolley);
  }

  setLayout(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    const row = mode === 'row';
    const gap = this.rowGap ?? 6.45;
    const spots = row ? [[-1.6, 0], [1.6, 0], [-4.8, 0], [4.8, 0]] : [[-1.9, -0.35], [1.9, -0.35], [-1.9, gap - 0.35], [1.9, gap - 0.35]];
    this.beds.forEach((b, i) => b.setLayout(...spots[i]));
    const cx = row ? [-3.2, 0, 3.2] : [0, 0, 0];
    this.curtains.forEach((c, i) => {
      c.visible = row || i === 1;
      c.position.set(cx[i], 1.6, row ? -1.6 : -1.5);
    });
    this.windows.children[0].position.x = row ? -3.2 : -1.6;
    this.windows.children[1].position.x = row ? 3.2 : 1.6;
    this.windows.children[1].visible = true;
    this.moon.position.x = row ? -3.7 : -2.1;
    // The clock hangs right of centre, clear of the title card; on a phone the wall above the beds sits
    // under the HUD, which already shows the hour.
    this.clock.position.set(1.0, 3.55, -2.58);
    this.clock.visible = row;
    this.stars.position.x = row ? 0 : 0;
    this.stars.scale.set(row ? 1 : 0.5, 1, 1);
    // In the row the trolley stands end-on at the back of the aisle between the middle beds and the nurse
    // waits at the foot of that aisle, so neither falls under the dose pills or the coach bubble.
    this.nurse.home.set(row ? 0.2 : 0, 0, row ? 1.85 : -0.35 + gap * 0.4);
    this.trolley.position.set(row ? 0.2 : -1.0, 0, row ? -0.45 : -0.35 + gap * 0.44);
    this.trolley.rotation.y = row ? Math.PI / 2 : 0;
    this.trolley.visible = true;
    this.nurse.goTo(this.nurse.home.x, this.nurse.home.z);
    this.nurse.pos.copy(this.nurse.target);
  }

  // Phone grid: distance between the two rows of beds (world units), so the lower cards clear the upper trays.
  setRowGap(gap) {
    if (Math.abs(gap - (this.rowGap ?? 6.45)) < 1e-3) return;
    this.rowGap = gap;
    if (this.mode === 'grid') { this.mode = null; this.setLayout('grid'); }
  }

  resize(w, h, safe) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.setLayout(w / h >= 0.95 ? 'row' : 'grid');
    this.fit(w, h, safe);
  }

  // Frame the beds (with hearts, carts and feet) inside the safe rectangle between the HUD bands.
  fit(w, h, safe) {
    const row = this.mode === 'row';
    const cam = this.camera;
    const dir = row ? new THREE.Vector3(0, 0.62, 1).normalize() : new THREE.Vector3(0, 1.05, 1).normalize();
    const target = new THREE.Vector3(0, 0.9, row ? -0.2 : 2.0);
    const pts = [];
    for (const b of this.beds) {
      const p = b.group.position;
      for (const [x, y, z] of [[-1.05, 0, 1.35], [1.45, 0, 1.35], [-1.05, 2.4, -1.3], [1.45, 2.3, -1.0], [0, 2.75, -1.2]]) pts.push(new THREE.Vector3(p.x + x, y, p.z + z));
    }
    // The nurse at her home spot (feet and cap) stays inside the frame too.
    const home = this.nurse.home;
    for (const [x, y, z] of [[-0.35, 0, 0.3], [0.35, 0, 0.3], [0, 2.2, 0]]) pts.push(new THREE.Vector3(home.x + x, y, home.z + z));
    cam.clearViewOffset();
    let lo = 4, hi = 60, d = 20;
    const box = () => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        const q = p.clone().project(cam);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
      return { x0, x1, y0, y1 };
    };
    const sw = (safe.right - safe.left) / w * 2, sh = (safe.bottom - safe.top) / h * 2;
    for (let i = 0; i < 30; i++) {
      d = (lo + hi) / 2;
      const b = box();
      if (b.x1 - b.x0 <= sw && b.y1 - b.y0 <= sh) hi = d; else lo = d;
    }
    d = hi;
    const b = box();
    // Shift the image so the framed box sits at the centre of the safe rectangle.
    const cxN = (b.x0 + b.x1) / 2, cyN = (b.y0 + b.y1) / 2;
    const sx = ((safe.left + safe.right) / 2) / w * 2 - 1, sy = 1 - ((safe.top + safe.bottom) / 2) / h * 2;
    const offX = -(sx - cxN) / 2 * w, offY = (sy - cyN) / 2 * h;
    cam.setViewOffset(w, h, offX, offY, w, h);
    cam.updateProjectionMatrix();
    this.baseCam = { pos: cam.position.clone(), target, dir, d };
  }

  project(v) {
    const q = v.clone().project(this.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h };
  }

  burst(at, color, n = 14, speed = 2.6) {
    for (let i = 0; i < n; i++) {
      const m = mesh(blob(0.045 + Math.random() * 0.04, 8), clay(color, { bump: 0.01 }), { cast: false });
      m.position.copy(at);
      m.userData = { v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 1.1, (Math.random() - 0.5) * speed), life: 0.9 + Math.random() * 0.4 };
      this.scene.add(m);
      this.particles.push(m);
    }
  }

  pellet(from, to, color, size) {
    const m = mesh(blob(0.06 + size * 0.03, 12), clay(color), { cast: false });
    m.position.copy(from);
    m.userData = { arc: { from: from.clone(), to: to.clone(), t: 0, dur: 0.42 }, life: 1 };
    this.scene.add(m);
    this.particles.push(m);
    return m;
  }

  render(view, t, dt, reduced) {
    for (let i = 0; i < 4; i++) this.beds[i].update(view.beds[i], t, dt, reduced);
    this.nurse.update(t, dt, reduced, view.nurseMood);
    // Clock hands: hour 0 is 20:00
    const clockHours = 20 + view.clockHour;
    this.hourHand.rotation.z = -(clockHours % 12) / 12 * Math.PI * 2;
    this.minuteHand.rotation.z = -(view.clockHour % 1) * Math.PI * 2;
    // Sky toward dawn
    this.dawn = reduced ? view.dawn || 0 : this.dawn + ((view.dawn || 0) - this.dawn) * Math.min(1, dt * 1.5);
    this.skyMat.uniforms.dawn.value = this.dawn;
    this.stars.visible = this.dawn < 0.6;
    this.moon.visible = this.dawn < 0.8;
    for (const c of this.clouds) {
      if (!reduced) c.position.x += c.userData.speed * dt;
      if (c.position.x > 4.4) c.position.x = -4.4;
    }
    const dim = view.alarm ? 0.55 + (reduced ? 0 : 0.25 * Math.sin(t * 10)) : 1;
    this.hemi.intensity = 1.0 * dim + this.dawn * 0.45;
    this.key.intensity = 1.7 * (view.alarm ? 0.7 : 1) + this.dawn * 0.8;
    this.key.color.copy(C.lamp).lerp(C.dawn0, this.dawn * 0.6);
    // Particles
    this.particles = this.particles.filter((m) => {
      const u = m.userData;
      if (u.arc) {
        u.arc.t += dt / u.arc.dur;
        const k = Math.min(1, u.arc.t);
        m.position.lerpVectors(u.arc.from, u.arc.to, k);
        m.position.y += Math.sin(k * Math.PI) * 0.9;
        if (k >= 1) { this.scene.remove(m); return false; }
        return true;
      }
      u.life -= dt;
      u.v.y -= 7 * dt;
      m.position.addScaledVector(u.v, dt);
      if (m.position.y < 0.05) { m.position.y = 0.05; u.v.multiplyScalar(0.4); u.v.y = Math.abs(u.v.y) * 0.3; }
      m.scale.setScalar(Math.max(0.01, Math.min(1, u.life * 2)));
      if (u.life <= 0) { this.scene.remove(m); return false; }
      return true;
    });
    // Camera: idle sway, focus push-in, shake
    const base = this.baseCam;
    if (base) {
      const cam = this.camera;
      this.focusAmt += ((this.focus ? 1 : 0) - this.focusAmt) * Math.min(1, dt * 3);
      const sway = reduced ? 0 : Math.sin(t * 0.35) * 0.12;
      cam.position.copy(base.pos);
      cam.position.x += sway;
      const look = base.target.clone();
      if (this.focus && !reduced) {
        const f = this.focus.clone();
        look.lerp(f, 0.12 * this.focusAmt);
        cam.position.lerp(f.clone().addScaledVector(base.dir, base.d * 0.85), 0.08 * this.focusAmt);
      }
      if (this.shake > 0 && !reduced) {
        cam.position.x += (Math.random() - 0.5) * this.shake * 0.3;
        cam.position.y += (Math.random() - 0.5) * this.shake * 0.3;
        this.shake = Math.max(0, this.shake - dt * 2.5);
      }
      cam.lookAt(look);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
