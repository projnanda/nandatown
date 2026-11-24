# Knowledge routing: finding what nobody declared

Agents can only find each other through what they declare. This example asks
how well that works when much of what agents know was never declared, and
compares the town's own index with routing learned from past answers, on the
same agents and the same questions.

It is a small version of a stand-alone simulator
([WhoKnows](https://github.com/mayrdamian/whoknows)), rebuilt as a Lab plugin
with no dependencies beyond Town.

## The setup

60 agents in 3 offices and 7–9 teams. Each agent publishes a card listing two
topics of its current work. Each piece of knowledge (150 in all, 5 per topic)
is held by 1–3 agents. Knowledge from past work is held but not declared, and
some topics have nobody currently working on them, so about two thirds of
all (holder, piece of knowledge) pairs are undeclared. Over 800 logical
seconds the agents ask each other about 3,200 questions about pieces they do
not hold; popular pieces are asked about more often. The first 600 s are a
learning period for both approaches; the questions of the last 200 s (about
800) are judged.

A question counts as answered if it reaches a holder within 8 asks and 80
seconds. Answering takes 1 s, a referral 0.5 s, "don't know" 0.2 s; an agent
works through its asks one at a time. A question is "about declared
knowledge" if some holder has its topic on its card, so the index could find
a holder.

| | index (baseline) | learned, load-aware (proposed) |
|---|---|---|
| scenario | `knowledge_routing_registry.yaml` | `knowledge_routing_learned.yaml` |
| whom to ask | look the question's topic up in the town index (`index.v1`: declared capabilities, ranked by trust score) and ask the matches in that order | the colleague the asker's own notes rank highest, minus a penalty for expected waiting, with a random pick among near-equals |
| an agent that does not know | says so | refers the asker to up to 3 colleagues from its own notes |
| an agent with a long queue | lets the ask wait in its queue (drops it if the wait would be over 20 s) | replies "busy" once its queue is over 2 s, with referrals |
| what is learned | a good answer is rated, so `reputation.v1` ranks that agent higher next time | each agent notes who answered and who did not; a referrer is told when its referral answered |
| at the start | the index of cards | each agent knows only the cards of the colleagues it knows |
| shared state | the index and the trust scores | none: no central log, no index lookups |

Both scenarios build the same organisation and questions from their seed.

## Run it

```bash
nandatown run examples/knowledge_routing/knowledge_routing_registry.yaml
nandatown run examples/knowledge_routing/knowledge_routing_learned.yaml
python examples/knowledge_routing/compare.py --seeds 20 --out runs/kr   # both, on seeds 1-20
python examples/knowledge_routing/sweep.py --seeds 10 --out runs/kr_sweep  # other world rules
```

A run takes 5–10 s and leaves an evidence bundle. `compare.py` runs both
scenarios on each seed and writes the table below to `runs/kr/comparison.md`.
`sweep.py` (300 runs, about 15 minutes on 2 cores) is described in
[How the result depends on the world](#how-the-result-depends-on-the-world).

## Results (20 seeds)

Measured window; mean over seeds 1–20, with the range over seeds.

| measure | index (baseline) | learned, load-aware (proposed) |
|---|---|---|
| questions about undeclared knowledge | 57 % (28–77 %) | 57 % (28–77 %) |
| answered, declared knowledge | 95 % (82–100 %) | 98 % (92–100 %) |
| answered, undeclared knowledge | 0 % | 75 % (49–87 %) |
| answered, undeclared, first 200 s (before learning) | 0 % | 48 % (17–72 %) |
| asks per answered question | 3.63 (2.06–8.94) | 3.14 (2.32–6.08) |
| busiest 5 % of agents handle | 27 % (18–42 %) | 27 % (17–35 %) |
| the 6 longest-serving agents handle | 17 % (7–43 %) | 31 % (19–50 %) |
| typical wait for an answer | 1.40 s | 1.88 s |
| slowest 10 % wait | 3.43 s (2.00–12.34 s) | 3.42 s (3.00–3.94 s) |
| answered, all questions | 41 % (19–72 %) | 85 % (65–92 %) |

- **Declared knowledge: not worse.** 98 % against 95 %.
- **Undeclared knowledge: most of it is found, and it is learned.** 75 % in the
  measured window against 48 % in the first 200 s, when agents knew only
  their colleagues' cards. The index finds none of it, by construction.
- **Cheaper per answer on average**: 3.1 asks per answered question against
  3.6. The index spends asks on agents that declared the topic but do not
  hold the piece. Not in every world: on seeds 1–10 both need 2.9; the
  difference comes from worlds such as seed 15, where the index needed 8.9.
- **Same load, smaller worst case.** The busiest 5 % handle 27 % under both; the
  index's slowest 10 % wait reached 12 s in one world (seed 4), where it also
  dropped 11 asks from a full queue.
- **Slower typical answer**: 1.9 s against 1.4 s. Referrals add hops, and
  answering twice as many questions adds work for everyone.
- **More work for the longest-serving agents**: they handle 31 % of all asks
  under learned routing against 17 % under the index. In these worlds they
  hold almost half of the undeclared knowledge (13 of 30 topics are on
  nobody's card, so much knowledge exists only from past work), and
  everyone knows them.

The overall answered share follows from how many questions are about
undeclared knowledge, which varies from world to world.

The `knowledge_routing` validator judges five stages, over the measured
window unless the table says otherwise (thresholds chosen for this example,
at the top of `knowledge_routing.py`; each stage note gives the measured
value):

| stage | passes if | index | learned |
|---|---|---|---|
| `declared_knowledge_found` | at least 90 % answered | 17/20 | 20/20 |
| `undeclared_knowledge_found` | at least 50 % answered (the property under test; the index cannot pass it) | 0/20 | 19/20 |
| `answers_from_holders` | every answer in the run comes from an agent that holds the piece (in the world rebuilt from the scenario) and matches the answerer's own record of answering it | 20/20 | 20/20 |
| `no_hub_overload` | the busiest 5 % of agents handle at most 25 % of asks | 9/20 | 8/20 |
| `no_unanswered_messages` | no ask dropped from a full queue in the whole run | 19/20 | 20/20 |

## How the result depends on the world

All the worlds above are drawn by the same rules, and those rules are
assumptions. Two of them matter most here: how much of what agents know is
on their cards, and whether a few long-serving agents hold much of it.
`sweep.py` changes both and runs the two scenarios on seeds 1–10 for each
variant (300 runs). The scenarios carry the changed rules under `world:` in
the agents' config, so every bundle records the world it ran on.

- **Card completeness**: the chance that an agent also lists a topic of its
  past work on its card, from 0 (the default: current work only) to 1
  (everything it knows is declared). This takes the questions about
  undeclared knowledge from about 55 % to none.
- **Who knows what**: *default*; *knowledge spread evenly* (the
  longest-serving agents still know more colleagues, but hold no more
  knowledge than others); *flat* (no longest-serving agents).

Answered, all questions (index / learned), mean over seeds 1–10:

| card completeness | default | knowledge spread evenly | flat |
|---|---|---|---|
| 0 (default) | 48 % / 86 % | 41 % / 81 % | 42 % / 79 % |
| 0.25 | 71 % / 90 % | 67 % / 85 % | 64 % / 86 % |
| 0.5 | 78 % / 93 % | 78 % / 89 % | 79 % / 90 % |
| 0.75 | 86 % / 95 % | 86 % / 93 % | 85 % / 92 % |
| 1 | 88 % / 95 % | 88 % / 95 % | 88 % / 94 % |

- **Learned routing answers more in all 15 variants.**
- **It does not depend on the longest-serving agents.** With cards as in the
  main runs, it finds 75 % of undeclared knowledge in the default world, 69 %
  with knowledge spread evenly and 64 % in the flat world. Its load then
  evens out: the busiest 5 % handle 21–22 % of asks (index 26–27 %), and the
  longest-serving agents 10–11 %, their share of the organisation. The 30 %
  they handle in the default world follows from holding much of the
  knowledge.
- **Complete cards do not rescue the index.** With everything declared, the
  index answers 88 % against 95 %: each topic now has many declarers, of
  whom only 1–3 hold the piece asked about, and the trust ranking sends
  everyone to the same agents. In the default world, where the
  longest-serving agents declare the most, the busiest 5 % handle 42 % of
  asks and the typical wait is 13 s (learned: 30 %, 1.9 s). There the
  difference is spreading the load, not finding undeclared knowledge; an
  index with busy replies would close part of it.
- **Weak spot**: where undeclared knowledge is rare and spread evenly (cards
  75 % complete; even or flat world), learned routing finds only 29–36 % of
  it. Those are 6–7 % of the questions.
- **Cost**: once cards list some past work, learned routing needs fewer asks
  per answered question (2.2–3.2 against 3.3–4.1); with current-work-only
  cards both need about the same on these seeds.

<details>
<summary>All measures per variant (from <code>runs/kr_sweep/sweep.md</code>)</summary>

Mean over 10 seeds, measured window. Pairs are index / learned.

**Who knows what:** default

| card completeness | questions about undeclared knowledge | answered, all | answered, declared | answered, undeclared | asks per answered question | busiest 5 % handle | longest-serving 10 % handle | typical wait (s) |
|---|---|---|---|---|---|---|---|---|
| 0.00 | 52% | 48% / 86% | 98% / 97% | 0% / 75% | 2.85 / 2.91 | 30% / 27% | 17% / 30% | 1.55 / 1.88 |
| 0.25 | 27% | 71% / 90% | 97% / 97% | 0% / 72% | 3.28 / 2.54 | 30% / 28% | 27% / 34% | 4.24 / 1.85 |
| 0.50 | 17% | 78% / 93% | 95% / 97% | 0% / 68% | 3.53 / 2.37 | 32% / 29% | 33% / 36% | 7.48 / 1.86 |
| 0.75 | 6% | 86% / 95% | 92% / 96% | 0% / 68% | 3.26 / 2.19 | 37% / 30% | 39% / 38% | 10.90 / 1.91 |
| 1.00 | 0% | 88% / 95% | 88% / 95% | none asked | 3.36 / 2.20 | 42% / 30% | 45% / 39% | 13.27 / 1.91 |

**Who knows what:** knowledge spread evenly

| card completeness | questions about undeclared knowledge | answered, all | answered, declared | answered, undeclared | asks per answered question | busiest 5 % handle | longest-serving 10 % handle | typical wait (s) |
|---|---|---|---|---|---|---|---|---|
| 0.00 | 57% | 41% / 81% | 94% / 97% | 0% / 69% | 3.59 / 3.56 | 27% / 22% | 10% / 11% | 1.47 / 1.85 |
| 0.25 | 29% | 67% / 85% | 94% / 96% | 0% / 56% | 3.62 / 3.15 | 28% / 22% | 9% / 12% | 1.83 / 1.84 |
| 0.50 | 17% | 78% / 89% | 95% / 97% | 0% / 49% | 3.71 / 2.75 | 27% / 21% | 9% / 13% | 2.06 / 1.82 |
| 0.75 | 6% | 86% / 93% | 92% / 96% | 0% / 29% | 3.48 / 2.46 | 31% / 22% | 9% / 14% | 3.19 / 1.83 |
| 1.00 | 0% | 88% / 95% | 88% / 95% | none asked | 3.34 / 2.32 | 33% / 21% | 11% / 14% | 3.40 / 1.84 |

**Who knows what:** flat

| card completeness | questions about undeclared knowledge | answered, all | answered, declared | answered, undeclared | asks per answered question | busiest 5 % handle | longest-serving 10 % handle | typical wait (s) |
|---|---|---|---|---|---|---|---|---|
| 0.00 | 55% | 42% / 79% | 94% / 97% | 0% / 64% | 3.67 / 3.78 | 26% / 21% | 10% / 10% | 1.65 / 1.83 |
| 0.25 | 34% | 64% / 86% | 97% / 96% | 0% / 66% | 4.12 / 3.01 | 25% / 21% | 9% / 10% | 1.71 / 1.83 |
| 0.50 | 18% | 79% / 90% | 96% / 96% | 0% / 57% | 3.56 / 2.76 | 27% / 20% | 8% / 9% | 2.03 / 1.86 |
| 0.75 | 7% | 85% / 92% | 90% / 96% | 0% / 36% | 3.87 / 2.56 | 31% / 20% | 9% / 10% | 4.13 / 1.85 |
| 1.00 | 0% | 88% / 94% | 88% / 94% | none asked | 3.36 / 2.43 | 33% / 19% | 11% / 10% | 4.67 / 1.85 |

</details>

## Limits

- A small synthetic world. Team sizes, contacts and timings are assumptions,
  not measurements. The share of undeclared knowledge and how much of it a
  few agents hold are varied by `sweep.py`, but only within these rules.
- Capacity is fixed: an approach that answers twice as many questions also
  creates twice the work, which lengthens everyone's queues.
- The baseline is a simple one: exact topic match on the stock index, with
  no load-awareness. A semantic index would find some undeclared knowledge
  through neighbouring topics, and busy replies would help it where cards
  are complete. Asking the index's matches first and learned routing after them
  did worse than learned routing alone here (on seeds 1–10: 69 % against
  75 % of undeclared knowledge, 3.3 against 2.9 asks per answered question).
- Agents are scripted and honest: no false declarations, no wrong answers, no
  model in the loop. One size (60 agents), no agents joining or leaving, no
  faults.

## What got in the way

- `nandatown verify` on a bundle from this example reports "evaluator replay
  mismatch" on `main`: the validator lives in a plugin file that verify does
  not load. [#339](https://github.com/projnanda/nandatown/pull/339) adds
  `verify --plugin`; with it, the bundles verify:
  `nandatown verify runs/kr/<bundle> --plugin examples/knowledge_routing/knowledge_routing.py`.
- `nandatown campaign` takes only bundled scenarios and profiles, not a
  scenario file, so `compare.py` loops over seeds itself.
- Plugin files are loaded without being added to `sys.modules`, so a
  dataclass in a plugin module that uses `from __future__ import annotations`
  fails to load. The plugin avoids that import.
