import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  quests, initQuestState, nextQuestState, skipQuestStep, questProgress, shouldOfferQuests,
} from '../src/interactive-town/quests.js';

const idle = { running: ['support'], selectedAgent: null, blocked: [] };

test('the tour starts on the first step and counts from one', () => {
  const state = initQuestState(idle);
  assert.equal(state.index, 0);
  assert.equal(state.done, false);
  assert.deepEqual(questProgress(state), { step: 1, total: quests.length });
});

test('a step holds until the town actually changes', () => {
  let state = initQuestState(idle);
  state = nextQuestState(state, idle);
  assert.equal(state.index, 0, 'nothing happened, so the tour waits');
  state = nextQuestState(state, { ...idle, selectedAgent: 'agent:support:triage' });
  assert.equal(quests[state.index].id, 'close');
});

test('closing a service advances, and reopening it only counts after work stopped', () => {
  let state = { index: 1, everBlocked: false, baseline: 1, done: false };
  // Reopening without ever having blocked anything is not the step.
  state = nextQuestState(state, idle);
  assert.equal(state.index, 1);
  state = nextQuestState(state, { ...idle, blocked: ['agent:support:resolver'] });
  assert.equal(quests[state.index].id, 'reopen');
  assert.equal(state.everBlocked, true);
  state = nextQuestState(state, idle);
  assert.equal(quests[state.index].id, 'more');
});

test('the last step needs a goal beyond the ones already running at the start', () => {
  const state = { index: 3, everBlocked: true, baseline: 1, done: false };
  const same = nextQuestState(state, idle);
  assert.equal(same.index, 3, 'the goal that was already on does not count');
  const added = nextQuestState(state, { ...idle, running: ['support', 'invoice'] });
  assert.equal(added.done, true);
  assert.deepEqual(questProgress(added), { step: quests.length, total: quests.length });
});

test('a visitor can skip a step they do not want, and skipping the last one ends the tour', () => {
  let state = initQuestState(idle);
  state = skipQuestStep(state);
  assert.equal(state.index, 1);
  for (let i = state.index; i < quests.length; i += 1) state = skipQuestStep(state);
  assert.equal(state.done, true);
  assert.equal(state.index, quests.length, 'skipping never runs past the end');
});

test('a finished tour is not offered again, and an unreadable store still offers it', () => {
  assert.equal(shouldOfferQuests('done'), false);
  assert.equal(shouldOfferQuests(null), true);
});

test('every step explains itself and says where to look', () => {
  for (const q of quests) {
    assert.ok(q.title.length > 0 && q.body.length > 0, q.id);
    assert.ok(q.where.length > 0, `${q.id} says where to act`);
    assert.equal(typeof q.done, 'function');
  }
});
