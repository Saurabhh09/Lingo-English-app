/**
 * hackerEngine.mjs
 *
 * Pure, server-only game logic for the HACKER game theme.
 *
 * Everything in this module is deterministic given an injected RNG, so it can be
 * unit tested without a database or an HTTP server. The HTTP layer in
 * server.mjs owns all state mutation and calls these helpers while holding the
 * room lock, which keeps credit changes atomic.
 *
 * Nothing here is imported by the client. Secrets (password hashes, the correct
 * hack option, defense answers) must never be shipped to a browser.
 */
import { randomInt, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const THEME_DEFAULT = 'default';
export const THEME_HACKER = 'hacker';
export const GAME_THEMES = [THEME_DEFAULT, THEME_HACKER];

export function normalizeTheme(value) {
  return value === THEME_HACKER ? THEME_HACKER : THEME_DEFAULT;
}

/** Cryptographically secure integer in [0, maxExclusive). */
export function secureInt(maxExclusive) {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) return 0;
  return randomInt(maxExclusive);
}

function securePick(list, rng = secureInt) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[rng(list.length)];
}

/* -------------------------------------------------------------------------- */
/* Mystery boxes                                                              */
/* -------------------------------------------------------------------------- */

export const BOX_BASES = [10, 30, 50, 100];
export const BOX_MULTIPLIERS = [1, 2, 3, 4];
export const BOX_COUNT = 3;

/**
 * Authoritative weighted mystery-box odds (kept in one constant for easy tuning).
 * Sum = 100%.
 */
export const MYSTERY_BOX_ODDS = Object.freeze({
  nothing: 0.05,   // 5%  -> NOTHING (+0 CR)
  hack: 0.30,      // 30% -> HACK
  quadruple: 0.15, // 15% -> QUADRUPLE (x4)
  plus10: 0.14,    // 14% -> +10 CR
  plus30: 0.10,    // 10% -> +30 CR
  plus50: 0.08,    // 8%  -> +50 CR
  plus100: 0.04,   // 4%  -> +100 CR
  double: 0.08,    // 8%  -> DOUBLE (x2)
  triple: 0.06,    // 6%  -> TRIPLE (x3)
});

export const OUTCOME_TABLE = Object.freeze([
  Object.freeze({ kind: 'nothing', base: 0, multiplier: 0, credits: 0 }),
  Object.freeze({ kind: 'hack' }),
  Object.freeze({ kind: 'credits', base: 100, multiplier: 4, credits: 400 }),
  Object.freeze({ kind: 'credits', base: 10, multiplier: 1, credits: 10 }),
  Object.freeze({ kind: 'credits', base: 30, multiplier: 1, credits: 30 }),
  Object.freeze({ kind: 'credits', base: 50, multiplier: 1, credits: 50 }),
  Object.freeze({ kind: 'credits', base: 100, multiplier: 1, credits: 100 }),
  Object.freeze({ kind: 'credits', base: 30, multiplier: 2, credits: 60 }),
  Object.freeze({ kind: 'credits', base: 50, multiplier: 3, credits: 150 }),
]);

export function outcomeProbability() {
  return MYSTERY_BOX_ODDS;
}

/** One independent, weighted outcome draw using MYSTERY_BOX_ODDS. */
export function drawOutcome(rng = secureInt, odds = MYSTERY_BOX_ODDS) {
  const entries = [
    ['nothing', () => ({ kind: 'nothing', base: 0, multiplier: 0, credits: 0 })],
    ['hack', () => ({ kind: 'hack' })],
    ['quadruple', () => ({ kind: 'credits', base: 100, multiplier: 4, credits: 400 })],
    ['plus10', () => ({ kind: 'credits', base: 10, multiplier: 1, credits: 10 })],
    ['plus30', () => ({ kind: 'credits', base: 30, multiplier: 1, credits: 30 })],
    ['plus50', () => ({ kind: 'credits', base: 50, multiplier: 1, credits: 50 })],
    ['plus100', () => ({ kind: 'credits', base: 100, multiplier: 1, credits: 100 })],
    ['double', () => ({ kind: 'credits', base: 30, multiplier: 2, credits: 60 })],
    ['triple', () => ({ kind: 'credits', base: 50, multiplier: 3, credits: 150 })],
  ];
  const total = entries.reduce((sum, [k]) => sum + Math.max(0, Number(odds?.[k]) || 0), 0) || 1;
  const SCALE = 100000;
  const roll = (rng(SCALE) / SCALE) * total;

  let acc = 0;
  for (const [key, build] of entries) {
    acc += Math.max(0, Number(odds?.[key]) || 0);
    if (roll < acc) return build();
  }
  return { kind: 'credits', base: 10, multiplier: 1, credits: 10 };
}

/** Three independently drawn boxes. */
export function generateBoxes(count = BOX_COUNT, rng = secureInt, odds = MYSTERY_BOX_ODDS) {
  const total = Number.isInteger(count) && count > 0 ? count : BOX_COUNT;
  return Array.from({ length: total }, () => drawOutcome(rng, odds));
}

export function outcomeEffectText(outcome) {
  if (!outcome) return 'NOTHING';
  if (outcome.kind === 'nothing') return 'NOTHING';
  if (outcome.kind !== 'credits') return 'HACK';
  if (Number(outcome.multiplier) > 1) {
    if (outcome.multiplier === 2) return 'DOUBLE';
    if (outcome.multiplier === 3) return 'TRIPLE';
    if (outcome.multiplier >= 4) return 'QUADRUPLE';
    return `BALANCE ×${outcome.multiplier}`;
  }
  return `+${outcome.base} CR`;
}

/**
 * Applies a credit outcome to a member's balance and returns the ledger entry.
 * NOTHING gives 0; credit outcomes never decrease a balance.
 */
export function applyCreditOutcome(member, outcome) {
  if (!member || !outcome || outcome.kind !== 'credits') {
    const cur = Math.max(0, Math.floor(Number(member?.credits) || 0));
    return { kind: outcome?.kind || 'none', before: cur, after: cur, gain: 0 };
  }
  const before = Math.max(0, Math.floor(Number(member.credits) || 0));
  const base = Math.max(0, Math.floor(Number(outcome.base) || 0));
  const multiplier = Math.min(4, Math.max(1, Math.floor(Number(outcome.multiplier) || 1)));
  const after = multiplier > 1
    ? Math.max(before * multiplier, before + base)
    : before + base;
  member.credits = after;
  const effect = multiplier > 1 ? 'multiply' : 'add';
  return { kind: 'credits', effect, before, after, gain: after - before, base, multiplier };
}

/* -------------------------------------------------------------------------- */
/* Passwords                                                                  */
/* -------------------------------------------------------------------------- */

const PASSWORD_ADJECTIVES = [
  'NEON', 'QUIET', 'RAPID', 'GHOST', 'IRON', 'LUNAR', 'SOLAR', 'CRYPT',
  'VOLT', 'HIDDEN', 'PRIME', 'NOVA', 'STEEL', 'SHADOW', 'EMBER', 'FROST',
  'TURBO', 'OMEGA', 'ZERO', 'CIPHER', 'BINARY', 'COSMIC', 'SILENT', 'DELTA',
];

const PASSWORD_NOUNS = [
  'FALCON', 'CIPHER', 'PACKET', 'CIRCUIT', 'BEACON', 'SOCKET', 'RAVEN', 'PROXY',
  'KERNEL', 'MATRIX', 'ROUTER', 'VECTOR', 'LATTICE', 'FIREWALL', 'ORBIT', 'PIXEL',
  'SIGNAL', 'TOKEN', 'VAULT', 'SENTINEL', 'DRIFT', 'NEBULA', 'PRISM', 'ECHO',
];

export const PASSWORD_CHOICE_COUNT = 6;

/**
 * Six unique, visually distinguishable passphrases (each has a distinct first
 * letter, so they are easy to tell apart at a glance on a phone).
 */
export function generatePasswordChoices(count = PASSWORD_CHOICE_COUNT, rng = secureInt) {
  const total = Math.max(2, Math.min(8, Number(count) || PASSWORD_CHOICE_COUNT));
  const chosen = new Set();
  const usedInitials = new Set();
  let guard = 0;
  while (chosen.size < total && guard < 800) {
    guard += 1;
    const adjective = securePick(PASSWORD_ADJECTIVES, rng);
    const noun = securePick(PASSWORD_NOUNS, rng);
    const digits = 10 + rng(90);
    const phrase = `${adjective}-${noun}-${digits}`;
    const initial = adjective.slice(0, 1);
    if (chosen.has(phrase) || usedInitials.has(initial)) continue;
    chosen.add(phrase);
    usedInitials.add(initial);
  }
  // Deterministic fallback so a pathological RNG can still not deadlock.
  let filler = 0;
  while (chosen.size < total) {
    filler += 1;
    chosen.add(`CIPHER-${PASSWORD_NOUNS[filler % PASSWORD_NOUNS.length]}-${100 + filler}`);
  }
  return [...chosen];
}

export function hashPassword(plain) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(plain), salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPassword(plain, secret) {
  if (!secret?.salt || !secret?.hash) return false;
  const candidate = scryptSync(String(plain), secret.salt, 32);
  const expected = Buffer.from(secret.hash, 'hex');
  if (expected.length !== candidate.length) return false;
  return timingSafeEqual(candidate, expected);
}

/**
 * Builds the three options offered to an attacker for one target.
 * The correct passphrase is included exactly once; the other two are decoys
 * taken from the same player's unused passphrases when available.
 */
export function buildHackOptions(targetSecret, rng = secureInt) {
  const choices = Array.isArray(targetSecret?.choices) ? targetSecret.choices : [];
  const selectedIndex = Number(targetSecret?.selected);
  if (!Number.isInteger(selectedIndex) || !choices[selectedIndex]) return null;
  const correct = choices[selectedIndex];
  const decoys = choices.filter((_, i) => i !== selectedIndex);
  const pool = decoys.length >= 2 ? decoys : [...decoys, ...PASSWORD_NOUNS.map(n => `DECOY-${n}-00`)];
  const picked = [];
  let guard = 0;
  while (picked.length < 2 && guard < 200) {
    guard += 1;
    const candidate = securePick(pool, rng);
    if (candidate && !picked.includes(candidate)) picked.push(candidate);
  }
  const options = [correct, ...picked];
  // Fisher-Yates with the injected RNG so the correct option never sits in a
  // predictable slot.
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options.map((text, i) => ({ id: `o${i + 1}`, text }));
}

/* -------------------------------------------------------------------------- */
/* Hack targeting                                                             */
/* -------------------------------------------------------------------------- */

export const HACK_TRANSFER_RATE = 0.9;
export const TARGET_INTRUSION_MS = 15000;
export const HACK_WINDOW_MS = TARGET_INTRUSION_MS;
export const TARGET_PRESENCE_TTL_MS = 35000;
export const STALE_PENDING_HACK_MS = 180000;

export function hackTransferAmount(targetBalance) {
  const balance = Math.max(0, Math.floor(Number(targetBalance) || 0));
  return Math.floor(balance * HACK_TRANSFER_RATE);
}

function isMemberConnected(m, nowMs) {
  if (!m || m.disconnected === true) return false;
  if (Number.isFinite(m.lastSeenAt)) {
    return (nowMs - m.lastSeenAt) <= TARGET_PRESENCE_TTL_MS;
  }
  return true;
}

/**
 * Evaluates target eligibility and either selects a target uniformly at random
 * or returns the specific fizzle reason.
 *
 * A target is eligible iff:
 * - different player in the same room (not spectator)
 * - currently connected (presence within ~35s, not disconnected)
 * - password chosen
 * - credits > 0
 *
 * No cooldown, no per-pair limit, and no exclusion for targets already under an attempt.
 */
export function diagnoseHackTarget(g, attackerUsername, rng = secureInt, { nowMs = Date.now() } = {}) {
  const members = Object.values(g?.members || {});
  const otherPlayers = members.filter(m => (
    m
    && m.username !== attackerUsername
    && (m.role || 'player') !== 'spectator'
  ));
  if (otherPlayers.length === 0) {
    return { target: null, reason: 'no_other_players', message: 'No other players are in this room.' };
  }

  const connected = otherPlayers.filter(m => isMemberConnected(m, nowMs));
  if (connected.length === 0) {
    return { target: null, reason: 'none_connected', message: 'No other players are currently connected.' };
  }

  const withPassword = connected.filter(m => m.passwordSelected !== false);
  if (withPassword.length === 0) {
    return { target: null, reason: 'none_have_passwords', message: 'No connected players have locked a password yet.' };
  }

  const eligible = withPassword.filter(m => Math.floor(Number(m.credits) || 0) > 0);
  if (eligible.length === 0) {
    return { target: null, reason: 'all_zero_credits', message: 'All eligible targets currently have 0 credits.' };
  }

  return { target: securePick(eligible, rng), reason: null, message: null };
}

export function pickHackTarget(g, attackerUsername, rng = secureInt, opts = {}) {
  return diagnoseHackTarget(g, attackerUsername, rng, opts).target;
}

export function recordTargetHistory(g, targetUsername, maxEntries = 40) {
  if (!g.hacker) g.hacker = {};
  if (!Array.isArray(g.hacker.targetHistory)) g.hacker.targetHistory = [];
  g.hacker.targetHistory.push({ username: targetUsername, at: Date.now() });
  if (g.hacker.targetHistory.length > maxEntries) {
    g.hacker.targetHistory.splice(0, g.hacker.targetHistory.length - maxEntries);
  }
}

/* -------------------------------------------------------------------------- */
/* Defensive mini-games                                                       */
/* -------------------------------------------------------------------------- */

export const DEFENSE_TYPES = ['number_sequence', 'memory_sequence', 'pattern_recognition'];

function shuffled(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates one of the three defense challenges.
 * The returned `challenge` is what the target may see; `answer` stays server-side.
 */
export function generateDefenseChallenge(rng = secureInt) {
  const type = DEFENSE_TYPES[rng(DEFENSE_TYPES.length)];

  if (type === 'number_sequence') {
    const numbers = new Set();
    let guard = 0;
    while (numbers.size < 5 && guard < 100) {
      guard += 1;
      numbers.add(1 + rng(9));
    }
    const tiles = [...numbers];
    const answer = [...tiles].sort((a, b) => a - b);
    return {
      type,
      prompt: 'Tap the numbers in ascending order',
      challenge: { type, tiles: shuffled(tiles, rng) },
      answer,
    };
  }

  if (type === 'memory_sequence') {
    const digits = [];
    while (digits.length < 4) {
      const d = rng(10);
      if (digits.length === 0 || digits[digits.length - 1] !== d) digits.push(d);
    }
    return {
      type,
      prompt: 'Repeat the sequence in the same order',
      challenge: { type, sequence: digits, showMs: 1600 },
      answer: [...digits],
    };
  }

  const start = 2 + rng(6);
  const step = 2 + rng(5);
  const terms = [start, start + step, start + step * 2, start + step * 3];
  const correct = start + step * 4;
  const wrong = new Set();
  let guard = 0;
  while (wrong.size < 3 && guard < 100) {
    guard += 1;
    const offset = 1 + rng(6);
    const candidate = rng(2) === 0 ? correct - offset * step : correct + offset * step;
    if (candidate !== correct && candidate > 0) wrong.add(candidate);
  }
  const options = shuffled([correct, ...[...wrong].slice(0, 3)], rng);
  return {
    type,
    prompt: 'Choose the next value in the pattern',
    challenge: { type, terms, options },
    answer: correct,
  };
}

/** Server-side validation of a defense submission against the stored answer. */
export function checkDefenseAnswer(type, answer, submitted) {
  if (answer === undefined || answer === null || submitted === undefined || submitted === null) return false;
  if (type === 'pattern_recognition') {
    return Number(submitted) === Number(answer);
  }
  if (!Array.isArray(answer) || !Array.isArray(submitted)) return false;
  if (answer.length !== submitted.length) return false;
  return answer.every((value, index) => Number(submitted[index]) === Number(value));
}

/* -------------------------------------------------------------------------- */
/* Resolution                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Resolves one pending hack record atomically in place when USER1 submits
 * their password guess (or expires without effect if the match ends or a
 * participant disconnects). Called while holding the room lock.
 *
 * Rules:
 * - While pending: USER2 sees nothing.
 * - Wrong guess (or missing/disconnected target): ACCESS DENIED, 0 credits moved,
 *   no alert shown to USER2, USER2's defended stat increments silently.
 * - Right guess: atomic 90% steal (USER2 -N, USER1 +N, never below 0), writes
 *   USER2's 15-second intrusion riddle event (`defense.expiresAt = ts + 15000`).
 */
export function resolveHack(g, hack, ts = Date.now(), { expire = false } = {}) {
  if (!hack || hack.state !== 'pending') return false;
  const attacker = g.members?.[hack.attacker];
  const target = g.members?.[hack.target];

  if (expire || !attacker || !target || target.disconnected === true) {
    hack.state = 'expired';
    hack.resolvedAt = ts;
    hack.result = { blocked: false, success: false, expired: true, transferred: 0 };
    return true;
  }

  if (hack.guess == null) return false;

  const guessOption = Array.isArray(hack.options)
    ? hack.options.find(o => o && o.id === hack.guess)
    : null;
  const guessCorrect = target.secret?.salt && target.secret?.hash && guessOption
    ? verifyPassword(guessOption.text, target.secret)
    : hack.guess === hack.correctOptionId;

  hack.resolvedAt = ts;
  if (!attacker.hacks) attacker.hacks = { attempted: 0, succeeded: 0, failed: 0 };
  attacker.hacks.attempted = (attacker.hacks.attempted || 0) + 1;

  if (!target.defense) target.defense = { successes: 0, failures: 0 };

  if (guessCorrect) {
    const transferred = hackTransferAmount(target.credits);
    if (transferred > 0) {
      attacker.credits = Math.max(0, Math.floor(Number(attacker.credits) || 0)) + transferred;
      target.credits = Math.max(0, Math.floor(Number(target.credits) || 0)) - transferred;
      attacker.score = attacker.credits;
      target.score = target.credits;
    }
    attacker.hacks.succeeded = (attacker.hacks.succeeded || 0) + 1;
    target.defense.failures = (target.defense.failures || 0) + 1;
    hack.state = 'resolved';
    hack.result = { blocked: false, success: true, transferred, defenseHeld: false };
    if (hack.defense) {
      hack.defense.active = true;
      hack.defense.triggeredAt = ts;
      hack.defense.expiresAt = ts + TARGET_INTRUSION_MS;
    }
    return true;
  }

  attacker.hacks.failed = (attacker.hacks.failed || 0) + 1;
  target.defense.successes = (target.defense.successes || 0) + 1;
  hack.state = 'resolved';
  hack.result = { blocked: true, success: false, transferred: 0, defenseHeld: false };
  return true;
}

/**
 * Resolves any hack whose guess has already been submitted, and closes out
 * target 15s intrusion alerts once their timer expires. Pending hacks NEVER
 * auto-expire on a short timer while USER1 is choosing a password.
 */
export function settleHacks(g, ts = Date.now()) {
  if (!g || g.theme !== THEME_HACKER || !g.hacker?.hacks) return false;
  let changed = false;
  const ordered = Object.values(g.hacker.hacks)
    .filter(Boolean)
    .sort((a, b) => (a.guessedAt || a.createdAt || 0) - (b.guessedAt || b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));

  for (const hack of ordered) {
    if (hack.state === 'pending' && hack.guess != null) {
      if (resolveHack(g, hack, ts)) changed = true;
    } else if (hack.state === 'pending') {
      const attacker = g.members?.[hack.attacker];
      const target = g.members?.[hack.target];
      const attackerStale = !attacker
        || attacker.disconnected === true
        || (Number.isFinite(attacker.lastSeenAt) && (ts - attacker.lastSeenAt) > STALE_PENDING_HACK_MS);
      const targetMissing = !target || target.disconnected === true;
      if (attackerStale || targetMissing) {
        if (resolveHack(g, hack, ts, { expire: true })) changed = true;
      }
    }
    if (hack.state === 'resolved' && hack.defense?.active && ts >= (hack.defense.expiresAt || 0)) {
      hack.defense.active = false;
      hack.defense.expiredAt = ts;
      changed = true;
    }
  }
  return changed;
}

/** Safety net used when the match timer expires: pending hacks expire with no steal. */
export function settleAllHacksForFinish(g, ts = Date.now()) {
  if (!g || g.theme !== THEME_HACKER || !g.hacker?.hacks) return false;
  let changed = false;
  for (const hack of Object.values(g.hacker.hacks)) {
    if (!hack) continue;
    if (hack.state === 'pending') {
      if (resolveHack(g, hack, ts, { expire: true })) changed = true;
    }
    if (hack.defense?.active) {
      hack.defense.active = false;
      changed = true;
    }
  }
  return changed;
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function buildHackerLeaderboard(g) {
  return Object.values(g?.members || {})
    .filter(m => m && (m.role || 'player') !== 'spectator')
    .map(m => ({
      username: m.username,
      name: m.name,
      role: m.role || 'player',
      credits: Math.max(0, Math.floor(Number(m.credits) || 0)),
      score: Math.max(0, Math.floor(Number(m.credits) || 0)),
      correct: m.hackerStats?.correct || 0,
      incorrect: m.hackerStats?.incorrect || 0,
      answered: m.hackerStats?.answered || 0,
      hackSuccess: m.hacks?.succeeded || 0,
      hackFailed: m.hacks?.failed || 0,
      defenseSuccess: m.defense?.successes || 0,
      defenseFailure: m.defense?.failures || 0,
      completed: false,
    }))
    .sort((a, b) => b.credits - a.credits || b.correct - a.correct || a.username.localeCompare(b.username));
}

export function transactionId(...parts) {
  return parts.map(p => String(p)).join(':');
}

export function newHackId() {
  return randomBytes(8).toString('hex');
}

/* -------------------------------------------------------------------------- */
/* Balanced option shuffling (Hacker theme only)                              */
/* -------------------------------------------------------------------------- */

/**
 * Generates a balanced sequence of target positions in [0..3] using shuffled
 * 4-item bags so each letter (A/B/C/D) appears ~25% across a session, while
 * guaranteeing the same slot never appears more than 2 times consecutively.
 */
export function createBalancedPositionBag(count, rng = secureInt, existingHistory = []) {
  const total = Math.max(0, Number(count) || 0);
  const result = [];
  const prev = Array.isArray(existingHistory) ? [...existingHistory] : [];

  while (result.length < total) {
    const bag = shuffled([0, 1, 2, 3], rng);
    for (let i = 0; i < bag.length && result.length < total; i += 1) {
      const len = prev.length;
      if (len >= 2 && prev[len - 1] === prev[len - 2] && bag[i] === prev[len - 1]) {
        const swapIdx = bag.findIndex((val, idx) => idx > i && val !== prev[len - 1]);
        if (swapIdx !== -1) {
          [bag[i], bag[swapIdx]] = [bag[swapIdx], bag[i]];
        } else {
          // Last element of bag matches the previous two: nudge to next non-matching value
          bag[i] = (bag[i] + 1 + rng(3)) % 4;
        }
      }
      result.push(bag[i]);
      prev.push(bag[i]);
    }
  }
  return result;
}

/**
 * Shuffles a canonical 4-option question [prompt, options, correctIndex, explanation]
 * so the canonical correct answer lands at `targetCorrectIndex` (0..3) and the
 * distractors occupy the remaining 3 slots in shuffled order.
 */
export function shuffleHackerQuestion(rawQuestion, targetCorrectIndex, rng = secureInt) {
  if (!Array.isArray(rawQuestion) || !Array.isArray(rawQuestion[1]) || rawQuestion[1].length !== 4) {
    return rawQuestion;
  }
  const origOptions = rawQuestion[1];
  const origCorrect = Number.isInteger(rawQuestion[2]) ? rawQuestion[2] : 0;
  const target = (Number.isInteger(targetCorrectIndex) && targetCorrectIndex >= 0 && targetCorrectIndex <= 3)
    ? targetCorrectIndex
    : rng(4);

  const distractorIndices = shuffled(
    [0, 1, 2, 3].filter(idx => idx !== origCorrect),
    rng
  );
  const newOptions = new Array(4);
  newOptions[target] = origOptions[origCorrect];
  let d = 0;
  for (let slot = 0; slot < 4; slot += 1) {
    if (slot === target) continue;
    newOptions[slot] = origOptions[distractorIndices[d]];
    d += 1;
  }

  return {
    options: newOptions,
    correctChoice: target
  };
}
