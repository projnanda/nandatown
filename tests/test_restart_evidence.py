"""recovered_after_restart needs a restart on the record.

A lease that ran out and a redelivery show that the seller was late. Only
the runner's crash and restart events show that it died and came back."""

import shlex
import sys
from pathlib import Path

import pytest

from nandatown.bundle import load_bundle, verify_bundle
from nandatown.evaluator import evaluate
from nandatown.runner import run_town

from test_evaluator import ev, profile, stage

SLOW_SELLER = Path(__file__).parent / "fixtures" / "lease_losing_seller.py"
# The fixture is the stock seller, which crashes when FAULT says to.
IGNORE_FAULT = ("import os, runpy, sys; os.environ['FAULT'] = 'none';"
                " runpy.run_path(sys.argv[1], run_name='__main__')")

ACCEPTED = ev(1, "message_accepted", "q-1", kind="quote_request",
              sender="buyer", to="seller")
CLAIM = ev(2, "message_claimed", "q-1", claimant="seller", attempt=1)
EXPIRED = ev(3, "claim_expired", "q-1", claimant="seller")
CRASHED = ev(4, "participant_crashed", "seller", observer="runner",
             exit_code=3)
RESTARTED = ev(5, "participant_restarted", "seller", observer="runner")
RECLAIM = ev(6, "message_claimed", "q-1", claimant="seller", attempt=2)
HANDED_BACK = ev(7, "ack_recorded", "q-1", observer="seller",
                 status="retryable", note={}, attempt=1)
EXPIRED_AGAIN = ev(8, "claim_expired", "q-1", claimant="seller")
REJOINED = ev(10, "participant_joined", "seller")
THIRD_CLAIM = ev(9, "message_claimed", "q-1", claimant="seller", attempt=3)


def recovery(*events, **kwargs):
    result = evaluate(profile("crash_after_claim"), "run-1",
                      [ACCEPTED, *events], **kwargs)
    return stage(result, "recovered_after_restart")


def test_a_slow_seller_that_never_crashed_did_not_recover(tmp_path):
    spec = "cmd:" + shlex.join([sys.executable, "-c", IGNORE_FAULT,
                                str(SLOW_SELLER)])
    bundle_dir, result = run_town("quote-crash-restart", str(tmp_path),
                                  harnesses={"seller": spec})
    detail = [(s.name, s.status, s.note) for s in result.stages]
    events = load_bundle(bundle_dir)["events"]
    kinds = [e.kind for e in events]
    assert "participant_crashed" not in kinds, kinds
    # A stalled host can lose the lease more than once.
    assert [e.detail["attempt"] for e in events if e.subject == "q-1"
            and e.kind == "message_claimed"][:2] == [1, 2], kinds
    assert stage(result, "stale_fence_rejected").status == "passed", detail
    recovered = stage(result, "recovered_after_restart")
    assert recovered.status == "not_enough_evidence", detail
    assert result.verdict == "incomplete", detail
    assert verify_bundle(bundle_dir) == []


@pytest.mark.parametrize("events", [
    # The stock seller stalls past its lease, then exits.
    (CLAIM, EXPIRED, CRASHED, RESTARTED, RECLAIM),
    # A seller killed at once is restarted before its lease runs out.
    (CLAIM, CRASHED, RESTARTED, EXPIRED, RECLAIM),
], ids=["lease-ends-before-crash", "lease-ends-after-restart"])
def test_a_recorded_restart_between_the_claims_is_a_recovery(events):
    recovered = recovery(*events)
    assert recovered.status == "passed", recovered.note
    assert set(recovered.evidence) == {e.event_id for e in events}


@pytest.mark.parametrize("events", [
    (CLAIM, EXPIRED, RECLAIM),
    (CLAIM, EXPIRED, CRASHED, RECLAIM),
    (CLAIM, EXPIRED, RESTARTED, RECLAIM),
    (CLAIM, EXPIRED, RECLAIM, CRASHED, RESTARTED),
    (CLAIM, EXPIRED, RESTARTED, CRASHED, RECLAIM),
    (CRASHED, RESTARTED, CLAIM, EXPIRED, RECLAIM),
    (CLAIM, CRASHED, RESTARTED, RECLAIM),
    (CLAIM, EXPIRED, CRASHED, RESTARTED),
    # A seller that only reconnected joins again too.
    (CLAIM, EXPIRED, REJOINED, RECLAIM),
    # The seller crashed holding nothing, and only later lost a lease.
    (CLAIM, HANDED_BACK, CRASHED, RESTARTED, RECLAIM, EXPIRED_AGAIN,
     THIRD_CLAIM),
    # The seller lost a lease, and only later crashed holding nothing.
    (CLAIM, EXPIRED, RECLAIM, HANDED_BACK, CRASHED, RESTARTED, THIRD_CLAIM),
], ids=["no-crash", "no-restart", "no-crash-record", "crash-after-reclaim",
        "restart-before-crash", "crash-before-claim", "lease-never-ended",
        "never-reclaimed", "joined-again", "handed-back-then-slow",
        "slow-then-handed-back"])
def test_an_incomplete_or_misordered_recovery_is_not_a_pass(events):
    assert recovery(*events).status == "not_enough_evidence"


def test_a_recovery_is_found_after_an_earlier_lost_lease():
    recovered = recovery(CLAIM, EXPIRED, RECLAIM, EXPIRED_AGAIN, CRASHED,
                         RESTARTED, THIRD_CLAIM)
    assert recovered.status == "passed", recovered.note
    assert set(recovered.evidence) == {
        e.event_id for e in (RECLAIM, EXPIRED_AGAIN, CRASHED, RESTARTED,
                             THIRD_CLAIM)}


@pytest.mark.parametrize("other", [CRASHED, RESTARTED],
                         ids=["crash", "restart"])
def test_another_participants_crash_or_restart_does_not_count(other):
    events = [e.model_copy(update={"subject": "buyer"}) if e is other else e
              for e in (CLAIM, EXPIRED, CRASHED, RESTARTED, RECLAIM)]
    assert recovery(*events).status == "not_enough_evidence"


def test_another_participants_claim_does_not_count():
    claim = CLAIM.model_copy(update={"detail": {"claimant": "buyer",
                                                "attempt": 1}})
    assert recovery(claim, EXPIRED, CRASHED, RESTARTED,
                    RECLAIM).status == "not_enough_evidence"


def test_a_0_5_0_bundle_replays_under_the_rule_it_recorded():
    assert recovery(CLAIM, EXPIRED, RECLAIM,
                    version="0.5.0").status == "passed"
