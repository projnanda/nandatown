import pytest

from nandatown.cli import main
from nandatown.sim.agents import SimAgent
from nandatown.sim.scenario import bundled_scenarios
from nandatown.sweep import sweep


@pytest.mark.parametrize("scenario", bundled_scenarios())
def test_every_message_can_be_delivered_twice(scenario):
    results = sweep(scenario)
    assert results
    assert [r for r in results if r[1]] == []


def test_sweep_reports_an_agent_that_handles_a_message_twice(
        monkeypatch, capsys):
    monkeypatch.setattr(
        SimAgent, "on_message",
        lambda self, msg: getattr(self, "handle_" + msg["kind"])(msg))
    assert main(["sweep", "auction"]) == 1
    out = capsys.readouterr().out
    assert "auction_won #1 delivered twice: +1 payment_settled" in out
    assert "10 of 12 messages" in out
    assert "NegotiationError" in dict(
        (f.kind, p) for f, p in sweep("marketplace"))["nego_counter"]
