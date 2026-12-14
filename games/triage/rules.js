// Triage: Night Shift — pure rules. No DOM, no Math.random, no Date: only S and the kernel tools.
// The ESI v5 algorithm (ENA, Emergency Severity Index Handbook, 5th ed., 2023, Figure 2-2) decides
// every patient's true level from the case facts below. Time moves only when the nurse acts:
// taking vitals, clipping a band or waiting costs one 5-minute tick; talking to the patient is free.
(() => {
  // ---- Resources (Decision point C, handbook Table 5-1 / Figure 2-2) ----------------------------
  // Each order item maps to a resource TYPE, or null when ESI does not count it as a resource.
  const ORDER_TYPE = {
    cbc: 'lab', chem: 'lab', urine: 'lab', culture: 'lab', trop: 'lab', preg: 'lab',
    'xr-chest': 'xray', 'xr-ankle': 'xray', 'xr-wrist': 'xray', 'xr-hip': 'xray', ecg: 'xray',
    'ct-head': 'ct', 'ct-abd': 'ct', us: 'ct',
    ivf: 'ivf',
    'iv-pain': 'ivmed', 'iv-abx': 'ivmed', 'iv-nausea': 'ivmed', neb: 'ivmed',
    consult: 'consult',
    stitches: 'proc',
    // Not ESI resources: history and exam, point-of-care tests, pills, tetanus shot, refills,
    // splints / crutches / slings, simple wound care, a phone call to the family doctor.
    exam: null, 'poc-strep': null, 'poc-sugar': null, 'po-med': null, tetanus: null,
    refill: null, splint: null, crutches: null, sling: null, dressing: null, call: null,
  };
  const ORDERS = Object.keys(ORDER_TYPE);
  const resourceTypes = (orders) => new Set(orders.map((o) => ORDER_TYPE[o]).filter(Boolean)).size;

  // ---- Case facts --------------------------------------------------------------------------------
  // A: needs an immediate lifesaving intervention. B: high-risk situation, new confusion, or severe
  // pain/distress from a systemic cause. Otherwise C (resources) and, for 2+ types, D (vital signs).
  // `pain` is the patient's own 0-10 rating. `look` is the visible pose; `signs` are what you can see.
  // `vit`: 'n' normal adult vitals, 'd' outside the adult limits, 'x' either (decided per patient),
  // 'a' unstable (level-1 patients).
  const CASES = {
    // --- Level 1 (A) ---
    overdose:  { a: 1, look: 'slumped', signs: ['unresponsive', 'slow-breath'], pain: 0, vit: 'a', age: [19, 40],
      orders: ['neb', 'cbc', 'chem', 'ecg'] },
    anaphylaxis: { a: 1, look: 'gasp', signs: ['swollen', 'gasping'], pain: 3, vit: 'a', age: [18, 55],
      orders: ['neb', 'iv-pain', 'cbc'] },
    lowsugar:  { a: 1, look: 'slumped', signs: ['unresponsive', 'sweaty'], pain: 0, vit: 'a', age: [45, 80],
      orders: ['poc-sugar', 'ivf', 'chem'] },
    bleed:     { a: 1, look: 'faint', signs: ['pale', 'sweaty', 'blood'], pain: 4, vit: 'a', age: [50, 85],
      orders: ['ivf', 'cbc', 'chem', 'consult'] },
    asthma:    { a: 1, look: 'gasp', signs: ['gasping', 'tripod'], pain: 2, vit: 'a', age: [18, 45],
      orders: ['neb', 'xr-chest', 'cbc'] },
    // --- Level 2 (B) ---
    chest:     { b: 'risk', look: 'chest', signs: ['sweaty', 'hand-chest'], pain: 5, vit: 'x', age: [52, 74],
      orders: ['ecg', 'trop', 'xr-chest'] },
    stroke:    { b: 'risk', look: 'droop', signs: ['face-droop'], pain: 0, vit: 'n', age: [62, 84],
      orders: ['ct-head', 'cbc', 'chem'] },
    ectopic:   { b: 'risk', look: 'belly', signs: ['pale', 'hand-belly'], pain: 6, vit: 'x', age: [21, 36],
      orders: ['preg', 'us', 'cbc'] },
    confused:  { b: 'confused', look: 'confused', signs: ['confused'], pain: 0, vit: 'x', age: [76, 92],
      orders: ['cbc', 'urine', 'ct-head'] },
    suicidal:  { b: 'risk', look: 'hunched', signs: ['tearful'], pain: 0, vit: 'n', age: [19, 50],
      orders: ['consult', 'cbc'] },
    chemo:     { b: 'risk', look: 'blanket', signs: ['shivering', 'bald'], pain: 3, vit: 'x', age: [40, 70],
      orders: ['cbc', 'culture', 'iv-abx'] },
    sickle:    { b: 'pain', look: 'curled', signs: ['writhing'], pain: 9, vit: 'x', age: [18, 34],
      orders: ['cbc', 'iv-pain', 'ivf'] },
    kidney:    { b: 'pain', look: 'flank', signs: ['writhing', 'hand-side'], pain: 10, vit: 'x', age: [28, 55],
      orders: ['urine', 'ct-abd', 'iv-pain'] },
    headache:  { b: 'risk', look: 'head', signs: ['hand-head'], pain: 9, vit: 'n', age: [35, 60],
      orders: ['ct-head', 'cbc'] },
    // --- Two or more resource types (C -> D) ---
    appendix:  { look: 'belly', signs: ['hand-belly'], pain: 6, vit: 'x', age: [18, 30],
      orders: ['cbc', 'urine', 'ct-abd', 'iv-nausea'] },
    cough:     { look: 'cough', signs: ['coughing'], pain: 2, vit: 'x', age: [55, 80],
      orders: ['cbc', 'culture', 'xr-chest'] },
    vomiting:  { look: 'bucket', signs: ['bucket'], pain: 4, vit: 'x', age: [20, 45],
      orders: ['chem', 'ivf', 'iv-nausea'] },
    hip:       { look: 'wheel', signs: ['wheelchair'], pain: 6, vit: 'x', age: [70, 90],
      orders: ['xr-hip', 'cbc', 'iv-pain'] },
    leg:       { look: 'leg', signs: ['red-leg'], pain: 5, vit: 'x', age: [40, 70],
      orders: ['cbc', 'culture', 'iv-abx', 'po-med'] },
    // --- One resource type (C) ---
    ankle:     { look: 'limp', signs: ['ice-pack'], pain: 8, vit: 'n', age: [17, 40],
      orders: ['xr-ankle', 'splint', 'crutches', 'po-med'] },
    wrist:     { look: 'arm', signs: ['hand-wrist'], pain: 7, vit: 'n', age: [20, 70],
      orders: ['xr-wrist', 'sling', 'po-med'] },
    cut:       { look: 'arm', signs: ['bandage'], pain: 4, vit: 'n', age: [20, 60],
      orders: ['stitches', 'tetanus', 'dressing'] },
    urinary:   { look: 'sit', signs: [], pain: 4, vit: 'n', age: [20, 60],
      orders: ['urine', 'po-med'] },
    weak:      { look: 'sit', signs: ['tired'], pain: 2, vit: 'n', age: [25, 60],
      orders: ['cbc', 'chem', 'urine'] },
    // --- No resources (C) ---
    refill:    { look: 'sit', signs: ['pill-bottle'], pain: 0, vit: 'n', age: [50, 80], orders: ['refill', 'call'] },
    throat:    { look: 'sit', signs: ['scarf'], pain: 4, vit: 'n', age: [17, 35], orders: ['poc-strep', 'po-med'] },
    back:      { look: 'back', signs: ['hand-back'], pain: 8, vit: 'n', age: [25, 55], orders: ['exam', 'po-med'] },
    tooth:     { look: 'jaw', signs: ['hand-jaw'], pain: 8, vit: 'n', age: [20, 60], orders: ['po-med', 'call'] },
    rash:      { look: 'sit', signs: ['scratching'], pain: 1, vit: 'n', age: [18, 50], orders: ['exam', 'po-med'] },
  };
  const CASE_IDS = Object.keys(CASES);

  // ---- Vital signs (Decision point D, handbook Figure 6-1, adults over 18) ------------------------
  const LIMIT = { hr: 100, rr: 20, spo2: 92 };
  const danger = (v) => v.hr > LIMIT.hr || v.rr > LIMIT.rr || v.spo2 < LIMIT.spo2;

  // The ESI v5 algorithm, A -> B -> C -> D. Returns the level and the deciding branch.
  function esi(caseId, vitals) {
    const c = CASES[caseId];
    if (c.a) return { level: 1, by: 'A' };
    if (c.b) return { level: 2, by: c.b === 'pain' ? 'Bpain' : 'B' };
    const n = resourceTypes(c.orders);
    if (n >= 2) return danger(vitals) ? { level: 2, by: 'D' } : { level: 3, by: 'C3' };
    return { level: n === 1 ? 4 : 5, by: 'C' };
  }

  // ---- Shift parameters --------------------------------------------------------------------------
  const TICK_MIN = 5;
  const DOOR_SAFE = [0, 2, 6, 10, 16, 24];     // ticks an untriaged patient can wait in line, by true level
  const CARE_SAFE = [0, 0, 2, 8, 14, 20];     // ticks from the band to a clinician, by true level
  const MIN_DELAY = [0, 0, 0, 3, 2, 3];       // ticks after bedding before the doctor picks up the chart
  const STAY = { R: 5, A: 8, F: 2 };          // ticks a bed stays busy after the patient is seen
  const ZONE_OF = [null, 'R', 'A', 'A', 'F', 'F'];

  // Shift recipes: which kinds of patient arrive, and how fast. Slots: one of the pools below.
  const POOL = {
    A: ['overdose', 'anaphylaxis', 'lowsugar', 'bleed', 'asthma'],
    B: ['chest', 'stroke', 'ectopic', 'confused', 'suicidal', 'chemo', 'headache'],
    P: ['sickle', 'kidney'],                      // severe pain from a systemic cause: level 2
    T: ['ankle', 'wrist', 'back', 'tooth'],       // high pain score, but safe to wait
    M: ['appendix', 'cough', 'vomiting', 'hip', 'leg'], // 2+ resource types: vitals decide 2 or 3
    O: ['cut', 'urinary', 'weak'],                // one resource type
    Z: ['refill', 'throat', 'rash'],              // no resources
  };
  const RECIPES = {
    // Browser campaign: 14 patients, three beats.
    campaign: { fixed: true, beats: [['O', 'Z', 'M'], ['M', 'T', 'B', 'A', 'O'], ['M', 'B', 'T', 'A', 'P', 'M']],
      gaps: [[3, 3], [1, 2], [1, 2]], beds: { R: 1, A: 3, F: 2 }, maxHarm: 2, dangerP: 0.6 },
    1: { beats: [['O', 'Z', 'M'], ['T', 'B', 'O']], gaps: [[3, 4], [3, 4]], beds: { R: 1, A: 4, F: 3 }, maxHarm: 2, dangerP: 0.4 },
    2: { beats: [['O', 'Z', 'M'], ['T', 'B', 'M', 'A'], ['P', 'O']], gaps: [[2, 3], [2, 3], [2, 3]], beds: { R: 1, A: 3, F: 2 }, maxHarm: 3, dangerP: 0.5 },
    4: { beats: [['O', 'T', 'M'], ['B', 'A', 'M', 'T'], ['B', 'P', 'A', 'M', 'B', 'T', 'M']], gaps: [[1, 2], [1, 2], [1, 2]], beds: { R: 1, A: 3, F: 2 }, maxHarm: 2, dangerP: 0.6 },
  };

  const NAMES = 24; // name pool size (names live in the locale tables)
  function makePatient(t, caseId, i, arrive, dangerP) {
    const c = CASES[caseId];
    const age = t.int(c.age[0], c.age[1]);
    let vit;
    const dz = c.vit === 'd' || (c.vit === 'x' && t.chance(dangerP));
    if (c.vit === 'a') vit = { hr: t.int(118, 142), rr: t.int(6, 34), spo2: t.int(80, 88), temp: t.int(360, 373) };
    else if (dz) {
      const which = t.int(0, 2);
      vit = { hr: which === 0 ? t.int(106, 128) : t.int(84, 99), rr: which === 1 ? t.int(22, 28) : t.int(16, 20),
        spo2: which === 2 ? t.int(88, 91) : t.int(93, 97), temp: t.int(366, 386) };
    } else vit = { hr: t.int(66, 96), rr: t.int(13, 19), spo2: t.int(95, 99), temp: t.int(363, 375) };
    if (caseId === 'chemo') vit.temp = t.int(384, 392);
    if (caseId === 'cough' || caseId === 'leg') vit.temp = Math.max(vit.temp, t.int(379, 388));
    if (c.a && caseId === 'overdose') vit.rr = t.int(4, 7);
    return {
      id: i, c: caseId, age, arrive, vit, name: t.int(0, NAMES - 1),
      look: { skin: t.int(0, 4), hair: t.int(0, 4), shirt: t.int(0, 5), style: t.int(0, 2) },
      st: 'future', assessed: false, vitals: false, level: 0, tTriage: -1, zone: null, tBed: -1, tSeen: -1, tFree: -1, bounced: false,
    };
  }

  function buildShift(t, recipeKey) {
    const r = RECIPES[recipeKey === 3 ? 'campaign' : recipeKey]; // tier 3 is the browser night shift
    for (let attempt = 0; attempt < 30; attempt++) {
      const patients = [];
      let clock = 0;
      r.beats.forEach((slots, b) => {
        const order = slots.slice();
        if (!r.fixed) for (let i = order.length - 1; i > 0; i--) { const j = t.int(0, i); [order[i], order[j]] = [order[j], order[i]]; }
        for (const slot of order) {
          const pool = POOL[slot];
          let caseId = t.pick(pool);
          for (let k = 0; k < 4 && patients.some((p) => p.c === caseId); k++) caseId = t.pick(pool);
          patients.push(makePatient(t, caseId, patients.length, clock, r.dangerP));
          clock += t.int(r.gaps[b][0], r.gaps[b][1]) + (attempt > 10 ? 1 : 0);
        }
      });
      const shift = { patients, beds: { ...r.beds }, maxHarm: r.maxHarm, recipe: String(recipeKey) };
      if (perfectHarm(shift) === 0) return shift;
    }
    throw new Error('no solvable shift');
  }

  // ---- State -------------------------------------------------------------------------------------
  function fresh(shift) {
    return {
      tick: 0, harm: 0, maxHarm: shift.maxHarm, beds: shift.beds, recipe: shift.recipe,
      patients: shift.patients.map((p) => ({ ...p, vit: { ...p.vit }, look: { ...p.look } })),
      desk: -1, line: [], events: [], stepHarm: 0, verdict: null, triaged: 0, correct: 0, done: false,
    };
  }
  const truth = (S, p) => esi(p.c, p.vit);
  const resolved = (p) => p.st === 'seen' || p.st === 'gone' || p.st === 'crashed';

  function harmPatient(S, p, where) {
    if (p.zone && p.tBed >= 0 && p.st !== 'gone') p.zone = null;
    p.st = 'crashed';
    p.tFree = S.tick;
    S.harm += 1; S.stepHarm += 1;
    S.events.push({ kind: 'crash', id: p.id, where });
    if (S.desk === p.id) S.desk = -1;
    S.line = S.line.filter((id) => id !== p.id);
  }
  const occupied = (S, zone) => S.patients.filter((p) => p.zone === zone && p.tBed >= 0 && (p.st === 'bed' || p.st === 'seen')).length;
  const free = (S, zone) => S.beds[zone] - occupied(S, zone);

  function placeBeds(S) {
    const waiting = S.patients.filter((p) => p.st === 'banded')
      .sort((x, y) => x.level - y.level || x.tTriage - y.tTriage);
    for (const p of waiting) {
      let zone = p.bounced ? 'A' : ZONE_OF[p.level];
      if (free(S, zone) <= 0 && p.level === 2 && !p.bounced && free(S, 'R') > 0) zone = 'R'; // "your last open bed"
      if (free(S, zone) <= 0) continue;
      p.zone = zone; p.tBed = S.tick; p.st = 'bed';
      S.events.push({ kind: 'bed', id: p.id, zone });
      if (zone === 'R') see(S, p);
    }
  }
  function see(S, p) {
    p.st = 'seen'; p.tSeen = S.tick; p.tFree = S.tick + STAY[p.zone];
    S.events.push({ kind: 'seen', id: p.id, zone: p.zone });
  }
  function clinicians(S) {
    for (const zone of ['A', 'F']) {
      const ready = S.patients.filter((p) => p.st === 'bed' && p.zone === zone
        && S.tick >= p.tBed + (p.bounced ? 0 : MIN_DELAY[p.level]))
        .sort((x, y) => (x.bounced ? 3 : x.level) - (y.bounced ? 3 : y.level) || x.tTriage - y.tTriage);
      const p = ready[0];
      if (!p) continue;
      const tl = truth(S, p).level;
      if (zone === 'F' && tl <= 3) { // fast track cannot work this patient up: back to the acute queue
        p.bounced = true; p.st = 'banded'; p.zone = null; p.tBed = -1;
        S.events.push({ kind: 'bounce', id: p.id });
      } else see(S, p);
    }
  }
  function tickOnce(S) {
    S.tick += 1;
    for (const p of S.patients) {
      if (p.st === 'seen' && S.tick >= p.tFree) { p.st = 'gone'; S.events.push({ kind: 'leave', id: p.id }); }
      if (p.st === 'future' && p.arrive <= S.tick) { p.st = 'line'; S.line.push(p.id); S.events.push({ kind: 'arrive', id: p.id }); }
    }
    for (const p of S.patients) {
      const tl = truth(S, p).level;
      if ((p.st === 'line' || p.st === 'desk') && S.tick - p.arrive > DOOR_SAFE[tl]) harmPatient(S, p, 'line');
      else if ((p.st === 'banded' || p.st === 'bed') && S.tick - p.tTriage > CARE_SAFE[tl]) harmPatient(S, p, p.st);
    }
    placeBeds(S);
    clinicians(S);
    seat(S);
  }
  function seat(S) {
    if (S.desk >= 0 || !S.line.length) return;
    // The greeter waves anyone visibly collapsing or gasping to the front; otherwise first come, first seen.
    const k = Math.max(0, S.line.findIndex((i) => CASES[S.patients[i].c].a));
    const id = S.line.splice(k, 1)[0];
    S.desk = id;
    S.patients[id].st = 'desk';
    S.events.push({ kind: 'sit', id });
  }
  // Department load: people at the door, on the bench and in beds, over beds + 4 door places.
  function measureLoad(S) {
    const busy = S.patients.filter((p) => p.st === 'line' || p.st === 'desk' || p.st === 'banded'
      || (p.zone && p.tBed >= 0 && (p.st === 'bed' || p.st === 'seen'))).length;
    S.load = Math.min(1, busy / (S.beds.R + S.beds.A + S.beds.F + 4));
  }
  function settle(S) {
    // After the last band, the rest of the night plays out on its own.
    const pending = () => S.patients.some((p) => !resolved(p));
    const noneLeft = () => S.patients.every((p) => p.st !== 'future' && p.st !== 'line' && p.st !== 'desk');
    if (S.harm < S.maxHarm && noneLeft()) {
      for (let i = 0; i < 80 && pending() && S.harm < S.maxHarm; i++) tickOnce(S);
      S.done = true;
    }
  }

  function clip(S, level) {
    const p = S.patients[S.desk];
    const tr = truth(S, p);
    p.level = level; p.tTriage = S.tick; p.st = 'banded';
    S.desk = -1; S.triaged += 1;
    if (tr.level === level) S.correct += 1;
    S.verdict = { id: p.id, level, truth: tr.level, by: tr.by, ok: tr.level === level };
    S.events.push({ kind: 'clip', id: p.id, level, ok: tr.level === level });
    if (tr.level === 1 && level !== 1) harmPatient(S, p, 'clip');
    else {
      placeBeds(S);
      if (tr.level === 1 && p.st !== 'seen') harmPatient(S, p, 'clip');
    }
    seat(S);
  }

  function actions(S) {
    const out = [];
    if (S.desk >= 0) {
      const p = S.patients[S.desk];
      if (!p.assessed) out.push({ id: 'assess', at: 'desk' });
      else {
        if (!p.vitals) out.push({ id: 'vitals', at: 'monitor' });
        for (let l = 1; l <= 5; l++) out.push({ id: `esi-${l}`, at: `band-${l}`, type: 'esi' });
      }
    }
    out.push({ id: 'wait', idle: true });
    return out;
  }
  function apply(S, a) {
    S.events = []; S.stepHarm = 0;
    if (a.id === 'assess') { S.patients[S.desk].assessed = true; S.events.push({ kind: 'assess', id: S.desk }); }
    else if (a.id === 'vitals') { S.patients[S.desk].vitals = true; S.events.push({ kind: 'vitals', id: S.desk }); tickOnce(S); }
    else if (a.id.startsWith('esi-')) {
      // Level 1 and 2 patients are walked straight back by the triage nurse: the desk is empty longer.
      const l = Number(a.id.slice(4));
      clip(S, l);
      for (let k = 0; k < (l <= 2 ? 2 : 1) && S.harm < S.maxHarm; k++) tickOnce(S);
    }
    else tickOnce(S);
    measureLoad(S);
    settle(S);
  }
  function status(S) {
    if (S.harm >= S.maxHarm) return 'lost';
    if (S.done || S.patients.every(resolved)) return 'won';
    return 'playing';
  }

  // Perfect play under the algorithm: used only to accept a generated shift as winnable.
  function perfectHarm(shift) {
    const S = fresh(shift);
    S.tick = -1; tickOnce(S);
    for (let n = 0; n < 400 && status(S) === 'playing'; n++) {
      const acts = actions(S).map((x) => x.id);
      let move = 'wait';
      if (acts.includes('assess')) move = 'assess';
      else if (S.desk >= 0) {
        const p = S.patients[S.desk];
        const c = CASES[p.c];
        if (!c.a && !c.b && resourceTypes(c.orders) >= 2 && !p.vitals) move = 'vitals';
        else move = `esi-${truth(S, p).level}`;
      }
      apply(S, { id: move });
    }
    return status(S) === 'won' ? S.harm : 99;
  }

  // ---- Knowledge tags ----------------------------------------------------------------------------
  // K1 lifesaving (A) · K2 high-risk / confusion / systemic pain (B) · K3 pain score alone is not B
  // K4 count resource TYPES (C) · K5 adult high-risk vital signs (D). See design/knowledge.json.
  function tags(S, a) {
    if (S.desk < 0) return [];
    // Level-1 patients go straight back; stopping for a full set of vitals delays the rescue.
    if (a.id === 'vitals') return truth(S, S.patients[S.desk]).level === 1 ? ['K1:violate'] : [];
    if (!a.id.startsWith('esi-')) return [];
    const p = S.patients[S.desk];
    const n = Number(a.id.slice(4));
    const { level, by } = truth(S, p);
    const c = CASES[p.c];
    const trap = !c.a && !c.b && c.pain >= 7;
    if (n === level) {
      if (by === 'A') return ['K1:follow'];
      if (by === 'B' || by === 'Bpain') return ['K2:follow'];
      if (by === 'D') return ['K5:follow'];
      if (by === 'C3') return ['K4:follow', 'K5:follow'];
      return trap ? ['K3:follow', 'K4:follow'] : ['K4:follow'];
    }
    // Every wrong band misapplies one decision point: the branch that decided the truth, or the one
    // the player wrongly invoked.
    if (n === 1 || level === 1) return ['K1:violate'];                 // A: lifesaving need
    if (level === 2 && by !== 'D') return ['K2:violate'];               // B: high risk sent to wait
    if (n === 2) return trap ? ['K3:violate'] : by === 'C3' ? ['K5:violate'] : ['K2:violate'];
    if (by === 'D' && n === 3) return ['K5:violate'];                   // D: danger-zone vitals ignored
    // C: counting every item (tubes, films, pills, splints, tetanus) or missing a type changes the count.
    return ['K4:violate'];
  }

  // ---- Observation -------------------------------------------------------------------------------
  const SIGNS = [...new Set(CASE_IDS.flatMap((id) => CASES[id].signs))];
  function observe(S) {
    const d = S.desk >= 0 ? S.patients[S.desk] : null;
    const c = d && CASES[d.c];
    const line = S.line.map((id) => S.patients[id]);
    return {
      tick: S.tick, harm: S.harm, maxHarm: S.maxHarm,
      shiftTotal: S.patients.length,
      arrived: S.patients.filter((p) => p.st !== 'future').length,
      triaged: S.triaged,
      inLine: line.length,
      longestWait: line.reduce((m, p) => Math.max(m, S.tick - p.arrive), 0),
      bedsFree: { resus: Math.max(0, free(S, 'R')), acute: Math.max(0, free(S, 'A')), fast: Math.max(0, free(S, 'F')) },
      waitingForBed: S.patients.filter((p) => p.st === 'banded').length,
      desk: {
        present: !!d,
        assessed: !!d && d.assessed,
        signs: d ? c.signs.slice() : [],
        complaint: d && d.assessed ? d.c : 'none',
        age: d && d.assessed ? d.age : 0,
        pain: d && d.assessed ? c.pain : 0,
        orders: d && d.assessed ? c.orders.slice() : [],
        waited: d ? S.tick - d.arrive : 0,
        vitalsTaken: !!d && d.vitals,
        hr: d && d.vitals ? d.vit.hr : 0,
        rr: d && d.vitals ? d.vit.rr : 0,
        spo2: d && d.vitals ? d.vit.spo2 : 0,
        temp10: d && d.vitals ? d.vit.temp : 0,
      },
      lastBand: S.verdict ? { given: S.verdict.level, correct: S.verdict.truth } : { given: 0, correct: 0 },
    };
  }

  function phase(S) {
    const f = S.triaged / S.patients.length;
    return f < 0.25 ? 'first-hour' : f < 0.58 ? 'midnight' : 'rush';
  }

  window.GAME_RULES = {
    CASES, ORDER_TYPE, ORDERS, LIMIT, TICK_MIN, SIGNS, esi, resourceTypes, danger, truth,
    init(seed, t) { const S = fresh(buildShift(t, 'campaign')); S.tick = -1; tickOnce(S); measureLoad(S); S.events = []; return S; },
    actions, apply, status, tags, phase,
    progress(S) {
      const n = S.patients.length;
      const ok = S.patients.filter((p) => p.st === 'seen' || p.st === 'gone').length;
      // Minutes people have stood unbanded at the door count against the shift.
      const waiting = S.patients.filter((p) => p.st === 'line' || p.st === 'desk').reduce((m, p) => m + S.tick - p.arrive, 0);
      return Math.max(0, Math.min(1, 0.5 * S.triaged / n + 0.5 * ok / n - 0.3 * S.harm / S.maxHarm - 0.004 * waiting
        + (S.desk >= 0 && S.patients[S.desk].assessed ? 0.01 : 0)));
    },
    env: {
      observe,
      reward(S) {
        const st = status(S);
        return (st === 'won' ? 1 : st === 'lost' ? -1 : 0) - 0.25 * S.stepHarm;
      },
      task({ difficulty }, random) {
        const t = {
          rand: random, int: (lo, hi) => lo + Math.floor(random() * (hi - lo + 1)),
          pick: (arr) => arr[Math.floor(random() * arr.length)], chance: (p) => random() < p,
        };
        return buildShift(t, difficulty);
      },
      setup(S, { spec }) {
        const N = fresh(spec);
        for (const k of Object.keys(S)) if (!k.startsWith('_') && k !== 'seed' && k !== 'turn' && k !== 'log') delete S[k];
        Object.assign(S, N);
        S.tick = -1; tickOnce(S); measureLoad(S); S.events = [];
      },
      verify(S) {
        const outcome = status(S);
        return { success: outcome === 'won', outcome, score: S.correct - S.harm,
          metrics: { harm: S.harm, correct: S.correct, patients: S.patients.length } };
      },
      counterfactual(S) {
        const v = [];
        // Who arrives later tonight is unknown at the desk.
        const later = S.patients.filter((p) => p.st === 'future');
        if (later.length) {
          const a = JSON.parse(JSON.stringify(S));
          for (const p of a.patients) if (p.st === 'future') { p.c = p.c === 'refill' ? 'overdose' : 'refill'; }
          v.push(a);
        }
        // Unmeasured vital signs are unknown until the nurse checks them.
        const d = S.desk >= 0 ? S.patients[S.desk] : null;
        if (d && !d.vitals) {
          const b = JSON.parse(JSON.stringify(S));
          const bd = b.patients[b.desk];
          bd.vit = { hr: bd.vit.hr > 100 ? 80 : 118, rr: bd.vit.rr, spo2: bd.vit.spo2, temp: bd.vit.temp };
          v.push(b);
        }
        const e = JSON.parse(JSON.stringify(S)); e._rng = (e._rng ^ 1) >>> 0; v.push(e);
        return v;
      },
    },
  };
})();
