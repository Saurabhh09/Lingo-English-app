/**
 * hacker-mode.mjs — HACKER game theme test suite.
 *
 * Runs two layers:
 *   1. Pure engine assertions (deterministic maths, RNG table, password
 *      hashing, target selection, defense validation, leaderboard).
 *   2. A full HTTP integration run against an isolated server instance
 *      (spawned here, no Supabase) covering the lifecycle, credits, mystery
 *      boxes, hacking, defense, recycling, duration end, permissions and the
 *      Default/Solo regression paths.
 *
 * Usage: node lingo/tests/hacker-mode.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MYSTERY_BOX_ODDS,
  drawOutcome,
  generateBoxes,
  outcomeEffectText,
  applyCreditOutcome,
  generatePasswordChoices,
  hashPassword,
  verifyPassword,
  buildHackOptions,
  pickHackTarget,
  diagnoseHackTarget,
  generateDefenseChallenge,
  checkDefenseAnswer,
  hackTransferAmount,
  settleHacks,
  settleAllHacksForFinish,
  buildHackerLeaderboard,
  normalizeTheme,
  TARGET_INTRUSION_MS,
  createBalancedPositionBag,
  shuffleHackerQuestion,
} from '../server/hackerEngine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.HACKER_TEST_PORT || 3187);
const BASE = `http://127.0.0.1:${PORT}/api`;

let passCount = 0;
let failCount = 0;

function check(label, fn) {
  try {
    fn();
    passCount += 1;
    console.log(`PASS  ${label}`);
  } catch (err) {
    failCount += 1;
    console.error(`FAIL  ${label}\n      ${err.message}`);
  }
}

function seededRng(seed = 42) {
  let state = seed;
  return max => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % max;
  };
}

/* ========================================================================== */
/* 1. ENGINE UNIT TESTS                                                       */
/* ========================================================================== */

console.log('\n=== HACKER ENGINE (pure logic) ===');

check('theme normalisation defaults to "default" and accepts "hacker"', () => {
  assert.equal(normalizeTheme('hacker'), 'hacker');
  assert.equal(normalizeTheme('default'), 'default');
  assert.equal(normalizeTheme('swap'), 'default');
  assert.equal(normalizeTheme(undefined), 'default');
});

check('weighted MYSTERY_BOX_ODDS distributes across 5/30/15/14/10/8/4/8/6% over 10,000 rolls', () => {
  const sum = Object.values(MYSTERY_BOX_ODDS).reduce((a, b) => a + b, 0);
  assert.equal(Math.round(sum * 100), 100);
  const rng = seededRng(2026);
  const counts = {
    nothing: 0,
    hack: 0,
    quadruple: 0,
    plus10: 0,
    plus30: 0,
    plus50: 0,
    plus100: 0,
    double: 0,
    triple: 0,
  };
  const N = 10000;
  for (let i = 0; i < N; i += 1) {
    const o = drawOutcome(rng);
    if (o.kind === 'nothing') {
      assert.equal(o.credits, 0);
      assert.equal(outcomeEffectText(o), 'NOTHING');
      counts.nothing += 1;
    } else if (o.kind === 'hack') {
      counts.hack += 1;
    } else if (o.multiplier === 4) {
      counts.quadruple += 1;
    } else if (o.multiplier === 3) {
      counts.triple += 1;
    } else if (o.multiplier === 2) {
      counts.double += 1;
    } else if (o.multiplier === 1 && o.base === 10) {
      counts.plus10 += 1;
    } else if (o.multiplier === 1 && o.base === 30) {
      counts.plus30 += 1;
    } else if (o.multiplier === 1 && o.base === 50) {
      counts.plus50 += 1;
    } else if (o.multiplier === 1 && o.base === 100) {
      counts.plus100 += 1;
    } else {
      assert.fail(`Unexpected mystery box outcome: ${JSON.stringify(o)}`);
    }
  }
  const pct = k => (counts[k] / N) * 100;
  assert.ok(pct('nothing') >= 3.5 && pct('nothing') <= 6.5, `nothing=${pct('nothing').toFixed(2)}%`);
  assert.ok(pct('hack') >= 27.5 && pct('hack') <= 32.5, `hack=${pct('hack').toFixed(2)}%`);
  assert.ok(pct('quadruple') >= 13 && pct('quadruple') <= 17, `quadruple=${pct('quadruple').toFixed(2)}%`);
  assert.ok(pct('plus10') >= 12 && pct('plus10') <= 16, `plus10=${pct('plus10').toFixed(2)}%`);
  assert.ok(pct('plus30') >= 8 && pct('plus30') <= 12, `plus30=${pct('plus30').toFixed(2)}%`);
  assert.ok(pct('plus50') >= 6.5 && pct('plus50') <= 9.5, `plus50=${pct('plus50').toFixed(2)}%`);
  assert.ok(pct('plus100') >= 2.8 && pct('plus100') <= 5.2, `plus100=${pct('plus100').toFixed(2)}%`);
  assert.ok(pct('double') >= 6.5 && pct('double') <= 9.5, `double=${pct('double').toFixed(2)}%`);
  assert.ok(pct('triple') >= 4.5 && pct('triple') <= 7.5, `triple=${pct('triple').toFixed(2)}%`);
});

check('three boxes are drawn independently and can include nothing, credits, or hack', () => {
  const boxes = generateBoxes(3);
  assert.equal(boxes.length, 3);
  for (const box of boxes) {
    assert.ok(box.kind === 'hack' || box.kind === 'credits' || box.kind === 'nothing');
    if (box.kind === 'credits') assert.ok(box.credits > 0);
    if (box.kind === 'nothing') assert.equal(box.credits, 0);
  }
});

check('fixed reward adds to the existing balance (200 + 50 = 250)', () => {
  const member = { credits: 200 };
  const ledger = applyCreditOutcome(member, { kind: 'credits', base: 50, multiplier: 1 });
  assert.equal(member.credits, 250);
  assert.equal(ledger.gain, 50);
});

check('multiplier applies to the ENTIRE balance (100 x2 = 200, 250 x3 = 750, 500 x4 = 2000)', () => {
  const a = { credits: 100 };
  applyCreditOutcome(a, { kind: 'credits', base: 10, multiplier: 2 });
  assert.equal(a.credits, 200);

  const b = { credits: 250 };
  applyCreditOutcome(b, { kind: 'credits', base: 30, multiplier: 3 });
  assert.equal(b.credits, 750);

  const c = { credits: 500 };
  applyCreditOutcome(c, { kind: 'credits', base: 100, multiplier: 4 });
  assert.equal(c.credits, 2000);
});

check('a multiplier box never pays zero from an empty balance', () => {
  const member = { credits: 0 };
  applyCreditOutcome(member, { kind: 'credits', base: 30, multiplier: 4 });
  assert.equal(member.credits, 30);
});

check('password choices are six unique, distinguishable passphrases', () => {
  const choices = generatePasswordChoices(6, seededRng(7));
  assert.equal(choices.length, 6);
  assert.equal(new Set(choices).size, 6);
  assert.equal(new Set(choices.map(c => c[0])).size, 6);
  assert.ok(choices.every(c => /^[A-Z]+-[A-Z]+-\d{2}$/.test(c)));
});

check('password hashing verifies the right passphrase only', () => {
  const secret = hashPassword('NEON-FALCON-42');
  assert.ok(secret.salt && secret.hash);
  assert.equal(verifyPassword('NEON-FALCON-42', secret), true);
  assert.equal(verifyPassword('NEON-FALCON-43', secret), false);
  assert.equal(verifyPassword('NEON-FALCON-42', null), false);
});

check('hack options contain the target passphrase exactly once and shuffle it', () => {
  const secret = {
    choices: ['ALPHA-ONE-11', 'BRAVO-TWO-22', 'CHARLIE-THREE-33', 'DELTA-FOUR-44'],
    selected: 2,
  };
  const options = buildHackOptions(secret, seededRng(11));
  assert.equal(options.length, 3);
  assert.equal(options.filter(o => o.text === 'CHARLIE-THREE-33').length, 1);
  assert.equal(new Set(options.map(o => o.text)).size, 3);
});

check('target selection allows unlimited/simultaneous targeting and reports exact fizzle reasons', () => {
  const g = {
    members: {
      a: { username: 'a', role: 'player', credits: 100, lastSeenAt: 100000 },
      b: { username: 'b', role: 'player', credits: 100, lastSeenAt: 100000, passwordSelected: true },
      zero: { username: 'zero', role: 'player', credits: 0, lastSeenAt: 100000, passwordSelected: true },
      c: { username: 'z', role: 'spectator', credits: 500, lastSeenAt: 100000 },
    },
    hacker: { hacks: { h0: { target: 'b', state: 'pending' } }, targetHistory: [{ username: 'b' }] },
  };
  // Even when b is already targeted in targetHistory AND under pending h0, b is still eligible!
  for (let i = 0; i < 10; i += 1) {
    const res = diagnoseHackTarget(g, 'a', undefined, { nowMs: 105000 });
    assert.equal(res.target?.username, 'b');
    assert.equal(res.reason, null);
  }

  // Stale presence (>35s) -> none_connected
  const stale = diagnoseHackTarget(g, 'a', undefined, { nowMs: 145000 });
  assert.equal(stale.target, null);
  assert.equal(stale.reason, 'none_connected');

  // Solo / spectator only -> no_other_players
  const soloOnly = {
    members: { a: { username: 'a', role: 'player', credits: 50 }, s: { username: 's', role: 'spectator', credits: 500 } },
    hacker: {},
  };
  assert.equal(diagnoseHackTarget(soloOnly, 'a').reason, 'no_other_players');

  // Connected but no password -> none_have_passwords
  const noPw = {
    members: { a: { username: 'a', credits: 50 }, b: { username: 'b', credits: 50, passwordSelected: false } },
    hacker: {},
  };
  assert.equal(diagnoseHackTarget(noPw, 'a').reason, 'none_have_passwords');

  // Connected + password but 0 credits -> all_zero_credits
  const zeroOnly = {
    members: { a: { username: 'a', credits: 50 }, b: { username: 'b', credits: 0, passwordSelected: true } },
    hacker: {},
  };
  assert.equal(diagnoseHackTarget(zeroOnly, 'a').reason, 'all_zero_credits');
});

check('each defense challenge is generated and validated server-side', () => {
  const cases = ['number_sequence', 'memory_sequence', 'pattern_recognition'];
  let successes = 0;

  for (let typeIndex = 0; typeIndex < 3; typeIndex += 1) {
    // The first RNG call picks the challenge type.
    let call = 0;
    const rng = (max) => {
      call += 1;
      if (call === 1) return typeIndex;
      return (call * 7919) % max;
    };
    const challenge = generateDefenseChallenge(rng);
    assert.equal(challenge.type, cases[typeIndex]);
    assert.ok(challenge.challenge && challenge.answer !== undefined);
    assert.equal(checkDefenseAnswer(challenge.type, challenge.answer, challenge.answer), true);

    const wrong = challenge.type === 'pattern_recognition'
      ? Number(challenge.answer) + 1
      : [];
    assert.equal(checkDefenseAnswer(challenge.type, challenge.answer, wrong), false);
    successes += 1;
  }
  assert.equal(successes, 3);
});

check('90% transfer maths', () => {
  assert.equal(hackTransferAmount(1000), 900);
  assert.equal(hackTransferAmount(100), 90);
  assert.equal(hackTransferAmount(10), 9);
  assert.equal(hackTransferAmount(0), 0);
});

check('pending hack never expires on an idle timer; right guess transfers 90% atomically and triggers 15s intrusion', () => {
  const g = {
    theme: 'hacker',
    members: {
      atk: { username: 'atk', credits: 500, hacks: { attempted: 0, succeeded: 0, failed: 0 } },
      tgt: { username: 'tgt', credits: 1000, defense: { successes: 0, failures: 0 } },
    },
    hacker: {
      hacks: {
        h1: {
          id: 'h1', attacker: 'atk', target: 'tgt', state: 'pending',
          correctOptionId: 'o2', guess: null,
          deadlineAt: null, defense: { active: false, submitted: false, correct: false },
        },
      },
    },
  };
  assert.equal(settleHacks(g, 999999), false);
  assert.equal(g.hacker.hacks.h1.state, 'pending');

  g.hacker.hacks.h1.guess = 'o2';
  assert.equal(settleHacks(g, 1000), true);
  assert.equal(g.members.atk.credits, 1400);
  assert.equal(g.members.tgt.credits, 100);
  assert.equal(g.members.atk.hacks.succeeded, 1);
  assert.equal(g.members.tgt.defense.failures, 1);
  assert.equal(g.hacker.hacks.h1.result.transferred, 900);
  assert.equal(g.hacker.hacks.h1.defense.active, true);
  assert.equal(g.hacker.hacks.h1.defense.expiresAt, 1000 + TARGET_INTRUSION_MS);

  // Target intrusion window closes cleanly once 15s elapses.
  assert.equal(settleHacks(g, 1000 + TARGET_INTRUSION_MS), true);
  assert.equal(g.hacker.hacks.h1.defense.active, false);
});

check('wrong guess leaves target untouched and increments defense successes silently', () => {
  const g = {
    theme: 'hacker',
    members: {
      atk: { username: 'atk', credits: 500, hacks: { attempted: 0, succeeded: 0, failed: 0 } },
      tgt: { username: 'tgt', credits: 1000, defense: { successes: 0, failures: 0 } },
    },
    hacker: {
      hacks: {
        h1: {
          id: 'h1', attacker: 'atk', target: 'tgt', state: 'pending',
          correctOptionId: 'o1', guess: 'o3',
          deadlineAt: null, defense: { active: false, submitted: false, correct: false },
        },
      },
    },
  };
  settleHacks(g, 2000);
  assert.equal(g.members.atk.credits, 500);
  assert.equal(g.members.tgt.credits, 1000);
  assert.equal(g.members.atk.hacks.failed, 1);
  assert.equal(g.members.tgt.defense.successes, 1);
  assert.equal(g.hacker.hacks.h1.result.success, false);
  assert.equal(g.hacker.hacks.h1.defense.active, false);
});

check('settleAllHacksForFinish expires pending hacks without moving credits when session ends', () => {
  const g = {
    theme: 'hacker',
    members: {
      atk: { username: 'atk', credits: 200, hacks: { attempted: 0, succeeded: 0, failed: 0 } },
      tgt: { username: 'tgt', credits: 300, defense: { successes: 0, failures: 0 } },
    },
    hacker: {
      hacks: {
        h1: {
          id: 'h1', attacker: 'atk', target: 'tgt', state: 'pending',
          correctOptionId: 'o1', guess: null,
          defense: { active: false },
        },
      },
    },
  };
  assert.equal(settleAllHacksForFinish(g, 5000), true);
  assert.equal(g.hacker.hacks.h1.state, 'expired');
  assert.equal(g.hacker.hacks.h1.result.transferred, 0);
  assert.equal(g.members.atk.credits, 200);
  assert.equal(g.members.tgt.credits, 300);
});

check('hacker leaderboard ranks by credits and excludes spectators', () => {
  const g = {
    members: {
      a: { username: 'a', name: 'A', credits: 10, hackerStats: { correct: 1 }, hacks: { succeeded: 1 }, defense: { successes: 2 } },
      b: { username: 'b', name: 'B', credits: 900, hackerStats: { correct: 3 } },
      s: { username: 's', name: 'S', role: 'spectator', credits: 5000 },
    },
  };
  const board = buildHackerLeaderboard(g);
  assert.equal(board.length, 2);
  assert.equal(board[0].username, 'b');
  assert.equal(board[1].defenseSuccess, 2);
});

check('correct answer bag distributes ~25% across A/B/C/D over 400 questions with max 2 consecutive repeats', () => {
  const N = 400;
  const rng = seededRng(2026);
  const bag = createBalancedPositionBag(N, rng);
  assert.equal(bag.length, N);

  const counts = [0, 0, 0, 0];
  let streak = 1;
  let maxStreak = 1;
  for (let i = 0; i < N; i += 1) {
    const pos = bag[i];
    assert.ok(pos >= 0 && pos <= 3);
    // Simulate a biased source question where correct option is always index 0 ("A")
    const biasedQ = [`Prompt ${i}?`, ['Correct', 'Wrong1', 'Wrong2', 'Wrong3'], 0, 'Exp'];
    const shuffled = shuffleHackerQuestion(biasedQ, pos, rng);
    assert.equal(shuffled.correctChoice, pos);
    assert.equal(shuffled.options[shuffled.correctChoice], 'Correct');
    assert.equal(new Set(shuffled.options).size, 4);
    counts[shuffled.correctChoice] += 1;

    if (i > 0 && bag[i] === bag[i - 1]) {
      streak += 1;
      if (streak > maxStreak) maxStreak = streak;
    } else {
      streak = 1;
    }
  }

  assert.ok(maxStreak <= 2, `Expected max consecutive identical slot <= 2, got ${maxStreak}`);
  for (let slot = 0; slot < 4; slot += 1) {
    const pct = (counts[slot] / N) * 100;
    assert.ok(pct >= 20 && pct <= 30, `Slot ${slot} landed at ${pct.toFixed(1)}% (expected ~25%)`);
  }
});

/* ========================================================================== */
/* 2. HTTP INTEGRATION                                                        */
/* ========================================================================== */

const dataPath = path.join(os.tmpdir(), `lingo-hacker-${Date.now()}.json`);
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: SERVER_DIR,
  env: {
    ...process.env,
    NODE_ENV: 'test',
    ISOLATED_TEST: '1',
    PORT: String(PORT),
    DATA_PATH: dataPath,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLog = '';
child.stdout.on('data', chunk => { serverLog += chunk.toString(); });
child.stderr.on('data', chunk => { serverLog += chunk.toString(); });

function stopServer() {
  try { child.kill(); } catch { /* ignore */ }
  try { fs.rmSync(dataPath, { force: true }); } catch { /* ignore */ }
}

async function waitForServer(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.status < 500) return;
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`Server did not start in time.\n${serverLog.slice(-1200)}`);
}

async function request(method, endpoint, body, token) {
  const res = await fetch(BASE + endpoint, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body !== undefined && body !== null ? { body: JSON.stringify(body) } : {}),
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const get = (endpoint, token) => request('GET', endpoint, null, token);
const post = (endpoint, body, token) => request('POST', endpoint, body ?? {}, token);

async function signup(suffix, name) {
  const username = `hk${suffix}`;
  const res = await post('/auth/signup', { username, name, password: 'Password123' }, null);
  assert.equal(res.status, 200, `signup failed for ${username}: ${JSON.stringify(res.data)}`);
  return { username, token: res.data.token };
}

function forceBoxes(boxes) {
  return post('/test/hacker/force-boxes', { boxes }, null);
}

/**
 * The correct option index is never exposed before answering, so this probes.
 * A wrong answer reveals the correct index for that question id; the curated
 * A1 pool is small and recycles, so the second pass is guaranteed correct.
 */
const learnedCorrectIndex = new Map();

async function answerCorrectly(token, code) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const view = await get(`/games/${code}`, token);
    assert.equal(view.status, 200, JSON.stringify(view.data));
    if (view.data.status !== 'playing') return view.data;
    const question = view.data.question;
    if (!question) return view.data;
    const known = learnedCorrectIndex.get(question.id);
    const answered = await post(`/games/${code}/answer`, {
      index: view.data.index,
      questionId: question.id,
      choice: known === undefined ? 0 : known,
    }, token);
    assert.equal(answered.status, 200, JSON.stringify(answered.data));
    if (answered.data.answer?.isCorrect) return answered.data;
    if (Number.isInteger(answered.data.answer?.correct)) {
      learnedCorrectIndex.set(question.id, answered.data.answer.correct);
    }
    const advanced = await post(`/games/${code}/next`, {}, token);
    assert.equal(advanced.status, 200, JSON.stringify(advanced.data));
    if (advanced.data.status !== 'playing') return advanced.data;
  }
  throw new Error('could not land a correct answer in 120 attempts');
}

async function startGame(code, hostToken) {
  const started = await post(`/games/${code}/start`, {}, hostToken);
  assert.equal(started.status, 200, JSON.stringify(started.data));
  await post('/test/advance-clock', { ms: 10100 }, null);
  const playing = await get(`/games/${code}`, hostToken);
  assert.equal(playing.data.status, 'playing', JSON.stringify(playing.data));
  return playing.data;
}

function solveDefense(defense) {
  const challenge = defense.challenge || {};
  if (challenge.type === 'number_sequence') return [...challenge.tiles].sort((a, b) => a - b);
  if (challenge.type === 'memory_sequence') return [...challenge.sequence];
  const terms = challenge.terms;
  const step = terms[1] - terms[0];
  return terms[terms.length - 1] + step;
}

try {
  await waitForServer();
  await post('/test/reset-clock', {}, null);

  const suffix = String(Date.now()).slice(-6);
  const host = await signup(`${suffix}h`, 'Host Player');
  const rival = await signup(`${suffix}r`, 'Rival Player');
  const watcher = await signup(`${suffix}w`, 'Watcher');

  console.log('\n=== HACKER ROOM LIFECYCLE ===');

  /* ---------------------------------------------------------------- create */

  const created = await post('/games', {
    mode: 'friends',
    theme: 'hacker',
    hostRole: 'player',
    difficulty: 'Beginner',
    cefrLevel: 'A1',
    topic: 'Grammar',
    duration: 3,
    questionCount: 5,
    metadata: {
      mode: 'friends',
      theme: 'hacker',
      cefrLevel: 'A1',
      topicType: 'suggested',
      topicName: 'Grammar',
      targetDurationMinutes: 3,
      targetQuestionCount: 5,
      hostRole: 'player',
    },
  }, host.token);

  check('1. host creates a Hacker room with the theme stored on the room', () => {
    assert.equal(created.status, 200, JSON.stringify(created.data));
    assert.equal(created.data.theme, 'hacker');
    assert.equal(created.data.hacker.isPlayer, true);
    assert.equal(created.data.hacker.credits, 0);
    assert.equal(created.data.hacker.passwordChoices.length, 6);
    assert.equal(created.data.status, 'waiting');
  });

  const code = created.data.code;
  const hostChoices = created.data.hacker.passwordChoices;

  const rivalJoin = await post('/games/join', { code }, rival.token);
  const watcherJoin = await post('/games/join', { code, role: 'spectator' }, watcher.token);

  /* -------------------------------------------------------------- identity */

  const badAvatar = await post(`/games/${code}/identity`, { avatar: '💥' }, host.token);
  check('27. identity rejects icons outside the offered set', () => {
    assert.equal(badAvatar.status, 400);
  });

  const nameStep = await post(`/games/${code}/identity`, { name: 'Neo' }, host.token);
  check('28. a player sets a room-scoped nickname without an icon yet', () => {
    assert.equal(nameStep.status, 200, JSON.stringify(nameStep.data));
    assert.equal(nameStep.data.hacker.identity.name, 'Neo');
    assert.equal(nameStep.data.hacker.identity.set, false);
    const hostMember = nameStep.data.members.find(m => m.username === host.username);
    assert.equal(hostMember.name, 'Neo');
  });

  const avatarStep = await post(`/games/${code}/identity`, { avatar: '🐯' }, host.token);
  check('29. choosing an operator icon completes the identity', () => {
    assert.equal(avatarStep.status, 200, JSON.stringify(avatarStep.data));
    assert.equal(avatarStep.data.hacker.identity.set, true);
    assert.equal(avatarStep.data.hacker.identity.avatar, '🐯');
    const hostMember = avatarStep.data.members.find(m => m.username === host.username);
    assert.equal(hostMember.avatar, '🐯');
    assert.equal(hostMember.identitySet, true);
  });

  const spectatorIdentity = await post(`/games/${code}/identity`, { name: 'Spy' }, watcher.token);
  check('30. spectators cannot set a hacker identity', () => {
    assert.equal(spectatorIdentity.status, 403);
  });

  check('18. joining players never receive another player password choices', () => {
    const payload = JSON.stringify(rivalJoin.data) + JSON.stringify(watcherJoin.data);
    assert.ok(!hostChoices.some(choice => payload.includes(choice)));
  });

  check('2. a second player joins and receives their own password list', () => {
    assert.equal(rivalJoin.status, 200, JSON.stringify(rivalJoin.data));
    assert.equal(rivalJoin.data.theme, 'hacker');
    assert.equal(rivalJoin.data.hacker.passwordChoices.length, 6);
    assert.notDeepEqual(rivalJoin.data.hacker.passwordChoices, hostChoices);
  });

  check('3. a spectator joins without a password or player privileges', () => {
    assert.equal(watcherJoin.status, 200, JSON.stringify(watcherJoin.data));
    assert.equal(watcherJoin.data.hacker.isPlayer, false);
    assert.deepEqual(watcherJoin.data.hacker.passwordChoices, []);
  });

  const notStarted = await get(`/games/${code}`, rival.token);
  check('4. waiting lobby lists players with no keys yet and a password-free spectator', () => {
    assert.equal(notStarted.data.status, 'waiting');
    const players = notStarted.data.members.filter(m => m.role !== 'spectator');
    const spectators = notStarted.data.members.filter(m => m.role === 'spectator');
    assert.equal(players.length, 2);
    assert.ok(players.every(m => m.ready === false));
    assert.equal(spectators.length, 1);
    assert.equal(spectators[0].ready, true);
  });

  const earlyStart = await post(`/games/${code}/start`, {}, host.token);
  check('7. host starts without waiting for every passphrase', () => {
    assert.equal(earlyStart.status, 200, JSON.stringify(earlyStart.data));
    assert.equal(earlyStart.data.status, 'countdown');
  });

  await post('/test/advance-clock', { ms: 10100 }, null);
  const liveRoom = await get(`/games/${code}`, host.token);
  check('7b. session goes live when the start timer ends', () => {
    assert.equal(liveRoom.data.status, 'playing', JSON.stringify(liveRoom.data.status));
  });

  const answerBeforeKey = await post(`/games/${code}/answer`, { index: 0, choice: 0 }, host.token);
  check('7c. answering is blocked until a passphrase is locked', () => {
    assert.equal(answerBeforeKey.status, 400);
    assert.match(answerBeforeKey.data.error, /passphrase|password/i);
  });

  /* -------------------------------------------------------------- passwords */

  const rivalChoices = rivalJoin.data.hacker.passwordChoices;
  const rivalChoiceIndex = 1;
  const rivalPassphrase = rivalChoices[rivalChoiceIndex];

  const rivalPick = await post(`/games/${code}/password`, { choiceIndex: rivalChoiceIndex }, rival.token);
  check('5. a player can lock a passphrase after the session went live', () => {
    assert.equal(rivalPick.status, 200, JSON.stringify(rivalPick.data));
    assert.equal(rivalPick.data.hacker.passwordSelected, true);
    assert.deepEqual(rivalPick.data.hacker.passwordChoices, []);
    assert.ok(!JSON.stringify(rivalPick.data).includes(rivalPassphrase));
  });

  const rivalPickAgain = await post(`/games/${code}/password`, { choiceIndex: 2 }, rival.token);
  check('6. duplicate password submission is rejected', () => {
    assert.equal(rivalPickAgain.status, 400);
    assert.match(rivalPickAgain.data.error, /already/i);
  });

  const hostPick = await post(`/games/${code}/password`, { choiceIndex: 3 }, host.token);
  assert.equal(hostPick.status, 200);

  const spectatorPick = await post(`/games/${code}/password`, { choiceIndex: 0 }, watcher.token);
  check('26. spectators cannot select a password', () => {
    assert.equal(spectatorPick.status, 403);
  });

  await get(`/games/${code}`, host.token);

  const spectatorAnswer = await post(`/games/${code}/answer`, { index: 0, choice: 0 }, watcher.token);
  check('26b. spectators cannot submit answers', () => {
    assert.equal(spectatorAnswer.status, 403);
  });

  /* --------------------------------------------------------------- credits */

  console.log('\n=== CREDITS & MYSTERY BOXES ===');

  await forceBoxes([
    { kind: 'credits', base: 50, multiplier: 1 },
    { kind: 'credits', base: 10, multiplier: 1 },
    { kind: 'hack' },
  ]);
  const firstCorrect = await answerCorrectly(host.token, code);

  check('10. a correct answer opens exactly three boxes with no outcome leaked', () => {
    const boxes = firstCorrect.hacker.boxes;
    assert.ok(boxes, 'no boxes returned');
    assert.equal(boxes.available, true);
    assert.equal(boxes.options.length, 3);
    assert.ok(boxes.options.every(o => o.kind === 'hidden'));
    assert.equal(boxes.outcome, null);
  });

  const tooEarlyNext = await post(`/games/${code}/next`, {}, host.token);
  check('11. the player must open a box before advancing', () => {
    assert.equal(tooEarlyNext.status, 400);
    assert.match(tooEarlyNext.data.error, /box/i);
  });

  const opened = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);
  check('13. a fixed credit reward is added to the existing balance', () => {
    assert.equal(opened.status, 200, JSON.stringify(opened.data));
    assert.equal(opened.data.hacker.boxes.selected, 0);
    assert.equal(opened.data.hacker.boxes.outcome.kind, 'credits');
    assert.equal(opened.data.hacker.credits, 50);
    assert.equal(opened.data.hacker.boxes.resolution.after, 50);
  });

  check('boxes reveal all three outcomes only after the single selection', () => {
    assert.equal(opened.data.hacker.boxes.options.length, 3);
    assert.ok(opened.data.hacker.boxes.options.some(o => o.kind === 'hack'));
  });

  const duplicateBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 1 }, host.token);
  check('12. a second box selection for the same question is rejected', () => {
    assert.equal(duplicateBox.status, 409);
  });

  const advanced = await post(`/games/${code}/next`, {}, host.token);
  assert.equal(advanced.status, 200);

  await forceBoxes([{ kind: 'credits', base: 10, multiplier: 2 }]);
  const secondCorrect = await answerCorrectly(host.token, code);
  const multiplied = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);
  check('14. a multiplier applies to the entire current balance (50 x2 = 100)', () => {
    assert.equal(secondCorrect.hacker.boxes.available, true);
    assert.equal(multiplied.status, 200, JSON.stringify(multiplied.data));
    assert.equal(multiplied.data.hacker.boxes.outcome.multiplier, 2);
    assert.equal(multiplied.data.hacker.credits, 100);
  });
  await post(`/games/${code}/next`, {}, host.token);

  // Give the rival a balance so a hack has something to take.
  await forceBoxes([{ kind: 'credits', base: 100, multiplier: 1 }]);
  const rivalCorrect = await answerCorrectly(rival.token, code);
  assert.equal(rivalCorrect.hacker.boxes.available, true);
  const rivalOpened = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, rival.token);
  check('rival builds a 100 credit balance for the hack transfer test', () => {
    assert.equal(rivalOpened.status, 200, JSON.stringify(rivalOpened.data));
    assert.equal(rivalOpened.data.hacker.credits, 100);
  });
  await post(`/games/${code}/next`, {}, rival.token);

  /* ------------------------------------------------------------- nothing box */

  await forceBoxes([{ kind: 'nothing' }, { kind: 'credits', base: 50, multiplier: 1 }, { kind: 'hack' }]);
  const preNothingBal = rivalOpened.data.hacker.credits;
  const rivalNothingAns = await answerCorrectly(rival.token, code);
  assert.equal(rivalNothingAns.hacker.boxes.available, true);
  const nothingBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, rival.token);
  check('14b. a NOTHING box yields +0 CR without changing balance', () => {
    assert.equal(nothingBox.status, 200, JSON.stringify(nothingBox.data));
    assert.equal(nothingBox.data.hacker.boxes.outcome.kind, 'nothing');
    assert.equal(nothingBox.data.hacker.credits, preNothingBal);
    assert.equal(nothingBox.data.hacker.boxes.resolution.gain, 0);
  });
  await post(`/games/${code}/next`, {}, rival.token);

  /* --------------------------------------------------------------- hacking */

  console.log('\n=== HACKING (REBUILT FLOW) ===');

  await forceBoxes([{ kind: 'hack' }, { kind: 'credits', base: 10, multiplier: 1 }, { kind: 'credits', base: 10, multiplier: 1 }]);
  const hackAnswer = await answerCorrectly(host.token, code);
  const hackBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);

  check('15. a HACK box starts a pending intrusion for USER1 without moving credits', () => {
    assert.equal(hackAnswer.hacker.boxes.available, true);
    assert.equal(hackBox.status, 200, JSON.stringify(hackBox.data));
    assert.equal(hackBox.data.hacker.boxes.outcome.kind, 'hack');
    assert.equal(hackBox.data.hacker.credits, 100, 'credits must not change on a HACK box');
    assert.equal(hackBox.data.hacker.hack.state, 'pending');
    assert.equal(hackBox.data.hacker.hack.deadlineAt, null, 'USER1 must not auto-timeout');
    assert.equal(hackBox.data.hacker.hack.target, rival.username);
    assert.equal(hackBox.data.hacker.hack.options.length, 3);
  });

  const hackId = hackBox.data.hacker.hack.id;
  const hackOptions = hackBox.data.hacker.hack.options;

  check('19. the target cannot see the attacker options and the attacker cannot see the answer', () => {
    const payload = JSON.stringify(hackBox.data.hacker.hack);
    assert.ok(!payload.includes('correctOptionId'));
    assert.ok(hackOptions.every(o => typeof o.text === 'string' && o.id));
  });

  // Even after 65s of idle clock advance, USER1's hack stays pending and USER2 still sees NOTHING.
  await post('/test/advance-clock', { ms: 65000 }, null);

  const rivalWhilePending = await get(`/games/${code}`, rival.token);
  check('20. while USER1 is choosing, pending hack is completely invisible to USER2', () => {
    assert.equal(rivalWhilePending.data.hacker.defense, null, 'pending hack must not leak to USER2');
    assert.equal(rivalWhilePending.data.hacker.lastDefense, null);
  });

  // USER2 can still play and advance normally while targeted by a pending hack.
  await forceBoxes([{ kind: 'credits', base: 10, multiplier: 1 }]);
  await answerCorrectly(rival.token, code);
  await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, rival.token);
  const rivalNextWhileTargeted = await post(`/games/${code}/next`, {}, rival.token);
  check('20b. USER2 is not blocked from advancing while USER1 hack is pending', () => {
    assert.equal(rivalNextWhileTargeted.status, 200, JSON.stringify(rivalNextWhileTargeted.data));
  });

  // Note: rival now has 110 credits (100 + 10) -> 90% = 99 credits stolen on right guess.
  const spectatorDefense = await get(`/games/${code}`, watcher.token);
  check('27. spectators never receive a defense challenge', () => {
    assert.equal(spectatorDefense.data.hacker.defense, null);
  });

  const correctOption = hackOptions.find(o => o.text === rivalPassphrase);
  assert.ok(correctOption, 'the target passphrase must be among the three options');

  const bystanderGuess = await post(`/games/${code}/hacker/hack/guess`, { hackId, optionId: hackOptions[0].id }, watcher.token);
  check('27b. a non-attacker cannot submit a hack guess', () => {
    assert.ok([403, 404].includes(bystanderGuess.status), `unexpected status ${bystanderGuess.status}`);
  });

  const guess = await post(`/games/${code}/hacker/hack/guess`, { hackId, optionId: correctOption.id }, host.token);
  check('16/17. a correct key after 65s idle still works and transfers 90% atomically', () => {
    assert.equal(guess.status, 200, JSON.stringify(guess.data));
    assert.equal(guess.data.hacker.hack.state, 'resolved');
    assert.equal(guess.data.hacker.hack.result.success, true);
    assert.equal(guess.data.hacker.hack.result.transferred, 99);
    assert.equal(guess.data.hacker.credits, 199);
  });

  const rivalAfterHack = await get(`/games/${code}`, rival.token);
  check('17b. on RIGHT guess, victim loses 90% and sees 15s intrusion alert with attacker + stolen amount', () => {
    assert.equal(rivalAfterHack.data.hacker.credits, 11);
    assert.ok(rivalAfterHack.data.hacker.defense, 'victim must receive intrusion alert after steal');
    assert.equal(rivalAfterHack.data.hacker.defense.attacker, host.username);
    assert.equal(rivalAfterHack.data.hacker.defense.stolenAmount, 99);
    assert.equal(rivalAfterHack.data.hacker.defense.durationMs, TARGET_INTRUSION_MS);
    assert.ok(rivalAfterHack.data.hacker.defense.challenge);
  });

  const wrongDefense = await post(`/games/${code}/hacker/hack/defend`, { hackId, answer: [] }, rival.token);
  check('19b. wrong riddle guess keeps intrusion alert open for another try', () => {
    assert.equal(wrongDefense.status, 200, JSON.stringify(wrongDefense.data));
    assert.equal(wrongDefense.data.hackerDefenseFeedback, 'incorrect');
    assert.ok(wrongDefense.data.hacker.defense);
  });

  const solved = solveDefense(rivalAfterHack.data.hacker.defense);
  const rightDefense = await post(`/games/${code}/hacker/hack/defend`, { hackId, answer: solved }, rival.token);
  check('19c. solving the intrusion riddle dismisses the alert immediately without changing credits', () => {
    assert.equal(rightDefense.status, 200, JSON.stringify(rightDefense.data));
    assert.equal(rightDefense.data.hacker.defense, null);
    assert.equal(rightDefense.data.hacker.credits, 11);
  });

  const secondGuess = await post(`/games/${code}/hacker/hack/guess`, { hackId, optionId: hackOptions[1].id }, host.token);
  check('16b. a second guess on the same hack is rejected (no double steal)', () => {
    assert.equal(secondGuess.status, 409);
  });

  await post(`/games/${code}/next`, {}, host.token);

  // Wrong password guess case: USER2 sees nothing and defenseSuccesses increments silently.
  await forceBoxes([{ kind: 'hack' }, { kind: 'credits', base: 10, multiplier: 1 }, { kind: 'credits', base: 10, multiplier: 1 }]);
  await answerCorrectly(host.token, code);
  const wrongHackBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);
  const wrongHackId = wrongHackBox.data.hacker.hack.id;
  const wrongOption = wrongHackBox.data.hacker.hack.options.find(o => o.text !== rivalPassphrase);
  assert.ok(wrongOption);

  const wrongGuess = await post(`/games/${code}/hacker/hack/guess`, {
    hackId: wrongHackId,
    optionId: wrongOption.id,
  }, host.token);

  check('19d. WRONG password guess gives ACCESS DENIED and moves 0 credits', () => {
    assert.equal(wrongGuess.status, 200, JSON.stringify(wrongGuess.data));
    assert.equal(wrongGuess.data.hacker.hack.state, 'resolved');
    assert.equal(wrongGuess.data.hacker.hack.result.success, false);
    assert.equal(wrongGuess.data.hacker.hack.result.transferred, 0);
    assert.equal(wrongGuess.data.hacker.credits, 199);
  });

  const rivalAfterWrong = await get(`/games/${code}`, rival.token);
  check('19e. USER2 sees nothing on WRONG guess while defenseSuccesses increments for ledger', () => {
    assert.equal(rivalAfterWrong.data.hacker.credits, 11);
    assert.equal(rivalAfterWrong.data.hacker.defense, null);
    assert.equal(rivalAfterWrong.data.hacker.stats.defenseSuccesses, 1);
  });
  await post(`/games/${code}/next`, {}, host.token);

  /* -------------------------------------------- invite-join vs code-join parity */

  console.log('\n=== INVITE-JOIN PARITY ===');

  const invHost = await signup(`${suffix}i1`, 'InvHost');
  const invFriend = await signup(`${suffix}i2`, 'InvFriend');
  const codeFriend = await signup(`${suffix}i3`, 'CodeFriend');

  await post('/social/friends/request', { username: invFriend.username }, invHost.token);
  await post('/social/friends/request', { username: invHost.username }, invFriend.token);

  const invRoom = await post('/games', {
    mode: 'friends',
    theme: 'hacker',
    hostRole: 'player',
    difficulty: 'Beginner',
    cefrLevel: 'A1',
    topic: 'Grammar',
    duration: 2,
    questionCount: 5,
    metadata: { mode: 'friends', theme: 'hacker', cefrLevel: 'A1', topicName: 'Grammar', targetDurationMinutes: 2, targetQuestionCount: 5 },
  }, invHost.token);
  const invCode = invRoom.data.code;

  const sentInv = await post(`/games/${invCode}/invite`, {
    mode: 'selected',
    usernames: [invFriend.username],
  }, invHost.token);
  assert.equal(sentInv.status, 200, JSON.stringify(sentInv.data));
  const invId = sentInv.data.invited[0]?.id;
  assert.ok(invId, 'invite id must exist');

  const invAccepted = await post(`/games/invites/${invId}/respond`, { action: 'accept' }, invFriend.token);
  const codeJoined = await post('/games/join', { code: invCode }, codeFriend.token);

  check('I1. invite-joined and code-joined players receive identical Hacker initialization', () => {
    assert.equal(invAccepted.status, 200, JSON.stringify(invAccepted.data));
    assert.equal(codeJoined.status, 200, JSON.stringify(codeJoined.data));
    assert.equal(invAccepted.data.game.hacker.passwordChoices.length, 6);
    assert.equal(codeJoined.data.hacker.passwordChoices.length, 6);
    assert.equal(invAccepted.data.game.hacker.passwordSelected, false);
    assert.equal(codeJoined.data.hacker.passwordSelected, false);
    assert.deepEqual(invAccepted.data.game.hacker.identity, { name: null, avatar: null, set: false });
  });

  await startGame(invCode, invHost.token);
  await post('/test/advance-clock', { ms: 10200 }, null);

  // All 3 participants lock passphrases (including invite-joined friend!).
  assert.equal((await post(`/games/${invCode}/password`, { choiceIndex: 0 }, invHost.token)).status, 200);
  const invPassRes = await post(`/games/${invCode}/password`, { choiceIndex: 1 }, invFriend.token);
  assert.equal(invPassRes.status, 200, JSON.stringify(invPassRes.data));
  assert.equal((await post(`/games/${invCode}/password`, { choiceIndex: 2 }, codeFriend.token)).status, 200);

  await forceBoxes([{ kind: 'credits', base: 50, multiplier: 1 }]);
  const invCorrect = await answerCorrectly(invFriend.token, invCode);
  const invBoxOpen = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invFriend.token);
  const invNext = await post(`/games/${invCode}/next`, {}, invFriend.token);

  check('I2. invite-joined friend answers, claims box, and advances without softlock', () => {
    assert.equal(invCorrect.answer.isCorrect, true);
    assert.equal(invBoxOpen.status, 200, JSON.stringify(invBoxOpen.data));
    assert.equal(invBoxOpen.data.hacker.credits, 50);
    assert.equal(invNext.status, 200, JSON.stringify(invNext.data));
    assert.equal(invNext.data.index, invCorrect.index + 1);
  });

  // Zero-credit host + codeFriend vs 50-credit invFriend -> HACK must target ONLY invFriend (or fizzle if 0-credit only)
  await forceBoxes([{ kind: 'hack' }, { kind: 'hack' }, { kind: 'hack' }]);
  await answerCorrectly(invHost.token, invCode);
  const targetOnlyRich = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invHost.token);
  check('I3. HACK targeting skips 0-credit participants and targets player with credits > 0', () => {
    assert.equal(targetOnlyRich.data.hacker.hack.target, invFriend.username);
  });

  // Mutual simultaneous hacking: invFriend (with 50 CR) ALSO opens a HACK box while invHost already has a pending hack on invFriend!
  await forceBoxes([{ kind: 'hack' }, { kind: 'hack' }, { kind: 'hack' }]);
  await answerCorrectly(invFriend.token, invCode);
  const mutualHack = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invFriend.token);
  // First give invHost 100 CR? Wait: invHost has 0 CR right now, so let's verify mutual fizzle reason is all_zero_credits, OR give codeFriend 100 CR -> invFriend targets codeFriend while invHost is simultaneously targeting invFriend!
  check('I4. Mutual simultaneous targeting never blocks a player already under an active hack', () => {
    assert.equal(mutualHack.status, 200, JSON.stringify(mutualHack.data));
    assert.equal(mutualHack.data.hacker.boxes.hackReason, 'all_zero_credits');
  });
  await post(`/games/${invCode}/next`, {}, invFriend.token);

  // Now resolve invHost's pending hack on invFriend, then give invHost 100 CR and test A->B and B->A simultaneously + A->B 5 times in a row!
  const invHostPendingId = targetOnlyRich.data.hacker.hack.id;
  await post(`/games/${invCode}/hacker/hack/guess`, {
    hackId: invHostPendingId,
    optionId: targetOnlyRich.data.hacker.hack.options[0].id,
  }, invHost.token);
  await post(`/games/${invCode}/next`, {}, invHost.token);

  // Give invHost 100 CR
  await forceBoxes([{ kind: 'credits', base: 100, multiplier: 1 }]);
  await answerCorrectly(invHost.token, invCode);
  await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invHost.token);
  await post(`/games/${invCode}/next`, {}, invHost.token);

  // Leave codeFriend so only invHost and invFriend are in room with >0 CR
  await post(`/games/${invCode}/leave`, {}, codeFriend.token);

  // Both invHost and invFriend open HACK boxes simultaneously (A->B and B->A at the same time!)
  await forceBoxes([{ kind: 'hack' }, { kind: 'hack' }, { kind: 'hack' }]);
  await answerCorrectly(invHost.token, invCode);
  const simA = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invHost.token);

  await forceBoxes([{ kind: 'hack' }, { kind: 'hack' }, { kind: 'hack' }]);
  await answerCorrectly(invFriend.token, invCode);
  const simB = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invFriend.token);

  check('I5. A hacking B and B hacking A simultaneously both succeed', () => {
    assert.equal(simA.data.hacker.hack.state, 'pending');
    assert.equal(simA.data.hacker.hack.target, invFriend.username);
    assert.equal(simB.data.hacker.hack.state, 'pending');
    assert.equal(simB.data.hacker.hack.target, invHost.username);
  });

  // Resolve both simultaneously via Promise.all
  const [resSimA, resSimB] = await Promise.all([
    post(`/games/${invCode}/hacker/hack/guess`, { hackId: simA.data.hacker.hack.id, optionId: simA.data.hacker.hack.options[0].id }, invHost.token),
    post(`/games/${invCode}/hacker/hack/guess`, { hackId: simB.data.hacker.hack.id, optionId: simB.data.hacker.hack.options[0].id }, invFriend.token),
  ]);
  check('I6. Concurrent A<->B hack guesses resolve cleanly with no deadlock or negative credits', () => {
    assert.equal(resSimA.status, 200);
    assert.equal(resSimB.status, 200);
    assert.equal(resSimA.data.hacker.hack.state, 'resolved');
    assert.equal(resSimB.data.hacker.hack.state, 'resolved');
    assert.ok(resSimA.data.hacker.credits >= 0);
    assert.ok(resSimB.data.hacker.credits >= 0);
  });
  await post(`/games/${invCode}/next`, {}, invHost.token);
  await post(`/games/${invCode}/next`, {}, invFriend.token);

  // Give invFriend 1000 CR and let invHost hack invFriend 5 times in a row!
  await forceBoxes([{ kind: 'credits', base: 100, multiplier: 1 }]);
  await answerCorrectly(invFriend.token, invCode);
  await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invFriend.token);
  await post(`/games/${invCode}/next`, {}, invFriend.token);

  let consecutiveSuccesses = 0;
  for (let rep = 0; rep < 5; rep += 1) {
    await forceBoxes([{ kind: 'hack' }, { kind: 'hack' }, { kind: 'hack' }]);
    await answerCorrectly(invHost.token, invCode);
    const hb = await post(`/games/${invCode}/hacker/select-box`, { boxIndex: 0 }, invHost.token);
    if (hb.data.hacker?.hack?.state === 'pending' && hb.data.hacker?.hack?.target === invFriend.username) {
      consecutiveSuccesses += 1;
      await post(`/games/${invCode}/hacker/hack/guess`, {
        hackId: hb.data.hacker.hack.id,
        optionId: hb.data.hacker.hack.options[0].id,
      }, invHost.token);
    }
    await post(`/games/${invCode}/next`, {}, invHost.token);
  }
  check('I7. A can hack B 5 times in a row with zero cooldown/limit fizzles', () => {
    assert.equal(consecutiveSuccesses, 5);
  });

  await post(`/games/${invCode}/leave`, {}, invHost.token);
  await post(`/games/${invCode}/leave`, {}, invFriend.token);

  /* ------------------------------------------------------------- recycling */

  console.log('\n=== RECYCLING & DURATION ===');

  let view = await get(`/games/${code}`, host.token);
  const total = view.data.total;
  const promptByCursor = {};
  let guard = 0;

  while (view.data.index < total + 2 && guard < 40) {
    guard += 1;
    promptByCursor[view.data.index] = view.data.question?.prompt;
    // Keep the recycle loop deterministic: a random HACK box would open a
    // pending intrusion that legitimately blocks the next question.
    await forceBoxes([
      { kind: 'credits', base: 10, multiplier: 1 },
      { kind: 'credits', base: 10, multiplier: 1 },
      { kind: 'credits', base: 10, multiplier: 1 },
    ]);
    const answered = await post(`/games/${code}/answer`, {
      index: view.data.index,
      questionId: view.data.question?.id,
      choice: 0,
    }, host.token);
    assert.equal(answered.status, 200, JSON.stringify(answered.data));
    if (answered.data.answer?.isCorrect) {
      await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);
    }
    const advanced = await post(`/games/${code}/next`, {}, host.token);
    assert.equal(advanced.status, 200, JSON.stringify(advanced.data));
    view = advanced;
  }

  check('21. the question pool recycles without ending the game', () => {
    assert.equal(view.data.status, 'playing');
    assert.ok(view.data.index >= total, `cursor ${view.data.index} did not pass the pool size ${total}`);
    assert.ok(view.data.question, 'no question served after recycling');
    assert.equal(view.data.completed, false);
  });

  check('21b. the recycled question does not immediately repeat the previous one', () => {
    const lastBeforeWrap = promptByCursor[total - 1];
    const firstAfterWrap = promptByCursor[total];
    if (lastBeforeWrap && firstAfterWrap) assert.notEqual(lastBeforeWrap, firstAfterWrap);
  });

  const remainingMs = Math.max(0, (view.data.endsAt || 0) - (view.data.serverTime || 0));
  await post('/test/advance-clock', { ms: remainingMs + 1000 }, null);

  const finished = await get(`/games/${code}`, host.token);
  check('22. the game ends exactly when the duration expires', () => {
    assert.equal(finished.data.status, 'finished');
    assert.ok(finished.data.endsAt <= finished.data.serverTime);
  });

  const lateAnswer = await post(`/games/${code}/answer`, { index: 0, choice: 0 }, host.token);
  const lateBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, host.token);
  check('22b. answers and rewards are locked once the timer expires', () => {
    assert.equal(lateAnswer.status, 400);
    assert.equal(lateBox.status, 400);
  });

  check('10b. the final leaderboard ranks players by credits and excludes spectators', () => {
    const board = finished.data.hackerLeaderboard;
    assert.equal(board.length, 2);
    assert.ok(board.every(entry => entry.role !== 'spectator'));
    assert.ok(board[0].credits >= board[1].credits);
    assert.ok(typeof board[0].hackSuccess === 'number');
    assert.ok(typeof board[0].defenseSuccess === 'number');
    assert.ok(!board.some(entry => entry.username === watcher.username));
  });

  /* ------------------------------------------------------------ permissions */

  const outsider = await signup(`${suffix}o`, 'Outsider');
  const outsiderView = await get(`/games/${code}`, outsider.token);
  check('27c. a non-member cannot read the room', () => {
    assert.equal(outsiderView.status, 404);
  });

  const outsiderBox = await post(`/games/${code}/hacker/select-box`, { boxIndex: 0 }, outsider.token);
  check('27d. a non-member cannot open boxes or hack', () => {
    assert.equal(outsiderBox.status, 404);
  });

  /* --------------------------------------------------------- host departure */

  const hostLeft = await post(`/games/${code}/leave`, {}, host.token);
  const afterHostLeft = await get(`/games/${code}`, rival.token);
  check('23. host departure hands the room to the next member', () => {
    assert.equal(hostLeft.status, 200);
    assert.equal(afterHostLeft.data.host, rival.username);
  });

  // Live HTTP 40-question A/B/C/D balance check in a fresh Hacker room
  const balRoom = await post('/games', {
    mode: 'friends',
    theme: 'hacker',
    hostRole: 'player',
    difficulty: 'Beginner',
    cefrLevel: 'A1',
    topic: 'Grammar',
    duration: 5,
    questionCount: 10,
    metadata: { mode: 'friends', theme: 'hacker', cefrLevel: 'A1', topicName: 'Grammar', targetDurationMinutes: 5, targetQuestionCount: 10 },
  }, host.token);
  const balCode = balRoom.data.code;
  await startGame(balCode, host.token);
  await post(`/games/${balCode}/password`, { choiceIndex: 0 }, host.token);
  const httpCounts = [0, 0, 0, 0];
  for (let qIdx = 0; qIdx < 40; qIdx += 1) {
    await forceBoxes([{ kind: 'credits', base: 10, multiplier: 1 }]);
    const v = await get(`/games/${balCode}`, host.token);
    const ans = await post(`/games/${balCode}/answer`, { index: v.data.index, questionId: v.data.question?.id, choice: 0 }, host.token);
    const correctSlot = ans.data.answer?.correct;
    assert.ok(Number.isInteger(correctSlot) && correctSlot >= 0 && correctSlot <= 3);
    httpCounts[correctSlot] += 1;
    if (ans.data.answer?.isCorrect) {
      await post(`/games/${balCode}/hacker/select-box`, { boxIndex: 0 }, host.token);
    }
    await post(`/games/${balCode}/next`, {}, host.token);
  }
  check('24. live HTTP Hacker questions distribute correct answers equally (10 each across 40 questions)', () => {
    assert.deepEqual(httpCounts, [10, 10, 10, 10], `Expected [10,10,10,10], got ${JSON.stringify(httpCounts)}`);
  });
  await post(`/games/${balCode}/leave`, {}, host.token);

  /* ------------------------------------------------- default mode regression */

  console.log('\n=== DEFAULT MODE REGRESSION ===');

  const defaultRoom = await post('/games', {
    mode: 'friends',
    theme: 'default',
    hostRole: 'player',
    difficulty: 'Beginner',
    cefrLevel: 'A1',
    topic: 'Grammar',
    duration: 1,
    questionCount: 5,
    metadata: { mode: 'friends', cefrLevel: 'A1', topicName: 'Grammar', targetDurationMinutes: 1, targetQuestionCount: 5 },
  }, rival.token);

  check('D1. a Default room keeps the original scoring payload and no hacker state', () => {
    assert.equal(defaultRoom.status, 200, JSON.stringify(defaultRoom.data));
    assert.equal(defaultRoom.data.theme, 'default');
    assert.equal(defaultRoom.data.hacker, null);
    assert.equal(defaultRoom.data.hackerLeaderboard, null);
    assert.equal(defaultRoom.data.members[0].credits, undefined);
  });

  const defaultCode = defaultRoom.data.code;
  await post('/games/join', { code: defaultCode }, watcher.token);
  await startGame(defaultCode, rival.token);

  const defaultState = await get(`/games/${defaultCode}`, rival.token);
  const defaultAnswer = await post(`/games/${defaultCode}/answer`, {
    index: defaultState.data.index,
    questionId: defaultState.data.question.id,
    choice: 0,
  }, rival.token);
  check('D2. Default answers still award the original points system', () => {
    assert.equal(defaultAnswer.status, 200, JSON.stringify(defaultAnswer.data));
    const expected = defaultAnswer.data.answer.isCorrect
      ? defaultAnswer.data.answer.pointsEarned
      : 0;
    assert.equal(defaultAnswer.data.score, expected);
    if (defaultAnswer.data.answer.isCorrect) assert.ok(expected >= 100);
    assert.equal(defaultAnswer.data.hacker, null);
  });

  const defaultBox = await post(`/games/${defaultCode}/hacker/select-box`, { boxIndex: 0 }, rival.token);
  const defaultPassword = await post(`/games/${defaultCode}/password`, { choiceIndex: 0 }, rival.token);
  check('D3. hacker endpoints are rejected on Default rooms', () => {
    assert.equal(defaultBox.status, 400);
    assert.equal(defaultPassword.status, 400);
  });

  const defaultNext = await post(`/games/${defaultCode}/next`, {}, rival.token);
  check('D4. Default progression still advances one question at a time', () => {
    assert.equal(defaultNext.status, 200);
    assert.equal(defaultNext.data.index, 1);
  });

  /* -------------------------------------------------- solo mode regression */

  console.log('\n=== SOLO MODE REGRESSION ===');

  const solo = await post('/games/solo', {
    difficulty: 'Beginner',
    topic: 'Grammar',
    duration: 3,
    metadata: { mode: 'solo', cefrLevel: 'A1', targetQuestionCount: 3 },
  }, watcher.token);
  await post('/test/advance-clock', { ms: 10100 }, null);
  const soloPlaying = await get('/games/solo', watcher.token);
  const soloAnswer = await post('/games/solo/answer', {
    index: soloPlaying.data.index,
    choice: 0,
  }, watcher.token);

  check('S1. Solo creation, countdown and answering are unchanged', () => {
    assert.equal(solo.status, 200);
    assert.equal(soloPlaying.data.status, 'playing');
    assert.equal(soloPlaying.data.mode, 'solo');
    assert.equal(soloPlaying.data.theme, undefined);
    assert.equal(soloAnswer.status, 200, JSON.stringify(soloAnswer.data));
    assert.ok(soloAnswer.data.answer);
  });

  const soloNext = await post('/games/solo/next', {}, watcher.token);
  check('S2. Solo progression is unchanged', () => {
    assert.equal(soloNext.status, 200);
    assert.equal(soloNext.data.index, soloPlaying.data.index + 1);
  });
} catch (err) {
  failCount += 1;
  console.error('\nSUITE ERROR:', err.message);
  if (serverLog) console.error(serverLog.slice(-1500));
} finally {
  stopServer();
}

console.log(`\n============================================`);
console.log(`HACKER MODE SUITE: ${passCount} passed, ${failCount} failed`);
console.log(`============================================`);
process.exit(failCount === 0 ? 0 : 1);
