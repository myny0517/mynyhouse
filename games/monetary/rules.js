// Twelve Months at the Bank rules. Pure: no DOM, no Math.random, no clock. Only S and the kernel tools.
// One turn is one policy meeting: decide the rate, then face the press. The economy then moves
// one month. Rate moves reach demand two to three meetings later; words reach expectations now.
// Rule ids (design/knowledge.json): K1 Taylor rule, K2 policy lags, K3 supply-shock look-through,
// K4 no lasting Phillips-curve trade-off, K5 forward guidance and credibility.
(() => {
  const TARGET = 2;        // inflation target, % a year (Fed and ECB both target 2%)
  const RSTAR = 2;         // neutral real rate in Taylor (1993)
  const USTAR = 4.5;       // natural rate of unemployment in this economy
  const OKUN = 0.5;        // unemployment falls 0.5 pt per 1 pt of positive output gap (Okun)
  const MOVES = { 'cut-50': -0.5, 'cut-25': -0.25, hold: 0, 'hike-25': 0.25, 'hike-50': 0.5 };
  const SAYS = ['say-tighten', 'say-steady', 'say-ease'];
  const PHASES = ['calm', 'oil', 'boom', 'crunch'];
  // Difficulty ladder. The browser campaign (reset without a task) plays rung 2.
  const LADDER = {
    0: { months: 6, scale: 0.5, tol: 0.95, uTol: 1.5, credMin: 25, start: 0.8 },
    1: { months: 9, scale: 0.8, tol: 1.1, uTol: 1.5, credMin: 30, start: 1.4 },
    2: { months: 12, scale: 1.0, tol: 1.0, uTol: 1.4, credMin: 35, start: 2.0 },
    3: { months: 12, scale: 1.25, tol: 0.8, uTol: 1.2, credMin: 45, start: 2.3 },
  };
  const C = { persist: 0.75, is: 0.8, slope: 0.28 }; // IS persistence, rate sensitivity, Phillips slope
  const r2 = (x) => Math.round(x * 100) / 100;
  const q = (x) => Math.round(x * 4) / 4;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // ---- the economy, one month -------------------------------------------------------------
  // Pure transition used both by play and by the forecast the tags rely on.
  function advance(E, shock, fc) {
    const h = E.rr;                                    // real-rate history, oldest first
    const lag = (h[h.length - 3] + h[h.length - 4]) / 2; // the rate set 2-3 meetings ago bites now
    const anchor = E.cred / 100;
    const gap = C.persist * E.gap - C.is * (lag - RSTAR) - 0.3 * fc * E.cred / 100 + shock.demand
      - 0.3 * shock.supply;                            // dearer energy also squeezes real incomes
    const core = 0.68 * E.core + 0.32 * E.expect + C.slope * E.gap;    // expectations-augmented Phillips curve
    const energy = 0.5 * E.energy + shock.supply;                  // a supply shock fades by half each month
    const headline = core + energy;
    const expect = E.expect + 0.45 * (anchor * (TARGET - E.expect) + (1 - anchor) * (headline - E.expect));
    return { ...E, gap, core, energy, headline, expect, rr: [...h.slice(1), E.rate - E.expect] };
  }
  const econ = (S) => ({ gap: S.gap, core: S.core, energy: S.energy, headline: S.headline,
    expect: S.expect, cred: S.cred, rate: S.rate, rr: S.rr });

  // What the staff forecast says two meetings out if nothing new happens.
  function forecast(S, rate = S.rate) {
    let E = { ...econ(S), rate };
    for (let i = 0; i < 2; i++) E = advance(E, { demand: 0, supply: 0 }, 0);
    return E;
  }
  // Taylor (1993): i = r* + pi + 0.5 (pi - 2) + 0.5 y, on forecast core inflation and gap.
  function taylor(S) {
    const F = forecast(S);
    return clamp(q(RSTAR + F.core + 0.5 * (F.core - TARGET) + 0.5 * F.gap), 0, 12);
  }
  const unemployment = (gap) => USTAR - OKUN * gap;
  const pain = (S) => (S.headline - TARGET) ** 2 + (unemployment(S.gap) - USTAR) ** 2;

  // ---- scenario --------------------------------------------------------------------------
  function schedule(t, cfg) {
    const n = cfg.months, sc = cfg.scale;
    const shocks = Array.from({ length: n }, () => ({ demand: r2((t.rand() - 0.5) * 0.3 * sc), supply: r2((t.rand() - 0.5) * 0.2 * sc), news: 'quiet' }));
    const at = (m) => shocks[Math.min(n, m) - 1];
    const span = n / 4;
    const oil = Math.round(span) + 1 + t.int(0, 1);
    const boom = Math.round(2 * span) + 1 + t.int(0, 1);
    const crash = Math.round(3 * span) + t.int(0, 1);
    const oilSize = r2((1.8 + t.rand() * 0.8) * sc);
    Object.assign(at(oil), { supply: oilSize, news: 'oil' });
    Object.assign(at(oil + 1), { supply: r2(oilSize * 0.35), news: 'oil2' });
    const boomSize = r2((0.8 + t.rand() * 0.3) * sc);
    Object.assign(at(boom), { demand: boomSize, news: 'boom' });
    Object.assign(at(boom + 1), { demand: boomSize, news: 'minister' });
    Object.assign(at(crash), { demand: r2(-(0.9 + t.rand() * 0.4) * sc), news: 'crash' });
    return shocks;
  }

  function fresh(t, difficulty) {
    const cfg = LADDER[difficulty];
    const tilt = cfg.start * (0.85 + t.rand() * 0.3);
    const E = { rate: 4.5, core: r2(TARGET + 0.8 * tilt), energy: 0, gap: r2(0.8 * tilt), expect: r2(TARGET + 0.4 * tilt), cred: 70 };
    const rr0 = E.rate - E.expect;
    return {
      difficulty, months: cfg.months, tol: cfg.tol, uTol: cfg.uTol, credMin: cfg.credMin,
      month: 1, stage: 'decide', ...E, headline: E.core, unemp: r2(unemployment(E.gap)), rr: [rr0, rr0, rr0, rr0],
      promise: null, said: null, outlook: null, lastMove: null, pipe: [], outcome: null, cause: null,
      shocks: schedule(t, cfg), news: 'open', events: [], reward: 0,
      history: [{ month: 0, headline: E.core, unemployment: r2(unemployment(E.gap)), rate: E.rate, expect: E.expect }],
      painSum: 0, kept: 0, broken: 0,
      lines: { hawk: 'hawk.open', dove: 'dove.open', press: 'press.open' },
    };
  }

  // ---- actions ---------------------------------------------------------------------------
  function actions(S) {
    if (S.stage === 'press') {
      return [...SAYS.map((id) => ({ id, at: id, type: 'say' })), { id: 'no-comment', idle: true }];
    }
    const early = S.month <= 2 && S.difficulty >= 2; // the first two meetings offer quarter-point moves only
    return Object.keys(MOVES)
      .filter((id) => !(early && Math.abs(MOVES[id]) > 0.25))
      .filter((id) => S.rate + MOVES[id] >= -1e-9 && S.rate + MOVES[id] <= 12)
      .map((id) => (id === 'hold' ? { id, idle: true, at: 'hold' } : { id, at: id }));
  }

  function decide(S, d) {
    S.events = [];
    if (S.promise) {
      const broke = (S.promise === 'tighten' && d < 0) || (S.promise === 'ease' && d > 0);
      const kept = (S.promise === 'tighten' && d > 0) || (S.promise === 'ease' && d < 0) || (S.promise === 'steady' && d === 0);
      if (broke) { S.cred = clamp(S.cred - 15, 0, 100); S.broken += 1; S.events.push({ kind: 'broken' }); }
      else if (S.promise === 'steady' && Math.abs(d) >= 0.5) { S.cred = clamp(S.cred - 6, 0, 100); S.events.push({ kind: 'surprise' }); }
      else if (kept) { S.cred = clamp(S.cred + 4, 0, 100); S.kept += 1; S.events.push({ kind: 'kept' }); }
    }
    S.promise = null;
    S.rate = r2(S.rate + d);
    S.lastMove = d;
    S.pipe = [...S.pipe, { month: S.month, d }].slice(-3);
    S.events.push({ kind: d > 0 ? 'hike' : d < 0 ? 'cut' : 'hold', d });
    S.stage = 'press';
    S.lines.press = `press.${S.news}`;
  }

  function speak(S, id) {
    const fc = { 'say-tighten': 1, 'say-ease': -1 }[id] || 0;
    const anchor = S.cred / 100;
    if (id === 'say-tighten') S.expect -= 0.25 * anchor;
    if (id === 'say-ease') S.expect += 0.25;
    if (id === 'say-steady') S.expect += 0.3 * (TARGET - S.expect) * anchor;
    S.promise = { 'say-tighten': 'tighten', 'say-steady': 'steady', 'say-ease': 'ease' }[id] || null;
    S.said = S.promise;
    S.events = [{ kind: 'said', said: S.promise }];
    // The month runs.
    const shock = S.shocks[S.month - 1];
    const before = pain(S);
    Object.assign(S, advance(econ(S), shock, fc));
    if (Math.abs(S.headline - TARGET) <= 1) S.cred += 2;
    if (Math.abs(S.headline - TARGET) > 2.5) S.cred -= 4;
    if (Math.abs(S.expect - TARGET) > 1) S.cred -= 3;
    // Behind the curve: inflation well above target while the real rate sits below neutral
    // (or the mirror image) tells the public the bank is not acting, and trust drains.
    const real = S.rate - S.expect;
    if ((S.core > TARGET + 1 && real < RSTAR - 0.25) || (S.core < TARGET - 1 && real > RSTAR + 0.25)) S.cred -= 5;
    S.cred = clamp(S.cred, 0, 100);
    for (const k of ['gap', 'core', 'energy', 'headline', 'expect', 'cred']) S[k] = r2(S[k]);
    S.rr = S.rr.map(r2);
    S.unemp = r2(unemployment(S.gap));
    const p = pain(S);
    S.painSum = r2(S.painSum + p);
    S.reward = r2((before - p) / 10);
    S.history.push({ month: S.month, headline: S.headline, unemployment: r2(unemployment(S.gap)), rate: S.rate, expect: S.expect });
    S.stage = 'decide';
    const u = unemployment(S.gap);
    if (S.headline >= 8.5) end(S, 'lost', 'spiral');
    else if (u >= 8.5) end(S, 'lost', 'recession');
    else if (S.cred <= 0) end(S, 'lost', 'trust');
    else if (S.month >= S.months) {
      // The year-end review judges today's numbers and where the rates already in the pipe take them.
      const F = forecast(S);
      S.outlook = { headline: r2(F.headline), unemployment: r2(unemployment(F.gap)) };
      const worstInfl = Math.max(Math.abs(S.headline - TARGET), Math.abs(F.headline - TARGET));
      const worstU = Math.max(u, unemployment(F.gap));
      const ok = worstInfl <= S.tol && worstU <= USTAR + S.uTol && S.cred >= S.credMin;
      const hot = Math.abs(S.headline - TARGET) > Math.abs(F.headline - TARGET) ? S.headline > TARGET : F.headline > TARGET;
      end(S, ok ? 'won' : 'lost', ok ? 'landing' : worstInfl > S.tol ? (hot ? 'hot' : 'cold')
        : worstU > USTAR + S.uTol ? 'jobs' : 'doubt');
    }
    if (S.outcome) { S.reward = r2(S.reward + (S.outcome === 'won' ? 1 : -1)); return; }
    S.month += 1;
    S.news = S.shocks[S.month - 1].news;
    S.events.push({ kind: 'month', news: S.news });
    S.lines = mood(S);
  }

  function end(S, outcome, cause) {
    S.outcome = outcome; S.cause = cause;
    S.events.push({ kind: outcome, cause });
  }

  // Board members and the press react to the visible state.
  function mood(S) {
    const T = taylor(S);
    const hawk = S.headline > TARGET + 1.5 ? 'hawk.angry' : T > S.rate + 0.4 ? 'hawk.hike' : 'hawk.calm';
    const dove = S.gap < -1 ? 'dove.jobs' : T < S.rate - 0.4 ? 'dove.cut' : 'dove.calm';
    return { hawk, dove, press: `press.${S.news}` };
  }

  function apply(S, a) {
    S.reward = 0;
    if (S.stage === 'decide') decide(S, MOVES[a.id]);
    else speak(S, a.id);
  }

  // ---- knowledge tags (design/knowledge.json) ---------------------------------------------
  function tags(S, a) {
    const out = [];
    if (S.stage === 'press') {
      const need = taylor(S) - S.rate;
      const dir = need >= 0.25 ? 'tighten' : need <= -0.25 ? 'ease' : 'steady';
      const said = a.id.replace('say-', '');
      if (a.id === 'no-comment') return out;
      if (said === dir) out.push('K5:follow');
      else if (said !== 'steady') out.push('K5:violate');
      return out;
    }
    const d = MOVES[a.id];
    const T = taylor(S);
    const before = Math.abs(S.rate - T), after = Math.abs(S.rate + d - T);
    if (d !== 0 && after < before - 0.01) out.push('K1:follow');
    else if (d !== 0 && after > before + 0.01 && after > 0.5) out.push('K1:violate');
    else if (d === 0 && before >= 1) out.push('K1:violate'); // sitting still a full point off the rule
    // K2: steer by the forecast, not this month's print. Chasing the print overshoots the
    // forecast prescription; waiting for the print to cool keeps policy tight after the job is done.
    const print = S.headline - TARGET, next = S.rate + d;
    const chase = (d > 0 && print > 0.5 && next > T + 0.25) || (d < 0 && print < -0.5 && next < T - 0.25);
    const late = (d >= 0 && print > 0.5 && T <= S.rate - 0.5) || (d <= 0 && print < -0.5 && T >= S.rate + 0.5);
    if (chase || late) out.push('K2:violate');
    else if (Math.abs(print) > 0.5 && after < before - 0.01) out.push('K2:follow');
    // K3: an energy spike with anchored expectations is looked through; hiking past the
    // core-inflation prescription because of the headline acts out the misconception.
    const anchored = Math.abs(S.expect - TARGET) < 0.8 && S.cred >= 50;
    if (S.energy > 0.75 && anchored) {
      if (d > 0 && next > T + 0.01) out.push('K3:violate');
      else if (d <= 0 && next >= T - 0.25) out.push('K3:follow');
    }
    if (S.gap >= -0.2 && S.core >= TARGET && d < 0) out.push('K4:violate');
    if (S.promise && ((S.promise === 'tighten' && d < 0) || (S.promise === 'ease' && d > 0))) out.push('K5:violate');
    return [...new Set(out)];
  }

  // ---- RL environment -------------------------------------------------------------------
  const observe = (S) => ({
    month: S.month, months: S.months, stage: S.stage,
    rate: S.rate, inflation: S.headline, core: S.core, unemployment: r2(unemployment(S.gap)),
    expectations: S.expect, credibility: S.cred, promise: S.promise || 'none', news: S.news,
    pipe: S.pipe.map((p) => p.d), tolerance: S.tol,
  });

  window.GAME_RULES = {
    init(seed, t) { return fresh(t, 2); },
    actions,
    apply,
    status: (S) => (S.outcome === 'won' ? 'won' : S.outcome === 'lost' ? 'lost' : 'playing'),
    progress(S) {
      if (S.outcome) return S.outcome === 'won' ? 1 : 0;
      const u = unemployment(S.gap);
      const miss = Math.max(0, Math.abs(S.headline - TARGET) - 0.3) ** 2 + Math.max(0, u - USTAR - 0.3) ** 2 * 0.8 + (S.expect - TARGET) ** 2;
      const health = Math.exp(-miss / 3) * (0.4 + 0.6 * S.cred / 100);
      return 0.35 * (S.month - 1) / S.months + 0.6 * health;
    },
    phase(S) {
      const f = (Math.min(S.month, S.months) - 1) / S.months;
      return f < 0.25 ? 'calm' : f < 0.5 ? 'oil' : f < 0.66 ? 'boom' : 'crunch';
    },
    tags,
    taylor, forecast, unemployment, TARGET, USTAR, MOVES,
    env: {
      observe,
      reward: (S) => S.reward,
      // The task carries its own scenario draws, so setup is a pure function of the task.
      task({ difficulty }, random) { return { difficulty, draws: Array.from({ length: 48 }, () => r2(random())) }; },
      setup(S, { spec }) {
        let i = 0;
        const rand = () => spec.draws[i++ % spec.draws.length];
        Object.assign(S, fresh({ rand, int: (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1)) }, spec.difficulty));
      },
      verify(S) {
        const outcome = S.outcome === 'won' ? 'won' : 'lost';
        return { success: outcome === 'won', outcome, score: r2(100 - S.painSum),
          metrics: { inflation: S.headline, unemployment: r2(unemployment(S.gap)), credibility: S.cred, broken: S.broken } };
      },
      counterfactual(S) {
        const later = (m) => m >= S.month;
        return [
          { ...S, seed: (S.seed ^ 1) >>> 0 },
          { ...S, _rng: (S._rng ^ 1) >>> 0 },
          { ...S, shocks: S.shocks.map((x, i) => (later(i + 1) && i + 1 > S.month ? { ...x, demand: r2(-x.demand), supply: r2(x.supply * 0.5) } : x)) },
        ];
      },
    },
  };
})();
