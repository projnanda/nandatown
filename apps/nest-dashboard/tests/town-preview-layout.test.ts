import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSceneInsets } from '../src/interactive-town/layout.js';

test('the desktop camera reserves the header and side controls', () => {
  assert.deepEqual(getSceneInsets(
    { left: 0, top: 0, right: 1000, bottom: 760, width: 1000, height: 760 },
    { left: 680, top: 132, right: 984, bottom: 734 },
    { bottom: 112 },
  ), { l: 16, r: 332, t: 132, b: 72 });
});

test('mobile controls below the canvas do not push the town off screen', () => {
  assert.deepEqual(getSceneInsets(
    { left: 0, top: 180, right: 342, bottom: 540, width: 342, height: 360 },
    { left: 14, top: 554, right: 328, bottom: 1000 },
    { bottom: 180 },
  ), { l: 16, r: 16, t: 16, b: 24 });
});

test('a narrow embedded canvas retains space even when controls overlap', () => {
  const inset = getSceneInsets(
    { left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700 },
    { left: 260, top: 132, right: 484, bottom: 680 },
    { bottom: 112 },
  );
  assert.ok(500 - inset.l - inset.r >= 240);
  assert.equal(inset.t, 132);
});
