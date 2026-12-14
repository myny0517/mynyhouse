import { CASES, DIFF, START, localizedTrial, order, reasonsFor, resolve, verdictOf } from './trial.js';
import { revealUnits } from './case-two.js';
import { armObjection, callTiming, nextQuestion, revealQuestion, startQuestion, timedOut } from './hearing.js';

export const TIERS = Object.keys(DIFF);
const trialById = Object.fromEntries(CASES.map((trial) => [trial.id, trial]));
const english = Object.fromEntries(CASES.map((trial) => [trial.id, localizedTrial(trial, 'en')]));
const actionIds = ['arm', 'wait', 'pass', 'leading', 'hearsay', 'relevance', 'speculation', 'character', 'expert', 'authentication'];
const receiptRules = { leading: 'K1', hearsay: 'K2', relevance: 'K3', speculation: 'K4' };
const museumRules = { '404b': 'K5', '803-2': 'K6', '803-6': 'K7', '805': 'K8', '702': 'K9', '901': 'K10' };
const waitSeconds = 2;
// On a favorable stipulated record, two proper passes can absorb one missed
// objection and one wrong ground. Passing both improper questions still loses.
const practiceLead = 9;
export const PRACTICE_GROUNDS = {
  'convenience-receipt': ['leading', 'hearsay'],
  'museum-loading-bay': ['character', 'hearsay'],
};

function actOf(S) { return english[S.caseId].acts[S.a]; }
function currentQuestion(S) { return actOf(S)?.questions[S.order[S.a][S.i]]; }
function tierOf(S) { return DIFF[S.tier]; }
function start(S) {
  const tier = tierOf(S);
  startQuestion(S, currentQuestion(S), tier, 0);
  S.decideLen = tier.window;
  S.elapsed = 0;
}

function docketOrder(trial, seed, practice) {
  const questions = order(trial, seed);
  if (!practice) return questions;
  // Focus on two grounds, interleaving actual violations and ordinary questions.
  const [opening, ...rest] = questions[0];
  const proper = rest.find((question) => question.answer === 'pass' && !question.good);
  const grounds = PRACTICE_GROUNDS[trial.id];
  const improper = rest.filter((question) => grounds.includes(question.answer)).slice(0, 2);
  return [[opening, ...rest.filter((question) => question === proper || improper.includes(question))]];
}

function newHearing(seed, caseId, tier, docket = null) {
  const trial = trialById[caseId];
  const S = {
    caseId, tier, docket, order: docketOrder(trial, seed, tier === 'easy').map((questions, a) => questions.map(
      (question) => trial.acts[a].questions.indexOf(question),
    )),
    a: 0, i: 0, jury: tier === 'easy' ? trial.thresholds.acquit + practiceLead : START,
    patience: 5, record: null,
    calls: [], reward: 0, verdict: null,
  };
  start(S);
  return S;
}

function actions(S) {
  if (S.verdict) return [];
  const wait = { id: 'wait', idle: true };
  if (S.phase === 'ask') {
    if (S.tier !== 'hard') return [{ id: 'pass', idle: true }];
    if (!S.shown) return [wait];
  }
  const available = S.tier === 'easy' ? PRACTICE_GROUNDS[S.caseId] : Object.keys(reasonsFor(trialById[S.caseId], S.a));
  const grounds = available.map((id) => ({ id, type: 'objection' }));
  if (S.phase === 'decide') grounds.push({ id: 'pass' });
  if (S.tier === 'hard' && S.phase !== 'armedWait') grounds.push({ id: 'arm' });
  return [...grounds, wait];
}

function finishCall(S, question, action) {
  const { revealed, perfect } = callTiming(S, action);
  const ruling = resolve(S, question, action, revealed, perfect);
  S.reward = ruling.jury;
  S.calls.push({ a: S.a, i: S.i, action, kind: ruling.kind, perfect: !!ruling.perfect });
  if (nextQuestion(S, S.order.map(({ length }) => length))) start(S);
  else {
    S.verdict = verdictOf(trialById[S.caseId], S.jury, S.patience);
    S.phase = 'end';
    // A seed-only run is the whole defense docket: an acquittal calls the next case.
    const next = S.docket && S.verdict === 'acquit' ? CASES[S.docket.length + 1] : null;
    if (next) {
      const { turn, reward } = S;
      Object.assign(S, newHearing(S.seed, next.id, S.tier, [...S.docket, { caseId: S.caseId, verdict: S.verdict, jury: S.jury }]), { turn, reward });
    }
  }
}

function beginDecision(S) {
  // Native play has a first-ground coach. The environment clock depends only on the tier.
  S.phase = 'decide';
  S.decideStart = S.elapsed;
}

function apply(S, { id }) {
  S.reward = 0;
  const question = currentQuestion(S);
  const tier = tierOf(S);
  if (id === 'arm') return armObjection(S, S.elapsed);
  if (id === 'pass' && S.phase === 'ask') {
    S.shown = revealUnits(question.text, 'en').length;
    beginDecision(S);
    return;
  }
  if (id !== 'wait') return finishCall(S, question, id);
  S.elapsed += waitSeconds;
  if (S.phase === 'ask') {
    const count = revealUnits(question.text, 'en').length;
    revealQuestion(S, tier, 'en', count, S.elapsed);
    if (S.shown === count) beginDecision(S);
  }
  const expired = timedOut(S, S.elapsed);
  if (expired) finishCall(S, question, expired);
}

function questionFeatures(text) {
  // Surface cues can occur in proper and improper questions alike. They are
  // computed from the visible prefix, with no access to ruling data.
  return {
    tagEnding: /(?:right|correct|didn.t you|aren.t you|wasn.t it|were you)\?$/i.test(text),
    reportedSpeech: /\b(?:said|told|tell|statement|report|account|heard)\b/i.test(text),
    inference: /\b(?:guess|think|believe|conclude|opinion|assume|estimate)\b/i.test(text),
    purpose: /\b(?:only|solely|because|purpose|to show|to explain)\b/i.test(text),
    timing: /\b(?:before|after|during|while|minutes|hours|later|night|morning)\b/i.test(text),
    records: /\b(?:record|records|log|entry|footage|clip|audio|file|ledger)\b/i.test(text),
    verification: /\b(?:qualified|trained|training|validated|measurements?|method|identif\w*|source|original)\b/i.test(text),
    missingBasis: /\b(?:no|without|unverified|untraced|anonymous|unvalidated|unsigned)\b/i.test(text),
  };
}

function observe(S) {
  const act = S.verdict ? null : actOf(S);
  const question = act ? currentQuestion(S) : null;
  const text = question ? revealUnits(question.text, 'en').slice(0, S.shown).join('') : '';
  const legal = new Set(actions(S).map(({ id }) => id));
  return {
    taskId: S.caseId,
    act: act?.id ?? 'end',
    examination: act?.exam ?? 'none',
    phase: S.phase,
    question: text,
    questionFeatures: questionFeatures(text),
    actionMask: actionIds.map((id) => legal.has(id)),
    practice: S.tier === 'easy',
    secondsLeft: S.phase === 'decide' ? Math.max(0, S.decideLen - (S.elapsed - S.decideStart))
      : S.phase === 'armedWait' ? Math.max(0, 1.5 - (S.elapsed - S.armedAt)) : 0,
    jury: S.jury,
    patience: S.patience,
    record: S.record ?? 'none',
  };
}

function counterfactual(S) {
  const order = S.order.map((indices, a) => {
    const firstHidden = a < S.a ? indices.length : a === S.a ? S.i + 1 : 1;
    const count = indices.filter((index) => english[S.caseId].acts[a].questions[index].fixed).length;
    const end = indices.length - count;
    if (end - firstHidden < 2) return indices.slice();
    return [...indices.slice(0, firstHidden), ...indices.slice(firstHidden, end).reverse(), ...indices.slice(end)];
  });
  const variants = [{ ...S, order }];
  // Before the next question is revealed, an alternative order can also put a
  // different non-opening question in the current slot.
  const indices = S.order[S.a];
  if (S.phase === 'ask' && S.shown === 0 && S.i > 0 && S.i + 1 < indices.length &&
    !indices.slice(S.i, S.i + 2).some((index) => actOf(S).questions[index].fixed)) {
    const swapped = indices.slice();
    [swapped[S.i], swapped[S.i + 1]] = [swapped[S.i + 1], swapped[S.i]];
    variants.push({ ...S, order: S.order.map((row, a) => a === S.a ? swapped : row) });
  }
  return variants;
}

function tags(S, { id }) {
  if (S.verdict || id === 'arm') return [];
  // An expired decision window enters the same ruling as pressing Pass.
  const action = id === 'wait' ? timedOut(S, S.elapsed + waitSeconds) : id;
  if (!action || (action === 'pass' && S.phase === 'ask')) return [];
  const question = currentQuestion(S);
  // The Receipt's proper questions in the cross act are the authored leading examples.
  const leadingOnCross = actOf(S).exam === 'cross' && question.answer === 'pass';
  const key = museumRules[question.ruleId] ?? receiptRules[question.answer] ?? (leadingOnCross ? 'K1' : null);
  if (!key) return [];
  const { revealed } = callTiming(S, action);
  return [key + (action === question.answer && (action === 'pass' || revealed > question.trigger) ? ':follow' : ':violate')];
}

export const rules = {
  init: (seed) => newHearing(seed, CASES[0].id, 'normal', []),
  actions,
  apply,
  tags,
  status: (S) => S.verdict === 'acquit' ? 'won' : S.verdict ? 'lost' : 'playing',
  progress: (S) => {
    const own = Math.min(1, S.jury / trialById[S.caseId].thresholds.acquit);
    return S.docket ? (S.docket.length + own) / CASES.length : own;
  },
  phase: (S) => S.verdict ? 'end' : actOf(S).id,
  env: {
    observe,
    reward: (S) => S.reward,
    task: ({ difficulty, scenario }) => ({ caseId: scenario ?? CASES[0].id, tier: TIERS[difficulty] }),
    setup: (S, { spec }) => Object.assign(S, newHearing(S.seed, spec.caseId, spec.tier)),
    verify: (S) => ({
      success: S.verdict === 'acquit',
      outcome: S.verdict === 'acquit' ? 'won' : S.verdict === 'hung' ? 'draw' : 'lost',
      score: S.jury,
      metrics: { verdict: S.verdict, patience: S.patience, calls: S.calls.length, record: S.record },
    }),
    counterfactual,
  },
};
