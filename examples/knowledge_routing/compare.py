"""Run the baseline and the proposed scenario on the same seeds and compare.

    python examples/knowledge_routing/compare.py --seeds 20 --out runs/kr

Each seed builds one organisation and one stream of questions; both
scenarios run on it. Every run leaves its own evidence bundle under --out.
The measures cover the measured window (the questions asked after the
learning period). The table (mean and range over seeds) is printed and
written to <out>/comparison.md. (`nandatown campaign` takes only bundled
scenarios, so the seeds are looped here.)
"""

import argparse
import importlib.util
import json
import math
import os
import statistics

from nandatown.sim.runner import run_lab

HERE = os.path.dirname(os.path.abspath(__file__))
SCENARIOS = {
    "index (baseline)": os.path.join(HERE, "knowledge_routing_registry.yaml"),
    "learned, load-aware (proposed)": os.path.join(HERE, "knowledge_routing_learned.yaml"),
}
FIRST_MINUTES = 200.0      # "no learning yet": questions asked in the first 200 s


def _plugin():
    """The example's plugin module, to rebuild a run's world."""
    spec = importlib.util.spec_from_file_location(
        "knowledge_routing_compare", os.path.join(HERE, "knowledge_routing.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PLUGIN = _plugin()
STAGES = ("declared_knowledge_found", "undeclared_knowledge_found", "answers_from_holders",
          "no_hub_overload", "no_unanswered_messages")


def measure(bundle_dir: str) -> dict[str, float]:
    """The numbers of one run, read back from its recorded events."""
    with open(os.path.join(bundle_dir, "events.jsonl")) as f:
        events = [json.loads(line) for line in f]
    with open(os.path.join(bundle_dir, "profile.json")) as f:
        scenario = json.load(f)                    # the scenario as run, with its seed
    world = PLUGIN.build_world(scenario["seed"], PLUGIN.settings_for(
        len(scenario["agents"]), scenario["agents"][0]["config"].get("world")))
    by_tenure = sorted(world.agents, key=lambda a: -a.tenure)
    longest_serving = {a.name for a in by_tenure[:round(0.1 * len(by_tenure))]}

    def of(kind):
        return [e for e in events if e["kind"] == kind]

    started = of("kr_query_started")
    measured = {e["subject"]: e for e in started if e["detail"]["measured"]}
    early = {e["subject"]: e for e in started if e["at"] < FIRST_MINUTES}
    resolved = {e["subject"]: e for e in of("kr_query_resolved")}
    window_start = min(e["at"] for e in measured.values())

    def answered(questions, declared=None):
        chosen = [q for q, e in questions.items()
                  if declared is None or e["detail"]["declared"] == declared]
        if not chosen:                     # e.g. no undeclared knowledge in this world
            return math.nan
        return sum(q in resolved for q in chosen) / len(chosen)

    asks = [e for e in of("kr_ask_handled") + of("kr_ask_ignored") if e["subject"] in measured]
    load: dict[str, int] = {}
    for e in of("kr_ask_handled"):
        if e["at"] >= window_start:
            load[e["observer"]] = load.get(e["observer"], 0) + 1
    n_agents = len(of("account_opened"))           # the town opens one account per agent
    busiest = sorted(load.values(), reverse=True)[:max(1, round(0.05 * n_agents))]
    waits = sorted(resolved[q]["detail"]["latency"] for q in measured if q in resolved)
    n_answered = sum(q in resolved for q in measured)
    return {
        "questions about undeclared knowledge": sum(not e["detail"]["declared"]
                                                    for e in measured.values()) / len(measured),
        "answered, all": answered(measured),
        "answered, declared knowledge": answered(measured, True),
        "answered, undeclared knowledge": answered(measured, False),
        "answered, undeclared, first 200 s (before learning)": answered(early, False),
        "asks per question": len(asks) / len(measured),
        "asks per answered question": len(asks) / n_answered,
        "busiest 5% of agents handle": sum(busiest) / sum(load.values()),
        "longest-serving 10% of agents handle": sum(n for a, n in load.items()
                                                    if a in longest_serving) / sum(load.values()),
        "typical wait for an answer (s)": statistics.median(waits),
        "slowest 10% wait (s)": waits[int(0.9 * len(waits))],
    }


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--seeds", type=int, default=20)
    p.add_argument("--first-seed", type=int, default=1)
    p.add_argument("--out", default="runs/knowledge_routing")
    a = p.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)

    rows = {label: [] for label in SCENARIOS}
    stage_passes = {label: {name: 0 for name in STAGES} for label in SCENARIOS}
    all_passed = {label: 0 for label in SCENARIOS}
    for seed in range(a.first_seed, a.first_seed + a.seeds):
        for label, path in SCENARIOS.items():
            bundle_dir, result = run_lab(path, a.out, seed=seed)
            rows[label].append(measure(bundle_dir))
            all_passed[label] += result.verdict == "passed"
            for stage in result.stages:
                if stage.name in STAGES:
                    stage_passes[label][stage.name] += stage.status == "passed"

    lines = [f"Measured window (questions asked after the 600 s learning period); "
             f"{a.seeds} seeds ({a.first_seed}-{a.first_seed + a.seeds - 1}); "
             f"mean, with the range over seeds.", "",
             "| measure | " + " | ".join(SCENARIOS) + " |",
             "|---|" + "---|" * len(SCENARIOS)]
    for m in rows[next(iter(SCENARIOS))][0]:
        fmt = "{:.2f}" if (m.endswith("(s)") or "per" in m) else "{:.0%}"
        cells = []
        for label in SCENARIOS:
            values = [r[m] for r in rows[label]]
            cells.append(f"{fmt.format(statistics.mean(values))} "
                         f"({fmt.format(min(values))}-{fmt.format(max(values))})")
        lines.append(f"| {m} | " + " | ".join(cells) + " |")
    for name in STAGES:
        lines.append(f"| stage {name} passed | "
                     + " | ".join(f"{stage_passes[label][name]}/{a.seeds}" for label in SCENARIOS)
                     + " |")
    lines.append("| runs that passed every stage | "
                 + " | ".join(f"{all_passed[label]}/{a.seeds}" for label in SCENARIOS) + " |")
    table = "\n".join(lines) + "\n"
    print(table)
    with open(os.path.join(a.out, "comparison.md"), "w") as f:
        f.write(table)


if __name__ == "__main__":
    main()
