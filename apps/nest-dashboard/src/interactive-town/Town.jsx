'use client';
// Agent Town's page: the state (what is open, who runs it, whether Nasiko is in) and every control.
// The 3D town (scene.js, three.js) loads after first paint; without WebGL the page still works as
// a list.
import { useCallback, useEffect, useRef, useState } from 'react';
import { services, outposts, stacks, statuses, goals, startGoals, runtimes, nasiko, copy, accents, cityAccents } from './data.js';
import { brandColour } from './brands.js';
import { getSceneInsets } from './layout.js';
import Quests from './Quests.jsx';
import './town.css';

const all = [...services, ...outposts];
const find = (id) => all.find((s) => s.id === id);
const crewOf = Object.fromEntries(goals.flatMap((g) => g.crew.map((c) => [`agent:${g.id}:${c.id}`, { ...c, goal: g }])));
const isAgent = (id) => typeof id === 'string' && id.startsWith('agent:');
const STUCK = new Set(['blocked', 'denied', 'cred', 'loop', 'dead']);
const tok = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);

function Switch({ on, label, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="at-switch" onClick={onChange}>
      <span aria-hidden="true" />
    </button>
  );
}

export default function Town({ variant = 'city', onViewChange, onReset }) {
  const city = variant === 'city';
  // a provider's colour: by its place in the list in the town, its own brand colour in the city
  const accent = (x, i) => (city ? brandColour(x.providers[i], cityAccents) : accents[i % accents.length]);
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(() => Object.fromEntries(all.map((s) => [s.id, true])));
  const [provider, setProvider] = useState(() => Object.fromEntries(all.map((s) => [s.id, 0])));
  const [sel, setSel] = useState(null);
  const [hover, setHover] = useState(null);
  const [status, setStatus] = useState(copy.status.start);
  const [mode, setMode] = useState('loading'); // loading | live | flat
  const [tab, setTab] = useState('goals'); // goals | buildings
  const [goalOn, setGoalOn] = useState(() => Object.fromEntries(goals.map((g) => [g.id, startGoals.includes(g.id)])));
  const [live, setLive] = useState({ agents: [], goals: {}, needs: [], spend: {} }); // what every agent is doing, from the scene

  const canvas = useRef(null), stage = useRef(null), header = useRef(null), panel = useRef(null);
  const town = useRef(null), tags = useRef({}), timer = useRef(0);
  const state = useRef({ on, sel });
  state.current = { on, sel };
  const act = useRef({}); // the latest toggle handlers, for clicks that come from the scene

  const pick = useCallback((id) => {
    setSel(id);
    town.current?.select(id);
  }, []);

  /* the scene */
  useEffect(() => {
    let dead = false, api = null;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('./scene.js').then(({ createTown }) => {
      if (dead) return;
      try {
        api = createTown(canvas.current, {
          services, outposts, goals, runtimes, reduced, style: variant,
          onAgents: (v) => setLive(v),
          // a click picks a building; a click on the picked one closes or reopens it. The
          // castle's plot works the same way: the second click brings Nasiko in.
          onPick: (id) => {
            if (id && id === state.current.sel) return id === 'castle' ? act.current.toggleNasiko() : act.current.toggle(id);
            pick(id);
          },
          onHover: (id) => setHover(id),
          onLabels: (list) => list.forEach((l) => {
            const el = tags.current[l.id];
            if (!el) return;
            el.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -100%)`;
            el.dataset.show = l.show ? '1' : '0';
          }),
        });
        town.current = api;
        startGoals.forEach((id) => api.setGoal(id, true));
        setMode('live');
      } catch (err) {
        console.warn('[agent town] no WebGL, showing the list', err);
        setMode('flat');
        setTab('buildings');
      }
    }).catch(() => { if (!dead) { setMode('flat'); setTab('buildings'); } });
    return () => { dead = true; clearTimeout(timer.current); api?.dispose(); town.current = null; };
  }, [pick, variant]);

  /* keep the town clear of the panels beside it */
  useEffect(() => {
    if (mode !== 'live') return;
    const measure = () => {
      if (!canvas.current || !panel.current || !header.current) return;
      town.current?.setInsets(getSceneInsets(
        canvas.current.getBoundingClientRect(),
        panel.current.getBoundingClientRect(),
        header.current.getBoundingClientRect(),
      ));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(canvas.current);
    ro.observe(panel.current);
    ro.observe(header.current);
    return () => ro.disconnect();
  }, [mode]);

  const say = (text, then, after) => {
    clearTimeout(timer.current);
    setStatus(text);
    if (then) timer.current = setTimeout(() => setStatus(then), after);
  };

  const toggleNasiko = () => {
    const next = !on;
    setOn(next);
    town.current?.setNasiko(next);
    say(next ? copy.status.on : copy.status.off);
  };
  const toggle = (id) => {
    const s = find(id), next = !open[id];
    setOpen((o) => ({ ...o, [id]: next }));
    town.current?.setEnabled(id, next);
    say(next ? `${s.name} is open again.` : `${s.name} is closed. ${s.without}`);
  };
  const choose = (id, i) => {
    if (provider[id] === i) return;
    const s = find(id), name = s.providers[i];
    setProvider((p) => ({ ...p, [id]: i }));
    town.current?.setProvider(id, i, { rewire: on ? 0 : 3.2 });
    if (on) say(`${s.name} now runs on ${name}. No agent changed a line.`);
    else say(`${s.name} is rewiring for ${name}. Every agent that uses it waits.`, `${s.name} now runs on ${name}.`, 3200);
  };

  // set every building that has a provider from one stack (AWS, Microsoft, Google)
  const applyStack = (stack) => {
    const next = { ...provider };
    let changed = 0;
    all.forEach((x) => {
      const i = x.providers.findIndex((p) => stack.match.test(p));
      if (i < 0 || i === provider[x.id] || !open[x.id]) return;
      next[x.id] = i;
      changed++;
      town.current?.setProvider(x.id, i, { rewire: on ? 0 : 3.2, quiet: true });
    });
    if (!changed) return say(`The town already runs on ${stack.label} wherever it can.`);
    setProvider(next);
    if (on) say(`${changed} buildings now run on ${stack.label}. No agent changed a line.`);
    else say(`${changed} buildings are rewiring for ${stack.label} at once. Every agent waits.`, `${changed} buildings now run on ${stack.label}.`, 3200);
  };

  const toggleGoal = (g) => {
    const next = !goalOn[g.id];
    setGoalOn((v) => ({ ...v, [g.id]: next }));
    town.current?.setGoal(g.id, next);
    const n = g.crew.length;
    say(next ? `${n === 1 ? 'One agent starts' : `${n} agents start`} work: ${g.name.toLowerCase()}.` : `Called off: ${g.name.toLowerCase()}.`);
  };
  const rerun = (g) => { town.current?.setGoal(g.id, true, true); say(`Again: ${g.name.toLowerCase()}.`); };

  // who or what a step is for: a service, or ('@role') another agent of the same goal
  const stepFor = (a, i) => {
    const c = crewOf[a.id], [at, does] = c.steps[i];
    if (at.startsWith('@')) { const peer = crewOf[`agent:${c.goal.id}:${at.slice(1)}`]; return { does, peer, name: `the ${peer.role.toLowerCase()}` }; }
    return { does, at, svc: find(at), name: find(at).name };
  };
  // one line on what an agent is doing right now
  const doing = (a) => {
    if (a.state === 'idle') return 'Parked. Its goal is not running.';
    if (a.state === 'rest') return 'Done. Parked in its bay.';
    const st = stepFor(a, a.step);
    if (a.state === 'call') return st.peer ? `Messaging ${st.name}` : `Calling ${st.name}`;
    if (a.state === 'back') return st.peer ? `Heard back from ${st.name}` : `Got its answer from ${st.name}`;
    if (a.state === 'denied') return `Turned away by ${st.name}: no access`;
    if (a.state === 'fetch') return `No access. Asking ${find(a.detour).name} for credentials`;
    if (a.state === 'cred') return open[a.detour] ? `Getting credentials from ${find(a.detour).name}` : `Blocked: ${find(a.detour).name} is closed`;
    if (a.state === 'loop') return `Stuck retrying ${st.name}`;
    if (a.state === 'dead') return `Crashed calling ${st.name}. Not resuming.`;
    if (a.state === 'blocked') return `Blocked: ${st.name} is ${open[st.at] ? 'rewiring' : 'closed'}`;
    return st.does;
  };
  // park an agent in another runtime's lot
  const move = (a, r) => {
    if (a.runtime === r.id) return;
    const ok = town.current?.setRuntime(a.id, r.id);
    say(ok ? `${crewOf[a.id].role} now runs in ${r.name}.` : `${r.name} has no free bay.`);
  };
  const colourOf = (a) => (statuses[a.status] || statuses.idle).color;
  const users = (id) => live.agents.filter((a) => a.state !== 'idle' && a.state !== 'rest' && crewOf[a.id].steps.slice(a.done).some(([at]) => at === id));
  const needed = new Set(live.needs);

  // what the guided tour reads: goals running, who is selected, who cannot get on with it
  const stuck = live.agents.filter((a) => STUCK.has(a.state)).map((a) => a.id);
  const world = { running: goals.filter((g) => goalOn[g.id]).map((g) => g.id),
                  selectedAgent: isAgent(sel) ? sel : null, blocked: stuck };

  act.current = { toggle, toggleNasiko };

  const s = sel && sel !== 'castle' && !isAgent(sel) ? find(sel) : null;
  const ag = isAgent(sel) ? live.agents.find((a) => a.id === sel) : null;
  const row = (x) => (
    <li key={x.id} className="at-row" data-open={open[x.id]} data-use={needed.has(x.id)} data-sel={sel === x.id} data-hover={hover === x.id}>
      <button type="button" className="at-row__pick" onClick={() => pick(x.id)} onPointerEnter={() => town.current?.hover(x.id)} onPointerLeave={() => town.current?.hover(null)} onFocus={() => town.current?.hover(x.id)} onBlur={() => town.current?.hover(null)}>
        <i style={{ background: accent(x, provider[x.id]) }} aria-hidden="true" />
        <span className="at-row__name">{x.name}</span>
        <span className="at-row__by">{!open[x.id] ? 'Closed' : `${x.providers[provider[x.id]]}${needed.has(x.id) ? '' : ' · standby'}`}</span>
      </button>
      <Switch on={open[x.id]} label={`${x.name} open`} onChange={() => toggle(x.id)} />
    </li>
  );

  return (
    <div className="at" data-variant={variant} data-nasiko={on} data-mode={mode} data-focus={Boolean(sel)}>
      <div className="at-stage" ref={stage}>
        <div className="at-view">
          <canvas ref={canvas} aria-label={city ? 'A city of office buildings with rooftop billboards. Agents move between them.' : 'A Japanese castle town at dusk. Agents move between its buildings.'} role="img" />
          <div className="at-tags" aria-hidden="true">
            <div className="at-tag at-tag--castle" ref={(el) => { tags.current.castle = el; }} data-sel={sel === 'castle'} data-hover={hover === 'castle'}>
              <b>{on ? nasiko.name : nasiko.vacant}</b>
            </div>
            <div className="at-tag at-tag--part" ref={(el) => { tags.current['gate-llm'] = el; }}><b>Agent Gateway</b></div>
            <div className="at-tag at-tag--part" ref={(el) => { tags.current['gate-mcp'] = el; }}><b>MCP Gateway</b></div>
            <div className="at-tag at-tag--part" ref={(el) => { tags.current.watch = el; }}><b>Governance</b></div>
            {runtimes.map((r) => (
              <div key={r.id} className="at-tag at-tag--lot" data-own={r.id === 'nasiko'} ref={(el) => { tags.current[`lot:${r.id}`] = el; }}><b>{r.tag}</b></div>
            ))}
            <div className="at-tag at-tag--district" ref={(el) => { tags.current['d-build'] = el; }}><b>Build and test</b></div>
            <div className="at-tag at-tag--district" ref={(el) => { tags.current['d-think'] = el; }}><b>Think and remember</b></div>
            <div className="at-tag at-tag--district" ref={(el) => { tags.current['d-trust'] = el; }}><b>Trust and control</b></div>
            <div className="at-tag at-tag--district" ref={(el) => { tags.current['d-act'] = el; }}><b>Act</b></div>
            <div className="at-tag at-tag--district" ref={(el) => { tags.current['d-systems'] = el; }}><b>Your existing systems</b></div>
            {live.agents.map((a) => (
              <button type="button" tabIndex={-1} key={a.id} className="at-atag" ref={(el) => { tags.current[a.id] = el; }} data-sel={sel === a.id} data-alert={['blocked', 'denied', 'fetch', 'cred', 'loop', 'dead'].includes(a.state)} data-idle={a.state === 'idle' || a.state === 'rest'} style={{ '--c': colourOf(a) }} onClick={() => pick(a.id)}>
                <i />{crewOf[a.id].role.replace(' agent', '')}
                <span>{doing(a)}</span>
              </button>
            ))}
          </div>
          <div className="at-veil" aria-hidden="true" />
        </div>

        <header className="at-top" ref={header}>
          <div className="at-brand">
            <img src="/brand/nanda-logo-color.png" alt="" width="36" height="36" />
            <div><h1>Nanda Town</h1><p className="at-generation">Upcoming next generation</p></div>
          </div>
          <div className="at-credit">
            <p>Demo contributed by Nasiko</p>
            <span>Nasiko is optional. Choose your agent runtime and control plane.</span>
          </div>
          <nav aria-label="Preview controls">
            <button type="button" aria-pressed={city} onClick={() => onViewChange('city')}>City view</button>
            <button type="button" aria-pressed={!city} onClick={() => onViewChange('town')}>Town view</button>
            <button type="button" onClick={onReset}>Reset</button>
            <span className="at-mockup">Conceptual visual mockup. Not a working version.</span>
          </nav>
        </header>

        {mode === 'flat' && <p className="at-small">3D is unavailable in this browser. Use Buildings below to explore services and change providers.</p>}

        <fieldset className="at-panel" disabled={mode === 'loading'} aria-busy={mode === 'loading'} ref={panel} aria-label="Goals and buildings">
          <button type="button" className="at-nasiko" aria-pressed={on} onClick={toggleNasiko}>
            <span className="at-nasiko__seal" aria-hidden="true" />
            {on ? copy.off : copy.on}
          </button>
          {!sel && (
            <div className="at-card at-card--list" key="list">
              <div className="at-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'goals'} onClick={() => setTab('goals')}>Goals and agents</button>
                <button type="button" role="tab" aria-selected={tab === 'buildings'} onClick={() => setTab('buildings')}>Buildings</button>
              </div>
              {tab === 'goals' ? (
                <>
                  <p className="at-card__hint">{copy.goalsHint}</p>
                  {(() => { // tokens used across the running goals, and what Nasiko saved of them
                    const all = Object.values(live.spend || {}), used = all.reduce((n, v) => n + v.used, 0), base = all.reduce((n, v) => n + v.base, 0), saved = base - used;
                    return (
                      <dl className="at-tokens" data-saved={saved > 500}>
                        <div><dt>Simulated tokens</dt><dd>{tok(used)}</dd></div>
                        <div><dt>Illustrative savings</dt><dd>{saved > 500 ? `${tok(saved)} · ${Math.round((saved / base) * 100)}%` : '0'}</dd></div>
                        {!on && <p>{copy.saving}</p>}
                      </dl>
                    );
                  })()}
                  <ul className="at-rail at-goals" data-lenis-prevent="">
                    {goals.map((g) => {
                      const st = goalOn[g.id] ? (live.goals[g.id] === 'done' ? 'done' : 'running') : 'off';
                      const mine = goalOn[g.id] ? live.agents.filter((a) => a.goal === g.id) : [];
                      const down = mine.filter((a) => a.state === 'dead').length;
                      return (
                        <li key={g.id} className="at-goal" data-state={st} data-stalled={st === 'running' && down > 0}>
                          <div className="at-goal__head">
                            <div>
                              <b>{g.name}</b>
                              {st !== 'off' && live.spend?.[g.id]?.base > 0 && (
                                <small className="at-goal__tok">{tok(live.spend[g.id].used)} tokens{live.spend[g.id].base - live.spend[g.id].used > 500 ? ` · ${Math.round((1 - live.spend[g.id].used / live.spend[g.id].base) * 100)}% saved` : ''}</small>
                              )}
                              <span>{st === 'off' ? g.line : st === 'done' ? 'Done. The crew is parked.' : down ? `Stalled · ${down === 1 ? '1 agent' : `${down} agents`} crashed` : `Running · ${g.crew.length === 1 ? '1 agent' : `${g.crew.length} agents`}`}</span>
                            </div>
                            {st === 'done' && <button type="button" className="at-again" onClick={() => rerun(g)}>Run again</button>}
                            <Switch on={goalOn[g.id]} label={g.name} onChange={() => toggleGoal(g)} />
                          </div>
                          {mine.length > 0 && (
                            <ul className="at-crew">
                              {mine.map((a) => (
                                <li key={a.id}>
                                  <button type="button" onClick={() => pick(a.id)} style={{ '--c': colourOf(a) }}>
                                    <i aria-hidden="true" />
                                    <b>{crewOf[a.id].role}</b>
                                    <em>{Math.min(a.done + (a.state === 'work' || a.state === 'wait' ? 1 : 0), a.total)}/{a.total}</em>
                                    <span>{doing(a)}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <>
                  <p className="at-card__hint">{copy.hint}{mode === 'live' ? ' Drag the town to turn it.' : ''}</p>
                  <div className="at-stacks" role="group" aria-label="Set the town up like your stack">
                    <span>Make it yours</span>
                    {stacks.map((k) => (<button type="button" key={k.id} className="at-chip" onClick={() => applyStack(k)}>{k.label}</button>))}
                  </div>
                  <div className="at-rail" data-lenis-prevent="">
                    <h2>Agent services</h2>
                    <ul>{services.map(row)}</ul>
                    <h2>Your existing systems</h2>
                    <ul>{outposts.map(row)}</ul>
                  </div>
                </>
              )}
            </div>
          )}
          {ag && (() => {
            const c = crewOf[ag.id], st = statuses[ag.status] || statuses.idle;
            return (
              <div className="at-card" key={ag.id}>
                <button type="button" className="at-back" onClick={() => { setTab('goals'); pick(null); }}>All goals</button>
                <p className="at-eyebrow">{c.goal.name}</p>
                <h2>{c.role}</h2>
                <p className="at-state" style={{ '--c': st.color }}><i aria-hidden="true" />{st.label}</p>
                <p className="at-card__does">{doing(ag)}</p>
                <p className="at-label" id="at-runs-in">Runs in</p>
                <div className="at-chips" role="group" aria-labelledby="at-runs-in">
                  {runtimes.map((r) => (
                    <button type="button" key={r.id} className="at-chip" aria-pressed={ag.runtime === r.id} style={{ '--c': r.id === 'nasiko' ? '#e0b24a' : '#b9a98a' }} onClick={() => move(ag, r)}>
                      <i aria-hidden="true" />{r.name}
                    </button>
                  ))}
                </div>
                <ol className="at-steps">
                  {c.steps.map(([at], i) => {
                    const sp = stepFor(ag, i), now = i === ag.done && ag.state !== 'rest' && ag.state !== 'idle';
                    return (
                      <li key={`${at}${i}`} data-state={ag.state !== 'idle' && i < ag.done ? 'done' : now ? 'now' : 'next'} style={now ? { '--c': st.color } : undefined}>
                        <b>{sp.does}</b>
                        <span>{sp.peer ? `Agent to agent · ${sp.peer.role}` : `${sp.svc.name} · ${open[at] ? sp.svc.providers[provider[at]] : 'closed'}`}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })()}
          {s && (
            <div className="at-card" key={s.id}>
              <button type="button" className="at-back" onClick={() => { setTab('buildings'); pick(null); }}>All buildings</button>
              <p className="at-eyebrow">{s.buys}</p>
              <h2>{s.name}</h2>
              <p className="at-card__does">{s.does}</p>
              {!open[s.id] && <p className="at-card__warn">{s.without}</p>}
              <p className="at-usage" data-use={users(s.id).length > 0}>
                {users(s.id).length ? `In use by ${users(s.id).map((a) => crewOf[a.id].role.toLowerCase()).join(', ')}.` : 'On standby. No running goal needs it.'}
              </p>
              <p className="at-label" id="at-run-by">Run by</p>
              <div className="at-chips" role="group" aria-labelledby="at-run-by">
                {s.providers.map((p, i) => (
                  <button type="button" key={p} className="at-chip" aria-pressed={provider[s.id] === i} disabled={!open[s.id]} style={{ '--c': accent(s, i) }} onClick={() => choose(s.id, i)}>
                    <i aria-hidden="true" />{p}
                  </button>
                ))}
              </div>
              <div className="at-card__foot">
                <span className="at-stagechip">{s.stage || 'Integrate'}</span>
                <label className="at-openlabel">{open[s.id] ? 'Open' : 'Closed'}<Switch on={open[s.id]} label={`${s.name} open`} onChange={() => toggle(s.id)} /></label>
              </div>
              {mode === 'live' && <p className="at-card__tip">Click the building again to {open[s.id] ? 'close' : 'reopen'} it.</p>}
            </div>
          )}
          {sel === 'castle' && (
            <div className="at-card" key="castle">
              <button type="button" className="at-back" onClick={() => pick(null)}>All buildings</button>
              <p className="at-eyebrow">{on ? 'The governing body' : 'The middle of town'}</p>
              <h2>{on ? nasiko.name : nasiko.vacant}</h2>
              {on ? (
                <ul className="at-parts">
                  {nasiko.parts.map((p) => (
                    <li key={p.name}>
                      <b>{p.name}</b>
                      <span>{p.line}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="at-card__does">Every town has these buildings. What this one lacks is someone to run it: no roads kept, no gates, no record of who went where.</p>
                  <div className="at-card__foot"><button type="button" className="at-btn at-btn--gold at-btn--sm" onClick={toggleNasiko}>{copy.on}</button></div>
                  {mode === 'live' && <p className="at-card__tip">Or click the empty plot again.</p>}
                </>
              )}
            </div>
          )}
          <ul className="at-legend" aria-label="What an agent’s colour means">
            {Object.values(statuses).map((l) => (<li key={l.short}><i style={{ background: l.color, boxShadow: `0 0 8px ${l.color}` }} aria-hidden="true" />{l.short}</li>))}
          </ul>
        </fieldset>

        <Quests world={world} ready={mode === 'live'} />

        <p className="at-sr" role="status" aria-live="polite">{status}</p>
        <p className="at-note">{copy.note}</p>
      </div>

    </div>
  );
}
