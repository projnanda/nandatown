"""Deliver every message of a scenario twice, one run at a time.

Delivery is at least once, so a repeated message must change nothing. The
run without faults is the specification: a repeat that settles, awards or
attests anything else is a bug in the agents, whatever the scenario checks.
"""

from __future__ import annotations

from collections import Counter

from .sim.runner import build_engine, resolve_spec
from .sim.scenario import FaultRule
from .sim.validators import COMPLETION_KINDS

EFFECTS = {*COMPLETION_KINDS, "payment_settled", "escrow_held",
           "escrow_refunded"}


def _run(spec, faults: list[FaultRule]):
    engine = build_engine(spec.model_copy(update={"faults": faults}))
    engine.run()
    return engine.events, Counter(
        (e.kind, e.observer, e.detail.get("cents"))
        for e in engine.events if e.kind in EFFECTS)


def sweep(target: str) -> list[tuple[FaultRule, str]]:
    """One (fault, problem) per message sent; no problem is an empty string."""
    spec = resolve_spec(target)
    events, expected = _run(spec, [])
    sent: Counter = Counter()
    results = []
    for event in events:
        if event.kind != "message_sent":
            continue
        kind = event.detail["kind"]
        sent[kind] += 1
        fault = FaultRule(action="duplicate", kind=kind, nth=sent[kind])
        try:
            repeated, effects = _run(spec, [fault])
        except Exception as exc:
            problem = f"{type(exc).__name__}: {exc}"
        else:
            changed = {k: effects[k] - expected[k]
                       for k in effects | expected
                       if effects[k] != expected[k]}
            problem = ", ".join(
                f"{n:+d} {kind} by {who}" + (f" ({cents} cents)" if cents
                                             else "")
                for (kind, who, cents), n in changed.items())
            if not any(e.kind == "message_duplicated" for e in repeated):
                problem = "not tested: the transport did not repeat it"
        results.append((fault, problem))
    return results
