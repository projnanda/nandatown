'use client';
// The guided tour panel. It holds no knowledge of the town: Town.jsx hands it a world,
// quests.js decides whether the current step is satisfied, and this draws the result.
import { useEffect, useRef, useState } from 'react';
import { quests, initQuestState, nextQuestState, skipQuestStep, questProgress, shouldOfferQuests, STORAGE_KEY } from './quests.js';

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // private browsing, or storage turned off: just run the tour
  }
}

function write(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* nothing to do: the tour still works for this visit */
  }
}

export default function Quests({ world, ready }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(null);
  const latest = useRef(world);
  latest.current = world;
  // plain values for the dependency arrays: an optional chain there is a complex
  // expression the hooks lint cannot check
  const { running, selectedAgent, blocked } = world;
  const finished = Boolean(state && state.done);

  // start once the scene is live, so step one has agents to click
  useEffect(() => {
    if (!ready || state) return;
    if (!shouldOfferQuests(read())) return;
    setState(initQuestState(latest.current));
    setOpen(true);
  }, [ready, state]);

  // `world` is rebuilt on every render of Town, so depend on what is in it rather
  // than on its identity, and read the latest through the ref
  useEffect(() => {
    if (!open || !state || state.done) return;
    setState((prev) => (prev ? nextQuestState(prev, latest.current) : prev));
  }, [open, state, running.length, selectedAgent, blocked.length]);

  useEffect(() => {
    if (finished) write('done');
  }, [finished]);

  if (!open || !state) return null;

  const close = () => { setOpen(false); write('done'); };
  const step = quests[state.index];
  const { step: n, total } = questProgress(state);

  if (finished || !step) {
    return (
      <aside className="at-quests" data-done="true" aria-label="Guided tour">
        <p className="at-quests__eyebrow">Tour complete</p>
        <h2 className="at-quests__title">You have seen the whole loop</h2>
        <p className="at-quests__body">Agents work by calling the services under them. Close one and the work stops; reopen it and the work resumes. Everything else in the panel is yours to explore.</p>
        <div className="at-quests__foot">
          <button type="button" className="at-quests__go" onClick={close}>Explore on your own</button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="at-quests" aria-label="Guided tour" aria-live="polite">
      <p className="at-quests__eyebrow">Step {n} of {total} <span>{step.where}</span></p>
      <h2 className="at-quests__title">{step.title}</h2>
      <p className="at-quests__body">{step.body}</p>
      <ol className="at-quests__dots" aria-hidden="true">
        {quests.map((q, i) => <li key={q.id} data-state={i < state.index ? 'done' : i === state.index ? 'now' : 'next'} />)}
      </ol>
      <div className="at-quests__foot">
        <button type="button" className="at-quests__skip" onClick={() => setState(skipQuestStep(state))}>Skip this step</button>
        <button type="button" className="at-quests__skip" onClick={close}>Close tour</button>
      </div>
    </aside>
  );
}
