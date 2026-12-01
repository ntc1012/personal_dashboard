import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepCounter, measurePose, posePhase } from '../src/lib/pose-reps';
import { importPoseRule, poseExercises, thresholdsFromSamples } from '../src/lib/pose-exercise';

test('rep requires top, stable bottom and return to top; holding a pose cannot add reps', () => {
  const count = createRepCounter();
  const frames = [
    [0, 'bottom'],
    [150, 'bottom'],
    [300, 'top'],
    [450, 'top'],
    [600, 'bottom'],
    [630, 'middle'],
    [800, 'top'],
    [950, 'top'],
    [1100, 'bottom'],
    [1250, 'bottom'],
    [1400, 'top'],
    [1550, 'top'],
    [1700, 'top'],
  ] as const;
  assert.deepEqual(
    frames.filter(([time, phase]) => count(phase, time)),
    [[1550, 'top']],
  );
});

test('visibility loss between bottom and top cancels the unfinished rep', () => {
  const count = createRepCounter();
  const frames = [
    [0, 'top'],
    [150, 'top'],
    [300, 'bottom'],
    [450, 'bottom'],
    [600, 'missing'],
    [1050, 'top'],
    [1200, 'top'],
  ] as const;
  assert.ok(frames.every(([time, phase]) => !count(phase, time)));
});

test('landmarks outside the camera frame are excluded', () => {
  const point = (x: number, y: number) => ({ x, y, z: 0, visibility: 0.99 });
  const world = Array(33).fill(point(0, 0));
  world[11] = point(0, -2);
  world[23] = point(0, -1);
  world[25] = point(0, 0);
  world[27] = point(0, 1);
  const image = Array.from({ length: 33 }, () => ({ ...point(0.5, 0.5), visibility: 0 }));
  for (const i of [11, 23, 25, 27]) image[i] = point(0.5, 0.5);
  const rule = poseExercises.squat;
  assert.equal(posePhase(rule, measurePose(rule, world, image)), 'top');
  image[27].y = 1.02;
  assert.equal(posePhase(rule, measurePose(rule, world, image)), 'missing');
});

test('sample-based elbow rules count reps in either angle direction', () => {
  const sample = {
    version: 1,
    exercise: {
      label: 'Bài mẫu',
      group: '',
      joint: 'elbow',
      posture: 'any',
      source: 'Dataset mẫu',
      license: 'CC0',
    },
    samples: { start: [51, 50, 49], end: [160, 158, 162] },
  };
  const rule = importPoseRule(sample);
  assert.equal(posePhase(rule, 51), 'top');
  assert.equal(posePhase(rule, 159), 'bottom');
  assert.equal(posePhase(rule, 105), 'middle');
  const reversed = importPoseRule({
    ...sample,
    samples: { start: sample.samples.end, end: sample.samples.start },
  });
  assert.equal(posePhase(reversed, 51), 'bottom');
  assert.equal(posePhase(reversed, 159), 'top');
  assert.equal(thresholdsFromSamples(111, 100), null);
  assert.throws(() => importPoseRule({ ...sample, exercise: { ...sample.exercise, license: '' } }));
});
