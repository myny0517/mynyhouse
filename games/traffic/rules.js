// Green Wave — signal-timing rules. Classic script: runs identically in the browser and the Node VM.
// Sources (design/knowledge.json): FHWA Traffic Signal Timing Manual (FHWA-HOP-08-024, 2008)
//   ch.3 §3.3.2 saturation flow, §3.3.3 lost time 4 s/phase, §3.3.4 c = s·g/C, §3.3.5 v/c > 1 queues accumulate,
//   §3.4.1 Table 3-3 LOS by control delay, §3.4.3 25 ft per queued vehicle;
//   ch.6 §6.6.2 Webster C = (1.5L + 5)/(1 − Y), §6.6.3 splits with equal critical v/c, §6.3.4/6.6.2 offsets = travel time.
// One period = 10 simulated minutes. The player may retime up to CHANGES times, then runs the period.
(function () {
  const PERIOD_S = 600;
  const PERIODS = 12;                 // 07:00 → 09:00
  const LOST = 4;                     // s lost per phase (start-up + clearance), STM §3.3.3
  const PHASES = 2;
  const L = LOST * PHASES;            // lost time per cycle
  const SAT = 1800;                   // veh/h/lane prevailing saturation flow, STM §3.4.3
  const CYCLE_MIN = 40, CYCLE_MAX = 150, CYCLE_STEP = 10;
  const SHARE_MIN = 25, SHARE_MAX = 80, SHARE_STEP = 5;
  const OFFSET_STEP = 5;
  const CHANGES = 3;
  const CYCLE_FROM = 3;               // the overnight plan can only be trimmed until the tower is handed over at the school run
  const CAR_M = 7.6;                  // 25 ft of queue per vehicle, STM §3.4.3
  const SPEED = 50 / 3.6;             // progression speed, m/s
  const LOS_D = 55;                   // s/veh, STM Table 3-3 (LOS D upper bound)
  const T_H = PERIOD_S / 3600;

  // Approaches: 0 = eastbound on Main (inbound, toward downtown), 1 = westbound, 2 = northbound cross, 3 = southbound cross.
  const LANES = [2, 2, 1, 1];
  // Junction layout along Main Street, west to east. Block = metres of street feeding each approach.
  const JUNCTIONS = [
    { id: 'oak', opens: 0, blocks: [260, 230, 100, 95], link: 0 },
    { id: 'elm', opens: 3, blocks: [190, 230, 95, 100], link: 190 },
    { id: 'pine', opens: 7, blocks: [200, 260, 100, 95], link: 200 },
  ];
  // Base demand by period (veh/h). Main inbound ramps to a peak; each cross street has its own rush.
  const MAIN = [1150, 1260, 1360, 1450, 1530, 1610, 1700, 1830, 1960, 2050, 1990, 1860];
  const CROSS = {
    oak: [330, 370, 400, 420, 430, 430, 420, 410, 400, 390, 380, 370],
    elm: [140, 180, 260, 520, 640, 620, 430, 240, 210, 200, 190, 180],
    pine: [190, 200, 210, 220, 240, 260, 290, 520, 640, 600, 470, 380],
  };
  const MAIN_SHARE = [1, 0.94, 0.88];       // part of inbound Main demand that reaches each junction
  const SCALE = [0, 0.68, 1, 1.07, 1.12];   // difficulty rungs 1..4

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const r1 = (x) => Math.round(x * 10) / 10;
  const mod = (x, m) => ((x % m) + m) % m;
  const travel = (k) => JUNCTIONS[k].link / SPEED;
  const idealOffset = (k, C) => mod(Math.round(travel(k)), C);
  const circ = (a, b, C) => { const d = mod(a - b, C); return Math.min(d, C - d); };
  const storage = (k, i) => Math.floor(JUNCTIONS[k].blocks[i] / CAR_M);  // vehicles per lane

  // Seeded demand noise in [-1, 1], derived from the hidden noise seed (no stored table).
  function noise(S, i) {
    let h = Math.imul(S.noiseSeed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return (h >>> 0) / 2147483648 - 1;
  }

  function demand(S, k, period) {
    const p = clamp(period, 0, PERIODS - 1);
    const j = JUNCTIONS[k];
    const shift = S.shift[k];
    const cp = clamp(p - shift, 0, PERIODS - 1);
    const n = noise(S, p * 12 + k * 4 + 0);
    const scale = S.scale;
    const main = MAIN[p] * MAIN_SHARE[k] * scale;
    const cross = CROSS[j.id][cp] * scale * S.crossBias[k];
    return [
      main * (1 + 0.06 * n),
      main * 0.36 * (1 + 0.06 * noise(S, p * 12 + k * 4 + 1)),
      cross * (1 + 0.08 * noise(S, p * 12 + k * 4 + 2)),
      cross * 0.72 * (1 + 0.08 * noise(S, p * 12 + k * 4 + 3)),
    ];
  }

  // Time-of-day plan: the typical demand expected next period (no seed noise, no shifted rush).
  function forecast(S, k, period) {
    const p = clamp(period, 0, PERIODS - 1);
    const main = MAIN[p] * MAIN_SHARE[k] * S.scale;
    const cross = CROSS[JUNCTIONS[k].id][p] * S.scale;
    return [main, main * 0.36, cross, cross * 0.72].map(Math.round);
  }

  // Effective green per approach for junction k at the current timing.
  function greens(S, k) {
    const C = S.cycle;
    const share = S.junctions[k].share / 100;
    const gMain = (C - L) * share;
    const gCross = (C - L) * (1 - share);
    return [gMain, gMain, gCross, gCross];
  }

  // Critical flow ratios for the coming period: the larger of the time-of-day plan and the last counts.
  function ratios(S, k) {
    const plan = forecast(S, k, S.period);
    const f = S.junctions[k].flows.map((x, i) => Math.max(x, plan[i]));
    const yMain = Math.max(f[0] / (SAT * LANES[0]), f[1] / (SAT * LANES[1]));
    const yCross = Math.max(f[2] / (SAT * LANES[2]), f[3] / (SAT * LANES[3]));
    return { yMain, yCross, Y: yMain + yCross };
  }
  const openJunctions = (S) => S.junctions.map((j, k) => k).filter((k) => S.junctions[k].open);
  // Webster's optimum for the critical (highest-Y) open junction, STM §6.6.2 Eq. 6-1.
  function webster(S) {
    const Y = Math.max(...openJunctions(S).map((k) => ratios(S, k).Y));
    if (Y >= 0.95) return { Y, C0: CYCLE_MAX };
    return { Y, C0: clamp((1.5 * L + 5) / (1 - Y), CYCLE_MIN, CYCLE_MAX) };
  }
  // Equal critical v/c split target, STM §6.6.3.
  function shareTarget(S, k) {
    const { yMain, yCross } = ratios(S, k);
    return 100 * yMain / Math.max(1e-6, yMain + yCross);
  }

  // Proportion of eastbound arrivals on green at a downstream junction, from offset vs travel time.
  function arrivalsOnGreen(S, k, lambda) {
    if (k === 0 || !S.junctions[k - 1].open) return lambda;
    const C = S.cycle;
    const a = Math.cos(2 * Math.PI * circ(S.junctions[k].offset, idealOffset(k, C), C) / C);
    return a >= 0 ? lambda + a * (0.92 - lambda) : lambda * (1 + 0.85 * a);
  }

  // One approach over one period: capacity c = s·g/C (STM Eq. 3-2), uniform delay d1 with progression
  // factor, incremental delay d2, residual queue q1 (v/c > 1 queues grow, STM §3.3.5) and peak queue per lane.
  function approach(S, k, i, v, g) {
    const C = S.cycle;
    const lambda = g / C;
    const cap = SAT * LANES[i] * lambda;
    const X = v / cap;
    const P = i === 0 ? arrivalsOnGreen(S, k, lambda) : lambda;
    const PF = clamp((1 - P) / (1 - lambda), 0.15, 1.8);
    const d1 = 0.5 * C * (1 - lambda) ** 2 / (1 - Math.min(1, X) * lambda);
    const d2 = 900 * T_H * ((X - 1) + Math.sqrt((X - 1) ** 2 + 4 * X / (cap * T_H)));
    const arrivals = v * T_H;
    const q1 = Math.max(0, S.junctions[k].queues[i] + arrivals - cap * T_H);
    const peak = (q1 + (1 - P) * v * C / 3600) / LANES[i];
    return { cap, X, P, PF, d1, d2, q1, peak, arrivals };
  }

  // Worst expected peak queue ÷ block storage next period, from the time-of-day plan and the last counts.
  function expectedFill(S) {
    let worst = 0;
    for (const k of openJunctions(S)) {
      const plan = forecast(S, k, S.period);
      const g = greens(S, k);
      for (let i = 0; i < 4; i++) {
        const v = Math.max(plan[i], S.junctions[k].flows[i]);
        worst = Math.max(worst, approach(S, k, i, v, g[i]).peak / storage(k, i));
      }
    }
    return worst;
  }

  function simulatePeriod(S, tools) {
    const C = S.cycle;
    const period = S.period;
    let delay = 0, vehicles = 0;
    const spills = [];
    const report = [];
    for (const k of openJunctions(S)) {
      const J = S.junctions[k];
      const v = demand(S, k, period);
      const g = greens(S, k);
      const row = { k, x: [], peak: [], wave: 0 };
      for (let i = 0; i < 4; i++) {
        const { X, P, d1, d2, PF, q1, peak, arrivals } = approach(S, k, i, v[i], g[i]);
        const q0 = J.queues[i];
        delay += arrivals * (d1 * PF + d2) + q0 * PERIOD_S / 2;
        vehicles += arrivals;
        J.queues[i] = r1(q1);
        J.flows[i] = Math.round(v[i]);
        J.peaks[i] = r1(peak);
        row.x.push(Math.round(X * 100) / 100);
        row.peak.push(r1(peak));
        if (i === 0 && k > 0) row.wave = Math.round(P * 100);
        if (peak > storage(k, i)) spills.push({ k, i });
      }
      report.push(row);
    }
    S.delay = Math.round(S.delay + delay);
    S.vehicles = Math.round(S.vehicles + vehicles);
    S.avgDelay = r1(S.delay / Math.max(1, S.vehicles));
    const periodDelay = r1(delay / Math.max(1, vehicles));
    S.history.push({ period, cycle: C, delay: periodDelay, spills: spills.length });
    S.lastReport = report;
    S.spill = spills.map(({ k, i }) => k * 4 + i);
    S.events = [];
    if (spills.length) {
      S.events.push(S.warned ? 'gridlock' : 'spillback');
      if (S.warned) { S.status = 'lost'; S.reason = 'gridlock'; }
      S.warned = true;
      S.strikes = S.status === 'lost' ? 2 : 1;   // consecutive periods with a full block; 2 locks the town
    } else {
      S.warned = false;
      S.strikes = 0;
    }
    const best = report.reduce((m, r) => Math.max(m, r.wave), 0);
    if (best >= 75) S.events.push('green-wave');
    S.period += 1;
    S.changes = CHANGES;
    if (S.status === 'playing') {
      for (const [k, J] of JUNCTIONS.entries()) {
        if (!S.junctions[k].open && J.opens === S.period) {
          S.junctions[k].open = true;
          S.junctions[k].flows = demand(S, k, S.period - 1).map(Math.round);
          S.events.push(`open-${J.id}`);
        }
      }
      if (S.period >= PERIODS) {
        const ok = S.avgDelay <= LOS_D;
        S.status = ok ? 'won' : 'lost';
        S.reason = ok ? 'won' : 'los';
      }
    }
    void tools;
  }

  function los(d) {
    return d <= 10 ? 'A' : d <= 20 ? 'B' : d <= 35 ? 'C' : d <= 55 ? 'D' : d <= 80 ? 'E' : 'F';
  }

  const RUN = { id: 'run', idle: true, type: 'run' };

  // K4: while some queue is expected to fill at least 80 % of its block, a change that shortens the worst
  // expected queue follows the storage rule and one that lengthens it violates it.
  function storageTags(S, action) {
    const before = expectedFill(S);
    if (before < 0.8) return [];
    const next = JSON.parse(JSON.stringify(S));
    rules.apply(next, action, null);
    const after = expectedFill(next);
    return after < before - 0.01 ? ['K4:follow'] : after > before + 0.01 ? ['K4:violate'] : [];
  }

  function timingTags(S, id) {
    const [kind, ks] = id.split('-');
    if (kind === 'cycle') {
      const { C0 } = webster(S);
      const next = clamp(S.cycle + (ks === 'up' ? CYCLE_STEP : -CYCLE_STEP), CYCLE_MIN, CYCLE_MAX);
      const before = Math.abs(S.cycle - C0), after = Math.abs(next - C0);
      return after < before - 1e-9 ? ['K1:follow'] : after > before + 1e-9 ? ['K1:violate'] : [];
    }
    const k = Number(ks);
    const J = S.junctions[k];
    if (kind === 'main' || kind === 'cross') {
      const target = shareTarget(S, k);
      const next = J.share + (kind === 'main' ? SHARE_STEP : -SHARE_STEP);
      const before = Math.abs(J.share - target), after = Math.abs(next - target);
      return after < before - 1e-9 ? ['K2:follow'] : after > before + 1e-9 ? ['K2:violate'] : [];
    }
    const ideal = idealOffset(k, S.cycle);
    const next = mod(J.offset + (kind === 'late' ? OFFSET_STEP : -OFFSET_STEP), S.cycle);
    const before = circ(J.offset, ideal, S.cycle), after = circ(next, ideal, S.cycle);
    return after < before - 1e-9 ? ['K3:follow'] : after > before + 1e-9 ? ['K3:violate'] : [];
  }

  const rules = {
    init(seed, tools) {
      const S = {
        period: 0, cycle: 60, changes: CHANGES, scale: 1, difficulty: 2,
        shift: [0, tools.int(-1, 1), tools.int(-1, 1)],
        crossBias: [1, 0.92 + tools.rand() * 0.16, 0.92 + tools.rand() * 0.16],
        noiseSeed: tools.int(1, 0x7fffffff),
        junctions: JUNCTIONS.map((J) => ({ open: J.opens === 0, share: 50, offset: 0,
          flows: [0, 0, 0, 0], queues: [0, 0, 0, 0], peaks: [0, 0, 0, 0] })),
        delay: 0, vehicles: 0, avgDelay: 0, history: [], lastReport: [], spill: [], warned: false, strikes: 0,
        events: [], status: 'playing', reason: '', lastAction: null,
      };
      S.junctions[0].flows = demand(S, 0, 0).map(Math.round);
      return S;
    },

    actions(S) {
      const out = [];
      if (S.changes > 0) {
        if (S.period >= CYCLE_FROM && S.cycle < CYCLE_MAX) out.push({ id: 'cycle-up', type: 'cycle' });
        if (S.cycle > CYCLE_MIN) out.push({ id: 'cycle-down', type: 'cycle' });
        for (const k of openJunctions(S)) {
          const J = S.junctions[k];
          if (J.share < SHARE_MAX) out.push({ id: `main-${k}`, type: 'main' });
          if (J.share > SHARE_MIN) out.push({ id: `cross-${k}`, type: 'cross' });
          if (k > 0) {
            out.push({ id: `early-${k}`, type: 'offset' });
            out.push({ id: `late-${k}`, type: 'offset' });
          }
        }
      }
      out.push(RUN);
      return out;
    },

    apply(S, action, tools) {
      const id = action.id;
      S.events = [];
      S.lastAction = id;
      if (id === 'run') { simulatePeriod(S, tools); return; }
      S.changes -= 1;
      const [kind, ks] = id.split('-');
      const k = Number(ks);
      if (id === 'cycle-up') S.cycle = Math.min(CYCLE_MAX, S.cycle + CYCLE_STEP);
      else if (id === 'cycle-down') S.cycle = Math.max(CYCLE_MIN, S.cycle - CYCLE_STEP);
      if (id.startsWith('cycle')) {
        for (const J of S.junctions) J.offset = mod(J.offset, S.cycle);
      } else if (kind === 'main') S.junctions[k].share += SHARE_STEP;
      else if (kind === 'cross') S.junctions[k].share -= SHARE_STEP;
      else if (kind === 'early') S.junctions[k].offset = mod(S.junctions[k].offset - OFFSET_STEP, S.cycle);
      else if (kind === 'late') S.junctions[k].offset = mod(S.junctions[k].offset + OFFSET_STEP, S.cycle);
    },

    status: (S) => S.status,
    phase: (S) => (S.period < 3 ? 'dawn' : S.period < 7 ? 'school' : 'peak'),

    tags(S, action) {
      const id = action.id;
      if (id === 'run') return [];
      return [...timingTags(S, id), ...storageTags(S, action)];
    },

    progress(S) {
      if (S.status === 'won') return 1;
      if (S.status === 'lost') return 0;
      let worst = 0;
      for (const k of openJunctions(S)) {
        const J = S.junctions[k];
        const g = greens(S, k);
        for (let i = 0; i < 4; i++) {
          const cap = SAT * LANES[i] * g[i] / S.cycle;
          worst = Math.max(worst, J.flows[i] / cap, J.peaks[i] / storage(k, i));
        }
      }
      const time = S.period / PERIODS;
      return clamp(0.45 * time + 0.3 * (1 - clamp(worst - 0.6, 0, 1)) + 0.25 * (1 - clamp(S.avgDelay / 80, 0, 1)), 0, 1);
    },

    env: {
      observe(S) {
        return {
          period: S.period, periods: PERIODS, cycle: S.cycle, changes: S.changes,
          avgDelay: S.avgDelay, warned: S.warned,
          junctions: S.junctions.map((J, k) => ({
            open: J.open, share: J.share, offset: J.offset, travel: Math.round(travel(k)),
            flows: J.flows.slice(), forecast: J.open ? forecast(S, k, S.period) : [0, 0, 0, 0], queues: J.queues.slice(), peaks: J.peaks.slice(),
            storage: [0, 1, 2, 3].map((i) => storage(k, i)),
          })),
        };
      },
      task({ difficulty }, random) {
        return { scale: SCALE[difficulty], jitter: Math.round(random() * 100) / 100 };
      },
      setup(S, { difficulty, spec }) {
        S.difficulty = difficulty;
        S.scale = spec.scale * (1 + (spec.jitter - 0.5) * 0.02);
        S.junctions[0].flows = demand(S, 0, 0).map(Math.round);
      },
      verify(S) {
        return { success: S.status === 'won', outcome: S.status, score: Math.round(100 - S.avgDelay),
          metrics: { avgDelay: S.avgDelay, periods: S.period, los: los(S.avgDelay) } };
      },
      counterfactual(S) {
        // Future demand noise and the cross-street rush timing are not yet observable.
        return [
          { ...S, noiseSeed: (S.noiseSeed ^ 0x2545f491) >>> 0 },
          { ...S, shift: S.shift.map((x, k) => (k && !S.junctions[k].open ? -x || 1 : x)) },
          { ...S, _rng: (S._rng ^ 0x5bd1e995) >>> 0 },
        ];
      },
    },
  };

  const root = typeof window !== 'undefined' ? window : globalThis;
  root.GAME_RULES = rules;
  root.GreenWave = {
    PERIODS, PERIOD_S, CYCLE_FROM, LOST, L, SAT, LANES, JUNCTIONS, CHANGES, CYCLE_MIN, CYCLE_MAX, SHARE_MIN, SHARE_MAX,
    LOS_D, CAR_M, SPEED, storage, travel, idealOffset, forecast, webster, shareTarget, ratios, greens, demand, los,
  };
})();
