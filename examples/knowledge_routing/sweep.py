"""How the result depends on the rules that generate the worlds.

    python examples/knowledge_routing/sweep.py --seeds 10 --out runs/kr_sweep

compare.py draws every world by the same rules. This changes two of them
and runs both scenarios on every variant, on the same seeds:

  card completeness   the chance that an agent also lists a topic of its
                      past work on its card: 0 (current work only, the
                      default) up to 1 (everything it knows is declared)
  who knows what      default: the longest-serving agents hold more
                      knowledge and know more colleagues;
                      knowledge spread evenly: they still know more
                      colleagues, but hold no more knowledge than others;
                      flat: no longest-serving agents at all

The scenario of each variant, with its world rules, is written to
<out>/scenarios; every run leaves its evidence bundle in <out>/bundles. The
tables go to <out>/sweep.md and one row per run to <out>/runs.csv.
"""

import argparse
import csv
import math
import os
import statistics
from concurrent.futures import ProcessPoolExecutor

import yaml

from compare import SCENARIOS, measure
from nandatown.sim.runner import run_lab

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN_FILE = os.path.join(HERE, "knowledge_routing.py")
WHO_KNOWS_WHAT = {
    "default": {},
    "knowledge spread evenly": {"tenure_weighting": False},
    "flat": {"tenure_weighting": False, "senior_share": 0.0},
}
CARD_COMPLETENESS = (0.0, 0.25, 0.5, 0.75, 1.0)
INDEX, LEARNED = SCENARIOS                     # the two scenario labels, baseline first


def scenario_with_world(path: str, world: dict, out_dir: str) -> str:
    """A copy of a scenario in which every agent uses the given world rules."""
    with open(path) as f:
        spec = yaml.safe_load(f)
    spec["plugin_files"] = [PLUGIN_FILE]
    for agent in spec["agents"]:
        agent["config"] = dict(agent["config"], world=dict(world))
    variant = "_".join(f"{k}-{v}" for k, v in sorted(world.items()))
    out = os.path.join(out_dir, "scenarios", f"{spec['name']}__{variant}.yaml")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        yaml.safe_dump(spec, f, sort_keys=False)
    return out


def one_run(task: dict) -> dict:
    """Run one scenario on one seed and return its measures."""
    bundle_dir, result = run_lab(task["scenario"], task["bundles"], seed=task["seed"])
    row = {key: task[key] for key in ("who knows what", "card completeness", "seed", "approach")}
    row.update(measure(bundle_dir))
    row["passed every stage"] = result.verdict == "passed"
    return row


def tables(rows: list[dict], n_seeds: int) -> str:
    """One table per kind of world: mean over seeds, index | learned."""
    def mean(who, completeness, approach, measure_name):
        values = [r[measure_name] for r in rows
                  if (r["who knows what"], r["card completeness"], r["approach"])
                  == (who, completeness, approach)
                  and not math.isnan(r[measure_name])]       # NaN: nothing of that kind asked
        return statistics.mean(values) if values else math.nan

    def both(who, completeness, measure_name, fmt):
        return " / ".join(fmt.format(mean(who, completeness, approach, measure_name))
                          for approach in (INDEX, LEARNED))

    lines = [f"Mean over {n_seeds} seeds, measured window. Pairs are index / learned.", ""]
    for who in WHO_KNOWS_WHAT:
        lines += [f"### Who knows what: {who}", "",
                  "| card completeness | questions about undeclared knowledge | answered, all "
                  "| answered, declared | answered, undeclared | asks per answered question "
                  "| busiest 5 % handle | longest-serving 10 % handle | typical wait (s) |",
                  "|---|---|---|---|---|---|---|---|---|"]
        for c in CARD_COMPLETENESS:
            undeclared_share = mean(who, c, LEARNED, "questions about undeclared knowledge")
            undeclared = (both(who, c, "answered, undeclared knowledge", "{:.0%}")
                          if undeclared_share > 0 else "none asked")
            lines.append(
                f"| {c:.2f} | {undeclared_share:.0%} "
                f"| {both(who, c, 'answered, all', '{:.0%}')} "
                f"| {both(who, c, 'answered, declared knowledge', '{:.0%}')} "
                f"| {undeclared} "
                f"| {both(who, c, 'asks per answered question', '{:.2f}')} "
                f"| {both(who, c, 'busiest 5% of agents handle', '{:.0%}')} "
                f"| {both(who, c, 'longest-serving 10% of agents handle', '{:.0%}')} "
                f"| {both(who, c, 'typical wait for an answer (s)', '{:.2f}')} |")
        lines.append("")
    return "\n".join(lines)


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--seeds", type=int, default=10)
    p.add_argument("--first-seed", type=int, default=1)
    p.add_argument("--jobs", type=int, default=os.cpu_count() or 1, help="runs at the same time")
    p.add_argument("--out", default="runs/knowledge_routing_sweep")
    a = p.parse_args(argv)
    bundles = os.path.join(a.out, "bundles")
    os.makedirs(bundles, exist_ok=True)

    tasks = []
    for who, rules in WHO_KNOWS_WHAT.items():
        for completeness in CARD_COMPLETENESS:
            world = dict(rules, card_completeness=completeness)
            for approach, path in SCENARIOS.items():
                scenario = scenario_with_world(path, world, a.out)
                for seed in range(a.first_seed, a.first_seed + a.seeds):
                    tasks.append({"who knows what": who, "card completeness": completeness,
                                  "seed": seed, "approach": approach,
                                  "scenario": scenario, "bundles": bundles})

    rows = []
    with ProcessPoolExecutor(max_workers=a.jobs) as pool:
        for done, row in enumerate(pool.map(one_run, tasks), start=1):
            rows.append(row)
            print(f"{done}/{len(tasks)} {row['who knows what']}, cards {row['card completeness']}, "
                  f"seed {row['seed']}, {row['approach']}: answered {row['answered, all']:.0%}",
                  flush=True)

    with open(os.path.join(a.out, "runs.csv"), "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    text = tables(rows, a.seeds)
    print(text)
    with open(os.path.join(a.out, "sweep.md"), "w") as f:
        f.write(text + "\n")


if __name__ == "__main__":
    main()
