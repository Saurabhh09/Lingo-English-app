import assert from 'node:assert/strict';
import {
  CEFR_LEVELS,
  calculateLevelProgress,
  getLevelCapstone,
  getLevelForPathItem,
  getLevelLessons,
  getLessonStatus,
  getNextIncompletePathItem,
  isLevelMastered
} from '../src/curriculumData.js';
import { lessons as contentLessons } from '../content.js';

console.log('--- RUNNING CEFR LEVEL UNLOCK REGRESSION SUITE ---');

const preA1 = CEFR_LEVELS.find(l => l.id === 'pre-a1');
const a1 = CEFR_LEVELS.find(l => l.id === 'a1');
assert.ok(preA1 && a1, 'Pre-A1 and A1 levels must exist');

const preA1LessonIds = getLevelLessons(preA1).map(l => l.realLessonId || l.id);
assert.equal(preA1LessonIds.length, 18, 'Pre-A1 must contain 18 real lessons');

const capstone = getLevelCapstone(preA1);
assert.ok(capstone?.isCheckpoint, 'Pre-A1 must expose a final assessment checkpoint');
assert.equal(capstone.id, 'checkpoint-pre-a1-capstone', 'Pre-A1 final assessment must be the Starter Certificate capstone');

const a1First = a1.sections[0].units[0].lessons[0];
assert.equal(a1First.realLessonId, 'a1-u1-l1', 'A1 must start at a1-u1-l1');

// 1. Reported bug state: all Pre-A1 lessons (and every earlier milestone) done,
//    only the final assessment still pending.
const preA1CheckpointIds = preA1.sections
  .flatMap(section => section.units)
  .flatMap(unit => unit.lessons)
  .filter(item => item.isCheckpoint)
  .map(item => item.id);
assert.ok(preA1CheckpointIds.includes(capstone.id), 'Capstone must be part of the Pre-A1 checkpoint list');
const withoutCapstone = preA1CheckpointIds.filter(id => id !== capstone.id);
assert.equal(calculateLevelProgress(preA1, preA1LessonIds).status, 'completed', 'Lesson tally still reports 100% of lessons');
assert.equal(isLevelMastered(preA1, preA1LessonIds, withoutCapstone), false, 'Level must not be Mastered until the final assessment is passed');
assert.equal(
  getLessonStatus(a1First, preA1LessonIds, a1First.realLessonId, withoutCapstone),
  'locked',
  'A1 first lesson must stay locked without the capstone'
);

const pendingItem = getNextIncompletePathItem(preA1LessonIds, withoutCapstone);
assert.equal(pendingItem?.id, capstone.id, 'Recommendation must point at the pending capstone, not the locked A1 lesson');
assert.equal(getLevelForPathItem(capstone.id)?.id, 'pre-a1', 'Capstone must resolve to its own level so the Learn page expands Pre-A1');
assert.equal(getLevelForPathItem(a1First.realLessonId)?.id, 'a1', 'A1 lesson must resolve to A1');

// 2. After passing the capstone the next level unlocks.
const withCapstone = [...withoutCapstone, capstone.id];
assert.equal(isLevelMastered(preA1, preA1LessonIds, withCapstone), true, 'Level becomes Mastered once the final assessment is passed');
assert.equal(
  getLessonStatus(a1First, preA1LessonIds, a1First.realLessonId, withCapstone),
  'current',
  'A1 first lesson becomes the current lesson after the capstone'
);

const nextAfterCapstone = getNextIncompletePathItem(preA1LessonIds, withCapstone);
assert.equal(
  nextAfterCapstone?.realLessonId || nextAfterCapstone?.id,
  'a1-u1-l1',
  'Recommendation advances into A1 after the capstone'
);

// 3. The recommended step is never a locked lesson while walking the whole path.
const allRealIds = CEFR_LEVELS.flatMap(level => getLevelLessons(level).map(l => l.realLessonId || l.id));
for (let i = 0; i < allRealIds.length; i += 1) {
  const completed = allRealIds.slice(0, i);
  const item = getNextIncompletePathItem(completed, []);
  if (!item || item.isCheckpoint) continue;
  const target = contentLessons.find(l => l.id === (item.realLessonId || item.id));
  assert.ok(target, `Recommended item ${item.id} must exist in the canonical lesson inventory`);
  assert.notEqual(
    getLessonStatus(target, completed, target.id, []),
    'locked',
    `Recommendation at step ${i} must not point at a locked lesson (${target.id})`
  );
}

// 4. Inventory is untouched.
assert.equal(contentLessons.length, 138, 'Canonical lesson inventory must stay at 138');

console.log('PASS: capstone gating, level mastery and next-step recommendation are aligned');
