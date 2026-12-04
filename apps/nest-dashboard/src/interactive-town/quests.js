// A short guided tour of the town: four steps, each waiting for something to actually
// happen in the scene before it moves on. Nothing here renders and nothing here touches
// the scene, so the whole sequence can be tested on its own.
//
// A step reads a `world` that Town.jsx assembles from what the scene reports:
//   running        goal ids that are switched on
//   selectedAgent  the agent the visitor has clicked, or null
//   blocked        agent ids that cannot get on with their work right now
//   everBlocked    true once the visitor has stopped work at least once
//   baseline       how many goals were already running when the tour started

export const quests = [
  {
    id: 'follow',
    title: 'Follow one agent',
    body: 'Agents are already out working. Click one of the moving tags to see the step it is on and which building it is calling right now.',
    where: 'In the town',
    done: (w) => Boolean(w.selectedAgent),
  },
  {
    id: 'close',
    title: 'Take a service away',
    body: 'Open Buildings and close one your agents still need. An agent with no model cannot think, and one with no connector cannot act.',
    where: 'Buildings',
    done: (w) => w.blocked.length > 0,
  },
  {
    id: 'reopen',
    title: 'Put it back',
    body: 'Reopen the building. Work picks up from where it stopped. That dependency is the thing the town is here to show.',
    where: 'Buildings',
    done: (w) => w.everBlocked && w.blocked.length === 0,
  },
  {
    id: 'more',
    title: 'Give the town more work',
    body: 'Switch on another goal. Its crew leaves the bays and starts competing for the same services as everyone else.',
    where: 'Goals',
    done: (w) => w.running.length > w.baseline,
  },
];

export const STORAGE_KEY = 'nanda-town-quests-seen';

export function initQuestState(world) {
  return { index: 0, everBlocked: false, baseline: world.running.length, done: false };
}

// fold one observation of the world into the tour: same inputs, same output. when
// nothing changed it returns the state it was given rather than a copy, so a caller
// holding this in React state does not re-render on every frame the scene reports
export function nextQuestState(state, world) {
  const everBlocked = state.everBlocked || world.blocked.length > 0;
  const step = quests[state.index];
  if (!step) return state.done ? state : { ...state, everBlocked, done: true };
  const satisfied = step.done({ ...world, everBlocked, baseline: state.baseline });
  if (!satisfied && everBlocked === state.everBlocked) return state;
  const index = satisfied ? state.index + 1 : state.index;
  return { ...state, index, everBlocked, done: index >= quests.length };
}

export function skipQuestStep(state) {
  const index = Math.min(state.index + 1, quests.length);
  return { ...state, index, done: index >= quests.length };
}

export function questProgress(state) {
  return { step: Math.min(state.index + 1, quests.length), total: quests.length };
}

// Returning visitors who finished the tour should not be shown it again.
export function shouldOfferQuests(stored) {
  return stored !== 'done';
}
