"""Knowledge routing: finding knowledge that nobody declared.

A small organisation of agents asks each other questions. Every agent
publishes a card in the town index listing the topics of its current work,
like AgentFacts skills. It also knows things from past work that it does not
declare. A question is answered only if it reaches an agent that holds the
piece of knowledge asked about.

Two ways of finding that agent, on the same agents and the same questions:

  registry_search    (baseline) look the question's topic up in the town
                     index (index.v1: declared capabilities, ranked by trust
                     score) and ask the matches in that order. A good answer
                     is rated, so the trust layer ranks that agent higher
                     next time.
  learned_loadaware  (proposed) each agent keeps its own notes on who
                     answered what and asks the colleague most likely to
                     know. An agent that does not know refers the asker to
                     whoever it thinks does; a busy agent says so instead of
                     letting the ask wait, and askers avoid agents that kept
                     them waiting. No central log and no index lookups.

Every agent starts out knowing only the cards of the colleagues it knows.
The first 600 s of questions are a learning period for both approaches (the
index's trust scores learn too); the validator judges the 200 s after it.

This file registers the role `kr_worker` and the validator
`knowledge_routing`. The organisation and the questions are generated from
the scenario seed, so both scenarios with the same seed see the same world.
The rules of that generation are in `Settings`; a scenario can change some of
them (sweep.py does, to see how the result depends on them).
Pure Python: no dependencies beyond Town itself.
"""

# No `from __future__ import annotations` here: Town loads plugin files
# without adding them to sys.modules, and dataclasses then cannot resolve
# postponed annotations.
import math
import random
from dataclasses import dataclass, field, fields
from typing import Any

from nandatown.records import StageResult
from nandatown.sim.agents import SimAgent, role
from nandatown.sim.validators import Trace, validator

STRATEGIES = ("registry_search", "learned_loadaware")

# What the validator checks, over the measured window (after the learning
# period) unless a stage says otherwise. The thresholds are targets chosen for this example, stated here
# once; each stage note reports the measured value. The index alone cannot
# pass `undeclared_knowledge_found`: that is the property under test.
MIN_DECLARED = 0.90        # answered share of questions about knowledge some holder declared
MIN_UNDECLARED = 0.50      # answered share of questions about knowledge no holder declared
MAX_BUSIEST_SHARE = 0.25   # share of all asks handled by the busiest 5 % of agents
MAX_IGNORED = 0            # asks dropped because the recipient's queue was too long (whole run)

# How agents behave. Times are logical seconds.
MAX_ATTEMPTS = 8           # agents asked per question at most
DEADLINE = 80.0            # a question still open after this has failed
PATIENCE = 20.0            # an ask that would wait longer than this is dropped ...
BUSY_THRESHOLD = 2.0       # ... and under learned_loadaware an agent with a queue
                           # longer than this replies "busy" instead
SERVICE = {"answer": 1.0, "refer": 0.5, "dontknow": 0.2}   # time to handle an ask
N_REFER = 3                # names given in a referral
LOAD_WEIGHT = 0.12         # score lost per second of expected wait at a candidate
LOAD_MEMORY = 30.0         # seconds over which a load estimate fades
NEAR_BEST = 0.12           # candidates this close to the best score are all considered
TEMPERATURE = 0.04         # spread of the random choice among them
FEEDBACK_WEIGHT = 0.5      # how much a referrer learns when its referral answered


# ---------------------------------------------------------------------------
# vectors: topics, pieces of knowledge and questions as unit vectors
# ---------------------------------------------------------------------------

def _unit(v: list[float]) -> list[float]:
    n = math.sqrt(sum(x * x for x in v))
    return [x / n for x in v] if n else list(v)


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _near(rng: random.Random, parent: list[float], spread: float) -> list[float]:
    """A unit vector at a random direction around `parent`."""
    noise = _unit([rng.gauss(0.0, 1.0) for _ in parent])
    return _unit([p + spread * n for p, n in zip(parent, noise)])


def question_vector(world: "World", item: int, qseed: int) -> list[float]:
    """The wording of one question: near its piece of knowledge, never equal."""
    return _near(random.Random(qseed), world.item_vecs[item], world.settings.question_noise)


# ---------------------------------------------------------------------------
# the organisation
# ---------------------------------------------------------------------------

DOMAINS = ("storage", "networking", "identity", "analytics", "interface")


@dataclass(frozen=True)
class Settings:
    n_agents: int = 60
    n_offices: int = 3
    team_size: tuple[int, int] = (6, 8)
    topics_per_domain: int = 6
    items_per_topic: int = 5          # pieces of knowledge per topic
    dim: int = 32
    topic_spread: float = 0.8         # how far a topic sits from its domain
    item_spread: float = 0.5          # how far a piece of knowledge sits from its topic
    question_noise: float = 0.5       # how far a question's wording sits from it
    holders: tuple[int, int] = (1, 3)  # agents holding each piece of knowledge
    past_work_share: float = 0.4      # chance a holder knows it from past work (undeclared);
                                      # topics nobody works on now add more undeclared knowledge
    declared_topics: int = 2          # topics on each agent's card
    card_completeness: float = 0.0    # chance that a topic of past work is on the card too
                                      # (0: cards list current work only; 1: everything known)
    tenure_weighting: bool = True     # longer-serving agents hold more knowledge; if False,
                                      # knowledge is spread evenly over all agents
    senior_share: float = 0.10        # longest-serving agents, who know more colleagues (0: none)
    office_contacts: int = 4
    cross_contacts: int = 1
    senior_contacts: int = 12         # same office and other offices, each
    question_rate: float = 4.0        # questions per logical second, whole organisation
    learning: float = 600.0           # questions in [0, learning) let agents learn; not measured
    measured: float = 200.0           # questions in [learning, learning + measured) are measured


@dataclass
class Agent:
    index: int
    name: str
    office: int
    team: int
    tenure: float
    senior: bool
    declared: list[int]                     # topics of current work, on the card
    past: list[int] = field(default_factory=list)     # topics of past work, not declared
    items: set[int] = field(default_factory=set)      # pieces of knowledge held
    contacts: set[int] = field(default_factory=set)   # colleagues this agent knows


@dataclass
class World:
    settings: Settings
    domain_vecs: list[list[float]]
    topic_vecs: list[list[float]]
    item_vecs: list[list[float]]
    team_domain: dict[int, int]
    agents: list[Agent]
    holders: dict[int, list[int]]           # piece of knowledge -> agents holding it
    questions: dict[int, list[tuple[float, int, int]]]   # asker -> (time, item, qseed)

    def topic_of(self, item: int) -> int:
        return item // self.settings.items_per_topic

    def domain_of(self, topic: int) -> int:
        return topic // self.settings.topics_per_domain

    def topic_name(self, topic: int) -> str:
        domain = DOMAINS[self.domain_of(topic) % len(DOMAINS)]
        return f"{domain}/topic-{topic % self.settings.topics_per_domain}"

    def declared_by_a_holder(self, item: int) -> bool:
        """Can the index find someone who holds this? Only if a holder
        declared its topic."""
        topic = self.topic_of(item)
        return any(topic in self.agents[h].declared for h in self.holders[item])


def _poisson(rng: random.Random, mean: float) -> int:
    limit, k, p = math.exp(-mean), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def _pick_holder(rng: random.Random, pool: list[int], agents: list[Agent], s: Settings) -> int:
    """Longer-serving agents are more likely to hold a piece of knowledge,
    unless the settings spread knowledge evenly."""
    if s.tenure_weighting:
        return rng.choices(pool, weights=[agents[a].tenure for a in pool])[0]
    return rng.choice(pool)


def build_world(seed: int, s: Settings = Settings()) -> World:
    rng = random.Random(seed)
    n_domains = len(DOMAINS)
    n_topics = n_domains * s.topics_per_domain
    n_items = n_topics * s.items_per_topic

    domain_vecs = [_unit([rng.gauss(0.0, 1.0) for _ in range(s.dim)]) for _ in range(n_domains)]
    topic_vecs = [_near(rng, domain_vecs[t // s.topics_per_domain], s.topic_spread)
                  for t in range(n_topics)]
    item_vecs = [_near(rng, topic_vecs[i // s.items_per_topic], s.item_spread)
                 for i in range(n_items)]

    # Offices and teams. A team works on three topics of one domain; each
    # member declares two of them.
    tenures = [rng.lognormvariate(1.0, 0.7) for _ in range(s.n_agents)]
    n_senior = round(s.senior_share * s.n_agents)
    senior_cut = sorted(tenures, reverse=True)[n_senior - 1] if n_senior else math.inf
    mean_tenure = sum(tenures) / len(tenures)
    agents: list[Agent] = []
    team_domain: dict[int, int] = {}
    team = 0
    for office in range(s.n_offices):
        left = s.n_agents // s.n_offices + (1 if office < s.n_agents % s.n_offices else 0)
        while left > 0:
            size = min(rng.randint(*s.team_size), left)
            if 0 < left - size < s.team_size[0]:      # no team smaller than the minimum
                size = left
            domain = rng.randrange(n_domains)
            topics = rng.sample(range(domain * s.topics_per_domain,
                                      (domain + 1) * s.topics_per_domain), 3)
            team_domain[team] = domain
            for _ in range(size):
                i = len(agents)
                agents.append(Agent(index=i, name=f"agent-{i:03d}", office=office, team=team,
                                    tenure=tenures[i], senior=tenures[i] >= senior_cut,
                                    declared=sorted(rng.sample(topics, s.declared_topics))))
            left -= size
            team += 1

    # Past work: longer tenure, more past topics (unless knowledge is spread
    # evenly). Knowledge from past work is held but not declared.
    for a in agents:
        others = [t for t in range(n_topics) if t not in a.declared]
        experience = a.tenure if s.tenure_weighting else mean_tenure
        a.past = sorted(rng.sample(others, min(len(others), _poisson(rng, 1.0 + 1.2 * experience))))

    current_of = {t: [a.index for a in agents if t in a.declared] for t in range(n_topics)}
    past_of = {t: [a.index for a in agents if t in a.past] for t in range(n_topics)}
    holders: dict[int, list[int]] = {}
    for item in range(n_items):
        topic = item // s.items_per_topic
        chosen: list[int] = []
        for _ in range(rng.randint(*s.holders)):
            from_past = rng.random() < s.past_work_share
            first, second = (past_of, current_of) if from_past else (current_of, past_of)
            pool = [a for a in first[topic] if a not in chosen] \
                or [a for a in second[topic] if a not in chosen]
            if not pool:                       # nobody worked on it: anyone, as past work
                pool = [a.index for a in agents if a.index not in chosen]
            pick = _pick_holder(rng, pool, agents, s)
            if topic not in agents[pick].declared and topic not in agents[pick].past:
                agents[pick].past.append(topic)
            chosen.append(pick)
            agents[pick].items.add(item)
        holders[item] = chosen

    # How complete the cards are. By default a card lists current work only;
    # with card_completeness above 0, each topic of past work is also listed
    # with that chance. A separate random stream, so that contacts and
    # questions stay the same whatever the completeness.
    card_rng = random.Random(f"cards-{seed}")
    for a in agents:
        listed = [t for t in sorted(a.past) if card_rng.random() < s.card_completeness]
        a.declared = sorted(a.declared + listed)
        a.past = [t for t in a.past if t not in listed]

    # Who knows whom: the team, a few others in the office, fewer elsewhere;
    # the longest-serving know many more, and everyone knows them.
    def link(x: int, y: int) -> None:
        if x != y:
            agents[x].contacts.add(y)
            agents[y].contacts.add(x)

    for a in agents:
        same_office = [b.index for b in agents if b.office == a.office and b.index != a.index]
        other_office = [b.index for b in agents if b.office != a.office]
        for b in agents:
            if b.team == a.team:
                link(a.index, b.index)
        n_same = s.senior_contacts if a.senior else s.office_contacts
        n_other = s.senior_contacts if a.senior else s.cross_contacts
        for b in rng.sample(same_office, min(n_same, len(same_office))):
            link(a.index, b)
        for b in rng.sample(other_office, min(n_other, len(other_office))):
            link(a.index, b)
    for a in agents:
        for b in agents:
            if b.senior and b.office == a.office:
                link(a.index, b.index)

    # The questions: who asks about what, and when. Some pieces of knowledge
    # are asked about much more often than others (Zipf popularity).
    popularity = list(range(1, n_items + 1))
    rng.shuffle(popularity)
    weights = [1.0 / r for r in popularity]
    questions: dict[int, list[tuple[float, int, int]]] = {a.index: [] for a in agents}
    t = 0.0
    while True:
        t += rng.expovariate(s.question_rate)
        if t >= s.learning + s.measured:
            break
        asker = rng.randrange(s.n_agents)
        for _ in range(20):                 # ask about something one does not know
            item = rng.choices(range(n_items), weights=weights)[0]
            if item not in agents[asker].items:
                questions[asker].append((round(t, 3), item, rng.randrange(1 << 30)))
                break

    return World(settings=s, domain_vecs=domain_vecs, topic_vecs=topic_vecs,
                 item_vecs=item_vecs, team_domain=team_domain, agents=agents,
                 holders=holders, questions=questions)


def settings_for(n_agents: int, overrides: dict[str, Any] | None = None) -> Settings:
    """The world's rules: the defaults above, the scenario's size, and any
    rule the scenario changes under `world:` in the agents' config."""
    overrides = dict(overrides or {})
    allowed = {f.name for f in fields(Settings)} - {"n_agents"}
    unknown = sorted(set(overrides) - allowed)
    if unknown:
        raise ValueError(f"unknown world settings {unknown}; the size is set by `agents`")
    overrides = {k: tuple(v) if isinstance(v, list) else v for k, v in overrides.items()}
    return Settings(n_agents=n_agents, **overrides)


_WORLDS: dict[tuple[int, Settings], World] = {}


def world_for(seed: int, settings: Settings) -> World:
    """One world per (seed, rules), shared by all agents of a run."""
    key = (seed, settings)
    if key not in _WORLDS:
        _WORLDS[key] = build_world(seed, settings)
    return _WORLDS[key]


def starting_notes(world: World, agent: Agent) -> list[tuple[int, int]]:
    """What an agent knows about its colleagues before any question: the
    cards of the colleagues it knows, i.e. their declared topics. Nobody
    starts out knowing what a colleague holds but did not declare; that has
    to be learned from answers."""
    return [(b, t) for b in sorted(agent.contacts) for t in world.agents[b].declared]


# ---------------------------------------------------------------------------
# who-knows-what notes (learned_loadaware)
# ---------------------------------------------------------------------------

class Notes:
    """One agent's own notes on who knows what.

    For each colleague the notes keep a few prototypes: a vector, a weight
    and a sign. "B answered a question like this" adds to a positive
    prototype, "B did not know this" to a negative one. A colleague's score
    for a question q is

        best positive  cos(q, p) * conf(w)
      - best negative  conf(w) * how much closer q is to it than `NEG_FLOOR`

    with conf(w) = w / (w + 1). Only observed outcomes are written down; a
    referral ("ask C") is followed but not stored.
    """

    MAX_PROTOTYPES = 6
    MERGE_COS = 0.8
    NEG_FLOOR = 0.6

    def __init__(self) -> None:
        self.prototypes: list[dict[str, Any]] = []   # {who, sign, vec, weight}

    def add(self, who: int, vec: list[float], weight: float = 1.0, sign: int = 1) -> None:
        mine = [p for p in self.prototypes if p["who"] == who and p["sign"] == sign]
        if mine:
            nearest = max(mine, key=lambda p: _dot(_unit(p["vec"]), vec))
            if _dot(_unit(nearest["vec"]), vec) >= self.MERGE_COS or len(mine) >= self.MAX_PROTOTYPES:
                w = nearest["weight"]
                nearest["vec"] = [(x * w + y * weight) / (w + weight)
                                  for x, y in zip(nearest["vec"], vec)]
                nearest["weight"] = w + weight
                return
        self.prototypes.append({"who": who, "sign": sign, "vec": list(vec), "weight": weight})

    def scores(self, q: list[float]) -> dict[int, float]:
        best: dict[int, float] = {}
        penalty: dict[int, float] = {}
        for p in self.prototypes:
            cos = _dot(_unit(p["vec"]), q)
            conf = p["weight"] / (p["weight"] + 1.0)
            if p["sign"] > 0:
                best[p["who"]] = max(best.get(p["who"], -math.inf), cos * conf)
            else:
                miss = conf * max(0.0, cos - self.NEG_FLOOR) / (1 - self.NEG_FLOOR)
                penalty[p["who"]] = max(penalty.get(p["who"], 0.0), miss)
        return {who: score - penalty.get(who, 0.0) for who, score in best.items()}

    def top(self, q: list[float], k: int, exclude: set[int]) -> list[tuple[int, float]]:
        ranked = sorted(((score, who) for who, score in self.scores(q).items()
                         if who not in exclude), reverse=True)
        return [(who, score) for score, who in ranked[:k]]


# ---------------------------------------------------------------------------
# the agent
# ---------------------------------------------------------------------------

@role("kr_worker")
class KnowledgeWorker(SimAgent):
    """Asks colleagues, answers what it knows, and (learned_loadaware)
    refers askers on and learns who knows what.

    Config: `strategy` (registry_search | learned_loadaware), `agents` (the
    size of the organisation, which must match the scenario) and, optionally,
    `world` (rules of the generated world that differ from `Settings`, for
    example `{card_completeness: 0.5}`; the same for every agent)."""

    def on_start(self) -> None:
        engine = self.api._engine
        n_agents = int(self.config["agents"])
        if n_agents != len(engine.spec.agents):
            raise ValueError(f"config says {n_agents} agents, the scenario has "
                             f"{len(engine.spec.agents)}")
        self.strategy = self.config["strategy"]
        if self.strategy not in STRATEGIES:
            raise ValueError(f"unknown strategy {self.strategy!r}; use one of {STRATEGIES}")
        self.world = world = world_for(engine.spec.seed,
                                       settings_for(n_agents, self.config.get("world")))
        self.me = world.agents[int(self.name.split("-")[1])]
        self.names = [a.name for a in world.agents]
        self.index_of = {a.name: a.index for a in world.agents}
        self.busy_until = 0.0                    # when this agent's queue empties
        self.questions: dict[str, dict[str, Any]] = {}
        self.load: dict[int, tuple[float, float]] = {}   # colleague -> (estimate, when)

        # The card: the topics of current work, as capabilities.
        topics = [world.topic_name(t) for t in self.me.declared]
        self.api.register(topics, {"skills": topics})

        # What this agent starts out knowing about its colleagues: their cards.
        self.notes = Notes()
        for b, t in starting_notes(world, self.me):
            self.notes.add(b, world.topic_vecs[t], 1.0)

        for at, item, qseed in world.questions[self.me.index]:
            self.api.later(at, lambda item=item, qseed=qseed: self._ask(item, qseed))

    @property
    def learns(self) -> bool:
        return self.strategy == "learned_loadaware"

    # -- load estimates ----------------------------------------------------

    def _load(self, b: int) -> float:
        estimate, when = self.load.get(b, (0.0, self.api.now))
        return estimate * math.exp(-(self.api.now - when) / LOAD_MEMORY)

    def _note_load(self, b: int, wait: float) -> None:
        self.load[b] = (0.5 * self._load(b) + 0.5 * wait, self.api.now)

    # -- asking --------------------------------------------------------------

    def _ask(self, item: int, qseed: int) -> None:
        qid = f"q-{self.name}-{len(self.questions) + 1}"
        q = {"qid": qid, "item": item, "qseed": qseed, "t0": self.api.now,
             "vec": question_vector(self.world, item, qseed), "asked": [],
             "candidates": {}, "queue": [], "referrers": [], "waiting_on": None,
             "done": False, "declared": self.world.declared_by_a_holder(item)}
        self.questions[qid] = q
        measured = self.api.now >= self.world.settings.learning
        self.api.observe("kr_query_started", qid, {"item": item, "declared": q["declared"],
                                                   "measured": measured,
                                                   "strategy": self.strategy})
        if self.strategy == "registry_search":
            topic = self.world.topic_name(self.world.topic_of(item))
            q["queue"] = [self.index_of[card["name"]] for card in self.api.lookup(topic)
                          if card["name"] != self.name]
        else:
            q["candidates"] = dict(self.notes.top(q["vec"], 30, exclude={self.me.index}))
        self._next(q)

    def _choose(self, q) -> int | None:
        if self.strategy == "registry_search":
            return next((b for b in q["queue"] if b not in q["asked"]), None)
        # Learned: the best-scoring colleague not yet asked, adjusted for
        # expected waiting; a random pick among the near-best spreads the load.
        open_ = {b: score - LOAD_WEIGHT * self._load(b)
                 for b, score in q["candidates"].items()
                 if b not in q["asked"] and b != self.me.index}
        if not open_:
            return None
        best = max(open_.values())
        near = sorted(b for b, score in open_.items() if score >= best - NEAR_BEST)
        weights = [math.exp((open_[b] - best) / TEMPERATURE) for b in near]
        return self.api.rng.choices(near, weights=weights)[0]

    def _next(self, q) -> None:
        if q["done"]:
            return
        if len(q["asked"]) >= MAX_ATTEMPTS:
            return self._finish(q, False, "attempts")
        if self.api.now - q["t0"] > DEADLINE:
            return self._finish(q, False, "deadline")
        b = self._choose(q)
        if b is None:
            return self._finish(q, False, "no_candidate")
        q["asked"].append(b)
        q["waiting_on"] = b
        attempt = len(q["asked"])
        self.api.send(self.names[b], "kr_ask",
                      {"qid": q["qid"], "item": q["item"], "qseed": q["qseed"],
                       "visited": [self.names[x] for x in q["asked"]]})
        # The longest legitimate reply: a full queue, the answer, and transport.
        self.api.later(PATIENCE + 1.5, lambda: self._timeout(q, b, attempt))

    def _timeout(self, q, b: int, attempt: int) -> None:
        if q["done"] or q["waiting_on"] != b or len(q["asked"]) != attempt:
            return
        q["waiting_on"] = None
        if self.learns:
            self._note_load(b, PATIENCE)
        self.api.observe("kr_ask_timeout", q["qid"], {"to": self.names[b]})
        self._next(q)

    def _finish(self, q, answered: bool, reason: str = "", answerer: int | None = None) -> None:
        q["done"] = True
        q["waiting_on"] = None
        if answered:
            self.api.observe("kr_query_resolved", q["qid"],
                             {"answerer": self.names[answerer], "attempts": len(q["asked"]),
                              "latency": round(self.api.now - q["t0"], 3),
                              "declared": q["declared"]})
        else:
            self.api.observe("kr_query_failed", q["qid"],
                             {"reason": reason, "attempts": len(q["asked"]),
                              "declared": q["declared"]})

    # -- replies to my questions ---------------------------------------------

    def _my_open_question(self, msg) -> dict[str, Any] | None:
        q = self.questions.get(msg["body"]["qid"])
        if q is None or q["done"] or q["waiting_on"] != self.index_of[msg["sender"]]:
            return None                      # late or unexpected: ignore
        q["waiting_on"] = None
        return q

    def handle_kr_answer(self, msg) -> None:
        q = self._my_open_question(msg)
        if q is None:
            return
        b = self.index_of[msg["sender"]]
        if self.api.now - q["t0"] > DEADLINE:          # too late to count
            return self._finish(q, False, "deadline")
        if self.learns:
            self.notes.add(b, q["vec"], 1.0)
            self._note_load(b, msg["body"]["wait"])
            for r in sorted(set(q["referrers"])):       # tell those who pointed the way
                self.api.send(self.names[r], "kr_feedback",
                              {"qid": q["qid"], "answerer": msg["sender"],
                               "item": q["item"], "qseed": q["qseed"]})
        else:
            self.api.rate(msg["sender"], "good")        # the trust layer ranks it higher
        self._finish(q, True, answerer=b)

    def _not_answered(self, msg, busy: bool = False) -> None:
        q = self._my_open_question(msg)
        if q is None:
            return
        b = self.index_of[msg["sender"]]
        if self.learns:
            if not busy:
                self.notes.add(b, q["vec"], 1.0, sign=-1)
            self._note_load(b, 1.5 * BUSY_THRESHOLD if busy else msg["body"]["wait"])
            suggestions = [(self.index_of[n], score) for n, score in msg["body"].get("suggestions", [])]
            if suggestions:
                q["referrers"].append(b)
            for c, score in suggestions:
                if c != self.me.index and c not in q["asked"]:
                    q["candidates"][c] = max(q["candidates"].get(c, -math.inf), 0.9 * score)
        self._next(q)

    def handle_kr_refer(self, msg) -> None:
        self._not_answered(msg)

    def handle_kr_dontknow(self, msg) -> None:
        self._not_answered(msg)

    def handle_kr_busy(self, msg) -> None:
        self._not_answered(msg, busy=True)

    def handle_kr_feedback(self, msg) -> None:
        """My referral led to an answer: write down who answered."""
        if self.learns:
            body = msg["body"]
            self.notes.add(self.index_of[body["answerer"]],
                           question_vector(self.world, body["item"], body["qseed"]),
                           FEEDBACK_WEIGHT)

    # -- being asked ---------------------------------------------------------

    def _suggestions(self, item: int, qseed: int, visited: list[str], asker: str) -> list[list]:
        exclude = {self.index_of[v] for v in visited} | {self.index_of[asker], self.me.index}
        vec = question_vector(self.world, item, qseed)
        candidates = {b: score - LOAD_WEIGHT * self._load(b)
                      for b, score in self.notes.top(vec, 3 * N_REFER, exclude)}
        best = sorted(candidates.items(), key=lambda bs: (-bs[1], bs[0]))[:N_REFER]
        return [[self.names[b], round(score, 4)] for b, score in best]

    def handle_kr_ask(self, msg) -> None:
        body = msg["body"]
        wait = max(0.0, self.busy_until - self.api.now)
        if self.learns and wait > BUSY_THRESHOLD:
            suggestions = self._suggestions(body["item"], body["qseed"], body["visited"], msg["sender"])
            self.api.observe("kr_ask_handled", body["qid"], {"kind": "busy", "wait": round(wait, 3)})
            self.api.reply(msg, "kr_busy", {"qid": body["qid"], "suggestions": suggestions})
            return
        if wait > PATIENCE:
            self.api.observe("kr_ask_ignored", body["qid"], {"from": msg["sender"],
                                                             "wait": round(wait, 3)})
            return
        if body["item"] in self.me.items:
            kind, suggestions = "answer", []
        elif self.learns:
            suggestions = self._suggestions(body["item"], body["qseed"], body["visited"], msg["sender"])
            kind = "refer" if suggestions else "dontknow"
        else:
            kind, suggestions = "dontknow", []
        service = SERVICE[kind]
        self.busy_until = self.api.now + wait + service

        def respond() -> None:
            self.api.observe("kr_ask_handled", body["qid"],
                             {"kind": kind, "wait": round(wait, 3), "service": service})
            reply = {"qid": body["qid"], "wait": round(wait, 3)}
            if kind == "refer":
                reply["suggestions"] = suggestions
            self.api.reply(msg, "kr_" + kind, reply)

        self.api.later(wait + service, respond)


# ---------------------------------------------------------------------------
# the validator
# ---------------------------------------------------------------------------

def _stage(name: str, ok: bool, evidence: list[str], note: str) -> StageResult:
    return StageResult(name=name, status="passed" if ok else "failed",
                       evidence=evidence[:8], note=note)


def _answered_share(name: str, started: list, resolved_ids: set, minimum: float,
                    what: str) -> StageResult:
    answered = [e for e in started if e.subject in resolved_ids]
    share = len(answered) / len(started)
    return _stage(name, share >= minimum,
                  [e.event_id for e in answered] or [e.event_id for e in started],
                  f"{len(answered)}/{len(started)} questions about {what} answered "
                  f"({share:.0%}); threshold {minimum:.0%}")


@validator("knowledge_routing")
def knowledge_routing(spec, trace: Trace) -> list[StageResult]:
    measured = [e for e in trace.find("kr_query_started") if e.detail.get("measured")]
    if not measured:
        return [StageResult(name="declared_knowledge_found", status="not_enough_evidence",
                            note="no question was asked in the measured window")]
    window_start = min(e.at for e in measured)
    resolved = {e.subject: e for e in trace.find("kr_query_resolved")}
    handled = trace.find("kr_ask_handled")
    stages = []

    # 1-2. Questions answered, split by whether the index could know the answer.
    declared = [e for e in measured if e.detail.get("declared")]
    undeclared = [e for e in measured if not e.detail.get("declared")]
    if declared:
        stages.append(_answered_share("declared_knowledge_found", declared, set(resolved),
                                      MIN_DECLARED, "knowledge some holder declared"))
    if undeclared:
        stages.append(_answered_share("undeclared_knowledge_found", undeclared, set(resolved),
                                      MIN_UNDECLARED, "knowledge no holder declared"))

    # 3. Every answer came from an agent that holds the piece asked about, in
    #    the world rebuilt from the scenario, and is backed by the answerer's
    #    own record of answering it (whole run).
    world = world_for(spec.seed, settings_for(len(spec.agents), spec.agents[0].config.get("world")))
    items_of = {a.name: a.items for a in world.agents}
    item_of = {e.subject: e.detail["item"] for e in trace.find("kr_query_started")}
    answered_by = {(e.subject, e.observer) for e in handled if e.detail.get("kind") == "answer"}
    unbacked = [e for qid, e in resolved.items()
                if (qid, e.detail.get("answerer")) not in answered_by
                or item_of.get(qid) not in items_of.get(e.detail.get("answerer"), set())]
    stages.append(_stage(
        "answers_from_holders", not unbacked,
        [e.event_id for e in unbacked] or [e.event_id for e in resolved.values()],
        f"{len(resolved) - len(unbacked)}/{len(resolved)} answers come from a holder of the "
        f"piece and match the answerer's record of answering"))

    # 4. No few agents carry the load (asks handled in the measured window).
    asks: dict[str, int] = {}
    for e in handled:
        if e.at >= window_start:
            asks[e.observer] = asks.get(e.observer, 0) + 1
    if asks:
        k = max(1, round(0.05 * len(spec.agents)))
        busiest = sorted(asks.items(), key=lambda kv: (-kv[1], kv[0]))[:k]
        share = sum(n for _, n in busiest) / sum(asks.values())
        stages.append(_stage(
            "no_hub_overload", share <= MAX_BUSIEST_SHARE,
            [e.event_id for e in handled if e.observer == busiest[0][0] and e.at >= window_start],
            f"busiest 5% handled {share:.0%} of all asks "
            f"({', '.join(f'{a}={n}' for a, n in busiest)}); threshold {MAX_BUSIEST_SHARE:.0%}"))

    # 5. No ask is dropped unanswered, at any time in the run.
    ignored = trace.find("kr_ask_ignored")
    stages.append(_stage(
        "no_unanswered_messages", len(ignored) <= MAX_IGNORED,
        [e.event_id for e in ignored] or [e.event_id for e in handled],
        f"{len(ignored)} asks dropped because the recipient's queue was too long"))
    return stages
