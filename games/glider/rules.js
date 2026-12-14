// Glide Home rules: one unpowered cross-country flight, deterministic and DOM-free.
// One tick is 2 s of flight integrated in four 0.5 s sub-steps. The browser plays one tick every
// 250 ms; Node and the browser run the same bytes. Units: metres, seconds, km/h for airspeed.
(() => {
  const G = 9.81;
  const DT = 2;
  const SUB = 4;
  const H = DT / SUB;
  const TICK_MS = 250;
  const VS = 65;                          // wings-level stall speed (km/h)
  const V_MIN = 60;
  const V_MAX = 180;                      // never-exceed speed of a 15 m sailplane is ~250; 180 keeps the polar honest
  const V_STEP = 20;
  const BANKS = [0, 30, 45, 60];
  const RAD = Math.PI / 180;
  const LOAD = BANKS.map((b) => 1 / Math.cos(b * RAD));   // load factor n = 1 / cos(bank)
  const TAN = BANKS.map((b) => Math.tan(b * RAD));
  // Quadratic fit of a Standard-class sailplane polar: min sink 0.62 m/s at 78 km/h, best L/D ~40 at 100 km/h.
  const POLAR = { a: 1.583e-4, v0: 78, s0: 0.62 };
  const MC = 1.0;                         // MacCready setting used for the speed-to-fly ring (m/s)
  const CLOUD_LAG = 0.12;
  const VIEW_BACK = 2500;
  const VIEW_AHEAD = 9000;
  const PHASES = [['release', 0.1], ['street', 0.4], ['blue', 0.7], ['evening', 0.88], ['final', Infinity]];

  const sink = (V) => POLAR.a * (V - POLAR.v0) ** 2 + POLAR.s0;
  const stallSpeed = (bank) => VS * Math.sqrt(LOAD[bank]);
  const turnSink = (V, bank) => bank ? sink(V / Math.sqrt(LOAD[bank])) * LOAD[bank] ** 1.5 : sink(V);
  const radius = (V, bank) => bank ? (V / 3.6) ** 2 / (G * TAN[bank]) : 0;
  // Height the airspeed could buy back, relative to 100 km/h cruise (total-energy height).
  const energy = (V) => ((V / 3.6) ** 2 - (100 / 3.6) ** 2) / (2 * G);
  const r2 = (v) => Math.round(v * 100) / 100;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Days. Difficulty 0 is the final-glide drill; 1–3 are the campaign days.
  const DAYS = [
    { goal: 5200, release: 1000, wind: 1.5, sink: [0.5, 0.9], W: [2.2, 3.2], R: [160, 240], gap: [2400, 3200],
      blue: 0.3, base: 1450, ticks: 420, ridge: 0, rival: 0.9 },
    { goal: 24000, release: 750, wind: 2, sink: [0.6, 1.1], W: [3.0, 4.4], R: [170, 270], gap: [1700, 2700],
      blue: 0.25, base: 1650, ticks: 540, dusk: 660, ridge: 0, rival: 1.0 },
    { goal: 32000, release: 800, wind: -1, sink: [0.7, 1.2], W: [2.7, 4.0], R: [150, 250], gap: [2000, 3200],
      blue: 0.5, base: 1750, ticks: 1000, ridge: 0, rival: 1.1 },
    { goal: 40000, release: 850, wind: -2, sink: [0.7, 1.1], W: [3.0, 4.4], R: [140, 240], gap: [2200, 3500],
      blue: 0.6, base: 1850, ticks: 1400, ridge: 380, rival: 1.2 },
  ];
  const KINDS = ['village', 'field', 'slope'];

  // A small PRNG for building a day from (seed, difficulty) without touching the kernel's stream.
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
  const between = (r, [lo, hi]) => lo + (hi - lo) * r();

  // Terrain is a pure function of the stored terrain parameters.
  function ground(T, x) {
    let g = T.base + T.a1 * Math.sin(x / 2300 + T.p1) + T.a2 * Math.sin(x / 970 + T.p2) + T.a3 * Math.sin(x / 5100 + T.p3);
    if (T.ridgeH) {
      const d = (x - T.ridgeX) / 700;
      g += T.ridgeH * Math.exp(-d * d);
    }
    // Both airfields sit on flat ground; the home field lies in a broad valley.
    const reachOut = [[0, 600, 500], [T.goal, 900, 2600]];
    for (const [fx, flat, ramp] of reachOut) {
      const d = Math.abs(x - fx);
      if (d < flat + ramp) {
        const k = d < flat ? 1 : 1 - (d - flat) / ramp;
        g = g * (1 - k) + T.field * k;
      }
    }
    return g;
  }

  // Which stretch of the course a position belongs to (shapes the sky there).
  function section(S, x) {
    const f = x / S.goal;
    return PHASES.findIndex(([, end]) => f < end);
  }
  const SECTION_BLUE = [0.1, 0.05, 0.85, 0.35, 0.5];
  const SECTION_W = [1, 1.05, 0.9, 0.8, 0.75];

  function newThermal(S, src, tb, r) {
    const day = DAYS[S.day];
    const sec = section(S, src.x);
    const blueChance = clamp(SECTION_BLUE[sec] * (0.4 + day.blue), 0, 0.95);
    const th = {
      id: S.nextId++,
      x: src.x,
      tb: r2(tb),
      L: Math.round(520 + 420 * r()),
      W: r2(between(r, day.W) * src.f * SECTION_W[sec]),
      R: Math.round(between(r, day.R)),
      blue: r() < blueChance ? 1 : 0,
    };
    S.thermals.push(th);
    return th;
  }

  function build(seed, difficulty, spec = {}) {
    const day = DAYS[difficulty];
    const r = mulberry((seed * 2654435761 + difficulty * 97 + 13) >>> 0);
    const goal = day.goal;
    const T = {
      goal, base: 230 + 60 * r(), field: 260,
      a1: 70 + 50 * r(), a2: 25 + 25 * r(), a3: 90 + 80 * r(),
      p1: 6.28 * r(), p2: 6.28 * r(), p3: 6.28 * r(),
      ridgeX: goal - 5200, ridgeH: day.ridge,
      s0: day.sink[0], s1: day.sink[1] - day.sink[0], ps: 6.28 * r(),
    };
    const wind = r2(day.wind + (spec.windJitter ?? 0));
    const S = {
      day: difficulty, goal, terrain: T, wind,
      cloudbase: day.base, tEnd: day.ticks * DT, tDusk: (day.dusk ?? day.ticks) * DT, t: 0,
      x: 900, z: 0, h: 0, v: 100, vt: 100, bank: 0, xc: 0, th: 0,
      recover: 0, stalls: 0, status: 'playing', ending: null, message: 'msg.release',
      thermals: [], sources: [], nextId: 1, events: [], reward: 0,
      best: 0, climbs: 0, phase: 'release',
    };
    S.h = r2(ground(T, S.x) + day.release);
    // Thermal sources along the course and a little past home for the view.
    for (let x = 1600 + 900 * r(); x < goal + 4000; ) {
      const sec = section(S, x);
      const gapScale = sec === 1 ? 0.8 : sec === 2 ? 1.25 : 1;
      const src = { x: Math.round(x), kind: KINDS[Math.floor(r() * 3)], f: r2(0.8 + 0.4 * r()), next: 0 };
      S.sources.push(src);
      // Some sources already have a thermal going when the flight starts.
      const life = 520 + 420 * r();
      const age = (r() * 1.3 - 0.35) * life;
      const period = 700 + 400 * r();
      if (age > 0) {
        const th = newThermal(S, src, -age, r);
        src.next = r2(th.tb + period);
      } else src.next = r2(-age);
      x += between(r, day.gap) * gapScale;
    }
    // In the drill the first source is placed so a careful pilot must judge the glide, not climb.
    if (difficulty === 0) S.thermals = S.thermals.filter((th) => th.x > 2400);
    // On cross-country days the tow pilot drops you within reach of a working cloud.
    else if (!S.thermals.some((th) => th.x < 4500 && !th.blue && th.tb > -0.6 * th.L)) {
      const src = S.sources[0];
      S.thermals = S.thermals.filter((th) => th.x !== src.x);
      const th = newThermal(S, src, 0, r);
      th.blue = 0;
      th.tb = r2(-0.3 * th.L);
      src.next = r2(th.tb + 900);
    }
    // Effective glide ratio through average air at 100 km/h, and a cautious one for final glides.
    S.ld = r2(((100 / 3.6) + wind) / (sink(100) + T.s0 + T.s1 / 2));
    S.ldSafe = r2(0.8 * S.ld);
    S.rival = { x: S.x - 350, z: 0, h: S.h + 20, v: 105, vt: 105, bank: 0, xc: 0, th: 0, mode: 'cruise', weak: 0,
      skill: day.rival, at: null };
    S.lastP = progress(S);
    return S;
  }

  // Life-cycle envelope of a thermal: grows, peaks, decays.
  function strength(S, th, t) {
    const age = t - th.tb;
    if (age < 0 || age > th.L) return 0;
    const u = age / th.L;
    const env = u < 0.25 ? u / 0.25 : u < 0.7 ? 1 : (1 - u) / 0.3;
    // Thermals fade over the last 30% of the day's light; on a short day the deadline comes first.
    const late = (S.tDusk - t) / S.tDusk;
    const dayF = late < 0.3 ? 0.35 + 0.65 * (late / 0.3) : 1;
    return th.W * env * dayF;
  }
  const thermalX = (S, th, t) => th.x + S.wind * (t - th.tb);

  // Vertical speed of the air at a point (m/s, positive is rising).
  function air(S, x, z, h, t) {
    const T = S.terrain;
    // Between thermals the air sinks; inside a thermal's core the rising column replaces it.
    const background = -(T.s0 + T.s1 * (0.5 + 0.5 * Math.sin(x / 1700 + T.ps)));
    const agl = h - ground(T, x);
    const lowF = clamp(agl / 260, 0.3, 1);
    const topF = clamp((S.cloudbase - h) / 220, 0, 1);
    let lift = 0;
    let core = 0;
    for (const th of S.thermals) {
      const dx = x - thermalX(S, th, t);
      if (dx > 2.3 * th.R || dx < -2.3 * th.R) continue;
      const s = strength(S, th, t);
      if (!s) continue;
      const d = Math.sqrt(dx * dx + z * z);
      if (d < th.R) {
        const k = 1 - (d / th.R) ** 2;
        lift += s * k * lowF * topF;
        core = Math.max(core, k);
      } else if (d < 2.2 * th.R) lift -= 0.35 * s * Math.sin(Math.PI * (d - th.R) / (1.2 * th.R));
    }
    return background * (1 - core) + lift;
  }

  // MacCready speed-to-fly in straight flight for the local air (m/s) and wind.
  function speedToFly(S, w) {
    let best = 100;
    let bestCost = Infinity;
    for (let V = 80; V <= V_MAX; V += V_STEP) {
      const ground = V / 3.6 + S.wind;
      if (ground <= 1) continue;
      const cost = (sink(V) - w + MC) / ground;
      if (cost < bestCost) {
        bestCost = cost;
        best = V;
      }
    }
    return best;
  }

  // While circling, a pilot shifts the circle toward the stronger side (FAA centring technique).
  // The circle's centre creeps toward the core of the thermal it overlaps, at most 5 m/s.
  function centring(S, xc, t) {
    let best = 0;
    let shift = 0;
    for (const th of S.thermals) {
      const dx = thermalX(S, th, t) - xc;
      if (Math.abs(dx) > 1.2 * th.R) continue;
      const s = strength(S, th, t);
      if (s > best) {
        best = s;
        shift = clamp(dx, -5, 5);
      }
    }
    return shift;
  }

  // One 0.5 s sub-step of a glider body (player or rival).
  function fly(S, g, t) {
    const target = g.vt;
    const dv = clamp(target - g.v, -15 * H, 15 * H);
    if (dv) {
      const v0 = g.v / 3.6;
      g.v += dv;
      const v1 = g.v / 3.6;
      g.h -= (v1 * v1 - v0 * v0) / (2 * G);       // speed and height trade through energy
    }
    const vms = g.v / 3.6;
    if (g.bank) {
      const r = radius(g.v, g.bank);
      g.xc += S.wind * H + centring(S, g.xc, t) * H;
      g.th += (vms / r) * H;
      g.x = g.xc + r * Math.sin(g.th);
      g.z = r * Math.cos(g.th);
      g.h += (air(S, g.x, g.z, g.h, t) - turnSink(g.v, g.bank)) * H;
    } else {
      g.x += (vms + S.wind) * H;
      g.z = 0;
      g.h += (air(S, g.x, 0, g.h, t) - sink(g.v)) * H;
    }
    if (g.h > S.cloudbase - 30) g.h = S.cloudbase - 30;
  }

  function roll(g, bank) {
    if (bank && !g.bank) {
      g.xc = g.x;
      g.th = 0;
    } else if (!bank && g.bank) {
      g.z = 0;
    } else if (bank && g.bank) {
      // Keep the same centre when tightening or widening.
      g.xc = g.x - radius(g.v, bank) * Math.sin(g.th);
    }
    g.bank = bank;
  }

  // The rival pilot flies a fixed, decent but unhurried plan.
  function rivalPlan(S) {
    const R = S.rival;
    if (R.mode === 'out' || R.mode === 'home') return;
    const t = S.t;
    const w = air(S, R.x, R.z, R.h, t);
    const agl = R.h - ground(S.terrain, R.x);
    const need = (S.goal - R.x) / S.ldSafe + 120;
    if (R.mode === 'climb') {
      const net = w - turnSink(R.v, R.bank);
      R.weak = net < 0.35 * R.skill ? R.weak + 1 : 0;
      if (R.h > S.cloudbase - 160 || R.weak >= 4 || agl > need + 150) {
        roll(R, 0);
        R.mode = 'cruise';
        R.vt = 110;
      }
      return;
    }
    R.vt = w < -1 ? 130 : w > 0.5 ? 95 : 110;
    if (w > 1.1 * R.skill && R.h < S.cloudbase - 250 && agl < need) {
      roll(R, 2);
      R.vt = 90;
      R.v = Math.max(R.v, 90);
      R.mode = 'climb';
      R.weak = 0;
      S.events.push({ k: 'rival-climb' });
    }
  }

  function phaseOf(S) {
    const f = S.x / S.goal;
    return PHASES.find(([, end]) => f < end)[0];
  }

  function progress(S) {
    if (S.status === 'won') return 1;
    if (S.status === 'lost') return 0;
    // Use the circle's centre while turning: the position around the circle is not progress.
    const x = S.bank ? S.xc : S.x;
    // Total-energy height above the home field; hills on the way only matter if you hit them.
    const agl = S.h + energy(S.v) - S.terrain.field;
    const reach = Math.max(0, agl - 60) * S.ld;
    const remaining = S.goal - x;
    const spare = reach - remaining;
    // Once a cautious final glide clears every hill to home, distance flown matters most.
    const value = margin(S, x, S.h + energy(S.v)) >= 60
      ? 1.3 * S.goal + 0.5 * x + 0.05 * spare
      : spare <= 0 ? x + reach : S.goal + 0.3 * spare;
    return clamp(value / (1.85 * S.goal), 0, 0.999);
  }

  // Lowest clearance (m) above the terrain along a cautious straight glide home, minus a 100 m reserve.
  // This is what a glide computer shows as arrival height when no hill is in the way.
  function margin(S, x = S.x, h = S.h) {
    // The home field itself bounds the answer; skip the terrain scan when even that fails.
    let worst = h - (S.goal - x) / S.ldSafe - S.terrain.field;
    if (worst < 100) return worst - 100;
    const step = 500;
    for (let p = x; ; p = Math.min(S.goal, p + step)) {
      const clear = h - (p - x) / S.ldSafe - ground(S.terrain, p);
      if (clear < worst) worst = clear;
      if (p >= S.goal) break;
    }
    return worst - 100;
  }
  const arrival = (S) => Math.round(margin(S));

  const controls = [
    { id: 'wait', idle: true },
    { id: 'faster' },
    { id: 'slower' },
    { id: 'steeper' },
    { id: 'shallower' },
  ];

  function legal(S) {
    if (S.status !== 'playing') return [];
    if (S.recover) return [controls[0]];
    return controls.filter(({ id }) => id === 'wait'
      || (id === 'faster' && S.vt < V_MAX)
      || (id === 'slower' && S.vt > V_MIN)
      || (id === 'steeper' && S.bank < BANKS.length - 1)
      || (id === 'shallower' && S.bank > 0));
  }

  function apply(S, action, tools) {
    S.events = [];
    const emit = (e) => S.events.push(e);
    const before = S.lastP;
    if (S.recover) S.recover -= 1;
    switch (action.id) {
      case 'faster': S.vt = Math.min(V_MAX, S.vt + V_STEP); emit({ k: 'pitch', d: -1 }); break;
      case 'slower': S.vt = Math.max(V_MIN, S.vt - V_STEP); emit({ k: 'pitch', d: 1 }); break;
      case 'steeper':
        // Rolling in from straight flight pulls up to thermalling speed: speed turns into height.
        if (!S.bank) S.vt = Math.min(S.vt, 100);
        roll(S, S.bank + 1);
        emit({ k: 'bank', b: S.bank });
        break;
      case 'shallower': roll(S, S.bank - 1); emit({ k: 'bank', b: S.bank }); break;
      default: break;
    }
    rivalPlan(S);
    const phase0 = S.phase;
    const climbing = S.bank > 0;
    const h0 = S.h;
    for (let i = 0; i < SUB && S.status === 'playing'; i++) {
      const t = S.t + i * H;
      fly(S, S, t);
      // A stall happens below the stall speed for the current load factor.
      if (S.v < stallSpeed(S.bank) - 0.01) {
        const loss = S.bank >= 2 ? 120 : 60;
        S.h -= loss;
        S.stalls += 1;
        roll(S, 0);
        S.v = 85;
        S.vt = Math.max(S.vt, 100);
        S.recover = 2;
        S.message = 'msg.stall';
        emit({ k: 'stall', loss });
      }
      const R = S.rival;
      if (R.mode !== 'out' && R.mode !== 'home') {
        fly(S, R, t);
        if (R.h - ground(S.terrain, R.x) <= 0) { R.mode = 'out'; R.at = Math.round(R.x); emit({ k: 'rival-out' }); }
        else if (R.x >= S.goal) { R.mode = 'home'; R.at = Math.round(S.t + i * H); emit({ k: 'rival-home' }); }
      }
      const agl = S.h - ground(S.terrain, S.x);
      if (S.x >= S.goal && agl > 0) {
        S.status = 'won';
        S.ending = 'home';
        S.message = 'msg.home';
        emit({ k: 'home' });
      } else if (agl <= 0) {
        S.h = ground(S.terrain, S.x);
        S.status = 'lost';
        S.ending = 'landout';
        S.message = 'msg.landout';
        emit({ k: 'landout' });
      }
    }
    S.t += DT;
    // New thermals bubble up from their sources (the hidden part of the sky).
    for (const src of S.sources) {
      while (src.next <= S.t) {
        const th = newThermal(S, src, src.next, tools.rand);
        src.next = r2(th.tb + 700 + 400 * tools.rand());
      }
    }
    S.thermals = S.thermals.filter((th) => S.t - th.tb < th.L + 260);
    if (S.status === 'playing' && S.t >= S.tEnd) {
      S.status = 'lost';
      S.ending = 'sunset';
      S.message = 'msg.sunset';
      emit({ k: 'sunset' });
    }
    // Round the continuous state so Node and the browser hash identical JSON.
    for (const g of [S, S.rival]) {
      g.x = r2(g.x); g.z = r2(g.z); g.h = r3(g.h); g.v = r2(g.v); g.xc = r2(g.xc); g.th = r3(g.th % (2 * Math.PI));
    }
    const w = air(S, S.x, S.z, S.h, S.t);
    S.vario = r2(w - turnSink(S.v, S.bank));
    S.netto = r2(w);
    if (S.status === 'playing') {
      if (climbing && S.h > h0 && S.vario > 0.8 && S.message !== 'msg.climb') { S.message = 'msg.climb'; }
      if (S.h >= S.cloudbase - 31 && h0 < S.cloudbase - 31) { S.message = 'msg.cloudbase'; emit({ k: 'cloudbase' }); S.climbs += 1; }
      if (!S.bank && S.netto > 1.2 && S.message !== 'msg.lift') { S.message = 'msg.lift'; emit({ k: 'lift', w: S.netto }); }
      if (!S.bank && S.netto < -1.6 && S.message !== 'msg.sink') { S.message = 'msg.sink'; emit({ k: 'sink', w: S.netto }); }
      S.phase = phaseOf(S);
      if (S.phase !== phase0) emit({ k: 'phase', id: S.phase });
      if (S.phase === 'final' && arrival(S) > 0 && !S.finalCalled) { S.finalCalled = true; emit({ k: 'final-glide' }); }
    }
    S.best = Math.max(S.best, Math.round(S.x));
    S.lastP = progress(S);
    S.reward = r3(10 * (S.lastP - before) + (S.status === 'won' ? 1 : S.status === 'lost' ? -1 : 0));
  }

  // True when the glider sits in the core of a thermal that has no cloud over it (a blue thermal).
  function inBlueCore(S) {
    return S.thermals.some((th) => {
      if (!th.blue || !strength(S, th, S.t)) return false;
      const dx = S.x - thermalX(S, th, S.t);
      return Math.sqrt(dx * dx + S.z * S.z) < 0.7 * th.R;
    });
  }

  function tags(S, action) {
    if (S.recover || S.status !== 'playing') return [];
    const out = skillTags(S, action);
    // Facts the pilot acts on: speeding up once the glide computer shows home in reach (K4), and
    // circling in cloudless lift rising from a warm source (K5).
    if (action.id === 'faster' && !S.bank && margin(S) >= 0) out.push('K4:follow');
    if (action.id === 'steeper' && !S.bank && air(S, S.x, S.z, S.h, S.t) >= 1 && inBlueCore(S)) out.push('K5:follow');
    return out;
  }

  function skillTags(S, action) {
    const w = air(S, S.x, S.z, S.h, S.t);
    const stf = speedToFly(S, w);
    switch (action.id) {
      case 'slower':
        if (S.vt - V_STEP < stallSpeed(S.bank) + 3) return ['K1:violate'];
        if (!S.bank && w <= -0.5 && S.vt - V_STEP < stf - 10) return ['K2:violate'];
        if (!S.bank && S.vt > stf + 10) return ['K2:follow'];
        return [];
      case 'faster':
        if (S.v < stallSpeed(S.bank) + 10) return ['K1:follow'];
        if (!S.bank && S.vt < stf - 10) return ['K2:follow'];
        return [];
      case 'steeper':
        if (S.v < stallSpeed(S.bank + 1) + 3) return ['K1:violate'];
        if (!S.bank && w < 0.3) return ['K3:violate'];
        if (!S.bank && w >= 1.2 && S.h < S.cloudbase - 150) return ['K3:follow'];
        return [];
      case 'shallower':
        if (S.bank === 1 && w - turnSink(S.v, S.bank) < 0) return ['K3:follow'];
        return [];
      default:
        return [];
    }
  }

  function visibleClouds(S) {
    const out = [];
    for (const th of S.thermals) {
      if (th.blue) continue;
      const age = S.t - th.tb;
      if (age < CLOUD_LAG * th.L || age > th.L + 200) continue;
      const cx = thermalX(S, th, S.t);
      const dx = cx - S.x;
      if (dx < -VIEW_BACK || dx > VIEW_AHEAD) continue;
      const u = age / th.L;
      const stage = u < 0.35 ? 'growing' : u < 0.8 ? 'mature' : 'decaying';
      const full = th.W >= 3 ? 3 : th.W >= 2.4 ? 2 : 1;
      const size = stage === 'growing' ? Math.min(full, u < 0.22 ? 1 : 2) : stage === 'mature' ? full : u > 1 ? 1 : Math.max(1, full - 1);
      const birds = stage === 'mature' && strength(S, th, S.t) >= 2.6;
      out.push({ id: th.id, dx: Math.round(dx), x: cx, stage, size, birds, W: th.W, R: th.R, age, L: th.L });
    }
    return out.sort((a, b) => a.dx - b.dx);
  }

  function visibleGround(S) {
    return S.sources.filter((s) => s.x - S.x > -VIEW_BACK && s.x - S.x < VIEW_AHEAD)
      .map((s) => ({ dx: Math.round(s.x - S.x), kind: s.kind }));
  }

  const rules = window.GAME_RULES = {
    TICK_MS, DT, VS, V_MIN, V_MAX, BANKS, LOAD, PHASES: PHASES.map(([id]) => id), DAYS,
    sink, turnSink, stallSpeed, radius, speedToFly, air, ground, arrival, visibleClouds, visibleGround,
    strength, thermalX, build,
    init(seed) {
      return build(seed, 1);
    },
    actions: legal,
    apply,
    status: (S) => S.status,
    phase: (S) => S.phase,
    progress,
    tags,
    env: {
      observe(S) {
        const R = S.rival;
        return {
          day: S.day,
          phase: S.phase,
          distance: Math.round(S.goal - S.x),
          altitude: Math.round(S.h),
          agl: Math.round(S.h - ground(S.terrain, S.x)),
          airspeed: Math.round(S.v),
          target: S.vt,
          bank: S.bank,
          vario: S.vario ?? 0,
          netto: S.netto ?? 0,
          wind: S.wind,
          cloudbase: S.cloudbase,
          timeLeft: Math.round(S.tEnd - S.t),
          recovering: S.recover > 0,
          arrival: arrival(S),
          clouds: visibleClouds(S).slice(0, 8).map(({ dx, stage, size, birds }) => ({ dx, stage, size, birds })),
          ground: visibleGround(S).slice(0, 6),
          rival: { dx: Math.round(R.x - S.x), dh: Math.round(R.h - S.h), circling: R.bank > 0, mode: R.mode },
        };
      },
      reward: (S) => S.reward,
      task({ difficulty }, random) {
        return { windJitter: Math.round((random() - 0.5) * 100) / 100 };
      },
      setup(S, { difficulty, spec }) {
        const fresh = build(S.seed, difficulty, spec);
        for (const key of Object.keys(S)) if (!['_rng', 'seed', 'turn', 'log'].includes(key)) delete S[key];
        Object.assign(S, fresh);
      },
      verify(S) {
        const won = S.status === 'won';
        const minutes = Math.max(0, Math.round((S.tEnd - S.t) / 60));
        const beatRival = won && S.rival.mode !== 'home' ? 1 : 0;
        return {
          success: won,
          outcome: S.status,
          score: won ? 100 + minutes + 20 * beatRival : Math.round(50 * S.best / S.goal),
          metrics: { distance: S.best, stalls: S.stalls, minutesToSpare: won ? minutes : 0, beatRival },
        };
      },
      counterfactual(S) {
        const variants = [{ ...S, _rng: (S._rng ^ 0x5bd1e995) >>> 0 }];
        // Sources whose next thermal has not formed yet are invisible to the pilot.
        variants.push({ ...S, sources: S.sources.map((src) => ({ ...src, next: r2(src.next + 97) })) });
        // A blue (cloudless) thermal far from both gliders cannot be felt or seen.
        const far = (th) => {
          const cx = thermalX(S, th, S.t);
          return [S, S.rival].every((g) => Math.abs(g.x - cx) > 3 * th.R + 400);
        };
        const hidden = S.thermals.filter((th) => far(th) && (th.blue
          || S.t - th.tb < CLOUD_LAG * th.L || thermalX(S, th, S.t) - S.x > VIEW_AHEAD
          || thermalX(S, th, S.t) - S.x < -VIEW_BACK));
        if (hidden.length) {
          const ids = new Set(hidden.map((th) => th.id));
          variants.push({ ...S, thermals: S.thermals.map((th) => ids.has(th.id) ? { ...th, W: r2(th.W * 0.6), R: th.R + 20 } : th) });
        }
        return variants;
      },
    },
  };
})();
