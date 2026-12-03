"""The knowledge-routing example (examples/knowledge_routing): both scenarios
run, see the same organisation and questions, start from the same public
information, and give the documented outcome on their default seed; the
world rules a scenario can change do what they say."""

import importlib.util
import json
import os

import pytest

from nandatown.records import TownEvent
from nandatown.sim.runner import run_lab
from nandatown.sim.scenario import ScenarioSpec
from nandatown.sim.validators import Trace

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXAMPLE = os.path.join(REPO_ROOT, "examples", "knowledge_routing")
BASELINE = os.path.join(EXAMPLE, "knowledge_routing_registry.yaml")
PROPOSED = os.path.join(EXAMPLE, "knowledge_routing_learned.yaml")


def _plugin():
    spec = importlib.util.spec_from_file_location(
        "knowledge_routing_example", os.path.join(EXAMPLE, "knowledge_routing.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _stages(result):
    return {stage.name: stage.status for stage in result.stages}


def test_the_index_answers_declared_knowledge_and_none_of_the_rest(tmp_path):
    _, result = run_lab(BASELINE, str(tmp_path))
    stages = _stages(result)
    assert stages["declared_knowledge_found"] == "passed"
    assert stages["undeclared_knowledge_found"] == "failed"
    note = next(s.note for s in result.stages if s.name == "undeclared_knowledge_found")
    assert note.startswith("0/")
    assert stages["answers_from_holders"] == "passed"


def test_learned_routing_finds_both(tmp_path):
    _, result = run_lab(PROPOSED, str(tmp_path))
    stages = _stages(result)
    assert stages["declared_knowledge_found"] == "passed"
    assert stages["undeclared_knowledge_found"] == "passed"
    assert stages["answers_from_holders"] == "passed"
    assert stages["no_unanswered_messages"] == "passed"


def test_an_answer_from_an_agent_that_does_not_hold_the_piece_is_caught(tmp_path):
    """Take a real run and make one answer come from an agent that does not
    hold the piece, with a matching record of answering: only the check
    against the world rebuilt from the scenario can catch it."""
    plugin = _plugin()
    bundle_dir, _ = run_lab(BASELINE, str(tmp_path))
    with open(os.path.join(bundle_dir, "profile.json")) as f:
        spec = ScenarioSpec.model_validate(json.load(f))
    with open(os.path.join(bundle_dir, "events.jsonl")) as f:
        events = [TownEvent.model_validate_json(line) for line in f]

    resolved = next(e for e in events if e.kind == "kr_query_resolved")
    item = next(e.detail["item"] for e in events
                if e.kind == "kr_query_started" and e.subject == resolved.subject)
    world = plugin.build_world(spec.seed)
    impostor = next(a.name for a in world.agents if item not in a.items)
    record = next(e for e in events if e.kind == "kr_ask_handled")
    events = [e.model_copy(update={"detail": dict(e.detail, answerer=impostor)})
              if e is resolved else e for e in events]
    events.append(record.model_copy(update={"observer": impostor, "subject": resolved.subject,
                                            "detail": dict(record.detail, kind="answer")}))

    stages = {s.name: s for s in plugin.knowledge_routing(spec, Trace(events))}
    assert stages["answers_from_holders"].status == "failed"


def test_nobody_starts_out_knowing_undeclared_knowledge():
    """Starting notes come from colleagues' cards only: what a colleague
    holds but did not declare has to be learned from answers."""
    plugin = _plugin()
    world = plugin.build_world(7)
    for agent in world.agents:
        for colleague, topic in plugin.starting_notes(world, agent):
            assert colleague in agent.contacts
            assert topic in world.agents[colleague].declared


def test_same_seed_same_world_and_questions():
    plugin = _plugin()
    first, again = plugin.build_world(7), plugin.build_world(7)
    assert first.questions == again.questions
    assert first.holders == again.holders
    assert plugin.build_world(8).questions != first.questions


def test_complete_cards_leave_nothing_undeclared_and_flat_worlds_have_no_seniors():
    plugin = _plugin()
    complete = plugin.build_world(7, plugin.settings_for(60, {"card_completeness": 1.0}))
    assert all(complete.declared_by_a_holder(item) for item in complete.holders)
    flat = plugin.build_world(7, plugin.settings_for(60, {"tenure_weighting": False,
                                                          "senior_share": 0.0}))
    assert not any(agent.senior for agent in flat.agents)


def test_unknown_world_rules_are_refused():
    plugin = _plugin()
    with pytest.raises(ValueError, match="unknown world settings"):
        plugin.settings_for(60, {"cards_complete": 1.0})
    with pytest.raises(ValueError, match="the size is set by `agents`"):
        plugin.settings_for(60, {"n_agents": 30})


def test_a_size_that_does_not_match_the_scenario_is_refused(tmp_path):
    scenario = tmp_path / "too_small.yaml"
    scenario.write_text(
        "name: too_small\n"
        f"plugin_files: [{os.path.join(EXAMPLE, 'knowledge_routing.py')}]\n"
        "validator: knowledge_routing\n"
        "agents:\n"
        "  - {name: agent-000, role: kr_worker, config: {strategy: registry_search, agents: 60}}\n")
    with pytest.raises(ValueError, match="config says 60 agents"):
        run_lab(str(scenario), str(tmp_path / "runs"))
